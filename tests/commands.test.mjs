import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = file => readFileSync(new URL('../src-tauri/' + file, import.meta.url), 'utf8');
const capability = JSON.parse(read('capabilities/default.json'));
const manifest = read('build.rs');
const handlers = read('src/lib.rs');
const runtime = read('assets/injected.js');

test('each web command has a native handler and permission for account webviews', () => {
  const commands = new Set([...runtime.matchAll(/invokeBackend\('([a-z_]+)'/g)].map(match => match[1]));
  assert.ok(commands.has('set_native_theme'));
  assert.ok(commands.has('get_always_on_top'));
  assert.deepEqual(capability.windows, ['main', 'account-*']);
  for (const command of ['list_accounts', 'add_account', 'open_account']) {
    assert.ok(commands.has(command));
  }
  for (const command of commands) {
    assert.ok(handlers.includes('::' + command + ','), command);
    assert.ok(manifest.includes('"' + command + '"'), command);
    assert.ok(capability.permissions.includes('allow-' + command.replaceAll('_', '-')), command);
  }
});

test('remote page can select a folder only through the native picker', () => {
  assert.deepEqual(capability.remote.urls, ['https://web.whatsapp.com/*']);
  assert.ok(capability.permissions.includes('allow-pick-download-dir'));
  assert.ok(!capability.permissions.includes('allow-set-download-dir'));
  assert.ok(!handlers.includes('commands::set_download_dir'));
  assert.ok(!manifest.includes('"set_download_dir"'));
});
