"""Third pass over app/index.html + app/renderer.js: desktop features.
Screen glow + lyrics bar feeds, real PC sound, tray/hotkey commands, tap-to-time, lyric cards,
Discord status and updates."""
import sys

out_dir = sys.argv[1]
html = open(f"{out_dir}/index.html", encoding="utf-8").read()
js = open(f"{out_dir}/renderer.js", encoding="utf-8").read()


def once(text, old, new, label):
    n = text.count(old)
    if n != 1:
        raise SystemExit(f"[{label}] expected 1 match, found {n}")
    return text.replace(old, new)


# ---------- HTML ----------
html = once(html, '<button class="chip" id="setBtn" aria-label="Settings">',
            '<button class="chip" id="cardBtn" aria-label="Lyric card" title="Save the current lyric as an image (C)"><svg viewBox="0 0 24 24"><path d="M9 4h6l1.5 2H20a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h3.5zm3 4a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 2a3 3 0 1 1 0 6 3 3 0 0 1 0-6z"/></svg><span class="lbl">Card</span></button>\n    '
            '<button class="chip" id="setBtn" aria-label="Settings">', "card btn")

desk = '''  <p class="hint">F11 toggles fullscreen. Esc leaves it.</p>
  <h2>Desktop</h2>
  <label class="row"><span>Glow around my whole screen</span><input type="checkbox" id="dkGlow"></label>
  <label class="row"><span>Floating lyrics bar</span><input type="checkbox" id="dkMini"></label>
  <label class="row"><span>React to my PC\u2019s sound<br><small class="hint" id="sysHint">Makes the glow follow the real music.</small></span><input type="checkbox" id="sysAudio" checked></label>
  <label class="row"><span>Keep running in the tray when closed</span><input type="checkbox" id="dkTray" checked></label>
  <label class="row"><span>Start with Windows</span><input type="checkbox" id="dkStartup"></label>
  <label class="row"><span>Hotkeys that work anywhere</span><input type="checkbox" id="dkHotkeys" checked></label>
  <ul class="keys">
    <li><kbd>Ctrl</kbd><kbd>Alt</kbd><kbd>Space</kbd> play / pause</li>
    <li><kbd>Ctrl</kbd><kbd>Alt</kbd><kbd>\u2190</kbd><kbd>\u2192</kbd> skip</li>
    <li><kbd>Ctrl</kbd><kbd>Alt</kbd><kbd>\u2191</kbd><kbd>\u2193</kbd> volume</li>
    <li><kbd>Ctrl</kbd><kbd>Alt</kbd><kbd>L</kbd> lyrics bar</li>
    <li><kbd>Ctrl</kbd><kbd>Alt</kbd><kbd>G</kbd> screen glow</li>
    <li><kbd>Ctrl</kbd><kbd>Alt</kbd><kbd>A</kbd> open Afterglow</li>
  </ul>
  <h2>Discord</h2>
  <label class="row"><span>Show what I\u2019m listening to on Discord</span><input type="checkbox" id="dcOn"></label>
  <div class="field" id="dcSetup" hidden>
    <span><b>One-time setup.</b> Discord needs an app ID for this.</span>
    <ol class="steps">
      <li>Open <a href="https://discord.com/developers/applications" target="_blank" rel="noopener">discord.com/developers/applications</a> and press <b>New Application</b>.</li>
      <li>Name it <b>Afterglow</b>. That\u2019s the name your friends will see.</li>
      <li>Copy the <b>Application ID</b>, paste it below, then tick the box above.</li>
    </ol>
    <input type="text" id="dcId" placeholder="Application ID" spellcheck="false" autocomplete="off" aria-label="Discord Application ID">
  </div>
  <label class="row"><span>Show the current lyric as my status</span><input type="checkbox" id="dcLyric"></label>
  <p class="hint" id="dcStatus"></p>
  <h2>Updates</h2>
  <div class="row"><span id="upVer">Afterglow</span><button class="chip" id="upCheck">Check for updates</button></div>
  <p class="hint" id="upStatus" hidden></p>'''
html = once(html, '  <p class="hint">F11 toggles fullscreen. Esc leaves it.</p>', desk, "settings desktop")

tap = '''<textarea id="lyricsText" spellcheck="false" aria-label="Lyrics"></textarea>
  <div class="tap" id="tapPanel" hidden>
    <div class="tap-count" id="tapCount"></div>
    <div class="tap-now" id="tapLine"></div>
    <div class="tap-next" id="tapNext"></div>
    <p class="hint">Play the song and press <b>Space</b> the moment each line starts. <b>Backspace</b> undoes, <b>Esc</b> cancels.</p>
    <div class="btns"><button class="chip" id="tapUndo">Undo</button><button class="chip" id="tapCancel">Cancel</button><button class="chip primary" id="tapHit">Tap (Space)</button></div>
  </div>'''
html = once(html, '<textarea id="lyricsText" spellcheck="false" aria-label="Lyrics"></textarea>', tap, "tap panel")
html = once(html, '<button class="chip" id="lrcFileBtn">Open .lrc file</button>',
            '<button class="chip" id="tapStart" title="Paste plain lyrics, then tap along to time them">Time it myself</button>\n    <button class="chip" id="lrcFileBtn">Open .lrc file</button>', "tap start btn")
html = once(html, "Paste timed lyrics (<code>[01:23.40] a line</code>, the .lrc format) for exact sync, or plain lines and they'll be spread across the song.",
            "Paste timed lyrics (<code>[01:23.40] a line</code>, the .lrc format) for exact sync. Only have plain lyrics? Paste them and press <b>Time it myself</b>.", "lyrics hint")
html = once(html, '<div id="toast" hidden></div>',
            '<div id="toast" hidden></div>\n<div id="updBanner" class="upd" hidden><span id="updText"></span><button class="chip primary" id="updNow">Update now</button><button class="chip" id="updLater">Later</button></div>', "update banner")

css = '''.badge.ready { border-color: #1ed760; color: #1ed760; }
.keys { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; font-size: 12px; color: var(--ink-dim); }
kbd { display: inline-block; min-width: 18px; padding: 1px 5px; margin-right: 3px; border: 1px solid var(--line); border-bottom-width: 2px; border-radius: 5px; font: 600 10.5px var(--font-mono); color: var(--ink); text-align: center; background: var(--field); }
.tap { display: grid; gap: 10px; padding: 14px; border: 1px solid var(--glow); border-radius: 12px; background: color-mix(in srgb, var(--glow) 7%, var(--field)); }
.tap-count { font: 600 11px var(--font-mono); letter-spacing: .08em; color: var(--glow); text-transform: uppercase; }
.tap-now { font: 700 22px var(--font-lyric); line-height: 1.25; color: var(--ink); text-wrap: balance; min-height: 1.25em; }
.tap-next { font-size: 13px; color: var(--ink-dim); min-height: 1.2em; }
.upd { position: fixed; z-index: 22; top: calc(16px + env(safe-area-inset-top, 0px)); left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 10px;
  background: var(--panel-solid); border: 1px solid var(--glow); border-radius: 999px; padding: 6px 6px 6px 16px; font-size: 13px; box-shadow: 0 0 24px color-mix(in srgb, var(--glow) 30%, transparent); max-width: calc(100% - 32px); }'''
html = once(html, ".badge.ready { border-color: #1ed760; color: #1ed760; }", css, "css")

# ---------- JS ----------
js = once(js, "tagOn: true, wsize: 100 };", "tagOn: true, wsize: 100, sysAudio: true };", "defaults")

# real PC sound feeds the same analysis as song files
js = once(js, """    if (source === 'file' && analyser && !audio.paused) {
      analyser.getByteFrequencyData(freq);""", """    const an = (source === 'file' && analyser && !audio.paused) ? analyser : (sys.on && sys.analyser && source !== 'file' ? sys.analyser : null);
    const fbuf = an === analyser ? freq : sys.freq;
    if (an) {
      an.getByteFrequencyData(fbuf);""", "analyser pick")
js = once(js, "      let b = 0; for (let i = 1; i < 10; i++) b += freq[i]; b /= 9 * 255;\n      let m = 0; for (let i = 10; i < 80; i++) m += freq[i]; m /= 70 * 255;",
          "      let b = 0; for (let i = 1; i < 10; i++) b += fbuf[i]; b /= 9 * 255;\n      let m = 0; for (let i = 10; i < 80; i++) m += fbuf[i]; m /= 70 * 255;", "bass")
js = once(js, "        let s = 0; for (let j = lo; j < hi; j++) s += freq[j]; s /= (hi - lo) * 255;",
          "        let s = 0; for (let j = lo; j < hi; j++) s += fbuf[j]; s /= (hi - lo) * 255;", "spectrum")
js = once(js, "    const t = now(); const time = ms / 1000; const lv = readLevel(t, time);",
          "    const t = now(); const time = ms / 1000; const lv = readLevel(t, time); lastLv = lv; lastFrameAt = performance.now();", "frame lv")
# keep following Spotify while the window is hidden in the tray
js = once(js, "    if (document.hidden) { spot.timer = setTimeout(spotPoll, 5000); return; }\n", "", "hidden poll")
js = once(js, "    else if (e.key === 'f') $('fsBtn').click();",
          "    else if (e.key.toLowerCase() === 'c' && !e.ctrlKey && !e.metaKey) saveCard();\n    else if (e.key === 'f') $('fsBtn').click();", "card key")

block = r'''  // ---------- desktop features ----------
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

  // ---------- boot ----------'''
js = once(js, "  // ---------- boot ----------", block, "desktop block")

open(f"{out_dir}/index.html", "w", encoding="utf-8").write(html)
open(f"{out_dir}/renderer.js", "w", encoding="utf-8").write(js)
print("desktop ok")
