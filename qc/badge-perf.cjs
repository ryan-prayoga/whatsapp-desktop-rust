// Regression checks and performance measurements. Requires Playwright with WebKit and Chromium installed.
const assert = require('node:assert/strict');
const pw = require('playwright');
const path = require('node:path');

async function diagnose(engine) {
  const browser = await pw[engine].launch({ executablePath: process.env[engine.toUpperCase() + '_BIN'] });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => route.fulfill({
      contentType: 'text/html',
      body: '<title>WhatsApp</title><body><nav></nav><video muted></video><div id="pane-side"></div></body>',
    }));
    await page.addInitScript(() => {
      window.badges = [];
      window.__TAURI__ = { core: { async invoke(cmd, args) {
        if (cmd === 'open_external_url') window.externalUrl = args.url;
        if (cmd === 'get_always_on_top') return true;
        if (cmd === 'check_for_updates') return { latest_version: '0.3.0' };
        if (cmd === 'download_and_install_update') return new Promise((_, reject) => { window.failUpdate = reject; });
        if (cmd !== 'update_dock_badge') return;
        if (window.rejectOnce) {
          window.rejectOnce = false;
          throw Error('temporary failure');
        }
        if (window.pauseNext) {
          window.pauseNext = false;
          await new Promise(resolve => { window.resume = resolve; });
        }
        badges.push(args.count);
        if (!window.drop) sessionStorage.nativeBadge = args.count;
      } } };
    });
    await page.addInitScript({path: path.join(__dirname, '../src-tauri/assets/injected.js')});
    await page.goto('https://fixture.invalid/');
    const title = value => page.evaluate(v => { document.title = v; }, value);
    await title('(6) WhatsApp');
    await page.waitForFunction(() => sessionStorage.nativeBadge === '6');
    await page.reload();
    await page.waitForFunction(() => sessionStorage.nativeBadge === "", null, {timeout: 3000});
    const snapshot = () => page.evaluate(() => ({ displayed: sessionStorage.nativeBadge, calls: badges.slice() }));
    const reload = await snapshot();
    await title('(6) WhatsApp');
    await page.waitForFunction(() => sessionStorage.nativeBadge === '6');
    await page.evaluate(() => { window.drop = true; });
    await title('WhatsApp');
    await page.waitForFunction(() => badges.at(-1) === '');
    await page.evaluate(() => { window.drop = false; });
    await page.waitForFunction(() => sessionStorage.nativeBadge === "", null, {timeout: 3000});
    const lostClear = await snapshot();
    await page.evaluate(() => { window.rejectOnce = true; });
    await title('(4) WhatsApp');
    await page.waitForFunction(() => sessionStorage.nativeBadge === '4', null, {timeout: 2000});
    await page.evaluate(() => { window.pauseNext = true; });
    await title('(8) WhatsApp');
    await page.waitForFunction(() => window.resume !== undefined);
    await title('WhatsApp');
    await page.waitForTimeout(100);
    await page.evaluate(() => window.resume());
    await page.waitForFunction(() => sessionStorage.nativeBadge === '', null, {timeout: 1000});
    const cases = await page.evaluate(async () => {
      const pane = document.getElementById('pane-side');
      const results = {};
      const check = async (name, title, html) => {
        document.title = title;
        pane.innerHTML = html;
        await new Promise(r => setTimeout(r, 100));
        results[name] = sessionStorage.nativeBadge;
      };
      await check('normalSix', '(6) WhatsApp', '');
      await check('normalClear', 'WhatsApp', '');
      document.querySelector('nav').innerHTML = '<button aria-label="Chats, 0 unread messages"></button>';
      await check('staleTitle', '(6) WhatsApp', '<div role="row" aria-label="Sudah dibaca"></div>');
      const tab = document.querySelector('nav button');
      tab.setAttribute('aria-label', 'Chat, 6 pesan belum dibaca');
      await check('navSix', '(6) WhatsApp', '');
      tab.setAttribute('aria-label', 'Chat');
      await new Promise(r => setTimeout(r, 100));
      results.readElsewhere = sessionStorage.nativeBadge;
      await check('newTitle', '(7) WhatsApp', '');
      document.querySelector('nav').innerHTML = '';
      await check('actionLabels', 'WhatsApp', '<div role="row" aria-label="Mark as unread"></div>'.repeat(6));
      await check('zero', '(0) WhatsApp', '');
      await check('otherTitle', 'WhatsApp (Beta)', '');
      await check('dotTitle', '(•) WhatsApp', '');
      await check('labelOnly', 'WhatsApp', '<span aria-label="Unread messages"></span>');
      await check('staleMarker', 'WhatsApp', '<span hidden data-testid="unread-count">6</span>');
      await check('rowOnly', 'WhatsApp', '<span aria-label="2 pesan belum dibaca">2</span>');
      window.dispatchEvent(new Event('focus'));
      await new Promise(r => setTimeout(r, 100));
      results.focusAfterClear = sessionStorage.nativeBadge;
      await check('freshCount', '(3) WhatsApp', '<span data-testid="unread-count">6</span>');
      await check('clearWithMarker', 'WhatsApp', '<span data-testid="unread-count">6</span>');
      window.toggleBadgeNotification();
      await check('disabled', '(6) WhatsApp', '');
      window.toggleBadgeNotification();
      await check('enabled', '(6) WhatsApp', '');
      return results;
    });
    assert.deepEqual(cases, {normalSix:'6',normalClear:'',staleTitle:'',navSix:'6',readElsewhere:'',newTitle:'7',actionLabels:'',zero:'',otherTitle:'',dotTitle:'',labelOnly:'',staleMarker:'',rowOnly:'',focusAfterClear:'',freshCount:'3',clearWithMarker:'',disabled:'',enabled:'6'});
    await title('WhatsApp');
    const ui = await page.evaluate(async () => {
      const wait = () => new Promise(r => setTimeout(r, 50));
      const key = (key, shiftKey = false) => window.dispatchEvent(new KeyboardEvent('keydown', {
        key, shiftKey, metaKey: key !== 'Escape', ctrlKey: key !== 'Escape', cancelable:true
      }));
      key('+', true);
      toggleMuteAudio();
      toggleMuteAudio();
      const link = document.createElement('a');
      link.href = 'https://examplewhatsapp.com/';
      document.body.append(link);
      link.onclick = e => e.preventDefault();
      link.click();
      key(',');
      await wait();
      const pin = isAlwaysOnTopActive();
      key(',');
      const closed = !window.updateModalUI;
      key(',');
      document.getElementById('wa-action-toggle-pin').click();
      document.getElementById('wa-btn-done').click();
      await wait();
      key(',');
      document.getElementById('wa-btn-guide-modal').click();
      key('Escape');
      const guide = !document.getElementById('wa-shortcuts-overlay') && !!document.getElementById('wa-settings-overlay');
      document.getElementById('wa-btn-check-updates').click();
      await wait();
      document.getElementById('wa-btn-update-start').click();
      document.getElementById('wa-update-modal-close-x').click();
      window.failUpdate('simulated');
      await wait();
      return { pin, closed, guide, muted:document.querySelector('video').muted,
        external:window.externalUrl, zoom:Number(document.body.style.zoom),
        failure:document.getElementById('wa-hud-toast').textContent.includes('simulated') };
    });
    assert.deepEqual(ui, {pin:true,closed:true,guide:true,muted:true,external:'https://examplewhatsapp.com/',zoom:1.1,failure:true});
    await page.waitForTimeout(1300);
    const perf = await page.evaluate(async () => {
      const pane = document.getElementById('pane-side');
      const query = document.querySelectorAll.bind(document);
      let scans = 0;
      document.querySelectorAll = sel => {
        if (sel.includes('#pane-side')) scans++;
        return query(sel);
      };
      const results = [];
      for (const rows of [50, 500, 2000]) {
        pane.innerHTML = '<div role="row" aria-label="Chat"><span>Pesan</span></div>'.repeat(rows);
        await new Promise(r => setTimeout(r, 100));
        const row = pane.firstElementChild;
        const burst = async () => {
          const start = performance.now();
          for(let i = 0; i < 100; i++) {
            row.setAttribute('aria-label', 'Chat ' + i);
            await Promise.resolve();
          }
          return performance.now() - start;
        };
        await burst();
        await new Promise(r => setTimeout(r, 80));
        scans = 0;
        const samples = [];
        for(let i = 0; i < 7; i++) samples.push(await burst());
        await new Promise(r => setTimeout(r, 100));
        results.push({ rows, scans, msPer100: samples.sort((a,b) => a-b), ipc: badges.length });
      }
      scans = 0;
      const before = badges.length;
      await new Promise(r => setTimeout(r, 6100));
      return {results, idleScans: scans, idleCalls: badges.length - before};
    });
    assert.deepEqual(errors, []);
    assert.ok(perf.results.every(test => test.scans === 0));
    assert.equal(perf.idleScans, 0);
    console.log(JSON.stringify({ engine, version: browser.version(), reload, lostClear, cases, perf }, null, 2));
  } finally { await browser.close(); }
}
(async () => { for (const engine of ['webkit','chromium']) await diagnose(engine); })()
  .catch(err => { console.error(err); process.exitCode = 1; });
