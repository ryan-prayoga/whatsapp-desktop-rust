// The lock and account buttons must line up with WhatsApp's own rail icons,
// even when the rail's containers do not centre their children.
const pw = require('playwright');
const path = require('node:path');

const RAIL = `<title>WhatsApp</title>
<style>
  body { margin: 0; background: #111b21; }
  header { position: fixed; top: 0; bottom: 0; left: 0; width: 64px; display: flex; flex-direction: column; }
  .group { display: flex; flex-direction: column; align-items: flex-start; }
  .bottom { margin-top: auto; padding-bottom: 12px; }
  .slot { padding-left: 12px; }
  .slot button { width: 40px; height: 40px; border: none; border-radius: 50%; }
</style>
<header>
  <div class="group">
    <div class="slot"><button aria-label="Chats"></button></div>
    <div class="slot"><button aria-label="Calls"></button></div>
    <div class="slot"><button aria-label="Status"></button></div>
    <div class="slot"><button aria-label="Channels"></button></div>
  </div>
  <div class="group bottom">
    <div class="slot"><button aria-label="Media"></button></div>
    <div class="slot"><button aria-label="Profile"></button></div>
    <div class="slot"><button aria-label="Settings"></button></div>
  </div>
</header>
<div id="pane-side"></div>`;

const ACCOUNTS = {
  current: 'main', supported: true, open_on_start: true, error: null,
  accounts: [
    { id: 0, label: 'main', name: 'Utama', color: '#4fb39a', unread: 0, open: true },
    { id: 1, label: 'account-1', name: 'Kerja', color: '#6fa8dc', unread: 2, open: true },
  ],
};

async function check(engine) {
  const browser = await pw[engine].launch({ executablePath: process.env[engine.toUpperCase() + '_BIN'] });
  try {
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
    await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: RAIL }));
    await page.addInitScript(accounts => {
      window.__TAURI__ = { core: { async invoke(command) {
        if (command === 'list_accounts') return accounts;
      } } };
    }, ACCOUNTS);
    await page.addInitScript({ path: path.join(__dirname, '../src-tauri/assets/injected.js') });
    await page.goto('https://fixture.invalid/');
    await page.waitForSelector('#wa-rail-account', { timeout: 5000 });
    // Alignment runs on the rail's 1.5 s tick.
    await page.waitForTimeout(3500);
    const centres = await page.evaluate(() => {
      const centre = el => { const box = el.getBoundingClientRect(); return box.left + box.width / 2; };
      return {
        media: centre(document.querySelector('[aria-label="Media"]')),
        lock: centre(document.getElementById('wa-rail-lock')),
        account: centre(document.getElementById('wa-rail-account')),
        order: document.getElementById('wa-rail-account-item').nextElementSibling?.id,
      };
    });
    const off = Math.max(Math.abs(centres.lock - centres.media), Math.abs(centres.account - centres.media));
    console.log(engine, 'rail alignment', JSON.stringify(centres));
    if (off > 1 || centres.order !== 'wa-rail-lock-item') process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

(async () => {
  for (const engine of ['webkit', 'chromium']) await check(engine);
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
