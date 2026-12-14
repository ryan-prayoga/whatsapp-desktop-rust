// Regression tests for remounted navigation and blocked native requests.
const pw = require('playwright');
const path = require('node:path');

async function check(engine) {
  const browser = await pw[engine].launch({ executablePath: process.env[engine.toUpperCase() + '_BIN'] });
  try {
    const page = await browser.newPage();
    await page.route('**/*', route => route.fulfill({
      contentType: 'text/html',
      body: '<title>(6) WhatsApp</title><body><nav><button aria-label="Chats, 6 unread messages"></button></nav><div id="pane-side"></div></body>',
    }));
    await page.addInitScript(() => {
      window.__TAURI__ = { core: { async invoke(command, args) {
        if (command !== 'update_dock_badge') return;
        if (window.stall) {
          window.stall = false;
          window.stalled = true;
          await new Promise(resolve => { window.releaseStalled = resolve; });
        }
        window.displayed = args.count;
      } } };
    });
    await page.addInitScript({path: path.join(__dirname, '../src-tauri/assets/injected.js')});
    await page.goto('https://fixture.invalid/');
    const reset = async () => {
      await page.reload();
      await page.waitForFunction(() => window.displayed === '6', null, {timeout:3000});
    };
    const expectClear = async name => {
      await page.waitForTimeout(1800);
      const value = await page.evaluate(() => window.displayed);
      console.log(engine, name, JSON.stringify(value));
      if (value !== '') process.exitCode = 1;
    };
    await reset();
    await page.evaluate(() => { document.querySelector('button').setAttribute('aria-label', 'Chats'); });
    await expectClear('existing tab');
    await reset();
    await page.evaluate(() => { document.querySelector('nav').innerHTML = '<button aria-label="Chats"></button>'; });
    await expectClear('replaced tab');
    await reset();
    await page.evaluate(() => {
      document.querySelector('nav').outerHTML = '<nav><button aria-label="Chats"></button></nav>';
    });
    await expectClear('replaced navigation');
    await page.evaluate(() => { document.title = '(9) WhatsApp'; });
    await page.waitForFunction(() => window.displayed === '9', null, {timeout:2000});
    await reset();
    await page.evaluate(() => {
      window.stall = true;
      document.querySelector('button').setAttribute('aria-label', 'Chats, 7 unread messages');
    });
    await page.waitForFunction(() => window.stalled, null, {timeout:3000});
    await page.evaluate(() => {
      document.title = 'WhatsApp';
      document.querySelector('button').setAttribute('aria-label', 'Chats, 0 unread messages');
      window.dispatchEvent(new Event('focus'));
    });
    await expectClear('pending IPC then zero and focus');
    await page.evaluate(() => { window.releaseStalled(); });
    await expectClear('late response after timeout');
  } finally {
    await browser.close();
  }
}

(async () => {
  for (const engine of ['webkit', 'chromium']) await check(engine);
})().catch(error => { console.error(error); process.exitCode = 1; });
