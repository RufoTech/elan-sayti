import express from 'express';
import { authRequired } from '../../auth.js';
import { confirmLink, decideAccount, decideListing } from './handlers.js';
import { one, transaction } from './repository.js';
import { isUuid } from './schemas.js';

export function mountSaleHubApi(app, pool, config) {
  const router = express.Router();
  const route = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
  const moderator = route(async (req,res,next) => {
    if (!config.moderators.includes(req.user.uid) ||
        !await one(pool,'SELECT 1 FROM users WHERE id=$1 AND email=$2 AND verified=true',[req.user.uid,req.user.email])) {
      return res.sendStatus(403);
    }
    next();
  });
  const writable = (_req,res,next) => config.enabled && !config.paused ? next() : res.sendStatus(503);

  router.get('/media/:id', route(async (req,res) => {
    if (!isUuid(req.params.id)) return res.sendStatus(404);
    const file = await one(pool,`SELECT m.mime,m.content FROM sh_media m JOIN listings l ON l.id=m.listing_id
      WHERE m.id=$1 AND l.status='active'`,[req.params.id]);
    if (!file) return res.sendStatus(404);
    res.set('Cache-Control','no-store').set('X-Content-Type-Options','nosniff').type(file.mime).send(file.content);
  }));

  router.post('/confirm-link',writable,authRequired,route(async (req,res) => {
    const db = await pool.connect();
    try {
      const ok = await transaction(db,tx => confirmLink(tx,config,req.body?.correlation_token,req.user.uid,req.user.email));
      return res.sendStatus(ok ? 204 : 409);
    } finally { db.release(); }
  }));

  router.get('/moderation',writable,authRequired,moderator,route(async (_req,res) => {
    const accounts = await pool.query(`SELECT account_ref,operation,expires_at,user_id IS NOT NULL AS confirmed
      FROM sh_accounts WHERE scope=$1 AND state='VERIFICATION_REQUIRED' AND expires_at>now() ORDER BY expires_at LIMIT 100`,
    [config.scope]);
    const listings = await pool.query(`SELECT sh.external_listing_id,sh.revision,l.title,l.description,l.price,l.currency,
      jsonb_array_length(l.images) AS photo_count
      FROM sh_listings sh JOIN listings l ON l.id=sh.local_listing_id WHERE sh.scope=$1 AND sh.state='in_review'
      ORDER BY l.updated_at LIMIT 100`,[config.scope]);
    res.set('Cache-Control','no-store').json({ accounts: accounts.rows,listings: listings.rows });
  }));

  router.get('/moderation/media/:id/:position',writable,authRequired,moderator,route(async (req,res) => {
    const position = Number(req.params.position);
    if (!isUuid(req.params.id) || !Number.isSafeInteger(position) || position < 0 || position >= 10) return res.sendStatus(404);
    const selected = await one(pool,`SELECT l.images->$3::integer AS url, l.id FROM listings l
      JOIN sh_listings s ON s.local_listing_id=l.id WHERE s.scope=$1 AND s.external_listing_id=$2 AND s.state='in_review'`,
    [config.scope,req.params.id,position]);
    if (!selected?.url) return res.sendStatus(404);
    const id = selected.url.split('/').at(-1);
    if (!isUuid(id)) return res.sendStatus(404);
    const file = await one(pool,'SELECT mime,content FROM sh_media WHERE id=$1 AND listing_id=$2',[id,selected.id]);
    if (!file) return res.sendStatus(404);
    res.set('Cache-Control','no-store').set('X-Content-Type-Options','nosniff').type(file.mime).send(file.content);
  }));

  router.post('/moderation/:kind/:id',writable,authRequired,moderator,route(async (req,res) => {
    const { kind,id } = req.params;
    const { approved,revision } = req.body ?? {};
    if (!['account','listing'].includes(kind) || !isUuid(id) || typeof approved !== 'boolean' ||
        (kind === 'listing' && (!Number.isSafeInteger(revision) || revision < 1))) return res.sendStatus(400);
    const db = await pool.connect();
    try {
      const ok = await transaction(db,tx => kind === 'account'
        ? decideAccount(tx,config,id,approved) : decideListing(tx,config,id,revision,approved));
      return res.sendStatus(ok ? 204 : 409);
    } finally { db.release(); }
  }));

  router.use((error,_req,res,_next) => {
    const code = /^[0-9A-Z]{5}$/.test(error.code ?? '') ? error.code : 'LOCAL';
    console.error(JSON.stringify({ component: 'salehub', metric: 'management_error', code }));
    res.sendStatus(503);
  });
  app.use('/api/salehub',router);
}
