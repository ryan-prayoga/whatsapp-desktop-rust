const assert = require('node:assert/strict');
const path = require('node:path');
const pw = require('playwright');

async function check(engine) {
  const browser = await pw[engine].launch({ executablePath: process.env[engine.toUpperCase() + '_BIN'] });
  try {
    const page = await browser.newPage();
    await page.route('https://fixture.invalid/', route => route.fulfill({
      contentType: 'text/html',
      body: '<main id="main"><div data-id="first"><button aria-label="Play voice message"><span data-icon="audio-play">Play</span></button></div></main>'
    }));
    await page.addInitScript({ path: path.join(__dirname, '../src-tauri/assets/injected.js') });
    await page.goto('https://fixture.invalid/');
    await page.evaluate(() => {
      window.played = [];
      document.querySelector('button').onclick = event => played.push(event.target.closest('[data-id]').dataset.id);
    });
    await page.click('button');
    await page.mouse.down();
    await page.evaluate(() => { document.querySelector('[data-id]').dataset.id = 'second'; });
    await page.mouse.up();
    assert.deepEqual(await page.evaluate(() => played), ['first']);
    await page.click('button');
    await page.press('button', 'Enter');
    assert.deepEqual(await page.evaluate(() => played), ['first', 'second', 'second']);
    await page.evaluate(() => {
      document.querySelector('#main').innerHTML = ['top', 'middle', 'bottom'].map(id =>
        `<div data-id="${id}" style="height:60px"><button style="position:relative">
          <span data-icon="audio-play">Play</span>
          <i style="position:absolute;inset:-60px 0 60px"></i>
        </button></div>`).join('');
      window.played = [];
      document.querySelector('#main').onclick = event => played.push(event.target.closest('[data-id]').dataset.id);
    });
    for (const icon of await page.locator('[data-icon]').all()) {
      const box = await icon.boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    }
    assert.deepEqual(await page.evaluate(() => played), ['top', 'middle', 'bottom']);
    console.log(engine, 'voice click OK');
  } finally {
    await browser.close();
  }
}

(async () => {
  for (const engine of ['webkit', 'chromium']) await check(engine);
})().catch(error => { console.error(error); process.exitCode = 1; });
