import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import pool from './db.js';

const OTP_TTL_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const DAILY_LIMIT = 10;
const WINDOW_MS = 24 * 60 * 60 * 1000;

export const generateOtp = () => crypto.randomInt(100000, 1000000).toString();

export async function sendOtpEmail(email, code) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.log(`[DEV] OTP for ${email}: ${code}`);
    return;
  }
  const from = process.env.RESEND_FROM || 'Elan <onboarding@resend.dev>';
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from,
      to: email,
      subject: `${code} — giriş kodunuz`,
      html: `<div style="font-family:sans-serif;max-width:480px;margin:auto;padding:24px">
        <h2 style="margin:0 0 16px">Giriş kodu</h2>
        <p>Hesabınıza giriş üçün təsdiq kodunuz:</p>
        <div style="font-size:32px;letter-spacing:8px;font-weight:bold;background:#f4f4f5;border-radius:12px;padding:16px;text-align:center">${code}</div>
        <p style="color:#71717a;font-size:13px;margin-top:16px">Kod 5 dəqiqə ərzində etibarlıdır. Bu sorğunu siz etməmisinizsə, bu e-poçtu önəmsəyin.</p>
      </div>`,
    }),
  });
  if (!res.ok) throw new Error(`Resend error: ${res.status} ${await res.text()}`);
}

/**
 * Atomically reserves one OTP send per email: at most one per 60s cooldown
 * and 10 per rolling 24h. Returns { ok } or { ok:false, retryAfterSec }.
 * Ported from Oyna's OtpService budget logic.
 */
export async function issueOtp(email) {
  const now = new Date();
  const code = generateOtp();
  const hash = await bcrypt.hash(code, 8);
  const expires = new Date(now.getTime() + OTP_TTL_MS);

  const { rows } = await pool.query('SELECT * FROM otps WHERE email=$1', [email]);
  const row = rows[0];
  if (row) {
    const sinceLast = now - new Date(row.last_sent_at);
    if (sinceLast < RESEND_COOLDOWN_MS) {
      return { ok: false, retryAfterSec: Math.ceil((RESEND_COOLDOWN_MS - sinceLast) / 1000) };
    }
    const windowExpired = now - new Date(row.window_start) > WINDOW_MS;
    const count = windowExpired ? 0 : row.send_count;
    if (!windowExpired && count >= DAILY_LIMIT) {
      return { ok: false, retryAfterSec: Math.ceil((WINDOW_MS - (now - new Date(row.window_start))) / 1000), daily: true };
    }
    await pool.query(
      `UPDATE otps SET code_hash=$2, expires_at=$3, attempts=0, last_sent_at=$4,
        send_count=$5, window_start=$6 WHERE email=$1`,
      [email, hash, expires, now, count + 1, windowExpired ? now : row.window_start],
    );
  } else {
    await pool.query(
      'INSERT INTO otps (email, code_hash, expires_at, last_sent_at) VALUES ($1,$2,$3,$4) ON CONFLICT (email) DO UPDATE SET code_hash=$2, expires_at=$3, attempts=0, last_sent_at=$4, send_count=1, window_start=$4',
      [email, hash, expires, now],
    );
  }
  await sendOtpEmail(email, code);
  return { ok: true };
}

export async function verifyOtp(email, code) {
  const { rows } = await pool.query('SELECT * FROM otps WHERE email=$1', [email]);
  const row = rows[0];
  if (!row) return { ok: false, error: 'Kod tapılmadı — əvvəlcə kod göndərin' };
  if (new Date(row.expires_at) < new Date()) return { ok: false, error: 'Kodun vaxtı bitib — yenidən göndərin' };
  if (row.attempts >= 5) return { ok: false, error: 'Çox sayda səhv cəhd — yeni kod göndərin' };
  const match = await bcrypt.compare(code, row.code_hash);
  if (!match) {
    await pool.query('UPDATE otps SET attempts=attempts+1 WHERE email=$1', [email]);
    return { ok: false, error: 'Kod səhvdir' };
  }
  await pool.query('DELETE FROM otps WHERE email=$1', [email]);
  return { ok: true };
}

export function signToken(user) {
  return jwt.sign({ uid: user.id, email: user.email }, process.env.JWT_SECRET || 'dev-secret-change-me', { expiresIn: '30d' });
}

export function authRequired(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Giriş tələb olunur' });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret-change-me');
    next();
  } catch {
    return res.status(401).json({ error: 'Sessiya bitib — yenidən daxil olun' });
  }
}

export function authOptional(req, _res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (token) {
    try { req.user = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret-change-me'); } catch { /* ignore */ }
  }
  next();
}
