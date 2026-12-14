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

test('app lock state and authentication stay in the native layer', () => {
  const lock = read('src/applock.rs');
  for (const command of [
    'get_app_lock', 'set_app_lock', 'lock_app', 'unlock_app',
    'unlock_app_with_secret', 'set_app_lock_secret', 'clear_app_lock_secret',
  ]) {
    assert.ok(runtime.includes("invokeBackend('" + command + "'"), command);
  }
  // The page can only ask to unlock; native code flips the state after auth.
  assert.match(lock, /auth::authenticate\("membuka kunci WhatsApp Desk"\)\.await\?/);
  assert.match(lock, /pub async fn unlock_app_with_secret[\s\S]*?check_secret\(&app, secret\)\.await\?/);
  // Changing lock settings needs Touch ID or the current PIN.
  for (const command of ['set_app_lock', 'set_app_lock_secret', 'clear_app_lock_secret']) {
    assert.match(lock, new RegExp('pub async fn ' + command + '\\([\\s\\S]*?verify_owner\\(&app, current'), command);
  }
  // The PIN is stored only as a salted Argon2id hash.
  assert.match(lock, /hash_password\(secret\.as_bytes\(\)\)/);
  assert.ok(!runtime.includes('localStorage.setItem(\'wa_desk_pin'));
  assert.match(lock, /LAPolicy::DeviceOwnerAuthentication;/);
  // The lock screen sits outside <body> so the inert page cannot cover it.
  assert.ok(runtime.includes('document.documentElement.appendChild(screen)'));
  assert.ok(runtime.includes('document.body.inert = value'));
  // Locked notifications hide sender and message text.
  assert.match(read('src/commands.rs'), /AppLock>\(\)\.is_locked\(\)/);
});
