import { randomUUID, X509Certificate } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { decideAccount, handle, reject, validateBusiness } from './handlers.js';
import { downloadImages, InvalidMedia } from './media.js';
import { drainOne, retryDelay } from './outbox.js';
import { digest, enqueue, one, transaction } from './repository.js';
import { isDate, isUuid, safeJson, validItem, validPage } from './schemas.js';
import { createGateway } from './gateway.js';

const CLAIM_REPLAY_MS = 120_000;
const LEASE_MARGIN_MS = 1500;

export function emit(metric, fields = {}) {
  console.log(JSON.stringify({ component: 'salehub', metric, at: new Date().toISOString(), ...fields }));
}

export async function runSaleHubWorker(pool, config, signal) {
  if (!config.enabled) {
    emit('disabled');
    return createWorker(pool,config,null).run(signal);
  }
  const certificate = new X509Certificate(config.tls.cert);
  const reportExpiry = () => {
    const days_remaining = Math.floor((Date.parse(certificate.validTo) - Date.now()) / 86_400_000);
    if (days_remaining <= 30) emit('certificate_renewal_due',{ days_remaining });
  };
  reportExpiry();
  const renewalTimer = setInterval(reportExpiry,86_400_000).unref();
  try {
    await createWorker(pool,config,createGateway(config)).run(signal);
  } finally {
    clearInterval(renewalTimer);
  }
}

class LeaseExpired extends Error {}

function validLease(item) {
  return item && isUuid(item.request_id) && isUuid(item.lease_id) &&
    isDate(item.lease_until) && isDate(item.expires_at);
}

export async function processItem(db, config, gateway, item, serverTime, receivedAt, log = emit) {
  if (!safeJson(item) || !validLease(item)) {
    log('quarantined_claim');
    return;
  }
  const latest = Math.min(Date.parse(item.lease_until), Date.parse(item.expires_at));
  const deadline = Math.min(latest, receivedAt + latest - Date.parse(serverTime)) - LEASE_MARGIN_MS;
  if (deadline <= Date.now()) {
    log('lease_expired');
    return;
  }
  if (!isUuid(item.idempotency_key)) {
    log('quarantined_claim');
    return;
  }

  const rule = validItem(item) ? validateBusiness(config,item) : reject('A_UNSUPPORTED');
  const hash = digest(item);
  const prior = await one(db, `SELECT * FROM sh_jobs WHERE scope=$1
    AND (idempotency_key=$2 OR request_id=$3) LIMIT 1`, [config.scope,item.idempotency_key,item.request_id]);
  if (prior?.digest === hash) {
    log('duplicate_job');
    return;
  }

  let outcome = rule;
  let images = [];
  if (!prior && !outcome && ['listing.create','listing.update'].includes(item.type)) {
    try { images = await downloadImages(gateway,item,deadline); } catch (error) {
      if (error instanceof InvalidMedia) outcome = reject('A_MEDIA');
      else if (error.status === 410 || Date.now() >= deadline) { log('lease_expired'); return; }
      else throw error;
    }
  }

  try {
    if (Date.now() >= deadline) throw new LeaseExpired();
    await transaction(db, async tx => {
      if (prior) {
        const inserted = await one(tx, `INSERT INTO sh_conflicts(scope,request_id,digest)
          VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING request_id`, [config.scope,item.request_id,hash]);
        if (inserted) await enqueue(tx,config,item.request_id,reject('A_KEY_CONFLICT'),{ leaseId: item.lease_id });
        log('idempotency_conflict');
      } else {
        await tx.query(`INSERT INTO sh_jobs(scope,idempotency_key,request_id,type,digest)
          VALUES($1,$2,$3,$4,$5)`, [config.scope,item.idempotency_key,item.request_id,
          typeof item.type === 'string' && /^[a-z.]{1,32}$/.test(item.type) ? item.type : 'invalid',hash]);
        outcome ??= await handle(tx,config,item,images);
        const eventId = await enqueue(tx,config,item.request_id,outcome,{ leaseId: item.lease_id });
        const accountRef = ['listing.create','listing.update','listing.remove'].includes(item.type) && outcome.external_listing_id
          ? item.payload.account_ref : null;
        await tx.query(`UPDATE sh_jobs SET outcome_event_id=$3,account_ref=$4,external_listing_id=$5,outcome=$6
          WHERE scope=$1 AND idempotency_key=$2`,
        [config.scope,item.idempotency_key,eventId,accountRef,outcome.external_listing_id ?? null,outcome.type]);
      }
      if (Date.now() >= deadline) throw new LeaseExpired();
    }, deadline - Date.now());
  } catch (error) {
    if (error instanceof LeaseExpired || Date.now() >= deadline) log('lease_expired');
    else throw error;
  }
}

export function createWorker(pool, config, gateway, log = emit) {
  let verified = false;
  let nextPoll = 0;
  let backoffUntil = 0;
  let failures = 0;
  let nextMaintenance = 0;

  async function claim(db) {
    await db.query(`DELETE FROM sh_claims WHERE scope=$1 AND created_at<=now()-interval '2 minutes'`, [config.scope]);
    const claimId = randomUUID();
    const body = { claim_id: claimId, max_items: config.maxItems, accepted_versions: config.versions };
    await db.query(`INSERT INTO sh_claims(scope,claim_id,body) VALUES($1,$2,$3) ON CONFLICT(scope) DO NOTHING`,
      [config.scope,claimId,JSON.stringify(body)]);
    const page = await one(db,'SELECT * FROM sh_claims WHERE scope=$1',[config.scope]);
    const signal = await one(db,`WITH consumed AS (UPDATE sh_signals SET consumed_at=now()
      WHERE scope=$1 AND consumed_at IS NULL RETURNING received_at)
      SELECT MIN(received_at) AS oldest FROM consumed`, [config.scope]);
    if (signal.oldest) {
      log('webhook_age_ms',{ value: Date.now() - Date.parse(signal.oldest) });
    }
    const { data } = await gateway.request('/v1/requests/claim',page.body, {
      deadline: Date.parse(page.created_at) + CLAIM_REPLAY_MS,
    });
    const receivedAt = Date.now();
    if (!validPage(data) || data.items.length > config.maxItems ||
        Math.abs(receivedAt - Date.parse(data.server_time)) > 300_000 ||
        (data.items.length ? data.poll_after_seconds !== 0 : ![5,300].includes(data.poll_after_seconds))) {
      log('quarantined_page');
      throw new Error('SaleHub invalid claim page');
    }
    log('poll_ok');
    if (!data.items.length) log('poll_empty');
    for (const item of data.items) await processItem(db,config,gateway,item,data.server_time,receivedAt,log);
    await db.query('DELETE FROM sh_claims WHERE scope=$1 AND claim_id=$2',[config.scope,page.claim_id]);
    nextPoll = Date.now() + data.poll_after_seconds * 1000;
  }

  async function tick() {
    if (!config.enabled || Date.now() < backoffUntil) return;
    const db = await pool.connect();
    let locked = false;
    let unsafeConnection = false;
    const disconnected = () => { unsafeConnection = true; };
    db.on('error',disconnected);
    try {
      locked = (await one(db,'SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS ok',[config.scope])).ok;
      if (!locked) return;
      if (!verified) {
        await gateway.whoami();
        verified = true;
      }
      for (let i = 0; i < 5; i++) {
        const outcome = await drainOne(db,config,gateway);
        if (!outcome) break;
        log('outbox_' + outcome);
      }
      if (Date.now() >= nextMaintenance) {
        const stats = await one(db,`SELECT COUNT(*) FILTER (WHERE state='pending')::int AS pending,
          COUNT(*) FILTER (WHERE state='failed')::int AS failed,
          EXTRACT(EPOCH FROM now()-MIN(created_at) FILTER (WHERE state='pending'))::int AS oldest_seconds
          FROM sh_outbox WHERE scope=$1 AND state IN ('pending','failed')`,[config.scope]);
        log('outbox_backlog',stats);
        await db.query("DELETE FROM sh_signals WHERE scope=$1 AND consumed_at<now()-interval '7 days'",[config.scope]);
        await db.query('DELETE FROM sh_link_tokens WHERE scope=$1 AND expires_at<now()',[config.scope]);
        if (!config.paused) {
          const expired = await db.query(`SELECT account_ref FROM sh_accounts WHERE scope=$1 AND
            state='VERIFICATION_REQUIRED' AND expires_at<=now() LIMIT 25`,[config.scope]);
          for (const row of expired.rows) await transaction(db,tx => decideAccount(tx,config,row.account_ref,false,{ expired: true }));
        }
        nextMaintenance = Date.now() + 60_000;
      }
      const hasSignal = !config.paused && Date.now() < nextPoll &&
        await one(db,'SELECT 1 FROM sh_signals WHERE scope=$1 AND consumed_at IS NULL LIMIT 1',[config.scope]);
      if (!config.paused && (Date.now() >= nextPoll || hasSignal)) await claim(db);
      failures = 0;
    } catch (error) {
      if ([401,403].includes(error.status)) verified = false;
      backoffUntil = Date.now() + Math.max(verified ? 0 : 15, retryDelay(error,++failures)) * 1000;
      log([401,403].includes(error.status) ? 'auth_failed' : 'worker_retry', {
        status: Number.isInteger(error.status) ? error.status : null,
        retry_ms: Math.ceil(backoffUntil - Date.now()),
      });
    } finally {
      if (locked && !unsafeConnection) {
        try { await db.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',[config.scope]); }
        catch { unsafeConnection = true; }
      }
      db.removeListener('error',disconnected);
      db.release(unsafeConnection);
    }
  }

  async function run(signal) {
    while (!signal.aborted) {
      try { await tick(); } catch { log('database_unavailable'); }
      await delay(config.enabled ? 1000 : 60_000,undefined,{ signal }).catch(error => {
        if (error.name !== 'AbortError') throw error;
      });
    }
  }

  return { tick, run };
}
