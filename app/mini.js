// Floating lyrics bar: shows the current line (words light up as they're sung) and the next one.
(() => {
  const $ = id => document.getElementById(id);
  const root = document.documentElement;
  let lastKey = '';
  const A = window.afterglow;
  if (!A) return;
  A.onFx(d => {
    if (d.color) root.style.setProperty('--glow', d.color);
    root.style.setProperty('--lv', String(Math.max(0, Math.min(1, d.lv || 0))));
  });
  A.onLyric(d => {
    if (d.font) root.style.setProperty('--font', `"${d.font}", "Helvetica Neue", Arial, sans-serif`);
    $('song').textContent = d.title ? d.title + (d.artist ? '  ·  ' + d.artist : '') : '';
    $('playIcon').setAttribute('d', d.playing ? 'M6 4h4v16H6zm8 0h4v16h-4z' : 'M7 4v16l13-8z');
    const cur = $('cur');
    const key = (d.lineIndex ?? -1) + '|' + (d.words || []).join(' ') + '|' + (d.message || '');
    if (key !== lastKey) {
      lastKey = key; cur.innerHTML = '';
      if (d.words && d.words.length) d.words.forEach((w, i) => { const s = document.createElement('span'); s.textContent = w + (i < d.words.length - 1 ? ' ' : ''); cur.appendChild(s); });
      else cur.textContent = d.message || '\u266A';
    }
    const spans = cur.children, vis = d.vis || 0;
    for (let i = 0; i < spans.length; i++) spans[i].className = i < vis - 1 ? 'on' : i === vis - 1 ? 'now' : '';
    $('next').textContent = d.next || '';
  });
  $('bPrev').onclick = () => A.remote('prev');
  $('bPlay').onclick = () => A.remote('playpause');
  $('bNext').onclick = () => A.remote('next');
  $('bOpen').onclick = () => A.remote('show');
  $('bClose').onclick = () => A.remote('closeMini');
})();
