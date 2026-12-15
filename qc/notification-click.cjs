// A click on a native banner is handed back to the page by tag and must reach
// WhatsApp's own handlers (onclick and click listeners) exactly once.
const pw = require('playwright');
const path = require('node:path');

async function check(engine) {
  const browser = await pw[engine].launch({ executablePath: process.env[engine.toUpperCase() + '_BIN'] });
  try {
    const page = await browser.newPage();
    await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<title>WhatsApp</title><body></body>' }));
    await page.addInitScript(() => {
      window.sent = [];
      window.__TAURI__ = { core: { async invoke(command, args) {
        if (command === 'send_notification') window.sent.push(args);
      } } };
    });
    await page.addInitScript({ path: path.join(__dirname, '../src-tauri/assets/injected.js') });
    await page.goto('https://fixture.invalid/');
    const result = await page.evaluate(async () => {
      const calls = [];
      const first = new Notification('Budi', { body: 'Halo', tag: 'chat-1' });
      first.onclick = event => calls.push('onclick:' + event.type + ':' + (event.target === first));
      first.addEventListener('click', () => calls.push('listener'));
      const second = new Notification('Sari', { body: 'Hai' });
      second.onclick = () => calls.push('second');
      await new Promise(resolve => setTimeout(resolve, 50));
      const [a, b] = window.sent.map(args => args.tag);
      const clicked = window.__waDeskNotificationClicked(a);
      const again = window.__waDeskNotificationClicked(a);
      const unknown = window.__waDeskNotificationClicked(999999);
      second.close();
      const afterClose = window.__waDeskNotificationClicked(b);
      return {
        tags: [a, b],
        bodies: window.sent.map(args => args.body),
        instance: first instanceof Notification && first.tag === 'chat-1',
        clicked, again, unknown, afterClose, calls,
      };
    });
    console.log(engine, 'notification click', JSON.stringify(result));
    const ok = result.tags[0] > 0 && result.tags[1] > result.tags[0]
      && result.bodies.join() === 'Halo,Hai'
      && result.instance
      && result.clicked === true && result.again === false && result.unknown === false
      && result.afterClose === false
      && result.calls.join() === 'onclick:click:true,listener';
    if (!ok) process.exitCode = 1;

    // Banners outlive the page. After a reload an old tag must not open the
    // chat of a newer notification.
    await page.reload();
    const reloaded = await page.evaluate(async oldTags => {
      const fresh = new Notification('Tono', { body: 'Baru' });
      let opened = false;
      fresh.onclick = () => { opened = true; };
      await new Promise(resolve => setTimeout(resolve, 50));
      const stale = oldTags.map(tag => window.__waDeskNotificationClicked(tag));
      return { stale, opened, tag: window.sent[0].tag };
    }, result.tags);
    console.log(engine, 'stale click after reload', JSON.stringify(reloaded));
    if (reloaded.stale.some(Boolean) || reloaded.opened || !Number.isSafeInteger(reloaded.tag)) process.exitCode = 1;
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
