import 'dotenv/config';
import { MIMES, MAX_BYTES, MAX_PIXELS } from './media.js';

async function databaseCategories() {
  const { default: pool } = await import('../../db.js');
  try {
    const { rows } = await pool.query(`SELECT c.id,c.slug,c.name,p.id AS parent_id,p.slug AS parent_slug,c.fields
      FROM categories c LEFT JOIN categories p ON p.id=c.parent_id ORDER BY p.sort NULLS FIRST,c.sort,c.id`);
    return rows;
  } finally {
    await pool.end();
  }
}

async function publicCategories(origin) {
  const url = new URL(origin);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Expected an HTTPS API origin');
  }
  const response = await fetch(new URL('/api/categories',url), { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error('Category export HTTP ' + response.status);
  const { categories } = await response.json();
  const tops = [];
  const children = [];
  const row = ({ id,slug,name,fields },parent) => ({
    id,slug,name,parent_id: parent?.id ?? null,parent_slug: parent?.slug ?? null,fields,
  });
  for (const parent of categories) {
    tops.push(row(parent));
    for (const child of parent.children) children.push(row(child,parent));
  }
  return [...tops,...children];
}

const [flag,origin] = process.argv.slice(2);
if (flag && (flag !== '--origin' || !origin)) throw new Error('Usage: salehub:categories [--origin HTTPS_ORIGIN]');
const rows = flag === '--origin' ? await publicCategories(origin) : await databaseCategories();
console.log(JSON.stringify({
  currency: 'AZN', priceUnit: 'qəpik',
  media: { types: MIMES, maxBytes: MAX_BYTES, maxPixels: MAX_PIXELS, maxCount: 10 },
  categories: rows.map(category => ({
    ...category, fields: category.fields.map(field => ({
      ...field, required: field.required === true, unit: field.label.match(/\(([^()]+)\)$/)?.[1] ?? null,
    })),
  })),
},null,2));
