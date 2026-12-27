import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { verify } from '../signature.js';
import { createGateway } from '../gateway.js';
import { readConfig, SCOPES } from '../config.js';
import { safeJson, validWebhook, validateMapping } from '../schemas.js';
import { digest, open, seal } from '../repository.js';
import { validateBusiness } from '../handlers.js';
import { retryDelay } from '../outbox.js';
import { startSimulator } from './simulator.js';

test('HMAC over raw bytes, rotation, timestamp, and schema', () => {
  const secret = randomBytes(32).toString('hex');
  const event = { event_id: randomUUID(),type: 'work.available',sent_at: new Date().toISOString() };
  const raw = Buffer.from(JSON.stringify(event));
  const t = Math.floor(Date.now() / 1000);
  const mac = createHmac('sha256',secret).update(t + '.').update(raw).digest('hex');
  const header = 't=' + t + ',v1=' + '0'.repeat(64) + ',v1=' + mac;
  assert(verify(raw,header,[randomBytes(32).toString('hex'),secret],t * 1000));
  assert(!verify(Buffer.concat([raw,Buffer.from(' ')]),header,[secret],t * 1000));
  assert(!verify(raw,header,[secret],(t + 301) * 1000));
  assert(!verify(raw,header,['short'],t * 1000));
  assert(validWebhook(event));
  assert(!validWebhook({ ...event,extra: true }));
  assert(!safeJson(JSON.parse('{"payload":{"__proto__":1}}')));
});

test('canonical digest ignores optional profile changes and new leases; authenticated storage is scoped', () => {
  const item = { request_id: randomUUID(),type: 'account.create',payload: { subject_ref: 'a',phone: '+994501234567',name: 'İlk' } };
  assert.equal(digest(item),digest({ ...item,lease_id: randomUUID(),payload: { name: 'Son',subject_ref: 'a' } }));
  assert.notEqual(digest(item),digest({ ...item,payload: { subject_ref: 'b' } }));
  const config = { scope: 'test',dataKey: randomBytes(32) };
  const sealed = seal(config,'event',{ type: 'CONNECTED' });
  assert.deepEqual(open(config,'event',sealed),{ type: 'CONNECTED' });
  assert.throws(() => open(config,'other-event',sealed));
});

test('integration defaults to paused and rejects charges, unknown fields, and imprecise prices', () => {
  assert.equal(readConfig({}).enabled,false);
  assert.equal(readConfig({}).paused,true);
  const template = JSON.parse(readFileSync(new URL('./pilot-mapping.json',import.meta.url)));
  assert(!validateMapping(template));
  const mapping = { ...template, release_id: randomUUID() };
  assert(validateMapping(mapping));
  const config = { releaseId: mapping.release_id,versions: ['1.0'],mapping };
  const item = { type: 'listing.create',allow_charges: false,release_id: mapping.release_id,
    protocol_version: '1.0',schema_version: '1.0.0',revision: 1,
    payload: { account_ref: randomUUID(),external_category: 'diger-umumi',title: 'Pilot elan',description: 'Nümunə',
      currency: 'AZN',price_minor: 225000,mapping: { id: 'elan-diger-umumi',version: '1' },
      fields: {},media: [{ ref: randomUUID(),position: 0,width: 1,height: 1,mime: 'image/png' }] } };
  assert.equal(validateBusiness(config,item),null);
  assert.equal(validateBusiness(config,{ ...item,allow_charges: true }).error_code,'A_UNSUPPORTED');
  for (const payload of [{ price_minor: 1.5 },{ price_minor: Number.MAX_SAFE_INTEGER },{ fields: { vip: true } }]) {
    assert.equal(validateBusiness(config,{ ...item,payload: { ...item.payload,...payload } }).type,'REJECTED');
  }
  assert(retryDelay({ retryAfter: '300' },1) >= 300);
});

test('mTLS client binding, coalesced token, exact scope and environment', async t => {
  const { state,origin,tls,wrongTls } = await startSimulator(t);
  const config = { tls,gateway: origin,tokenUrl: new URL('/token',origin),
    clientId: 'elan-sayti-blush-sandbox',partnerId: state.identity.partner_id,environment: 'sandbox',scopes: SCOPES };
  const gateway = createGateway(config);
  await Promise.all([gateway.whoami(),gateway.whoami()]);
  assert.equal(state.issues,1);
  state.identity.scopes.pop();
  await assert.rejects(gateway.whoami(),{ status: 403 });
  state.identity.scopes = [...SCOPES];
  state.identity.environment = 'production';
  await assert.rejects(gateway.whoami(),{ status: 403 });
  await assert.rejects(createGateway({ ...config,tls: wrongTls }).whoami(),{ status: 403 });
  assert.deepEqual(state.problems,[]);
});
