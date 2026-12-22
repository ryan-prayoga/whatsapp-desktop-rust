// WKWebView hides cameras and microphones unless the bundle declares why it needs
// them and, under the hardened runtime, is signed with the matching entitlements.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(`../src-tauri/${path}`, import.meta.url), 'utf8');

test('macOS bundle declares camera and microphone usage', () => {
  const plist = read('Info.plist');
  for (const key of ['NSCameraUsageDescription', 'NSMicrophoneUsageDescription']) {
    assert.match(plist, new RegExp(`<key>${key}</key>\\s*<string>[^<]+</string>`));
  }
});

test('hardened runtime is entitled to use camera and microphone', () => {
  const { bundle } = JSON.parse(read('tauri.conf.json'));
  assert.equal(bundle.macOS?.entitlements, 'Entitlements.plist');
  const entitlements = read(bundle.macOS.entitlements);
  for (const key of ['com.apple.security.device.camera', 'com.apple.security.device.audio-input']) {
    assert.match(entitlements, new RegExp(`<key>${key.replaceAll('.', '\\.')}</key>\\s*<true/>`));
  }
});
