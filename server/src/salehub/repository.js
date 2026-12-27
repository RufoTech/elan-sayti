import { readFile } from 'node:fs/promises';
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';

export async function transaction(db, fn, timeout = 10_000) {
  await db.query('BEGIN');
  try {
    const ms = String(Math.min(10_000, Math.max(1, Math.floor(timeout))));
    await db.query("SELECT set_config('statement_timeout',$1,true),set_config('lock_timeout',$1,true)", [ms]);
    const result = await fn(db);
    await db.query('COMMIT');
    return result;
  } catch (error) {
    await db.query('ROLLBACK').catch(() => {});
    throw error;
  }
}

export async function migrateSaleHub(db, direction = 'up') {
  if (direction !== 'up' && direction !== 'down') throw new Error('Invalid migration direction');
  const sql = await readFile(new URL('./migrations/001.' + direction + '.sql', import.meta.url), 'utf8');
  const client = await db.connect();
  try {
    await transaction(client, async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('salehub-schema'))");
      await tx.query(sql);
    });
  } finally {
    client.release();
  }
}

export async function one(db, sql, values) {
  return (await db.query(sql, values)).rows[0];
}

export const sha = value => createHash('sha256').update(value).digest('hex');

function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

export function digest(item) {
  const payload = { ...item.payload };
  if (item.type === 'account.create' || item.type === 'account.link') {
    for (const field of ['phone', 'name', 'email', 'profile_photo']) delete payload[field];
  }
  return sha(canonical({
    request_id: item.request_id, type: item.type, revision: item.revision ?? null,
    protocol_version: item.protocol_version, schema_version: item.schema_version,
    release_id: item.release_id, allow_charges: item.allow_charges, payload,
  }));
}

export function seal(config, context, value) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', config.dataKey, nonce);
  cipher.setAAD(Buffer.from(config.scope + ':' + context));
  const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), data]);
}

export function open(config, context, value) {
  const decipher = createDecipheriv('aes-256-gcm', config.dataKey, value.subarray(0, 12));
  decipher.setAAD(Buffer.from(config.scope + ':' + context));
  decipher.setAuthTag(value.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(value.subarray(28)), decipher.final()]).toString('utf8'));
}

export async function enqueue(db, config, requestId, outcome, { leaseId, sequence = 1, replaces } = {}) {
  const eventId = randomUUID();
  const body = {
    event_id: eventId, sequence, occurred_at: new Date().toISOString(),
    ...(leaseId ? { lease_id: leaseId } : { request_id: requestId }), ...outcome,
  };
  await db.query(`INSERT INTO sh_outbox(scope,event_id,request_id,sequence,channel,encrypted_body,replaces_event_id)
    VALUES($1,$2,$3,$4,$5,$6,$7)`,
  [config.scope, eventId, requestId, sequence, leaseId ? 'result' : 'event', seal(config, eventId, body), replaces ?? null]);
  return eventId;
}

export async function laterFact(db, config, requestId, outcome) {
  const { next } = await one(db, `SELECT COALESCE(MAX(sequence),0)+1 AS next
    FROM sh_outbox WHERE scope=$1 AND request_id=$2`, [config.scope, requestId]);
  await enqueue(db, config, requestId, outcome, { sequence: next });
}
