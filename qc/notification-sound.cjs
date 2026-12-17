// WhatsApp plays its notification tone with a detached <audio> element, which
// WebKit lists as "Now Playing" in macOS. The tone must go through Web Audio
// instead, honour mute, and fall back to the element; other media is untouched.
const pw = require('playwright');
const path = require('node:path');

const TONE = 'https://static.whatsapp.net/rsrc.php/yW/r/tone.mp3';

function wav(seconds) {
  const rate = 8000;
  const size = Math.floor(rate * seconds) * 2;
  const buffer = Buffer.alloc(44 + size);
  buffer.write('RIFF', 0); buffer.writeUInt32LE(36 + size, 4); buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(rate, 24); buffer.writeUInt32LE(rate * 2, 28);
  buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36); buffer.writeUInt32LE(size, 40);
  return buffer;
}

async function check(engine) {
  const browser = await pw[engine].launch({
    executablePath: process.env[engine.toUpperCase() + '_BIN'],
    args: engine === 'chromium' ? ['--autoplay-policy=no-user-gesture-required'] : [],
  });
  try {
    const page = await browser.newPage();
    let blocked = false;
    await page.route('**/*', route => {
      if (!route.request().url().startsWith('https://static.whatsapp.net/')) {
        return route.fulfill({ contentType: 'text/html', body: '<title>WhatsApp</title><body></body>' });
      }
      if (blocked) return route.abort();
      return route.fulfill({ contentType: 'audio/wav', headers: { 'access-control-allow-origin': '*' }, body: wav(0.3) });
    });
    await page.addInitScript(() => {
      window.native = [];
      window.graph = 0;
      // Stand-ins for the engine: what matters is which path is taken.
      HTMLMediaElement.prototype.play = function() {
        window.native.push({ src: this.src, muted: this.muted });
        return Promise.resolve();
      };
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function(...args) { window.graph++; return start.apply(this, args); };
      // Headless engines may refuse to start a context without a gesture.
      AudioContext.prototype.resume = () => Promise.resolve();
      Object.defineProperty(BaseAudioContext.prototype, 'state', { get: () => window.contextState || 'running' });
    });
    await page.addInitScript({ path: path.join(__dirname, '../src-tauri/assets/injected.js') });
    const run = async (name, expected, action) => {
      await page.goto('https://web.whatsapp.com/');
      const result = await page.evaluate(action, TONE);
      const got = JSON.stringify(result);
      console.log(engine, name, got);
      if (got !== JSON.stringify(expected)) process.exitCode = 1;
    };
    await run('tone', { native: 0, graph: 1 }, async url => {
      await new Audio(url).play();
      return { native: native.length, graph };
    });
    await run('tone muted', { native: 0, graph: 0 }, async url => {
      window.setMuteAudio(true, true);
      await new Audio(url).play();
      return { native: native.length, graph };
    });
    await run('voice note, attached and looping audio', { native: 3, graph: 0 }, async url => {
      await new Audio('blob:https://web.whatsapp.com/voice').play();
      const attached = new Audio(url);
      document.body.append(attached);
      await attached.play();
      const ring = new Audio(url);
      ring.loop = true;
      await ring.play();
      return { native: native.length, graph };
    });
    await run('notification mute preserves media', [false, false, true], async () => {
      const attached = document.body.appendChild(new Audio());
      const silent = document.body.appendChild(document.createElement('video'));
      silent.muted = true;
      window.setMuteAudio(true, true);
      await new Audio('blob:https://web.whatsapp.com/voice').play();
      await attached.play();
      await silent.play();
      return native.map(entry => entry.muted);
    });
    await run('context refused', { native: 1, graph: 0 }, async url => {
      window.contextState = 'suspended';
      await new Audio(url).play();
      return { native: native.length, graph };
    });
    blocked = true;
    await run('download failed', { native: 1, graph: 0 }, async url => {
      await new Audio(url).play();
      return { native: native.length, graph };
    });
  } finally {
    await browser.close();
  }
}

(async () => {
  for (const engine of ['webkit', 'chromium']) await check(engine);
})().catch(error => { console.error(error); process.exitCode = 1; });
