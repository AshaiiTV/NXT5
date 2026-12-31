import { createHash } from 'node:crypto';
import { crc32 } from 'node:zlib';
import { discordError } from './discord-access';

const PREFIX = 'data:image/png;base64,';
export const MAX_IMAGE_BASE64 = 4 * 1024 * 1024;
const MAX_EDGE = 4096;

// Only static PNGs. Check the framing, dimensions and chunk boundaries before
// saving any data. Never load a URL or inflate an uploaded image in a function.
function validPng(bytes: Buffer) {
  if (bytes.length < 57 || bytes.toString('hex', 0, 8) !== '89504e470d0a1a0a') return false;
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
  if (!width || !height || width > MAX_EDGE || height > MAX_EDGE) return false;
  let hasPixels = false;
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString('latin1', offset + 4, offset + 8);
    const end = offset + 8 + length;
    if (end + 4 > bytes.length || crc32(bytes.subarray(offset + 4, end)) !== bytes.readUInt32BE(end)) return false;
    if (offset === 8 ? type !== 'IHDR' || length !== 13 : type === 'IHDR' || type === 'acTL') return false;
    if (type === 'IDAT' && length) hasPixels = true;
    if (type === 'IEND') return hasPixels && !length && end + 4 === bytes.length;
    offset = end + 4;
  }
  return false;
}

export function parseAnnouncementImage(value: unknown) {
  if (value == null) return null;
  const { dataUrl, alt = '' } = value as {dataUrl?: string; alt?: string};
  const invalid = () => discordError('Choisis un fichier PNG de 3 Mio maximum, limité à 4 096 pixels par côté.', 400, 'DISCORD_ANNOUNCEMENT_IMAGE_INVALID');
  if (typeof alt !== 'string' || alt.length > 512 || alt.includes('\0')) {
    throw discordError('La description du visuel est limitée à 512 caractères.', 400, 'DISCORD_ANNOUNCEMENT_ALT_INVALID');
  }
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith(PREFIX)) throw invalid();
  const base64 = dataUrl.slice(PREFIX.length);
  if (base64.length > MAX_IMAGE_BASE64) throw invalid();
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.toString('base64') !== base64 || !validPng(bytes)) throw invalid();
  return { base64, alt, hash: createHash('sha256').update(bytes).digest('hex') };
}

export function storedAnnouncementImage(batch: Record<string, any>) {
  return batch.image_hash ? { dataUrl: PREFIX + batch.image_base64, alt: batch.image_alt } : null;
}
