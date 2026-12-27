import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { v2 as cloudinary } from 'cloudinary';
import pool, { migrate } from './db.js';
import { issueOtp, verifyOtp, signToken, authRequired, authOptional } from './auth.js';
import { insertListing } from './listings.js';
import { readConfig } from './src/salehub/config.js';
import { mountWebhook } from './src/salehub/webhook.js';
import { mountSaleHubApi } from './src/salehub/routes.js';
import { emit, runSaleHubWorker } from './src/salehub/worker.js';

const app = express();
app.use(cors());
const saleHub = readConfig();
mountWebhook(app, pool, saleHub);
app.use(express.json({ limit: '2mb' }));
mountSaleHubApi(app, pool, saleHub);

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 10 } });

if (process.env.CLOUDINARY_CLOUD_NAME) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
}

const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ---------- auth ----------
app.post('/api/auth/register', async (req, res) => {
  const { email, name, phone } = req.body || {};
  if (!email || !emailRe.test(email)) return res.status(400).json({ error: 'Düzgün e-poçt yazın' });
  if (!name || name.trim().length < 2) return res.status(400).json({ error: 'Ad yazın' });
  const em = email.toLowerCase().trim();
  await pool.query(
    `INSERT INTO users (email, name, phone) VALUES ($1,$2,$3)
     ON CONFLICT (email) DO UPDATE SET name=EXCLUDED.name, phone=EXCLUDED.phone`,
    [em, name.trim(), (phone || '').trim()],
  );
  const r = await issueOtp(em);
  if (!r.ok) return res.status(429).json({ error: r.daily ? 'Günlük limit bitib — sabah yenidən yoxlayın' : `Yenidən göndərmək üçün ${r.retryAfterSec} saniyə gözləyin`, retryAfterSec: r.retryAfterSec });
  res.json({ ok: true, message: 'Təsdiq kodu e-poçtunuza göndərildi' });
});

app.post('/api/auth/login', async (req, res) => {
  const { email } = req.body || {};
  if (!email || !emailRe.test(email)) return res.status(400).json({ error: 'Düzgün e-poçt yazın' });
  const em = email.toLowerCase().trim();
  const { rows } = await pool.query('SELECT id FROM users WHERE email=$1', [em]);
  if (!rows.length) return res.status(404).json({ error: 'Bu e-poçtla hesab yoxdur — əvvəlcə qeydiyyatdan keçin' });
  const r = await issueOtp(em);
  if (!r.ok) return res.status(429).json({ error: r.daily ? 'Günlük limit bitib' : `Yenidən göndərmək üçün ${r.retryAfterSec} saniyə gözləyin`, retryAfterSec: r.retryAfterSec });
  res.json({ ok: true, message: 'Təsdiq kodu e-poçtunuza göndərildi' });
});

app.post('/api/auth/resend', async (req, res) => {
  const { email } = req.body || {};
  if (!email || !emailRe.test(email)) return res.status(400).json({ error: 'Düzgün e-poçt yazın' });
  const r = await issueOtp(email.toLowerCase().trim());
  if (!r.ok) return res.status(429).json({ error: r.daily ? 'Günlük limit bitib' : `Yenidən göndərmək üçün ${r.retryAfterSec} saniyə gözləyin`, retryAfterSec: r.retryAfterSec });
  res.json({ ok: true });
});

app.post('/api/auth/verify', async (req, res) => {
  const { email, code } = req.body || {};
  if (!email || !code) return res.status(400).json({ error: 'E-poçt və kod tələb olunur' });
  const em = email.toLowerCase().trim();
  const v = await verifyOtp(em, String(code).trim());
  if (!v.ok) return res.status(400).json({ error: v.error });
  const { rows } = await pool.query(
    `INSERT INTO users (email, name) VALUES ($1,'') ON CONFLICT (email) DO UPDATE SET verified=true RETURNING *`,
    [em],
  );
  await pool.query('UPDATE users SET verified=true WHERE email=$1', [em]);
  const user = rows[0];
  res.json({ token: signToken(user), user: pubUser(user) });
});

const pubUser = (u) => ({ id: u.id, email: u.email, name: u.name, phone: u.phone });

app.get('/api/auth/me', authRequired, async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM users WHERE id=$1', [req.user.uid]);
  if (!rows.length) return res.status(404).json({ error: 'İstifadəçi tapılmadı' });
  res.json({ user: pubUser(rows[0]) });
});

app.put('/api/auth/me', authRequired, async (req, res) => {
  const { name, phone } = req.body || {};
  const { rows } = await pool.query(
    'UPDATE users SET name=COALESCE($2,name), phone=COALESCE($3,phone) WHERE id=$1 RETURNING *',
    [req.user.uid, name, phone],
  );
  res.json({ user: pubUser(rows[0]) });
});

// ---------- categories ----------
app.get('/api/categories', async (_req, res) => {
  const { rows } = await pool.query(`
    SELECT c.*, (SELECT COUNT(*)::int FROM listings l WHERE (l.category_id=c.id OR l.subcategory_id=c.id) AND l.status='active') AS listing_count
    FROM categories c ORDER BY c.sort`);
  const tops = rows.filter((c) => !c.parent_id);
  const tree = tops.map((t) => ({
    ...t,
    children: rows.filter((c) => c.parent_id === t.id).map(({ fields, ...rest }) => ({ ...rest, fields })),
  }));
  res.json({ categories: tree });
});

// ---------- listings ----------
const listingSelect = `
  SELECT l.id, l.title, l.description, l.price, l.currency, l.city, l.images, l.views,
         l.status, l.vip, l.created_at, l.category_id, c.name AS category_name, c.slug AS category_slug,
         l.phone<>'' AS has_phone,
         l.subcategory_id, sc.name AS subcategory_name, sc.slug AS subcategory_slug, l.attributes,
         u.name AS seller_name, u.phone AS seller_phone, u.created_at AS seller_since, l.user_id
  FROM listings l JOIN categories c ON c.id=l.category_id
  LEFT JOIN categories sc ON sc.id=l.subcategory_id
  JOIN users u ON u.id=l.user_id`;

app.get('/api/listings', async (req, res) => {
  const { cat, subcat, q, city, min, max, sort, page = 1, user_id } = req.query;
  const where = ["l.status='active'"];
  const params = [];
  if (cat) { params.push(cat); where.push(`c.slug=$${params.length}`); }
  if (subcat) { params.push(subcat); where.push(`sc.slug=$${params.length}`); }
  if (user_id) { params.push(user_id); where.push(`l.user_id=$${params.length}`); }
  if (q) { params.push(`%${q}%`); where.push(`(l.title ILIKE $${params.length} OR l.description ILIKE $${params.length})`); }
  if (city) { params.push(city); where.push(`l.city=$${params.length}`); }
  if (min) { params.push(min); where.push(`l.price >= $${params.length}`); }
  if (max) { params.push(max); where.push(`l.price <= $${params.length}`); }
  const order = sort === 'cheap' ? 'l.price ASC NULLS LAST'
    : sort === 'expensive' ? 'l.price DESC NULLS LAST'
    : sort === 'views' ? 'l.views DESC'
    : 'l.vip DESC, l.created_at DESC';
  const limit = 24;
  const offset = (Math.max(1, +page) - 1) * limit;
  const w = where.join(' AND ');
  const total = await pool.query(`SELECT COUNT(*)::int AS n FROM listings l JOIN categories c ON c.id=l.category_id LEFT JOIN categories sc ON sc.id=l.subcategory_id WHERE ${w}`, params);
  params.push(limit, offset);
  const { rows } = await pool.query(
    `${listingSelect} WHERE ${w} ORDER BY ${order} LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  res.json({ listings: rows, total: total.rows[0].n, page: +page, pages: Math.ceil(total.rows[0].n / limit) });
});

app.get('/api/listings/:id', authOptional, async (req, res) => {
  const id = +req.params.id;
  if (!id) return res.status(400).json({ error: 'Yanlış id' });
  const visible = "(l.status='active' OR (l.user_id=$2 AND l.status='inactive'))";
  const params = [id, req.user?.uid ?? null];
  await pool.query(`UPDATE listings l SET views=views+1 WHERE l.id=$1 AND ${visible}`, params);
  const { rows } = await pool.query(`${listingSelect} WHERE l.id=$1 AND ${visible}`, params);
  if (!rows.length) return res.status(404).json({ error: 'Elan tapılmadı' });
  const listing = rows[0];
  let isFavorite = false;
  if (req.user) {
    const f = await pool.query('SELECT 1 FROM favorites WHERE user_id=$1 AND listing_id=$2', [req.user.uid, id]);
    isFavorite = f.rows.length > 0;
  }
  const similar = await pool.query(
    `${listingSelect} WHERE l.category_id=$1 AND l.id<>$2 AND l.status='active' ORDER BY l.created_at DESC LIMIT 6`,
    [listing.category_id, id],
  );
  res.json({ listing, isFavorite, similar: similar.rows });
});

// phone reveal — separate call like tap.az
app.get('/api/listings/:id/phone', async (req, res) => {
  const { rows } = await pool.query('SELECT phone FROM listings WHERE id=$1 AND status=$2', [+req.params.id, 'active']);
  if (!rows.length) return res.status(404).json({ error: 'Tapılmadı' });
  res.json({ phone: rows[0].phone });
});

const cleanAttrs = (attrs) => {
  if (!attrs || typeof attrs !== 'object' || Array.isArray(attrs)) return {};
  const out = {};
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === '') continue;
    if (typeof k !== 'string' || k.length > 40) continue;
    if (typeof v !== 'string' && typeof v !== 'number') continue;
    out[k] = typeof v === 'string' ? v.slice(0, 120) : v;
  }
  return out;
};

app.post('/api/listings', authRequired, async (req, res) => {
  const { title, description, price, currency, city, phone, category_id, subcategory_id, attributes, images } = req.body || {};
  if (!title || title.trim().length < 3) return res.status(400).json({ error: 'Başlıq ən az 3 simvol olmalıdır' });
  if (!category_id) return res.status(400).json({ error: 'Kateqoriya seçin' });
  if (!phone || phone.trim().length < 7) return res.status(400).json({ error: 'Əlaqə nömrəsi yazın' });
  if (!Array.isArray(images) || !images.length) return res.status(400).json({ error: 'Ən azı bir şəkil əlavə edin' });
  if (subcategory_id) {
    const chk = await pool.query('SELECT 1 FROM categories WHERE id=$1 AND parent_id=$2', [+subcategory_id, +category_id]);
    if (!chk.rows.length) return res.status(400).json({ error: 'Alt kateqoriya bu kateqoriyaya aid deyil' });
  }
  const id = await insertListing(pool, {
    userId: req.user.uid, categoryId: +category_id, subcategoryId: subcategory_id ? +subcategory_id : null,
    title: title.trim(), description: (description || '').trim(), price: price === '' || price == null ? null : +price,
    currency: currency || 'AZN', city: (city || 'Bakı').trim(), phone: phone.trim(),
    images: images.slice(0, 10), attributes: cleanAttrs(attributes),
  });
  res.status(201).json({ id });
});

app.put('/api/listings/:id', authRequired, async (req, res) => {
  const { title, description, price, currency, city, phone, category_id, images, status } = req.body || {};
  const updated = await pool.query(
    `UPDATE listings SET title=COALESCE($2,title), description=COALESCE($3,description),
       price=$4, currency=COALESCE($5,currency), city=COALESCE($6,city), phone=COALESCE($7,phone),
       category_id=COALESCE($8,category_id), images=COALESCE($9,images), status=COALESCE($10,status), updated_at=now()
     WHERE id=$1 AND user_id=$11 AND NOT EXISTS (SELECT 1 FROM sh_listings WHERE local_listing_id=$1)`,
    [+req.params.id, title, description, price === undefined ? null : (price === '' ? null : +price),
     currency, city, phone, category_id ? +category_id : null, images ? JSON.stringify(images) : null, status, req.user.uid],
  );
  if (!updated.rowCount) return res.status(403).json({ error: 'İcazə yoxdur' });
  res.json({ ok: true });
});

app.delete('/api/listings/:id', authRequired, async (req, res) => {
  const r = await pool.query(`DELETE FROM listings WHERE id=$1 AND user_id=$2
    AND NOT EXISTS (SELECT 1 FROM sh_listings WHERE local_listing_id=$1)`, [+req.params.id, req.user.uid]);
  if (!r.rowCount) return res.status(403).json({ error: 'İcazə yoxdur' });
  res.json({ ok: true });
});

// ---------- favorites ----------
app.post('/api/listings/:id/favorite', authRequired, async (req, res) => {
  const id = +req.params.id;
  const ex = await pool.query('SELECT 1 FROM favorites WHERE user_id=$1 AND listing_id=$2', [req.user.uid, id]);
  if (ex.rows.length) {
    await pool.query('DELETE FROM favorites WHERE user_id=$1 AND listing_id=$2', [req.user.uid, id]);
    await pool.query('UPDATE listings SET favorite_count=GREATEST(0,favorite_count-1) WHERE id=$1', [id]);
    return res.json({ favorite: false });
  }
  await pool.query('INSERT INTO favorites (user_id, listing_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.user.uid, id]);
  await pool.query('UPDATE listings SET favorite_count=favorite_count+1 WHERE id=$1', [id]);
  res.json({ favorite: true });
});

app.get('/api/me/listings', authRequired, async (req, res) => {
  const select = listingSelect.replace('SELECT l.id,', `SELECT l.id,
    EXISTS(SELECT 1 FROM sh_listings WHERE local_listing_id=l.id) AS salehub_managed,`);
  const { rows } = await pool.query(`${select} WHERE l.user_id=$1 ORDER BY l.created_at DESC`, [req.user.uid]);
  res.json({ listings: rows });
});

app.get('/api/me/favorites', authRequired, async (req, res) => {
  const { rows } = await pool.query(
    `${listingSelect} JOIN favorites f ON f.listing_id=l.id WHERE f.user_id=$1 AND l.status='active' ORDER BY f.created_at DESC`,
    [req.user.uid],
  );
  res.json({ listings: rows });
});

// ---------- uploads ----------
app.post('/api/uploads', authRequired, upload.array('images', 10), async (req, res) => {
  if (!process.env.CLOUDINARY_CLOUD_NAME) return res.status(500).json({ error: 'Şəkil xidməti quraşdırılmayıb' });
  if (!req.files?.length) return res.status(400).json({ error: 'Şəkil seçin' });
  try {
    const urls = await Promise.all(req.files.map((f) => new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream({ folder: 'elan', transformation: [{ width: 1200, crop: 'limit' }, { quality: 'auto' }] },
        (err, result) => (err ? reject(err) : resolve(result.secure_url)));
      stream.end(f.buffer);
    })));
    res.json({ urls });
  } catch (e) {
    res.status(500).json({ error: 'Yükləmə alınmadı: ' + e.message });
  }
});

app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));

const port = Number(process.env.PORT ?? 4000);
migrate()
  .then(() => {
    const inlineEnabled = saleHub.enabled && process.env.SALEHUB_INLINE_WORKER === 'true';
    if (inlineEnabled && saleHub.environment !== 'sandbox') throw new Error('Inline worker is restricted to sandbox');
    const workerConfig = inlineEnabled ? readConfig(process.env,{ worker: true }) : null;
    const server = app.listen(port, () => console.log(`listening on ${server.address().port}`));
    if (!workerConfig) return;

    const stop = new AbortController();
    const worker = runSaleHubWorker(pool,workerConfig,stop.signal).catch(() => emit('inline_worker_failed'));
    const shutdown = async () => {
      stop.abort();
      await Promise.all([worker,new Promise(resolve => server.close(resolve))]);
      await pool.end();
    };
    process.once('SIGTERM',shutdown);
    process.once('SIGINT',shutdown);
  })
  .catch(() => { console.error('database migration or startup failed'); process.exit(1); });
