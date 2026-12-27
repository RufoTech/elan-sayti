import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID, createHmac } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import sharp from 'sharp';
import { createGateway } from '../gateway.js';
import { SCOPES } from '../config.js';
import { createWorker, processItem } from '../worker.js';
import { one, sha } from '../repository.js';
import { startSimulator } from './simulator.js';

function startApi(env, t) {
  const child = spawn(process.execPath,['index.js'],{ env: { ...process.env,...env,PORT: '0' },stdio: ['ignore','pipe','pipe'] });
  const stopped = once(child,'exit');
  child.stderr.on('data',chunk => process.stderr.write(chunk));
  t.after(async () => {
    if (child.exitCode === null && !child.killed) child.kill();
    await stopped;
  });
  return new Promise((resolve,reject) => {
    const timer = setTimeout(() => reject(new Error('API did not start')),15_000);
    let lines = '';
    child.stdout.on('data',chunk => {
      lines += chunk;
      const port = lines.match(/listening on (\d+)/)?.[1];
      if (port) {
        clearTimeout(timer);
        resolve('http://127.0.0.1:' + port);
      }
    });
    stopped.then(() => {
      clearTimeout(timer);
      reject(new Error('API exited before smoke setup completed'));
    });
  });
}

test('local PostgreSQL, real API and mTLS gateway lifecycle', { timeout: 60_000 }, async t => {
  assert(process.env.SALEHUB_TEST_DATABASE_URL,'Set SALEHUB_TEST_DATABASE_URL to a dedicated local PostgreSQL database');
  const database = new URL(process.env.SALEHUB_TEST_DATABASE_URL);
  assert(['localhost','127.0.0.1','[::1]'].includes(database.hostname),'Smoke requires a loopback PostgreSQL host');
  const base = new pg.Pool({ connectionString: database.href });
  const schema = 'smoke_' + randomUUID().replaceAll('-','');
  await base.query('CREATE SCHEMA ' + schema);
  database.searchParams.set('options','-csearch_path=' + schema);
  const pool = new pg.Pool({ connectionString: database.href });
  t.after(async () => {
    await pool.end();
    await base.query('DROP SCHEMA ' + schema + ' CASCADE');
    await base.end();
  });

  const sim = await startSimulator(t);
  const { state,origin,tls } = sim;
  const secret = randomBytes(32).toString('hex');
  const dataKey = randomBytes(32);
  const jwtSecret = randomBytes(32).toString('hex');
  const scope = 'sandbox:' + state.identity.partner_id;
  const apiEnv = {
    DATABASE_URL: database.href, JWT_SECRET: jwtSecret,
    SALEHUB_ENABLED: 'true', SALEHUB_PAUSED: 'false', SALEHUB_ENV: 'sandbox',
    SALEHUB_INLINE_WORKER: 'false',
    SALEHUB_PARTNER_ID: state.identity.partner_id, SALEHUB_WEBHOOK_SECRET: secret,
    SALEHUB_DATA_KEY: dataKey.toString('hex'), SALEHUB_MODERATOR_IDS: '1',
  };
  const api = await startApi(apiEnv,t);
  assert.equal((await fetch(api + '/api/health')).status,200);
  const { default: jwt } = await import('jsonwebtoken');
  const user = async email => one(pool,"INSERT INTO users(email,name,verified) VALUES($1,'Smoke',true) RETURNING *",[email]);
  const adminUser = await user('moderator@local.test');
  const seller = await user('seller@local.test');
  const session = user => 'Bearer ' + jwt.sign({ uid: user.id,email: user.email },jwtSecret);
  const admin = session(adminUser);
  const sellerAuth = session(seller);
  const post = (path,body,authorization,method = 'POST') => fetch(api + path,{
    method,headers: { 'Content-Type': 'application/json', ...(authorization && { Authorization: authorization }) },
    body: JSON.stringify(body),
  });
  const nativeCategory = await one(pool,"SELECT id FROM categories WHERE slug='elektronika'");
  const native = await post('/api/listings',{
    category_id: nativeCategory.id,title: 'Adi elan',price: 100,phone: '+994501234567',
    images: ['https://example.test/phone.png'],
  },sellerAuth);
  assert.equal(native.status,201);
  const nativeId = (await native.json()).id;
  const nativeRoute = '/api/listings/' + nativeId;
  assert.equal((await fetch(api + nativeRoute)).status,200);
  assert.equal((await post(nativeRoute,{ status: 'inactive' },sellerAuth,'PUT')).status,200);
  assert.equal((await fetch(api + nativeRoute)).status,404);
  assert.equal((await post(nativeRoute,{},sellerAuth,'DELETE')).status,200);

  const mapping = JSON.parse(readFileSync(new URL('./pilot-mapping.json',import.meta.url)));
  mapping.release_id = randomUUID();
  const config = {
    enabled: true,paused: false,environment: 'sandbox',scope,partnerId: state.identity.partner_id,
    clientId: 'elan-sayti-blush-sandbox',gateway: origin,tokenUrl: new URL('/token',origin),tls,dataKey,
    scopes: SCOPES,versions: ['1.0'],maxItems: 1,mapping,releaseId: mapping.release_id,publicApi: new URL(api),
  };
  const log = [];
  const worker = cfg => createWorker(pool,cfg,createGateway(cfg),(metric,values) => log.push({ metric,values }));
  let active = worker(config);
  const backupWorker = worker(config);
  const outcomes = requestId => [...state.results.values()].filter(item => item.requestId === requestId).map(item => item.body);

  async function signal(event = { event_id: randomUUID(),type: 'work.available',sent_at: new Date().toISOString() }, valid = true) {
    const raw = JSON.stringify(event);
    const stamp = Math.floor(Date.now() / 1000);
    const signature = createHmac('sha256',valid ? secret : 'bad').update(stamp + '.').update(raw).digest('hex');
    return fetch(api + '/integrations/salehub/work',{
      method: 'POST',body: raw,headers: { 'Content-Type': 'application/json','EH-Signature': 't=' + stamp + ',v1=' + signature },
    });
  }

  function item(type,payload,revision,other = {}) {
    return {
      request_id: randomUUID(),idempotency_key: randomUUID(),lease_id: randomUUID(),type,payload,
      protocol_version: '1.0',schema_version: '1.0.0',release_id: config.releaseId,allow_charges: false,
      lease_until: new Date(Date.now() + 45_000).toISOString(), expires_at: new Date(Date.now() + 240_000).toISOString(),
      ...(revision !== undefined && { revision }), ...other,
    };
  }

  async function submit(job,{ wake = true } = {}) {
    state.queued.push(job);
    if (wake) assert.equal((await signal()).status,204);
    await Promise.all([active.tick(),backupWorker.tick()]);
    await active.tick();
    return outcomes(job.request_id);
  }
  const reactivate = () => { active = worker(config); };

  const event = { event_id: randomUUID(),type: 'work.available',sent_at: new Date().toISOString() };
  assert.equal((await signal(event,false)).status,401);
  assert.equal((await signal({ ...event,unknown: true })).status,400);
  assert.equal((await signal(event)).status,204);
  assert.equal((await signal(event)).status,204);
  assert.equal(Number((await one(pool,'SELECT count(*) FROM sh_signals WHERE event_id=$1',[event.event_id])).count),1);
  assert.equal((await fetch(api + '/api/salehub/moderation',{ headers: { Authorization: sellerAuth } })).status,403);

  await active.tick();
  const accountJob = item('account.create',{ subject_ref: 'salehub-only',consent_ref: randomUUID() });
  state.queued.push(accountJob);
  await active.tick();
  assert.equal(outcomes(accountJob.request_id).length,0);
  await delay(5050);
  await active.tick();
  await active.tick();
  const [pending] = outcomes(accountJob.request_id);
  assert.equal(pending.type,'VERIFICATION_REQUIRED');
  const account = await one(pool,'SELECT * FROM sh_accounts WHERE scope=$1 AND subject_ref=$2',[scope,'salehub-only']);
  assert.equal((await post('/api/salehub/moderation/account/' + account.account_ref,{ approved:true },admin)).status,204);
  await active.tick();
  assert.equal(outcomes(accountJob.request_id)[1].type,'CONNECTED');
  const [connected] = await submit(item('account.recheck',{ account_ref: account.account_ref }));
  assert.equal(connected.account_ref,account.account_ref);

  const correlation = randomUUID();
  const linkJob = item('account.link',{ subject_ref: 'existing',consent_ref: randomUUID(),correlation_token: correlation });
  assert.equal((await submit(linkJob))[0].type,'VERIFICATION_REQUIRED');
  const linked = await one(pool,'SELECT * FROM sh_accounts WHERE scope=$1 AND subject_ref=$2',[scope,'existing']);
  const confirm = authorization => post('/api/salehub/confirm-link',{ correlation_token: correlation },authorization);
  assert.equal((await post('/api/salehub/moderation/account/' + linked.account_ref,{ approved:true },admin)).status,409);
  assert.equal((await confirm()).status,401);
  assert.equal((await confirm(sellerAuth)).status,204);
  assert.equal((await confirm(sellerAuth)).status,409);
  assert.equal((await post('/api/salehub/moderation/account/' + linked.account_ref,{ approved:true },admin)).status,204);
  await active.tick();
  assert.equal(outcomes(linkJob.request_id)[1].correlation_token,correlation);
  assert.equal((await one(pool,'SELECT token_encrypted FROM sh_accounts WHERE account_ref=$1',[linked.account_ref])).token_encrypted,null);
  const reusedCode = item('account.link',{ subject_ref: 'another-account',consent_ref: randomUUID(),correlation_token: correlation });
  assert.equal((await submit(reusedCode))[0].error_code,'A104');

  const png = await sharp({ create: { width: 4,height: 3,channels: 3,background: 'blue' } }).png().toBuffer();
  const media = { ref: randomUUID(),sha256: sha(png),mime: 'image/png',width: 4,height: 3,position: 0 };
  state.media.set(media.ref,{ ...media,data: png });
  const payload = {
    account_ref: linked.account_ref,operation: 'listing.create',external_category: 'diger-umumi',
    title: 'Lokal pilot elan',description: 'Lokal sınaq elanı',price_minor: 225000,currency: 'AZN',
    fields: {},media: [media],
    mapping: { id: 'elan-diger-umumi',version: '1' },contact_phone: '+994501234567',
  };
  assert.equal((await submit(item('listing.create',payload,1,{ allow_charges: true })))[0].error_code,'A_UNSUPPORTED');
  assert.equal((await submit(item('listing.create',{ ...payload,media:[{ ...media,sha256: '0'.repeat(64) }] },1)))[0].error_code,'A_MEDIA');
  const write = item('listing.create',payload,1);
  const [created] = await submit(write);
  assert.equal(created.type,'IN_REVIEW');
  const listingId = created.external_listing_id;
  const row = await one(pool,'SELECT * FROM sh_listings WHERE external_listing_id=$1',[listingId]);
  const listingRoute = '/api/listings/' + row.local_listing_id;
  const moderationRoute = '/api/salehub/moderation/listing/' + listingId;
  const moderate = (revision,approved = true) => post(moderationRoute,{ approved,revision },admin);
  assert.equal((await fetch(api + listingRoute)).status,404);
  assert.equal((await fetch(api + '/api/salehub/moderation/media/' + listingId + '/0',{ headers: { Authorization: admin } })).status,200);
  assert.equal((await moderate(1)).status,204);
  await active.tick();
  const publicListing = await (await fetch(api + listingRoute)).json();
  assert.equal(publicListing.listing.price,'2250.00');
  assert.equal(publicListing.listing.category_slug,'digər');
  assert.equal(publicListing.listing.subcategory_slug,'digər-umumi');
  assert.equal((await fetch(publicListing.listing.images[0])).headers.get('content-type'),'image/png');
  assert.equal((await post(listingRoute,{ status: 'active' },sellerAuth,'PUT')).status,403);
  assert.equal((await post(listingRoute,{},sellerAuth,'DELETE')).status,403);
  assert.equal(outcomes(write.request_id)[1].type,'PUBLISHED');

  const status = item('listing.status',{ account_ref: linked.account_ref,original_request_id: write.request_id,
    external_listing_id: listingId },1);
  assert.equal((await submit(status))[0].type,'PUBLISHED');
  const updated = { ...payload,operation: 'listing.update',external_listing_id: listingId,expected_revision: 1,title: 'Pilot elan yeniləndi' };
  assert.equal((await submit(item('listing.update',{ ...updated,account_ref: account.account_ref },2)))[0].error_code,'A104');
  assert.equal((await submit(item('listing.update',{ ...updated,contact_phone: '+994501234568' },2)))[0].error_code,'A104');
  const revision = item('listing.update',updated,2);
  assert.equal((await submit(revision))[0].external_listing_id,listingId);
  assert.equal((await fetch(api + listingRoute)).status,404);
  assert.equal((await submit(item('listing.update',updated,2)))[0].error_code,'A104');
  assert.equal((await moderate(1)).status,409);
  assert.equal((await moderate(2,false)).status,204);
  await active.tick();
  assert.equal(outcomes(revision.request_id)[1].type,'REJECTED');
  assert.equal((await submit(item('listing.remove',{ account_ref: linked.account_ref,external_listing_id: listingId,revision: 2 },2)))[0].type,'REMOVED');
  assert.equal((await fetch(api + listingRoute)).status,404);
  assert.equal((await fetch(publicListing.listing.images[0])).status,404);

  const copy = { ...write,lease_id: randomUUID() };
  assert.equal((await submit(copy)).length,2);
  assert.equal(Number((await one(pool,'SELECT count(*) FROM sh_listings')).count),1);
  const collide = item('listing.create',payload,1,{ idempotency_key: write.idempotency_key });
  assert.equal((await submit(collide))[0].error_code,'A_KEY_CONFLICT');
  const expired = item('listing.create',payload,1,{ lease_until: new Date(Date.now()-1000).toISOString() });
  assert.equal((await submit(expired)).length,0);
  assert(log.some(entry => entry.metric === 'lease_expired'));

  const directClient = await pool.connect();
  const unlink = item('account.unlink',{ account_ref: linked.account_ref });
  try {
    state.leases.set(unlink.request_id,unlink);
    await processItem(directClient,config,createGateway(config),unlink,new Date().toISOString(),Date.now());
  } finally { directClient.release(); }

  const paused = worker({ ...config,paused: true });
  const claims = state.claimBodies.length;
  state.failResult = 429;
  await paused.tick();
  let attempt = state.resultAttempts.at(-1);
  assert.equal(attempt.requestId,unlink.request_id);
  assert((await one(pool,`SELECT next_attempt_at>now()+interval '2 seconds' AS delayed FROM sh_outbox
    WHERE scope=$1 AND event_id=$2`,[scope,attempt.body.event_id])).delayed);
  for (const failure of [503,409]) {
    await pool.query('UPDATE sh_outbox SET next_attempt_at=now() WHERE scope=$1 AND state=\'pending\'',[scope]);
    state.failResult = failure;
    if (failure === 409) state.loseAck = true;
    await paused.tick();
    assert.equal(state.resultAttempts.findLast(entry => entry.body.lease_id)?.text,attempt.text);
  }
  const replacement = outcomes(unlink.request_id)[0];
  assert.notEqual(replacement.event_id,attempt.body.event_id);
  assert.equal(replacement.occurred_at,attempt.body.occurred_at);
  assert.equal(replacement.type,'DISCONNECTED');

  await pool.query('UPDATE sh_outbox SET next_attempt_at=now() WHERE scope=$1 AND state=\'pending\'',[scope]);
  await worker({ ...config,paused: true }).tick();
  assert.equal(state.resultAttempts.at(-1).body.event_id,replacement.event_id);
  assert.equal(outcomes(unlink.request_id).length,1);
  assert.equal(state.claimBodies.length,claims);
  assert.equal((await one(pool,'SELECT id FROM users WHERE id=$1',[seller.id])).id,seller.id);

  state.failClaim = true;
  reactivate();
  await active.tick();
  const failedClaim = state.claimBodies.at(-1);
  reactivate();
  await active.tick();
  assert.deepEqual(state.claimBodies.at(-1),failedClaim);
  assert(log.some(entry => entry.metric === 'poll_empty'));
  assert(log.some(entry => entry.metric === 'duplicate_job'));
  assert(log.some(entry => entry.metric === 'idempotency_conflict'));
  assert.deepEqual(state.problems,[]);

  const mappingFile = join(dirname(sim.files.cert),'mapping.json');
  writeFileSync(mappingFile,JSON.stringify(mapping));
  const inlineJob = item('account.recheck',{ account_ref: account.account_ref });
  state.queued.push(inlineJob);
  const combinedApi = await startApi({
    ...apiEnv, SALEHUB_INLINE_WORKER: 'true', SALEHUB_CLIENT_ID: config.clientId,
    SALEHUB_GATEWAY: origin.href, SALEHUB_TOKEN_URL: config.tokenUrl.href,
    SALEHUB_PUBLIC_API_ORIGIN: origin.href, SALEHUB_RELEASE_ID: mapping.release_id,
    SALEHUB_SCOPES: SCOPES.join(' '), SALEHUB_ACCEPTED_VERSIONS: '1.0', SALEHUB_MAX_ITEMS: '1',
    SALEHUB_CERT_FILE: sim.files.cert, SALEHUB_KEY_FILE: sim.files.key, SALEHUB_CA_FILE: sim.files.ca,
    SALEHUB_MAPPING_FILE: mappingFile,
  },t);
  assert.equal((await fetch(combinedApi + '/api/health')).status,200);
  for (let i = 0; i < 30 && !outcomes(inlineJob.request_id).length; i++) await delay(200);
  assert.equal(outcomes(inlineJob.request_id)[0]?.type,'CONNECTED');
  assert.deepEqual(state.problems,[]);
});
