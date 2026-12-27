import sharp from 'sharp';
import { GatewayError } from './gateway.js';
import { sha } from './repository.js';

export const MAX_BYTES = 8 * 1024 * 1024;
export const MAX_PIXELS = 20_000_000;
export const MIMES = ['image/jpeg', 'image/png'];
export class InvalidMedia extends Error {}

export async function downloadImages(gateway, item, deadline) {
  const images = [];
  for (const image of [...item.payload.media].sort((a, b) => a.position - b.position)) {
    let result;
    try {
      result = await gateway.request('/v1/requests/' + item.request_id + '/media/' + image.ref, undefined,
        { binary: true, deadline });
    } catch (error) {
      if ([404, 422].includes(error.status) || error.code === 'LOCAL_SIZE') throw new InvalidMedia();
      throw error;
    }
    const { buf, headers } = result;
    if (!buf.length || buf.length > MAX_BYTES || headers['content-type'] !== image.mime ||
        headers['x-content-sha256'] !== image.sha256 || sha(buf) !== image.sha256) throw new InvalidMedia();

    let clean;
    try {
      const decoder = sharp(buf, { limitInputPixels: MAX_PIXELS, failOn: 'warning' });
      const metadata = await decoder.metadata();
      const format = image.mime === 'image/jpeg' ? 'jpeg' : 'png';
      if (metadata.format !== format || (metadata.pages ?? 1) !== 1 ||
          (image.width !== null && image.width !== metadata.width) ||
          (image.height !== null && image.height !== metadata.height)) throw new InvalidMedia();
      clean = await decoder.rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
        .toFormat(format).toBuffer();
    } catch { throw new InvalidMedia(); }
    if (Date.now() >= deadline) throw new GatewayError('SaleHub media deadline');
    if (clean.length > MAX_BYTES) throw new InvalidMedia();
    images.push({ mime: image.mime, content: clean });
  }
  return images;
}
