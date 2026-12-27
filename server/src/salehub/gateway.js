import https from 'node:https';

export class GatewayError extends Error {
  constructor(message, status, code, retryAfter) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

function send(config, url, { body, headers, binary, deadline }) {
  const timeout = Math.min(15_000, (deadline ?? Infinity) - Date.now());
  if (timeout <= 0) throw new GatewayError('SaleHub deadline');
  return new Promise((resolve, reject) => {
    const req = https.request(url, {
      ...config.tls, rejectUnauthorized: true, minVersion: 'TLSv1.2', agent: false,
      method: body === undefined ? 'GET' : 'POST', headers, signal: AbortSignal.timeout(timeout),
    }, res => {
      const parts = [];
      let bytes = 0;
      const successful = res.statusCode >= 200 && res.statusCode < 300;
      const limit = binary && successful ? 8 * 1024 * 1024 : 1024 * 1024;
      res.on('error', reject);
      res.on('data', chunk => {
        bytes += chunk.length;
        if (bytes > limit) {
          res.destroy(new GatewayError('SaleHub response too large', res.statusCode, 'LOCAL_SIZE'));
        } else {
          parts.push(chunk);
        }
      });
      res.on('end', () => {
        const buf = Buffer.concat(parts);
        if (binary && successful) return resolve({ buf, headers: res.headers });
        let data;
        try { data = JSON.parse(buf.toString('utf8')); } catch { /* HTTP status still applies */ }
        if (!successful) {
          return reject(new GatewayError('SaleHub HTTP ' + res.statusCode, res.statusCode,
            data?.code, res.headers['retry-after']));
        }
        if (!data || typeof data !== 'object') return reject(new GatewayError('SaleHub invalid JSON'));
        resolve({ data, status: res.statusCode });
      });
    });
    req.on('error', reject);
    req.end(body);
  });
}

export function createGateway(config) {
  let token;
  let refreshing;

  async function issue(deadline) {
    const started = Date.now();
    const body = new URLSearchParams({
      grant_type: 'client_credentials', client_id: config.clientId, scope: config.scopes.join(' '),
    }).toString();
    const { data } = await send(config, config.tokenUrl, {
      body, deadline, headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) },
    });
    if (typeof data.access_token !== 'string' || !data.access_token || /[^\x21-\x7e]/.test(data.access_token) ||
        !Number.isFinite(data.expires_in) || data.expires_in <= 0) throw new GatewayError('SaleHub invalid token');
    token = { value: data.access_token, refreshAt: started + data.expires_in * 1000 - Math.min(30, data.expires_in / 2) * 1000 };
    return token;
  }

  async function currentToken(deadline) {
    if (token && Date.now() < token.refreshAt) return token;
    refreshing ??= issue(deadline).finally(() => { refreshing = null; });
    return refreshing;
  }

  async function request(path, data, { binary = false, deadline } = {}) {
    const url = new URL(path, config.gateway);
    if (url.origin !== config.gateway.origin || !url.pathname.startsWith('/v1/')) {
      throw new GatewayError('SaleHub invalid endpoint');
    }
    const body = data === undefined ? undefined : JSON.stringify(data);
    const withToken = async used => {
      const headers = { Authorization: 'Bearer ' + used.value };
      if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
        headers['Content-Length'] = Buffer.byteLength(body);
      }
      return send(config, url, { body, headers, binary, deadline });
    };
    const used = await currentToken(deadline);
    try { return await withToken(used); } catch (error) {
      if (error.status !== 401) throw error;
      if (token === used) token = null;
      return withToken(await currentToken(deadline));
    }
  }

  async function whoami() {
    const { data } = await request('/v1/whoami');
    const scopes = typeof data.scopes === 'string' ? data.scopes.split(/\s+/) : data.scopes;
    if (data.partner_id !== config.partnerId || data.environment !== config.environment ||
        !Array.isArray(scopes) || scopes.length !== config.scopes.length ||
        !config.scopes.every(scope => scopes.includes(scope))) {
      throw new GatewayError('SaleHub identity mismatch', 403);
    }
  }

  return { request, whoami };
}
