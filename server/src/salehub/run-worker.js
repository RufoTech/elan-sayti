import 'dotenv/config';
import { X509Certificate } from 'node:crypto';
import pool, { migrate } from '../../db.js';
import { readConfig } from './config.js';
import { createGateway } from './gateway.js';
import { createWorker, emit } from './worker.js';

const stop = new AbortController();
process.once('SIGINT',() => stop.abort());
process.once('SIGTERM',() => stop.abort());
try {
  const config = readConfig(process.env,{ worker: true });
  if (config.enabled) {
    const certificate = new X509Certificate(config.tls.cert);
    const reportExpiry = () => {
      const days_remaining = Math.floor((Date.parse(certificate.validTo) - Date.now()) / 86_400_000);
      if (days_remaining <= 30) emit('certificate_renewal_due',{ days_remaining });
    };
    reportExpiry();
    setInterval(reportExpiry,86_400_000).unref();
    await migrate();
    await createWorker(pool,config,createGateway(config)).run(stop.signal);
  } else {
    emit('disabled');
    await createWorker(pool,config,null).run(stop.signal);
  }
} catch {
  emit('startup_failed');
  process.exitCode = 1;
} finally {
  await pool.end();
}
