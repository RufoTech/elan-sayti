import { enqueue, one, open, transaction } from './repository.js';
import { validAck, validConflict, validEvent, validResult } from './schemas.js';

export function retryDelay(error, attempts) {
  const after = error?.retryAfter;
  const seconds = /^\d+$/.test(after ?? '') ? Number(after) : (Date.parse(after) - Date.now()) / 1000;
  const backoff = Math.min(300, 2 ** Math.min(attempts, 9)) + Math.random();
  return Math.max(backoff, Number.isFinite(seconds) ? seconds : 0);
}

export async function drainOne(db, config, gateway) {
  const row = await one(db, `SELECT candidate.* FROM sh_outbox candidate
    WHERE candidate.scope=$1 AND candidate.state='pending' AND candidate.next_attempt_at<=now()
    AND NOT EXISTS (SELECT 1 FROM sh_outbox earlier WHERE earlier.scope=candidate.scope
      AND earlier.request_id=candidate.request_id AND earlier.sequence<candidate.sequence AND earlier.state IN ('pending','failed'))
    ORDER BY candidate.created_at LIMIT 1`, [config.scope]);
  if (!row) return null;
  const body = open(config,row.event_id,row.encrypted_body);
  const finish = (state, clear) => db.query(`UPDATE sh_outbox SET state=$3,
    acked_at=CASE WHEN $3 IN ('acked','conflict') THEN now() ELSE NULL END,
    encrypted_body=CASE WHEN $4 THEN NULL ELSE encrypted_body END,attempts=attempts+1
    WHERE scope=$1 AND event_id=$2`, [config.scope,row.event_id,state,clear]);
  const isResult = row.channel === 'result';
  const path = isResult ? '/v1/requests/' + row.request_id + '/result' : '/v1/events';
  if (!(isResult ? validResult(body) : validEvent(body))) {
    await finish('failed',false);
    return 'failed';
  }
  try {
    const { status,data } = await gateway.request(path,body);
    if (status === 200 && validAck(data)) {
      await finish('acked',true);
      return 'acked';
    }
    if (status === 202 && validConflict(data)) {
      await finish('conflict',true);
      return 'conflict';
    }
    throw new Error('Unexpected outcome acknowledgment');
  } catch (error) {
    if (isResult && error.status === 409 && error.code === 'EH_LEASE_STALE') {
      await transaction(db, async tx => {
        await finish('replaced',true);
        const { event_id, lease_id, sequence, occurred_at, ...fact } = body;
        await enqueue(tx,config,row.request_id,{ ...fact,occurred_at },{ sequence,replaces: row.event_id });
      });
      return 'replaced';
    }
    if (error.status >= 400 && error.status < 500 && ![401,403,408,429].includes(error.status)) {
      await finish('failed',false);
      return 'failed';
    }
    await db.query(`UPDATE sh_outbox SET attempts=attempts+1,next_attempt_at=now()+$3*interval '1 second'
      WHERE scope=$1 AND event_id=$2`, [config.scope,row.event_id,retryDelay(error,row.attempts+1)]);
    if ([401,403].includes(error.status)) throw error;
    return 'retry';
  }
}
