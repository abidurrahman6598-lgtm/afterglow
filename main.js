// Afterglow: desktop shell for the visualizer.
// The window shows app/index.html. This main process does the network work the page can't do itself:
// logging in to Spotify (Authorization Code with PKCE, using the user's own Client ID),
// reading what's playing, and looking up lyrics on LRCLIB.
const { app, BrowserWindow, ipcMain, shell, safeStorage, Menu, dialog, clipboard, nativeImage, desktopCapturer, session } = require('electron');
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const desktop = require('./lib/desktop');
const discord = require('./lib/discord');
const updater = require('./lib/updater');

const PORT = 43821;
const REDIRECT = `http://127.0.0.1:${PORT}/callback`;
const SCOPES = 'user-read-currently-playing user-read-playback-state user-modify-playback-state user-library-read user-library-modify';
const NEEDED = SCOPES.split(' ');
const UA = `Afterglow/${app.getVersion()} (desktop lyrics visualizer)`;

let win = null;
let cfg = {};
let access = null, accessExp = 0;

// ---------- small helpers ----------
const fail = (code, message, retryAfterMs) => Object.assign(new Error(message), { code, retryAfterMs });
const b64url = buf => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const cfgPath = () => path.join(app.getPath('userData'), 'spotify.json');

function loadCfg() {
  try {
    const j = JSON.parse(fs.readFileSync(cfgPath(), 'utf8'));
    if (j.enc && safeStorage.isEncryptionAvailable()) {
      try { j.refresh = safeStorage.decryptString(Buffer.from(j.enc, 'base64')); } catch (e) { j.refresh = null; }
    }
    delete j.enc;
    return j;
  } catch (e) { return {}; }
}
function saveCfg() {
  const out = { clientId: cfg.clientId || '', scope: cfg.scope || '' };
  if (cfg.refresh) {
    if (safeStorage.isEncryptionAvailable()) out.enc = safeStorage.encryptString(cfg.refresh).toString('base64');
    else out.refresh = cfg.refresh;
  }
  fs.mkdirSync(path.dirname(cfgPath()), { recursive: true });
  fs.writeFileSync(cfgPath(), JSON.stringify(out, null, 2));
}

function donePage(msg, ok) {
  return `<!doctype html><meta charset="utf-8"><title>Afterglow</title>
<body style="margin:0;height:100vh;display:grid;place-items:center;background:#050307;color:#f6eef3;font:16px system-ui,sans-serif">
<div style="text-align:center;max-width:420px;padding:24px;border:1px solid #ff2d8a55;border-radius:16px;box-shadow:0 0 40px #ff2d8a33">
<div style="font-size:28px;margin-bottom:8px;color:${ok ? '#1ed760' : '#ff4d3d'}">${ok ? '&#10003;' : '&#10007;'}</div>${msg}</div></body>`;
}

// ---------- Spotify login (PKCE) ----------
async function tokenRequest(params) {
  const r = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (j.error === 'invalid_grant') { cfg.refresh = null; saveCfg(); throw fail('not_logged_in', 'Your Spotify login expired. Press Connect Spotify to log in again.'); }
    if (j.error === 'invalid_client') throw fail('bad_client_id', 'Spotify doesn’t recognise that Client ID. Check you copied it from your app’s Settings page.');
    throw fail('token_failed', 'Spotify login failed: ' + (j.error_description || j.error || ('HTTP ' + r.status)));
  }
  return j;
}

let loginInFlight = null;
function login(clientId) {
  if (loginInFlight) return loginInFlight;
  loginInFlight = doLogin(clientId).finally(() => { loginInFlight = null; });
  return loginInFlight;
}
async function doLogin(clientId) {
  clientId = String(clientId || '').trim();
  if (!/^[0-9a-zA-Z]{32}$/.test(clientId)) throw fail('bad_client_id', 'That doesn’t look like a Spotify Client ID. It should be 32 letters and numbers, from your app’s Settings page.');
  const verifier = b64url(crypto.randomBytes(64));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const state = b64url(crypto.randomBytes(16));

  const code = await new Promise((resolve, reject) => {
    let timer;
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url, REDIRECT);
      if (u.pathname !== '/callback') { res.writeHead(404); res.end(); return; }
      const got = u.searchParams.get('code');
      const ok = !!got && u.searchParams.get('state') === state;
      const why = u.searchParams.get('error');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(donePage(ok ? 'Connected to Spotify. You can close this tab and go back to Afterglow.'
        : 'The Spotify login didn’t finish' + (why ? ` (${why.replace(/[<>&]/g, '')})` : '') + '. Go back to Afterglow and try again.', ok));
      clearTimeout(timer); srv.close();
      if (ok) resolve(got);
      else reject(fail('login_failed', why === 'access_denied' ? 'You cancelled the Spotify login.' : 'The Spotify login didn’t finish' + (why ? ` (${why})` : '') + '.'));
    });
    srv.on('error', () => reject(fail('port_busy', `Something else on your PC is using port ${PORT}, so the Spotify login can’t finish. Close it and try again.`)));
    timer = setTimeout(() => { srv.close(); reject(fail('timeout', 'The Spotify login timed out. Press Connect Spotify to try again.')); }, 5 * 60 * 1000);
    srv.listen(PORT, '127.0.0.1', () => {
      const q = new URLSearchParams({ client_id: clientId, response_type: 'code', redirect_uri: REDIRECT, code_challenge_method: 'S256', code_challenge: challenge, scope: SCOPES, state });
      shell.openExternal('https://accounts.spotify.com/authorize?' + q.toString());
    });
  });

  const tok = await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT, client_id: clientId, code_verifier: verifier });
  cfg = { clientId, refresh: tok.refresh_token, scope: tok.scope || SCOPES };
  saveCfg();
  access = tok.access_token; accessExp = Date.now() + (tok.expires_in - 60) * 1000;
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  return { ok: true };
}
async function token() {
  if (access && Date.now() < accessExp) return access;
  if (!cfg.refresh || !cfg.clientId) throw fail('not_logged_in', 'Connect Spotify first.');
  const j = await tokenRequest({ grant_type: 'refresh_token', refresh_token: cfg.refresh, client_id: cfg.clientId });
  access = j.access_token; accessExp = Date.now() + (j.expires_in - 60) * 1000;
  if (j.refresh_token) cfg.refresh = j.refresh_token;
  if (j.scope) cfg.scope = j.scope;
  if (j.refresh_token || j.scope) saveCfg();
  return access;
}
const needsReauth = () => !!cfg.refresh && NEEDED.some(s => !String(cfg.scope || '').split(' ').includes(s));

// One place for Spotify Web API calls, so every error comes back with a code the page understands.
async function api(method, pathName, query, body) {
  const t = await token();
  const url = 'https://api.spotify.com/v1' + pathName + (query ? '?' + new URLSearchParams(query) : '');
  let r;
  try {
    r = await fetch(url, { method, headers: { Authorization: 'Bearer ' + t, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : (method === 'GET' ? undefined : '') });
  } catch (e) { throw fail('offline', 'no internet connection'); }
  if (r.status === 204) return null;
  const text = await r.text();
  let j = null; try { j = text ? JSON.parse(text) : null; } catch (e) {}
  if (r.ok) return j;
  const reason = j && j.error && (j.error.reason || j.error.message) || '';
  if (r.status === 401) { access = null; if (/scope/i.test(reason)) throw fail('reauth', 'Afterglow needs your OK to control Spotify. Press “Allow controls” in the Spotify panel.'); throw fail('retry', 'refreshing login'); }
  if (r.status === 403 && /PREMIUM/i.test(reason)) throw fail('premium', 'Spotify only lets Premium accounts control playback from other apps.');
  if (r.status === 403 && /scope/i.test(reason)) throw fail('reauth', 'Afterglow needs your OK to control Spotify. Press “Allow controls” in the Spotify panel.');
  if (r.status === 403 && /restrict|disallow/i.test(reason)) throw fail('restricted', 'Spotify doesn’t allow that right now (for example, skipping an ad).');
  if (r.status === 403) throw fail('forbidden', 'Spotify refused the request. Your Spotify account needs to be added under User Management in your Spotify app’s dashboard, and the person who made the app needs Spotify Premium.');
  if (r.status === 404 && /NO_ACTIVE_DEVICE|device/i.test(reason)) throw fail('no_device', 'Nothing is playing on any device. Open Spotify on your PC or phone first, or pick a device under Up next.');
  if (r.status === 429) throw fail('rate_limited', 'Spotify asked Afterglow to slow down.', (+r.headers.get('retry-after') || 10) * 1000);
  throw fail('http', 'Spotify error ' + r.status + (reason ? ': ' + reason : ''));
}

// ---------- playback controls ----------
async function command(c) {
  const dev = c.device ? { device_id: c.device } : undefined;
  switch (c.action) {
    case 'play': await api('PUT', '/me/player/play', dev); return { ok: true };
    case 'pause': await api('PUT', '/me/player/pause', dev); return { ok: true };
    case 'next': await api('POST', '/me/player/next', dev); return { ok: true };
    case 'prev': await api('POST', '/me/player/previous', dev); return { ok: true };
    case 'seek': await api('PUT', '/me/player/seek', { position_ms: Math.max(0, Math.round(c.value)) }); return { ok: true };
    case 'volume': await api('PUT', '/me/player/volume', { volume_percent: Math.max(0, Math.min(100, Math.round(c.value))) }); return { ok: true };
    case 'shuffle': await api('PUT', '/me/player/shuffle', { state: c.value ? 'true' : 'false' }); return { ok: true };
    case 'repeat': await api('PUT', '/me/player/repeat', { state: ['off', 'context', 'track'].includes(c.value) ? c.value : 'off' }); return { ok: true };
    case 'transfer': await api('PUT', '/me/player', null, { device_ids: [c.value], play: true }); return { ok: true };
    case 'like': await api(c.value ? 'PUT' : 'DELETE', '/me/library', { uris: c.uri }); return { ok: true };
    case 'liked': { const j = await api('GET', '/me/library/contains', { uris: c.uri }); return { liked: Array.isArray(j) ? !!j[0] : !!j }; }
    case 'devices': {
      const j = await api('GET', '/me/player/devices');
      return { devices: ((j && j.devices) || []).map(d => ({ id: d.id, name: d.name, type: d.type, active: !!d.is_active, restricted: !!d.is_restricted })) };
    }
    case 'queue': {
      const j = await api('GET', '/me/player/queue');
      const items = ((j && j.queue) || []).slice(0, 10);
      const out = [];
      for (const it of items) {
        if (!it) continue;
        const isEp = it.type === 'episode';
        const imgs = (isEp ? it.images : it.album && it.album.images) || [];
        const small = imgs.filter(i => i && i.url).sort((a, b) => (a.width || 999) - (b.width || 999))[0];
        out.push({ title: it.name, artist: isEp ? ((it.show && it.show.name) || '') : (it.artists || []).map(a => a.name).join(', '), key: String(it.uri || it.id || it.name).toLowerCase(), uri: it.uri, dur: it.duration_ms ? it.duration_ms / 1000 : null, art: await artData(small && small.url) });
      }
      return { queue: out };
    }
  }
  throw fail('bad_command', 'Unknown command');
}

// ---------- what's playing ----------
const artCache = new Map();
const artUrls = new Map(); // song key -> cover URL, for the Discord status
async function artData(url) {
  if (!url) return null;
  if (artCache.has(url)) return artCache.get(url);
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const data = 'data:' + (r.headers.get('content-type') || 'image/jpeg') + ';base64,' + Buffer.from(await r.arrayBuffer()).toString('base64');
    artCache.set(url, data);
    if (artCache.size > 40) artCache.delete(artCache.keys().next().value);
    return data;
  } catch (e) { return null; }
}
async function nowPlaying() {
  const t = await token();
  const t0 = Date.now();
  let r;
  try { r = await fetch('https://api.spotify.com/v1/me/player?additional_types=track,episode', { headers: { Authorization: 'Bearer ' + t } }); }
  catch (e) { throw fail('offline', 'no internet connection'); }
  if (r.status === 204) return { none: true };
  if (r.status === 401) { access = null; throw fail('retry', 'refreshing login'); }
  if (r.status === 403) throw fail('forbidden', 'Spotify refused the request. Your Spotify account needs to be added under User Management in your Spotify app’s dashboard, and the person who made the app needs Spotify Premium.');
  if (r.status === 429) throw fail('rate_limited', 'Spotify asked Afterglow to slow down.', (+r.headers.get('retry-after') || 10) * 1000);
  if (!r.ok) throw fail('http', 'Spotify error ' + r.status);
  const j = await r.json();
  const it = j.item;
  const prog = j.progress_ms != null ? j.progress_ms / 1000 : null;
  const d = j.device || {};
  const extra = {
    shuffle: !!j.shuffle_state, repeat: j.repeat_state || 'off',
    volume: d.volume_percent != null ? d.volume_percent : null, canVolume: d.supports_volume !== false && d.volume_percent != null,
    device: d.id ? { id: d.id, name: d.name, type: d.type } : null,
    ad: j.currently_playing_type === 'ad'
  };
  if (!it) {
    if (j.currently_playing_type === 'ad') return { none: true, ad: true, ...extra };
    if (!j.is_playing) return { none: true, ...extra };
    return { hidden: true, prog, playing: !!j.is_playing, ...extra };
  }
  const isEp = it.type === 'episode';
  const imgs = (isEp ? it.images : it.album && it.album.images) || [];
  const img = imgs.filter(i => i && i.url).sort((a, b) => (a.width || 999) - (b.width || 999)).find(i => (i.width || 0) >= 250) || imgs[0];
  const art = await artData(img && img.url);
  const big = imgs.filter(i => i && i.url).sort((a, b) => (b.width || 0) - (a.width || 0))[0];
  const artUrl = (big && big.url) || (img && img.url) || null;
  artUrls.set(String(it.uri || it.id || it.name).toLowerCase(), artUrl);
  const lag = (Date.now() - t0) / 1000;
  return {
    title: it.name,
    artist: isEp ? ((it.show && it.show.name) || '') : (it.artists || []).map(a => a.name).filter(Boolean).join(', '),
    key: String(it.uri || it.id || it.name).toLowerCase(),
    prog: prog != null && j.is_playing ? prog + lag : prog,
    dur: it.duration_ms ? it.duration_ms / 1000 : null,
    playing: !!j.is_playing,
    uri: it.uri || null, art, metaOk: true, ...extra
  };
}

// ---------- lyrics (LRCLIB) ----------
const cleanTitle = s => String(s || '').replace(/\s*[\(\[](feat|ft|with)\.?[^\)\]]*[\)\]]/ig, '').replace(/\s+-\s+.*(remaster|version|edit|mix|live).*$/i, '').trim();
async function lyrics(q) {
  const qs = new URLSearchParams({ track_name: cleanTitle(q.title), artist_name: String(q.artist || '').split(',')[0].trim() });
  const get = async url => {
    let r;
    try { r = await fetch(url, { headers: { 'User-Agent': UA } }); } catch (e) { throw fail('offline', 'no internet connection'); }
    if (r.status === 404) return null;
    if (!r.ok) throw fail('lyrics_http', 'LRCLIB error ' + r.status);
    return r.json();
  };
  const pick = x => ({ syncedLyrics: x.syncedLyrics || null, plainLyrics: x.plainLyrics || null, duration: x.duration || null });
  if (q.dur) {
    const one = await get('https://lrclib.net/api/get?' + qs + '&duration=' + Math.round(q.dur));
    if (one && (one.syncedLyrics || one.plainLyrics)) return pick(one);
  }
  const list = await get('https://lrclib.net/api/search?' + qs);
  if (Array.isArray(list)) {
    const best = list.filter(x => x && (x.syncedLyrics || x.plainLyrics))
      .map(x => ({ x, s: (x.syncedLyrics ? 0 : 100) + (q.dur && x.duration ? Math.abs(x.duration - q.dur) : 50) }))
      .sort((a, b) => a.s - b.s)[0];
    if (best) return pick(best.x);
  }
  return null;
}

// ---------- IPC: errors travel as plain objects so the page keeps the code ----------
function handle(channel, fn) {
  ipcMain.handle(channel, async (_e, ...args) => {
    try { return await fn(...args); }
    catch (e) { return { __err: true, code: e.code || 'error', message: e.message || String(e), retryAfterMs: e.retryAfterMs || 0 }; }
  });
}
handle('sp:status', () => ({ loggedIn: !!cfg.refresh, needsReauth: needsReauth(), clientId: cfg.clientId || '', redirect: REDIRECT }));
handle('sp:cmd', c => command(c || {}));
handle('sp:login', id => login(id));
handle('sp:logout', () => { cfg.refresh = null; access = null; saveCfg(); return { ok: true }; });
handle('sp:now', () => nowPlaying());
handle('lyrics', q => lyrics(q || {}));
handle('open', url => { if (/^https:\/\//.test(String(url))) shell.openExternal(url); return { ok: true }; });
handle('win:fullscreen', () => { if (win) win.setFullScreen(!win.isFullScreen()); return { full: win ? win.isFullScreen() : false }; });
handle('win:ontop', on => { if (win) win.setAlwaysOnTop(!!on); return { ok: true }; });

// Desktop features (screen glow, lyrics bar, tray, startup, hotkeys)
handle('desk:get', () => ({ ...desktop.state(), hotkeyList: desktop.HOTKEYS, platform: process.platform }));
handle('desk:set', patch => desktop.set(patch || {}));
ipcMain.on('fx', (_e, data) => desktop.fx(data));
ipcMain.on('lyric', (_e, data) => desktop.lyric(data));
ipcMain.on('remote', (_e, cmd) => {
  if (cmd === 'closeMini') return desktop.closeMini();
  if (cmd === 'show') return desktop.show();
  desktop.sendCommand(cmd);
});

// Discord status
const discordPath = () => path.join(app.getPath('userData'), 'discord.json');
let dcfg = { on: false, id: '', lyric: false };
const loadDiscord = () => { try { dcfg = { ...dcfg, ...JSON.parse(fs.readFileSync(discordPath(), 'utf8')) }; } catch (e) {} };
const saveDiscord = () => { try { fs.writeFileSync(discordPath(), JSON.stringify(dcfg, null, 2)); } catch (e) {} };
discord.onStateChange(st => { if (win && !win.isDestroyed()) win.webContents.send('discord:state', st); });
handle('discord:get', () => ({ ...dcfg, ...discord.status() }));
handle('discord:set', async patch => {
  if (patch && 'id' in patch) { const id = String(patch.id || '').trim(); if (id && !/^\d{15,22}$/.test(id)) throw fail('bad_discord_id', 'That isn’t a Discord Application ID. It’s a long number from your app’s General Information page.'); dcfg.id = id; }
  if (patch && 'on' in patch) dcfg.on = !!patch.on;
  if (patch && 'lyric' in patch) dcfg.lyric = !!patch.lyric;
  saveDiscord();
  if (dcfg.on && dcfg.id) discord.connect(dcfg.id); else await discord.disconnect();
  return { ...dcfg, ...discord.status() };
});
ipcMain.on('np', (_e, d) => {
  desktop.nowPlaying(d || {});
  if (dcfg.on) discord.update({ ...d, line: dcfg.lyric ? d.line : '', artUrl: d && d.key ? artUrls.get(d.key) || null : null });
});

// Lyric cards
handle('card:save', async (data, name) => {
  const img = nativeImage.createFromDataURL(String(data || ''));
  if (img.isEmpty()) throw fail('bad_image', 'The card couldn’t be made.');
  clipboard.writeImage(img);
  const safe = String(name || 'Afterglow lyric').replace(/[\\/:*?"<>|]+/g, '').slice(0, 80) || 'Afterglow lyric';
  const r = await dialog.showSaveDialog(win, { title: 'Save lyric card', defaultPath: path.join(app.getPath('pictures'), safe + '.png'), filters: [{ name: 'PNG image', extensions: ['png'] }] });
  if (r.canceled || !r.filePath) return { saved: false, copied: true };
  fs.writeFileSync(r.filePath, img.toPNG());
  return { saved: true, copied: true, path: r.filePath };
});
handle('card:show', p => { if (p) shell.showItemInFolder(String(p)); return { ok: true }; });

// Updates
let updateTimer = null;
async function checkUpdates(notify) {
  const r = await updater.check();
  if (notify && r.update && win && !win.isDestroyed()) win.webContents.send('update:available', r.update);
  return r;
}
handle('update:check', () => checkUpdates(false));
handle('update:install', () => updater.install(p => { if (win && !win.isDestroyed()) win.webContents.send('update:progress', p); }));
handle('app:version', () => app.getVersion());

// ---------- window ----------
function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 420, minHeight: 520,
    backgroundColor: '#050307', title: 'Afterglow', autoHideMenuBar: true, show: false,
    icon: path.join(app.getAppPath(), 'build', 'icon.png'),
    webPreferences: { preload: path.join(app.getAppPath(), 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false }
  });
  const startHidden = process.argv.includes('--hidden');
  win.once('ready-to-show', () => { if (!startHidden || !desktop.keepInTray()) win.show(); });
  // Closing the window keeps Afterglow running in the tray (if that's on), so the lyrics bar, glow and Discord keep going.
  win.on('close', e => {
    if (!app.isQuitting && desktop.keepInTray()) { e.preventDefault(); win.hide(); desktop.trayTip(); }
  });
  win.loadFile(path.join(app.getAppPath(), 'app', 'index.html'));
  // Links open in the normal web browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file://')) { e.preventDefault(); if (/^https:\/\//.test(url)) shell.openExternal(url); } });
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    if (input.type === 'keyDown' && input.key === 'Escape' && win.isFullScreen()) { win.setFullScreen(false); }
  });
  win.on('closed', () => { win = null; });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
  app.on('before-quit', () => { app.isQuitting = true; discord.disconnect(); });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    cfg = loadCfg();
    loadDiscord();
    // "React to my PC's sound": the page asks for screen capture with audio, and Windows hands back the sound
    // your PC is playing ("loopback"). No picker is shown and no video is kept.
    session.defaultSession.setDisplayMediaRequestHandler((req, cb) => {
      desktopCapturer.getSources({ types: ['screen'] }).then(src => cb(src[0] ? { video: src[0], audio: 'loopback' } : {})).catch(() => cb({}));
    });
    createWindow();
    desktop.init(() => win);
    if (dcfg.on && dcfg.id) discord.connect(dcfg.id);
    if (updater.configured()) {
      setTimeout(() => checkUpdates(true).catch(() => {}), 8000);
      updateTimer = setInterval(() => checkUpdates(true).catch(() => {}), 6 * 3600 * 1000);
    }
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin' && !desktop.keepInTray()) app.quit(); });
}
