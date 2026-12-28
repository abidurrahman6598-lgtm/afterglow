// Renders every lyric style with a simulated song and saves a screenshot of each.
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 760 } });
  const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await p.addInitScript(() => {
    localStorage.setItem('afterglow-seen-setup', '1');
    const LRC = ['Lanterns rising over the water', 'Every light a little wish', 'Carry me across the river', 'Hold me close like this', 'Neon hearts and paper skies', 'We were brighter than the night', 'Sing it louder one more time', 'Till the morning steals the light'].map((l, i) => `[00:${String(2 + i * 4).padStart(2, '0')}.00] ${l}`).join('\n');
    const t0 = Date.now(); const noop = () => () => {};
    const art = (() => { const k = document.createElement('canvas'); k.width = k.height = 64; const x = k.getContext('2d'); const g = x.createLinearGradient(0, 0, 64, 64); g.addColorStop(0, '#ff4d8a'); g.addColorStop(1, '#7a3dff'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return k.toDataURL(); })();
    window.__start = t0;
    window.afterglow = {
      spotify: { status: async () => ({ loggedIn: true, clientId: 'c'.repeat(32) }), login: async () => ({}), logout: async () => ({}),
        nowPlaying: async () => ({ title: 'Paper Lanterns', artist: 'The Night Shift', key: 'spotify:track:pl', uri: 'spotify:track:pl', prog: 13 + ((Date.now() - window.__start) / 1000) % 18, dur: 200, playing: true, art, metaOk: true, volume: 50, canVolume: true, device: { id: 'x', name: 'ABID' } }),
        command: async c => c.action === 'queue' ? { queue: [] } : c.action === 'liked' ? { liked: false } : { ok: true } },
      lyrics: async () => ({ syncedLyrics: LRC, duration: 200 }), open: async () => ({}), toggleFullscreen: async () => ({}), setOnTop: async () => ({}), version: async () => '1.3.0',
      desktop: { get: async () => ({}), set: async x => x, onChanged: noop }, sendFx() {}, sendLyric() {}, sendNowPlaying() {}, onRemote: noop, remote() {}, onFx: noop, onLyric: noop,
      discord: { get: async () => ({}), set: async x => x, onState: noop }, card: { save: async () => ({}) },
      update: { check: async () => ({ configured: false }), install: async () => ({}), onAvailable: noop, onProgress: noop }
    };
  });
  await p.goto('file://' + path.resolve('app/index.html')); await p.waitForTimeout(2500);
  const opts = await p.evaluate(() => [...document.querySelectorAll('#styleSel option')].map(o => o.value));
  const groups = await p.evaluate(() => [...document.querySelectorAll('#styleSel optgroup')].map(g => g.label + ':' + g.children.length));
  for (const id of opts) {
    await p.selectOption('#styleSel', id); await p.mouse.move(10, 10); await p.waitForTimeout(1400);
    await p.screenshot({ path: `/home/claude/styleshots/${String(opts.indexOf(id)).padStart(2, '0')}-${id}.png` });
  }
  // arrow buttons + keyboard stepping + mix checkbox
  await p.selectOption('#styleSel', 'orbit'); await p.click('#stNext'); const afterNext = await p.evaluate(() => document.getElementById('styleSel').value);
  await p.keyboard.press(','); const afterKey = await p.evaluate(() => document.getElementById('styleSel').value);
  console.log(JSON.stringify({ count: opts.length, groups, afterNext, afterKey, errors: [...new Set(errors)] }, null, 1));
  await b.close();
})();
