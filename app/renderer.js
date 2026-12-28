(() => {
  const $ = id => document.getElementById(id);
  const cvs = $('stage'), ctx = cvs.getContext('2d');
  const audio = $('audio');

  // ---------- settings ----------
  const COLORS = ['#ff2d8a', '#ff4d3d', '#ffb02e', '#3dffb0', '#2ec8ff', '#8a5bff', '#ffffff'];
  const BASE_MODES = [['player', 'Player'], ['lyrics', 'Lyrics'], ['constellation', 'Constellation'], ['strip', 'Strip'], ['fisheye', 'Fisheye'],
    ['code', 'Codestyle'], ['branches', 'Branches'], ['web', 'Web'], ['spectrum', 'Spectrum']];
  // The extra styles live in styles.js. They read the song and helpers through this object, only while drawing.
  const STYLE_ENV = {
    get ctx() { return ctx; }, get W() { return W; }, get H() { return H; },
    track: () => track, lyrVer: () => lyrVer, art: () => $('art'),
    lineIndexAt: t => lineIndexAt(t), visCount: (l, t) => visCount(l, t), lineFade: (l, t) => lineFade(l, t),
    rng: s => rng(s), hexA: (h, a) => hexA(h, a), glowColor: () => glowColor(), FF: () => FF(), MONO: '"JetBrains Mono", ui-monospace, Menlo, monospace',
    fsScale: () => fsScale(), stageH: () => stageH(), midY: () => midY(), star: (x, y, r, c, g) => star(x, y, r, c, g), noLyrics: () => noLyrics()
  };
  const EXTRA = window.AfterglowStyles ? window.AfterglowStyles(STYLE_ENV) : { list: [], draw: {} };
  const MODES = BASE_MODES.concat(EXTRA.list);
  const CANVAS_STYLES = MODES.map(m => m[0]).filter(id => id !== 'player' && id !== 'lyrics');
  const defaults = { mode: 'constellation', color: '#ff2d8a', autoColor: true, font: 'Figtree', edgeOn: true, notchOn: true, intensity: 70, react: 65, dustOn: true, tagOn: true, wsize: 100, sysAudio: true, styleMix: false };
  let S = { ...defaults };
  try { Object.assign(S, JSON.parse(localStorage.getItem('afterglow') || '{}')); } catch (e) {}
  if (!MODES.some(m => m[0] === S.mode)) S.mode = 'constellation';
  const save = () => { try { localStorage.setItem('afterglow', JSON.stringify(S)); } catch (e) {} };
  let artColor = null;
  const glowColor = () => (S.autoColor && artColor) ? artColor : S.color;
  const FF = () => `"${S.font}", "Helvetica Neue", Arial, sans-serif`;
  const MONO = '"JetBrains Mono", ui-monospace, Menlo, monospace';

  // ---------- demo content (original lyrics) ----------
  const DEMO_LRC = `[00:00.50] Streetlights hum a quiet tune
[00:04.20] I keep the window open wide
[00:08.00] Every echo sounds like you
[00:11.80] Painted pink across the night
[00:15.60] Hold the static, hold the glow
[00:19.40] Let the city carry on
[00:23.20] We were bridges made of light
[00:27.00] Burning slow until the dawn
[00:30.80] Say my name above the noise
[00:34.60] Draw the lines between the stars
[00:38.40] Every road leads back to you
[00:42.20] No matter where the morning starts`;
  const DEMO_LEN = 46;

  // ---------- state ----------
  let source = 'demo';            // 'demo' | 'file' | 'along'
  const queue = []; let qi = -1; let uid = 0;
  const along = { bpm: 110, len: 210 };
  let track = { title: 'Neon Hours', artist: 'Demo track', raw: DEMO_LRC, lines: [] };
  let lyrVer = 0;

  // ---------- lyrics parsing ----------
  const isTimed = txt => /\[\d+:\d+(?:\.\d+)?\]/.test(txt || '');
  function parseLyrics(text, duration) {
    const out = []; const rx = /\[(\d+):(\d+(?:\.\d+)?)\]/g; const timed = isTimed(text);
    for (const raw of (text || '').split(/\r?\n/)) {
      const stamps = [...raw.matchAll(rx)];
      const words = raw.replace(rx, '').replace(/<\d+:\d+(?:\.\d+)?>/g, '').trim();
      if (timed) { for (const m of stamps) if (words) out.push({ t: (+m[1]) * 60 + parseFloat(m[2]), text: words }); }
      else if (words && !/^\[[a-z]+:/i.test(raw)) out.push({ t: null, text: words });
    }
    if (timed) return finish(out.sort((a, b) => a.t - b.t), duration);
    const n = out.length; if (!n) return [];
    const len = duration && isFinite(duration) ? duration : n * 4;
    const start = len * 0.06, span = len * 0.88;
    out.forEach((l, i) => l.t = start + span * i / n);
    return finish(out, duration);
  }
  function finish(lines, duration) {
    lines.forEach((l, i) => {
      const next = lines[i + 1] ? lines[i + 1].t : (duration && isFinite(duration) ? duration : l.t + 5);
      l.gap = next - l.t;
      l.d = Math.max(0.8, Math.min(l.gap, 9));
      l.words = l.text.split(/\s+/).filter(Boolean);
      const w = l.words.map(x => 0.6 + Math.min(x.length, 10) * 0.08);
      const tot = w.reduce((a, b) => a + b, 0) || 1; let acc = 0;
      l.wt = w.map(v => { const s = l.t + l.d * 0.82 * acc / tot; acc += v; return s; });
    });
    return lines;
  }
  function setLyrics(text) {
    track.raw = text || '';
    track.lines = parseLyrics(track.raw, duration());
    lyrVer++; layoutCache.clear(); stripCache = null; lastKLine = lastMini = -2;
  }

  // ---------- clock ----------
  const clk = { base: 9.4, start: performance.now(), playing: true };
  const clockNow = () => clk.playing ? clk.base + (performance.now() - clk.start) / 1000 : clk.base;
  const spot = { on: false, mcp: null, key: null, progress: 0, at: 0, playing: false, dur: 0, bpm: 110, offset: 0, timer: null, busy: false };
  function now() {
    if (source === 'file') return audio.currentTime || 0;
    if (source === 'spotify') { const t = spot.progress + (spot.playing ? (performance.now() - spot.at) / 1000 : 0) + spot.offset; return clamp(t, 0, spot.dur || 1e6); }
    if (source === 'demo') return clockNow() % DEMO_LEN;
    const t = clockNow();
    if (t >= along.len && clk.playing) { clk.base = along.len; clk.playing = false; syncPlayIcon(); }
    return Math.min(t, along.len);
  }
  function duration() { return source === 'file' ? (audio.duration || 0) : source === 'spotify' ? spot.dur : source === 'demo' ? DEMO_LEN : along.len; }
  function isPlaying() { return source === 'file' ? !audio.paused : source === 'spotify' ? spot.playing : clk.playing; }
  function togglePlay() {
    if (source === 'spotify') { spotCmd(spot.playing ? 'pause' : 'play'); return; }
    if (source === 'file') { ensureAudioGraph(); audio.paused ? audio.play().catch(() => {}) : audio.pause(); }
    else if (clk.playing) { clk.base = clockNow(); clk.playing = false; }
    else { if (source === 'along' && clk.base >= along.len) clk.base = 0; clk.start = performance.now(); clk.playing = true; }
    syncPlayIcon(); poke();
  }
  function seekTo(t) {
    if (source === 'spotify') { spotSeek(t); return; }
    t = Math.max(0, Math.min(Math.max(0, duration() - 0.05), t));
    if (source === 'file') audio.currentTime = t; else { clk.base = t; clk.start = performance.now(); }
  }
  function nudge(d) {
    if (source === 'file') return;
    if (source === 'spotify') { spot.offset = Math.round((spot.offset + d) * 10) / 10; saveTrackData(spot.key, { offset: spot.offset }); toast(`Lyrics offset ${spot.offset > 0 ? '+' : ''}${spot.offset}s`); return; }
    clk.base += d; toast(`Lyrics ${d > 0 ? 'ahead' : 'back'} ${Math.abs(d)}s`); }
  const PLAY = 'M7 4v16l13-8z', PAUSE = 'M6 4h4v16H6zm8 0h4v16h-4z';
  function syncPlayIcon() {
    const p = isPlaying();
    document.querySelectorAll('.pi').forEach(el => el.setAttribute('d', p ? PAUSE : PLAY));
    $('play').setAttribute('aria-label', p ? 'Pause' : 'Play'); $('play2').setAttribute('aria-label', p ? 'Pause' : 'Play');
  }

  // ---------- audio analysis ----------
  let actx, analyser, freq;
  function ensureAudioGraph() {
    if (actx) { if (actx.state === 'suspended') actx.resume(); return; }
    try {
      actx = new (window.AudioContext || window.webkitAudioContext)();
      const src = actx.createMediaElementSource(audio);
      analyser = actx.createAnalyser(); analyser.fftSize = 1024; analyser.smoothingTimeConstant = 0.72;
      src.connect(analyser); analyser.connect(actx.destination);
      freq = new Uint8Array(analyser.frequencyBinCount);
    } catch (e) { actx = null; }
  }
  const SPEC_N = 48; const spec = new Float32Array(SPEC_N);
  let level = 0, avgBass = 0.3;
  function readLevel(t, time) {
    let raw;
    const an = (source === 'file' && analyser && !audio.paused) ? analyser : (sys.on && sys.analyser && source !== 'file' ? sys.analyser : null);
    const fbuf = an === analyser ? freq : sys.freq;
    if (an) {
      an.getByteFrequencyData(fbuf);
      let b = 0; for (let i = 1; i < 10; i++) b += fbuf[i]; b /= 9 * 255;
      let m = 0; for (let i = 10; i < 80; i++) m += fbuf[i]; m /= 70 * 255;
      avgBass += (b - avgBass) * 0.02;
      raw = Math.min(1, 0.25 + Math.max(0, b - avgBass * 0.92) * 3.2 + m * 0.5);
      for (let i = 0; i < SPEC_N; i++) {
        const lo = Math.floor(Math.pow(i / SPEC_N, 1.8) * 300) + 1, hi = Math.floor(Math.pow((i + 1) / SPEC_N, 1.8) * 300) + 2;
        let s = 0; for (let j = lo; j < hi; j++) s += fbuf[j]; s /= (hi - lo) * 255;
        spec[i] += (s - spec[i]) * 0.5;
      }
    } else if (source !== 'file' && isPlaying()) {
      const bpm = source === 'along' ? along.bpm : source === 'spotify' ? spot.bpm : 120;
      const beat = (t * bpm / 60) % 1;
      const kick = Math.pow(Math.max(0, 1 - beat * 3.2), 2);
      raw = 0.28 + kick * 0.72 + Math.sin(t * 0.7) * 0.05;
      for (let i = 0; i < SPEC_N; i++) {
        const n = 0.5 + 0.5 * Math.sin(time * 3.1 + i * 1.7) * Math.sin(time * 1.3 + i * 0.9);
        const v = 0.1 + kick * 0.7 * Math.exp(-i / 12) + n * 0.32 * (1 - i / SPEC_N * 0.6);
        spec[i] += (v - spec[i]) * 0.35;
      }
    } else { raw = 0.3; for (let i = 0; i < SPEC_N; i++) spec[i] *= 0.92; }
    level += (raw - level) * (raw > level ? 0.45 : 0.08);
    return level;
  }

  // ---------- canvas basics ----------
  let W = 0, H = 0, DPR = 1;
  function resize() { DPR = Math.min(2, window.devicePixelRatio || 1); W = innerWidth; H = innerHeight; cvs.width = W * DPR; cvs.height = H * DPR; layoutCache.clear(); stripCache = null; }
  addEventListener('resize', resize);
  function hexA(hex, a) { const h = hex.replace('#', ''); const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; }
  function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const stageH = () => H - (W < 600 ? 150 : 130) - (source === 'spotify' ? 40 : 0); // area above the dock
  const midY = () => stageH() * 0.52;

  function framePath(inset, r, notch) {
    const x0 = inset, y0 = inset, x1 = W - inset, y1 = H - inset, cx = W / 2; const p = new Path2D();
    p.moveTo(x0 + r, y0);
    if (notch) {
      const nw = Math.min(200, W * 0.24), nd = Math.min(26, H * 0.035), nr = 9;
      p.lineTo(cx - nw / 2 - nr, y0); p.quadraticCurveTo(cx - nw / 2, y0, cx - nw / 2, y0 + nr);
      p.lineTo(cx - nw / 2, y0 + nd - nr); p.quadraticCurveTo(cx - nw / 2, y0 + nd, cx - nw / 2 + nr, y0 + nd);
      p.lineTo(cx + nw / 2 - nr, y0 + nd); p.quadraticCurveTo(cx + nw / 2, y0 + nd, cx + nw / 2, y0 + nd - nr);
      p.lineTo(cx + nw / 2, y0 + nr); p.quadraticCurveTo(cx + nw / 2, y0, cx + nw / 2 + nr, y0);
    }
    p.lineTo(x1 - r, y0); p.quadraticCurveTo(x1, y0, x1, y0 + r); p.lineTo(x1, y1 - r); p.quadraticCurveTo(x1, y1, x1 - r, y1);
    p.lineTo(x0 + r, y1); p.quadraticCurveTo(x0, y1, x0, y1 - r); p.lineTo(x0, y0 + r); p.quadraticCurveTo(x0, y0, x0 + r, y0);
    return p;
  }
  function drawEdge(lv, time) {
    if (!S.edgeOn) return;
    const col = glowColor(); const k = S.intensity / 100, react = S.react / 100;
    const e = k * ((1 - react) * 0.75 + react * lv * 1.15);
    const path = framePath(2, 16, S.notchOn);
    let stroke = col;
    if (ctx.createConicGradient) {
      const g = ctx.createConicGradient(time * 0.25, W / 2, H / 2); const stops = 8;
      for (let i = 0; i <= stops; i++) { const k2 = i % stops; g.addColorStop(i / stops, hexA(col, Math.min(1, 0.55 + 0.45 * Math.sin(k2 * 1.9 + time * 0.6 + Math.sin(k2 * 3.1))))); }
      stroke = g;
    }
    ctx.save(); ctx.lineJoin = 'round'; ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = stroke; ctx.shadowColor = col;
    ctx.globalAlpha = Math.min(1, 0.25 + e * 0.6); ctx.lineWidth = 10 + e * 26; ctx.shadowBlur = 50 + e * 70; ctx.stroke(path);
    ctx.globalAlpha = Math.min(1, 0.45 + e * 0.6); ctx.lineWidth = 3 + e * 4; ctx.shadowBlur = 16 + e * 22; ctx.stroke(path);
    ctx.globalAlpha = Math.min(1, 0.3 + e * 0.5); ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1; ctx.shadowBlur = 8; ctx.stroke(path);
    ctx.restore();
  }
  const dust = Array.from({ length: 140 }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 1.1 + 0.2, p: Math.random() * 6.28, s: 0.4 + Math.random() * 1.2 }));
  function drawDust(time, lv) {
    if (!S.dustOn) return;
    for (const d of dust) {
      ctx.fillStyle = `rgba(255,235,245,${0.08 + 0.18 * (0.5 + 0.5 * Math.sin(time * d.s + d.p)) + lv * 0.05})`;
      ctx.beginPath(); ctx.arc(d.x * W, d.y * H, d.r, 0, 6.283); ctx.fill();
    }
  }

  // ---------- shared lyric helpers ----------
  function lineIndexAt(t) { const L = track.lines; let lo = -1; for (let i = 0; i < L.length; i++) { if (L[i].t <= t) lo = i; else break; } return lo; }
  const visCount = (line, t) => line.wt.filter(s => s <= t).length;
  function lineFade(line, t) { const end = line.t + line.d; return t > end ? Math.max(0, 1 - (t - end) / 1.5) : 1; }
  function noLyrics() {
    ctx.save(); ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(246,238,243,0.45)'; ctx.font = `500 15px ${FF()}`;
    ctx.fillText(source === 'spotify' && spot.hidden && spot.key === 'hidden' ? 'Spotify is hiding this song\u2019s name. Type it in the Spotify panel to get its lyrics.' : source === 'spotify' ? 'No lyrics saved for \u201c' + track.title + '\u201d yet. Tap Lyrics to add them once.' : source === 'file' ? 'No lyrics for this song yet. Tap Lyrics to add them.' : 'Add lyrics to see them here.', W / 2, midY());
    ctx.restore();
  }
  function star(x, y, r, col, glow) { ctx.shadowColor = col; ctx.shadowBlur = glow; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill(); }
  function label(text, x, y, newest, fs, col, align = 'center') {
    const size = (newest ? 17 : 12) * fs;
    ctx.font = `${newest ? 700 : 500} ${size}px ${FF()}`; ctx.textAlign = align;
    ctx.shadowBlur = newest ? 14 : 0; ctx.shadowColor = col;
    ctx.fillStyle = newest ? col : 'rgba(246,238,243,0.62)';
    ctx.fillText(text, x, y);
  }
  const fsScale = () => S.wsize / 100 * (W < 600 ? 0.85 : 1);
  function drawSongTag() {
    if (!S.tagOn) return;
    ctx.save(); ctx.font = `500 11px ${MONO}`; ctx.fillStyle = 'rgba(246,238,243,0.4)'; ctx.textAlign = 'left';
    const txt = (track.title + (track.artist ? '  ·  ' + track.artist : '')).toUpperCase();
    ctx.fillText(txt.length > 48 ? txt.slice(0, 47) + '…' : txt, 30, 52);
    ctx.restore();
  }

  // ---------- view: constellation ----------
  const layoutCache = new Map();
  function constLayout(li, n) {
    const key = 'c' + li + ':' + n; if (layoutCache.has(key)) return layoutCache.get(key);
    const r = rng(li * 9973 + 17); const pts = []; let prevY = 0.5; const narrow = W < 600; const xSpan = narrow ? 0.7 : 0.62;
    for (let i = 0; i < n; i++) {
      const x = (1 - xSpan) / 2 + xSpan * (n === 1 ? 0.5 : i / (n - 1)) + (r() - 0.5) * 0.05;
      let y = 0.5 + (r() - 0.5) * (narrow ? 0.3 : 0.38);
      if (Math.abs(y - prevY) < 0.07) y += (y > prevY ? 1 : -1) * 0.08;
      y = clamp(y, 0.26, 0.74); prevY = y; pts.push({ x, y, side: r() < 0.5 ? -1 : 1 });
    }
    const extra = []; for (let i = 2; i < n; i++) if (r() < 0.38) extra.push([i - 2, i]); for (let i = 3; i < n; i++) if (r() < 0.15) extra.push([i - 3, i]);
    const res = { pts, extra }; layoutCache.set(key, res); return res;
  }
  function drawConstellation(t, lv) {
    const L = track.lines; if (!L.length) return noLyrics(); const li = lineIndexAt(t); if (li < 0) return;
    const col = glowColor(), fs = fsScale(), SH = stageH(); const age = t - L[li].t;
    const draws = []; if (li > 0 && age < 1.6) draws.push({ idx: li - 1, a: (1 - age / 1.6) * 0.5, all: true, drift: age });
    draws.push({ idx: li, a: lineFade(L[li], t), all: false, drift: 0 });
    for (const dr of draws) {
      const line = L[dr.idx]; const n = line.words.length; const { pts, extra } = constLayout(dr.idx, n);
      const vis = dr.all ? n : visCount(line, t); if (!vis) continue;
      const P = pts.map(p => ({ x: p.x * W, y: p.y * SH - dr.drift * 14 }));
      ctx.save(); ctx.globalAlpha = dr.a; ctx.lineWidth = 1.1; ctx.strokeStyle = hexA(col, 0.75); ctx.shadowColor = col; ctx.shadowBlur = 6;
      for (let i = 1; i < vis; i++) { const pr = dr.all ? 1 : Math.min(1, (t - line.wt[i]) / 0.35); const a = P[i - 1], b = P[i]; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x + (b.x - a.x) * pr, a.y + (b.y - a.y) * pr); ctx.stroke(); }
      ctx.strokeStyle = hexA(col, 0.32); ctx.setLineDash([3, 4]);
      for (const [i, j] of extra) if (j < vis) { ctx.beginPath(); ctx.moveTo(P[i].x, P[i].y); ctx.lineTo(P[j].x, P[j].y); ctx.stroke(); }
      ctx.setLineDash([]);
      for (let i = 0; i < vis; i++) {
        const newest = !dr.all && i === vis - 1; const born = dr.all ? 9 : t - line.wt[i]; const pop = Math.min(1, born / 0.25); const p = P[i];
        ctx.fillStyle = newest ? '#fff' : hexA(col, 0.95); star(p.x, p.y, (newest ? 3.6 + lv * 2.2 : 2.4) * (0.4 + 0.6 * pop), col, newest ? 18 + lv * 22 : 8);
        if (newest) { ctx.fillStyle = hexA(col, 0.35 * (1 - Math.min(1, born))); star(p.x, p.y, 6 + born * 26, col, 0); }
        const size = (newest ? 17 : 12) * fs; const dy = pts[i].side < 0 ? -12 - size * 0.3 : 16 + size * 0.8;
        ctx.globalAlpha = dr.a * pop; label(line.words[i], p.x, p.y + dy, newest, fs, col); ctx.globalAlpha = dr.a;
      }
      ctx.restore();
    }
  }

  // ---------- view: strip ----------
  let stripCache = null, stripCam = null;
  function stripData(sz) {
    const key = lyrVer + '|' + S.font + '|' + sz;
    if (stripCache && stripCache.key === key) return stripCache;
    ctx.save(); ctx.font = `600 ${sz}px ${FF()}`;
    const gap = sz * 0.32; const words = []; let x = 0;
    track.lines.forEach((line, li) => line.words.forEach((w, i) => {
      if (i === 0 && words.length) x += gap * 2.4;
      const wd = ctx.measureText(w).width; words.push({ w, t: line.wt[i], li, first: i === 0, x, wd }); x += wd + gap;
    }));
    ctx.restore(); stripCache = { key, words, gap }; return stripCache;
  }
  function drawStrip(t, lv) {
    if (!track.lines.length) return noLyrics();
    const col = glowColor(); const sz = Math.round(40 * fsScale() * (W < 600 ? 0.85 : 1)); const { words, gap } = stripData(sz);
    let g = -1; for (let i = 0; i < words.length; i++) { if (words[i].t <= t) g = i; else break; }
    const target = g < 0 ? -W * 0.2 : words[g].x + words[g].wd / 2;
    if (stripCam === null || Math.abs(target - stripCam) > W * 3) stripCam = target;
    stripCam += (target - stripCam) * 0.12;
    const y = midY(), ox = W / 2 - stripCam;
    ctx.save();
    const hl = ctx.createLinearGradient(0, 0, W, 0); hl.addColorStop(0, hexA(col, 0)); hl.addColorStop(0.5, hexA(col, 0.35)); hl.addColorStop(1, hexA(col, 0));
    ctx.fillStyle = hl; ctx.fillRect(0, y + sz * 0.45, W, 1);
    ctx.font = `600 ${sz}px ${FF()}`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    for (let i = Math.max(0, g - 40); i < Math.min(words.length, g + 40); i++) {
      const w = words[i]; const x = ox + w.x; if (x > W + 50 || x + w.wd < -50) continue;
      const edge = 1 - Math.pow(Math.abs((x + w.wd / 2) - W / 2) / (W / 2), 2.2);
      const a = Math.max(0, edge);
      if (w.first && i > 0) { ctx.shadowBlur = 0; ctx.globalAlpha = 1; ctx.fillStyle = hexA(col, 0.6 * a); ctx.beginPath(); ctx.arc(x - gap * 1.7, y - sz * 0.3, 2.5, 0, 6.283); ctx.fill(); }
      if (i === g) { ctx.shadowColor = col; ctx.shadowBlur = 18 + lv * 20; ctx.fillStyle = col; ctx.globalAlpha = a; }
      else { ctx.shadowBlur = 0; ctx.fillStyle = '#f6eef3'; ctx.globalAlpha = a * (i < g ? 0.55 : 0.2); }
      ctx.fillText(w.w, x, y);
    }
    ctx.globalAlpha = 1; ctx.shadowBlur = 0;
    const li = lineIndexAt(t), nxt = track.lines[li + 1];
    if (nxt) { ctx.font = `500 13px ${FF()}`; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(246,238,243,0.35)'; ctx.fillText('next: ' + nxt.text, W / 2, y + sz * 1.6); }
    ctx.restore();
  }

  // ---------- view: fisheye ----------
  let fishCam = 0;
  function drawFisheye(t, lv) {
    const L = track.lines; if (!L.length) return noLyrics();
    const col = glowColor(); const li = lineIndexAt(t); const target = Math.max(li, -0.6);
    fishCam += (target - fishCam) * 0.09; if (Math.abs(target - fishCam) > 20) fishCam = target;
    const base = 22 * fsScale(), cy = midY(), SH = stageH();
    ctx.save(); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    for (let j = Math.max(0, Math.floor(fishCam) - 5); j < Math.min(L.length, Math.ceil(fishCam) + 6); j++) {
      const d = j - fishCam; const y = cy + SH * 0.44 * Math.tanh(d * 0.3);
      const sc = 0.62 + 0.9 * Math.exp(-d * d / 0.8); const a = Math.max(0, 1 - Math.abs(d) / 4.6);
      let size = base * sc; ctx.font = `${j === li ? 700 : 600} ${size}px ${FF()}`;
      let wd = ctx.measureText(L[j].text).width; const maxW = W * 0.86;
      if (wd > maxW) { size *= maxW / wd; ctx.font = `${j === li ? 700 : 600} ${size}px ${FF()}`; wd = ctx.measureText(L[j].text).width; }
      let x = (W - wd) / 2;
      if (j === li) {
        const vis = visCount(L[j], t); const space = ctx.measureText(' ').width;
        L[j].words.forEach((w, i) => {
          const isNow = i === vis - 1; ctx.shadowColor = col; ctx.shadowBlur = isNow ? 16 + lv * 18 : 0;
          ctx.fillStyle = i < vis - 1 ? '#f6eef3' : isNow ? col : 'rgba(246,238,243,0.3)';
          ctx.fillText(w, x, y); x += ctx.measureText(w).width + space;
        });
        ctx.shadowBlur = 0;
      } else { ctx.fillStyle = `rgba(246,238,243,${(j < li ? 0.4 : 0.28) * a})`; ctx.fillText(L[j].text, x, y); }
    }
    ctx.restore();
  }

  // ---------- view: codestyle ----------
  function drawCode(t, lv) {
    const L = track.lines; const col = glowColor(); const sc = fsScale() * (W < 600 ? 0.9 : 1);
    const pw = Math.min(840, W - 32), ph = Math.min(540, stageH() - 70); const x0 = (W - pw) / 2, y0 = Math.max(60, (stageH() - ph) / 2 + 10);
    ctx.save();
    ctx.fillStyle = 'rgba(14,9,16,0.88)'; ctx.strokeStyle = 'rgba(255,214,236,0.14)'; ctx.lineWidth = 1;
    ctx.shadowColor = hexA(col, 0.4); ctx.shadowBlur = 30 + lv * 20;
    ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x0, y0, pw, ph, 12); else ctx.rect(x0, y0, pw, ph); ctx.fill(); ctx.shadowBlur = 0; ctx.stroke();
    ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x0 + 18 + i * 18, y0 + 17, 5, 0, 6.283); ctx.fill(); });
    const slug = (track.title || 'track').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 28) || 'track';
    ctx.font = `500 12px ${MONO}`; ctx.fillStyle = 'rgba(246,238,243,0.5)'; ctx.textAlign = 'center'; ctx.fillText(slug + '.lyrics.js', x0 + pw / 2, y0 + 21);
    ctx.fillStyle = 'rgba(255,214,236,0.08)'; ctx.fillRect(x0, y0 + 34, pw, 1);
    const fsz = 14 * sc, lh = 24 * sc; const top = y0 + 50; const rowsMax = Math.max(3, Math.floor((ph - 62) / lh));
    ctx.font = `${fsz}px ${MONO}`; const cw = ctx.measureText('M').width; const gx = x0 + 14, tx = x0 + 22 + cw * 4;
    if (!L.length) { ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(246,238,243,0.4)'; ctx.fillText('// no lyrics loaded yet', tx, top + lh * 0.7); ctx.restore(); return; }
    const li = lineIndexAt(t); const rows = [];
    rows.push({ kind: 'c', text: `// ${track.title}${track.artist ? ' by ' + track.artist : ''}` });
    for (let i = 0; i <= li; i++) {
      if (i > 0 && L[i - 1].gap > 7) rows.push({ kind: 'c', text: `// ${fmt(L[i - 1].t + L[i - 1].d)} instrumental` });
      rows.push({ kind: 'l', i });
    }
    if (li < 0) rows.push({ kind: 'c', text: `// starts at ${fmt(L[0].t)}` });
    const shown = rows.slice(-rowsMax); const startNum = rows.length - shown.length + 1;
    ctx.save(); ctx.beginPath(); ctx.rect(x0, y0 + 35, pw, ph - 36); ctx.clip();
    ctx.textBaseline = 'alphabetic';
    shown.forEach((r, k) => {
      const y = top + k * lh + lh * 0.7; const cur = r.kind === 'l' && r.i === li;
      if (cur) { ctx.fillStyle = hexA(col, 0.09); ctx.fillRect(x0 + 1, y - lh * 0.72, pw - 2, lh); }
      ctx.font = `${fsz}px ${MONO}`;
      ctx.fillStyle = cur ? 'rgba(246,238,243,0.8)' : 'rgba(246,238,243,0.25)'; ctx.textAlign = 'right'; ctx.fillText(String(startNum + k), gx + cw * 3, y); ctx.textAlign = 'left';
      if (r.kind === 'c') { ctx.fillStyle = 'rgba(167,148,159,0.6)'; ctx.font = `italic ${fsz}px ${MONO}`; ctx.fillText(r.text, tx, y); return; }
      const line = L[r.i]; let x = tx;
      const seg = (s, c) => { ctx.fillStyle = c; ctx.fillText(s, x, y); x += ctx.measureText(s).width; };
      seg('sing', col); seg('(', 'rgba(246,238,243,0.5)'); seg(String(r.i + 1).padStart(2, '0'), '#ffb86b'); seg(', "', 'rgba(246,238,243,0.5)');
      let txt = line.text;
      if (cur) { const p = clamp((t - line.t) / (line.d * 0.85), 0, 1); txt = txt.slice(0, Math.round(txt.length * p)); }
      txt.split(/(\s+)/).forEach(w => { const long = w.length > 6; seg(w, long ? '#9ee6ff' : cur ? '#f6eef3' : 'rgba(246,238,243,0.7)'); });
      if (cur) {
        if ((performance.now() / 500 | 0) % 2 === 0) { ctx.fillStyle = col; ctx.fillRect(x + 1, y - fsz * 0.85, cw * 0.55, fsz * 1.05); }
        if (txt.length === line.text.length) seg('");', 'rgba(246,238,243,0.5)');
      } else seg('");', 'rgba(246,238,243,0.5)');
    });
    ctx.restore(); ctx.restore();
  }

  // ---------- view: branches ----------
  function branchLayout(k, n) {
    const key = 'b' + k + ':' + n; if (layoutCache.has(key)) return layoutCache.get(key);
    const r = rng(k * 7919 + 3); const SH = stageH(); const rootX = W / 2, rootY = SH * 0.9;
    let a = -Math.PI / 2 + ((k % 5) - 2) * 0.3 + (r() - 0.5) * 0.2; let x = rootX, y = rootY;
    const seg = (SH * 0.72) / (n + 0.5); const pts = [], twigs = [];
    for (let i = 0; i < n; i++) {
      a += (r() - 0.5) * 0.9; a = a * 0.82 + (-Math.PI / 2) * 0.18;
      const len = seg * (0.8 + r() * 0.4); const px = x, py = y;
      x = clamp(x + Math.cos(a) * len * (W < 600 ? 0.7 : 1.15), W * 0.1, W * 0.9); y = Math.max(SH * 0.12, y + Math.sin(a) * len);
      pts.push({ x, y, px, py, side: x >= W / 2 ? 1 : -1 });
      if (r() < 0.65) { const ta = a + (r() < 0.5 ? -1 : 1) * (0.7 + r() * 0.5); const tl = len * (0.3 + r() * 0.25); twigs.push({ i, x2: x + Math.cos(ta) * tl, y2: y + Math.sin(ta) * tl }); }
    }
    const res = { pts, twigs }; layoutCache.set(key, res); return res;
  }
  function drawBranches(t, lv) {
    const L = track.lines; if (!L.length) return noLyrics();
    const col = glowColor(), fs = fsScale(); const li = lineIndexAt(t);
    const rootX = W / 2, rootY = stageH() * 0.9;
    ctx.save(); ctx.strokeStyle = hexA(col, 0.8); ctx.shadowColor = col; ctx.shadowBlur = 10 + lv * 10; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(rootX, H); ctx.lineTo(rootX, rootY); ctx.stroke(); ctx.restore();
    if (li < 0) return;
    for (let k = Math.max(0, li - 2); k <= li; k++) {
      const line = L[k]; const n = line.words.length; const { pts, twigs } = branchLayout(k, n); const all = k < li;
      const vis = all ? n : visCount(line, t); const A = all ? (k === li - 1 ? 0.3 : 0.14) : lineFade(line, t);
      ctx.save(); ctx.globalAlpha = A; ctx.lineCap = 'round'; ctx.shadowColor = col;
      for (let i = 0; i < vis; i++) {
        const p = pts[i]; const g = all ? 1 : clamp((t - line.wt[i]) / 0.4, 0, 1);
        ctx.strokeStyle = hexA(col, 0.85); ctx.lineWidth = Math.max(0.8, 2.6 - i * 0.25); ctx.shadowBlur = 8;
        ctx.beginPath(); ctx.moveTo(p.px, p.py); ctx.lineTo(p.px + (p.x - p.px) * g, p.py + (p.y - p.py) * g); ctx.stroke();
      }
      for (const tw of twigs) if (tw.i < vis) {
        const p = pts[tw.i]; const g = all ? 1 : clamp((t - line.wt[tw.i] - 0.3) / 0.5, 0, 1); if (!g) continue;
        ctx.strokeStyle = hexA(col, 0.45); ctx.lineWidth = 0.9; ctx.shadowBlur = 0;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + (tw.x2 - p.x) * g, p.y + (tw.y2 - p.y) * g); ctx.stroke();
        ctx.fillStyle = hexA(col, 0.7 * g); ctx.beginPath(); ctx.arc(tw.x2, tw.y2, 1.8, 0, 6.283); ctx.fill();
      }
      for (let i = 0; i < vis; i++) {
        const p = pts[i]; const newest = !all && i === vis - 1; const born = all ? 9 : t - line.wt[i]; if (born < 0.3) continue;
        ctx.fillStyle = newest ? '#fff' : hexA(col, 0.95); star(p.x, p.y, newest ? 3.4 + lv * 2 : 2.2, col, newest ? 16 + lv * 18 : 6);
        label(line.words[i], p.x + p.side * 10, p.y + 4, newest, fs, col, p.side > 0 ? 'left' : 'right');
      }
      ctx.restore();
    }
  }

  // ---------- view: web ----------
  function drawWeb(t, lv, time) {
    const L = track.lines; const col = glowColor(), fs = fsScale();
    const cx = W / 2, cy = midY(), R = Math.min(W * 0.36, stageH() * 0.4); const rot = time * 0.03;
    ctx.save(); ctx.strokeStyle = hexA(col, 0.09); ctx.lineWidth = 1; const spokes = 12;
    for (let s = 0; s < spokes; s++) { const a = rot + s * 6.283 / spokes; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * R * 1.08, cy + Math.sin(a) * R * 1.08); ctx.stroke(); }
    for (let ring = 1; ring <= 5; ring++) {
      const rr = R * ring / 5 * (1 + (ring === 5 ? lv * 0.03 : 0)); ctx.beginPath();
      for (let s = 0; s <= spokes; s++) { const a = rot + s * 6.283 / spokes; const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr; s ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.stroke();
    }
    ctx.fillStyle = '#fff'; star(cx, cy, 4 + lv * 5, col, 20 + lv * 25); ctx.restore();
    if (!L.length) return noLyrics(); const li = lineIndexAt(t); if (li < 0) return;
    const age = t - L[li].t; const draws = [];
    if (li > 0 && age < 1.4) draws.push({ idx: li - 1, a: (1 - age / 1.4) * 0.45, all: true });
    draws.push({ idx: li, a: lineFade(L[li], t), all: false });
    for (const dr of draws) {
      const line = L[dr.idx]; const n = line.words.length; const r = rng(dr.idx * 4421 + 9); const off = r() * 6.283;
      const P = line.words.map((_, i) => { const a = off + i * 6.283 / Math.max(n, 5) + (r() - 0.5) * 0.25 + rot; const rr = R * (0.5 + r() * 0.45); return { x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr, a }; });
      const vis = dr.all ? n : visCount(line, t); if (!vis) continue;
      ctx.save(); ctx.globalAlpha = dr.a; ctx.shadowColor = col;
      for (let i = 0; i < vis; i++) {
        const g = dr.all ? 1 : clamp((t - line.wt[i]) / 0.35, 0, 1); const p = P[i];
        ctx.strokeStyle = hexA(col, 0.3); ctx.lineWidth = 1; ctx.shadowBlur = 0; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + (p.x - cx) * g, cy + (p.y - cy) * g); ctx.stroke();
        if (i > 0) { const q = P[i - 1]; ctx.strokeStyle = hexA(col, 0.85); ctx.lineWidth = 1.2; ctx.shadowBlur = 6; ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x + (p.x - q.x) * g, q.y + (p.y - q.y) * g); ctx.stroke(); }
      }
      for (let i = 0; i < vis; i++) {
        const p = P[i]; const newest = !dr.all && i === vis - 1;
        ctx.fillStyle = newest ? '#fff' : hexA(col, 0.95); star(p.x, p.y, newest ? 3.6 + lv * 2 : 2.3, col, newest ? 16 + lv * 18 : 6);
        const right = Math.cos(p.a) >= 0; label(line.words[i], p.x + Math.cos(p.a) * 12, p.y + Math.sin(p.a) * 12 + 4, newest, fs, col, right ? 'left' : 'right');
      }
      ctx.restore();
    }
  }

  // ---------- view: spectrum ----------
  let spin = 0;
  function drawSpectrum(t, lv) {
    const col = glowColor(); const cx = W / 2; const SH = stageH(); const Ra = Math.min(W, SH) * 0.16; const cy = SH * 0.42;
    if (isPlaying()) spin += 0.004;
    ctx.save(); ctx.shadowColor = col; ctx.lineCap = 'round';
    const N = SPEC_N * 2;
    for (let i = 0; i < N; i++) {
      const k = i < SPEC_N ? i : N - 1 - i; const v = spec[k];
      const a = -Math.PI / 2 + (i + 0.5) * 6.283 / N; const len = 4 + v * Ra * 1.1;
      const r0 = Ra + 10; ctx.strokeStyle = hexA(col, 0.45 + Math.min(v, 1) * 0.55); ctx.lineWidth = Math.max(2, Ra * 0.04); ctx.shadowBlur = 6 + v * 14;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * (r0 + len), cy + Math.sin(a) * (r0 + len)); ctx.stroke();
    }
    const rr = Ra * (1 + lv * 0.03);
    ctx.shadowBlur = 30 + lv * 30; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(cx, cy, rr, 0, 6.283); ctx.fill();
    const img = $('art');
    if (img.complete && img.naturalWidth) {
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, rr, 0, 6.283); ctx.clip(); ctx.translate(cx, cy); ctx.rotate(spin);
      ctx.drawImage(img, -rr, -rr, rr * 2, rr * 2); ctx.restore();
      ctx.shadowBlur = 0; ctx.fillStyle = '#050307'; ctx.beginPath(); ctx.arc(cx, cy, Ra * 0.08, 0, 6.283); ctx.fill();
    }
    ctx.restore();
    const L = track.lines; const li = lineIndexAt(t); const y = cy + Ra * 2.3 + 24;
    ctx.save(); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    if (li >= 0 && L.length) {
      let size = 24 * fsScale(); ctx.font = `700 ${size}px ${FF()}`; let wd = ctx.measureText(L[li].text).width;
      if (wd > W * 0.88) { size *= W * 0.88 / wd; ctx.font = `700 ${size}px ${FF()}`; wd = ctx.measureText(L[li].text).width; }
      let x = (W - wd) / 2; const vis = visCount(L[li], t); const sp = ctx.measureText(' ').width; const A = lineFade(L[li], t);
      L[li].words.forEach((w, i) => { const isNow = i === vis - 1; ctx.globalAlpha = A; ctx.shadowColor = col; ctx.shadowBlur = isNow ? 14 : 0; ctx.fillStyle = i < vis - 1 ? '#f6eef3' : isNow ? col : 'rgba(246,238,243,0.3)'; ctx.fillText(w, x, y); x += ctx.measureText(w).width + sp; });
      ctx.globalAlpha = 1; ctx.shadowBlur = 0;
      if (L[li + 1]) { ctx.textAlign = 'center'; ctx.font = `500 14px ${FF()}`; ctx.fillStyle = 'rgba(246,238,243,0.35)'; ctx.fillText(L[li + 1].text, W / 2, y + size + 8); }
    } else { ctx.textAlign = 'center'; ctx.font = `600 16px ${FF()}`; ctx.fillStyle = 'rgba(246,238,243,0.6)'; ctx.fillText(track.title, W / 2, y); }
    ctx.restore();
  }

  // ---------- DOM views ----------
  let mode = S.mode;
  // Styles are picked from a dropdown, grouped; the arrows (or , and .) step through them.
  function renderModes() {
    const sel = $('styleSel'); sel.innerHTML = '';
    const groups = [['Basics', BASE_MODES.slice(0, 2)], ['Classic', BASE_MODES.slice(2)], ['New', EXTRA.list]];
    for (const [label, items] of groups) {
      if (!items.length) continue;
      const og = document.createElement('optgroup'); og.label = label;
      items.forEach(([id, name]) => { const o = document.createElement('option'); o.value = id; o.textContent = name; og.appendChild(o); });
      sel.appendChild(og);
    }
    sel.onchange = () => setMode(sel.value);
  }
  function setMode(m) {
    if (!MODES.some(x => x[0] === m)) m = 'constellation';
    mode = S.mode = m; save();
    $('styleSel').value = m;
    $('player').hidden = m !== 'player'; $('karaoke').hidden = m !== 'lyrics'; lastKLine = lastMini = -2;
  }
  function stepMode(d) {
    const ids = MODES.map(x => x[0]); const i = ids.indexOf(mode);
    setMode(ids[(i + d + ids.length) % ids.length]);
    toast(MODES.find(x => x[0] === mode)[1]);
  }
  $('stPrev').onclick = () => stepMode(-1);
  $('stNext').onclick = () => stepMode(1);
  $('styleMix').checked = !!S.styleMix;
  $('styleMix').onchange = () => { S.styleMix = $('styleMix').checked; save(); if (S.styleMix) toast('A new style for every song'); };
  let mixTitle = null;
  function mixStyles() {
    if (!S.styleMix || source === 'demo') { mixTitle = track.title; return; }
    if (track.title === mixTitle) return;
    mixTitle = track.title;
    const pool = CANVAS_STYLES.filter(id => id !== mode);
    setMode(pool[Math.floor(Math.random() * pool.length)]);
  }
  let lastKLine = -2;
  function updateKaraoke(t) {
    const L = track.lines; const li = lineIndexAt(t);
    if (li !== lastKLine) {
      lastKLine = li;
      $('kPrev').textContent = li > 0 ? L[li - 1].text : ''; $('kNext').textContent = L[li + 1] ? L[li + 1].text : '';
      const cur = $('kCur'); cur.innerHTML = '';
      if (li >= 0) L[li].words.forEach((w, i) => { const s = document.createElement('span'); s.textContent = w + (i < L[li].words.length - 1 ? ' ' : ''); cur.appendChild(s); });
      else cur.textContent = L.length ? '♪' : (source === 'file' ? 'No lyrics for this song yet' : 'Add lyrics to see them here');
    }
    if (li >= 0) { const vis = visCount(L[li], t); const spans = $('kCur').children; for (let i = 0; i < spans.length; i++) spans[i].className = i < vis - 1 ? 'on' : i === vis - 1 ? 'now' : ''; }
  }
  let lastMini = -2;
  function updateMini(t) { const li = lineIndexAt(t); if (li !== lastMini) { lastMini = li; $('miniLyric').textContent = li >= 0 ? track.lines[li].text : ''; } }

  const fmt = s => { s = Math.max(0, s || 0); return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };
  let seeking = false;
  $('seek').addEventListener('input', () => { seeking = true; $('tNow').textContent = fmt($('seek').value / 1000 * duration()); });
  $('seek').addEventListener('change', () => { seekTo($('seek').value / 1000 * duration()); seeking = false; });

  // ---------- main loop ----------
  function frame(ms) {
    const t = now(); const time = ms / 1000; const lv = readLevel(t, time); lastLv = lv; lastFrameAt = performance.now();
    mixStyles();
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = '#050307'; ctx.fillRect(0, 0, W, H);
    const g = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.7);
    g.addColorStop(0, hexA(glowColor(), 0.05 + lv * 0.05)); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    drawDust(time, lv);
    try {
      switch (mode) {
        case 'constellation': drawConstellation(t, lv); break;
        case 'strip': drawStrip(t, lv); break;
        case 'fisheye': drawFisheye(t, lv); break;
        case 'code': drawCode(t, lv); break;
        case 'branches': drawBranches(t, lv); break;
        case 'web': drawWeb(t, lv, time); break;
        case 'spectrum': drawSpectrum(t, lv); break;
        default: { const f = EXTRA.draw[mode]; if (f) f(t, lv, time); }
      }
    } catch (e) { console.error(e); }
    if (!['player', 'lyrics', 'code', 'cinema'].includes(mode)) drawSongTag();
    drawEdge(lv, time);
    if (mode === 'lyrics') updateKaraoke(t);
    if (mode === 'player') updateMini(t);
    if (!seeking) { const d = duration(); $('seek').value = d ? Math.round(t / d * 1000) : 0; $('tNow').textContent = fmt(t); $('tLen').textContent = fmt(d); }
    requestAnimationFrame(frame);
  }

  // ---------- colour ----------
  function renderSwatches() {
    const box = $('swatches'); box.innerHTML = '';
    COLORS.forEach(c => {
      const b = document.createElement('button'); b.className = 'sw'; b.style.background = c; b.setAttribute('aria-label', 'Colour ' + c);
      b.setAttribute('aria-pressed', !(S.autoColor && artColor) && S.color.toLowerCase() === c);
      b.onclick = () => { S.color = c; S.autoColor = false; $('autoColor').checked = false; applyColor(); };
      box.appendChild(b);
    });
    const pick = document.createElement('input'); pick.type = 'color'; pick.id = 'customColor'; pick.value = S.color; pick.setAttribute('aria-label', 'Custom colour');
    pick.oninput = () => { S.color = pick.value; S.autoColor = false; $('autoColor').checked = false; applyColor(); };
    box.appendChild(pick);
  }
  function applyColor() { document.documentElement.style.setProperty('--glow', glowColor()); renderSwatches(); save(); }
  function colorFromImage(img) {
    try {
      const c = document.createElement('canvas'); c.width = c.height = 40; const x = c.getContext('2d'); x.drawImage(img, 0, 0, 40, 40);
      const d = x.getImageData(0, 0, 40, 40).data; const buckets = {}; let best = null, bestScore = -1;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2]; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); const sat = mx ? (mx - mn) / mx : 0;
        if (mx < 70 || sat < 0.35) continue;
        const k = (r >> 5) + ',' + (g >> 5) + ',' + (b >> 5); const bk = buckets[k] || (buckets[k] = { n: 0, r: 0, g: 0, b: 0, s: 0 });
        bk.n++; bk.r += r; bk.g += g; bk.b += b; bk.s += sat * mx / 255;
      }
      for (const k in buckets) { const bk = buckets[k]; const sc = bk.n * (bk.s / bk.n) ** 2; if (sc > bestScore) { bestScore = sc; best = bk; } }
      if (!best) return null;
      const r = best.r / best.n, g = best.g / best.n, b = best.b / best.n; const boost = 255 / Math.max(r, g, b);
      return '#' + [r, g, b].map(v => Math.round(Math.min(255, v * boost)).toString(16).padStart(2, '0')).join('');
    } catch (e) { return null; }
  }

  // ---------- art ----------
  function makeArt(title) {
    const c = document.createElement('canvas'); c.width = c.height = 480; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 480, 480); g.addColorStop(0, '#1a0614'); g.addColorStop(1, '#05030a'); x.fillStyle = g; x.fillRect(0, 0, 480, 480);
    const r = rng([...title].reduce((a, ch) => a + ch.charCodeAt(0), 7) * 131);
    for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(255,220,240,${r() * 0.6})`; x.beginPath(); x.arc(r() * 480, r() * 480, r() * 1.8, 0, 6.28); x.fill(); }
    x.strokeStyle = '#ff2d8a'; x.shadowColor = '#ff2d8a'; x.shadowBlur = 24; x.lineWidth = 3;
    const pts = Array.from({ length: 6 }, (_, i) => [70 + i * 68, 180 + r() * 140]);
    x.beginPath(); pts.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.stroke();
    x.fillStyle = '#fff'; pts.forEach(([a, b]) => { x.beginPath(); x.arc(a, b, 6, 0, 6.28); x.fill(); });
    x.shadowBlur = 0; x.fillStyle = '#f6eef3'; x.font = '700 30px Figtree, Arial, sans-serif';
    const tt = title.toUpperCase(); x.fillText(tt.length > 22 ? tt.slice(0, 21) + '…' : tt, 36, 440);
    return c.toDataURL('image/png');
  }
  const thumbCache = {};
  const artFor = title => thumbCache[title] || (thumbCache[title] = makeArt(title));
  function setArt(url, real) {
    const img = $('art'); img.onload = () => { artColor = real ? colorFromImage(img) : null; applyColor(); };
    img.src = url; $('halo').style.backgroundImage = `url("${url}")`;
  }
  const escapeHtml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function showMeta() { $('title').textContent = track.title; $('artist').textContent = track.artist || ''; updateSrcTag(); }
  function updateSrcTag() {
    const el = $('srcTag');
    if (source === 'demo') el.innerHTML = '<b>DEMO</b> · add songs or play along';
    else if (source === 'along') el.innerHTML = '<b>PLAY ALONG</b> · [ ] to nudge';
    else if (source === 'spotify') el.innerHTML = spot.key ? `<span class="live-dot"></span><b>SPOTIFY</b> · ${spot.playing ? 'live' : 'paused'}` : '<span class="live-dot"></span><b>SPOTIFY</b> · nothing playing';
    else el.innerHTML = queue.length > 1 ? `<b>${qi + 1}/${queue.length}</b> · ${escapeHtml(track.title)}` : '';
    $('alongBtn').classList.toggle('on', source === 'along' || source === 'spotify');
    const sp = source === 'spotify'; if ($('spBar').hidden === sp) { $('spBar').hidden = !sp; document.body.classList.toggle('sp', sp); layoutCache.clear(); }
  }

  // ---------- songs / queue ----------
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => t.hidden = true, 2800); }
  const baseName = n => n.replace(/\.[^.]+$/, '').toLowerCase().trim();
  const isAudio = f => f.type.startsWith('audio/') || /\.(mp3|m4a|aac|wav|ogg|oga|flac|opus|webm)$/i.test(f.name);
  async function addFiles(list) {
    const files = [...list];
    const songs = files.filter(isAudio), lrcs = files.filter(f => /\.(lrc|txt)$/i.test(f.name)), imgs = files.filter(f => f.type.startsWith('image/'));
    const items = songs.map(f => {
      const base = f.name.replace(/\.[^.]+$/, ''); const parts = base.split(' - ');
      return { id: ++uid, file: f, url: null, key: baseName(f.name), title: (parts.length > 1 ? parts.slice(1).join(' - ') : base).trim(), artist: parts.length > 1 ? parts[0].trim() : '', art: null, lyrics: '', lyrSrc: '' };
    });
    queue.push(...items);
    const lrcTexts = await Promise.all(lrcs.map(f => f.text().then(text => ({ key: baseName(f.name), text })).catch(() => null)));
    for (const l of lrcTexts.filter(Boolean)) {
      const it = queue.find(q => q.key === l.key) || (items.length === 1 ? items[0] : null) || (!items.length && source === 'file' ? queue[qi] : null);
      if (it) { it.lyrics = l.text; it.lyrSrc = 'lrc'; if (queue[qi] === it && source === 'file') setLyrics(l.text); }
    }
    items.forEach(readTags);
    if (imgs.length) { const url = URL.createObjectURL(imgs[0]); if (source === 'file' && queue[qi]) queue[qi].art = url; setArt(url, true); }
    if (items.length) { toast(items.length === 1 ? `Added “${items[0].title}”` : `Added ${items.length} songs`); if (source !== 'file') playItem(queue.indexOf(items[0])); }
    else if (lrcs.length && !imgs.length) toast('Lyrics added');
    renderQueue(); updateSrcTag();
  }
  function readTags(it) {
    if (!window.jsmediatags) return;
    jsmediatags.read(it.file, {
      onSuccess: ({ tags }) => {
        if (tags.title) it.title = tags.title; if (tags.artist) it.artist = tags.artist;
        if (tags.picture) { try { it.art = URL.createObjectURL(new Blob([new Uint8Array(tags.picture.data)], { type: tags.picture.format })); } catch (e) {} }
        const ly = tags.lyrics && (typeof tags.lyrics === 'string' ? tags.lyrics : tags.lyrics.lyrics);
        if (!it.lyrics && typeof ly === 'string' && ly.trim()) { it.lyrics = ly; it.lyrSrc = 'tag'; }
        if (queue[qi] === it && source === 'file') {
          track.title = it.title; track.artist = it.artist; showMeta();
          if (it.art) setArt(it.art, true);
          if (it.lyrSrc === 'tag' && track.raw !== it.lyrics) { setLyrics(it.lyrics); toast('Lyrics loaded from the song file'); }
        }
        renderQueue();
      },
      onError: () => {}
    });
  }
  function playItem(i) {
    const it = queue[i]; if (!it) return;
    if (spot.on) stopSpotify(true);
    qi = i; source = 'file'; clk.playing = false;
    if (!it.url) it.url = URL.createObjectURL(it.file);
    audio.src = it.url;
    track = { title: it.title, artist: it.artist, raw: '', lines: [] };
    setArt(it.art || artFor(it.title), !!it.art); showMeta(); setLyrics(it.lyrics);
    ensureAudioGraph(); audio.play().catch(() => {}); syncPlayIcon(); renderQueue();
    if (!it.lyrics) setTimeout(() => { if (queue[qi] === it && !it.lyrics) toast('No lyrics in this file. Tap Lyrics to add them.'); }, 1800);
  }
  function renderQueue() {
    const ul = $('queueList'); ul.innerHTML = '';
    if (!queue.length) { const li = document.createElement('li'); li.className = 'empty'; li.style.display = 'block'; li.style.cursor = 'default'; li.textContent = 'No songs yet. Add files or drop them anywhere on the page.'; ul.appendChild(li); return; }
    queue.forEach((it, i) => {
      const li = document.createElement('li'); if (i === qi && source === 'file') li.className = 'cur';
      const img = document.createElement('img'); img.alt = ''; img.src = it.art || artFor(it.title);
      const tx = document.createElement('div'); tx.className = 'qt'; const b = document.createElement('b'); b.textContent = it.title; const s = document.createElement('span'); s.textContent = it.artist || 'Unknown artist'; tx.append(b, s);
      const right = document.createElement('div'); right.style.display = 'flex'; right.style.alignItems = 'center'; right.style.gap = '4px';
      const badge = document.createElement('span'); badge.className = 'badge' + (isTimed(it.lyrics) ? ' sync' : '');
      badge.textContent = !it.lyrics ? 'no lyrics' : isTimed(it.lyrics) ? 'synced' : 'lyrics';
      const x = document.createElement('button'); x.className = 'xbtn'; x.textContent = '×'; x.setAttribute('aria-label', 'Remove ' + it.title);
      x.onclick = e => { e.stopPropagation(); removeItem(i); };
      right.append(badge, x); li.append(img, tx, right);
      li.onclick = () => playItem(i); li.tabIndex = 0; li.onkeydown = e => { if (e.key === 'Enter') playItem(i); };
      ul.appendChild(li);
    });
  }
  function removeItem(i) {
    const wasCur = i === qi && source === 'file'; queue.splice(i, 1);
    if (wasCur) { audio.pause(); if (queue.length) playItem(Math.min(i, queue.length - 1)); else startDemo(); }
    else if (i < qi) qi--;
    renderQueue(); updateSrcTag();
  }
  function next() { if (source === 'spotify') { spotCmd('next'); return; } if (source === 'file' && queue.length > 1) playItem((qi + 1) % queue.length); else seekTo(0); }
  function prev() { if (source === 'spotify') { spotCmd('prev'); return; } if (now() > 3 || source !== 'file' || qi <= 0) seekTo(0); else playItem(qi - 1); }
  audio.addEventListener('ended', () => { if (qi < queue.length - 1) playItem(qi + 1); else syncPlayIcon(); });
  audio.addEventListener('loadedmetadata', () => { if (source === 'file' && track.raw && !isTimed(track.raw)) setLyrics(track.raw); });
  audio.addEventListener('play', () => { syncPlayIcon(); wake(); }); audio.addEventListener('pause', syncPlayIcon);

  function startDemo() {
    source = 'demo'; qi = -1; audio.pause();
    track = { title: 'Neon Hours', artist: 'Demo track', raw: '', lines: [] };
    clk.base = 9.4; clk.start = performance.now(); clk.playing = true;
    setArt(artFor('Neon Hours'), false); showMeta(); setLyrics(DEMO_LRC); syncPlayIcon(); renderQueue();
  }

  // ---------- play along ----------
  function parseLen(s) { const m = String(s).trim().match(/^(\d+):(\d{1,2})$/); if (m) return +m[1] * 60 + +m[2]; const n = parseFloat(s); return isFinite(n) && n > 0 ? n : 210; }
  function updateFindLink() {
    const q = [$('alTitle').value, $('alArtist').value].map(s => s.trim()).filter(Boolean).join(' ');
    $('findLrc').href = q ? 'https://www.google.com/search?q=' + encodeURIComponent(q + ' lrc synced lyrics') : 'https://lrclib.net/';
  }
  ['alTitle', 'alArtist'].forEach(id => $(id).addEventListener('input', updateFindLink));
  $('alStart').onclick = () => {
    const title = $('alTitle').value.trim() || 'Untitled song'; const artist = $('alArtist').value.trim();
    along.bpm = clamp(+$('alBpm').value || 110, 40, 220); along.len = parseLen($('alLen').value);
    const lyr = $('alLyrics').value;
    if (isTimed(lyr)) { const last = parseLyrics(lyr, 0).slice(-1)[0]; if (last && last.t + 4 > along.len) { along.len = Math.ceil(last.t + 6); $('alLen').value = fmt(along.len); } }
    if (source === 'file') audio.pause();
    if (spot.on) stopSpotify(true);
    source = 'along'; track = { title, artist, raw: '', lines: [] };
    setArt(artFor(title), false); showMeta(); setLyrics(lyr);
    clk.base = 0; clk.start = performance.now(); clk.playing = true; syncPlayIcon(); renderQueue();
    $('alongSheet').hidden = true; toast(lyr.trim() ? 'Started. Nudge with [ and ] if the lyrics drift.' : 'Started. Add lyrics any time with the Lyrics button.');
    try { localStorage.setItem('afterglow-along', JSON.stringify({ title, artist, bpm: along.bpm, len: $('alLen').value, lyrics: lyr })); } catch (e) {}
  };
  try { const a = JSON.parse(localStorage.getItem('afterglow-along') || 'null'); if (a) { $('alTitle').value = a.title || ''; $('alArtist').value = a.artist || ''; $('alBpm').value = a.bpm || 110; $('alLen').value = a.len || '3:30'; $('alLyrics').value = a.lyrics || ''; } } catch (e) {}
  updateFindLink();
  let taps = [];
  $('tapBtn').onclick = () => {
    const n = performance.now(); taps = taps.filter(x => n - x < 3000); taps.push(n);
    if (taps.length >= 3) { const iv = (taps[taps.length - 1] - taps[0]) / (taps.length - 1); const bpm = Math.round(60000 / iv); $('alBpm').value = bpm; if (source === 'along') along.bpm = bpm; }
  };
  $('alBpm').oninput = () => { if (source === 'along') along.bpm = clamp(+$('alBpm').value || 110, 40, 220); };
  $('nudgeBack').onclick = () => nudge(-0.5); $('nudgeFwd').onclick = () => nudge(0.5);
  $('alClose').onclick = () => $('alongSheet').hidden = true;

  // ---------- Spotify (via the claude.ai Spotify connector) ----------
  const trackKey = k => 'afterglow-trk:' + k;
  function loadTrackData(k) { try { return JSON.parse(localStorage.getItem(trackKey(k)) || '{}'); } catch (e) { return {}; } }
  function saveTrackData(k, patch) { if (!k) return; try { localStorage.setItem(trackKey(k), JSON.stringify({ ...loadTrackData(k), ...patch })); } catch (e) {} }

  // The connector's exact reply shape isn't documented, so read it defensively:
  // find the track object anywhere in the payload, or fall back to reading plain text.
  function bfsFind(root, test) {
    const seen = new Set(), q = [root];
    while (q.length) { const o = q.shift(); if (!o || typeof o !== 'object' || seen.has(o)) continue; seen.add(o); const r = test(o); if (r !== undefined) return r; for (const v of Object.values(o)) if (v && typeof v === 'object') q.push(v); }
  }
  const firstKey = (root, keys) => bfsFind(root, o => { for (const k of keys) if (o[k] !== undefined && o[k] !== null && typeof o[k] !== 'object') return o[k]; });
  const mmss = s => { const m = String(s).match(/^(\d+):(\d{2})$/); return m ? +m[1] * 60 + +m[2] : null; };
  function fromText(s) {
    if (!s) return { none: true };
    const tm = s.match(/(\d+:\d{2})\s*(?:\/|of)\s*(\d+:\d{2})/);
    let title = null, artist = null;
    const t1 = s.match(/(?:title|track|song|name)\s*[:=]\s*["“]?([^"\n”]+)["”]?/i); const a1 = s.match(/(?:artists?|by)\s*[:=]\s*["“]?([^"\n”]+)["”]?/i);
    if (t1) { title = t1[1].trim(); artist = a1 ? a1[1].trim() : ''; }
    else { const m = s.match(/(?:playing|listening to)[:\s]+["“]?(.+?)["”]?\s+(?:by|-|–|—)\s+([^\n(.]+)/i); if (m) { title = m[1].trim(); artist = m[2].trim(); } }
    if (!title) return /nothing|not (?:currently )?playing|no (?:track|song)|inactive/i.test(s) ? { none: true } : null;
    return { title, artist, key: (title + '|' + artist).toLowerCase(), prog: tm ? mmss(tm[1]) : null, dur: tm ? mmss(tm[2]) : null, playing: !/paused/i.test(s) };
  }
  function readNowPlaying(p) {
    if (p == null || p === '') return { none: true };
    if (typeof p === 'string') { const s = p.trim(); if (/^[{[]/.test(s)) { try { p = JSON.parse(s); } catch (e) { return fromText(s); } } else return fromText(s); }
    if (typeof p !== 'object') return null;
    const tr = bfsFind(p, o => ((typeof o.name === 'string' || typeof o.title === 'string' || typeof o.track_name === 'string') && (o.artists || o.artist || o.artist_name || o.duration_ms || o.album || o.uri)) ? o : undefined);
    if (!tr) { const playing = firstKey(p, ['is_playing', 'isPlaying', 'playing']); if (playing === false || Object.keys(p).length === 0) return { none: true }; return fromText(JSON.stringify(p)); }
    const title = tr.name || tr.title || tr.track_name;
    let artist = tr.artist_name || '';
    if (Array.isArray(tr.artists)) artist = tr.artists.map(a => typeof a === 'string' ? a : a && a.name).filter(Boolean).join(', ');
    else if (typeof tr.artists === 'string') artist = tr.artists;
    else if (tr.artist) artist = typeof tr.artist === 'string' ? tr.artist : tr.artist.name || '';
    let dur = tr.duration_ms != null ? tr.duration_ms / 1000 : firstKey(p, ['duration_ms']) != null ? firstKey(p, ['duration_ms']) / 1000 : null;
    if (dur == null) { const d = firstKey(p, ['duration', 'length']); dur = typeof d === 'string' ? mmss(d) : d > 1000 ? d / 1000 : d; }
    let prog = firstKey(p, ['progress_ms', 'position_ms']); prog = prog != null ? prog / 1000 : null;
    if (prog == null) { const q = firstKey(p, ['progress', 'position', 'elapsed']); prog = typeof q === 'string' ? mmss(q) : q > 1000 ? q / 1000 : q; }
    const pl = firstKey(p, ['is_playing', 'isPlaying', 'playing']);
    return { title, artist, key: String(tr.id || tr.uri || (title + '|' + artist)).toLowerCase(), prog: typeof prog === 'number' ? prog : null, dur: typeof dur === 'number' ? dur : null, playing: pl === undefined ? true : !!pl };
  }

  // Automatic lyrics: the app looks each song up on LRCLIB.
  const lyr = { off: false, busy: null };
  let autoLyrOn = true; try { autoLyrOn = localStorage.getItem('afterglow-autolyr') !== '0'; } catch (e) {}
  $('autoLyr').checked = autoLyrOn;
  $('autoLyr').onchange = () => {
    autoLyrOn = $('autoLyr').checked;
    try { localStorage.setItem('afterglow-autolyr', autoLyrOn ? '1' : '0'); } catch (e) {}
    if (!autoLyrOn) lyrStatus('');
    else if (source === 'spotify' && spot.key && spot.key !== 'hidden' && !track.raw) autoLyrics({ key: spot.key, title: track.title, artist: track.artist, dur: spot.dur });
  };
  function lyrStatus(msg) { const el = $('lyrStatus'); el.textContent = msg || ''; el.hidden = !msg; }
  async function autoLyrics(info) {
    if (!autoLyrOn || !window.afterglow || !info || !info.title || info.metaOk === false) return;
    const key = info.key; lyr.busy = key; lyrStatus('Looking up lyrics\u2026');
    try {
      const best = await window.afterglow.lyrics({ title: info.title, artist: info.artist || '', dur: info.dur || null });
      if (lyr.busy !== key) return;
      if (best && (best.syncedLyrics || best.plainLyrics)) {
        const text = best.syncedLyrics || best.plainLyrics;
        if (spot.hidden && spot.key === key && best.duration) { spot.dur = Number(best.duration); saveTrackData(key, { dur: spot.dur }); }
        saveTrackData(key, { lyrics: text, lyrSrc: 'lrclib' });
        if (spot.key === key && source === 'spotify') { setLyrics(text); spotUI(); }
        lyrStatus(best.syncedLyrics ? 'Timed lyrics found on LRCLIB.' : 'Lyrics found on LRCLIB, but they aren\u2019t timed, so they\u2019re spread across the song.');
      } else { lyrStatus('LRCLIB has no lyrics for this song. You can add them with Add lyrics.'); toast('No lyrics found for \u201c' + info.title + '\u201d'); }
    } catch (e) {
      if (lyr.busy === key) lyrStatus('Couldn\u2019t look up lyrics (' + ((e && e.message) || 'error') + '). You can add them with Add lyrics.');
    }
  }

  $('hFind').onclick = () => {
    const title = $('hTitle').value.trim(), artist = $('hArtist').value.trim();
    if (!title) { $('hTitle').focus(); return; }
    const key = ('hidden:' + title + '|' + artist).toLowerCase();
    spot.key = key; track.title = title; track.artist = artist; setArt(artFor(title), false); showMeta();
    const d = loadTrackData(key); spot.offset = d.offset || 0; if (d.dur) spot.dur = d.dur; if (d.bpm) { spot.bpm = d.bpm; $('spBpm').value = d.bpm; }
    if (d.lyrics) { setLyrics(d.lyrics); lyrStatus('Lyrics loaded.'); spotUI(); return; }
    setLyrics(''); spotUI();
    if (!autoLyrOn) { lyrStatus('Tick \u201cFind lyrics automatically\u201d, or add them with Add lyrics.'); return; }
    lyr.off = false; autoLyrics({ key, title, artist, dur: null });
  };
  ['hTitle', 'hArtist'].forEach(id => $(id).addEventListener('keydown', e => { if (e.key === 'Enter') $('hFind').click(); }));

  function spotUI(msg) {
    $('spotConnect').textContent = spot.on ? 'Stop' : 'Connect Spotify';
    $('spotConnect').classList.toggle('primary', !spot.on);
    $('spotTools').hidden = !spot.on;
    const m = $('spotMsg'); m.hidden = !msg; m.textContent = msg || '';
    if (!spot.on) { $('spotTitle').textContent = 'Not connected'; $('spotSub').textContent = 'Show what you’re playing on Spotify, with its lyrics.'; }
    else if (!spot.key) { $('spotTitle').innerHTML = '<span class="live-dot"></span>Listening'; $('spotSub').textContent = spot.busy ? 'Checking Spotify…' : 'Nothing is playing on Spotify right now.'; }
    else {
      $('spotTitle').innerHTML = '<span class="live-dot"></span>' + escapeHtml(track.title); $('spotSub').textContent = (track.artist || '') + (spot.playing ? '' : ' · paused') + (track.lines.length ? '' : ' · no lyrics yet');
      const q = [track.title, track.artist].filter(Boolean).join(' ');
      $('spFind').href = 'https://www.google.com/search?q=' + encodeURIComponent(q + ' lrc synced lyrics');
    }
  }
  function spotApply(info) {
    if (!info) { spotUI('Spotify answered, but the song couldn’t be read from its reply.'); return; }
    spotExtras(info);
    if (source !== 'spotify') { audio.pause(); clk.playing = false; source = 'spotify'; qi = -1; renderQueue(); }
    if (info.hidden) {
      const expected = now() - spot.offset;
      const changed = !spot.hidden || (info.prog != null && info.prog < expected - 4 && info.prog < 10);
      if (changed) {
        spot.hidden = true; spot.key = 'hidden'; spot.offset = 0; spot.dur = 0; spot.bpm = 110; $('spBpm').value = 110;
        track = { title: 'Song hidden by Spotify', artist: 'Type its name in the Spotify panel', raw: '', lines: [] };
        setArt(artFor('Spotify'), false); showMeta(); setLyrics(''); $('hTitle').value = ''; $('hArtist').value = '';
        lyrStatus(''); toast('Spotify is hiding this song\u2019s name. Type it in the Spotify panel to get its lyrics.');
      }
      if (info.prog != null) { spot.progress = info.prog; spot.at = performance.now(); }
      spot.playing = info.playing; $('hiddenBox').hidden = false;
      syncPlayIcon(); updateSrcTag(); spotUI(); return;
    }
    spot.hidden = false; $('hiddenBox').hidden = true;
    if (info.none) {
      spot.playing = false;
      if (!spot.key) { track = { title: 'Nothing playing', artist: 'Spotify', raw: '', lines: [] }; setArt(artFor('Spotify'), false); showMeta(); setLyrics(''); }
      syncPlayIcon(); updateSrcTag(); spotUI(); return;
    }
    const isNew = info.key !== spot.key;
    if (isNew) {
      spot.key = info.key; const d = loadTrackData(info.key);
      spot.bpm = d.bpm || info.bpm || 110; spot.offset = d.offset || 0; $('spBpm').value = spot.bpm;
      spot.dur = info.dur || 0; spot.progress = info.prog ?? 0; spot.at = performance.now();
      track = { title: info.title, artist: info.artist, raw: '', lines: [] };
      setArt(info.art || artFor(info.title), !!info.art); showMeta(); setLyrics(d.lyrics || '');
      if (!d.lyrics) { lyrStatus(''); autoLyrics(info); } else lyrStatus('');
      onSpotTrack(info);
    } else if (info.prog != null) { spot.progress = info.prog; spot.at = performance.now(); }
    if (!isNew && info.metaOk && track.title !== info.title) { track.title = info.title; track.artist = info.artist; setArt(artFor(info.title), false); showMeta(); if (!loadTrackData(info.key).bpm && info.bpm) { spot.bpm = info.bpm; $('spBpm').value = info.bpm; } if (!track.raw) autoLyrics(info); }
    else if (spot.playing !== info.playing) { spot.progress = now() - spot.offset; spot.at = performance.now(); }
    if (info.dur) spot.dur = info.dur;
    spot.playing = info.playing;
    syncPlayIcon(); updateSrcTag(); spotUI();
  }
  const STOP_CODES = ['not_logged_in', 'forbidden', 'bad_client_id', 'login_failed', 'timeout', 'port_busy', 'token_failed'];
  function spotError(e) {
    const code = e && e.code;
    if (STOP_CODES.includes(code)) { stopSpotify(false); spotUI(e.message); if (code !== 'forbidden') showSetup(true); return; }
    if (code === 'retry') { spot.timer = setTimeout(spotPoll, 300); return; }
    let wait = code === 'rate_limited' ? Math.max(e.retryAfterMs || 10000, 5000) : 8000;
    spot.fails = (spot.fails || 0) + 1; if (spot.fails > 3) wait = Math.min(60000, wait * 2);
    spotUI(code === 'rate_limited' ? 'Spotify asked Afterglow to slow down. Trying again shortly.' : 'Couldn\u2019t reach Spotify (' + ((e && e.message) || 'error') + '). Trying again shortly.');
    spot.timer = setTimeout(spotPoll, wait);
  }
  async function spotPoll() {
    clearTimeout(spot.timer); if (!spot.on) return;
    spot.busy = true;
    try {
      const t0 = performance.now();
      const info = await window.afterglow.spotify.nowPlaying();
      if (!spot.on) return;
      if (info && info.prog != null && info.playing) info.prog += (performance.now() - t0) / 2000;
      spot.busy = false; spot.fails = 0;
      spotApply(info);
      let next = spot.playing ? 2500 : 6000;
      if (spot.playing && spot.dur) { const left = (spot.dur - now() + spot.offset) * 1000; if (left > 0 && left < next) next = Math.max(1000, left + 600); }
      spot.timer = setTimeout(spotPoll, next);
    } catch (e) { spot.busy = false; if (spot.on) spotError(e); }
  }
  function showSetup(v) { $('spSetup').hidden = !v; }
  async function startSpotify() {
    if (!window.afterglow) { spotUI('Spotify works in the Afterglow app.'); return; }
    let st = {}; try { st = await window.afterglow.spotify.status(); } catch (e) {}
    if (!st.loggedIn) {
      const id = ($('clientId').value || '').trim();
      if (!id) { showSetup(true); spotUI('Paste your Spotify Client ID first. The steps are below.'); $('clientId').focus(); return; }
      spotUI('Finish logging in to Spotify in your web browser\u2026');
      try { await window.afterglow.spotify.login(id); }
      catch (e) { spotUI(e.message || 'The Spotify login didn\u2019t finish.'); showSetup(true); return; }
    }
    showSetup(false);
    try { localStorage.setItem('afterglow-spot', '1'); } catch (e) {}
    spot.on = true; spot.busy = true; spot.key = null; spot.fails = 0; spotUI(); spotPoll();
  }
  function stopSpotify(quiet) {
    spot.on = false; clearTimeout(spot.timer); spot.key = null; spot.playing = false;
    if (source === 'spotify' && !quiet) startDemo();
    spotUI(); updateSrcTag();
  }
  $('spotConnect').onclick = () => { if (spot.on) { stopSpotify(false); try { localStorage.setItem('afterglow-spot', '0'); } catch (e) {} } else startSpotify(); };
  $('spLogout').onclick = async () => {
    stopSpotify(false);
    try { await window.afterglow.spotify.logout(); } catch (e) {}
    try { localStorage.setItem('afterglow-spot', '0'); } catch (e) {}
    showSetup(true); spotUI('Logged out of Spotify.');
  };
  $('spBpm').oninput = () => { spot.bpm = clamp(+$('spBpm').value || 110, 40, 220); saveTrackData(spot.key, { bpm: spot.bpm }); };
  let spTaps = [];
  $('spTap').onclick = () => {
    const n = performance.now(); spTaps = spTaps.filter(x => n - x < 3000); spTaps.push(n);
    if (spTaps.length >= 3) { const bpm = Math.round(60000 / ((spTaps[spTaps.length - 1] - spTaps[0]) / (spTaps.length - 1))); $('spBpm').value = bpm; spot.bpm = bpm; saveTrackData(spot.key, { bpm }); }
  };
  $('spBack').onclick = () => nudge(-0.5); $('spFwd').onclick = () => nudge(0.5);
  $('spLyrics').onclick = () => toggleSheet('lyricsSheet');
  document.addEventListener('visibilitychange', () => { if (!document.hidden && spot.on) spotPoll(); });
  // Reconnect by itself when you've logged in before.
  (async () => {
    if (!window.afterglow) return;
    let st = {}; try { st = await window.afterglow.spotify.status(); } catch (e) {}
    if (st.clientId) $('clientId').value = st.clientId;
    spot.needsReauth = !!st.needsReauth; $('spReauth').hidden = !spot.needsReauth;
    if (st.redirect) $('redirectUri').textContent = st.redirect;
    showSetup(!st.loggedIn);
    let wanted = true; try { wanted = localStorage.getItem('afterglow-spot') !== '0'; } catch (e) {}
    if (st.loggedIn && wanted) startSpotify();
    else if (!st.loggedIn) { const sheet = $('alongSheet'); if (sheet.hidden && !localStorage.getItem('afterglow-seen-setup')) { toggleSheet('alongSheet'); try { localStorage.setItem('afterglow-seen-setup', '1'); } catch (e) {} } }
  })();
  spotUI();

  // ---------- Spotify playback controls ----------
  Object.assign(spot, { volume: null, lastVol: 50, canVolume: true, shuffle: false, repeat: 'off', device: null, uri: null, liked: null, cmdAt: -1e9, upNext: [] });
  const silent = async (action, extra) => { try { return await window.afterglow.spotify.command({ action, ...(extra || {}) }); } catch (e) { return { error: e }; } };
  async function spotCmd(action, value, extra) {
    if (!window.afterglow || !spot.on) { toast('Connect Spotify first'); return null; }
    spot.cmdAt = performance.now();
    if (action === 'play' || action === 'pause') { spot.progress = now() - spot.offset; spot.at = performance.now(); spot.playing = action === 'play'; syncPlayIcon(); updateSrcTag(); }
    try {
      const r = await window.afterglow.spotify.command({ action, value, ...(extra || {}) });
      if (['next', 'prev', 'transfer'].includes(action)) { clearTimeout(spot.timer); spot.timer = setTimeout(spotPoll, 450); }
      else if (['play', 'pause', 'seek'].includes(action)) { clearTimeout(spot.timer); spot.timer = setTimeout(spotPoll, 900); }
      return r || {};
    } catch (e) {
      if (e.code === 'reauth') { spot.needsReauth = true; $('spReauth').hidden = false; }
      if (e.code === 'no_device') { $('upSheet').hidden || refreshUpNext(); if ($('upSheet').hidden) toggleSheet('upSheet'); }
      toast(e.message || 'Spotify didn\u2019t accept that.');
      spot.cmdAt = -1e9; clearTimeout(spot.timer); spot.timer = setTimeout(spotPoll, 600);
      return null;
    }
  }
  function spotSeek(t) {
    if (!spot.dur) return;
    const pos = clamp(t - spot.offset, 0, Math.max(0, spot.dur - 1));
    spot.progress = pos; spot.at = performance.now();
    spotCmd('seek', pos * 1000);
  }
  let volTimer = null;
  function spotVolume(v) {
    if (!spot.canVolume) { toast('This Spotify device doesn\u2019t let other apps change its volume.'); return; }
    v = clamp(Math.round(v), 0, 100); spot.volume = v; if (v > 0) spot.lastVol = v; spot.cmdAt = performance.now(); controlsUI();
    clearTimeout(volTimer); volTimer = setTimeout(() => spotCmd('volume', v), 160);
  }
  async function toggleLike() {
    if (!spot.uri) { toast('Spotify didn\u2019t say which song this is, so it can\u2019t be saved from here.'); return; }
    const want = !spot.liked; spot.liked = want; likeUI();
    const r = await spotCmd('like', want, { uri: spot.uri });
    if (r === null) { spot.liked = !want; likeUI(); } else toast(want ? 'Saved to Liked Songs' : 'Removed from Liked Songs');
  }
  function likeUI() { const b = $('spLike'); b.setAttribute('aria-pressed', !!spot.liked); b.title = spot.liked ? 'Remove from Liked Songs (L)' : 'Save to Liked Songs (L)'; b.setAttribute('aria-label', b.title); }
  function spotExtras(info) {
    if (performance.now() - spot.cmdAt > 1800) {
      if (info.shuffle !== undefined) spot.shuffle = !!info.shuffle;
      if (info.repeat) spot.repeat = info.repeat;
      if (info.volume != null) { spot.volume = info.volume; if (info.volume > 0) spot.lastVol = info.volume; }
    }
    if (info.canVolume !== undefined) spot.canVolume = !!info.canVolume;
    if (info.device !== undefined) spot.device = info.device;
    if (info.uri) spot.uri = info.uri; else if (info.none || info.hidden) spot.uri = null;
    controlsUI();
  }
  function controlsUI() {
    $('spShuffle').setAttribute('aria-pressed', !!spot.shuffle);
    $('spRepeat').setAttribute('aria-pressed', spot.repeat !== 'off');
    $('spRepeat').classList.toggle('one', spot.repeat === 'track');
    $('spRepeat').title = spot.repeat === 'track' ? 'Repeat: this song' : spot.repeat === 'context' ? 'Repeat: on' : 'Repeat: off';
    if (spot.volume != null && document.activeElement !== $('spVol')) $('spVol').value = spot.volume;
    $('spVol').disabled = !spot.canVolume; $('spMute').disabled = !spot.canVolume;
    $('spMuteIcon').setAttribute('d', spot.volume === 0 ? 'M3 9v6h4l5 5V4L7 9zm13.6 3 2.7-2.7-1.3-1.3-2.7 2.7-2.7-2.7-1.3 1.3 2.7 2.7-2.7 2.7 1.3 1.3 2.7-2.7 2.7 2.7 1.3-1.3z' : 'M3 9v6h4l5 5V4L7 9zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4z');
    $('spDevice').textContent = spot.device ? spot.device.name : 'No device';
    $('spLike').disabled = !spot.uri;
    likeUI();
  }
  async function onSpotTrack(info) {
    spot.liked = null; likeUI();
    if (info.uri) { const r = await silent('liked', { uri: info.uri }); if (r && r.liked !== undefined && spot.uri === info.uri) { spot.liked = r.liked; likeUI(); } }
    const q = await silent('queue');
    if (q && q.queue) { spot.upNext = q.queue; if (!$('upSheet').hidden) renderUpNext(); prefetchLyrics(q.queue[0]); }
  }
  async function prefetchLyrics(it) {
    if (!it || !it.title || !autoLyrOn || !window.afterglow) return;
    if (loadTrackData(it.key).lyrics) return;
    try {
      const best = await window.afterglow.lyrics({ title: it.title, artist: it.artist, dur: it.dur });
      if (best && (best.syncedLyrics || best.plainLyrics)) { saveTrackData(it.key, { lyrics: best.syncedLyrics || best.plainLyrics, lyrSrc: 'lrclib' }); if (!$('upSheet').hidden) renderUpNext(); }
    } catch (e) {}
  }
  async function refreshUpNext() {
    const ul = $('upList'); ul.innerHTML = ''; const li = document.createElement('li'); li.className = 'empty'; li.style.display = 'block'; li.textContent = 'Loading\u2026'; ul.appendChild(li);
    if (!spot.on) { renderUpNext(); renderDevices(null); return; }
    const [q, dv] = await Promise.all([silent('queue'), silent('devices')]);
    if (q && q.queue) spot.upNext = q.queue;
    renderDevices(dv && dv.devices);
    renderUpNext(q && q.error);
  }
  function renderUpNext(err) {
    const ul = $('upList'); ul.innerHTML = '';
    const empty = msg => { const li = document.createElement('li'); li.className = 'empty'; li.style.display = 'block'; li.style.cursor = 'default'; li.textContent = msg; ul.appendChild(li); };
    if (!spot.on) return empty('Connect Spotify to see what\u2019s coming up.');
    if (err) return empty(err.message || 'Couldn\u2019t get the queue from Spotify.');
    if (!spot.upNext.length) return empty('Nothing is queued after this song.');
    spot.upNext.forEach((it, i) => {
      const li = document.createElement('li'); li.style.cursor = 'default';
      const img = document.createElement('img'); img.alt = ''; img.src = it.art || artFor(it.title || 'Spotify');
      const tx = document.createElement('div'); tx.className = 'qt'; const b = document.createElement('b'); b.textContent = it.title; const s = document.createElement('span'); s.textContent = it.artist || ''; tx.append(b, s);
      const badge = document.createElement('span'); const ready = !!loadTrackData(it.key).lyrics;
      badge.className = 'badge' + (ready ? ' ready' : ''); badge.textContent = ready ? 'lyrics ready' : (i === 0 ? 'next' : '');
      if (!badge.textContent) badge.style.visibility = 'hidden';
      li.append(img, tx, badge); ul.appendChild(li);
    });
  }
  const DEV_TYPE = { Computer: 'PC', Smartphone: 'phone', Speaker: 'speaker', TV: 'TV', CastVideo: 'Cast', CastAudio: 'Cast', Tablet: 'tablet', GameConsole: 'console' };
  function renderDevices(list) {
    const sel = $('upDevice'); sel.innerHTML = '';
    if (!list || !list.length) { const o = document.createElement('option'); o.textContent = 'No Spotify devices found. Open Spotify on your PC or phone.'; sel.appendChild(o); sel.disabled = true; return; }
    sel.disabled = false;
    list.forEach(d => { const o = document.createElement('option'); o.value = d.id || ''; o.disabled = !d.id || d.restricted; o.textContent = d.name + (DEV_TYPE[d.type] ? ' (' + DEV_TYPE[d.type] + ')' : '') + (d.active ? ' \u2022 playing' : ''); o.selected = d.active; sel.appendChild(o); });
  }
  $('upDevice').onchange = async () => {
    const o = $('upDevice').selectedOptions[0]; if (!o || !o.value) return;
    const r = await spotCmd('transfer', o.value);
    if (r) { toast('Playing on ' + o.textContent.replace(/ \u2022 playing$/, '')); setTimeout(refreshUpNext, 900); }
  };
  $('spShuffle').onclick = () => { spot.shuffle = !spot.shuffle; controlsUI(); spotCmd('shuffle', spot.shuffle).then(r => { if (r) toast(spot.shuffle ? 'Shuffle on' : 'Shuffle off'); }); };
  $('spRepeat').onclick = () => { spot.repeat = { off: 'context', context: 'track', track: 'off' }[spot.repeat] || 'off'; controlsUI(); spotCmd('repeat', spot.repeat).then(r => { if (r) toast($('spRepeat').title); }); };
  $('spVol').oninput = () => spotVolume(+$('spVol').value);
  $('spMute').onclick = () => spotVolume(spot.volume === 0 ? (spot.lastVol || 50) : 0);
  $('spLike').onclick = toggleLike;
  $('spDevice').onclick = () => toggleSheet('upSheet');
  $('spUp').onclick = () => toggleSheet('upSheet');
  $('upClose').onclick = () => { $('upSheet').hidden = true; };
  $('spReauth').onclick = async () => {
    let st = {}; try { st = await window.afterglow.spotify.status(); } catch (e) {}
    spotUI('Allow the new permissions in your web browser\u2026');
    try { await window.afterglow.spotify.login(st.clientId || $('clientId').value); spot.needsReauth = false; $('spReauth').hidden = true; spotUI(); toast('Playback controls allowed'); }
    catch (e) { spotUI(e.message); }
  };
  controlsUI();

  // ---------- file inputs & drag/drop ----------
  $('addSongs').onclick = () => $('file').click();
  $('file').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
  let dragDepth = 0;
  addEventListener('dragenter', e => { e.preventDefault(); dragDepth++; $('drop').hidden = false; });
  addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('drop').hidden = true; } });
  addEventListener('dragover', e => e.preventDefault());
  addEventListener('drop', e => { e.preventDefault(); dragDepth = 0; $('drop').hidden = true; if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files); });

  // ---------- sheets ----------
  const SHEETS = ['setSheet', 'lyricsSheet', 'queueSheet', 'alongSheet', 'upSheet'];
  function toggleSheet(id) {
    const open = $(id).hidden; SHEETS.forEach(s => $(s).hidden = true); $(id).hidden = !open;
    if (open && id === 'lyricsSheet') { $('lyricsText').value = track.raw || ''; $('lyrHead').textContent = 'Lyrics · ' + track.title; }
    if (open && id === 'queueSheet') renderQueue();
    if (open && id === 'upSheet') refreshUpNext();
    poke();
  }
  $('setBtn').onclick = () => toggleSheet('setSheet');
  $('lyrBtn').onclick = () => toggleSheet('lyricsSheet');
  $('queueBtn').onclick = () => toggleSheet('queueSheet');
  $('alongBtn').onclick = () => toggleSheet('alongSheet');
  $('lyrClose').onclick = () => $('lyricsSheet').hidden = true;
  $('lyrApply').onclick = () => {
    const txt = $('lyricsText').value; setLyrics(txt);
    if (source === 'file' && queue[qi]) { queue[qi].lyrics = txt; queue[qi].lyrSrc = 'pasted'; renderQueue(); }
    if (source === 'along') $('alLyrics').value = txt;
    if (source === 'spotify' && spot.key) saveTrackData(spot.key, { lyrics: txt });
    $('lyricsSheet').hidden = true; toast(track.lines.length ? `${track.lines.length} lines loaded` : 'No lyric lines found');
  };
  $('lrcFileBtn').onclick = () => $('lrcFile').click();
  $('lrcFile').onchange = e => { const f = e.target.files[0]; if (f) f.text().then(t => $('lyricsText').value = t); e.target.value = ''; };

  const bindCheck = (id, key, fn) => { const el = $(id); el.checked = S[key]; el.onchange = () => { S[key] = el.checked; save(); fn && fn(); }; };
  const bindRange = (id, key, fn) => { const el = $(id); el.value = S[key]; el.oninput = () => { S[key] = +el.value; save(); fn && fn(); }; };
  let onTop = false; try { onTop = localStorage.getItem('afterglow-ontop') === '1'; } catch (e) {}
  $('onTop').checked = onTop; if (onTop && window.afterglow) window.afterglow.setOnTop(true);
  $('onTop').onchange = () => { const v = $('onTop').checked; try { localStorage.setItem('afterglow-ontop', v ? '1' : '0'); } catch (e) {} if (window.afterglow) window.afterglow.setOnTop(v); };
  bindCheck('autoColor', 'autoColor', applyColor); bindCheck('edgeOn', 'edgeOn'); bindCheck('notchOn', 'notchOn'); bindCheck('dustOn', 'dustOn'); bindCheck('tagOn', 'tagOn');
  bindRange('intensity', 'intensity'); bindRange('react', 'react'); bindRange('wsize', 'wsize', () => { stripCache = null; });
  const fontSel = $('font'); fontSel.value = S.font;
  const applyFont = () => document.documentElement.style.setProperty('--font-lyric', FF());
  fontSel.onchange = () => { S.font = fontSel.value; save(); applyFont(); stripCache = null; };
  applyFont();
  if (document.fonts) document.fonts.ready.then(() => { stripCache = null; });

  // ---------- controls ----------
  $('play').onclick = togglePlay; $('play2').onclick = togglePlay;
  $('prev').onclick = prev; $('prev2').onclick = prev; $('next').onclick = next; $('next2').onclick = next;
  $('fsBtn').onclick = () => { if (window.afterglow) { window.afterglow.toggleFullscreen(); return; } try { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => toast('Fullscreen isn’t available here')); } catch (e) { toast('Fullscreen isn’t available here'); } };
  addEventListener('keydown', e => {
    if (e.target.matches('textarea, input, select')) return;
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
    else if ((e.ctrlKey || e.metaKey) && e.key === 'ArrowRight') next();
    else if ((e.ctrlKey || e.metaKey) && e.key === 'ArrowLeft') prev();
    else if (e.key === 'ArrowUp' && source === 'spotify') { e.preventDefault(); spotVolume((spot.volume == null ? 50 : spot.volume) + 5); }
    else if (e.key === 'ArrowDown' && source === 'spotify') { e.preventDefault(); spotVolume((spot.volume == null ? 50 : spot.volume) - 5); }
    else if (e.key.toLowerCase() === 'l' && source === 'spotify') toggleLike();
    else if (e.key.toLowerCase() === 'm' && source === 'spotify') $('spMute').click();
    else if (e.key === 'ArrowLeft') seekTo(now() - 5);
    else if (e.key === 'ArrowRight') seekTo(now() + 5);
    else if (e.key === '[') nudge(-0.5);
    else if (e.key === ']') nudge(0.5);
    else if (e.key === ',') stepMode(-1);
    else if (e.key === '.') stepMode(1);
    else if (e.key === 'n') next();
    else if (e.key === 'p') prev();
    else if (e.key.toLowerCase() === 'c' && !e.ctrlKey && !e.metaKey) saveCard();
    else if (e.key === 'f') $('fsBtn').click();
    else if (/^[1-9]$/.test(e.key) && MODES[+e.key - 1]) setMode(MODES[+e.key - 1][0]);
    poke();
  });
  let idle;
  function poke() {
    $('dock').classList.remove('away'); document.body.classList.remove('hide-cursor'); clearTimeout(idle);
    idle = setTimeout(() => {
      if (isPlaying() && SHEETS.every(s => $(s).hidden) && !$('dock').matches(':hover, :focus-within')) { $('dock').classList.add('away'); document.body.classList.add('hide-cursor'); }
    }, 3500);
  }
  ['pointermove', 'pointerdown', 'touchstart'].forEach(ev => addEventListener(ev, poke, { passive: true }));
  cvs.addEventListener('click', () => SHEETS.forEach(s => $(s).hidden = true));
  let lock = null;
  async function wake() { try { if (!lock && navigator.wakeLock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => lock = null); } } catch (e) {} }

  // ---------- desktop features ----------
  const sys = { on: false, analyser: null, freq: null, stream: null, ctx: null, retry: false };
  let lastLv = 0.3, lastFrameAt = 0;
  async function startSysAudio() {
    if (sys.on) return true;
    if (!window.afterglow || !navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) return false;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      stream.getVideoTracks().forEach(t => t.stop());
      const tracks = stream.getAudioTracks();
      if (!tracks.length) throw new Error('no audio track');
      sys.ctx = new (window.AudioContext || window.webkitAudioContext)();
      const src = sys.ctx.createMediaStreamSource(new MediaStream(tracks));
      sys.analyser = sys.ctx.createAnalyser(); sys.analyser.fftSize = 1024; sys.analyser.smoothingTimeConstant = 0.72;
      src.connect(sys.analyser);
      sys.freq = new Uint8Array(sys.analyser.frequencyBinCount); sys.stream = stream; sys.on = true;
      tracks[0].addEventListener('ended', () => { stopSysAudio(); sysHint(); });
      return true;
    } catch (e) { stopSysAudio(); return false; }
  }
  function stopSysAudio() {
    if (sys.stream) sys.stream.getTracks().forEach(t => t.stop());
    if (sys.ctx) sys.ctx.close().catch(() => {});
    Object.assign(sys, { on: false, analyser: null, freq: null, stream: null, ctx: null });
  }
  function sysHint() {
    $('sysAudio').checked = !!S.sysAudio;
    $('sysHint').textContent = !S.sysAudio ? 'Off. The glow pulses to the song\u2019s tempo instead.' : sys.on ? 'On. The glow follows the real music.' : 'Couldn\u2019t listen to your PC\u2019s sound, so the glow uses the tempo.';
  }
  $('sysAudio').onchange = async () => {
    S.sysAudio = $('sysAudio').checked; save();
    if (S.sysAudio) await startSysAudio(); else stopSysAudio();
    sysHint();
  };
  if (S.sysAudio && window.afterglow) {
    startSysAudio().then(ok => {
      sysHint();
      if (!ok) { // some setups need a click or key press first
        const again = () => { removeEventListener('pointerdown', again, true); removeEventListener('keydown', again, true); if (S.sysAudio && !sys.on) startSysAudio().then(sysHint); };
        addEventListener('pointerdown', again, true); addEventListener('keydown', again, true);
      }
    });
  } else sysHint();

  // screen glow, lyrics bar, tray, startup, hotkeys
  let desk = { screenGlow: false, mini: false, tray: true, startup: false, hotkeys: true };
  const DESK_BOXES = { dkGlow: 'screenGlow', dkMini: 'mini', dkTray: 'tray', dkStartup: 'startup', dkHotkeys: 'hotkeys' };
  function deskUI() { for (const [id, k] of Object.entries(DESK_BOXES)) $(id).checked = !!desk[k]; }
  for (const [id, k] of Object.entries(DESK_BOXES)) {
    $(id).onchange = async () => {
      if (!window.afterglow) { $(id).checked = false; toast('This works in the Afterglow app.'); return; }
      try { desk = { ...desk, ...(await window.afterglow.desktop.set({ [k]: $(id).checked })) }; } catch (e) { toast(e.message); }
      deskUI();
    };
  }
  if (window.afterglow) {
    window.afterglow.desktop.get().then(d => { desk = { ...desk, ...d }; deskUI(); }).catch(() => {});
    window.afterglow.desktop.onChanged(d => { desk = { ...desk, ...d }; deskUI(); });
    window.afterglow.onRemote(cmd => {
      if (cmd === 'playpause') togglePlay();
      else if (cmd === 'next') next();
      else if (cmd === 'prev') prev();
      else if (cmd === 'volup' || cmd === 'voldown') {
        const d = cmd === 'volup' ? 8 : -8;
        if (source === 'spotify') spotVolume((spot.volume == null ? 50 : spot.volume) + d);
        else { audio.volume = clamp(audio.volume + d / 100, 0, 1); toast('Volume ' + Math.round(audio.volume * 100) + '%'); }
      }
    });
  } else deskUI();

  // feeds for the screen glow, lyrics bar, tray and Discord (runs even while the window is hidden)
  let lastLyricKey = '', lastNpKey = '', npSentAt = 0;
  function desktopTick() {
    if (!window.afterglow) return;
    const t = now();
    const lv = performance.now() - lastFrameAt > 120 ? readLevel(t, performance.now() / 1000) : lastLv;
    if (desk.screenGlow || desk.mini) window.afterglow.sendFx({ lv, color: glowColor(), intensity: S.intensity, react: S.react, notch: S.notchOn });
    const L = track.lines, li = lineIndexAt(t), line = li >= 0 ? L[li] : null;
    const vis = line ? visCount(line, t) : 0;
    const msg = line ? '' : !L.length ? (source === 'spotify' && !spot.key ? 'Nothing playing on Spotify' : source === 'demo' ? 'Play something on Spotify' : 'No lyrics for this song yet') : '\u266A';
    const lk = li + '|' + vis + '|' + track.title + '|' + isPlaying() + '|' + msg + '|' + S.font;
    if (desk.mini && lk !== lastLyricKey) {
      lastLyricKey = lk;
      window.afterglow.sendLyric({ lineIndex: li, words: line ? line.words : [], vis, next: L[li + 1] ? L[li + 1].text : '', title: source === 'demo' ? '' : track.title, artist: track.artist, playing: isPlaying(), font: S.font, message: msg });
    }
    const real = source !== 'demo';
    const nk = (real ? track.title : '') + '|' + track.artist + '|' + (real && isPlaying()) + '|' + (line ? line.text : '');
    if (nk !== lastNpKey || performance.now() - npSentAt > 15000) {
      lastNpKey = nk; npSentAt = performance.now();
      window.afterglow.sendNowPlaying({ title: real ? track.title : '', artist: real ? track.artist : '', playing: real && isPlaying(), prog: source === 'spotify' ? now() - spot.offset : now(), dur: duration() || null, line: line ? line.text : '', key: source === 'spotify' ? spot.key : null });
    }
  }
  setInterval(desktopTick, 33);

  // ---------- tap-to-time lyrics ----------
  const tap = { on: false, lines: [], stamps: [] };
  function tapUI() {
    const i = tap.stamps.length, done = i >= tap.lines.length;
    $('tapCount').textContent = done ? 'All ' + tap.lines.length + ' lines timed' : 'Line ' + (i + 1) + ' of ' + tap.lines.length;
    $('tapLine').textContent = done ? 'Done!' : tap.lines[i];
    $('tapNext').textContent = !done && tap.lines[i + 1] ? 'then: ' + tap.lines[i + 1] : '';
    $('tapHit').textContent = done ? 'Save' : 'Tap (Space)';
  }
  function tapStart() {
    const lines = $('lyricsText').value.split(/\r?\n/).map(l => l.replace(/\[\d+:\d+(?:\.\d+)?\]/g, '').trim()).filter(l => l && !/^\[[a-z]+:/i.test(l));
    if (!lines.length) { toast('Paste the lyrics first, one line per row.'); $('lyricsText').focus(); return; }
    if (source === 'demo') { toast('Play the song first, on Spotify or as a song file.'); return; }
    Object.assign(tap, { on: true, lines, stamps: [] });
    $('tapPanel').hidden = false; $('lyricsText').hidden = true; tapUI();
    $('tapHit').focus();
    if (!isPlaying()) toast('Start the song, then press Space as each line begins.');
  }
  function tapEnd() { tap.on = false; $('tapPanel').hidden = true; $('lyricsText').hidden = false; }
  function tapFinish() {
    if (!tap.stamps.length) { tapEnd(); return; }
    const ts = s => { const m = Math.floor(s / 60), sec = s - m * 60; return '[' + String(m).padStart(2, '0') + ':' + sec.toFixed(2).padStart(5, '0') + ']'; };
    const lrc = tap.lines.slice(0, tap.stamps.length).map((l, i) => ts(tap.stamps[i]) + ' ' + l).join('\n');
    tapEnd(); $('lyricsText').value = lrc; $('lyrApply').click(); toast('Timed lyrics saved for this song');
  }
  function tapHit() {
    if (!tap.on) return;
    if (tap.stamps.length >= tap.lines.length) return tapFinish();
    tap.stamps.push(Math.max(0, now() - 0.15)); // a little allowance for reaction time
    tapUI();
    if (tap.stamps.length >= tap.lines.length) setTimeout(() => { if (tap.on) tapFinish(); }, 500);
  }
  $('tapStart').onclick = tapStart;
  $('tapHit').onclick = tapHit;
  $('tapUndo').onclick = () => { tap.stamps.pop(); tapUI(); };
  $('tapCancel').onclick = tapEnd;
  $('lyrClose').addEventListener('click', tapEnd);
  document.addEventListener('keydown', e => {
    if (!tap.on) return;
    if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); e.stopPropagation(); tapHit(); }
    else if (e.code === 'Backspace') { e.preventDefault(); e.stopPropagation(); tap.stamps.pop(); tapUI(); }
    else if (e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); tapEnd(); }
  }, true);

  // ---------- lyric cards ----------
  function wrapText(x, text, maxW) {
    const words = text.split(/\s+/); const lines = []; let cur = '';
    for (const w of words) { const test = cur ? cur + ' ' + w : w; if (x.measureText(test).width > maxW && cur) { lines.push(cur); cur = w; } else cur = test; }
    if (cur) lines.push(cur); return lines;
  }
  function makeCard() {
    const Wc = 1080, Hc = 1350, c = document.createElement('canvas'); c.width = Wc; c.height = Hc;
    const x = c.getContext('2d'), col = glowColor(), L = track.lines;
    let li = lineIndexAt(now()); if (li < 0) li = 0;
    x.fillStyle = '#050307'; x.fillRect(0, 0, Wc, Hc);
    const g = x.createRadialGradient(Wc / 2, Hc * 0.45, 0, Wc / 2, Hc * 0.45, Hc * 0.75); g.addColorStop(0, hexA(col, 0.22)); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, Wc, Hc);
    const r = rng(track.title.length * 77 + li);
    for (let i = 0; i < 170; i++) { x.fillStyle = `rgba(255,235,245,${0.08 + r() * 0.3})`; x.beginPath(); x.arc(r() * Wc, r() * Hc, r() * 1.6 + 0.3, 0, 6.283); x.fill(); }
    const frame = () => { x.beginPath(); if (x.roundRect) x.roundRect(36, 36, Wc - 72, Hc - 72, 52); else x.rect(36, 36, Wc - 72, Hc - 72); };
    x.save(); x.strokeStyle = col; x.shadowColor = col; x.lineJoin = 'round';
    x.globalAlpha = 0.5; x.lineWidth = 26; x.shadowBlur = 80; frame(); x.stroke();
    x.globalAlpha = 1; x.lineWidth = 5; x.shadowBlur = 28; frame(); x.stroke();
    x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 1.5; x.shadowBlur = 8; frame(); x.stroke(); x.restore();
    x.font = `600 24px ${MONO}`; x.fillStyle = hexA(col, 0.9); x.textAlign = 'left'; x.fillText('A F T E R G L O W', 96, 130);
    // the lyric, with the lines either side faded
    const main = L[li] ? L[li].text : track.title;
    let size = 84; x.font = `700 ${size}px ${FF()}`; let rows = wrapText(x, main, 860);
    while (rows.length > 5 && size > 48) { size -= 6; x.font = `700 ${size}px ${FF()}`; rows = wrapText(x, main, 860); }
    const lh = size * 1.16, blockH = rows.length * lh, top = Hc * 0.47 - blockH / 2 + size * 0.8;
    x.font = `500 34px ${FF()}`; x.fillStyle = 'rgba(246,238,243,.32)'; x.textAlign = 'center';
    if (L[li - 1]) wrapText(x, L[li - 1].text, 860).slice(-1).forEach(t => x.fillText(t, Wc / 2, top - size - 40));
    if (L[li + 1]) wrapText(x, L[li + 1].text, 860).slice(0, 1).forEach(t => x.fillText(t, Wc / 2, top + blockH + 28));
    x.save(); x.font = `700 ${size}px ${FF()}`; x.fillStyle = '#f6eef3'; x.shadowColor = col; x.shadowBlur = 34;
    rows.forEach((t, i) => x.fillText(t, Wc / 2, top + i * lh)); x.restore();
    // song + cover
    const img = $('art'); let tx = 96;
    if (img.complete && img.naturalWidth) {
      x.save(); x.beginPath(); if (x.roundRect) x.roundRect(96, Hc - 250, 140, 140, 20); else x.rect(96, Hc - 250, 140, 140); x.clip(); x.drawImage(img, 96, Hc - 250, 140, 140); x.restore(); tx = 96 + 140 + 34;
    }
    x.textAlign = 'left'; x.fillStyle = '#f6eef3'; x.font = `700 40px ${FF()}`;
    const fit = (t, w) => { let s = t; while (x.measureText(s).width > w && s.length > 4) s = s.slice(0, -2); return s === t ? t : s.trimEnd() + '\u2026'; };
    x.fillText(fit(track.title, Wc - tx - 96), tx, Hc - 186);
    x.fillStyle = 'rgba(246,238,243,.6)'; x.font = `500 30px ${FF()}`; x.fillText(fit(track.artist || '', Wc - tx - 96), tx, Hc - 138);
    return c.toDataURL('image/png');
  }
  async function saveCard() {
    if (!track.lines.length) { toast('This song has no lyrics to put on a card yet.'); return; }
    if (!window.afterglow) { toast('Lyric cards work in the Afterglow app.'); return; }
    try {
      const r = await window.afterglow.card.save(makeCard(), 'Afterglow - ' + track.title);
      toast(r.saved ? 'Lyric card saved, and copied so you can paste it' : 'Lyric card copied. Paste it anywhere.');
    } catch (e) { toast(e.message || 'The card couldn\u2019t be saved.'); }
  }
  $('cardBtn').onclick = saveCard;

  // ---------- Discord ----------
  let dc = { on: false, id: '', lyric: false, connected: false };
  function dcUI(msg) {
    $('dcOn').checked = !!dc.on; $('dcLyric').checked = !!dc.lyric; $('dcLyric').disabled = !dc.on;
    if (dc.id && document.activeElement !== $('dcId')) $('dcId').value = dc.id;
    $('dcSetup').hidden = !!dc.id && !msg;
    $('dcStatus').textContent = msg || (dc.on ? (dc.connected ? 'Showing on your Discord profile while music plays.' : 'Waiting for the Discord app to be open\u2026') : '');
  }
  if (window.afterglow) {
    window.afterglow.discord.get().then(d => { dc = { ...dc, ...d }; dcUI(); }).catch(() => {});
    window.afterglow.discord.onState(st => { dc = { ...dc, ...st }; dcUI(st.error); });
  }
  $('dcOn').onchange = async () => {
    if (!window.afterglow) { $('dcOn').checked = false; return; }
    const on = $('dcOn').checked, id = $('dcId').value.trim();
    if (on && !id) { $('dcOn').checked = false; $('dcSetup').hidden = false; $('dcStatus').textContent = 'Paste your Discord Application ID first.'; $('dcId').focus(); return; }
    try { dc = { ...dc, ...(await window.afterglow.discord.set({ on, id })) }; dcUI(); } catch (e) { $('dcOn').checked = false; dcUI(e.message); }
  };
  $('dcId').onchange = async () => {
    if (!window.afterglow) return;
    try { dc = { ...dc, ...(await window.afterglow.discord.set({ id: $('dcId').value.trim() })) }; dcUI(); } catch (e) { dcUI(e.message); }
  };
  $('dcLyric').onchange = async () => { if (window.afterglow) { dc = { ...dc, ...(await window.afterglow.discord.set({ lyric: $('dcLyric').checked })) }; dcUI(); } };

  // ---------- updates ----------
  function showUpdate(u) { $('updText').textContent = 'Afterglow ' + u.version + ' is ready to install.'; $('updNow').disabled = false; $('updBanner').hidden = false; }
  function updStatus(r) {
    const el = $('upStatus'); el.hidden = false;
    if (!r || r.configured === false) el.textContent = 'Automatic updates aren\u2019t switched on for this copy yet.';
    else if (r.error) el.textContent = 'Couldn\u2019t check: ' + r.error;
    else if (r.update) { el.textContent = 'Afterglow ' + r.update.version + ' is available.'; showUpdate(r.update); }
    else el.textContent = 'You have the latest version.';
  }
  if (window.afterglow) {
    window.afterglow.version().then(v => { $('upVer').textContent = 'Afterglow ' + v; }).catch(() => {});
    window.afterglow.update.onAvailable(showUpdate);
    window.afterglow.update.onProgress(p => { $('updText').textContent = 'Downloading the update\u2026 ' + p + '%'; });
  }
  $('upCheck').onclick = async () => {
    if (!window.afterglow) return;
    $('upStatus').hidden = false; $('upStatus').textContent = 'Checking\u2026';
    updStatus(await window.afterglow.update.check().catch(e => ({ configured: true, error: e.message })));
  };
  $('updNow').onclick = async () => {
    $('updNow').disabled = true; $('updText').textContent = 'Downloading the update\u2026';
    try { await window.afterglow.update.install(); $('updText').textContent = 'Installing. Afterglow will reopen by itself.'; }
    catch (e) { $('updText').textContent = e.message || 'The update didn\u2019t download.'; $('updNow').disabled = false; }
  };
  $('updLater').onclick = () => { $('updBanner').hidden = true; };

  // ---------- boot ----------
  resize(); renderModes(); setMode(mode); startDemo(); renderSwatches(); applyColor(); poke();
  requestAnimationFrame(frame);
})();
