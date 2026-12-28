"""Second pass over app/index.html + app/renderer.js: Spotify playback controls,
Up next (with lyrics fetched ahead), device picker, like button and shortcuts."""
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
bar = '''  <div class="dock-row spbar" id="spBar" hidden>
    <button class="round sm tog" id="spLike" aria-label="Save to Liked Songs" aria-pressed="false" title="Save to Liked Songs (L)"><svg viewBox="0 0 24 24"><path d="M12 21s-7.5-4.6-9.6-9.1C.9 8.6 3 5 6.6 5c2.1 0 3.6 1.1 4.4 2.4h2C13.8 6.1 15.3 5 17.4 5 21 5 23.1 8.6 21.6 11.9 19.5 16.4 12 21 12 21z"/></svg></button>
    <button class="round sm tog" id="spShuffle" aria-label="Shuffle" aria-pressed="false" title="Shuffle"><svg viewBox="0 0 24 24"><path d="M17 3l4 4-4 4V8h-2.2l-3.1 3.6-1.3-1.5L13.9 6H17zm0 10l4 4-4 4v-3h-3.1L4.9 8H2V6h3.9l9 12H17zM2 16h2.9l2.5-2.9 1.3 1.5L5.8 18H2z"/></svg></button>
    <button class="round sm tog" id="spRepeat" aria-label="Repeat" aria-pressed="false" title="Repeat: off"><svg viewBox="0 0 24 24"><path d="M7 7h10v3l4-4-4-4v3H5v6h2zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2z"/></svg><i>1</i></button>
    <button class="round sm" id="spMute" aria-label="Mute" title="Mute"><svg viewBox="0 0 24 24"><path id="spMuteIcon" d="M3 9v6h4l5 5V4L7 9zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4z"/></svg></button>
    <input type="range" id="spVol" class="vol" min="0" max="100" value="50" aria-label="Spotify volume" title="Volume (\u2191 \u2193)">
    <span class="spacer"></span>
    <button class="chip" id="spDevice" title="Choose where Spotify plays">No device</button>
    <button class="chip" id="spUp">Up next</button>
  </div>
  <div class="modes" id="modes" role="group" aria-label="View"></div>'''
html = once(html, '  <div class="modes" id="modes" role="group" aria-label="View"></div>', bar, "spotify bar")

up = '''<!-- Up next on Spotify -->
<div class="sheet" id="upSheet" hidden>
  <div class="row"><h2>Up next on Spotify</h2><button class="chip" id="upClose">Close</button></div>
  <label class="field"><span>Playing on</span><select id="upDevice" aria-label="Spotify device"></select></label>
  <ul class="queue" id="upList"></ul>
  <p class="hint">Lyrics for the next song are fetched ahead of time, so they\u2019re ready the moment it starts.</p>
</div>

<!-- Settings -->'''
html = once(html, "<!-- Settings -->", up, "up sheet")

html = once(html, '<div class="btns"><button class="chip" id="spLogout">Log out of Spotify</button></div>',
            '<div class="btns"><button class="chip primary" id="spReauth" hidden>Allow playback controls</button><button class="chip" id="spLogout">Log out of Spotify</button></div>', "reauth btn")

css = '''.manual { display: grid; gap: 14px; margin-top: 14px; }
.tog[aria-pressed=true] { color: var(--glow); border-color: var(--glow); box-shadow: 0 0 12px color-mix(in srgb, var(--glow) 35%, transparent); }
.round:disabled { opacity: .35; cursor: default; }
#spRepeat { position: relative; }
#spRepeat i { display: none; position: absolute; top: 2px; right: 4px; font: 700 8px var(--font-mono); font-style: normal; }
#spRepeat.one i { display: block; }
.vol { width: 110px; flex: none; }
#spDevice { max-width: 170px; overflow: hidden; text-overflow: ellipsis; }
body.sp .sheet { bottom: calc(192px + env(safe-area-inset-bottom, 0px)); max-height: calc(100% - 220px); }
.badge.ready { border-color: #1ed760; color: #1ed760; }
@media (max-width: 600px) { .vol { width: 70px; } #spDevice { display: none; } body.sp .sheet { bottom: calc(188px + env(safe-area-inset-bottom, 0px)); } }'''
html = once(html, ".manual { display: grid; gap: 14px; margin-top: 14px; }", css, "css")

# ---------- JS: route the dock controls to Spotify ----------
js = once(js, "    if (source === 'spotify') { toast('Play and pause from the Spotify app'); return; }",
          "    if (source === 'spotify') { spotCmd(spot.playing ? 'pause' : 'play'); return; }", "toggle")
js = once(js, "    if (source === 'spotify') { toast('Skip around in the Spotify app; the lyrics follow'); return; }",
          "    if (source === 'spotify') { spotSeek(t); return; }", "seek")
js = once(js, "  function next() { if (source === 'file' && queue.length > 1)",
          "  function next() { if (source === 'spotify') { spotCmd('next'); return; } if (source === 'file' && queue.length > 1)", "next")
js = once(js, "  function prev() { if (now() > 3 || source !== 'file' || qi <= 0) seekTo(0); else playItem(qi - 1); }",
          "  function prev() { if (source === 'spotify') { spotCmd('prev'); return; } if (now() > 3 || source !== 'file' || qi <= 0) seekTo(0); else playItem(qi - 1); }", "prev")
js = once(js, "    if (e.code === 'Space') { e.preventDefault(); togglePlay(); }\n    else if (e.key === 'ArrowLeft') seekTo(now() - 5);",
          """    if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
    else if ((e.ctrlKey || e.metaKey) && e.key === 'ArrowRight') next();
    else if ((e.ctrlKey || e.metaKey) && e.key === 'ArrowLeft') prev();
    else if (e.key === 'ArrowUp' && source === 'spotify') { e.preventDefault(); spotVolume((spot.volume == null ? 50 : spot.volume) + 5); }
    else if (e.key === 'ArrowDown' && source === 'spotify') { e.preventDefault(); spotVolume((spot.volume == null ? 50 : spot.volume) - 5); }
    else if (e.key.toLowerCase() === 'l' && source === 'spotify') toggleLike();
    else if (e.key.toLowerCase() === 'm' && source === 'spotify') $('spMute').click();
    else if (e.key === 'ArrowLeft') seekTo(now() - 5);""", "keys")
js = once(js, "  const stageH = () => H - (W < 600 ? 150 : 130); // area above the dock",
          "  const stageH = () => H - (W < 600 ? 150 : 130) - (source === 'spotify' ? 40 : 0); // area above the dock", "stageH")
js = once(js, "    $('alongBtn').classList.toggle('on', source === 'along' || source === 'spotify');",
          "    $('alongBtn').classList.toggle('on', source === 'along' || source === 'spotify');\n"
          "    const sp = source === 'spotify'; if ($('spBar').hidden === sp) { $('spBar').hidden = !sp; document.body.classList.toggle('sp', sp); layoutCache.clear(); }", "bar toggle")
js = once(js, "  const SHEETS = ['setSheet', 'lyricsSheet', 'queueSheet', 'alongSheet'];",
          "  const SHEETS = ['setSheet', 'lyricsSheet', 'queueSheet', 'alongSheet', 'upSheet'];", "sheets")
js = once(js, "    if (open && id === 'queueSheet') renderQueue();",
          "    if (open && id === 'queueSheet') renderQueue();\n    if (open && id === 'upSheet') refreshUpNext();", "sheet open")
js = once(js, "    if (!info) { spotUI('Spotify answered, but the song couldn’t be read from its reply.'); return; }",
          "    if (!info) { spotUI('Spotify answered, but the song couldn’t be read from its reply.'); return; }\n    spotExtras(info);", "extras hook")
js = once(js, "      if (!d.lyrics) { lyrStatus(''); autoLyrics(info); } else lyrStatus('');",
          "      if (!d.lyrics) { lyrStatus(''); autoLyrics(info); } else lyrStatus('');\n      onSpotTrack(info);", "track hook")
js = once(js, "    if (st.clientId) $('clientId').value = st.clientId;",
          "    if (st.clientId) $('clientId').value = st.clientId;\n    spot.needsReauth = !!st.needsReauth; $('spReauth').hidden = !spot.needsReauth;", "reauth state")

controls = r'''  // ---------- Spotify playback controls ----------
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

  // ---------- file inputs & drag/drop ----------'''
js = once(js, "  // ---------- file inputs & drag/drop ----------", controls, "controls block")

open(f"{out_dir}/index.html", "w", encoding="utf-8").write(html)
open(f"{out_dir}/renderer.js", "w", encoding="utf-8").write(js)
print("controls ok")
