// Afterglow: the extra lyric styles. Each style draws one frame on the main canvas.
// renderer.js calls window.AfterglowStyles(env) once and gets back { list, draw: { id: fn } }.
// env gives live access to the canvas, the song's lyrics and the shared drawing helpers.
window.AfterglowStyles = function (E) {
  const INK = '#f6eef3', DIM = 'rgba(246,238,243,0.3)', SUNG = 'rgba(246,238,243,0.85)';
  const easeOut = x => 1 - Math.pow(1 - x, 3);
  const easeBack = x => { const c = 1.7; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
  const font = (size, weight = 700, fam) => { E.ctx.font = `${weight} ${Math.max(6, size)}px ${fam || E.FF()}`; };

  function cur(t) {
    const L = E.track().lines, li = E.lineIndexAt(t), line = li >= 0 ? L[li] : null;
    return { L, li, line, vis: line ? E.visCount(line, t) : 0 };
  }
  const age = (line, i, t) => t - line.wt[i];
  const wordColor = (i, vis, col) => i < vis - 1 ? SUNG : i === vis - 1 ? col : DIM;

  // A whole line, centred, shrunk to fit; sung words bright, the newest in the glow colour.
  function row(line, vis, y, size, col, lv, opt = {}) {
    const c = E.ctx, maxW = opt.maxW || E.W * 0.86;
    font(size, opt.weight || 700, opt.fam);
    let sp = c.measureText(' ').width, ws = line.words.map(w => c.measureText(w).width);
    let total = ws.reduce((a, b) => a + b, 0) + sp * (ws.length - 1);
    if (total > maxW) { size *= maxW / total; font(size, opt.weight || 700, opt.fam); sp = c.measureText(' ').width; ws = line.words.map(w => c.measureText(w).width); total = ws.reduce((a, b) => a + b, 0) + sp * (ws.length - 1); }
    let x = E.W / 2 - total / 2; const pos = [];
    c.save(); c.textAlign = 'left'; c.textBaseline = 'middle';
    line.words.forEach((w, i) => {
      const isNow = i === vis - 1;
      c.fillStyle = opt.color ? opt.color(i) : wordColor(i, vis, col);
      c.shadowColor = col; c.shadowBlur = isNow ? 16 + lv * 18 : 0;
      if (!opt.noDraw) c.fillText(w, x, y);
      pos.push({ x, w: ws[i], cx: x + ws[i] / 2 }); x += ws[i] + sp;
    });
    c.restore();
    return { pos, size };
  }
  function nextLine(L, li, y, size = 15) {
    if (!L[li + 1]) return;
    const c = E.ctx; c.save(); font(size * E.fsScale(), 500); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(246,238,243,0.32)';
    c.fillText(L[li + 1].text, E.W / 2, y); c.restore();
  }
  // every word of the song in order, for the styles that show more than one line
  let flatCache = null;
  function flat() {
    if (flatCache && flatCache.v === E.lyrVer()) return flatCache.list;
    const list = []; E.track().lines.forEach((l, li) => l.words.forEach((w, i) => list.push({ w, t: l.wt[i], li, first: i === 0 })));
    flatCache = { v: E.lyrVer(), list }; return list;
  }
  const lastSung = (list, t) => { let g = -1; for (let i = 0; i < list.length; i++) { if (list[i].t <= t) g = i; else break; } return g; };

  // ---------------------------------------------------------------- styles
  const S = {};

  // 1. Orbit: words circle a pulsing sun on tilted rings
  S.orbit = (t, lv, time) => {
    const { L, li, line, vis } = cur(t); const c = E.ctx, col = E.glowColor(), fs = E.fsScale();
    if (!L.length) return E.noLyrics();
    const cx = E.W / 2, cy = E.midY(), R = Math.min(E.W * 0.42, E.stageH() * 0.62);
    c.save();
    for (let k = 0; k < 3; k++) { c.strokeStyle = E.hexA(col, 0.12); c.lineWidth = 1; c.beginPath(); c.ellipse(cx, cy, R * (0.45 + 0.27 * k), R * (0.45 + 0.27 * k) * 0.34, -0.18, 0, 6.283); c.stroke(); }
    const g = c.createRadialGradient(cx, cy, 0, cx, cy, 46 + lv * 30); g.addColorStop(0, '#fff'); g.addColorStop(0.25, col); g.addColorStop(1, E.hexA(col, 0));
    c.fillStyle = g; c.beginPath(); c.arc(cx, cy, 46 + lv * 30, 0, 6.283); c.fill();
    if (line) {
      const r = E.rng(li * 131 + 7); const items = [];
      line.words.forEach((w, i) => {
        if (i >= vis) return;
        const ring = i % 3, a0 = r() * 6.283, sp = (0.22 - ring * 0.05) * (i % 2 ? 1 : -1);
        const a = a0 + time * sp, rx = R * (0.45 + 0.27 * ring), ry = rx * 0.34;
        const x = cx + Math.cos(a) * rx * Math.cos(-0.18) - Math.sin(a) * ry * Math.sin(-0.18), y = cy + Math.cos(a) * rx * Math.sin(-0.18) + Math.sin(a) * ry * Math.cos(-0.18);
        items.push({ w, i, x, y, z: Math.sin(a) });
      });
      items.sort((p, q) => p.z - q.z).forEach(p => {
        const isNow = p.i === vis - 1, pop = easeBack(Math.min(1, age(line, p.i, t) / 0.4)), sc = (0.75 + 0.35 * (p.z + 1) / 2) * pop;
        c.globalAlpha = (0.45 + 0.55 * (p.z + 1) / 2) * E.lineFade(line, t);
        c.fillStyle = isNow ? '#fff' : E.hexA(col, 0.9); E.star(p.x, p.y, (isNow ? 4 : 2.4) * sc, col, isNow ? 18 : 6);
        font((isNow ? 30 : 20) * fs * sc, isNow ? 800 : 600); c.textAlign = 'center'; c.textBaseline = 'bottom';
        c.fillStyle = isNow ? col : SUNG; c.shadowBlur = isNow ? 14 : 0; c.fillText(p.w, p.x, p.y - 8);
      });
    }
    c.restore();
  };

  // 2. Galaxy: the newest word is born in the middle; older words drift out along a spiral
  S.galaxy = (t, lv, time) => {
    const list = flat(); if (!list.length) return E.noLyrics();
    const c = E.ctx, col = E.glowColor(), fs = E.fsScale(), g = lastSung(list, t); if (g < 0) return;
    const cx = E.W / 2, cy = E.midY(), spin = time * 0.05, step = Math.min(E.W, E.stageH()) * 0.034;
    c.save(); c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let k = Math.max(0, g - 140); k <= g; k++) {
      const n = g - k, fresh = Math.min(1, (t - list[k].t) / 0.6);
      const a = n * 2.39996 + spin, rr = step * Math.sqrt(n + 0.6 * (1 - fresh)) * 1.9;
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr * 0.78;
      if (x < -60 || x > E.W + 60 || y < -40 || y > E.stageH() + 40) continue;
      const isNow = n === 0, sz = Math.max(9, (isNow ? 30 : 19 - n * 0.09) * fs);
      c.globalAlpha = Math.max(0.08, 1 - n / 140);
      font(sz, isNow ? 800 : 600); c.fillStyle = isNow ? col : n < 8 ? INK : E.hexA(col, 0.55 + 0.45 * Math.max(0, 1 - n / 60));
      c.shadowColor = col; c.shadowBlur = isNow ? 22 + lv * 20 : n < 4 ? 8 : 0;
      c.fillText(list[k].w, x, y);
    }
    c.restore();
  };

  // 3. Rain: words fall into place; the last line keeps falling away
  S.rain = (t, lv, time) => {
    const { L, li, line, vis } = cur(t); const c = E.ctx, col = E.glowColor(), fs = E.fsScale();
    if (!L.length) return E.noLyrics();
    c.save(); c.strokeStyle = E.hexA(col, 0.16 + lv * 0.12); c.lineWidth = 1;
    const r = E.rng(99);
    for (let i = 0; i < 70; i++) { const x = r() * E.W, sp = 260 + r() * 340, len = 14 + r() * 26, y = ((time * sp + r() * E.H) % (E.H + 60)) - 30; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 2, y + len); c.stroke(); }
    c.restore();
    const drop = (ln, idx, all, out) => {
      const size = 44 * fs; const lay = row(ln, ln.words.length, E.midY(), size, col, lv, { noDraw: true });
      ln.words.forEach((w, i) => {
        if (!all && i >= vis) return;
        const a = all ? 9 : age(ln, i, t), p = Math.min(1, a / 0.55), y0 = -40, y1 = E.midY();
        let y = y0 + (y1 - y0) * easeBack(p);
        if (out) y = y1 + Math.pow(out, 2) * E.H * 1.2 + i * 6 * out;
        c.save(); font(lay.size, 700); c.textAlign = 'left'; c.textBaseline = 'middle';
        c.globalAlpha = out ? Math.max(0, 1 - out) : 1;
        c.fillStyle = all ? SUNG : wordColor(i, vis, col); c.shadowColor = col; c.shadowBlur = (!all && i === vis - 1) ? 18 + lv * 16 : 0;
        c.fillText(w, lay.pos[i].x, y); c.restore();
      });
    };
    if (li > 0 && t - L[li].t < 1.2) drop(L[li - 1], li - 1, true, (t - L[li].t) / 1.2);
    if (line) { drop(line, li, false, 0); nextLine(L, li, E.midY() + 70 * fs); }
  };

  // 4. Typewriter: the line types itself out under a blinking cursor
  S.typewriter = (t, lv) => {
    const { L, li, line } = cur(t); const c = E.ctx, col = E.glowColor(), fs = E.fsScale();
    if (!L.length) return E.noLyrics(); if (!line) return;
    const p = Math.min(1, (t - line.t) / (line.d * 0.85)), txt = line.text.slice(0, Math.round(line.text.length * p));
    let size = 40 * fs; font(size, 600, E.MONO); const full = c.measureText(line.text).width;
    if (full > E.W * 0.86) { size *= E.W * 0.86 / full; font(size, 600, E.MONO); }
    const x0 = E.W / 2 - c.measureText(line.text).width / 2, y = E.midY();
    c.save(); c.textAlign = 'left'; c.textBaseline = 'middle';
    for (let k = 1; k <= 3; k++) { const pl = L[li - k]; if (!pl) break; font(size * (1 - k * 0.14), 500, E.MONO); c.fillStyle = `rgba(246,238,243,${0.45 - k * 0.12})`; c.fillText(pl.text, E.W / 2 - c.measureText(pl.text).width / 2, y - k * size * 1.5); }
    font(size, 600, E.MONO); c.fillStyle = INK; c.shadowColor = col; c.shadowBlur = 10 + lv * 10; c.fillText(txt, x0, y);
    const cw = c.measureText(txt).width;
    if ((performance.now() / 480 | 0) % 2 === 0 || p < 1) { c.fillStyle = col; c.shadowBlur = 16; c.fillRect(x0 + cw + 3, y - size * 0.55, size * 0.55, size * 1.1); }
    c.restore();
  };

  // 5. Neon sign: unlit glass tubes that buzz on, word by word
  S.neon = (t, lv, time) => {
    const { L, li, line, vis } = cur(t); const c = E.ctx, col = E.glowColor(), fs = E.fsScale();
    if (!L.length) return E.noLyrics(); if (!line) return;
    const lay = row(line, vis, E.midY(), 64 * fs, col, lv, { noDraw: true, weight: 600 });
    c.save(); c.textAlign = 'left'; c.textBaseline = 'middle'; font(lay.size, 600); c.lineJoin = 'round';
    line.words.forEach((w, i) => {
      const p = lay.pos[i]; let on = i < vis;
      if (on) { const a = age(line, i, t); if (a < 0.45 && Math.sin(a * 90 + i) > 0.2) on = false; }
      if (on && Math.random() < 0.004) on = false; // the odd flicker of a real sign
      c.lineWidth = Math.max(2, lay.size * 0.07);
      if (on) {
        c.strokeStyle = col; c.shadowColor = col; c.shadowBlur = 26 + lv * 26; c.strokeText(w, p.x, E.midY());
        c.shadowBlur = 8; c.fillStyle = '#fff'; c.globalAlpha = 0.92; c.fillText(w, p.x, E.midY()); c.globalAlpha = 1;
      } else { c.shadowBlur = 0; c.strokeStyle = 'rgba(255,255,255,0.09)'; c.strokeText(w, p.x, E.midY()); }
    });
    c.restore();
    nextLine(L, li, E.midY() + lay.size * 1.3);
  };

  // 6. Bounce: a ball hops along the words, karaoke style
  S.bounce = (t, lv) => {
    const { L, li, line, vis } = cur(t); const c = E.ctx, col = E.glowColor(), fs = E.fsScale();
    if (!L.length) return E.noLyrics(); if (!line) return;
    const y = E.midY() + 20, lay = row(line, vis, y, 46 * fs, col, lv);
    let bx, by; const i = Math.max(0, vis - 1);
    if (vis === 0) { bx = lay.pos[0].cx; by = y - lay.size * 1.2; }
    else {
      const t0 = line.wt[i], t1 = line.wt[i + 1] != null ? line.wt[i + 1] : t0 + 0.6, p = Math.min(1, (t - t0) / Math.max(0.15, t1 - t0));
      const a = lay.pos[i].cx, b = lay.pos[i + 1] ? lay.pos[i + 1].cx : a;
      bx = a + (b - a) * p; by = y - lay.size * 0.8 - Math.sin(p * Math.PI) * lay.size * 1.1;
    }
    c.save(); c.fillStyle = '#fff'; E.star(bx, by, 7 + lv * 3, col, 26 + lv * 20); c.restore();
    nextLine(L, li, y + lay.size * 1.4);
  };

  // 7. Wave: the line rides a sine wave that swells with the beat
  S.wave = (t, lv, time) => {
    const { L, li, line, vis } = cur(t); const c = E.ctx, col = E.glowColor(), fs = E.fsScale();
    if (!L.length) return E.noLyrics();
    const A = 26 + lv * 70, k = 6.283 / (E.W * 0.7), y0 = E.midY(), yAt = x => y0 + Math.sin(x * k + time * 1.6) * A;
    c.save(); c.strokeStyle = E.hexA(col, 0.55); c.lineWidth = 2; c.shadowColor = col; c.shadowBlur = 14;
    c.beginPath(); for (let x = 0; x <= E.W; x += 8) { x ? c.lineTo(x, yAt(x) + 26 * fs) : c.moveTo(x, yAt(x) + 26 * fs); } c.stroke();
    if (line) {
      const n = line.words.length, span = E.W * 0.82;
      line.words.forEach((w, i) => {
        const x = E.W * 0.09 + span * (n === 1 ? 0.5 : i / (n - 1)), y = yAt(x), slope = Math.atan(Math.cos(x * k + time * 1.6) * A * k);
        const isNow = i === vis - 1; font((isNow ? 34 : 26) * fs, 700);
        c.save(); c.translate(x, y); c.rotate(slope); c.textAlign = 'center'; c.textBaseline = 'alphabetic';
        c.fillStyle = wordColor(i, vis, col); c.shadowBlur = isNow ? 18 + lv * 16 : 0; c.fillText(w, 0, 0); c.restore();
      });
    }
    c.restore();
  };

  // 8. Bubbles: each word floats up in its own bubble, then pops
  S.bubbles = (t, lv, time) => {
    const { L, li } = cur(t); const c = E.ctx, col = E.glowColor(), fs = E.fsScale();
    if (!L.length) return E.noLyrics(); if (li < 0) return;
    const SH = E.stageH(), life = 7;
    c.save(); c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let k = Math.max(0, li - 2); k <= li; k++) {
      const ln = L[k], r = E.rng(k * 977 + 3);
      ln.words.forEach((w, i) => {
        const a = t - ln.wt[i], x0 = E.W * (0.12 + r() * 0.76), wob = r() * 6.283; if (a < 0 || a > life + 0.5) return;
        font(20 * fs, 700); const rad = Math.max(30, c.measureText(w).width / 2 + 16) * (0.9 + lv * 0.12);
        const y = SH - 40 - a * (SH * 0.13) - r() * 40, x = x0 + Math.sin(time * 1.3 + wob) * 18;
        if (a > life) { const p = (a - life) / 0.5; c.strokeStyle = E.hexA(col, 0.6 * (1 - p)); c.lineWidth = 2; c.beginPath(); c.arc(x, y, rad * (1 + p * 0.8), 0, 6.283); c.stroke(); return; }
        const isNow = k === li && i === E.visCount(ln, t) - 1;
        const g = c.createRadialGradient(x - rad * 0.35, y - rad * 0.35, rad * 0.1, x, y, rad); g.addColorStop(0, 'rgba(255,255,255,0.18)'); g.addColorStop(0.7, E.hexA(col, 0.08)); g.addColorStop(1, E.hexA(col, 0.32));
        c.fillStyle = g; c.beginPath(); c.arc(x, y, rad * easeBack(Math.min(1, a / 0.4)), 0, 6.283); c.fill();
        c.strokeStyle = E.hexA(col, isNow ? 0.9 : 0.4); c.lineWidth = isNow ? 2 : 1; c.shadowColor = col; c.shadowBlur = isNow ? 20 : 0; c.stroke();
        c.fillStyle = isNow ? '#fff' : SUNG; c.shadowBlur = isNow ? 12 : 0; c.fillText(w, x, y);
      });
    }
    c.restore();
  };

  // 9. Fireworks: every word launches, bursts, and hangs in the sky
  S.fireworks = (t, lv) => {
    const { L, li, line, vis } = cur(t); const c = E.ctx, col = E.glowColor(), fs = E.fsScale();
    if (!L.length) return E.noLyrics(); if (!line) return;
    const SH = E.stageH(), r = E.rng(li * 613 + 11), n = line.words.length;
    c.save(); c.textAlign = 'center'; c.textBaseline = 'middle';
    line.words.forEach((w, i) => {
      const tx = E.W * (0.12 + 0.76 * (n === 1 ? 0.5 : i / (n - 1))) + (r() - 0.5) * 40, ty = SH * (0.22 + r() * 0.42), hue = r();
      if (i >= vis) return;
      const a = age(line, i, t), launch = 0.38, sx = tx + (r() - 0.5) * 120;
      if (a < launch) { const p = easeOut(a / launch), x = sx + (tx - sx) * p, y = SH + 20 + (ty - SH - 20) * p; c.fillStyle = '#fff'; E.star(x, y, 3, col, 14); c.strokeStyle = E.hexA(col, 0.5); c.lineWidth = 2; c.beginPath(); c.moveTo(x, y); c.lineTo(x - (tx - sx) * 0.06, y + 40); c.stroke(); return; }
      const b = a - launch, rays = 26;
      if (b < 1.4) {
        const pr = easeOut(Math.min(1, b / 1.1)), fade = Math.max(0, 1 - b / 1.4);
        for (let k = 0; k < rays; k++) { const ang = k / rays * 6.283 + hue, d = (70 + lv * 40) * pr * (0.8 + (k % 3) * 0.12); c.fillStyle = E.hexA(k % 2 ? col : '#ffffff', fade); c.beginPath(); c.arc(tx + Math.cos(ang) * d, ty + Math.sin(ang) * d + b * b * 22, 2.2, 0, 6.283); c.fill(); }
      }
      const isNow = i === vis - 1; font((isNow ? 30 : 22) * fs * easeBack(Math.min(1, b / 0.35)), 800);
      c.fillStyle = isNow ? '#fff' : SUNG; c.shadowColor = col; c.shadowBlur = isNow ? 22 + lv * 20 : 6; c.fillText(w, tx, ty);
    });
    c.restore();
  };

  // 10. Warp: words rush at you out of a starfield tunnel
  S.warp = (t, lv, time) => {
    const { L, li, line, vis } = cur(t); const c = E.ctx, col = E.glowColor(), fs = E.fsScale();
    const cx = E.W / 2, cy = E.midY(), r = E.rng(5);
    c.save(); c.lineCap = 'round';
    for (let i = 0; i < 160; i++) {
      const ang = r() * 6.283, sp = 0.25 + r() * 0.75, z = ((time * sp * (0.6 + lv) + r()) % 1), d = z * z * Math.max(E.W, E.H) * 0.7, len = 6 + z * 40 * (0.5 + lv);
      c.strokeStyle = E.hexA(i % 5 ? '#ffffff' : col, z * 0.7); c.lineWidth = 0.6 + z * 1.6;
      c.beginPath(); c.moveTo(cx + Math.cos(ang) * d, cy + Math.sin(ang) * d); c.lineTo(cx + Math.cos(ang) * (d + len), cy + Math.sin(ang) * (d + len)); c.stroke();
    }
    c.restore();
    if (!L.length) return E.noLyrics(); if (!line) return;
    const rr = E.rng(li * 37 + 1);
    c.save(); c.textAlign = 'center'; c.textBaseline = 'middle';
    line.words.forEach((w, i) => {
      const ang = rr() * 6.283, dist = 0.22 + rr() * 0.22; if (i >= vis) return;
      const p = easeOut(Math.min(1, age(line, i, t) / 0.9)), x = cx + Math.cos(ang) * dist * E.W * p, y = cy + Math.sin(ang) * dist * E.stageH() * 0.9 * p;
      const isNow = i === vis - 1; font((10 + (isNow ? 30 : 22) * p) * fs, 800);
      c.globalAlpha = E.lineFade(line, t) * (0.3 + 0.7 * p); c.fillStyle = isNow ? '#fff' : SUNG; c.shadowColor = col; c.shadowBlur = isNow ? 20 + lv * 20 : 0; c.fillText(w, x, y);
    });
    c.restore();
  };

  // 11. Stack: words drop like blocks and the song builds a tower
  S.stack = (t, lv) => {
    const { L, li, vis } = cur(t); const c = E.ctx, col = E.glowColor(), fs = E.fsScale();
    if (!L.length) return E.noLyrics(); if (li < 0) return;
    const SH = E.stageH(), bh = 46 * fs, gap = 8, rows = Math.max(2, Math.floor((SH - 80) / (bh + gap)));
    c.save(); c.textAlign = 'center'; c.textBaseline = 'middle'; font(20 * fs, 700);
    for (let k = Math.max(0, li - rows + 1); k <= li; k++) {
      const ln = L[k], depth = li - k, yRow = SH - 30 - bh / 2 - depth * (bh + gap), shown = k === li ? vis : ln.words.length;
      const widths = ln.words.map(w => c.measureText(w).width + 26); let total = widths.reduce((a, b) => a + b, 0) + gap * (widths.length - 1);
      const sc = Math.min(1, E.W * 0.9 / total); let x = E.W / 2 - total * sc / 2;
      ln.words.forEach((w, i) => {
        const bw = widths[i] * sc; if (i >= shown) { x += bw + gap * sc; return; }
        const a = k === li ? age(ln, i, t) : 9, p = easeBack(Math.min(1, a / 0.45)), y = -60 + (yRow + 60) * p;
        const isNow = k === li && i === vis - 1;
        c.fillStyle = k === li ? E.hexA(col, isNow ? 0.95 : 0.55) : E.hexA(col, Math.max(0.08, 0.32 - depth * 0.05));
        c.shadowColor = col; c.shadowBlur = isNow ? 20 + lv * 16 : 0;
        c.beginPath(); if (c.roundRect) c.roundRect(x, y - bh / 2, bw, bh, 8); else c.rect(x, y - bh / 2, bw, bh); c.fill();
        c.shadowBlur = 0; c.fillStyle = isNow ? '#140812' : k === li ? '#fff' : 'rgba(246,238,243,0.55)'; c.save(); font(20 * fs * sc, 700); c.fillText(w, x + bw / 2, y); c.restore();
        x += bw + gap * sc;
      });
    }
    c.restore();
  };

  // 12. Ring: the line wraps around a slowly turning circle
  S.ring = (t, lv, time) => {
    const { L, li, line, vis } = cur(t); const c = E.ctx, col = E.glowColor(), fs = E.fsScale();
    if (!L.length) return E.noLyrics(); if (!line) return;
    const cx = E.W / 2, cy = E.midY(), R = Math.min(E.W, E.stageH()) * 0.3 * (1 + lv * 0.04);
    const chars = []; line.words.forEach((w, i) => { [...w].forEach(ch => chars.push({ ch, i })); if (i < line.words.length - 1) chars.push({ ch: ' ', i }); });
    const n = chars.length, size = Math.min(34, (6.283 * R) / Math.max(n, 18) * 1.5) * fs, rot = -Math.PI / 2 + time * 0.12;
    c.save(); c.strokeStyle = E.hexA(col, 0.15); c.lineWidth = 1; c.beginPath(); c.arc(cx, cy, R - size * 0.9, 0, 6.283); c.stroke();
    font(size, 700); c.textAlign = 'center'; c.textBaseline = 'middle';
    chars.forEach((o, k) => {
      const a = rot + k / Math.max(n, 18) * 6.283; c.save(); c.translate(cx + Math.cos(a) * R, cy + Math.sin(a) * R); c.rotate(a + Math.PI / 2);
      c.fillStyle = wordColor(o.i, vis, col); c.shadowColor = col; c.shadowBlur = o.i === vis - 1 ? 14 : 0; c.fillText(o.ch, 0, 0); c.restore();
    });
    if (vis > 0) { const w = line.words[vis - 1]; font(Math.min(60, R * 0.5) * fs, 800); c.fillStyle = col; c.shadowColor = col; c.shadowBlur = 24 + lv * 20; c.globalAlpha = easeOut(Math.min(1, age(line, vis - 1, t) / 0.3)); c.fillText(w, cx, cy); }
    c.restore();
  };

  // 13. Echo: the newest word huge in the middle, the ones before it fading back
  S.echo = (t, lv) => {
    const { L, li, line, vis } = cur(t); const c = E.ctx, col = E.glowColor(), fs = E.fsScale();
    if (!L.length) return E.noLyrics(); if (!line || !vis) return;
    const cx = E.W / 2, cy = E.midY() + 30;
    c.save(); c.textAlign = 'center'; c.textBaseline = 'middle';
    const base = 110 * fs, sizes = [], ys = []; let y = cy;
    for (let k = 0; k <= Math.min(vis - 1, 6); k++) { const sz = base * Math.pow(0.66, k); if (k) y -= (sizes[k - 1] * 0.5 + sz * 0.5) * 1.05; sizes.push(sz); ys.push(y); }
    for (let k = sizes.length - 1; k >= 0; k--) {
      const i = vis - 1 - k, p = k === 0 ? easeBack(Math.min(1, age(line, i, t) / 0.35)) : 1;
      let size = sizes[k] * p; font(size, 800); const wd = c.measureText(line.words[i]).width; if (wd > E.W * 0.9) { size *= E.W * 0.9 / wd; font(size, 800); }
      if (ys[k] < 50) continue;
      c.globalAlpha = Math.pow(0.6, k); c.fillStyle = k === 0 ? INK : E.hexA(col, 0.9); c.shadowColor = col; c.shadowBlur = k === 0 ? 30 + lv * 30 : 0;
      c.fillText(line.words[i], cx + (k % 2 ? 1 : -1) * k * 10, ys[k]);
    }
    c.restore();
    nextLine(L, li, E.stageH() - 30);
  };

  // 14. Kinetic: big, tilted, scattered typography that slams in
  S.kinetic = (t, lv) => {
    const { L, li, line, vis } = cur(t); const c = E.ctx, col = E.glowColor(), fs = E.fsScale();
    if (!L.length) return E.noLyrics(); if (!line) return;
    const r = E.rng(li * 4099 + 17), n = line.words.length, SH = E.stageH();
    c.save(); c.textAlign = 'center'; c.textBaseline = 'middle';
    line.words.forEach((w, i) => {
      const big = w.length > 4 || r() < 0.3, sz = (big ? 70 + r() * 40 : 34 + r() * 18) * fs * Math.min(1, 7 / n + 0.35);
      const x = E.W * (0.16 + 0.68 * ((i + 0.5) / n)) + (r() - 0.5) * 60, y = SH * (0.28 + r() * 0.44), rot = (r() - 0.5) * 0.5, fill = r() < 0.4;
      if (i >= vis) return;
      const a = age(line, i, t), p = Math.min(1, a / 0.28), sc = 1.7 - 0.7 * easeOut(p), isNow = i === vis - 1;
      c.save(); c.translate(x, y); c.rotate(rot * easeOut(p)); c.scale(sc, sc); c.globalAlpha = p * E.lineFade(line, t);
      font(sz, 900); c.shadowColor = col; c.shadowBlur = isNow ? 26 + lv * 20 : 0;
      if (fill || isNow) { c.fillStyle = isNow ? col : INK; c.fillText(w, 0, 0); } else { c.strokeStyle = E.hexA(col, 0.9); c.lineWidth = 2; c.strokeText(w, 0, 0); }
      c.restore();
    });
    c.restore();
  };

  // 15. Word wall: the whole song as a page of words that light up as they're sung
  let wallCache = null;
  S.wall = (t, lv) => {
    const list = flat(); if (!list.length) return E.noLyrics();
    const c = E.ctx, col = E.glowColor(), fs = E.fsScale(), size = 22 * fs, lh = size * 1.7, maxW = Math.min(E.W * 0.86, 1100), x0 = (E.W - maxW) / 2;
    const key = E.lyrVer() + '|' + E.W + '|' + size + '|' + E.FF();
    if (!wallCache || wallCache.key !== key) {
      font(size, 700); const sp = c.measureText(' ').width; let x = 0, y = 0; const pos = [];
      list.forEach(o => { const w = c.measureText(o.w).width; if (o.first && pos.length) { x += sp * 2.2; } if (x + w > maxW) { x = 0; y += lh; } pos.push({ x, y, w }); x += w + sp; });
      wallCache = { key, pos };
    }
    const g = lastSung(list, t), focus = g >= 0 ? wallCache.pos[g].y : 0;
    const scroll = (S.wall.cam = (S.wall.cam == null ? focus : S.wall.cam + (focus - S.wall.cam) * 0.08));
    const top = E.midY() - scroll;
    c.save(); font(size, 700); c.textAlign = 'left'; c.textBaseline = 'middle';
    list.forEach((o, k) => {
      const p = wallCache.pos[k], y = top + p.y; if (y < 20 || y > E.stageH() + 10) return;
      const isNow = k === g, sung = k < g;
      c.fillStyle = isNow ? col : sung ? SUNG : 'rgba(246,238,243,0.16)'; c.shadowColor = col; c.shadowBlur = isNow ? 18 + lv * 16 : 0;
      c.fillText(o.w, x0 + p.x, y);
    });
    c.restore();
  };

  // 16. Ripple: words surface from rings spreading across dark water
  S.ripple = (t, lv) => {
    const { L, li } = cur(t); const c = E.ctx, col = E.glowColor(), fs = E.fsScale();
    if (!L.length) return E.noLyrics(); if (li < 0) return;
    const SH = E.stageH();
    c.save(); c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let k = Math.max(0, li - 1); k <= li; k++) {
      const ln = L[k], r = E.rng(k * 311 + 2), fade = k === li ? E.lineFade(ln, t) : Math.max(0, 1 - (t - L[li].t) / 1.5);
      ln.words.forEach((w, i) => {
        const x = E.W * (0.12 + r() * 0.76), y = SH * (0.2 + r() * 0.6), a = t - ln.wt[i]; if (a < 0) return;
        for (let q = 0; q < 3; q++) { const ra = (a - q * 0.18) * 120; if (ra <= 0 || ra > 320) continue; c.strokeStyle = E.hexA(col, Math.max(0, 0.6 - ra / 320 * 0.6) * fade); c.lineWidth = 1.5; c.beginPath(); c.ellipse(x, y, ra, ra * 0.38, 0, 0, 6.283); c.stroke(); }
        const isNow = k === li && i === E.visCount(ln, t) - 1; font((isNow ? 30 : 22) * fs, 700);
        c.globalAlpha = Math.min(1, a / 0.4) * fade; c.fillStyle = isNow ? '#fff' : SUNG; c.shadowColor = col; c.shadowBlur = isNow ? 20 + lv * 16 : 0; c.fillText(w, x, y); c.globalAlpha = 1;
      });
    }
    c.restore();
  };

  // 17. Glitch: an RGB-split, sliced-up line that jolts on the beat
  S.glitch = (t, lv, time) => {
    const { L, li, line, vis } = cur(t); const c = E.ctx, col = E.glowColor(), fs = E.fsScale();
    if (!L.length) return E.noLyrics(); if (!line) return;
    const y = E.midY(), lay = row(line, vis, y, 58 * fs, col, lv, { noDraw: true, weight: 800 }), tick = Math.floor(time * 14), r = E.rng(tick), amp = 3 + lv * 14;
    const draw = (color, dx, dy) => { c.save(); font(lay.size, 800); c.textAlign = 'left'; c.textBaseline = 'middle'; line.words.forEach((w, i) => { if (i >= vis) { c.fillStyle = 'rgba(246,238,243,0.12)'; } else c.fillStyle = color; c.fillText(w, lay.pos[i].x + dx, y + dy); }); c.restore(); };
    c.save(); c.globalCompositeOperation = 'lighter';
    draw('rgba(255,40,80,0.8)', -amp * 0.6, 0); draw('rgba(40,220,255,0.8)', amp * 0.6, 1);
    c.globalCompositeOperation = 'source-over';
    const bands = 7, top = y - lay.size, h = lay.size * 2 / bands;
    for (let b = 0; b < bands; b++) { c.save(); c.beginPath(); c.rect(0, top + b * h, E.W, h); c.clip(); draw(INK, r() < 0.35 ? (r() - 0.5) * amp * 4 : 0, 0); c.restore(); }
    c.fillStyle = 'rgba(0,0,0,0.22)'; for (let sy = 0; sy < E.stageH(); sy += 3) c.fillRect(0, sy, E.W, 1);
    if (r() < 0.15 + lv * 0.2) { c.fillStyle = E.hexA(col, 0.35); c.fillRect(0, top + r() * lay.size * 2, E.W, 2 + r() * 6); }
    c.restore();
  };

  // 18. Comet: each word streaks in on a glowing tail and settles on a curve
  S.comet = (t, lv) => {
    const { L, li, line, vis } = cur(t); const c = E.ctx, col = E.glowColor(), fs = E.fsScale();
    if (!L.length) return E.noLyrics(); if (!line) return;
    const n = line.words.length, SH = E.stageH(), r = E.rng(li * 53 + 9), bend = (r() - 0.5) * SH * 0.4;
    const P = i => { const u = n === 1 ? 0.5 : i / (n - 1); return { x: E.W * (0.1 + 0.8 * u), y: SH * 0.5 + Math.sin(u * Math.PI) * bend - (u - 0.5) * SH * 0.15 }; };
    c.save(); c.strokeStyle = E.hexA(col, 0.18); c.lineWidth = 1; c.setLineDash([2, 6]); c.beginPath();
    for (let i = 0; i < Math.max(1, vis); i++) { const p = P(i); i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y); } c.stroke(); c.setLineDash([]);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    line.words.forEach((w, i) => {
      if (i >= vis) return;
      const to = P(i), from = i ? P(i - 1) : { x: -40, y: to.y - 80 }, a = age(line, i, t), p = easeOut(Math.min(1, a / 0.5));
      const x = from.x + (to.x - from.x) * p, y = from.y + (to.y - from.y) * p - Math.sin(p * Math.PI) * 50;
      if (p < 1) { for (let k = 1; k <= 14; k++) { const q = Math.max(0, p - k * 0.035), tx = from.x + (to.x - from.x) * q, ty = from.y + (to.y - from.y) * q - Math.sin(q * Math.PI) * 50; c.fillStyle = E.hexA(col, 0.5 * (1 - k / 14)); c.beginPath(); c.arc(tx, ty, 4 * (1 - k / 14) + 1, 0, 6.283); c.fill(); } }
      const isNow = i === vis - 1; c.fillStyle = '#fff'; E.star(x, y, isNow ? 4 + lv * 2 : 2.2, col, isNow ? 22 : 6);
      font((isNow ? 26 : 18) * fs, 700); c.globalAlpha = p; c.fillStyle = isNow ? col : SUNG; c.shadowBlur = isNow ? 16 : 0; c.fillText(w, x, y - 22); c.globalAlpha = 1;
    });
    c.restore();
  };

  // 19. Heartbeat: a monitor trace that spikes on every word
  S.heartbeat = (t, lv) => {
    const list = flat(); const c = E.ctx, col = E.glowColor(), fs = E.fsScale();
    if (!list.length) return E.noLyrics();
    const SH = E.stageH(), y0 = SH * 0.58, win = 6, xAt = tt => E.W * 0.92 - (t - tt) / win * E.W * 0.84, amp = 70 + lv * 50;
    c.save(); c.strokeStyle = E.hexA(col, 0.07); c.lineWidth = 1;
    for (let x = 0; x < E.W; x += 40) { c.beginPath(); c.moveTo(x, 40); c.lineTo(x, SH); c.stroke(); }
    for (let y = 40; y < SH; y += 40) { c.beginPath(); c.moveTo(0, y); c.lineTo(E.W, y); c.stroke(); }
    const beats = list.filter(o => o.t <= t && o.t > t - win - 0.5);
    const spike = d => { if (d < 0 || d > 0.32) return 0; const u = d / 0.32; return u < 0.15 ? -u / 0.15 * 0.15 : u < 0.3 ? -0.15 + (u - 0.15) / 0.15 * 1.15 : u < 0.45 ? 1 - (u - 0.3) / 0.15 * 1.4 : u < 0.6 ? -0.4 + (u - 0.45) / 0.15 * 0.4 : 0; };
    c.strokeStyle = col; c.lineWidth = 2.4; c.shadowColor = col; c.shadowBlur = 14; c.beginPath();
    for (let x = E.W * 0.08; x <= E.W * 0.92; x += 2) { const tt = t - (E.W * 0.92 - x) / (E.W * 0.84) * win; let v = 0; for (const b of beats) { const s = spike(tt - b.t); if (s) { v = s; break; } } const y = y0 - v * amp; x === E.W * 0.08 ? c.moveTo(x, y) : c.lineTo(x, y); }
    c.stroke();
    c.fillStyle = '#fff'; E.star(E.W * 0.92, y0, 4 + lv * 3, col, 24);
    c.textAlign = 'center'; c.textBaseline = 'bottom';
    beats.forEach((b, k) => { const x = xAt(b.t) + 0.1 * E.W * 0.84 / win, isNow = k === beats.length - 1; font((isNow ? 22 : 16) * fs, isNow ? 800 : 600); c.globalAlpha = Math.max(0.15, 1 - (t - b.t) / win); c.fillStyle = isNow ? col : SUNG; c.shadowBlur = isNow ? 14 : 0; c.fillText(b.w, x, y0 - amp - 14); });
    c.restore();
  };

  // 20. Cinema: letterboxed, blurred cover behind, film-style subtitles
  let blurKey = '', blurCanvas = null;
  S.cinema = (t, lv) => {
    const { L, li, line, vis } = cur(t); const c = E.ctx, col = E.glowColor(), fs = E.fsScale(), img = E.art();
    if (img && img.complete && img.naturalWidth) {
      const key = img.src.slice(0, 64) + img.src.length + '|' + E.W + 'x' + E.H;
      if (key !== blurKey) {
        blurKey = key; blurCanvas = document.createElement('canvas'); blurCanvas.width = Math.max(1, E.W / 4 | 0); blurCanvas.height = Math.max(1, E.H / 4 | 0);
        const b = blurCanvas.getContext('2d'); b.filter = 'blur(10px) saturate(1.3)'; const s = Math.max(blurCanvas.width, blurCanvas.height) * 1.2;
        b.drawImage(img, (blurCanvas.width - s) / 2, (blurCanvas.height - s) / 2, s, s);
      }
      c.save(); c.globalAlpha = 0.42 + lv * 0.08; c.drawImage(blurCanvas, 0, 0, E.W, E.H); c.restore();
    }
    const bar = E.H * 0.11; c.save(); c.fillStyle = '#000'; c.fillRect(0, 0, E.W, bar); c.fillRect(0, E.H - bar, E.W, bar); c.restore();
    if (!L.length) return E.noLyrics(); if (!line) return;
    const y = E.stageH() - 80 * fs; c.save();
    const lay = row(line, vis, y, 34 * fs, col, lv, { noDraw: true, weight: 600 });
    const x0 = lay.pos[0].x - 18, x1 = lay.pos[lay.pos.length - 1].x + lay.pos[lay.pos.length - 1].w + 18;
    c.fillStyle = 'rgba(0,0,0,0.55)'; c.beginPath(); if (c.roundRect) c.roundRect(x0, y - lay.size * 0.85, x1 - x0, lay.size * 1.7, 8); else c.rect(x0, y - lay.size * 0.85, x1 - x0, lay.size * 1.7); c.fill();
    row(line, vis, y, 34 * fs, col, lv, { weight: 600, color: i => i < vis ? '#fff7d6' : 'rgba(255,247,214,0.35)' });
    if (li > 0 && t - line.t < 0.6) { c.globalAlpha = 1 - (t - line.t) / 0.6; font(26 * fs, 500); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(255,247,214,0.5)'; c.fillText(L[li - 1].text, E.W / 2, y - lay.size * 1.9); }
    c.restore();
  };

  return {
    list: [
      ['orbit', 'Orbit'], ['galaxy', 'Galaxy'], ['rain', 'Rain'], ['typewriter', 'Typewriter'], ['neon', 'Neon sign'],
      ['bounce', 'Bounce'], ['wave', 'Wave'], ['bubbles', 'Bubbles'], ['fireworks', 'Fireworks'], ['warp', 'Warp'],
      ['stack', 'Stack'], ['ring', 'Ring'], ['echo', 'Echo'], ['kinetic', 'Kinetic'], ['wall', 'Word wall'],
      ['ripple', 'Ripple'], ['glitch', 'Glitch'], ['comet', 'Comet'], ['heartbeat', 'Heartbeat'], ['cinema', 'Cinema']
    ],
    draw: S
  };
};
