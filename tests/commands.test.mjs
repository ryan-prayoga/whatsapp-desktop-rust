import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = file => readFileSync(new URL('../src-tauri/' + file, import.meta.url), 'utf8');
const capability = JSON.parse(read('capabilities/default.json'));
const manifest = read('build.rs');
const handlers = read('src/lib.rs');
const runtime = read('assets/injected.js');

test('each web command has a native handler and permission for account webviews', () => {
  // The account store wraps invokeBackend in call(), so collect both.
  const commands = new Set([...runtime.matchAll(/(?:invokeBackend|call)\('([a-z_]+)'/g)].map(match => match[1]));
  assert.ok(commands.has('set_native_theme'));
  assert.ok(commands.has('get_always_on_top'));
  assert.deepEqual(capability.windows, ['main', 'account-*']);
  for (const command of [
    'list_accounts', 'add_account', 'open_account', 'open_account_at', 'show_all_accounts',
    'rename_account', 'move_account', 'remove_account', 'set_open_on_start',
    'get_shared_settings', 'share_setting',
  ]) {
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
  for (const command of ['get_app_lock', 'set_app_lock', 'lock_app', 'unlock_app']) {
    assert.ok(runtime.includes("invokeBackend('" + command + "'"), command);
  }
  // The page can only ask to unlock; native code flips the state after auth.
  assert.match(lock, /auth::authenticate\("membuka kunci WhatsApp Desk"\)\.await\?/);
  assert.match(lock, /pub async fn set_app_lock[\s\S]*auth::authenticate\(reason\)\.await\?/);
  assert.match(lock, /LAPolicy::DeviceOwnerAuthentication;/);
  // The lock screen sits outside <body> so the inert page cannot cover it.
  assert.ok(runtime.includes('document.documentElement.appendChild(screen)'));
  assert.ok(runtime.includes('document.body.inert = value'));
  // The timeout only accepts the listed choices.
  assert.match(lock, /AUTO_LOCK_CHOICES: \[u32; 6\] = \[0, 1, 5, 15, 30, 60\]/);
  for (const minutes of ['0', '1', '5', '15', '30', '60']) {
    assert.ok(runtime.includes('<option value="' + minutes + '">'), minutes);
  }
  // A lock button sits in WhatsApp's navigation rail.
  assert.ok(runtime.includes("item.id = 'wa-rail-lock-item'"));
  // Locked notifications hide sender and message text.
  assert.match(read('src/commands.rs'), /AppLock>\(\)\.is_locked\(\)/);
});

test('settings changed in one account window are shared with the others', () => {
  const accounts = read('src/accounts.rs');
  for (const key of ['theme', 'badge', 'privacy', 'mute']) {
    assert.ok(runtime.includes("shareSetting('" + key + "'"), key);
    assert.ok(accounts.includes('("' + key + '", serde_json::Value::'), key);
  }
  // A change applied from another window is not sent back again.
  assert.ok(runtime.includes('window.__waDeskApplySetting = function(key, value)'));
  assert.ok(accounts.includes('if other.label() != window.label()'));
});

test('account switching is reachable from the page, the tray and the menu bar', () => {
  const menus = read('src/menus.rs');
  assert.ok(runtime.includes("/^Digit([1-9])$/"));
  assert.ok(runtime.includes("item.id = 'wa-rail-account-item'"));
  assert.match(menus, /format!\("CmdOrCtrl\+\{\}", index \+ 1\)/);
  assert.match(menus, /strip_prefix\("account:"\)/);
  // The primary account keeps its login: it cannot be removed.
  assert.match(read('src/accounts.rs'), /if id == 0 \{\n\s+return Err\("Akun utama tidak bisa dihapus\."/);
});

test('a notification click is routed back to the account and the page that sent it', () => {
  const notify = read('src/notify.rs');
  // The backend calls the page hook the polyfill defines, with the tag it sent.
  assert.ok(notify.includes('window.__waDeskNotificationClicked?.({tag})'));
  assert.ok(runtime.includes('window.__waDeskNotificationClicked = function(tag)'));
  assert.match(runtime, /invokeBackend\('send_notification', \{ title: [^}]*tag: tag \}\)/);
  assert.match(read('src/commands.rs'), /crate::notify::show\(&window, tag\.unwrap_or\(0\), &title, &body\)/);
  assert.ok(handlers.includes('notify::init(app.handle());'));
});
