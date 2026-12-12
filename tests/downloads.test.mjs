import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate as nextTurn } from 'node:timers/promises';
import test from 'node:test';
import vm from 'node:vm';

const script = readFileSync(new URL('../src-tauri/assets/injected.js', import.meta.url), 'utf8');
const downloads = script.slice(script.indexOf('  // --- 11.'), script.indexOf('  // --- 12.'));

function fixture() {
  const listeners = {};
  const saved = [];
  const transfers = new Map();
  let folder = 'initial';
  let nextId = 0;

  class Element {}
  class Anchor extends Element {
    constructor(href, filename) {
      super();
      this.href = href;
      this.filename = filename;
    }

    getAttribute(name) {
      return name === 'download' ? this.filename : null;
    }

    closest() {
      return this;
    }

    click() {}
  }

  const ObjectURL = class extends URL {};
  vm.runInNewContext(downloads, {
    Element,
    HTMLAnchorElement: Anchor,
    URL: ObjectURL,
    document: {
      addEventListener(name, handler, capture) {
        if (!capture) listeners[name] = handler;
      },
    },
    window: {},
    fetch,
    showFloatingToast() {},
    console,
    async invokeBackend(command, args, options) {
      switch (command) {
        case 'begin_download':
          transfers.set(++nextId, { folder, filename: args.filename, chunks: [], size: 0 });
          return nextId;
        case 'append_download': {
          const transfer = transfers.get(Number(options.headers['x-download-id']));
          assert.equal(Number(options.headers['x-download-offset']), transfer.size);
          assert.ok(args.length > 0 && args.length <= 256 * 1024);
          transfer.chunks.push(Buffer.from(args));
          transfer.size += args.length;
          break;
        }
        case 'finish_download': {
          const transfer = transfers.get(args.id);
          assert.equal(args.size, transfer.size);
          saved.push({
            folder: transfer.folder,
            filename: transfer.filename,
            bytes: Buffer.concat(transfer.chunks),
          });
          transfers.delete(args.id);
          break;
        }
        case 'cancel_download':
          transfers.delete(args.id);
          break;
      }
    },
  });

  return {
    saved,
    url: ObjectURL,
    selectFolder(value) { folder = value; },
    click(href, filename) { new Anchor(href, filename).click(); },
    userClick(href, filename) {
      let prevented = false;
      listeners.click({
        target: new Anchor(href, filename),
        preventDefault() { prevented = true; },
      });
      assert.ok(prevented);
    },
  };
}

test('preview and download can use different blobs without saving two copies', async () => {
  const app = fixture();
  const pdf = Buffer.from('%PDF-fixture');
  const preview = app.url.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
  const download = app.url.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
  try {
    await nextTurn();
    assert.deepEqual(app.saved, []);

    app.selectFolder('chosen after preview');
    app.click(download, 'invoice.pdf');
    app.userClick(download, 'invoice.pdf');
    await nextTurn();
    assert.deepEqual(app.saved, [{ folder: 'chosen after preview', filename: 'invoice.pdf', bytes: pdf }]);
  } finally {
    app.url.revokeObjectURL(preview);
    app.url.revokeObjectURL(download);
  }
});

test('downloading the same URL again after completion uses the new destination and name', async () => {
  const app = fixture();
  const pdf = Buffer.alloc(1024 * 1024 + 7, 123);
  const url = app.url.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
  try {
    app.click(url, 'first.pdf');
    await nextTurn();
    assert.deepEqual(app.saved, [{ folder: 'initial', filename: 'first.pdf', bytes: pdf }]);

    app.selectFolder('other');
    app.click(url, 'renamed.pdf');
    await nextTurn();
    assert.deepEqual(app.saved[1], { folder: 'other', filename: 'renamed.pdf', bytes: pdf });
  } finally {
    app.url.revokeObjectURL(url);
  }
});
