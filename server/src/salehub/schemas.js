import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { parse } from 'yaml';

const contract = parse(readFileSync(new URL('./salehub-pull.openapi.yaml', import.meta.url), 'utf8'));
const ajv = new Ajv2020({ strictRequired: false, strictTypes: false });
addFormats(ajv);
ajv.addFormat('uuid', /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i);
const definitions = JSON.parse(JSON.stringify(contract.components.schemas).replaceAll(
  '#/components/schemas/', '#/$defs/',
));
ajv.addSchema({ $id: 'salehub-contract', $defs: definitions });

const schema = name => ajv.compile({ $ref: 'salehub-contract#/$defs/' + name });
export const validWebhook = schema('WorkAvailableEvent');
export const validClaimRequest = schema('ClaimRequest');
export const validItem = schema('ClaimItem');
export const validResult = schema('ResultRequest');
export const validEvent = schema('PartnerEventRequest');
export const validAck = schema('OutcomeAck');
export const validConflict = schema('OutcomeConflictAck');
export const isUuid = ajv.compile({ type: 'string', format: 'uuid' });
export const isDate = ajv.compile({ type: 'string', format: 'date-time' });
const claimPage = contract.components.schemas.ClaimResponse;
export const validPage = ajv.compile({
  ...claimPage, properties: { ...claimPage.properties, items: { ...claimPage.properties.items, items: {} } },
});

const forbidden = new Set(['__proto__', 'constructor', 'prototype']);
export function safeJson(value, depth = 0) {
  if (depth > 24) return false;
  if (typeof value === 'string') return !/[\u0000\uD800-\uDFFF]/u.test(value);
  if (typeof value === 'number') return Number.isFinite(value);
  if (!value || typeof value !== 'object') return true;
  return Object.entries(value).every(([key, item]) => !forbidden.has(key) && safeJson(key) && safeJson(item, depth + 1));
}

const nonempty = { type: 'string', minLength: 1, maxLength: 128 };
const field = {
  type: 'object', additionalProperties: false, required: ['type', 'required'],
  properties: {
    type: { enum: ['text', 'integer', 'number', 'select'] }, required: { type: 'boolean' },
    options: { type: 'array', minItems: 1, uniqueItems: true, items: nonempty },
    unit: nonempty, maxLength: { type: 'integer', minimum: 1, maximum: 2000 },
  },
  if: { properties: { type: { const: 'select' } } }, then: { required: ['options'] },
};
const mapping = ajv.compile({
  type: 'object', additionalProperties: false, required: ['release_id', 'categories'],
  properties: {
    release_id: { type: 'string', format: 'uuid' },
    categories: {
      type: 'object', minProperties: 1, maxProperties: 100,
      additionalProperties: {
        type: 'object', additionalProperties: false,
        required: ['id', 'version', 'category', 'subcategory', 'currency', 'minPhotos', 'maxPhotos', 'fields'],
        properties: {
          id: nonempty, version: nonempty, category: nonempty, subcategory: nonempty, currency: { const: 'AZN' },
          minPhotos: { type: 'integer', minimum: 0, maximum: 10 },
          maxPhotos: { type: 'integer', minimum: 1, maximum: 10 },
          fields: { type: 'object', maxProperties: 40, additionalProperties: field },
        },
      },
    },
  },
});

export const validateMapping = value => safeJson(value) && mapping(value) &&
  Object.values(value.categories).every(category => category.minPhotos <= category.maxPhotos);
