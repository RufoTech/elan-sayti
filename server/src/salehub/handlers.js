import { createHmac, randomUUID } from 'node:crypto';
import { insertListing } from '../../listings.js';
import { MIMES } from './media.js';
import { laterFact, one, open, seal } from './repository.js';
import { isUuid } from './schemas.js';

export const reject = error_code => ({ type: 'REJECTED', error_code });
const unsupported = () => reject('A_UNSUPPORTED');
const conflict = () => reject('A104');
const present = (value, max = 128) => typeof value === 'string' && value.trim() === value &&
  value.length > 0 && value.length <= max;
const revision = value => Number.isSafeInteger(value) && value > 0;
const validToken = value => present(value,256) && value.length >= 16;
const tokenDigest = (config,token) => createHmac('sha256',config.dataKey)
  .update(config.scope + ':link:').update(token).digest('hex');
export const approvalDeadline = 72 * 60 * 60 * 1000;

export function validateBusiness(config, item) {
  const p = item.payload;
  if (item.allow_charges !== false || item.release_id !== config.releaseId ||
      !config.versions.includes(item.protocol_version) || item.schema_version !== '1.0.0') return unsupported();
  if ('subject_ref' in p && !present(p.subject_ref)) return unsupported();
  if ('account_ref' in p && !isUuid(p.account_ref)) return unsupported();
  if ('external_listing_id' in p && !isUuid(p.external_listing_id)) return unsupported();
  if (item.type === 'account.link' && !validToken(p.correlation_token)) return unsupported();
  if (!item.type.startsWith('listing.')) return 'revision' in item ? unsupported() : null;
  if (!revision(item.revision)) return unsupported();
  if (item.type === 'listing.remove') return p.revision === item.revision ? null : conflict();
  if (item.type === 'listing.status') return null;

  const entry = Object.hasOwn(config.mapping.categories, p.external_category)
    ? config.mapping.categories[p.external_category] : null;
  if (!entry || p.mapping.id !== entry.id || p.mapping.version !== entry.version || p.currency !== entry.currency ||
      !Number.isSafeInteger(p.price_minor) || p.price_minor < 0 || p.price_minor > 999_999_999_999 ||
      p.title.trim().length < 3 || p.title.trim().length > 160 ||
      !p.description.trim() || p.description.trim().length > 10_000) return unsupported();
  if (item.type === 'listing.create' && ('external_listing_id' in p || 'expected_revision' in p)) return unsupported();
  if (item.type === 'listing.update' && (!p.external_listing_id || !revision(p.expected_revision) ||
      item.revision <= p.expected_revision)) return conflict();

  for (const name of Object.keys(p.fields)) if (!Object.hasOwn(entry.fields, name)) return unsupported();
  for (const [name, rule] of Object.entries(entry.fields)) {
    if (!Object.hasOwn(p.fields, name)) {
      if (rule.required) return unsupported();
      continue;
    }
    const value = p.fields[name];
    const valid = {
      text: () => typeof value === 'string' && value.trim() && value.length <= (rule.maxLength ?? 120),
      integer: () => Number.isSafeInteger(value),
      number: () => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER,
      select: () => rule.options.includes(value),
    };
    if (!valid[rule.type]()) return unsupported();
  }

  if (p.media.length < entry.minPhotos || p.media.length > entry.maxPhotos ||
      new Set(p.media.map(image => image.position)).size !== p.media.length ||
      new Set(p.media.map(image => image.ref)).size !== p.media.length ||
      p.media.some(image => !MIMES.includes(image.mime) || !Number.isSafeInteger(image.position) ||
        image.position >= p.media.length || [image.width,image.height].some(n => n !== null &&
          (!Number.isSafeInteger(n) || n < 1 || n > 20_000_000)))) return reject('A_MEDIA');
  return null;
}

function accountOutcome(account) {
  if (!account) return { type: 'UNKNOWN' };
  if (account.state === 'CONNECTED') return { type: 'CONNECTED', account_ref: account.account_ref };
  if (['REJECTED', 'EXPIRED'].includes(account.state)) return conflict();
  return { type: account.state };
}

async function handleAccount(db, config, item) {
  const p = item.payload;
  const { scope } = config;
  const account = p.account_ref
    ? await one(db, 'SELECT * FROM sh_accounts WHERE scope=$1 AND account_ref=$2 FOR UPDATE', [scope,p.account_ref])
    : await one(db, 'SELECT * FROM sh_accounts WHERE scope=$1 AND subject_ref=$2 FOR UPDATE', [scope,p.subject_ref]);
  if (item.type === 'account.recheck') return accountOutcome(account);
  if (item.type === 'account.unlink') {
    if (!account) return { type: 'UNKNOWN' };
    await db.query(`UPDATE sh_accounts SET state='DISCONNECTED',token_encrypted=NULL,token_digest=NULL
      WHERE scope=$1 AND account_ref=$2`, [scope,account.account_ref]);
    return { type: 'DISCONNECTED', account_ref: account.account_ref };
  }
  if (account && item.type === 'account.link' && account.state === 'CONNECTED') return conflict();
  if (account?.state === 'CONNECTED') return accountOutcome(account);
  if (account?.state === 'VERIFICATION_REQUIRED') {
    return conflict();
  }

  const accountRef = account?.account_ref ?? randomUUID();
  const token = item.type === 'account.link' ? p.correlation_token : null;
  const tokenHash = token ? tokenDigest(config,token) : null;
  if (tokenHash) {
    const reserved = await one(db,`INSERT INTO sh_link_tokens(scope,token_digest,expires_at)
      VALUES($1,$2,now()+interval '7 days') ON CONFLICT DO NOTHING RETURNING token_digest`,[scope,tokenHash]);
    if (!reserved) return conflict();
  }
  await db.query(`INSERT INTO sh_accounts(scope,subject_ref,consent_ref,account_ref,state,operation,request_id,
      expires_at,token_encrypted,token_digest)
    VALUES($1,$2,$3,$4,'VERIFICATION_REQUIRED',$5,$6,$7,$8,$9)
    ON CONFLICT(scope,subject_ref) DO UPDATE SET consent_ref=EXCLUDED.consent_ref,
      state=EXCLUDED.state,operation=EXCLUDED.operation,request_id=EXCLUDED.request_id,
      expires_at=EXCLUDED.expires_at,user_id=NULL,token_encrypted=EXCLUDED.token_encrypted,token_digest=EXCLUDED.token_digest`,
  [scope,p.subject_ref,p.consent_ref,accountRef,item.type,item.request_id,
    new Date(Date.now() + approvalDeadline),token ? seal(config,accountRef,token) : null,tokenHash]);
  return { type: 'VERIFICATION_REQUIRED' };
}

function listingOutcome(listing) {
  const type = { 'active': 'PUBLISHED', 'in_review': 'IN_REVIEW', 'removed': 'REMOVED' }[listing.state];
  if (!type) return conflict();
  return { type, revision: Number(listing.revision), external_listing_id: listing.external_listing_id };
}

async function readStatus(db, scope, account, item) {
  const original = await one(db, `SELECT external_listing_id FROM sh_jobs
    WHERE scope=$1 AND request_id=$2 AND account_ref=$3`, [scope,item.payload.original_request_id,account.account_ref]);
  if (!original?.external_listing_id ||
      (item.payload.external_listing_id && item.payload.external_listing_id !== original.external_listing_id)) {
    return { type: 'UNKNOWN' };
  }
  const listing = await one(db, `SELECT s.* FROM sh_listings s JOIN listings l ON l.id=s.local_listing_id
    WHERE s.scope=$1 AND s.external_listing_id=$2 AND s.account_ref=$3 AND l.user_id=$4`,
  [scope,original.external_listing_id,account.account_ref,account.user_id]);
  if (!listing || Number(listing.revision) !== item.revision) return { type: 'UNKNOWN' };
  return listingOutcome(listing);
}

async function handleListing(db, config, item, images) {
  const p = item.payload;
  const { scope } = config;
  const account = await one(db, `SELECT * FROM sh_accounts WHERE scope=$1 AND account_ref=$2
    AND state='CONNECTED' AND user_id IS NOT NULL FOR UPDATE`, [scope,p.account_ref]);
  if (!account) return item.type === 'listing.status' ? { type: 'UNKNOWN' } : conflict();
  if (item.type === 'listing.status') return readStatus(db,scope,account,item);
  const existing = p.external_listing_id ? await one(db, `SELECT s.* FROM sh_listings s JOIN listings l ON l.id=s.local_listing_id
    WHERE s.scope=$1 AND s.external_listing_id=$2 AND s.account_ref=$3 AND l.user_id=$4 FOR UPDATE OF s`,
  [scope,p.external_listing_id,p.account_ref,account.user_id]) : null;
  if (item.type !== 'listing.create' && !existing) return conflict();

  if (item.type === 'listing.remove') {
    if (p.revision !== Number(existing.revision)) return conflict();
    await db.query("UPDATE listings SET status='removed',phone='',images='[]',updated_at=now() WHERE id=$1", [existing.local_listing_id]);
    await db.query('DELETE FROM sh_media WHERE listing_id=$1', [existing.local_listing_id]);
    await db.query("UPDATE sh_listings SET state='removed',contact_phone=NULL WHERE scope=$1 AND external_listing_id=$2", [scope,p.external_listing_id]);
    return listingOutcome({ ...existing, state: 'removed' });
  }

  const phone = p.contact_phone ?? null;
  if (existing && (existing.state === 'removed' || Number(existing.revision) !== p.expected_revision ||
      phone !== existing.contact_phone)) return conflict();
  const entry = config.mapping.categories[p.external_category];
  const category = await one(db, `SELECT c.id, sc.id AS subcategory_id,sc.fields FROM categories c
    JOIN categories sc ON sc.parent_id=c.id WHERE c.slug=$1 AND sc.slug=$2`, [entry.category,entry.subcategory]);
  if (!category || category.fields.some(field => field.required && !Object.hasOwn(p.fields,field.name)) ||
      Object.entries(entry.fields).some(([name,rule]) => {
        const field = category.fields.find(field => field.name === name);
        if (!field) return true;
        if (field.type === 'number') return !['integer','number'].includes(rule.type);
        return rule.type !== field.type ||
          (rule.type === 'select' && rule.options.some(option => !field.options.includes(option)));
      })) return unsupported();

  const price = (BigInt(p.price_minor) / 100n).toString() + '.' + String(p.price_minor % 100).padStart(2, '0');
  const files = images.map(image => ({ ...image, id: randomUUID() }));
  const urls = files.map(file => new URL('/api/salehub/media/' + file.id, config.publicApi).href);
  const title = p.title.trim();
  const description = p.description.trim();
  const externalId = existing?.external_listing_id ?? randomUUID();
  let listingId = existing?.local_listing_id;
  if (!existing) {
    listingId = await insertListing(db, {
      userId: account.user_id, categoryId: category.id, subcategoryId: category.subcategory_id,
      title, description, price, currency: p.currency, city: 'Bakı', phone: phone ?? '',
      images: urls, attributes: p.fields, status: 'in_review',
    });
    await db.query(`INSERT INTO sh_listings(scope,external_listing_id,local_listing_id,account_ref,request_id,revision,contact_phone,state)
      VALUES($1,$2,$3,$4,$5,$6,$7,'in_review')`, [scope,externalId,listingId,p.account_ref,item.request_id,item.revision,phone]);
  } else {
    await db.query(`UPDATE listings SET category_id=$2,subcategory_id=$3,title=$4,description=$5,price=$6,
      currency=$7,images=$8,attributes=$9,status='in_review',updated_at=now() WHERE id=$1`,
    [listingId,category.id,category.subcategory_id,title,description,price,p.currency,JSON.stringify(urls),JSON.stringify(p.fields)]);
    await db.query('DELETE FROM sh_media WHERE listing_id=$1', [listingId]);
    await db.query(`UPDATE sh_listings SET revision=$3,state='in_review',request_id=$4
      WHERE scope=$1 AND external_listing_id=$2`, [scope,externalId,item.revision,item.request_id]);
  }
  for (const file of files) {
    await db.query('INSERT INTO sh_media(id,listing_id,mime,content) VALUES($1,$2,$3,$4)',
      [file.id,listingId,file.mime,file.content]);
  }
  return { type: 'IN_REVIEW', revision: item.revision, external_listing_id: externalId };
}

export async function handle(db, config, item, images) {
  return item.type.startsWith('account.') ? handleAccount(db,config,item) : handleListing(db,config,item,images);
}

export async function confirmLink(db, config, token, userId, email) {
  if (!validToken(token)) return false;
  const account = await one(db, `SELECT account_ref FROM sh_accounts WHERE scope=$1 AND token_digest=$2
    AND operation='account.link' AND state='VERIFICATION_REQUIRED' AND expires_at>now() AND user_id IS NULL FOR UPDATE`,
  [config.scope,tokenDigest(config,token)]);
  if (!account || !await one(db, 'SELECT id FROM users WHERE id=$1 AND verified=true AND email=$2', [userId,email])) return false;
  await db.query(`UPDATE sh_accounts SET user_id=$3,token_digest=NULL WHERE scope=$1 AND account_ref=$2`,
    [config.scope,account.account_ref,userId]);
  return true;
}

export async function decideAccount(db, config, id, approved, { expired = false } = {}) {
  const account = await one(db, `SELECT * FROM sh_accounts WHERE scope=$1 AND account_ref=$2
    AND state='VERIFICATION_REQUIRED' FOR UPDATE`, [config.scope,id]);
  if (!account) return false;
  if (expired !== (Date.parse(account.expires_at) <= Date.now())) return false;
  if (approved && account.operation === 'account.link' && !account.user_id) return false;

  let userId = account.user_id;
  let outcome = conflict();
  let state = expired ? 'EXPIRED' : 'REJECTED';
  if (approved) {
    if (!userId) {
      const user = await one(db, "INSERT INTO users(email,name) VALUES($1,'SaleHub satıcısı') RETURNING id",
        [randomUUID() + '@salehub.invalid']);
      userId = user.id;
    }
    await db.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [userId]);
    if (await one(db, "SELECT 1 FROM sh_accounts WHERE scope=$1 AND user_id=$2 AND state='CONNECTED'", [config.scope,userId])) {
      return false;
    }
    state = 'CONNECTED';
    outcome = { type: state, account_ref: id };
    if (account.operation === 'account.link') outcome.correlation_token = open(config,id,account.token_encrypted);
  }
  await db.query(`UPDATE sh_accounts SET state=$3,user_id=$4,token_encrypted=NULL,token_digest=NULL
    WHERE scope=$1 AND account_ref=$2`, [config.scope,id,state,approved ? userId : null]);
  await laterFact(db,config,account.request_id,outcome);
  return true;
}

export async function decideListing(db, config, id, expectedRevision, approved) {
  const listing = await one(db, `SELECT * FROM sh_listings WHERE scope=$1 AND external_listing_id=$2
    AND state='in_review' AND revision=$3 FOR UPDATE`, [config.scope,id,expectedRevision]);
  if (!listing) return false;
  const state = approved ? 'active' : 'rejected';
  await db.query('UPDATE sh_listings SET state=$3 WHERE scope=$1 AND external_listing_id=$2', [config.scope,id,state]);
  await db.query('UPDATE listings SET status=$2,updated_at=now() WHERE id=$1', [listing.local_listing_id,state]);
  await laterFact(db,config,listing.request_id,listingOutcome({ ...listing,state }));
  return true;
}
