// Loads app/index.html in Chromium with a fake window.afterglow, to check the Spotify setup,
// playback following and lyrics flow without real Spotify.
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/fonts\.g|ERR_|net::/.test(m.text())) errors.push(m.text()); });
  await p.addInitScript(() => {
    const art = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#2ec8ff'; x.fillRect(0, 0, 64, 64); return c.toDataURL(); });
    let logged = false; window.__calls = [];
    const t0 = Date.now();
    window.afterglow = {
      spotify: {
        status: async () => ({ loggedIn: logged, clientId: '', redirect: 'http://127.0.0.1:43821/callback' }),
        login: async id => { window.__calls.push('login:' + id); logged = true; return { ok: true }; },
        logout: async () => { logged = false; return { ok: true }; },
        nowPlaying: async () => ({ title: 'Test Song (feat. Someone)', artist: 'Test Artist', key: 'spotify:track:abc', prog: 9 + (Date.now() - t0) / 1000, dur: 200, playing: true, art: art(), metaOk: true })
      },
      lyrics: async q => { window.__calls.push('lyrics:' + q.title + '|' + q.artist + '|' + q.dur); return { syncedLyrics: '[00:08.00] first test line here\n[00:12.00] second line of words\n[00:16.00] third line', duration: 200 }; },
      open: async () => ({}), toggleFullscreen: async () => ({}), setOnTop: async () => ({})
    };
  });
  await p.goto('file://' + path.resolve('app/index.html'));
  await p.waitForTimeout(800);
  const setupShown = await p.evaluate(() => !document.getElementById('alongSheet').hidden && !document.getElementById('spSetup').hidden);
  await p.screenshot({ path: '/home/claude/shot_setup.png' });
  await p.evaluate(() => { document.getElementById('spotConnect').click(); });
  await p.waitForTimeout(300);
  const needId = await p.evaluate(() => document.getElementById('spotMsg').textContent);
  await p.fill('#clientId', '0123456789abcdef0123456789abcdef');
  await p.evaluate(() => document.getElementById('spotConnect').click());
  await p.waitForTimeout(2500);
  const state = await p.evaluate(() => ({ title: document.getElementById('spotTitle').textContent, sub: document.getElementById('spotSub').textContent, lyr: document.getElementById('lyrStatus').textContent, calls: window.__calls, setupHidden: document.getElementById('spSetup').hidden }));
  await p.evaluate(() => document.getElementById('alClose').click());
  await p.waitForTimeout(1200);
  await p.screenshot({ path: '/home/claude/shot_playing.png' });
  console.log(JSON.stringify({ setupShown, needId, state, errors }, null, 1));
  await b.close();
})();
