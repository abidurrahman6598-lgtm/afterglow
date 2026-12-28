const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = []; p.on('pageerror', e => errors.push(e.message));
  await p.addInitScript(() => {
    localStorage.setItem('afterglow-seen-setup', '1'); localStorage.setItem('afterglow-autolyr', '0');
    const t0 = Date.now(); window.__card = null; window.__np = [];
    const art = (() => { const k = document.createElement('canvas'); k.width = k.height = 64; const x = k.getContext('2d'); const g = x.createLinearGradient(0, 0, 64, 64); g.addColorStop(0, '#2ec8ff'); g.addColorStop(1, '#8a5bff'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return k.toDataURL(); })();
    const noop = () => () => {};
    window.afterglow = {
      spotify: { status: async () => ({ loggedIn: true, clientId: 'c'.repeat(32) }), login: async () => ({}), logout: async () => ({}),
        nowPlaying: async () => ({ title: 'Paper Lanterns', artist: 'The Night Shift', key: 'spotify:track:pl', uri: 'spotify:track:pl', prog: 5 + (Date.now() - t0) / 1000, dur: 200, playing: true, art, metaOk: true, volume: 50, canVolume: true, device: { id: 'x', name: 'ABID' } }),
        command: async c => c.action === 'queue' ? { queue: [] } : c.action === 'liked' ? { liked: false } : { ok: true } },
      lyrics: async () => null, open: async () => ({}), toggleFullscreen: async () => ({}), setOnTop: async () => ({}), version: async () => '1.2.0',
      desktop: { get: async () => ({ screenGlow: false, mini: false, tray: true, startup: false, hotkeys: true }), set: async x => x, onChanged: noop },
      sendFx() {}, sendLyric() {}, sendNowPlaying(d) { window.__np.push(d.title + '|' + d.line); }, onRemote: noop, remote() {}, onFx: noop, onLyric: noop,
      discord: { get: async () => ({ on: false, id: '' }), set: async x => x, onState: noop },
      card: { save: async (data, name) => { window.__card = { data, name }; return { saved: true, copied: true, path: 'C:/x.png' }; }, show: async () => ({}) },
      update: { check: async () => ({ configured: false }), install: async () => ({}), onAvailable: noop, onProgress: noop }
    };
  });
  await p.goto('file://' + path.resolve('app/index.html')); await p.waitForTimeout(1500);
  // tap-to-time: paste plain lyrics, start, tap three lines
  await p.evaluate(() => document.getElementById('lyrBtn').click());
  await p.fill('#lyricsText', 'first line of the song\nsecond line goes here\nthird and final line');
  await p.click('#tapStart'); await p.waitForTimeout(300);
  const tapShown = await p.evaluate(() => ({ panel: !document.getElementById('tapPanel').hidden, line: document.getElementById('tapLine').textContent, count: document.getElementById('tapCount').textContent }));
  for (let i = 0; i < 3; i++) { await p.waitForTimeout(700); await p.keyboard.press('Space'); }
  await p.waitForTimeout(900);
  const afterTap = await p.evaluate(() => ({ sheetHidden: document.getElementById('lyricsSheet').hidden, saved: JSON.parse(localStorage.getItem('afterglow-trk:spotify:track:pl') || '{}').lyrics }));
  await p.waitForTimeout(1500);
  await p.keyboard.press('c'); await p.waitForTimeout(600);
  const card = await p.evaluate(() => window.__card && { name: window.__card.name, len: window.__card.data.length });
  const data = await p.evaluate(() => window.__card && window.__card.data);
  if (data) fs.writeFileSync('/home/claude/card.png', Buffer.from(data.split(',')[1], 'base64'));
  const np = await p.evaluate(() => window.__np.slice(-3));
  console.log(JSON.stringify({ tapShown, afterTap, card, np, errors }, null, 1));
  await b.close();
})();
