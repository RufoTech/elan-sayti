import 'dotenv/config';
import { X509Certificate } from 'node:crypto';
import pool from '../../db.js';
import { readConfig } from './config.js';
import { createGateway } from './gateway.js';

async function check(name, fn) {
  try {
    const result = await fn();
    console.log(name + ' ' + (result ?? 'ok'));
    if (result === 'missing') process.exitCode = 1;
  } catch {
    console.log(name + ' failed');
    process.exitCode = 1;
  }
}

try {
  await check('Flags',() => process.env.SALEHUB_ENABLED === 'true' ? 'enabled' : 'disabled');
  if (process.env.DATABASE_URL) {
    await check('PostgreSQL and SaleHub indexes',async () => {
      const { rows } = await pool.query(`SELECT COUNT(*)::int AS n FROM pg_indexes WHERE schemaname=current_schema()
        AND indexname IN ('sh_signal_pending','sh_outbox_pending','sh_one_connected_user','sh_jobs_pkey')`);
      return rows[0].n === 4 ? 'ok' : 'missing';
    });
  } else await check('PostgreSQL',() => 'missing');
  if (process.env.SALEHUB_ENABLED === 'true' || process.argv.includes('--connection')) {
    await check('Webhook configuration',() => { readConfig(process.env,{ probe: true }); });
    await check('mTLS and whoami',async () => {
      const config = readConfig(process.env,{ worker: true,probe: true });
      const certificate = new X509Certificate(config.tls.cert);
      const expires = new Date(certificate.validTo);
      const days = Math.floor((expires.getTime() - Date.now()) / 86_400_000);
      console.log('Client certificate expiry ' + expires.toISOString() + (days <= 30 ? ' (renewal due)' : ''));
      if (days < 0) throw new Error('Expired client certificate');
      await createGateway(config).whoami();
    });
  }
} finally {
  await pool.end();
}
