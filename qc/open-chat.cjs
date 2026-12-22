// A wa.me link must open in place when WhatsApp Web handles the click, and load
// the link when it does not.
const pw = require('playwright');
const path = require('node:path');

const CHAT = 'https://web.whatsapp.com/send/?phone=12025550123&type=phone_number&text=halo+%26+hai';

async function check(engine) {
  const browser = await pw[engine].launch({ executablePath: process.env[engine.toUpperCase() + '_BIN'] });
  try {
    const page = await browser.newPage();
    await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<title>WhatsApp</title><body></body>' }));
    await page.addInitScript(() => {
      window.__TAURI__ = { core: { async invoke() {} } };
    });
    await page.addInitScript({ path: path.join(__dirname, '../src-tauri/assets/injected.js') });
    await page.goto('https://web.whatsapp.com/');

    // The same shape as WhatsApp Web's own handler: capture on window, <a> only.
    const handled = await page.evaluate(async url => {
      window.samePage = true;
      document.body.inert = true; // the app lock is on
      const seen = [];
      window.addEventListener('click', event => {
        if (event.target.nodeName !== 'A') return;
        seen.push(event.target.getAttribute('href'));
        event.preventDefault();
      }, { capture: true, once: true });
      window.__waDeskOpenChat(url);
      await new Promise(resolve => setTimeout(resolve, 300));
      return { seen, path: location.pathname, left: document.querySelectorAll('a[href*="/send/"]').length };
    }, CHAT);
    const samePage = await page.evaluate(() => window.samePage === true);

    await Promise.all([
      page.waitForURL(CHAT, { timeout: 5000 }),
      page.evaluate(url => window.__waDeskOpenChat(url), CHAT),
    ]);
    const reloaded = await page.evaluate(() => window.samePage === undefined);

    console.log(engine, 'open chat', JSON.stringify({ ...handled, samePage, reloaded }));
    if (handled.seen.join() !== CHAT || handled.path !== '/' || handled.left || !samePage || !reloaded) process.exitCode = 1;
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
