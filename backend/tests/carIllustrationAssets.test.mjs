import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, resolve, basename } from 'node:path';
import records from '../../shared/car-image-credits.json' with { type: 'json' };
import { ensureCarIllustrationAssets } from '../services/carIllustrationAssets.js';

test('a fresh installation prepares 26 photos and does not overwrite existing files', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'recars-packaged-photos-'));
  const before = process.env.CAR_UPLOAD_DIR;
  process.env.CAR_UPLOAD_DIR = folder;
  t.after(async () => {
    if (before === undefined) delete process.env.CAR_UPLOAD_DIR; else process.env.CAR_UPLOAD_DIR = before;
    assert.equal(dirname(resolve(folder)), resolve(tmpdir()));
    assert.ok(basename(folder).startsWith('recars-packaged-photos-'));
    await rm(folder, { recursive: true, force: true });
  });
  assert.deepEqual(await ensureCarIllustrationAssets(), { copied: 26, total: 26 });
  const first = join(folder, records[0].image.split('/').pop());
  assert.equal((await readFile(first)).toString('ascii', 0, 4), 'RIFF');
  const existing = Buffer.from('existing file must not be overwritten');
  await writeFile(first, existing);
  assert.deepEqual(await ensureCarIllustrationAssets(), { copied: 0, total: 26 });
  assert.deepEqual(await readFile(first), existing);
});
