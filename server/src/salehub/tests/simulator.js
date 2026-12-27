import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:https';
import { once } from 'node:events';
import { mkdtempSync,readFileSync,rmSync,writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { X509Certificate, randomBytes, randomUUID } from 'node:crypto';
import { SCOPES } from '../config.js';
import { validClaimRequest, validEvent, validResult } from '../schemas.js';

export async function startSimulator(t) {
  const dir = mkdtempSync(join(tmpdir(),'elan-salehub-test-'));
  t.after(() => rmSync(dir,{ recursive: true,force: true }));
  const openssl = process.env.OPENSSL_BIN || (process.platform === 'win32'
    ? 'C:/Program Files/Git/usr/bin/openssl.exe' : 'openssl');
  const run = (...args) => execFileSync(openssl,args,{ cwd: dir,stdio: 'pipe' });
  run('req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-noenc','-keyout','ca.key','-out','ca.pem',
    '-days','2','-subj','/CN=SaleHub local test CA');
  for (const name of ['server','client','wrong']) {
    run('req','-new','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-noenc',
      '-keyout',name + '.key','-out',name + '.csr','-subj','/CN=' + name);
    writeFileSync(join(dir,'ext.cnf'),name === 'server'
      ? 'subjectAltName=DNS:localhost,IP:127.0.0.1\nextendedKeyUsage=serverAuth\n'
      : 'extendedKeyUsage=clientAuth\n');
    run('x509','-req','-in',name + '.csr','-CA','ca.pem','-CAkey','ca.key','-CAcreateserial','-days','1',
      '-extfile','ext.cnf','-out',name + '.pem');
  }
  const file = name => readFileSync(join(dir,name));
  const ca = file('ca.pem');
  const tlsFor = name => ({ ca,cert: file(name + '.pem'),key: file(name + '.key') });
  const clientFingerprint = new X509Certificate(file('client.pem')).fingerprint256;
  const state = {
    queued: [], leases: new Map(), claims: new Map(), claimBodies: [], results: new Map(), resultAttempts: [],
    media: new Map(), problems: [], issues: 0, identity: { partner_id: randomUUID(),environment: 'sandbox',scopes: [...SCOPES] },
  };
  const token = randomBytes(32).toString('hex');
  const json = (res,status,data) => res.writeHead(status,{ 'Content-Type': 'application/json' }).end(JSON.stringify(data));

  const server = createServer({ ...tlsFor('server'),requestCert: true,rejectUnauthorized: true }, async (req,res) => {
    try {
      if (req.socket.getPeerCertificate().fingerprint256 !== clientFingerprint) return json(res,403,{ code: 'test-client' });
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const text = Buffer.concat(chunks).toString();
      if (req.url === '/token') {
        const p = new URLSearchParams(text);
        assert.equal(p.get('grant_type'),'client_credentials');
        assert.equal(p.get('client_id'),'elan-sayti-blush-sandbox');
        assert.equal(p.get('scope'),SCOPES.join(' '));
        state.issues++;
        return json(res,200,{ access_token: token,expires_in: 60,token_type: 'Bearer' });
      }
      if (req.headers.authorization !== 'Bearer ' + token) return json(res,401,{});
      if (req.url === '/v1/whoami') return json(res,200,state.identity);
      if (req.url === '/v1/requests/claim') {
        const body = JSON.parse(text);
        assert(validClaimRequest(body));
        state.claimBodies.push(body);
        if (state.failClaim) {
          state.failClaim = false;
          res.destroy();
          return;
        }
        if (!state.claims.has(body.claim_id)) {
          state.claims.set(body.claim_id,state.queued.splice(0,body.max_items));
        }
        const items = state.claims.get(body.claim_id);
        for (const item of items) state.leases.set(item.request_id,item);
        return json(res,200,{ items,server_time: new Date().toISOString(),poll_after_seconds: items.length ? 0 : 5 });
      }

      const media = req.url.match(/^\/v1\/requests\/([^/]+)\/media\/([^/]+)$/);
      if (media) {
        const current = state.leases.get(media[1]);
        const photo = state.media.get(media[2]);
        if (!current || !photo) return json(res,404,{});
        if (Date.parse(current.lease_until) <= Date.now()) return json(res,410,{ code: 'EH_LEASE_EXPIRED' });
        return res.writeHead(200,{ 'Content-Type': photo.mime,'X-Content-SHA256': photo.sha256 }).end(photo.data);
      }

      const result = req.url.match(/^\/v1\/requests\/([^/]+)\/result$/);
      if (result || req.url === '/v1/events') {
        const body = JSON.parse(text);
        const requestId = result?.[1] ?? body.request_id;
        assert((result ? validResult : validEvent)(body));
        state.resultAttempts.push({ requestId,body,text });
        if (state.results.has(body.event_id)) {
          assert.equal(state.results.get(body.event_id).text,text);
          return json(res,200,{ accepted: true,duplicate: true,operation_state: body.type });
        }
        if (state.failResult) {
          const failure = state.failResult;
          state.failResult = null;
          if (failure === 429) res.setHeader('Retry-After','4');
          if (failure === 409) return json(res,409,{ code: 'EH_LEASE_STALE' });
          if (failure === 202) return json(res,202,{ accepted: true,conflict: true });
          return json(res,failure,{});
        }
        if (result) {
          const item = state.leases.get(requestId);
          if (!item || item.lease_id !== body.lease_id || Date.parse(item.lease_until) <= Date.now()) {
            return json(res,409,{ code: 'EH_LEASE_STALE' });
          }
        }
        state.results.set(body.event_id,{ requestId,body,text });
        if (state.loseAck) {
          state.loseAck = false;
          res.destroy();
          return;
        }
        return json(res,200,{ accepted: true,duplicate: false,operation_state: body.type });
      }
      return json(res,404,{});
    } catch (error) {
      state.problems.push(error);
      res.destroy();
    }
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = new URL('https://127.0.0.1:' + server.address().port);
  const files = { cert: join(dir,'client.pem'),key: join(dir,'client.key'),ca: join(dir,'ca.pem') };
  return { state,origin,files,tls: tlsFor('client'),wrongTls: tlsFor('wrong') };
}
