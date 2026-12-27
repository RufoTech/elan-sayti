import 'dotenv/config';
import pool, { migrate } from '../../db.js';
import { migrateSaleHub } from './repository.js';

try {
  if (process.argv[2] === 'down') await migrateSaleHub(pool,'down');
  else await migrate();
  console.log('SaleHub migration complete');
} catch {
  console.error('SaleHub migration failed');
  process.exitCode = 1;
} finally {
  await pool.end();
}
