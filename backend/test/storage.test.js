/**
 * Responsibility: Tests for JSON store creation, validation, atomic-ish update and corrupt-file safety.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { JsonStore } from '../src/storage/jsonStore.js';

async function tmpDir() {
  return fs.mkdtemp(path.join(os.tmpdir(), 'deadpool-store-'));
}

test('creates the data file with defaults on first run', async () => {
  const dir = await tmpDir();
  const store = new JsonStore(dir);
  const data = await store.init();
  assert.equal(data.version, 1);
  const onDisk = JSON.parse(await fs.readFile(path.join(dir, 'agent-data.json'), 'utf8'));
  assert.equal(onDisk.profile.timezone, 'Asia/Kolkata');
  await fs.rm(dir, { recursive: true, force: true });
});

test('persists updates and keeps a backup', async () => {
  const dir = await tmpDir();
  const store = new JsonStore(dir);
  await store.init();
  await store.update((d) => {
    d.profile.displayName = 'Alex';
    return d;
  });
  const reloaded = new JsonStore(dir);
  assert.equal((await reloaded.init()).profile.displayName, 'Alex');
  await fs.access(path.join(dir, 'agent-data.backup.json'));
  await fs.rm(dir, { recursive: true, force: true });
});

test('refuses to overwrite a corrupt file', async () => {
  const dir = await tmpDir();
  await fs.writeFile(path.join(dir, 'agent-data.json'), '{ not json', 'utf8');
  const store = new JsonStore(dir);
  await assert.rejects(() => store.init(), /not valid JSON/);
  assert.equal(await fs.readFile(path.join(dir, 'agent-data.json'), 'utf8'), '{ not json');
  await fs.rm(dir, { recursive: true, force: true });
});

test('a rejected update leaves in-memory and on-disk state unchanged', async () => {
  const dir = await tmpDir();
  const store = new JsonStore(dir);
  await store.init();
  await assert.rejects(() =>
    store.update((d) => {
      d.preferences.approvalRequired = 'yes';
      return d;
    }),
  );
  assert.equal(store.read().preferences.approvalRequired, true);
  const onDisk = JSON.parse(await fs.readFile(path.join(dir, 'agent-data.json'), 'utf8'));
  assert.equal(onDisk.preferences.approvalRequired, true);
  await fs.rm(dir, { recursive: true, force: true });
});
