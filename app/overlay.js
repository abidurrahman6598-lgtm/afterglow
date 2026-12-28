// Draws the neon edge glow around the whole screen. The main window sends the beat level and colour ~30 times a second.
(() => {
  const cvs = document.getElementById('c'), ctx = cvs.getContext('2d');
  let W = 0, H = 0;
  const st = { lv: 0.3, color: '#ff2d8a', intensity: 70, react: 65, notch: true, at: 0 };
  let level = 0.3;
  function resize() { W = innerWidth; H = innerHeight; cvs.width = W; cvs.height = H; }
  addEventListener('resize', resize); resize();
  if (window.afterglow) window.afterglow.onFx(d => { Object.assign(st, d); st.at = performance.now(); });

  function hexA(hex, a) { const h = String(hex).replace('#', ''); const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16) || 0; return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; }
  function framePath(inset, r, notch) {
    const x0 = inset, y0 = inset, x1 = W - inset, y1 = H - inset, cx = W / 2; const p = new Path2D();
    p.moveTo(x0 + r, y0);
    if (notch) {
      const nw = Math.min(220, W * 0.16), nd = Math.min(30, H * 0.03), nr = 10;
      p.lineTo(cx - nw / 2 - nr, y0); p.quadraticCurveTo(cx - nw / 2, y0, cx - nw / 2, y0 + nr);
      p.lineTo(cx - nw / 2, y0 + nd - nr); p.quadraticCurveTo(cx - nw / 2, y0 + nd, cx - nw / 2 + nr, y0 + nd);
      p.lineTo(cx + nw / 2 - nr, y0 + nd); p.quadraticCurveTo(cx + nw / 2, y0 + nd, cx + nw / 2, y0 + nd - nr);
      p.lineTo(cx + nw / 2, y0 + nr); p.quadraticCurveTo(cx + nw / 2, y0, cx + nw / 2 + nr, y0);
    }
    p.lineTo(x1 - r, y0); p.quadraticCurveTo(x1, y0, x1, y0 + r); p.lineTo(x1, y1 - r); p.quadraticCurveTo(x1, y1, x1 - r, y1);
    p.lineTo(x0 + r, y1); p.quadraticCurveTo(x0, y1, x0, y1 - r); p.lineTo(x0, y0 + r); p.quadraticCurveTo(x0, y0, x0 + r, y0);
    return p;
  }
  let lastDraw = 0;
  function frame(ms) {
    requestAnimationFrame(frame);
    if (ms - lastDraw < 30) return; // ~30 fps is plenty for a glow and keeps the GPU cool
    lastDraw = ms;
    const time = ms / 1000;
    const target = performance.now() - st.at > 2000 ? 0.3 : st.lv;   // no signal: settle to a calm idle glow
    level += (target - level) * (target > level ? 0.5 : 0.12);
    ctx.clearRect(0, 0, W, H);
    const col = st.color, k = st.intensity / 100, react = st.react / 100;
    const e = k * ((1 - react) * 0.75 + react * level * 1.15);
    const path = framePath(1, 14, st.notch);
    let stroke = col;
    if (ctx.createConicGradient) {
      const g = ctx.createConicGradient(time * 0.25, W / 2, H / 2); const stops = 8;
      for (let i = 0; i <= stops; i++) { const k2 = i % stops; g.addColorStop(i / stops, hexA(col, Math.min(1, 0.55 + 0.45 * Math.sin(k2 * 1.9 + time * 0.6 + Math.sin(k2 * 3.1))))); }
      stroke = g;
    }
    ctx.save(); ctx.lineJoin = 'round'; ctx.strokeStyle = stroke; ctx.shadowColor = col;
    ctx.globalAlpha = Math.min(1, 0.22 + e * 0.55); ctx.lineWidth = 8 + e * 22; ctx.shadowBlur = 40 + e * 60; ctx.stroke(path);
    ctx.globalAlpha = Math.min(1, 0.45 + e * 0.6); ctx.lineWidth = 2.5 + e * 3.5; ctx.shadowBlur = 14 + e * 20; ctx.stroke(path);
    ctx.globalAlpha = Math.min(1, 0.3 + e * 0.5); ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1; ctx.shadowBlur = 6; ctx.stroke(path);
    ctx.restore();
  }
  requestAnimationFrame(frame);
})();
