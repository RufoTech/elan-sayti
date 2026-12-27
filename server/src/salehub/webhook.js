import express from 'express';
import { verify } from './signature.js';
import { safeJson, validWebhook } from './schemas.js';
import { transaction } from './repository.js';

export function mountWebhook(app, pool, config) {
  app.post('/integrations/salehub/work', (_req,res,next) => {
    res.set('Cache-Control','no-store');
    return config.enabled ? next() : res.sendStatus(503);
  }, express.raw({ type: 'application/json', limit: '16kb', inflate: false }), async (req,res) => {
    if (!verify(req.body,req.get('EH-Signature'),config.secrets)) return res.sendStatus(401);
    let event;
    try { event = JSON.parse(new TextDecoder('utf-8',{ fatal: true }).decode(req.body)); }
    catch { return res.sendStatus(400); }
    if (!safeJson(event) || !validWebhook(event)) return res.sendStatus(400);
    let db;
    try {
      db = await pool.connect();
      await transaction(db, tx => tx.query(`INSERT INTO sh_signals(scope,event_id) VALUES($1,$2)
        ON CONFLICT DO NOTHING`, [config.scope,event.event_id]), 1000);
    } catch {
      return res.sendStatus(503);
    } finally {
      db?.release();
    }
    return res.status(204).end();
  }, (error,_req,res,_next) => {
    res.sendStatus([400,413,415].includes(error.status) ? error.status : 503);
  });
}
