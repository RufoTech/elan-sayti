import pg from 'pg';
import { TAXONOMY } from './taxonomy.js';
import { migrateSaleHub, transaction } from './src/salehub/repository.js';

const connectionString = process.env.DATABASE_URL;
const localDatabase = !connectionString || ['localhost','127.0.0.1','[::1]'].includes(new URL(connectionString).hostname);
const pool = new pg.Pool({
  connectionString,
  ssl: localDatabase ? false : { rejectUnauthorized: false },
  connectionTimeoutMillis: 1500,
  keepAlive: true,
});
pool.on('error', () => console.error('PostgreSQL idle connection lost'));

export async function migrate() {
  const client = await pool.connect();
  try {
    await transaction(client, async db => {
      await db.query("SELECT pg_advisory_xact_lock(hashtext('elan-schema'))");
      await migrateBase(db);
    });
  } finally {
    client.release();
  }
  await migrateSaleHub(pool);
}

async function migrateBase(db) {
  await db.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      verified BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS otps (
      email TEXT PRIMARY KEY,
      code_hash TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      attempts INT NOT NULL DEFAULT 0,
      last_sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      send_count INT NOT NULL DEFAULT 1,
      window_start TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS categories (
      id SERIAL PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT '📦',
      sort INT NOT NULL DEFAULT 0,
      parent_id INT REFERENCES categories(id),
      fields JSONB NOT NULL DEFAULT '[]'
    );
    CREATE TABLE IF NOT EXISTS listings (
      id SERIAL PRIMARY KEY,
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category_id INT NOT NULL REFERENCES categories(id),
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price NUMERIC(12,2),
      currency TEXT NOT NULL DEFAULT 'AZN',
      city TEXT NOT NULL DEFAULT 'Bakı',
      phone TEXT NOT NULL DEFAULT '',
      images JSONB NOT NULL DEFAULT '[]',
      views INT NOT NULL DEFAULT 0,
      favorite_count INT NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      vip BOOLEAN NOT NULL DEFAULT false,
      subcategory_id INT REFERENCES categories(id),
      attributes JSONB NOT NULL DEFAULT '{}',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS listings_cat ON listings(category_id, status);
    CREATE INDEX IF NOT EXISTS listings_created ON listings(created_at DESC);
    CREATE INDEX IF NOT EXISTS listings_user ON listings(user_id);
    CREATE TABLE IF NOT EXISTS favorites (
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      listing_id INT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, listing_id)
    );
  `);
  // existing databases: add columns introduced after first deploy
  await db.query(`
    ALTER TABLE categories ADD COLUMN IF NOT EXISTS parent_id INT REFERENCES categories(id);
    ALTER TABLE categories ADD COLUMN IF NOT EXISTS fields JSONB NOT NULL DEFAULT '[]';
    ALTER TABLE listings ADD COLUMN IF NOT EXISTS subcategory_id INT REFERENCES categories(id);
    ALTER TABLE listings ADD COLUMN IF NOT EXISTS attributes JSONB NOT NULL DEFAULT '{}';
  `);
  const { rows } = await db.query('SELECT COUNT(*)::int AS n FROM categories WHERE parent_id IS NULL');
  if (rows[0].n === 0) {
    const cats = [
      ['daşınmaz-emlak', 'Daşınmaz əmlak', '🏠', 1],
      ['nəqliyyat', 'Nəqliyyat', '🚗', 2],
      ['elektronika', 'Elektronika', '📱', 3],
      ['ev-və-bağ', 'Ev və bağ', '🛋️', 4],
      ['geyim', 'Geyim və aksesuar', '👕', 5],
      ['uşaq-dünyası', 'Uşaq dünyası', '🧸', 6],
      ['heyvanlar', 'Heyvanlar', '🐕', 7],
      ['xidmətlər', 'Xidmətlər', '🛠️', 8],
      ['iş', 'İş elanları', '💼', 9],
      ['hobbi', 'Hobbi və asudə', '⚽', 10],
      ['digər', 'Digər', '📦', 99],
    ];
    for (const [slug, name, icon, sort] of cats) {
      await db.query('INSERT INTO categories (slug, name, icon, sort) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [slug, name, icon, sort]);
    }
  }
  // subcategories: insert missing, refresh field definitions for existing ones
  for (const [parentSlug, subs] of Object.entries(TAXONOMY)) {
    const parent = await db.query('SELECT id FROM categories WHERE slug=$1', [parentSlug]);
    if (!parent.rows.length) continue;
    const pid = parent.rows[0].id;
    let sort = 1;
    for (const [slug, name, icon, fields] of subs) {
      await db.query(
        `INSERT INTO categories (slug, name, icon, sort, parent_id, fields) VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (slug) DO UPDATE SET name=EXCLUDED.name, icon=EXCLUDED.icon, parent_id=EXCLUDED.parent_id, fields=EXCLUDED.fields`,
        [slug, name, icon, sort++, pid, JSON.stringify(fields)],
      );
    }
  }
}

export default pool;
