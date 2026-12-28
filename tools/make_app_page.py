"""Turn the published Afterglow page into the desktop app's page.

Reads the page HTML, swaps the Claude-only parts (connector calls, Claude's browser,
CDN script) for the app's own window.afterglow calls, and writes app/index.html + app/renderer.js.
"""
import re
import sys

src_path, out_dir = sys.argv[1], sys.argv[2]
html = open(src_path, encoding="utf-8").read()


def once(text, old, new, label):
    n = text.count(old)
    if n != 1:
        raise SystemExit(f"[{label}] expected 1 match, found {n}")
    return text.replace(old, new)


def between(text, start, end, new, label, keep_end=True):
    i = text.find(start)
    j = text.find(end, i + len(start)) if i >= 0 else -1
    if i < 0 or j < 0 or text.count(start) != 1:
        raise SystemExit(f"[{label}] markers not found")
    return text[:i] + new + (text[j:] if keep_end else text[j + len(end):])


# ---------- document head ----------
body_start = html.index("<title>Afterglow Visualizer</title>")
html = html[body_start:]
html = once(html, '<meta name="claude:viewport-fit-sides" content="cover">\n', "", "claude meta")
html = once(html, '<script src="https://cdnjs.cloudflare.com/ajax/libs/jsmediatags/3.9.5/jsmediatags.min.js"></script>',
            '<script src="vendor/jsmediatags.min.js"></script>', "jsmediatags")
html = html.replace("<title>Afterglow Visualizer</title>", "<title>Afterglow</title>", 1)
# Fonts ship inside the app (app/fonts + app/fonts.css), so it works offline.
html = re.sub(r'<link rel="preconnect"[^>]*>\n', "", html)
html = re.sub(r'<link rel="stylesheet" href="https://fonts\.googleapis\.com/[^"]*">', '<link rel="stylesheet" href="fonts.css">', html)
csp = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
       "font-src 'self' data:; img-src 'self' data: blob:; media-src 'self' blob: data:; connect-src 'self' blob: data:")
head = ('<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n'
        '<meta name="viewport" content="width=device-width,initial-scale=1">\n'
        f'<meta http-equiv="Content-Security-Policy" content="{csp}">\n')
html = head + html
html = once(html, "<style>\n/* Layout:", "<style>\n/* Layout:", "style start")
html = html.replace("</style>\n\n<canvas", "</style>\n</head>\n<body>\n\n<canvas", 1)

# ---------- page copy ----------
html = once(html, "Spotify streams are copy-protected, so for Spotify use <b>Play along</b>.",
            "Spotify streams are copy-protected, so for Spotify use the <b>Spotify</b> button instead.", "queue hint")
html = once(html, "Looks each song up on LRCLIB, a free lyrics database, using Claude’s browser on your computer. Works when this page is open in the Claude desktop app.",
            "Looks each song up on LRCLIB, a free lyrics database.", "autolyr label")
html = once(html, '<span id="spotSub">Show what you\'re playing on Spotify, with its lyrics.</span>',
            '<span id="spotSub">Show what you’re playing on Spotify, with its lyrics.</span>', "spotSub")
setup = '''<p class="hint" id="spotMsg" hidden></p>
    <div class="field setup" id="spSetup" hidden>
      <span><b>One-time setup.</b> Spotify only lets apps like this connect through a free developer key that you make yourself. It takes about two minutes.</span>
      <ol class="steps">
        <li>Open <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener">developer.spotify.com/dashboard</a>, log in with your Spotify account and press <b>Create app</b>.</li>
        <li>Type any name and description. Under <b>Redirect URIs</b> add <code id="redirectUri">http://127.0.0.1:43821/callback</code> and press <b>Add</b>. Tick <b>Web API</b>, agree to the terms and press <b>Save</b>.</li>
        <li>On your new app's page, open <b>Settings</b>, copy the <b>Client ID</b> and paste it below. Then press <b>Connect Spotify</b> and allow access in your web browser.</li>
      </ol>
      <input type="text" id="clientId" placeholder="Paste your Client ID" spellcheck="false" autocomplete="off" aria-label="Spotify Client ID">
      <p class="hint">Spotify needs the person who makes the developer app to have Premium. Each app works for up to 5 Spotify accounts: add friends under <b>User Management</b> in your app's dashboard, or they can make their own app the same way.</p>
    </div>'''
html = once(html, '<p class="hint" id="spotMsg" hidden></p>', setup, "setup block")
html = once(html, '<p class="hint" id="lyrStatus" hidden></p>',
            '<p class="hint" id="lyrStatus" hidden></p>\n      <div class="btns"><button class="chip" id="spLogout">Log out of Spotify</button></div>', "logout btn")
html = once(html, '<label class="row"><span>Show song name in lyric views</span><input type="checkbox" id="tagOn" checked></label>',
            '<label class="row"><span>Show song name in lyric views</span><input type="checkbox" id="tagOn" checked></label>\n'
            '  <h2>Window</h2>\n  <label class="row"><span>Keep Afterglow on top of other windows</span><input type="checkbox" id="onTop"></label>\n'
            '  <p class="hint">F11 toggles fullscreen. Esc leaves it.</p>', "window settings")
html = once(html, ".manual { display: grid; gap: 14px; margin-top: 14px; }",
            ".manual { display: grid; gap: 14px; margin-top: 14px; }\n"
            ".steps { margin: 0; padding-left: 20px; display: grid; gap: 8px; font-size: 12.5px; line-height: 1.5; color: var(--ink); }\n"
            ".steps a { color: var(--glow); }\n.steps code { font-family: var(--font-mono); font-size: 11.5px; background: var(--field); padding: 1px 5px; border-radius: 5px; user-select: all; }\n"
            ".setup { border-top: 1px solid var(--line); padding-top: 12px; }", "css steps")

# ---------- script: pull out, rewrite the Spotify + lyrics parts ----------
s0 = html.index("<script>\n(() => {")
s1 = html.index("</script>", s0)
js = html[s0 + len("<script>\n"):s1]
html = html[:s0] + '<script src="renderer.js"></script>\n' + html[s1 + len("</script>\n"):]

js = between(js, "  // Spotify's connector reports playback", "  // Automatic lyrics:", "", "drop connector readers")

js = between(js, "  // Automatic lyrics: the page asks", "  async function autoLyrics(info) {", '''  // Automatic lyrics: the app looks each song up on LRCLIB.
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
''', "lyrics helpers")

js = between(js, "  async function autoLyrics(info) {", "\n  $('hFind').onclick", '''  async function autoLyrics(info) {
    if (!autoLyrOn || !window.afterglow || !info || !info.title || info.metaOk === false) return;
    const key = info.key; lyr.busy = key; lyrStatus('Looking up lyrics\\u2026');
    try {
      const best = await window.afterglow.lyrics({ title: info.title, artist: info.artist || '', dur: info.dur || null });
      if (lyr.busy !== key) return;
      if (best && (best.syncedLyrics || best.plainLyrics)) {
        const text = best.syncedLyrics || best.plainLyrics;
        if (spot.hidden && spot.key === key && best.duration) { spot.dur = Number(best.duration); saveTrackData(key, { dur: spot.dur }); }
        saveTrackData(key, { lyrics: text, lyrSrc: 'lrclib' });
        if (spot.key === key && source === 'spotify') { setLyrics(text); spotUI(); }
        lyrStatus(best.syncedLyrics ? 'Timed lyrics found on LRCLIB.' : 'Lyrics found on LRCLIB, but they aren\\u2019t timed, so they\\u2019re spread across the song.');
      } else { lyrStatus('LRCLIB has no lyrics for this song. You can add them with Add lyrics.'); toast('No lyrics found for \\u201c' + info.title + '\\u201d'); }
    } catch (e) {
      if (lyr.busy === key) lyrStatus('Couldn\\u2019t look up lyrics (' + ((e && e.message) || 'error') + '). You can add them with Add lyrics.');
    }
  }
''', "autoLyrics")

js = once(js, "      setArt(artFor(info.title), false); showMeta(); setLyrics(d.lyrics || '');",
          "      setArt(info.art || artFor(info.title), !!info.art); showMeta(); setLyrics(d.lyrics || '');", "art")

js = between(js, "  const SPOT_FIX = {", "  async function spotPoll() {", '''  const STOP_CODES = ['not_logged_in', 'forbidden', 'bad_client_id', 'login_failed', 'timeout', 'port_busy', 'token_failed'];
  function spotError(e) {
    const code = e && e.code;
    if (STOP_CODES.includes(code)) { stopSpotify(false); spotUI(e.message); if (code !== 'forbidden') showSetup(true); return; }
    if (code === 'retry') { spot.timer = setTimeout(spotPoll, 300); return; }
    let wait = code === 'rate_limited' ? Math.max(e.retryAfterMs || 10000, 5000) : 8000;
    spot.fails = (spot.fails || 0) + 1; if (spot.fails > 3) wait = Math.min(60000, wait * 2);
    spotUI(code === 'rate_limited' ? 'Spotify asked Afterglow to slow down. Trying again shortly.' : 'Couldn\\u2019t reach Spotify (' + ((e && e.message) || 'error') + '). Trying again shortly.');
    spot.timer = setTimeout(spotPoll, wait);
  }
''', "spotError")

js = between(js, "  async function spotPoll() {", "  function stopSpotify(quiet) {", '''  async function spotPoll() {
    clearTimeout(spot.timer); if (!spot.on) return;
    if (document.hidden) { spot.timer = setTimeout(spotPoll, 5000); return; }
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
      spotUI('Finish logging in to Spotify in your web browser\\u2026');
      try { await window.afterglow.spotify.login(id); }
      catch (e) { spotUI(e.message || 'The Spotify login didn\\u2019t finish.'); showSetup(true); return; }
    }
    showSetup(false);
    try { localStorage.setItem('afterglow-spot', '1'); } catch (e) {}
    spot.on = true; spot.busy = true; spot.key = null; spot.fails = 0; spotUI(); spotPoll();
  }
''', "spotPoll+start")

js = once(js, "  $('spotConnect').onclick = () => { if (spot.on) stopSpotify(false); else { try { localStorage.setItem('afterglow-spot', '1'); } catch (e) {} startSpotify(); } };",
          '''  $('spotConnect').onclick = () => { if (spot.on) { stopSpotify(false); try { localStorage.setItem('afterglow-spot', '0'); } catch (e) {} } else startSpotify(); };
  $('spLogout').onclick = async () => {
    stopSpotify(false);
    try { await window.afterglow.spotify.logout(); } catch (e) {}
    try { localStorage.setItem('afterglow-spot', '0'); } catch (e) {}
    showSetup(true); spotUI('Logged out of Spotify.');
  };''', "connect btn")

js = between(js, "  // Reconnect by itself when the viewer already allowed Spotify for this page.", "  spotUI();\n\n  // ---------- file inputs", '''  // Reconnect by itself when you've logged in before.
  (async () => {
    if (!window.afterglow) return;
    let st = {}; try { st = await window.afterglow.spotify.status(); } catch (e) {}
    if (st.clientId) $('clientId').value = st.clientId;
    if (st.redirect) $('redirectUri').textContent = st.redirect;
    showSetup(!st.loggedIn);
    let wanted = true; try { wanted = localStorage.getItem('afterglow-spot') !== '0'; } catch (e) {}
    if (st.loggedIn && wanted) startSpotify();
    else if (!st.loggedIn) { const sheet = $('alongSheet'); if (sheet.hidden && !localStorage.getItem('afterglow-seen-setup')) { toggleSheet('alongSheet'); try { localStorage.setItem('afterglow-seen-setup', '1'); } catch (e) {} } }
  })();
''', "reconnect")

js = once(js, "  bindCheck('autoColor', 'autoColor', applyColor);",
          "  let onTop = false; try { onTop = localStorage.getItem('afterglow-ontop') === '1'; } catch (e) {}\n"
          "  $('onTop').checked = onTop; if (onTop && window.afterglow) window.afterglow.setOnTop(true);\n"
          "  $('onTop').onchange = () => { const v = $('onTop').checked; try { localStorage.setItem('afterglow-ontop', v ? '1' : '0'); } catch (e) {} if (window.afterglow) window.afterglow.setOnTop(v); };\n"
          "  bindCheck('autoColor', 'autoColor', applyColor);", "ontop")

js = once(js, "  $('fsBtn').onclick = () => { try {",
          "  $('fsBtn').onclick = () => { if (window.afterglow) { window.afterglow.toggleFullscreen(); return; } try {", "fs btn")

for bad in ["callTool", "host:claude_browser", "get_playback_state", "spot.mcp", "claude.use"]:
    if bad in js:
        raise SystemExit(f"leftover reference: {bad}")

open(f"{out_dir}/index.html", "w", encoding="utf-8").write(html)
open(f"{out_dir}/renderer.js", "w", encoding="utf-8").write(js)
print("ok", len(html), len(js))
