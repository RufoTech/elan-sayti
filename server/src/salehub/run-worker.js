import 'dotenv/config';
import pool, { migrate } from '../../db.js';
import { readConfig } from './config.js';
import { emit, runSaleHubWorker } from './worker.js';

const stop = new AbortController();
process.once('SIGINT',() => stop.abort());
process.once('SIGTERM',() => stop.abort());
try {
  const config = readConfig(process.env,{ worker: true });
  if (config.enabled) await migrate();
  await runSaleHubWorker(pool,config,stop.signal);
} catch {
  emit('startup_failed');
  process.exitCode = 1;
} finally {
  await pool.end();
}
