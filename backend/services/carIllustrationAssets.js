import { mkdir, copyFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import records from '../../shared/car-image-credits.json' with { type: 'json' };
import { carPhotoDirectory } from './carPhotoService.js';

// Chỉ chuẩn bị ảnh minh họa công khai; không đọc khóa, không kết nối MongoDB.
export async function ensureCarIllustrationAssets() {
  const source = fileURLToPath(new URL('../assets/car-illustrations/', import.meta.url));
  const destination = carPhotoDirectory();
  await mkdir(destination, { recursive: true });
  let copied = 0;
  for (const record of records) {
    const filename = record.image.split('/').pop();
    if (!/^[a-f0-9-]{36}\.webp$/.test(filename)) throw new Error('Invalid illustration filename');
    try { await copyFile(join(source, filename), join(destination, filename), constants.COPYFILE_EXCL); copied++; }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
  }
  return { copied, total: records.length };
}
