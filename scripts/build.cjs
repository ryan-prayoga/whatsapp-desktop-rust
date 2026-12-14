// Use a stable Keychain identity when building a local macOS app.
const { execFileSync, spawnSync } = require('node:child_process');
const args = process.argv.slice(2);
const env = { ...process.env };

if (process.platform === 'darwin' && !args.includes('--no-bundle')) {
  if (!env.APPLE_SIGNING_IDENTITY) {
    const identities = execFileSync('/usr/bin/security', ['find-identity', '-v', '-p', 'codesigning'], { encoding: 'utf8' });
    const choices = [...identities.matchAll(/"(Apple Development: [^"]+)"/g)];
    if (choices.length !== 1) {
      throw new Error('Pilih sertifikat macOS dengan APPLE_SIGNING_IDENTITY sebelum membuat paket.');
    }
    env.APPLE_SIGNING_IDENTITY = choices[0][1];
  }
  if (env.APPLE_SIGNING_IDENTITY.trim() === '-') {
    throw new Error('Gunakan sertifikat macOS yang konsisten untuk akses Keychain.');
  }
  // Local .app builds do not need the separate updater signing key.
  if (!env.TAURI_SIGNING_PRIVATE_KEY && !args.some(arg => ['--config', '-c'].includes(arg))) {
    args.unshift('--config', JSON.stringify({ bundle: { createUpdaterArtifacts: false } }));
  }
}

const result = spawnSync(process.execPath, [require.resolve('@tauri-apps/cli/tauri.js'), 'build', ...args], {
  env, stdio: 'inherit',
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
