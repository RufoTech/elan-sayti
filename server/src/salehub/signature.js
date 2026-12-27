import { createHmac, timingSafeEqual } from 'node:crypto';

export function verify(raw, header, secrets, now = Date.now()) {
  if (!Buffer.isBuffer(raw) || typeof header !== 'string' ||
      !/^t=[0-9]{1,12}(,v1=[0-9a-f]{64}){1,2}$/.test(header)) return false;
  const [timestamp, ...signatures] = header.split(',');
  const t = timestamp.slice(2);
  if (Math.abs(Math.floor(now / 1000) - Number(t)) > 300) return false;
  return secrets.some(secret => {
    const key = Buffer.from(secret.trim(), 'utf8');
    if (key.length < 32) return false;
    const mac = createHmac('sha256', key).update(t + '.').update(raw).digest();
    return signatures.some(signature => timingSafeEqual(mac, Buffer.from(signature.slice(3), 'hex')));
  });
}
