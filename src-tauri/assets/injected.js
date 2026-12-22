// WhatsApp Desktop Rust - Injected Runtime Script
(function() {
  'use strict';

  // --- 1. Detect Platform ---
  var isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
  var isWin = navigator.platform.toUpperCase().indexOf('WIN') >= 0;
  var osPlatform = isWin ? 'Windows' : (isMac ? 'macOS' : 'Linux');
  var osArch = isMac ? 'arm' : 'x86';
  var chromeUA = isWin
    ? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36'
    : (isMac
      ? 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36'
      : 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36');

  // --- 1c. Current Theme Preference ---
  var currentTheme = 'system';
  try {
    currentTheme = localStorage.getItem('wa_desk_theme') || 'system';
  } catch(e) {}

  // --- 1b. Inject CSS Stylesheet ---
  function injectStyles() {
    if (document.getElementById('wa-desktop-rust-style')) return;
    var style = document.createElement('style');
    style.id = 'wa-desktop-rust-style';
    style.textContent = '' +
      '.privacy-mode #main .copyable-text, .privacy-mode #main img, .privacy-mode #main video, .privacy-mode #pane-side span[title] { filter: blur(8px) !important; transition: filter 0.15s ease-in-out; } ' +
      '.privacy-mode #main .copyable-text:hover, .privacy-mode #main img:hover, .privacy-mode #main video:hover, .privacy-mode #pane-side span[title]:hover { filter: none !important; } ' +
      'html, body, #app { width: 100% !important; height: 100% !important; min-width: 0 !important; overflow: hidden !important; -webkit-font-smoothing: antialiased; } ' +
      '#app > div, #app .two { width: 100% !important; height: 100% !important; min-width: 0 !important; max-width: 100% !important; top: 0 !important; margin: 0 !important; border-radius: 0 !important; } ' +
      '#pane-side, div[data-testid="chat-list"] { min-width: 200px !important; -webkit-overflow-scrolling: touch !important; } ' +
      '#main { min-width: 240px !important; } ' +
      '#wa-hud-toast { position: fixed; top: 16px; left: 50%; transform: translateX(-50%); background: rgba(32, 44, 51, 0.96); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); color: #00a884; border: 1px solid rgba(0, 168, 132, 0.5); border-radius: 20px; padding: 9px 24px; font-size: 13px; font-weight: 600; z-index: 2147483647 !important; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.85); pointer-events: none; transition: all 0.22s cubic-bezier(0.16, 1, 0.3, 1); opacity: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; } ' +
      '#wa-settings-container::-webkit-scrollbar, #wa-shortcuts-overlay div::-webkit-scrollbar { width: 6px; } ' +
      '#wa-settings-container::-webkit-scrollbar-thumb, #wa-shortcuts-overlay div::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.16); border-radius: 3px; } ' +
      '.wa-theme-btn, .wa-card-btn { transition: all 0.15s ease-in-out; } ' +
      '.wa-theme-btn:hover, .wa-card-btn:hover { filter: brightness(1.15); } ' +
      '@keyframes waFadeIn { from { opacity: 0; } to { opacity: 1; } } ' +
      '@keyframes waSlideDown { from { transform: translateY(-100%); opacity: 0; } to { transform: translateY(0); opacity: 1; } } ' +
      '@keyframes waProgressIndeterminate { 0% { transform: translateX(-100%); } 50% { transform: translateX(0%); } 100% { transform: translateX(100%); } }';
    if (document.head) {
      document.head.appendChild(style);
    } else {
      document.addEventListener('DOMContentLoaded', function() {
        if (document.head) document.head.appendChild(style);
      });
    }
  }
  injectStyles();
  setInterval(injectStyles, 2500);

  // --- 2. User-Agent & Client Hints Spoofing ---
  try {
    Object.defineProperty(navigator, 'userAgent', { get: () => chromeUA });
    Object.defineProperty(navigator, 'appVersion', { get: () => chromeUA });
    Object.defineProperty(navigator, 'vendor', { get: () => 'Google Inc.' });
    if (!window.chrome) {
      window.chrome = { app: { isInstalled: false }, runtime: {} };
    }
    delete window.safari;

    if (!navigator.userAgentData) {
      Object.defineProperty(navigator, 'userAgentData', {
        get: () => ({
          brands: [
            { brand: 'Not(A:Brand', version: '99' },
            { brand: 'Google Chrome', version: '133' },
            { brand: 'Chromium', version: '133' }
          ],
          mobile: false,
          platform: osPlatform,
          getHighEntropyValues: function() {
            return Promise.resolve({
              architecture: osArch,
              bitness: '64',
              brands: [
                { brand: 'Not(A:Brand', version: '99' },
                { brand: 'Google Chrome', version: '133' },
                { brand: 'Chromium', version: '133' }
              ],
              mobile: false,
              model: '',
              platform: osPlatform,
              platformVersion: isWin ? '10.0.0' : '15.0.0',
              uaFullVersion: '133.0.0.0'
            });
          }
        })
      });
    }

    // PDF viewer emulation for WhatsApp Web PDF viewer
    Object.defineProperty(navigator, 'pdfViewerEnabled', { get: () => true, configurable: true });
  } catch (e) {
    console.warn('UA spoof warning:', e);
  }

  // --- 3. Floating HUD Toast ---
  function showFloatingToast(msg) {
    var toast = document.getElementById('wa-hud-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'wa-hud-toast';
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.style.zIndex = '2147483647';
    toast.style.opacity = '1';
    toast.style.transform = 'translateX(-50%) translateY(4px)';
    clearTimeout(toast._timer);
    toast._timer = setTimeout(function() {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(-50%) translateY(0)';
    }, 2200);
  }
  window.showFloatingToast = showFloatingToast;


  // --- 4. Tauri IPC Helper ---
  function invokeBackend(cmd, args, options) {
    args = args || {};
    if (window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke) {
      return window.__TAURI__.core.invoke(cmd, args, options);
    }
    if (window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke) {
      return window.__TAURI_INTERNALS__.invoke(cmd, args, options);
    }
    console.warn('[Tauri IPC fallback] No global Tauri found yet for command:', cmd);
    return Promise.resolve(null);
  }

  // Tells the other account windows about a setting changed here.
  function shareSetting(key, value) {
    invokeBackend('share_setting', { key: key, value: value }).catch(function(err) {
      console.warn('Gagal membagikan pengaturan ' + key + ':', err);
    });
  }

  // --- 5. Native Notifications Polyfill ---
  // Banners are shown natively. Each page notification gets a tag; when its
  // banner is clicked the backend calls __waDeskNotificationClicked(tag) in
  // this window, and the click reaches WhatsApp's handler, which opens the chat.
  (function() {
    var MAX_TRACKED = 100;
    // Banners outlive the page, so tags continue from the clock: a click on an
    // old one must not match a notification made after a reload or relaunch.
    var nextTag = Date.now();
    var tracked = new Map();

    function dispatchNativeNotification(title, options, target) {
      options = options || {};
      var body = options.body || '';
      var tag = 0;
      if (target) {
        tag = nextTag++;
        tracked.set(tag, target);
        if (tracked.size > MAX_TRACKED) tracked.delete(tracked.keys().next().value);
      }
      invokeBackend('send_notification', { title: title || 'WhatsApp Desk', body: body, tag: tag });
      if (typeof window.triggerBadgeCheck === 'function') {
        setTimeout(window.triggerBadgeCheck, 150);
        setTimeout(window.triggerBadgeCheck, 800);
      }
      return tag;
    }

    function fire(target, type) {
      target.dispatchEvent(new Event(type, { cancelable: true }));
    }

    class WaDeskNotification extends EventTarget {
      constructor(title, options) {
        super();
        options = options || {};
        this.title = title;
        this.body = options.body || '';
        this.tag = options.tag || '';
        this.icon = options.icon || '';
        this.data = options.data === undefined ? null : options.data;
        this.onclick = null;
        this.onclose = null;
        this.onerror = null;
        this.onshow = null;
        // Like the real API: on<type> runs during dispatch, so event.target
        // is set, and before listeners added later.
        ['click', 'close', 'error', 'show'].forEach(function(type) {
          this.addEventListener(type, function(event) {
            var handler = this['on' + type];
            if (typeof handler === 'function') handler.call(this, event);
          });
        }, this);
        this._waDeskTag = dispatchNativeNotification(title, options, this);
      }
      close() {
        if (!tracked.delete(this._waDeskTag)) return;
        fire(this, 'close');
      }
    }
    WaDeskNotification.permission = 'granted';
    WaDeskNotification.maxActions = 2;
    WaDeskNotification.requestPermission = function(callback) {
      var p = Promise.resolve('granted');
      if (typeof callback === 'function') callback('granted');
      return p;
    };
    window.Notification = WaDeskNotification;

    window.__waDeskNotificationClicked = function(tag) {
      var target = tracked.get(tag);
      if (!target) return false;
      tracked.delete(tag);
      try { window.focus(); } catch (e) {}
      fire(target, 'click');
      return true;
    };

    try {
      if (typeof ServiceWorkerRegistration !== 'undefined' && ServiceWorkerRegistration.prototype) {
        ServiceWorkerRegistration.prototype.showNotification = function(title, options) {
          dispatchNativeNotification(title, options, null);
          return Promise.resolve();
        };
      }
    } catch (e) {}
  })();

  // --- 6. Intercept External Links to Default Browser ---
  document.addEventListener('click', function(e) {
    var target = e.target;
    while (target && target !== document.body && target.tagName !== 'A') {
      target = target.parentElement;
    }
    if (target && target.tagName === 'A' && target.href) {
      try {
        var url = new URL(target.href);
        if (!/(^|\.)whatsapp\.(com|net)$/i.test(url.hostname) && (url.protocol === 'http:' || url.protocol === 'https:')) {
          e.preventDefault();
          e.stopPropagation();
          invokeBackend('open_external_url', { url: target.href });
        }
      } catch (err) {}
    }
  }, true);

  // Opens a chat link without reloading. WhatsApp Web handles clicks on its own
  // links and cancels them; if it does not, the click loads the link instead.
  window.__waDeskOpenChat = function(url) {
    var link = document.createElement('a');
    link.href = url;
    link.hidden = true;
    document.documentElement.appendChild(link);
    link.click();
    link.remove();
  };

  // --- 7. Privacy Mode (Anti-Intip) ---
  (function() {
    var isPrivacyActive = false;
    function applyPrivacyClass() {
      if (document.body) document.body.classList.toggle('privacy-mode', isPrivacyActive);
      else document.addEventListener('DOMContentLoaded', applyPrivacyClass, { once: true });
    }
    // fromSync: the change came from another account window, so apply it
    // quietly and do not send it back.
    window.setPrivacyMode = function(value, fromSync) {
      isPrivacyActive = !!value;
      applyPrivacyClass();
      if (!fromSync) {
        showFloatingToast(isPrivacyActive ? 'Mode Privasi: Aktif' : 'Mode Privasi: Nonaktif');
        shareSetting('privacy', isPrivacyActive);
      }
      window.updateModalUI?.();
      return isPrivacyActive;
    };
    window.togglePrivacyMode = function() {
      return window.setPrivacyMode(!isPrivacyActive);
    };
    window.isPrivacyModeActive = function() { return isPrivacyActive; };
  })();

  // --- 8. Always on Top ---
  (function() {
    var isPinned = false;
    let pinRevision = 0;
    window.syncPinned = function(value) {
      pinRevision++;
      isPinned = !!value;
      window.updateModalUI?.();
    };
    window.refreshPin = function() {
      const revision = pinRevision;
      invokeBackend('get_always_on_top').then(value => {
        if (revision === pinRevision) window.syncPinned(value);
      }).catch(() => showFloatingToast('Gagal membaca status pin'));
    };
    window.toggleAlwaysOnTop = function() {
      return invokeBackend('toggle_always_on_top').then(function(state) {
        window.syncPinned(state);
        showFloatingToast(isPinned ? 'Always on Top: Aktif' : 'Always on Top: Nonaktif');
        return isPinned;
      }).catch(() => showFloatingToast('Gagal mengubah status pin'));
    };
    window.isAlwaysOnTopActive = function() { return isPinned; };
  })();

  // --- 8b. App Lock (Touch ID) ---
  // The native layer owns the lock state and authentication. This page only
  // draws the lock screen and asks the native layer to open it.
  (function() {
    // One lock module per document, even if the runtime is injected twice:
    // a second copy would draw a lock screen nothing could remove.
    if (window.__waDeskLockModule) return;
    window.__waDeskLockModule = true;
    let state = { available: false, enabled: false, locked: false, auto_lock_minutes: 5 };
    let screen, pending = false, lastAttemptEnd = 0;
    const ICON_LOCK = '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg>';
    const ICON_FINGERPRINT = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4"></path><path d="M14 13.12c0 2.38 0 6.38-1 8.88"></path><path d="M17.29 21.02c.12-.6.43-2.3.5-3.02"></path><path d="M2 12a10 10 0 0 1 18-6"></path><path d="M2 16h.01"></path><path d="M21.8 16c.2-2 .131-5.354 0-6"></path><path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2"></path><path d="M8.65 22c.21-.66.45-1.32.57-2"></path><path d="M9 6.8a6 6 0 0 1 9 5.2v2"></path></svg>';

    function autoLockLabel(minutes) {
      return minutes >= 60 ? (minutes / 60) + ' jam' : minutes + ' menit';
    }
    window.autoLockLabel = autoLockLabel;

    function isDark() {
      return currentTheme === 'system'
        ? !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches)
        : currentTheme === 'dark';
    }

    function setBodyInert(value) {
      if (document.body) document.body.inert = value;
    }

    function setMessage(text) {
      const message = screen && screen.querySelector('#wa-lock-message');
      if (message) message.textContent = text || '';
    }

    function setPending(value) {
      pending = value;
      const button = screen && screen.querySelector('#wa-lock-unlock');
      if (!button) return;
      button.disabled = value;
      button.style.opacity = value ? '0.6' : '1';
      button.lastChild.textContent = value ? ' Menunggu Touch ID…' : ' Buka dengan Touch ID';
    }

    function buildScreen() {
      const dark = isDark();
      const accent = dark ? '#00a884' : '#008069';
      screen = document.createElement('div');
      screen.id = 'wa-app-lock';
      screen.setAttribute('role', 'dialog');
      screen.setAttribute('aria-modal', 'true');
      screen.setAttribute('aria-labelledby', 'wa-lock-title');
      screen.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;' +
        'background:' + (dark ? '#0b141a' : '#f0f2f5') + ';font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;user-select:none;-webkit-user-select:none;';
      screen.innerHTML = '' +
        '<div style="display:flex;flex-direction:column;align-items:center;gap:14px;text-align:center;max-width:320px;padding:24px;">' +
        '  <div style="width:72px;height:72px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:' + (dark ? 'rgba(0,168,132,0.15)' : 'rgba(0,128,105,0.12)') + ';color:' + accent + ';">' + ICON_LOCK + '</div>' +
        '  <h1 id="wa-lock-title" style="margin:0;font-size:20px;font-weight:600;color:' + (dark ? '#e9edef' : '#111b21') + ';">WhatsApp Desk Terkunci</h1>' +
        '  <p style="margin:0;font-size:13px;line-height:1.5;color:#8696a0;">Gunakan Touch ID atau kata sandi Mac untuk membuka aplikasi.</p>' +
        '  <button id="wa-lock-unlock" type="button" style="margin-top:6px;display:flex;align-items:center;gap:8px;padding:10px 20px;border:none;border-radius:20px;background:' + accent + ';color:' + (dark ? '#111b21' : '#ffffff') + ';font-size:13px;font-weight:600;cursor:pointer;">' + ICON_FINGERPRINT + '<span> Buka dengan Touch ID</span></button>' +
        '  <span style="font-size:11px;color:#8696a0;">atau tekan Enter</span>' +
        '  <p id="wa-lock-message" role="status" style="margin:0;min-height:16px;font-size:12px;color:#ff5252;"></p>' +
        '</div>';
      screen.querySelector('#wa-lock-unlock').onclick = unlock;
    }

    function render() {
      if (state.locked) {
        if (!screen) buildScreen();
        document.querySelectorAll('#wa-app-lock').forEach(function(node) {
          if (node !== screen) node.remove();
        });
        // Outside <body>, so inert on <body> cannot reach the lock screen.
        if (!screen.isConnected) document.documentElement.appendChild(screen);
        setBodyInert(true);
        if (document.activeElement && document.activeElement !== document.body) {
          document.activeElement.blur?.();
        }
        screen.querySelector('#wa-lock-unlock').focus({ preventScroll: true });
      } else {
        document.querySelectorAll('#wa-app-lock').forEach(function(node) { node.remove(); });
        screen = null;
        setBodyInert(false);
      }
    }

    // The native answer is the full lock state, so the screen always follows
    // it: an app already unlocked elsewhere simply drops the screen.
    function unlock() {
      if (pending) return;
      setPending(true);
      setMessage('');
      invokeBackend('unlock_app').then(function(next) {
        window.__waDeskApplyLock(next);
        if (next && next.locked) setMessage('Dibatalkan. Coba lagi.');
      }).catch(function(err) {
        setMessage(String(err || 'Gagal membuka kunci.'));
      }).finally(function() {
        lastAttemptEnd = Date.now();
        setPending(false);
      });
    }

    // Ask for Touch ID by itself when a locked window comes to the front.
    // Focus returning right after a cancelled prompt does not ask again.
    function promptIfFocused() {
      if (!state.locked || pending || document.visibilityState !== 'visible' || !document.hasFocus()) return;
      if (Date.now() - lastAttemptEnd < 1500) return;
      unlock();
    }
    window.addEventListener('focus', function() { setTimeout(promptIfFocused, 150); });

    window.__waDeskApplyLock = function(next) {
      if (!next || typeof next !== 'object') return;
      state = {
        available: !!next.available, enabled: !!next.enabled, locked: !!next.locked,
        auto_lock_minutes: Number(next.auto_lock_minutes) || 0,
      };
      window.syncRailLock?.();
      render();
      window.updateModalUI?.();
    };
    window.getAppLockState = function() { return state; };

    window.lockAppNow = function() {
      if (!state.enabled) {
        window.showSettingsModal?.(true);
        showFloatingToast(state.available
          ? 'Aktifkan Kunci Aplikasi terlebih dahulu'
          : 'Touch ID atau kata sandi Mac belum tersedia');
        return Promise.resolve(state);
      }
      return invokeBackend('lock_app').then(window.__waDeskApplyLock)
        .catch(function(err) { showFloatingToast('Gagal mengunci: ' + err); });
    };

    window.setAppLockTimeout = function(minutes) {
      return invokeBackend('set_app_lock_timeout', { minutes: minutes }).then(function(next) {
        window.__waDeskApplyLock(next);
        showFloatingToast(minutes ? 'Kunci otomatis: ' + autoLockLabel(minutes) : 'Kunci otomatis: Tidak pernah');
        return next;
      }).catch(function(err) { showFloatingToast('Gagal menyimpan: ' + err); });
    };

    window.toggleAppLock = function() {
      if (!state.available) {
        showFloatingToast('Touch ID / kata sandi Mac tidak tersedia');
        return Promise.resolve(state);
      }
      const enable = !state.enabled;
      return invokeBackend('set_app_lock', { enabled: enable }).then(function(next) {
        window.__waDeskApplyLock(next);
        if (next && !!next.enabled === enable) {
          showFloatingToast(enable ? 'Kunci Aplikasi: Aktif' : 'Kunci Aplikasi: Nonaktif');
        } else {
          showFloatingToast('Dibatalkan');
        }
      }).catch(function(err) { showFloatingToast('Gagal mengubah kunci: ' + err); });
    };

    // While locked, no key reaches WhatsApp or the shortcuts below. Combos
    // with modifiers keep their default so native menu items (Cmd+Q) work.
    window.addEventListener('keydown', function(e) {
      if (!state.locked) return;
      e.stopImmediatePropagation();
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      if (e.key === 'Enter' || e.key === ' ') unlock();
    }, true);

    document.addEventListener('DOMContentLoaded', render);

    (function refresh(attempt) {
      if (!window.__TAURI__?.core?.invoke && !window.__TAURI_INTERNALS__?.invoke) {
        if (attempt < 100) setTimeout(function() { refresh(attempt + 1); }, 50);
        return;
      }
      invokeBackend('get_app_lock').then(function(next) {
        window.__waDeskApplyLock(next);
        promptIfFocused();
      }).catch(function() {
        if (attempt < 100) setTimeout(function() { refresh(attempt + 1); }, 200);
      });
    })(0);
  })();

  // WhatsApp can recycle message rows between pointerdown and click.
  // Use the visible play icon when an adjacent hit area overlaps it.
  (function() {
    const icons = '[data-icon="audio-play"], [data-icon="ptt-play"], [data-icon="audio-play-refreshed"]';
    const controls = 'button, [role="button"]';
    let pressed = null;

    function voiceTarget(event) {
      const button = event.target.closest?.(controls);
      const chat = button?.closest('#main');
      if (!chat || !button.querySelector(icons)) return null;
      const contains = element => {
        const rect = element.getBoundingClientRect();
        return event.clientX >= rect.left && event.clientX < rect.right &&
          event.clientY >= rect.top && event.clientY < rect.bottom;
      };
      let target = button;
      if (!contains(button.querySelector(icons))) {
        for (const icon of chat.querySelectorAll(icons)) {
          if (contains(icon)) {
            target = icon.closest(controls) || button;
            break;
          }
        }
      }
      return { button, target, id: target.closest('[data-id]')?.dataset.id };
    }

    window.addEventListener('pointerdown', event => {
      pressed = event.button === 0 ? voiceTarget(event) : null;
    }, true);
    window.addEventListener('pointercancel', () => { pressed = null; }, true);
    window.addEventListener('click', event => {
      if (!event.isTrusted || !event.detail) return;
      const start = pressed;
      pressed = null;
      if (!start) return;
      const end = voiceTarget(event);
      if (!end) return;
      const same = start.id ? start.id === end.id : start.target === end.target;
      if (same && end.button === end.target) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (same) end.target.click();
    }, true);
  })();

  // --- 9. Mute Audio ---
  (function() {
    var isMuted = false;
    window.setMuteAudio = function(value, fromSync) {
      isMuted = !!value;
      if (!fromSync) {
        showFloatingToast(isMuted ? 'Audio Notifikasi: Dimatikan' : 'Audio Notifikasi: Diaktifkan');
        shareSetting('mute', isMuted);
      }
      window.updateModalUI?.();
      return isMuted;
    };
    window.toggleMuteAudio = function() {
      return window.setMuteAudio(!isMuted);
    };
    window.isAudioMuted = function() { return isMuted; };

    // WhatsApp's notification tone is a short file played by a detached
    // <audio>. WebKit lists any playing element as "Now Playing" in macOS, so
    // play the tone through Web Audio, which it leaves out. Voice notes, video
    // and ringtones keep their element, as does the tone if this fails.
    const nativePlay = HTMLMediaElement.prototype.play;
    const tones = new Map();
    let context;
    function isTone(el) {
      if (el.tagName !== 'AUDIO' || el.isConnected || el.loop || el.controls || el.srcObject) return false;
      try {
        const url = new URL(el.currentSrc || el.src);
        return url.hostname === 'static.whatsapp.net' && /\.(?:mp3|ogg|wav|m4a)$/i.test(url.pathname);
      } catch (_) {
        return false;
      }
    }
    function loadTone(url) {
      if (!tones.has(url)) {
        // The element may have cached the file without CORS headers.
        const tone = fetch(url, { cache: 'reload', credentials: 'omit' }).then(response => {
          if (!response.ok) throw new Error('HTTP ' + response.status);
          return response.arrayBuffer();
        }).then(data => context.decodeAudioData(data));
        tones.set(url, tone);
        tone.catch(() => tones.delete(url));
      }
      return tones.get(url);
    }
    let playing = 0;
    async function playTone(el) {
      context = context || new AudioContext();
      playing++;
      const done = () => {
        // A running context keeps the audio hardware awake.
        if (--playing === 0) context.suspend().catch(() => {});
      };
      try {
        const ready = Promise.all([loadTone(el.currentSrc || el.src), context.resume()]);
        const late = new Promise((_, reject) => setTimeout(() => reject(new Error('Nada belum siap')), 1500));
        const [buffer] = await Promise.race([ready, late]);
        if (isMuted || el.muted) return done();
        if (context.state !== 'running') throw new Error('AudioContext ' + context.state);
        const source = context.createBufferSource();
        const gain = context.createGain();
        gain.gain.value = el.volume;
        source.buffer = buffer;
        source.connect(gain).connect(context.destination);
        source.onended = () => {
          done();
          el.dispatchEvent(new Event('ended'));
        };
        source.start();
      } catch (error) {
        done();
        throw error;
      }
    }
    HTMLMediaElement.prototype.play = function() {
      if (!isTone(this)) return nativePlay.call(this);
      if (isMuted || this.muted) return Promise.resolve();
      return playTone(this).catch(() => {
        if (!isMuted) return nativePlay.call(this);
      });
    };
  })();

  // --- 10. Dock & Tooltip Unread Badge ---
  (function() {
    let enabled = true;
    try { enabled = localStorage.getItem('wa_desk_badge_enabled') !== 'false'; } catch (_) {}

    // Only a numeric total can set the Dock badge. The virtual chat list can
    // retain hidden markers and accessibility labels after the final read.
    function numericBadge(value) {
      const count = Number(value);
      return Number.isSafeInteger(count) && count > 0 ? String(count) : '';
    }
    let countedTitle, clearedTitle;
    function readBadge() {
      if (!enabled) return '';
      const title = document.title.trim();
      if (title !== clearedTitle) clearedTitle = undefined;
      const tabs = navigation?.querySelectorAll('[aria-label]') || [];
      for (const tab of tabs) {
        const label = tab.getAttribute('aria-label').trim();
        const count = label.match(/^(?:chats?|obrolan)[,:\s(]+(\d+)\s+(?:unread (?:messages?|chats?)|(?:pesan|chat) belum dibaca)\)?$/i);
        if (count) {
          countedTitle = title;
          clearedTitle = undefined;
          return numericBadge(count[1]);
        }
        // WhatsApp can replace the entire navigation tree after the final read.
        // Ignore only the unchanged stale title, never a new incoming count.
        if (countedTitle !== undefined && /^(?:chats?|obrolan)$/i.test(label)) {
          clearedTitle = countedTitle;
          countedTitle = undefined;
        }
      }
      const match = title.match(/^\((\d+)\)\s*WhatsApp(?: Web)?$/i);
      return match && title !== clearedTitle ? numericBadge(match[1]) : '';
    }

    // An empty string is a real command. Undefined means this document has
    // never confirmed the native state, including after a WebView reload.
    let confirmed, desired, sending = false, retries = 0, retryTimer;
    async function flush() {
      if (sending || desired === confirmed || retryTimer) return;
      const value = desired;
      sending = true;
      let deadline, expired = false;
      try {
        if (!window.__TAURI__?.core?.invoke && !window.__TAURI_INTERNALS__?.invoke) {
          throw new Error('IPC belum siap');
        }
        const request = invokeBackend('update_dock_badge', { count: value });
        // A timed-out call can still apply its old value in the native layer.
        // Reconcile it without letting its result confirm a newer request.
        const complete = () => {
          if (expired && desired !== value) sync(true);
        };
        request.then(complete, complete);
        await Promise.race([
          request,
          new Promise((_, reject) => {
            deadline = setTimeout(() => {
              expired = true;
              reject(new Error('Waktu sinkronisasi badge habis'));
            }, 900);
          }),
        ]);
        confirmed = value;
        retries = 0;
      } catch (error) {
        confirmed = undefined;
        if (desired === value && retries < 3) {
          retryTimer = setTimeout(() => {
            retryTimer = null;
            flush();
          }, 250 * 2 ** retries++);
        } else if (desired === value) {
          console.warn('Sinkronisasi badge gagal', error);
        }
      } finally {
        clearTimeout(deadline);
        sending = false;
        if (desired !== value) flush();
      }
    }

    let scheduled, clearCheck;
    function sync(force = false) {
      clearTimeout(scheduled);
      scheduled = null;
      const next = readBadge();
      if (force || next !== desired) {
        clearTimeout(retryTimer);
        retryTimer = null;
        retries = 0;
        if (force) confirmed = undefined;
        // Reassert a transition to zero once, even if the OS silently
        // dropped the first clear. Never replay a stale value.
        if (next !== desired) {
          clearTimeout(clearCheck);
          if (desired && !next) clearCheck = setTimeout(() => sync(true), 1200);
        }
        desired = next;
        flush();
      }
    }
    function schedule() {
      if (!scheduled && enabled) scheduled = setTimeout(sync, 32);
    }
    window.isBadgeActive = () => enabled;
    window.setBadgeEnabled = function(value, fromSync) {
      enabled = !!value;
      try { localStorage.setItem('wa_desk_badge_enabled', String(enabled)); } catch (_) {}
      if (!fromSync) {
        showFloatingToast('Indikator Notifikasi: ' + (enabled ? 'Aktif' : 'Nonaktif'));
        shareSetting('badge', enabled);
      }
      sync(true);
      window.updateModalUI?.();
      return enabled;
    };
    window.toggleBadgeNotification = function() {
      return window.setBadgeEnabled(!enabled);
    };
    window.triggerBadgeCheck = () => sync(true);

    // WhatsApp's rail is a plain <header> today and was a <nav> before. Other
    // headers exist too, so the rail is the one holding the Chats tab.
    const observer = new MutationObserver(schedule);
    const railSelector = 'header, nav, [role="navigation"]';
    const CHATS_TAB = /^(?:chats?|obrolan)(?=$|[,:\s(]+\d)/i;
    let navigation;
    function findNavigation() {
      for (const root of document.querySelectorAll(railSelector)) {
        for (const el of root.querySelectorAll('[aria-label]')) {
          if (CHATS_TAB.test(el.getAttribute('aria-label').trim())) return root;
        }
      }
      return null;
    }
    function bind() {
      const next = findNavigation();
      if (navigation === next) return;
      navigation = next;
      observer.disconnect();
      if (navigation) {
        observer.observe(navigation, { subtree: true, childList: true, attributeFilter: ['aria-label'] });
      }
      schedule();
    }
    function start() {
      bind();
      new MutationObserver(schedule).observe(document.head, { subtree: true, childList: true, characterData: true });
      new MutationObserver(records => {
        if (navigation?.isConnected) return;
        if (navigation) return bind();
        for (const record of records) {
          // The rail can be added whole, or filled after its shell is in place.
          if (record.target.closest?.(railSelector)) return bind();
          for (const node of record.addedNodes) {
            if (node.nodeType === 1 && (node.matches(railSelector) || node.querySelector(railSelector))) return bind();
          }
        }
      }).observe(document.body, { childList: true, subtree: true });
      sync(true);
      window.addEventListener('focus', window.triggerBadgeCheck);
      window.addEventListener('pageshow', e => { if (e.persisted) sync(true); });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(true); });
      // Repair silent native resets even when no DOM mutation follows.
      setInterval(() => { bind(); sync(true); }, 30000);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
    else start();
  })();

  // --- 11. Intercept Blob / PDF Media Downloads ---
  (function() {
    var lastDocName = '';
    var activeDownloads = new Set();
    let pendingReload = null;
    let refreshing = false;
    window.requestChatReload = async function(hard = false) {
      pendingReload = !!(pendingReload || hard);
      if (activeDownloads.size) {
        showFloatingToast('Muat ulang ditunda sampai unduhan selesai');
        return;
      }
      if (refreshing) return;
      refreshing = true;
      try {
        if (pendingReload && window.caches) {
          const keys = await caches.keys();
          await Promise.all(keys.map(key => caches.delete(key)));
        }
        if (activeDownloads.size) return;
        if (pendingReload) {
          const url = new URL(window.location.href);
          url.searchParams.set('_t', Date.now());
          window.location.replace(url.href);
        } else window.location.reload();
      } catch (error) {
        pendingReload = null;
        showFloatingToast('Gagal memuat ulang: ' + error);
      } finally {
        refreshing = false;
      }
    };
    var downloadChunkSize = 256 * 1024;

    document.addEventListener('click', function(e) {
      lastDocName = '';
      const el = e.target.closest?.('[download], [data-testid*="document"], [title]');
      if (!el) return;
      const name = el.getAttribute('title') || (el.textContent || '').slice(0, 512);
      const match = name.match(/[^\\/\n]+\.(?:pdf|docx?|xlsx?|pptx?|txt|csv|rtf|zip|png|jpg)\b/i);
      if (match) lastDocName = match[0].trim();
    }, true);

    async function saveDownload(href, filename) {
      var id;
      var reader;
      var offset = 0;
      showFloatingToast('Menyimpan berkas: ' + filename + '...');

      try {
        // Fetch the URL before awaiting IPC, since WhatsApp may revoke it after the click.
        var response = await fetch(href);
        if (!response.ok || !response.body) throw new Error('Berkas tidak dapat dibaca.');
        reader = response.body.getReader();
        id = await invokeBackend('begin_download', { filename: filename });
        if (id == null) throw new Error('Penyimpanan lokal tidak tersedia.');

        for (;;) {
          var chunk = await reader.read();
          if (chunk.done) break;
          for (var start = 0; start < chunk.value.length; start += downloadChunkSize) {
            var bytes = chunk.value.subarray(start, start + downloadChunkSize);
            await invokeBackend('append_download', bytes, { headers: {
              'x-download-id': String(id),
              'x-download-offset': String(offset)
            } });
            offset += bytes.length;
          }
        }

        await invokeBackend('finish_download', { id: id, size: offset });
        showFloatingToast('Berhasil disimpan: ' + filename);
      } catch (err) {
        if (id != null) await invokeBackend('cancel_download', { id: id }).catch(function() {});
        if (reader) await reader.cancel().catch(function() {});
        console.error('Download capture error:', err);
        showFloatingToast('Gagal menyimpan berkas.');
      } finally {
        activeDownloads.delete(href);
        if (!activeDownloads.size && pendingReload !== null) window.requestChatReload(pendingReload);
        if (reader) reader.releaseLock();
      }
    }

    function captureAnchorDownload(anchor) {
      var filename = anchor.getAttribute('download');
      var href = anchor.href;
      if (filename === null || !href || (!href.startsWith('blob:') && !href.startsWith('data:'))) {
        return false;
      }

      // Previewing a blob does not save it. Only a download action starts a transfer.
      if (!activeDownloads.has(href)) {
        activeDownloads.add(href);
        saveDownload(href, filename || lastDocName || 'whatsapp_download');
      }
      return true;
    }

    var origAnchorClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function() {
      if (!captureAnchorDownload(this)) return origAnchorClick.apply(this, arguments);
    };

    document.addEventListener('click', function(e) {
      var anchor = e.target instanceof Element && e.target.closest('a[download]');
      if (!e.defaultPrevented && anchor && captureAnchorDownload(anchor)) e.preventDefault();
    });

    window.cleanMemoryCaches = function() {
      // Safe no-op: preserve CacheStorage and Blobs so media and stickers remain instant
    };
  })();

  // --- 12. Native Theme Management ---
  function getSystemIsDark() {
    try {
      if (window.matchMedia) {
        return window.matchMedia('(prefers-color-scheme: dark)').matches;
      }
    } catch (e) {}
    return true;
  }

  function syncWhatsAppInternalTheme(theme) {
    try {
      if (typeof window.require === 'function') {
        var mod = null;
        try { mod = window.require('WAWebUserPrefsGeneral'); } catch (e) {}
        if (!mod) {
          try { mod = window.require('UserPrefsGeneral'); } catch (e) {}
        }
        if (mod && typeof mod.setTheme === 'function') {
          var target = (theme === 'system') ? 'system' : (theme === 'dark' ? 'dark' : 'light');
          mod.setTheme(target);
        }
      }
    } catch (e) {}
  }

  window.setAppTheme = function(theme, fromSync) {
    if (theme !== 'dark' && theme !== 'light' && theme !== 'system') {
      theme = 'system';
    }
    currentTheme = theme;
    if (!fromSync) shareSetting('theme', theme);
    try { localStorage.setItem('wa_desk_theme', theme); } catch (e) {}

    var isDark = (theme === 'system') ? getSystemIsDark() : (theme === 'dark');

    // 1. Sync WhatsApp Web's native localStorage settings
    try {
      if (theme === 'system') {
        localStorage.setItem('system-theme-mode', 'true');
        localStorage.setItem('theme', JSON.stringify(isDark ? 'dark' : 'light'));
      } else {
        localStorage.setItem('system-theme-mode', 'false');
        localStorage.setItem('theme', JSON.stringify(theme));
      }
    } catch (e) {}

    // 2. Update native window appearance & WKWebView prefers-color-scheme
    invokeBackend('set_native_theme', { theme: theme }).catch(console.warn);

    // 3. Try to notify internal WhatsApp module
    syncWhatsAppInternalTheme(theme);

    // 4. Update modal UI if open
    if (window.syncModalTheme) {
      window.syncModalTheme(isDark);
    }

    var label = theme === 'dark' ? 'Mode Gelap' : (theme === 'light' ? 'Mode Terang' : 'Auto (Sistem)');
    if (!fromSync) showFloatingToast('Tema: ' + label + ' · Menerapkan...');

    // 5. Reload WhatsApp Web cleanly to let Meta StyleX render 100% natively
    setTimeout(function() {
      window.requestChatReload();
    }, 450);
  };

  // Helper to open WhatsApp's own native settings dialog
  window.openWhatsAppNativeThemeSettings = function() {
    var closeBtn = document.getElementById('wa-settings-close-x');
    if (closeBtn) closeBtn.click();

    var selectors = [
      'button[aria-label="Settings"]',
      'button[aria-label="Pengaturan"]',
      'button[aria-label="Setelan"]',
      'span[data-icon="settings-refreshed"]',
      'span[data-icon="settings"]',
      'div[title="Settings"]',
      'div[title="Pengaturan"]',
      'div[title="Setelan"]'
    ];
    for (var i = 0; i < selectors.length; i++) {
      var el = document.querySelector(selectors[i]);
      if (el) {
        var btn = el.closest('button') || el;
        btn.click();
        showFloatingToast('Membuka Pengaturan WhatsApp...');
        return;
      }
    }
    showFloatingToast('Ikon Pengaturan WhatsApp ada di bilah samping kiri.');
  };

  // Listen for system appearance changes
  try {
    if (window.matchMedia) {
      var sysMedia = window.matchMedia('(prefers-color-scheme: dark)');
      var onSysChange = function(e) {
        if (currentTheme === 'system') {
          try {
            localStorage.setItem('theme', JSON.stringify(e.matches ? 'dark' : 'light'));
          } catch(err) {}
          if (window.syncModalTheme) {
            window.syncModalTheme(e.matches);
          }
          window.requestChatReload();
        }
      };
      if (sysMedia.addEventListener) {
        sysMedia.addEventListener('change', onSysChange);
      } else if (sysMedia.addListener) {
        sysMedia.addListener(onSysChange);
      }
    }
  } catch (e) {}

  function initTheme() {
    try {
      currentTheme = localStorage.getItem('wa_desk_theme') || 'system';
    } catch(e) {}
    var isDark = (currentTheme === 'system') ? getSystemIsDark() : (currentTheme === 'dark');
    try {
      if (currentTheme === 'system') {
        localStorage.setItem('system-theme-mode', 'true');
      } else {
        localStorage.setItem('system-theme-mode', 'false');
        localStorage.setItem('theme', JSON.stringify(currentTheme));
      }
    } catch(e) {}

    invokeBackend('set_native_theme', { theme: currentTheme }).catch(console.warn);

    if (window.syncModalTheme) {
      window.syncModalTheme(isDark);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initTheme, { once: true });
  else initTheme();

  // --- 12b. Settings Shared by All Accounts ---
  // Theme, the unread badge, privacy mode and mute follow the account window
  // where they were last changed. The native layer relays each change here.
  window.__waDeskApplySetting = function(key, value) {
    if (key === 'theme') {
      if (value !== currentTheme) window.setAppTheme(value, true);
    } else if (key === 'badge') {
      if (window.isBadgeActive && window.isBadgeActive() !== !!value) window.setBadgeEnabled(value, true);
    } else if (key === 'privacy') {
      if (window.isPrivacyModeActive && window.isPrivacyModeActive() !== !!value) window.setPrivacyMode(value, true);
    } else if (key === 'mute') {
      if (window.isAudioMuted && window.isAudioMuted() !== !!value) window.setMuteAudio(value, true);
    }
  };

  (function loadSharedSettings(attempt) {
    if (!window.__TAURI__?.core?.invoke && !window.__TAURI_INTERNALS__?.invoke) {
      if (attempt < 100) setTimeout(function() { loadSharedSettings(attempt + 1); }, 50);
      return;
    }
    invokeBackend('get_shared_settings').then(function(shared) {
      if (!shared) return;
      if (shared.theme) window.__waDeskApplySetting('theme', shared.theme);
      if (typeof shared.badge_enabled === 'boolean') window.__waDeskApplySetting('badge', shared.badge_enabled);
      window.__waDeskApplySetting('privacy', shared.privacy);
      window.__waDeskApplySetting('mute', shared.muted);
    }).catch(function() {
      if (attempt < 100) setTimeout(function() { loadSharedSettings(attempt + 1); }, 200);
    });
  })(0);

  // --- 13. AutoStart & Download Directory IPC Helpers ---
  window.isAutoStartActive = false;
  window.checkAutoStartStatus = function() {
    return invokeBackend('get_autostart_status').then(function(active) {
      window.isAutoStartActive = !!active;
      return window.isAutoStartActive;
    }).catch(function(e) {
      console.warn('get_autostart_status error:', e);
      return false;
    });
  };

  window.toggleAutoStart = function() {
    return invokeBackend('toggle_autostart').then(function(newStatus) {
      window.isAutoStartActive = !!newStatus;
      showFloatingToast(window.isAutoStartActive ? 'Buka saat boot: Aktif' : 'Buka saat boot: Nonaktif');
      return window.isAutoStartActive;
    }).catch(function(err) {
      console.error('toggle_autostart error:', err);
      showFloatingToast('Gagal mengubah autostart');
      return window.isAutoStartActive;
    });
  };

  window.getDownloadDirNative = function() {
    return invokeBackend('get_download_dir').then(function(res) {
      return res || '';
    }).catch(function(e) {
      console.warn('get_download_dir error:', e);
      return '';
    });
  };

  window.chooseDownloadDirNative = function() {
    return invokeBackend('pick_download_dir').then(function(newDir) {
      if (newDir) {
        showFloatingToast('Folder unduhan berhasil diubah');
      }
      return newDir;
    }).catch(function(e) {
      console.error('pick_download_dir error:', e);
      showFloatingToast('Gagal memilih folder');
      return null;
    });
  };

  window.resetDownloadDirNative = function() {
    return invokeBackend('reset_download_dir').then(function(defDir) {
      showFloatingToast('Folder unduhan direset ke bawaan');
      return defDir;
    }).catch(function(e) {
      console.error('reset_download_dir error:', e);
      return '';
    });
  };

  // --- 14. SVG Icons Collection (No Emojis) ---
  var ICONS = {
    settings: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>',
    moon: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>',
    sun: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>',
    monitor: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect><line x1="8" y1="21" x2="16" y2="21"></line><line x1="12" y1="17" x2="12" y2="21"></line></svg>',
    shield: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>',
    pin: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="17" x2="12" y2="22"></line><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.89A2 2 0 0 1 15 10.77V5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5.77a2 2 0 0 1-1.11 1.79l-1.78.89A2 2 0 0 0 5 15.24Z"></path></svg>',
    speaker: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>',
    power: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18.36 6.64a9 9 0 1 1-12.73 0"></path><line x1="12" y1="2" x2="12" y2="12"></line></svg>',
    folder: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>',
    folderOpen: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>',
    folderEdit: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>',
    update: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="16 12 12 8 8 12"></polyline><line x1="12" y1="16" x2="12" y2="8"></line></svg>',
    reload: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>',
    clean: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path></svg>',
    guide: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2" ry="2"></rect><line x1="6" y1="8" x2="6.01" y2="8"></line><line x1="10" y1="8" x2="10.01" y2="8"></line><line x1="14" y1="8" x2="14.01" y2="8"></line><line x1="18" y1="8" x2="18.01" y2="8"></line><line x1="8" y1="12" x2="16" y2="12"></line><line x1="6" y1="16" x2="18" y2="16"></line></svg>',
    info: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>',
    bell: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>',
    close: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>',
    up: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15"></polyline></svg>',
    down: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>',
    edit: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"></path></svg>',
    trash: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path></svg>'
  };

  // --- 15. Global Keyboard Shortcuts ---
  window.addEventListener('keydown', function(e) {
    var mod = isMac ? e.metaKey : e.ctrlKey;
    if (e.key === 'Escape') {
      const top = document.getElementById('wa-direct-update-overlay') || document.getElementById('wa-shortcuts-overlay');
      if (top) {
        e.preventDefault();
        e.stopImmediatePropagation();
        top.querySelector('#wa-update-modal-close-x, #wa-shortcuts-close-x')?.click();
        return;
      }
    }
    if (mod && e.shiftKey && e.key !== '+') {
      var k = e.key.toUpperCase();
      if (k === 'P') {
        e.preventDefault();
        window.togglePrivacyMode();
        if (window.updateModalUI) window.updateModalUI();
      } else if (k === 'T') {
        e.preventDefault();
        window.toggleAlwaysOnTop().then(function() {
          if (window.updateModalUI) window.updateModalUI();
        });
      } else if (k === 'M') {
        e.preventDefault();
        window.toggleMuteAudio();
        if (window.updateModalUI) window.updateModalUI();
      } else if (k === 'N') {
        e.preventDefault();
        window.toggleBadgeNotification();
        if (window.updateModalUI) window.updateModalUI();
      } else if (k === 'S') {
        e.preventDefault();
        window.toggleAutoStart().then(function() {
          if (window.updateModalUI) window.updateModalUI();
        });
      } else if (k === 'D') {
        e.preventDefault();
        showFloatingToast('Membuka folder...');
        invokeBackend('open_download_dir')
          .then(function() {
            showFloatingToast('Folder unduhan terbuka');
          })
          .catch(function(err) {
            console.error('Buka folder error:', err);
            showFloatingToast('Gagal membuka folder: ' + err);
          });
      } else if (k === 'L') {
        e.preventDefault();
        window.lockAppNow();
      } else if (k === 'R') {
        e.preventDefault();
        showFloatingToast('Memuat ulang chat...');
        window.requestChatReload(true);
      }
    } else if (mod && (e.key === ',' || e.key === '<')) {
      e.preventDefault();
      window.showSettingsModal();
    } else if (mod && (e.key === '=' || e.key === '+')) {
      e.preventDefault();
      document.body.style.zoom = Math.min((parseFloat(document.body.style.zoom || 1)) + 0.1, 2.0);
    } else if (mod && e.key === '-') {
      e.preventDefault();
      document.body.style.zoom = Math.max((parseFloat(document.body.style.zoom || 1)) - 0.1, 0.6);
    } else if (mod && e.key === '0') {
      e.preventDefault();
      document.body.style.zoom = 1.0;
    } else if (e.key === 'F5' || (mod && (e.key === 'r' || e.key === 'R') && !e.shiftKey)) {
      e.preventDefault();
      showFloatingToast('Memuat ulang percakapan...');
      window.requestChatReload();
    }
  });

  // --- 16. Shortcuts Guide Modal ---
  window.showShortcutsGuideModal = function() {
    var ex = document.getElementById('wa-shortcuts-overlay');
    if (ex) {
      if (ex.parentNode) ex.parentNode.removeChild(ex);
      return;
    }

    var isDark = currentTheme === 'system'
      ? (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches)
      : (currentTheme === 'dark');

    var overlay = document.createElement('div');
    overlay.id = 'wa-shortcuts-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.72);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);z-index:10000000;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;animation:waFadeIn 0.18s ease;';

    var modal = document.createElement('div');
    var bg = isDark ? '#111b21' : '#ffffff';
    var border = isDark ? '#2a3942' : '#e9edef';
    var textPri = isDark ? '#e9edef' : '#111b21';
    var textMut = isDark ? '#8696a0' : '#667781';
    var cardBg = isDark ? '#202c33' : '#f0f2f5';
    var accent = isDark ? '#00a884' : '#008069';
    var kbdBg = isDark ? '#111b21' : '#e9edef';
    var modName = isMac ? 'Cmd' : 'Ctrl';

    modal.style.cssText = 'width:480px;max-width:96vw;background:' + bg + ';border:1px solid ' + border + ';border-radius:12px;padding:22px;display:flex;flex-direction:column;gap:14px;box-shadow:0 24px 60px rgba(0,0,0,0.7);box-sizing:border-box;';

    var shortcuts = [
      { key: modName + ' + ,', desc: 'Buka Pengaturan & Kontrol Aplikasi' },
      { key: modName + ' + 1 … 9', desc: 'Pindah ke Akun WhatsApp 1–9' },
      { key: modName + ' + Shift + P', desc: 'Mode Privasi (Sensor pesan & media)' },
      { key: modName + ' + Shift + T', desc: 'Pin Jendela (Always on Top)' },
      { key: modName + ' + Shift + M', desc: 'Senyapkan Audio Notifikasi' },
      { key: modName + ' + Shift + N', desc: 'Toggle Jumlah belum dibaca di Dock' },
      { key: modName + ' + Shift + S', desc: 'Toggle Buka saat Komputer Nyala' },
      { key: modName + ' + Shift + L', desc: 'Kunci Aplikasi Sekarang (buka dengan Touch ID)' },
      { key: modName + ' + Shift + D', desc: 'Buka Folder Unduhan Berkas' },
      { key: modName + ' + R  /  F5', desc: 'Muat Ulang Tampilan Chat' },
      { key: modName + ' +  +  /  -', desc: 'Perbesar / Perkecil Ukuran Tampilan' },
      { key: modName + ' + 0', desc: 'Reset Ukuran Tampilan ke Bawaan' },
      { key: 'Esc', desc: 'Tutup Jendela Dialog & Pengaturan' }
    ];

    var listHtml = shortcuts.map(function(s) {
      return '<div style="display:flex;align-items:center;justify-content:space-between;padding:8px 10px;background:' + cardBg + ';border:1px solid ' + border + ';border-radius:6px;gap:12px;">' +
        '<span style="font-size:12px;color:' + textPri + ';">' + s.desc + '</span>' +
        '<kbd style="font-family:monospace;font-size:11px;font-weight:600;padding:2px 8px;background:' + kbdBg + ';border:1px solid ' + border + ';border-radius:4px;color:' + accent + ';white-space:nowrap;">' + s.key + '</kbd>' +
        '</div>';
    }).join('');

    modal.innerHTML = '' +
      '<div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid ' + border + ';padding-bottom:12px;">' +
      '  <div style="display:flex;align-items:center;gap:10px;">' +
      '    <div style="width:30px;height:30px;border-radius:6px;background:rgba(0,168,132,0.15);display:flex;align-items:center;justify-content:center;color:' + accent + ';">' +
      '      ' + ICONS.guide +
      '    </div>' +
      '    <div>' +
      '      <h3 style="margin:0;font-size:14.5px;font-weight:600;color:' + textPri + ';">Panduan Pintasan Papan Ketik</h3>' +
      '      <span style="font-size:11px;color:' + textMut + ';">Akses cepat fitur WhatsApp Desk</span>' +
      '    </div>' +
      '  </div>' +
      '  <button id="wa-shortcuts-close-x" style="background:transparent;border:none;color:' + textMut + ';cursor:pointer;padding:4px;border-radius:4px;display:flex;">' + ICONS.close + '</button>' +
      '</div>' +
      '<div style="display:flex;flex-direction:column;gap:6px;max-height:55vh;overflow-y:auto;padding-right:2px;">' +
      listHtml +
      '</div>' +
      '<div style="display:flex;justify-content:flex-end;border-top:1px solid ' + border + ';padding-top:12px;">' +
      '  <button id="wa-shortcuts-close-btn" style="background:' + accent + ';border:none;color:' + (isDark ? '#111b21' : '#ffffff') + ';padding:6px 18px;border-radius:6px;font-size:12px;font-weight:600;cursor:pointer;">Tutup</button>' +
      '</div>';

    overlay.appendChild(modal);
    document.body.appendChild(overlay);

    function closeShortcuts() {
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    }
    document.getElementById('wa-shortcuts-close-x').onclick = closeShortcuts;
    document.getElementById('wa-shortcuts-close-btn').onclick = closeShortcuts;
    overlay.onclick = function(e) { if (e.target === overlay) closeShortcuts(); };
  };

  // --- 16b. In-App Updater ---
  function showDirectUpdateModal(version) {
    var existing = document.getElementById('wa-direct-update-overlay');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);

    var isDark = (currentTheme === 'system') ? getSystemIsDark() : (currentTheme === 'dark');
    var bg = isDark ? '#111b21' : '#ffffff';
    var cardBg = isDark ? '#202c33' : '#f0f2f5';
    var border = isDark ? '#2a3942' : '#e9edef';
    var textPri = isDark ? '#e9edef' : '#111b21';
    var textMut = isDark ? '#8696a0' : '#667781';
    var accent = isDark ? '#00a884' : '#008069';

    var latestTag = 'v' + version;

    var overlay = document.createElement('div');
    overlay.id = 'wa-direct-update-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.72);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);z-index:10000000;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;animation:waFadeIn 0.18s ease;';

    var modal = document.createElement('div');
    modal.style.cssText = 'width:460px;max-width:92vw;border-radius:12px;background:' + bg + ';border:1px solid ' + border + ';box-sizing:border-box;display:flex;flex-direction:column;gap:14px;padding:20px;box-shadow:0 24px 60px rgba(0,0,0,0.8);animation:waSlideDown 0.2s ease;';

    modal.innerHTML = '' +
      '<div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid ' + border + ';padding-bottom:12px;">' +
      '  <div style="display:flex;align-items:center;gap:10px;">' +
      '    <div style="width:36px;height:36px;border-radius:8px;background:rgba(0,168,132,0.15);display:flex;align-items:center;justify-content:center;color:' + accent + ';">' +
      '      ' + ICONS.update +
      '    </div>' +
      '    <div>' +
      '      <h3 style="margin:0;font-size:15px;font-weight:600;color:' + textPri + ';">Pembaruan Aplikasi Tersedia</h3>' +
      '      <span style="font-size:11.5px;color:' + textMut + ';">WhatsApp Desk ' + latestTag + '</span>' +
      '    </div>' +
      '  </div>' +
      '  <button id="wa-update-modal-close-x" style="background:transparent;border:none;color:' + textMut + ';cursor:pointer;padding:4px;display:flex;">' + ICONS.close + '</button>' +
      '</div>' +
      '<div style="background:' + cardBg + ';border:1px solid ' + border + ';border-radius:8px;padding:12px;display:flex;flex-direction:column;gap:8px;">' +
      '  <strong style="font-size:12.5px;color:' + textPri + ';">Pemasangan Pembaruan</strong>' +
      '  <div style="font-size:11.5px;color:' + textMut + ';line-height:1.5;">' +
      '    Tanda tangan paket diperiksa sebelum pembaruan dipasang.' +
      '  </div>' +
      '  <div id="wa-update-progress-box" style="display:none;flex-direction:column;gap:6px;margin-top:4px;">' +
      '    <div style="display:flex;justify-content:space-between;font-size:11px;color:' + accent + ';font-weight:500;">' +
      '      <span id="wa-update-status-text">Mengunduh paket biner...</span>' +
      '    </div>' +
      '    <div style="width:100%;height:4px;background:rgba(255,255,255,0.1);border-radius:2px;overflow:hidden;">' +
      '      <div id="wa-update-progress-bar" style="width:100%;height:100%;background:' + accent + ';animation:waProgressIndeterminate 1.5s infinite linear;"></div>' +
      '    </div>' +
      '  </div>' +
      '</div>' +
      '<div style="display:flex;align-items:center;justify-content:space-between;border-top:1px solid ' + border + ';padding-top:12px;">' +
      '  <button id="wa-btn-update-gh" style="background:transparent;border:none;color:' + textMut + ';font-size:11px;cursor:pointer;text-decoration:underline;padding:2px 0;">Catatan Rilis di GitHub</button>' +
      '  <div style="display:flex;gap:8px;">' +
      '    <button id="wa-btn-update-cancel" style="background:' + cardBg + ';border:1px solid ' + border + ';color:' + textPri + ';padding:7px 14px;border-radius:6px;font-size:12px;font-weight:500;cursor:pointer;">Nanti Saja</button>' +
      '    <button id="wa-btn-update-start" style="background:' + accent + ';border:none;color:' + (isDark ? '#111b21' : '#ffffff') + ';padding:7px 18px;border-radius:6px;font-size:12px;font-weight:600;cursor:pointer;display:flex;align-items:center;gap:6px;">' + ICONS.update + ' Perbarui Sekarang</button>' +
      '  </div>' +
      '</div>';

    overlay.appendChild(modal);
    document.body.appendChild(overlay);

    function closeUpdateModal() {
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    }
    document.getElementById('wa-update-modal-close-x').onclick = closeUpdateModal;
    document.getElementById('wa-btn-update-cancel').onclick = closeUpdateModal;
    document.getElementById('wa-btn-update-gh').onclick = function() {
      invokeBackend('open_external_url', { url: 'https://github.com/ryan-prayoga/whatsapp-desktop-rust/releases/tag/' + encodeURIComponent(latestTag) });
    };

    var btnStart = document.getElementById('wa-btn-update-start');
    var progressBox = document.getElementById('wa-update-progress-box');
    var statusText = document.getElementById('wa-update-status-text');

    const cancelButton = document.getElementById('wa-btn-update-cancel');
    btnStart.onclick = function() {
      btnStart.disabled = true;
      btnStart.style.opacity = '0.6';
      btnStart.style.cursor = 'not-allowed';
      cancelButton.style.display = 'none';
      progressBox.style.display = 'flex';
      statusText.textContent = 'Mengunduh dan memasang ' + latestTag + '...';
      showFloatingToast('Mengunduh ' + latestTag + '...');

      invokeBackend('download_and_install_update', {
        expectedVersion: version
      }).then(function(msg) {
        statusText.textContent = msg || 'Pembaruan berhasil! Memulai ulang aplikasi...';
        showFloatingToast(msg || 'Pembaruan selesai! Memulai ulang...');
      }).catch(function(err) {
        btnStart.disabled = false;
        btnStart.style.opacity = '1';
        btnStart.style.cursor = 'pointer';
        cancelButton.style.display = 'inline-block';
        statusText.textContent = 'Gagal memasang otomatis: ' + err;
        showFloatingToast('Gagal: ' + err);
      });
    };
  }

  // --- 17. Settings / Control Center Modal (Clean & Modern, Zero Emojis) ---
  window.showSettingsModal = function(keepOpen = false) {
    var existing = document.getElementById('wa-settings-overlay');
    if (existing) {
      if (!keepOpen) existing.querySelector('#wa-settings-close-x').click();
      return;
    }

    var modName = isMac ? 'Cmd' : 'Ctrl';

    var overlay = document.createElement('div');
    overlay.id = 'wa-settings-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.68);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);z-index:9999999;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;animation:waFadeIn 0.18s ease;';

    var modal = document.createElement('div');
    modal.id = 'wa-settings-container';
    modal.style.cssText = 'width:520px;max-width:96vw;max-height:92vh;border-radius:12px;box-sizing:border-box;display:flex;flex-direction:column;gap:12px;overflow-y:auto;padding:18px 20px;box-shadow:0 24px 60px rgba(0,0,0,0.75);';

    modal.innerHTML = '' +
      // Header
      '<div id="wa-modal-header" style="display:flex;align-items:center;justify-content:space-between;border-bottom-width:1px;border-bottom-style:solid;padding-bottom:12px;">' +
      '  <div style="display:flex;align-items:center;gap:10px;">' +
      '    <div id="wa-modal-icon-wrap" style="width:34px;height:34px;border-radius:8px;background:rgba(0,168,132,0.15);display:flex;align-items:center;justify-content:center;color:#00a884;">' +
      '      ' + ICONS.settings +
      '    </div>' +
      '    <div>' +
      '      <h3 id="wa-modal-title" style="margin:0;font-size:15px;font-weight:600;">WhatsApp Desk</h3>' +
      '      <span id="wa-modal-sub" style="font-size:11px;">Klien Ringan Cepat · Versi 0.2.9</span>' +
      '    </div>' +
      '  </div>' +
      '  <button id="wa-settings-close-x" style="background:transparent;border:none;cursor:pointer;padding:6px;border-radius:4px;display:flex;align-items:center;justify-content:center;">' + ICONS.close + '</button>' +
      '</div>' +

      '<section class="wa-modal-card" aria-labelledby="wa-accounts-title" style="display:grid;gap:8px;padding:10px 12px;border-radius:8px;border:1px solid;">' +
      '  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
      '    <strong id="wa-accounts-title" class="wa-text-primary" style="font-size:12.5px;">Akun WhatsApp</strong>' +
      '    <button type="button" id="wa-account-show-all" class="wa-card-btn" style="display:none;padding:4px 9px;border:1px solid;border-radius:6px;font-size:11px;cursor:pointer;">Tampilkan semua</button>' +
      '  </div>' +
      '  <div id="wa-account-list" role="list" aria-labelledby="wa-accounts-title" style="display:grid;gap:4px;"></div>' +
      '  <form id="wa-account-form" style="display:none;grid-template-columns:minmax(0,1fr) auto;gap:6px;">' +
      '    <input id="wa-account-name" class="wa-card-btn" aria-label="Nama akun baru" placeholder="Nama akun baru, mis. Kerja" maxlength="40" required style="min-width:0;padding:6px;border:1px solid;border-radius:6px;font-size:12px;">' +
      '    <button type="submit" id="wa-account-add" class="wa-card-btn" style="padding:6px 9px;border:1px solid;border-radius:6px;font-size:12px;cursor:pointer;">Tambah akun</button>' +
      '  </form>' +
      '  <label id="wa-account-start-row" class="wa-text-muted" style="display:none;align-items:center;gap:6px;font-size:11px;cursor:pointer;">' +
      '    <input type="checkbox" id="wa-account-open-on-start" style="margin:0;">' +
      '    Buka semua akun di latar saat aplikasi mulai, agar notifikasinya tetap masuk' +
      '  </label>' +
      '  <span id="wa-account-status" class="wa-text-muted" role="status" style="font-size:11px;">Memuat akun…</span>' +
      '</section>' +

      // Section 1: Tema Tampilan
      '<div class="wa-modal-card" style="display:flex;flex-direction:column;gap:8px;padding:10px 12px;border-radius:8px;border-width:1px;border-style:solid;">' +
      '  <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">' +
      '    <div>' +
      '      <strong class="wa-text-primary" style="font-size:12.5px;display:block;">Tema Tampilan WhatsApp</strong>' +
      '      <span class="wa-text-muted" style="font-size:11px;">Pilih mode tema tampilan WhatsApp Web:</span>' +
      '    </div>' +
      '    <div style="display:flex;align-items:center;gap:4px;">' +
      '      <button id="wa-theme-btn-dark" class="wa-theme-btn" style="display:flex;align-items:center;gap:5px;padding:5px 9px;border-radius:6px;font-size:11.5px;cursor:pointer;border-width:1px;border-style:solid;font-weight:500;">' + ICONS.moon + ' Gelap</button>' +
      '      <button id="wa-theme-btn-light" class="wa-theme-btn" style="display:flex;align-items:center;gap:5px;padding:5px 9px;border-radius:6px;font-size:11.5px;cursor:pointer;border-width:1px;border-style:solid;font-weight:500;">' + ICONS.sun + ' Terang</button>' +
      '      <button id="wa-theme-btn-system" class="wa-theme-btn" style="display:flex;align-items:center;gap:5px;padding:5px 9px;border-radius:6px;font-size:11.5px;cursor:pointer;border-width:1px;border-style:solid;font-weight:500;">' + ICONS.monitor + ' Auto</button>' +
      '    </div>' +
      '  </div>' +
      '  <div style="display:flex;align-items:center;justify-content:space-between;border-top:1px solid rgba(255,255,255,0.06);padding-top:6px;margin-top:2px;">' +
      '    <span class="wa-text-muted" style="font-size:10.5px;">Memuat ulang otomatis agar seluruh tema Meta StyleX terpasang bersih.</span>' +
      '    <button id="wa-btn-native-theme-settings" style="background:transparent;border:none;color:#00a884;font-size:10.5px;font-weight:600;cursor:pointer;padding:2px 4px;white-space:nowrap;">Buka Menu Pengaturan WA</button>' +
      '  </div>' +
      '</div>' +

      // Section 2: 5 Quick Control Cards
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:9px;">' +
      // Card 1: Mode Privasi
      '  <div class="wa-modal-card" style="padding:10px 12px;border-radius:8px;border-width:1px;border-style:solid;display:flex;flex-direction:column;justify-content:space-between;gap:8px;">' +
      '    <div>' +
      '      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">' +
      '        <div style="display:flex;align-items:center;gap:6px;"><span class="wa-icon-accent">' + ICONS.shield + '</span><strong class="wa-text-primary" style="font-size:12.5px;">Mode Privasi</strong></div>' +
      '        <span id="wa-badge-priv" style="font-size:10px;padding:2px 6px;border-radius:4px;font-weight:600;">...</span>' +
      '      </div>' +
      '      <div class="wa-text-muted" style="font-size:11px;margin-top:4px;">Sensor chat & media saat kursor menjauh.</div>' +
      '    </div>' +
      '    <div style="display:flex;align-items:center;justify-content:space-between;margin-top:2px;">' +
      '      <span class="wa-text-muted" style="font-size:10px;font-family:monospace;">' + modName + '+Shift+P</span>' +
      '      <button id="wa-action-toggle-priv" class="wa-card-btn" style="padding:4px 10px;border-radius:6px;font-size:11px;font-weight:600;cursor:pointer;border-width:1px;border-style:solid;">Toggle</button>' +
      '    </div>' +
      '  </div>' +

      // Card 2: Pin Jendela
      '  <div class="wa-modal-card" style="padding:10px 12px;border-radius:8px;border-width:1px;border-style:solid;display:flex;flex-direction:column;justify-content:space-between;gap:8px;">' +
      '    <div>' +
      '      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">' +
      '        <div style="display:flex;align-items:center;gap:6px;"><span class="wa-icon-accent">' + ICONS.pin + '</span><strong class="wa-text-primary" style="font-size:12.5px;">Pin Jendela</strong></div>' +
      '        <span id="wa-badge-pin" style="font-size:10px;padding:2px 6px;border-radius:4px;font-weight:600;">...</span>' +
      '      </div>' +
      '      <div class="wa-text-muted" style="font-size:11px;margin-top:4px;">Jendela selalu di depan aplikasi lain.</div>' +
      '    </div>' +
      '    <div style="display:flex;align-items:center;justify-content:space-between;margin-top:2px;">' +
      '      <span class="wa-text-muted" style="font-size:10px;font-family:monospace;">' + modName + '+Shift+T</span>' +
      '      <button id="wa-action-toggle-pin" class="wa-card-btn" style="padding:4px 10px;border-radius:6px;font-size:11px;font-weight:600;cursor:pointer;border-width:1px;border-style:solid;">Toggle</button>' +
      '    </div>' +
      '  </div>' +

      // Card 3: Notifikasi Suara
      '  <div class="wa-modal-card" style="padding:10px 12px;border-radius:8px;border-width:1px;border-style:solid;display:flex;flex-direction:column;justify-content:space-between;gap:8px;">' +
      '    <div>' +
      '      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">' +
      '        <div style="display:flex;align-items:center;gap:6px;"><span class="wa-icon-accent">' + ICONS.speaker + '</span><strong class="wa-text-primary" style="font-size:12.5px;">Notifikasi Suara</strong></div>' +
      '        <span id="wa-badge-mute" style="font-size:10px;padding:2px 6px;border-radius:4px;font-weight:600;">...</span>' +
      '      </div>' +
      '      <div class="wa-text-muted" style="font-size:11px;margin-top:4px;">Senyapkan seluruh audio notifikasi.</div>' +
      '    </div>' +
      '    <div style="display:flex;align-items:center;justify-content:space-between;margin-top:2px;">' +
      '      <span class="wa-text-muted" style="font-size:10px;font-family:monospace;">' + modName + '+Shift+M</span>' +
      '      <button id="wa-action-toggle-mute" class="wa-card-btn" style="padding:4px 10px;border-radius:6px;font-size:11px;font-weight:600;cursor:pointer;border-width:1px;border-style:solid;">Toggle</button>' +
      '    </div>' +
      '  </div>' +

      // Card 4: Jumlah Belum Dibaca
      '  <div class="wa-modal-card" style="padding:10px 12px;border-radius:8px;border-width:1px;border-style:solid;display:flex;flex-direction:column;justify-content:space-between;gap:8px;">' +
      '    <div>' +
      '      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">' +
      '        <div style="display:flex;align-items:center;gap:6px;"><span class="wa-icon-accent">' + ICONS.bell + '</span><strong class="wa-text-primary" style="font-size:12.5px;">Jumlah Belum Dibaca</strong></div>' +
      '        <span id="wa-badge-dots" style="font-size:10px;padding:2px 6px;border-radius:4px;font-weight:600;">...</span>' +
      '      </div>' +
      '      <div class="wa-text-muted" style="font-size:11px;margin-top:4px;">Tampilkan jumlah yang terkonfirmasi di Dock dan tooltip.</div>' +
      '    </div>' +
      '    <div style="display:flex;align-items:center;justify-content:space-between;margin-top:2px;">' +
      '      <span class="wa-text-muted" style="font-size:10px;font-family:monospace;">' + modName + '+Shift+N</span>' +
      '      <button id="wa-action-toggle-dots" class="wa-card-btn" style="padding:4px 10px;border-radius:6px;font-size:11px;font-weight:600;cursor:pointer;border-width:1px;border-style:solid;">Toggle</button>' +
      '    </div>' +
      '  </div>' +

      // Card 5: Buka saat Boot
      '  <div class="wa-modal-card" style="grid-column:1 / -1;padding:10px 12px;border-radius:8px;border-width:1px;border-style:solid;display:flex;align-items:center;justify-content:space-between;gap:12px;">' +
      '    <div>' +
      '      <div style="display:flex;align-items:center;gap:6px;">' +
      '        <span class="wa-icon-accent">' + ICONS.power + '</span>' +
      '        <strong class="wa-text-primary" style="font-size:12.5px;">Buka saat Boot</strong>' +
      '        <span id="wa-badge-auto" style="font-size:10px;padding:2px 6px;border-radius:4px;font-weight:600;">...</span>' +
      '      </div>' +
      '      <div class="wa-text-muted" style="font-size:11px;margin-top:2px;">Mulai WhatsApp Desk otomatis saat komputer dinyalakan.</div>' +
      '    </div>' +
      '    <div style="display:flex;align-items:center;gap:8px;">' +
      '      <span class="wa-text-muted" style="font-size:10px;font-family:monospace;">' + modName + '+Shift+S</span>' +
      '      <button id="wa-action-toggle-auto" class="wa-card-btn" style="padding:4px 12px;border-radius:6px;font-size:11px;font-weight:600;cursor:pointer;border-width:1px;border-style:solid;">Toggle</button>' +
      '    </div>' +
      '  </div>' +

      // Card 6: Kunci Aplikasi (Touch ID)
      '  <div class="wa-modal-card" style="grid-column:1 / -1;padding:10px 12px;border-radius:8px;border-width:1px;border-style:solid;display:flex;flex-direction:column;gap:8px;">' +
      '    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">' +
      '      <div>' +
      '        <div style="display:flex;align-items:center;gap:6px;">' +
      '          <span class="wa-icon-accent"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg></span>' +
      '          <strong class="wa-text-primary" style="font-size:12.5px;">Kunci Aplikasi</strong>' +
      '          <span id="wa-badge-lock" style="font-size:10px;padding:2px 6px;border-radius:4px;font-weight:600;">...</span>' +
      '        </div>' +
      '        <div id="wa-lock-desc" class="wa-text-muted" style="font-size:11px;margin-top:2px;">Buka dengan Touch ID atau kata sandi Mac.</div>' +
      '      </div>' +
      '      <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">' +
      '        <button id="wa-action-lock-now" class="wa-card-btn" style="padding:4px 10px;border-radius:6px;font-size:11px;font-weight:600;cursor:pointer;border-width:1px;border-style:solid;">Kunci (' + modName + '+Shift+L)</button>' +
      '        <button id="wa-action-toggle-lock" class="wa-card-btn" style="padding:4px 10px;border-radius:6px;font-size:11px;font-weight:600;cursor:pointer;border-width:1px;border-style:solid;">Toggle</button>' +
      '      </div>' +
      '    </div>' +
      '    <label style="display:flex;align-items:center;justify-content:space-between;gap:12px;">' +
      '      <span class="wa-text-muted" style="font-size:11px;">Kunci otomatis jika tidak dipakai selama</span>' +
      '      <select id="wa-lock-timeout" style="padding:4px 8px;border-radius:6px;font-size:11.5px;border:1px solid rgba(134,150,160,0.4);cursor:pointer;"><option value="1">1 menit</option><option value="5">5 menit</option><option value="15">15 menit</option><option value="30">30 menit</option><option value="60">1 jam</option><option value="0">Tidak pernah</option></select>' +
      '    </label>' +
      '  </div>' +
      '</div>' +

      // Section 3: Folder Simpan Unduhan Chat
      '<div class="wa-modal-card" style="display:flex;flex-direction:column;gap:8px;border-radius:8px;border-width:1px;border-style:solid;padding:12px;">' +
      '  <div style="display:flex;align-items:center;justify-content:space-between;">' +
      '    <div style="display:flex;align-items:center;gap:6px;">' +
      '      <span class="wa-icon-accent">' + ICONS.folder + '</span>' +
      '      <strong class="wa-text-primary" style="font-size:12.5px;">Folder Simpan Unduhan Chat</strong>' +
      '    </div>' +
      '    <button id="wa-btn-reset-folder" style="background:transparent;border:none;color:#00a884;font-size:11px;font-weight:600;cursor:pointer;padding:2px 4px;">Reset Default</button>' +
      '  </div>' +
      '  <div class="wa-text-muted" style="font-size:11px;">Berkas & media yang diunduh dari chat otomatis tersimpan permanen di sini:</div>' +
      '  <div id="wa-folder-box" style="display:flex;align-items:center;border-width:1px;border-style:solid;border-radius:6px;padding:6px 10px;min-width:0;">' +
      '    <span id="wa-folder-path" style="font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;font-family:monospace;">Memuat direktori...</span>' +
      '  </div>' +
      '  <div style="display:flex;align-items:center;gap:8px;margin-top:2px;">' +
      '    <button id="wa-btn-change-folder" class="wa-card-btn" style="flex:1;display:flex;align-items:center;justify-content:center;gap:6px;padding:6px 10px;border-radius:6px;font-size:11.5px;font-weight:500;cursor:pointer;border-width:1px;border-style:solid;">' + ICONS.folderEdit + ' Ubah Lokasi Folder...</button>' +
      '    <button id="wa-btn-open-folder" style="background:#00a884;color:#111b21;border:none;display:flex;align-items:center;justify-content:center;gap:6px;padding:6px 14px;border-radius:6px;font-size:11.5px;font-weight:600;cursor:pointer;">' + ICONS.folderOpen + ' ' + (isMac ? 'Buka di Finder' : 'Buka Folder') + '</button>' +
      '  </div>' +
      '</div>' +

      // Section 4: Tindakan Cepat & Pemeliharaan
      '<div class="wa-modal-card" style="display:flex;flex-direction:column;gap:8px;border-radius:8px;border-width:1px;border-style:solid;padding:12px;">' +
      '  <strong class="wa-text-primary" style="font-size:12px;">Tindakan Cepat & Pemeliharaan:</strong>' +
      '  <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">' +
      '    <button id="wa-btn-check-updates" class="wa-card-btn" style="display:flex;align-items:center;justify-content:center;gap:6px;padding:6px 8px;border-radius:6px;font-size:11.5px;font-weight:500;cursor:pointer;border-width:1px;border-style:solid;">' + ICONS.update + ' Periksa Update</button>' +
      '    <button id="wa-btn-reload-chat" class="wa-card-btn" style="display:flex;align-items:center;justify-content:center;gap:6px;padding:6px 8px;border-radius:6px;font-size:11.5px;font-weight:500;cursor:pointer;border-width:1px;border-style:solid;">' + ICONS.reload + ' Muat Ulang Chat</button>' +
      '    <button id="wa-btn-hard-refresh" class="wa-card-btn" style="display:flex;align-items:center;justify-content:center;gap:6px;padding:6px 8px;border-radius:6px;font-size:11.5px;font-weight:500;cursor:pointer;border-width:1px;border-style:solid;">' + ICONS.clean + ' Bersihkan Cache</button>' +
      '    <button id="wa-btn-guide-modal" class="wa-card-btn" style="display:flex;align-items:center;justify-content:center;gap:6px;padding:6px 8px;border-radius:6px;font-size:11.5px;font-weight:500;cursor:pointer;border-width:1px;border-style:solid;">' + ICONS.guide + ' Panduan Singkat</button>' +
      '  </div>' +
      '</div>' +

      // Disclaimer
      '<div style="display:flex;align-items:center;gap:8px;padding-top:2px;">' +
      '  <span class="wa-text-muted" style="display:flex;flex-shrink:0;">' + ICONS.info + '</span>' +
      '  <span class="wa-text-muted" style="font-size:10.5px;line-height:1.4;">WhatsApp Desk adalah aplikasi independen berbasis Rust & Tauri. Ringan, cepat & hemat memori. Bukan aplikasi resmi Meta Platforms, Inc.</span>' +
      '</div>' +

      // Footer
      '<div style="display:flex;justify-content:space-between;align-items:center;border-top-width:1px;border-top-style:solid;padding-top:10px;margin-top:2px;" id="wa-modal-footer">' +
      '  <span class="wa-text-muted" style="font-size:11px;">Tekan <kbd style="padding:1px 4px;border-radius:4px;font-family:monospace;border:1px solid rgba(255,255,255,0.12);">Esc</kbd> untuk menutup</span>' +
      '  <button id="wa-btn-done" style="padding:6px 20px;border-radius:6px;font-size:12px;font-weight:600;cursor:pointer;border-width:1px;border-style:solid;">Selesai</button>' +
      '</div>';

    overlay.appendChild(modal);
    document.body.appendChild(overlay);

    var unsubscribeAccounts = null;
    function closeSettings() {
      if (unsubscribeAccounts) unsubscribeAccounts();
      clearTimeout(confirmTimer);
      window.removeEventListener('keydown', onKeyClose);
      window.syncModalTheme = null;
      window.updateModalUI = null;
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    }
    function onKeyClose(e) {
      if (e.key === 'Escape') closeSettings();
    }
    window.addEventListener('keydown', onKeyClose);

    document.getElementById('wa-settings-close-x').onclick = closeSettings;
    document.getElementById('wa-btn-done').onclick = closeSettings;
    overlay.onclick = function(e) { if (e.target === overlay) closeSettings(); };

    // --- Dynamic Modal Theme Synchronizer ---
    window.syncModalTheme = function(isThemeDark) {
      var bg = isThemeDark ? '#111b21' : '#ffffff';
      var cardBg = isThemeDark ? '#202c33' : '#f0f2f5';
      var border = isThemeDark ? '#2a3942' : '#e9edef';
      var textPri = isThemeDark ? '#e9edef' : '#111b21';
      var textMut = isThemeDark ? '#8696a0' : '#667781';
      var accent = isThemeDark ? '#00a884' : '#008069';
      var inputBg = isThemeDark ? '#111b21' : '#ffffff';

      modal.style.background = bg;
      modal.style.border = '1px solid ' + border;
      document.getElementById('wa-modal-header').style.borderBottomColor = border;
      document.getElementById('wa-modal-footer').style.borderTopColor = border;

      document.getElementById('wa-modal-title').style.color = textPri;
      document.getElementById('wa-modal-sub').style.color = textMut;
      document.getElementById('wa-modal-icon-wrap').style.color = accent;
      document.getElementById('wa-settings-close-x').style.color = textMut;

      modal.querySelectorAll('.wa-modal-card').forEach(function(el) {
        el.style.background = cardBg;
        el.style.borderColor = border;
      });
      modal.querySelectorAll('.wa-text-primary').forEach(function(el) {
        el.style.color = textPri;
      });
      modal.querySelectorAll('.wa-text-muted').forEach(function(el) {
        el.style.color = textMut;
      });
      modal.querySelectorAll('.wa-icon-accent').forEach(function(el) {
        el.style.color = accent;
      });

      var fBox = document.getElementById('wa-folder-box');
      if (fBox) {
        fBox.style.background = inputBg;
        fBox.style.borderColor = border;
      }
      var fPath = document.getElementById('wa-folder-path');
      if (fPath) fPath.style.color = textPri;

      var btnOpen = document.getElementById('wa-btn-open-folder');
      if (btnOpen) {
        btnOpen.style.background = accent;
        btnOpen.style.color = isThemeDark ? '#111b21' : '#ffffff';
      }

      var resetBtn = document.getElementById('wa-btn-reset-folder');
      if (resetBtn) resetBtn.style.color = accent;

      modal.querySelectorAll('.wa-card-btn').forEach(function(el) {
        el.style.background = isThemeDark ? '#111b21' : '#ffffff';
        el.style.borderColor = border;
        el.style.color = textPri;
      });

      var btnDone = document.getElementById('wa-btn-done');
      if (btnDone) {
        btnDone.style.background = isThemeDark ? '#202c33' : '#e9edef';
        btnDone.style.borderColor = border;
        btnDone.style.color = textPri;
      }

      // Theme segmented control states
      ['dark', 'light', 'system'].forEach(function(mode) {
        var tBtn = document.getElementById('wa-theme-btn-' + mode);
        if (tBtn) {
          var active = (currentTheme === mode);
          tBtn.style.background = active ? accent : (isThemeDark ? '#111b21' : '#ffffff');
          tBtn.style.color = active ? (isThemeDark ? '#111b21' : '#ffffff') : textPri;
          tBtn.style.borderColor = active ? accent : border;
        }
      });
    };

    // --- Synchronize Modal UI States (Badges & Buttons) ---
    window.updateModalUI = function() {
      if (!overlay.isConnected) return;
      var isThemeDark = currentTheme === 'system'
        ? (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches)
        : (currentTheme === 'dark');
      var accent = isThemeDark ? '#00a884' : '#008069';

      var privActive = window.isPrivacyModeActive ? window.isPrivacyModeActive() : false;
      var badgePriv = document.getElementById('wa-badge-priv');
      var btnPriv = document.getElementById('wa-action-toggle-priv');
      if (badgePriv && btnPriv) {
        badgePriv.textContent = privActive ? 'Aktif' : 'Nonaktif';
        badgePriv.style.background = privActive ? (isThemeDark ? 'rgba(0,168,132,0.15)' : 'rgba(0,128,105,0.15)') : 'rgba(255,255,255,0.06)';
        badgePriv.style.color = privActive ? accent : '#8696a0';
        btnPriv.textContent = privActive ? 'Matikan' : 'Aktifkan';
      }

      var pinActive = window.isAlwaysOnTopActive ? window.isAlwaysOnTopActive() : false;
      var badgePin = document.getElementById('wa-badge-pin');
      var btnPin = document.getElementById('wa-action-toggle-pin');
      if (badgePin && btnPin) {
        badgePin.textContent = pinActive ? 'Aktif' : 'Nonaktif';
        badgePin.style.background = pinActive ? (isThemeDark ? 'rgba(0,168,132,0.15)' : 'rgba(0,128,105,0.15)') : 'rgba(255,255,255,0.06)';
        badgePin.style.color = pinActive ? accent : '#8696a0';
        btnPin.textContent = pinActive ? 'Lepas' : 'Pin';
      }

      var muteActive = window.isAudioMuted ? window.isAudioMuted() : false;
      var badgeMute = document.getElementById('wa-badge-mute');
      var btnMute = document.getElementById('wa-action-toggle-mute');
      if (badgeMute && btnMute) {
        badgeMute.textContent = muteActive ? 'Senyap' : 'Bersuara';
        badgeMute.style.background = muteActive ? 'rgba(234,0,56,0.15)' : (isThemeDark ? 'rgba(0,168,132,0.15)' : 'rgba(0,128,105,0.15)');
        badgeMute.style.color = muteActive ? '#ff5252' : accent;
        btnMute.textContent = muteActive ? 'Bunyikan' : 'Senyapkan';
      }

      var autoActive = window.isAutoStartActive;
      var badgeAuto = document.getElementById('wa-badge-auto');
      var btnAuto = document.getElementById('wa-action-toggle-auto');
      if (badgeAuto && btnAuto) {
        badgeAuto.textContent = autoActive ? 'Aktif' : 'Nonaktif';
        badgeAuto.style.background = autoActive ? (isThemeDark ? 'rgba(0,168,132,0.15)' : 'rgba(0,128,105,0.15)') : 'rgba(255,255,255,0.06)';
        badgeAuto.style.color = autoActive ? accent : '#8696a0';
        btnAuto.textContent = autoActive ? 'Matikan' : 'Aktifkan';
      }

      var lockState = window.getAppLockState ? window.getAppLockState() : { available: false, enabled: false, auto_lock_minutes: 5 };
      var badgeLock = document.getElementById('wa-badge-lock');
      var btnLock = document.getElementById('wa-action-toggle-lock');
      var btnLockNow = document.getElementById('wa-action-lock-now');
      var selTimeout = document.getElementById('wa-lock-timeout');
      if (badgeLock && btnLock && btnLockNow && selTimeout) {
        badgeLock.textContent = !lockState.available ? 'Tidak tersedia' : (lockState.enabled ? 'Aktif' : 'Nonaktif');
        badgeLock.style.background = lockState.enabled ? (isThemeDark ? 'rgba(0,168,132,0.15)' : 'rgba(0,128,105,0.15)') : 'rgba(255,255,255,0.06)';
        badgeLock.style.color = lockState.enabled ? accent : '#8696a0';
        btnLock.textContent = lockState.enabled ? 'Matikan' : 'Aktifkan';
        btnLock.disabled = !lockState.available;
        btnLockNow.style.display = lockState.enabled ? '' : 'none';
        selTimeout.value = String(lockState.auto_lock_minutes);
        selTimeout.disabled = !lockState.enabled;
        selTimeout.style.opacity = lockState.enabled ? '1' : '0.5';
        selTimeout.style.background = isThemeDark ? '#111b21' : '#ffffff';
        selTimeout.style.color = isThemeDark ? '#e9edef' : '#111b21';
        var after = lockState.auto_lock_minutes
          ? ', atau ' + window.autoLockLabel(lockState.auto_lock_minutes) + ' tidak dipakai'
          : '';
        document.getElementById('wa-lock-desc').textContent = !lockState.available
          ? (isMac ? 'Touch ID atau kata sandi Mac belum diatur di perangkat ini.' : 'Saat ini hanya tersedia di macOS.')
          : 'Buka dengan Touch ID atau kata sandi Mac. Terkunci saat aplikasi dibuka, jendela ditutup' + after + '.';
      }

      var badgeActive = window.isBadgeActive ? window.isBadgeActive() : true;
      var badgeDots = document.getElementById('wa-badge-dots');
      var btnDots = document.getElementById('wa-action-toggle-dots');
      if (badgeDots && btnDots) {
        badgeDots.textContent = badgeActive ? 'Aktif' : 'Nonaktif';
        badgeDots.style.background = badgeActive ? (isThemeDark ? 'rgba(0,168,132,0.15)' : 'rgba(0,128,105,0.15)') : 'rgba(255,255,255,0.06)';
        badgeDots.style.color = badgeActive ? accent : '#8696a0';
        btnDots.textContent = badgeActive ? 'Matikan' : 'Aktifkan';
      }

      window.syncModalTheme(isThemeDark);
    };

    window.refreshPin();
    // Initial query and populate
    window.checkAutoStartStatus().then(function() {
      if (window.updateModalUI) window.updateModalUI();
    });

    var pathLabel = document.getElementById('wa-folder-path');
    window.getDownloadDirNative().then(function(dir) {
      if (pathLabel && dir) {
        pathLabel.textContent = dir;
        pathLabel.title = dir;
      }
    });

    window.updateModalUI();

    // --- Accounts: list, add, rename, reorder, remove ---
    const accountList = modal.querySelector('#wa-account-list');
    const accountForm = modal.querySelector('#wa-account-form');
    const accountName = modal.querySelector('#wa-account-name');
    const accountAdd = modal.querySelector('#wa-account-add');
    const accountShowAll = modal.querySelector('#wa-account-show-all');
    const accountStartRow = modal.querySelector('#wa-account-start-row');
    const accountOpenOnStart = modal.querySelector('#wa-account-open-on-start');
    const accountStatus = modal.querySelector('#wa-account-status');
    let accountState = null;
    let accountBusy = false;
    let editingAccount = null;
    let confirmingRemove = null;
    var confirmTimer;

    function accountIconButton(icon, label, onClick, disabled) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wa-card-btn';
      btn.innerHTML = icon;
      btn.title = label;
      btn.setAttribute('aria-label', label);
      btn.disabled = !!disabled || accountBusy;
      btn.style.cssText = 'width:26px;height:26px;padding:0;border:1px solid;border-radius:6px;display:flex;align-items:center;justify-content:center;cursor:pointer;' +
        (btn.disabled ? 'opacity:0.4;cursor:default;' : '');
      btn.onclick = onClick;
      return btn;
    }

    async function accountAction(action, closeAfter) {
      if (accountBusy) return;
      accountBusy = true;
      renderAccounts();
      accountStatus.textContent = '';
      try {
        await action();
        if (closeAfter && overlay.isConnected) closeSettings();
      } catch (error) {
        accountStatus.textContent = String(error);
      } finally {
        accountBusy = false;
        renderAccounts();
      }
    }

    function accountRow(account, index, count) {
      const isCurrent = account.label === accountState.current;
      const row = document.createElement('div');
      row.setAttribute('role', 'listitem');
      row.style.cssText = 'display:grid;grid-template-columns:22px minmax(0,1fr) auto;align-items:center;gap:8px;min-height:30px;';

      const dot = document.createElement('span');
      dot.setAttribute('aria-hidden', 'true');
      dot.textContent = (Array.from(account.name.trim())[0] || '?').toUpperCase();
      dot.style.cssText = 'width:22px;height:22px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;color:#111b21;background:' + account.color + ';';
      row.appendChild(dot);

      if (editingAccount === account.id) {
        const form = document.createElement('form');
        form.style.cssText = 'grid-column:2 / 4;display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:4px;';
        const input = document.createElement('input');
        input.className = 'wa-card-btn';
        input.value = account.name;
        input.maxLength = 40;
        input.required = true;
        input.setAttribute('aria-label', 'Nama baru untuk ' + account.name);
        input.style.cssText = 'min-width:0;padding:5px 6px;border:1px solid;border-radius:6px;font-size:12px;';
        const save = document.createElement('button');
        save.type = 'submit';
        save.className = 'wa-card-btn';
        save.textContent = 'Simpan';
        save.style.cssText = 'padding:4px 8px;border:1px solid;border-radius:6px;font-size:11px;cursor:pointer;';
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.className = 'wa-card-btn';
        cancel.textContent = 'Batal';
        cancel.style.cssText = save.style.cssText;
        const stopEditing = function() { editingAccount = null; renderAccounts(); };
        cancel.onclick = stopEditing;
        // Esc leaves editing without closing the whole Control Center.
        input.onkeydown = function(e) {
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stopEditing(); }
        };
        form.onsubmit = function(e) {
          e.preventDefault();
          const name = input.value;
          accountAction(function() {
            return window.waDeskAccounts.rename(account.id, name).then(function() { editingAccount = null; });
          });
        };
        form.append(input, save, cancel);
        row.appendChild(form);
        setTimeout(function() { input.focus(); input.select(); }, 0);
        return row;
      }

      const open = document.createElement('button');
      open.type = 'button';
      open.disabled = isCurrent || accountBusy;
      open.title = isCurrent ? 'Akun di jendela ini' : 'Buka ' + account.name;
      open.style.cssText = 'min-width:0;display:flex;align-items:center;gap:6px;padding:4px 0;border:none;background:transparent;font:inherit;text-align:left;' +
        (isCurrent ? 'cursor:default;' : 'cursor:pointer;');
      const name = document.createElement('span');
      name.className = 'wa-text-primary';
      name.textContent = account.name;
      name.style.cssText = 'font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' + (isCurrent ? 'font-weight:600;' : '');
      open.appendChild(name);
      if (isCurrent) {
        const tag = document.createElement('span');
        tag.className = 'wa-text-muted';
        tag.textContent = 'jendela ini';
        tag.style.cssText = 'font-size:10.5px;white-space:nowrap;';
        open.appendChild(tag);
      }
      if (account.unread && !isCurrent) {
        const unread = document.createElement('span');
        unread.textContent = account.unread > 99 ? '99+' : String(account.unread);
        unread.setAttribute('aria-label', account.unread + ' pesan belum dibaca');
        unread.style.cssText = 'min-width:18px;height:18px;padding:0 5px;box-sizing:border-box;border-radius:9px;background:#25d366;color:#111b21;font-size:10.5px;font-weight:700;line-height:18px;text-align:center;';
        open.appendChild(unread);
      }
      if (index < 9) {
        const keys = document.createElement('kbd');
        keys.className = 'wa-text-muted';
        keys.textContent = (isMac ? '⌘' : 'Ctrl+') + (index + 1);
        keys.style.cssText = 'margin-left:auto;padding-left:6px;font:10.5px ui-monospace,SFMono-Regular,Menlo,monospace;';
        open.appendChild(keys);
      }
      open.onclick = function() {
        accountAction(function() { return window.waDeskAccounts.open(account.id); }, true);
      };
      row.appendChild(open);

      const actions = document.createElement('div');
      actions.style.cssText = 'display:flex;gap:3px;';
      actions.append(
        accountIconButton(ICONS.up, 'Naikkan ' + account.name, function() {
          accountAction(function() { return window.waDeskAccounts.move(account.id, -1); });
        }, index === 0),
        accountIconButton(ICONS.down, 'Turunkan ' + account.name, function() {
          accountAction(function() { return window.waDeskAccounts.move(account.id, 1); });
        }, index === count - 1),
        accountIconButton(ICONS.edit, 'Ganti nama ' + account.name, function() {
          editingAccount = account.id;
          confirmingRemove = null;
          renderAccounts();
        })
      );
      if (account.id !== 0) {
        const confirming = confirmingRemove === account.id;
        const remove = accountIconButton(confirming ? '<span style="font-size:10.5px;font-weight:600;padding:0 6px;">Hapus?</span>' : ICONS.trash,
          confirming ? 'Klik lagi untuk menghapus ' + account.name : 'Hapus ' + account.name, function() {
            if (confirmingRemove !== account.id) {
              confirmingRemove = account.id;
              accountStatus.textContent = 'Klik "Hapus?" sekali lagi untuk menghapus ' + account.name +
                '. Jendelanya ditutup dan sesi login-nya dihapus dari perangkat ini.';
              clearTimeout(confirmTimer);
              confirmTimer = setTimeout(function() {
                if (confirmingRemove === account.id) { confirmingRemove = null; accountStatus.textContent = ''; renderAccounts(); }
              }, 5000);
              renderAccounts();
              return;
            }
            confirmingRemove = null;
            accountAction(function() {
              return window.waDeskAccounts.remove(account.id).then(function() {
                accountStatus.textContent = account.name + ' dihapus.';
              });
            });
          });
        if (confirming) {
          // Outside .wa-card-btn, so the theme pass does not repaint it.
          remove.className = '';
          remove.style.width = 'auto';
          remove.style.background = 'rgba(255,82,82,0.12)';
          remove.style.color = '#ff5252';
          remove.style.borderColor = '#ff5252';
        }
        actions.appendChild(remove);
      }
      row.appendChild(actions);
      return row;
    }

    function renderAccounts() {
      if (!overlay.isConnected || !accountState) return;
      const usable = accountState.supported && !accountState.error;
      accountList.replaceChildren();
      accountState.accounts.forEach(function(account, index) {
        accountList.appendChild(accountRow(account, index, accountState.accounts.length));
      });
      accountForm.style.display = usable ? 'grid' : 'none';
      accountName.disabled = accountBusy;
      accountAdd.disabled = accountBusy;
      accountShowAll.style.display = accountState.accounts.length > 1 ? '' : 'none';
      accountShowAll.disabled = accountBusy;
      accountStartRow.style.display = usable && accountState.accounts.length > 1 ? 'flex' : 'none';
      accountOpenOnStart.checked = accountState.open_on_start;
      accountOpenOnStart.disabled = accountBusy;
      if (!accountState.supported) {
        accountStatus.textContent = 'Beberapa akun memerlukan macOS 14 atau yang lebih baru, Windows, atau Linux.';
      } else if (accountState.error) {
        accountStatus.textContent = accountState.error;
      } else if (accountStatus.textContent === 'Memuat akun…') {
        accountStatus.textContent = accountState.accounts.length > 1 ? '' : 'Tambahkan akun lain, lalu pindai QR-nya di jendela baru.';
      }
      window.updateModalUI?.();
    }

    accountShowAll.onclick = function() {
      accountAction(function() { return window.waDeskAccounts.showAll(); });
    };
    accountOpenOnStart.onchange = function() {
      const enabled = accountOpenOnStart.checked;
      accountAction(function() { return window.waDeskAccounts.setOpenOnStart(enabled); });
    };
    accountForm.onsubmit = function(event) {
      event.preventDefault();
      const name = accountName.value;
      accountStatus.textContent = 'Membuka akun baru…';
      accountAction(function() { return window.waDeskAccounts.add(name); }, true);
    };
    unsubscribeAccounts = window.waDeskAccounts.subscribe(function(next) {
      accountState = next;
      renderAccounts();
    });
    window.waDeskAccounts.refresh().catch(function(error) { accountStatus.textContent = String(error); });

    // Theme Segmented Control Events
    document.getElementById('wa-theme-btn-dark').onclick = function() {
      window.setAppTheme('dark');
      window.updateModalUI();
    };
    document.getElementById('wa-theme-btn-light').onclick = function() {
      window.setAppTheme('light');
      window.updateModalUI();
    };
    document.getElementById('wa-theme-btn-system').onclick = function() {
      window.setAppTheme('system');
      window.updateModalUI();
    };
    var btnNativeTheme = document.getElementById('wa-btn-native-theme-settings');
    if (btnNativeTheme) {
      btnNativeTheme.onclick = function() {
        window.openWhatsAppNativeThemeSettings();
      };
    }

    // Card Action Events
    document.getElementById('wa-action-toggle-priv').onclick = function() {
      window.togglePrivacyMode();
      window.updateModalUI();
    };
    document.getElementById('wa-action-toggle-pin').onclick = function() {
      window.toggleAlwaysOnTop().then(() => window.updateModalUI?.());
    };
    document.getElementById('wa-action-toggle-mute').onclick = function() {
      window.toggleMuteAudio();
      window.updateModalUI();
    };
    var btnToggleDots = document.getElementById('wa-action-toggle-dots');
    if (btnToggleDots) {
      btnToggleDots.onclick = function() {
        window.toggleBadgeNotification();
        window.updateModalUI();
      };
    }
    document.getElementById('wa-action-toggle-auto').onclick = function() {
      window.toggleAutoStart().then(() => window.updateModalUI?.());
    };
    document.getElementById('wa-action-toggle-lock').onclick = function() {
      window.toggleAppLock();
    };
    document.getElementById('wa-action-lock-now').onclick = function() {
      closeSettings();
      window.lockAppNow();
    };
    document.getElementById('wa-lock-timeout').onchange = function(e) {
      window.setAppLockTimeout(Number(e.target.value));
    };

    // Folder Actions
    document.getElementById('wa-btn-change-folder').onclick = function() {
      window.chooseDownloadDirNative().then(function(newDir) {
        if (newDir && pathLabel) {
          pathLabel.textContent = newDir;
          pathLabel.title = newDir;
        }
      });
    };
    document.getElementById('wa-btn-open-folder').onclick = function() {
      showFloatingToast('Membuka folder...');
      invokeBackend('open_download_dir').catch(function(err) {
        showFloatingToast('Gagal membuka folder: ' + err);
      });
    };
    document.getElementById('wa-btn-reset-folder').onclick = function() {
      window.resetDownloadDirNative().then(function(defDir) {
        if (defDir && pathLabel) {
          pathLabel.textContent = defDir;
          pathLabel.title = defDir;
        }
      });
    };

    // Maintenance Actions
    document.getElementById('wa-btn-check-updates').onclick = function() {
      showFloatingToast('Memeriksa pembaruan...');
      invokeBackend('check_for_updates')
        .then(function(res) {
          if (res && res.latest_version) {
            showDirectUpdateModal(res.latest_version);
          } else {
            var curr = (res && res.current_version) ? res.current_version : '0.2.9';
            showFloatingToast('WhatsApp Desk sudah versi terbaru (v' + curr + ')');
          }
        })
        .catch(function(err) {
          showFloatingToast('Gagal memeriksa pembaruan: ' + (err || 'Koneksi terputus'));
        });
    };
    document.getElementById('wa-btn-reload-chat').onclick = function() {
      showFloatingToast('Memuat ulang chat...');
      window.requestChatReload();
    };
    document.getElementById('wa-btn-hard-refresh').onclick = function() {
      showFloatingToast('Membersihkan cache & memuat ulang...');
      window.requestChatReload(true);
    };
    document.getElementById('wa-btn-guide-modal').onclick = function() {
      window.showShortcutsGuideModal();
    };
  };

  // --- 18b. Lock Button in WhatsApp's Navigation Rail ---
  // Placed after WhatsApp's own tabs (Chats, Calls, Status, ...). The rail is
  // found by the Chats tab label, so it survives WhatsApp's class renames.
  (function() {
    const CHATS_LABEL = /^(?:chats?|obrolan)\b/i;
    // Tabs of the top group, in WhatsApp's order. The button goes right
    // after the last one present (Meta AI in the current layout).
    const TOP_TABS = /^(?:chats?|obrolan|calls?|panggilan|status|channels?|saluran|communities|komunitas|meta ai)\b/i;
    // The bottom group starts with Media; the lock goes right above it.
    const MEDIA_TAB = /^(?:media)\b/i;
    const RAIL_TABS = /^(?:chats?|obrolan|calls?|panggilan|status|channels?|saluran|communities|komunitas|meta ai|media|you|anda|kamu|profil(?:e)?)\b/i;
    const LOCK_ICON = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10.5" rx="2.5"></rect><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"></path><circle cx="12" cy="15.75" r="1.25" fill="currentColor" stroke="none"></circle></svg>';

    function labelOf(el) {
      return (el.getAttribute('aria-label') || el.getAttribute('title') || '').trim();
    }

    function tabsIn(root) {
      return Array.from(root.querySelectorAll('[aria-label], [title]'))
        .filter(el => el.id !== 'wa-rail-lock' && TOP_TABS.test(labelOf(el)));
    }

    function railTabsIn(root) {
      return Array.from(root.querySelectorAll('[aria-label], [title]'))
        .filter(el => el.id !== 'wa-rail-lock' && RAIL_TABS.test(labelOf(el)));
    }

    // The tab's own slot: its highest ancestor holding no other rail tab.
    function slotOf(tab, rail) {
      let item = tab;
      while (item.parentElement && item.parentElement !== rail && railTabsIn(item.parentElement).length === 1) {
        item = item.parentElement;
      }
      return item;
    }

    // Media's slot: its pure wrappers only, so the lock never lands in front
    // of the whole bottom group (whose other tabs may carry no label).
    function wrapperOf(tab, rail) {
      let item = tab;
      while (item.parentElement && item.parentElement !== rail && item.parentElement.children.length === 1) {
        item = item.parentElement;
      }
      return item;
    }

    // Keeps the lock right above Media. If the free space that pushes the
    // bottom group down sits above the lock, move it onto the lock's slot.
    // Runs every tick: WhatsApp lays the rail out again while loading.
    function settle(item, btn, rail) {
      if (!rail.before) return;
      const size = btn.getBoundingClientRect().height || 40;
      const gap = () => rail.tab.getBoundingClientRect().top - btn.getBoundingClientRect().bottom;
      if (gap() <= size) return;
      for (let node = rail.item; node && node !== item.parentElement; node = node.parentElement) {
        const margin = getComputedStyle(node).marginTop;
        if (parseFloat(margin) > size) node.style.marginTop = '0px';
      }
      item.style.marginTop = 'auto';
      if (gap() <= size) return;
      // Not a flex column: carry the measured space as a fixed margin.
      item.style.marginTop = Math.max(0, gap() - 4) + 'px';
      if (gap() <= size) return;
      item.style.marginTop = '';
    }

    // WhatsApp's left rail is a plain <header> today (older builds used
    // <nav>), so it is found by its Chats tab rather than by its tag.
    function findRail() {
      for (const root of document.querySelectorAll('header, nav, [role="navigation"]')) {
        const chats = Array.from(root.querySelectorAll('[aria-label], [title]'))
          .find(el => CHATS_LABEL.test(labelOf(el)));
        if (!chats) continue;
        let rail = chats.parentElement;
        while (rail && rail !== root.parentElement && tabsIn(rail).length < 3) rail = rail.parentElement;
        if (!rail) continue;
        // Media lives in the bottom group, a sibling container of the top
        // tabs, so look for it in the whole rail root.
        const media = railTabsIn(root).find(el => MEDIA_TAB.test(labelOf(el)) && el.getBoundingClientRect().height > 0);
        if (media) return { item: wrapperOf(media, root), tab: media, before: true };
        const tabs = tabsIn(rail);
        const last = tabs[tabs.length - 1];
        return { item: slotOf(last, rail), tab: last, before: false };
      }
      return null;
    }

    // WhatsApp sets its icon colour on the SVG, not on the button, so read it
    // from an inactive tab's icon. Re-read each tick to follow theme changes.
    function iconColor(tab) {
      const svg = tab && tab.querySelector('svg');
      if (!svg) return '';
      const shape = svg.querySelector('path, circle, rect');
      const fill = shape && getComputedStyle(shape).fill;
      if (fill && fill !== 'none' && !/^url\(/.test(fill) && fill !== 'rgb(0, 0, 0)') return fill;
      return getComputedStyle(svg).color;
    }

    // Our items sit in WhatsApp's rail containers, whose layout we do not
    // control, so line a button up by measurement: shift it until its centre
    // matches the centre of one of WhatsApp's own tabs.
    let referenceTab = null;
    function alignToRail(btn) {
      const tab = referenceTab && referenceTab.isConnected ? referenceTab : findRail()?.tab;
      if (!btn || !tab) return;
      const target = tab.getBoundingClientRect();
      const box = btn.getBoundingClientRect();
      if (!target.width || !box.width) return;
      const shift = parseFloat(btn.style.left) || 0;
      const natural = box.left - shift + box.width / 2;
      const next = Math.round(target.left + target.width / 2 - natural);
      if (next !== shift) {
        btn.style.position = 'relative';
        btn.style.left = next + 'px';
      }
    }
    window.__waDeskAlignToRail = alignToRail;

    function title() {
      const lock = window.getAppLockState?.() || {};
      const keys = (isMac ? 'Cmd' : 'Ctrl') + '+Shift+L';
      return lock.enabled ? 'Kunci sekarang (' + keys + ')' : 'Kunci aplikasi: atur di Pengaturan';
    }

    window.syncRailLock = function() {
      const btn = document.getElementById('wa-rail-lock');
      if (!btn) return;
      btn.title = title();
      btn.setAttribute('aria-label', btn.title);
    };

    function inject() {
      const existing = document.getElementById('wa-rail-lock');
      if (existing?.isConnected) {
        const rail = findRail();
        if (!rail) return;
        const color = iconColor(rail.tab);
        if (color && existing.style.color !== color) existing.style.color = color;
        settle(existing.parentElement, existing, rail);
        referenceTab = rail.tab;
        alignToRail(existing);
        return;
      }
      const rail = findRail();
      if (!rail) return;
      const box = rail.tab.getBoundingClientRect();
      const size = Math.round(Math.min(Math.max(box.width, box.height, 36), 52));
      const item = document.createElement('div');
      item.id = 'wa-rail-lock-item';
      item.style.cssText = 'display:flex;justify-content:center;align-items:center;';
      const btn = document.createElement('button');
      btn.id = 'wa-rail-lock';
      btn.type = 'button';
      btn.innerHTML = LOCK_ICON;
      btn.style.cssText = 'width:' + size + 'px;height:' + size + 'px;display:flex;align-items:center;justify-content:center;' +
        'border:none;border-radius:50%;background:transparent;cursor:pointer;padding:0;transition:background-color 0.15s ease;';
      btn.style.color = iconColor(rail.tab) || '#aebac1';
      btn.onmouseenter = function() {
        btn.style.backgroundColor = document.body.classList.contains('dark') ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)';
      };
      btn.onmouseleave = function() { btn.style.backgroundColor = 'transparent'; };
      btn.onclick = function(e) {
        e.preventDefault();
        e.stopPropagation();
        window.lockAppNow();
      };
      item.appendChild(btn);
      if (rail.before) {
        rail.item.before(item);
        settle(item, btn, rail);
      } else {
        rail.item.after(item);
      }
      referenceTab = rail.tab;
      alignToRail(btn);
      window.syncRailLock();
    }

    setInterval(inject, 1500);
    document.addEventListener('DOMContentLoaded', inject);
  })();

  // --- 18c. Accounts: Rail Switcher & Shortcuts ---
  // Each account has its own window. A lettered button in WhatsApp's rail
  // shows which one this is and opens a quick switcher.
  (function() {
    if (window.waDeskAccounts) return;
    let state = null, loading = null, again = false;
    const listeners = new Set();
    const modKey = isMac ? 'Cmd' : 'Ctrl';

    function multiple() {
      return !!(state && state.supported && state.accounts.length > 1);
    }

    function current() {
      return state && state.accounts.find(function(account) { return account.label === state.current; });
    }

    function initial(name) {
      return (Array.from((name || '?').trim())[0] || '?').toUpperCase();
    }

    function dark() {
      return currentTheme === 'system'
        ? !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches)
        : currentTheme === 'dark';
    }

    function emit() {
      render();
      listeners.forEach(function(listener) {
        try { listener(state); } catch (err) { console.warn('Akun:', err); }
      });
    }

    // Coalesces bursts (unread counts can move several times a second).
    function refresh() {
      if (loading) { again = true; return loading; }
      loading = invokeBackend('list_accounts').then(function(next) {
        if (next) { state = next; emit(); }
        return state;
      }).finally(function() {
        loading = null;
        if (again) { again = false; refresh(); }
      });
      return loading;
    }

    function call(cmd, args) {
      return invokeBackend(cmd, args).finally(refresh);
    }

    window.__waDeskAccountsChanged = function() { refresh().catch(function() {}); };
    window.waDeskAccounts = {
      get state() { return state; },
      refresh: refresh,
      subscribe: function(listener) {
        listeners.add(listener);
        if (state) listener(state);
        return function() { listeners.delete(listener); };
      },
      open: function(id) { return call('open_account', { id: id }); },
      openAt: function(index) { return call('open_account_at', { index: index }); },
      showAll: function() { return call('show_all_accounts'); },
      add: function(name) { return call('add_account', { name: name }); },
      rename: function(id, name) { return call('rename_account', { id: id, name: name }); },
      move: function(id, offset) { return call('move_account', { id: id, offset: offset }); },
      remove: function(id) { return call('remove_account', { id: id }); },
      setOpenOnStart: function(enabled) { return call('set_open_on_start', { enabled: enabled }); },
    };

    function otherUnread() {
      return state.accounts.reduce(function(sum, account) {
        return account.label === state.current ? sum : sum + (account.unread || 0);
      }, 0);
    }

    // A lettered circle in WhatsApp's rail, right after its own tabs.
    function renderRail() {
      let item = document.getElementById('wa-rail-account-item');
      const account = multiple() && current();
      const lockItem = document.getElementById('wa-rail-lock-item');
      if (!account || !lockItem) { if (!account) { item?.remove(); closePopover(); } return; }
      if (!item) {
        item = document.createElement('div');
        item.id = 'wa-rail-account-item';
        item.style.cssText = 'display:flex;justify-content:center;align-items:center;padding:4px 0;';
        const btn = document.createElement('button');
        btn.id = 'wa-rail-account';
        btn.type = 'button';
        btn.setAttribute('aria-haspopup', 'menu');
        btn.style.cssText = 'position:relative;width:32px;height:32px;border-radius:50%;border:2px solid transparent;cursor:pointer;padding:0;' +
          'display:flex;align-items:center;justify-content:center;font:700 14px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#111b21;' +
          'transition:transform 0.12s ease,box-shadow 0.12s ease;';
        btn.innerHTML = '<span id="wa-rail-account-initial"></span>' +
          '<span id="wa-rail-account-unread" style="position:absolute;top:-5px;right:-7px;min-width:16px;height:16px;padding:0 4px;box-sizing:border-box;border-radius:8px;' +
          'background:#25d366;color:#111b21;font-size:10px;line-height:16px;font-weight:700;text-align:center;display:none;"></span>';
        btn.onmouseenter = function() { btn.style.transform = 'scale(1.06)'; };
        btn.onmouseleave = function() { btn.style.transform = ''; };
        btn.onclick = function(e) {
          e.preventDefault();
          e.stopPropagation();
          togglePopover(btn);
        };
        item.appendChild(btn);
      }
      // The lock module may move its item; keep the switcher right before it.
      if (item.nextElementSibling !== lockItem) lockItem.before(item);
      // The lock item may carry the space that pushes the bottom group down;
      // move it above the switcher so the two stay together.
      if (lockItem.style.marginTop) {
        item.style.marginTop = lockItem.style.marginTop;
        lockItem.style.marginTop = '';
      }
      const btn = item.firstElementChild;
      window.__waDeskAlignToRail?.(btn);
      btn.style.background = account.color;
      btn.style.boxShadow = '0 0 0 2px ' + (dark() ? '#111b21' : '#ffffff');
      btn.querySelector('#wa-rail-account-initial').textContent = initial(account.name);
      const unread = otherUnread();
      const badge = btn.querySelector('#wa-rail-account-unread');
      badge.style.display = unread ? 'block' : 'none';
      badge.textContent = unread > 99 ? '99+' : String(unread);
      const label = 'Akun: ' + account.name + '. Ganti akun (' + modKey + '+1…9)' +
        (unread ? '. ' + unread + ' pesan belum dibaca di akun lain' : '');
      btn.title = label;
      btn.setAttribute('aria-label', label);
    }

    let popover = null, popoverAnchor = null;
    function closePopover() {
      if (!popover) return;
      popover.remove();
      popover = null;
      popoverAnchor?.setAttribute('aria-expanded', 'false');
      document.removeEventListener('mousedown', onOutside, true);
      window.removeEventListener('keydown', onPopoverKey, true);
      window.removeEventListener('blur', closePopover);
    }
    function onOutside(e) {
      if (popover && !popover.contains(e.target) && !popoverAnchor?.contains(e.target)) closePopover();
    }
    function onPopoverKey(e) {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      closePopover();
      popoverAnchor?.focus();
    }

    function renderPopover() {
      if (!popover || !multiple()) return closePopover();
      const isDark = dark();
      const text = isDark ? '#e9edef' : '#111b21';
      const muted = isDark ? '#8696a0' : '#667781';
      const hover = isDark ? '#2a3942' : '#f0f2f5';
      popover.style.background = isDark ? '#233138' : '#ffffff';
      popover.style.color = text;
      popover.style.borderColor = isDark ? '#2a3942' : '#e9edef';
      popover.replaceChildren();

      const heading = document.createElement('div');
      heading.textContent = 'Akun WhatsApp';
      heading.style.cssText = 'padding:6px 10px 4px;font-size:11px;font-weight:600;letter-spacing:0.02em;color:' + muted + ';';
      popover.appendChild(heading);

      state.accounts.forEach(function(account, index) {
        const isCurrent = account.label === state.current;
        const row = document.createElement('button');
        row.type = 'button';
        row.setAttribute('role', 'menuitemradio');
        row.setAttribute('aria-checked', String(isCurrent));
        row.style.cssText = 'display:grid;grid-template-columns:22px minmax(0,1fr) auto auto;align-items:center;gap:8px;width:100%;padding:7px 10px;border:none;border-radius:6px;' +
          'background:transparent;color:inherit;font:inherit;font-size:13px;text-align:left;cursor:pointer;';
        row.onmouseenter = function() { row.style.background = hover; };
        row.onmouseleave = function() { row.style.background = 'transparent'; };
        row.onfocus = row.onmouseenter;
        row.onblur = row.onmouseleave;

        const dot = document.createElement('span');
        dot.textContent = initial(account.name);
        dot.style.cssText = 'width:22px;height:22px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;color:#111b21;background:' + account.color + ';' +
          (isCurrent ? 'box-shadow:0 0 0 2px ' + account.color + '66;' : '');
        const name = document.createElement('span');
        name.textContent = account.name;
        name.style.cssText = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' + (isCurrent ? 'font-weight:600;' : '');
        const info = document.createElement('span');
        if (isCurrent) {
          info.textContent = 'Jendela ini';
          info.style.cssText = 'font-size:10.5px;color:' + muted + ';';
        } else if (account.unread) {
          info.textContent = account.unread > 99 ? '99+' : String(account.unread);
          info.setAttribute('aria-label', account.unread + ' pesan belum dibaca');
          info.style.cssText = 'min-width:18px;height:18px;padding:0 5px;box-sizing:border-box;border-radius:9px;background:#25d366;color:#111b21;font-size:10.5px;font-weight:700;line-height:18px;text-align:center;';
        }
        const keys = document.createElement('kbd');
        keys.textContent = index < 9 ? (isMac ? '⌘' : 'Ctrl+') + (index + 1) : '';
        keys.style.cssText = 'font:11px ui-monospace,SFMono-Regular,Menlo,monospace;color:' + muted + ';';
        row.append(dot, name, info, keys);
        row.onclick = function() {
          closePopover();
          if (!isCurrent) window.waDeskAccounts.open(account.id).catch(function(err) { showFloatingToast(String(err)); });
        };
        popover.appendChild(row);
      });

      const divider = document.createElement('div');
      divider.style.cssText = 'height:1px;margin:4px 6px;background:' + (isDark ? '#2a3942' : '#e9edef') + ';';
      popover.appendChild(divider);
      [
        ['Tampilkan semua akun', function() { window.waDeskAccounts.showAll().catch(function(err) { showFloatingToast(String(err)); }); }],
        ['Kelola akun…', function() { window.showSettingsModal(true); }],
      ].forEach(function(action) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('role', 'menuitem');
        btn.textContent = action[0];
        btn.style.cssText = 'display:block;width:100%;padding:7px 10px;border:none;border-radius:6px;background:transparent;color:inherit;font:inherit;font-size:12.5px;text-align:left;cursor:pointer;';
        btn.onmouseenter = function() { btn.style.background = hover; };
        btn.onmouseleave = function() { btn.style.background = 'transparent'; };
        btn.onfocus = btn.onmouseenter;
        btn.onblur = btn.onmouseleave;
        btn.onclick = function() { closePopover(); action[1](); };
        popover.appendChild(btn);
      });
      place();
    }

    function place() {
      if (!popover || !popoverAnchor) return;
      const box = popoverAnchor.getBoundingClientRect();
      const height = popover.offsetHeight;
      popover.style.left = Math.round(box.right + 10) + 'px';
      popover.style.top = Math.round(Math.max(8, Math.min(box.top - 8, window.innerHeight - height - 8))) + 'px';
    }

    function togglePopover(anchor) {
      if (popover) return closePopover();
      popoverAnchor = anchor;
      popover = document.createElement('div');
      popover.id = 'wa-account-popover';
      popover.setAttribute('role', 'menu');
      popover.setAttribute('aria-label', 'Ganti akun WhatsApp');
      popover.style.cssText = 'position:fixed;z-index:9999998;width:260px;max-width:calc(100vw - 16px);max-height:calc(100vh - 16px);overflow-y:auto;box-sizing:border-box;padding:4px;' +
        'border:1px solid;border-radius:10px;box-shadow:0 12px 32px rgba(0,0,0,0.35);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;animation:waFadeIn 0.12s ease;';
      document.body.appendChild(popover);
      anchor.setAttribute('aria-expanded', 'true');
      renderPopover();
      popover.querySelector('[aria-checked="true"]')?.focus();
      document.addEventListener('mousedown', onOutside, true);
      window.addEventListener('keydown', onPopoverKey, true);
      window.addEventListener('blur', closePopover);
      refresh().catch(function() {});
    }

    function render() {
      renderRail();
      renderPopover();
    }

    // Cmd/Ctrl+1…9 opens the account at that place in the list. With one
    // account the keys stay with WhatsApp.
    window.addEventListener('keydown', function(e) {
      const mod = isMac ? e.metaKey : e.ctrlKey;
      const digit = /^Digit([1-9])$/.exec(e.code || '');
      if (!mod || e.shiftKey || e.altKey || !digit || !multiple()) return;
      e.preventDefault();
      window.waDeskAccounts.openAt(Number(digit[1]) - 1).catch(function(err) { showFloatingToast(String(err)); });
    });

    // The rail is rebuilt by WhatsApp and the lock item appears late, so
    // re-place the button regularly (cheap: no work when already in place).
    setInterval(function() { if (state) renderRail(); }, 1500);
    window.addEventListener('resize', place);
    document.addEventListener('DOMContentLoaded', render);

    (function load(attempt) {
      if (!window.__TAURI__?.core?.invoke && !window.__TAURI_INTERNALS__?.invoke) {
        if (attempt < 100) setTimeout(function() { load(attempt + 1); }, 50);
        return;
      }
      refresh().catch(function() {
        if (attempt < 100) setTimeout(function() { load(attempt + 1); }, 200);
      });
    })(0);
  })();

  // --- 18. Inject Settings Button into WhatsApp Header ---
  function injectHeaderButton() {
    if (document.getElementById('wa-rust-toolbar-btn')) return;
    var header = document.querySelector('#side header') || document.querySelector('header');
    if (!header) return;
    var wrap = header.querySelector('div:last-child') || header.querySelector('span:last-child') || header;
    if (!wrap) return;

    var btn = document.createElement('button');
    btn.id = 'wa-rust-toolbar-btn';
    btn.title = 'Pengaturan & Kontrol (' + (isMac ? 'Cmd' : 'Ctrl') + ' + ,)';
    btn.style.cssText = 'width:38px;height:38px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:transparent;border:none;color:#aebac1;cursor:pointer;margin:0 2px;transition:all 0.15s ease;';
    btn.innerHTML = ICONS.settings;

    btn.onmouseenter = function() {
      btn.style.backgroundColor = document.body.classList.contains('dark') ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';
      btn.style.color = document.body.classList.contains('dark') ? '#e9edef' : '#111b21';
    };
    btn.onmouseleave = function() {
      btn.style.backgroundColor = 'transparent';
      btn.style.color = '#aebac1';
    };
    btn.onclick = function(e) {
      e.stopPropagation();
      window.showSettingsModal();
    };
    wrap.appendChild(btn);
  }

  setInterval(injectHeaderButton, 2000);
  document.addEventListener('DOMContentLoaded', injectHeaderButton);
  window.addEventListener('load', injectHeaderButton);

  console.log('WhatsApp Desk (Rust + Tauri v2) Runtime Initialized.');
})();
