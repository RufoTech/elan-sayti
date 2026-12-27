import { readFileSync } from 'node:fs';
import { isUuid, validateMapping } from './schemas.js';

export const SCOPES = ['claims.read', 'results.write', 'events.write', 'media.read'];

function fail(name) {
  throw new Error('SaleHub config: ' + name);
}

function httpsUrl(value, name, originOnly = false) {
  let url;
  try { url = new URL(value); } catch { fail(name); }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash ||
      (originOnly && (url.pathname !== '/' || url.search))) fail(name);
  return url;
}

export function readConfig(env = process.env, { worker = false, probe = false } = {}) {
  const enabled = env.SALEHUB_ENABLED === 'true';
  const paused = env.SALEHUB_PAUSED !== 'false';
  const environment = env.SALEHUB_ENV || 'sandbox';
  const partnerId = env.SALEHUB_PARTNER_ID;
  const scope = isUuid(partnerId) ? environment + ':' + partnerId : null;
  const clientId = env.SALEHUB_CLIENT_ID;
  const releaseId = env.SALEHUB_RELEASE_ID;
  const secrets = [env.SALEHUB_WEBHOOK_SECRET, env.SALEHUB_WEBHOOK_PREVIOUS_SECRET]
    .filter(Boolean).map(secret => secret.trim());
  const dataKey = /^[0-9a-f]{64}$/i.test(env.SALEHUB_DATA_KEY || '')
    ? Buffer.from(env.SALEHUB_DATA_KEY, 'hex') : null;
  const moderators = (env.SALEHUB_MODERATOR_IDS || '').split(',').filter(Boolean).map(Number);
  const config = { enabled, paused, environment, partnerId, scope, clientId, releaseId, secrets, dataKey, moderators };

  if (!enabled && !probe) return config;
  if (!['sandbox', 'production'].includes(environment)) fail('SALEHUB_ENV');
  if (!scope) fail('SALEHUB_PARTNER_ID');
  if (!dataKey) fail('SALEHUB_DATA_KEY');
  if (!moderators.length || moderators.some(id => !Number.isSafeInteger(id) || id < 1)) fail('SALEHUB_MODERATOR_IDS');
  if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) fail('JWT_SECRET');
  if (!worker && (!secrets.length || secrets.some(secret => Buffer.byteLength(secret) < 32))) fail('SALEHUB_WEBHOOK_SECRET');
  if (!worker) return config;

  if (!clientId) fail('SALEHUB_CLIENT_ID');
  if (!isUuid(releaseId)) fail('SALEHUB_RELEASE_ID');
  const scopes = (env.SALEHUB_SCOPES || SCOPES.join(' ')).split(/\s+/).filter(Boolean);
  if (scopes.length !== SCOPES.length || !SCOPES.every(s => scopes.includes(s))) fail('SALEHUB_SCOPES');
  const versions = (env.SALEHUB_ACCEPTED_VERSIONS || '1.0').split(',').map(v => v.trim());
  if (versions.length !== 1 || versions[0] !== '1.0') fail('SALEHUB_ACCEPTED_VERSIONS');
  const maxItems = Number(env.SALEHUB_MAX_ITEMS || '1');
  if (maxItems !== 1) fail('SALEHUB_MAX_ITEMS');
  const gateway = httpsUrl(env.SALEHUB_GATEWAY, 'SALEHUB_GATEWAY', true);
  const tokenUrl = httpsUrl(env.SALEHUB_TOKEN_URL, 'SALEHUB_TOKEN_URL');
  const publicApi = httpsUrl(env.SALEHUB_PUBLIC_API_ORIGIN, 'SALEHUB_PUBLIC_API_ORIGIN', true);
  function file(name) {
    try { return readFileSync(env[name]); } catch { fail(name); }
  }
  let mapping;
  try { mapping = JSON.parse(file('SALEHUB_MAPPING_FILE')); } catch { fail('SALEHUB_MAPPING_FILE'); }
  if (!validateMapping(mapping) || mapping.release_id !== releaseId) fail('SALEHUB_MAPPING_FILE');
  const tls = { cert: file('SALEHUB_CERT_FILE'), key: file('SALEHUB_KEY_FILE'), ca: file('SALEHUB_CA_FILE') };
  return { ...config, gateway, tokenUrl, publicApi, tls, scopes, versions, maxItems, mapping };
}
