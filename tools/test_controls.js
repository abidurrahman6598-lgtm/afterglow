const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = []; p.on('pageerror', e => errors.push(e.message));
  await p.addInitScript(() => {
    localStorage.setItem('afterglow-seen-setup', '1');
    const art = c => { const k = document.createElement('canvas'); k.width = k.height = 32; const x = k.getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, 32, 32); return k.toDataURL(); };
    const st = { track: 0, prog: 30, at: Date.now(), playing: true, shuffle: false, repeat: 'off', vol: 60 };
    const tracks = [{ title: 'First Song', artist: 'Band A', uri: 'spotify:track:aaa', dur: 180, c: '#ff4d3d' }, { title: 'Second Song', artist: 'Band B', uri: 'spotify:track:bbb', dur: 200, c: '#3dffb0' }, { title: 'Third Song', artist: 'Band C', uri: 'spotify:track:ccc', dur: 210, c: '#8a5bff' }];
    window.__cmds = []; window.__lyr = [];
    const cur = () => tracks[st.track % 3];
    window.afterglow = {
      spotify: {
        status: async () => ({ loggedIn: true, needsReauth: false, clientId: 'c'.repeat(32) }),
        login: async () => ({ ok: true }), logout: async () => ({}),
        nowPlaying: async () => { const t = cur(); return { title: t.title, artist: t.artist, key: t.uri, uri: t.uri, prog: st.playing ? st.prog + (Date.now() - st.at) / 1000 : st.prog, dur: t.dur, playing: st.playing, art: art(t.c), metaOk: true, shuffle: st.shuffle, repeat: st.repeat, volume: st.vol, canVolume: true, device: { id: 'pc1', name: 'ABID', type: 'Computer' } }; },
        command: async c => {
          window.__cmds.push(c.action + (c.value !== undefined && c.value !== null ? '=' + c.value : ''));
          const sync = () => { st.prog = st.playing ? st.prog + (Date.now() - st.at) / 1000 : st.prog; st.at = Date.now(); };
          switch (c.action) {
            case 'pause': sync(); st.playing = false; return { ok: true };
            case 'play': sync(); st.playing = true; return { ok: true };
            case 'next': st.track++; st.prog = 0; st.at = Date.now(); return { ok: true };
            case 'prev': st.track = Math.max(0, st.track - 1); st.prog = 0; st.at = Date.now(); return { ok: true };
            case 'seek': st.prog = c.value / 1000; st.at = Date.now(); return { ok: true };
            case 'volume': st.vol = c.value; return { ok: true };
            case 'shuffle': st.shuffle = c.value; return { ok: true };
            case 'repeat': st.repeat = c.value; return { ok: true };
            case 'like': return { ok: true };
            case 'liked': return { liked: c.uri === 'spotify:track:bbb' };
            case 'devices': return { devices: [{ id: 'pc1', name: 'ABID', type: 'Computer', active: true }, { id: 'ph1', name: 'Phone', type: 'Smartphone', active: false }] };
            case 'transfer': return { ok: true };
            case 'queue': return { queue: [tracks[(st.track + 1) % 3], tracks[(st.track + 2) % 3]].map(t => ({ title: t.title, artist: t.artist, key: t.uri, uri: t.uri, dur: t.dur, art: art(t.c) })) };
          }
        }
      },
      lyrics: async q => { window.__lyr.push(q.title); return { syncedLyrics: '[00:00.50] ' + q.title + ' opening words\n[00:05.00] more lyric words here\n[00:40.00] later line', duration: q.dur }; },
      open: async () => ({}), toggleFullscreen: async () => ({}), setOnTop: async () => ({})
    };
  });
  await p.goto('file://' + path.resolve('app/index.html')); await p.waitForTimeout(1500);
  const S = () => p.evaluate(() => ({ title: document.getElementById('title').textContent, playIcon: document.querySelector('#play').getAttribute('aria-label'), like: document.getElementById('spLike').getAttribute('aria-pressed'), shuffle: document.getElementById('spShuffle').getAttribute('aria-pressed'), repeat: document.getElementById('spRepeat').title, vol: document.getElementById('spVol').value, device: document.getElementById('spDevice').textContent, t: document.getElementById('tNow').textContent, barShown: !document.getElementById('spBar').hidden }));
  const r = {}; r.start = await S();
  await p.mouse.move(600, 700);
  await p.click('#play'); await p.waitForTimeout(1200); r.afterPause = await S();
  await p.click('#play'); await p.click('#spShuffle'); await p.click('#spRepeat'); await p.click('#spRepeat');
  await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowUp'); await p.waitForTimeout(400);
  await p.click('#spLike'); await p.waitForTimeout(300);
  r.afterToggles = await S();
  await p.click('#next'); await p.waitForTimeout(1500); r.afterNext = await S();
  await p.evaluate(() => { const s = document.getElementById('seek'); s.value = 500; s.dispatchEvent(new Event('change')); }); await p.waitForTimeout(1200); r.afterSeek = await S();
  await p.keyboard.press('Control+ArrowRight'); await p.waitForTimeout(1500); r.afterCtrlNext = await S();
  await p.click('#spUp'); await p.waitForTimeout(800);
  r.upNext = await p.evaluate(() => ({ items: [...document.querySelectorAll('#upList li')].map(li => li.textContent), devices: [...document.querySelectorAll('#upDevice option')].map(o => o.textContent) }));
  await p.screenshot({ path: '/home/claude/shot_controls.png' });
  await p.selectOption('#upDevice', 'ph1'); await p.waitForTimeout(300);
  r.cmds = await p.evaluate(() => window.__cmds); r.lyricsFetched = await p.evaluate(() => window.__lyr); r.errors = errors;
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
