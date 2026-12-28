// Desktop features: whole-screen edge glow, floating lyrics bar, tray icon, start with Windows and global hotkeys.
// The main window's page stays in charge of the music; this file only owns the extra windows and forwards
// what the page sends (glow level, current lyric) to them.
const { app, BrowserWindow, Tray, Menu, globalShortcut, screen, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');

const ROOT = app.getAppPath();
const DEFAULTS = { screenGlow: false, mini: false, tray: true, startup: false, hotkeys: true, miniBounds: null, trayTipShown: false };
let S = { ...DEFAULTS };
let getMain = () => null;
let overlay = null, mini = null, tray = null;
let np = { title: '', artist: '', playing: false };
const prefsPath = () => path.join(app.getPath('userData'), 'desktop.json');

function load() { try { S = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(prefsPath(), 'utf8')) }; } catch (e) { S = { ...DEFAULTS }; } }
function save() { try { fs.mkdirSync(path.dirname(prefsPath()), { recursive: true }); fs.writeFileSync(prefsPath(), JSON.stringify(S, null, 2)); } catch (e) {} }
const state = () => ({ screenGlow: S.screenGlow, mini: S.mini, tray: S.tray, startup: S.startup, hotkeys: S.hotkeys });
function tellMain() { const w = getMain(); if (w && !w.isDestroyed()) w.webContents.send('desktop:changed', state()); }
function sendCommand(cmd) { const w = getMain(); if (w && !w.isDestroyed()) w.webContents.send('remote:cmd', cmd); }

const webPrefs = { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false };

// ---------- whole-screen glow ----------
function openOverlay() {
  if (overlay && !overlay.isDestroyed()) return;
  const d = screen.getPrimaryDisplay();
  overlay = new BrowserWindow({
    ...d.bounds, frame: false, transparent: true, backgroundColor: '#00000000', resizable: false, movable: false,
    focusable: false, skipTaskbar: true, hasShadow: false, alwaysOnTop: true, show: false, title: 'Afterglow screen glow',
    webPreferences: webPrefs
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setIgnoreMouseEvents(true);
  overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlay.loadFile(path.join(ROOT, 'app', 'overlay.html'));
  overlay.once('ready-to-show', () => overlay && overlay.showInactive());
  overlay.on('closed', () => { overlay = null; });
}
function closeOverlay() { if (overlay && !overlay.isDestroyed()) overlay.close(); overlay = null; }
function fitOverlay() { if (overlay && !overlay.isDestroyed()) overlay.setBounds(screen.getPrimaryDisplay().bounds); }

// ---------- floating lyrics bar ----------
function openMini() {
  if (mini && !mini.isDestroyed()) { mini.showInactive(); return; }
  const wa = screen.getPrimaryDisplay().workArea;
  const w = Math.min(820, wa.width - 40), h = 118;
  let b = S.miniBounds;
  const onScreen = b && screen.getAllDisplays().some(dp => b.x >= dp.workArea.x - 50 && b.y >= dp.workArea.y - 50 && b.x < dp.workArea.x + dp.workArea.width - 50 && b.y < dp.workArea.y + dp.workArea.height - 30);
  if (!onScreen) b = { x: Math.round(wa.x + (wa.width - w) / 2), y: wa.y + wa.height - h - 24, width: w, height: h };
  mini = new BrowserWindow({
    ...b, minWidth: 360, minHeight: 84, maxHeight: 220, frame: false, transparent: true, backgroundColor: '#00000000',
    skipTaskbar: true, hasShadow: false, alwaysOnTop: true, resizable: true, maximizable: false, fullscreenable: false, show: false,
    title: 'Afterglow lyrics bar', webPreferences: webPrefs
  });
  mini.setAlwaysOnTop(true, 'screen-saver');
  mini.loadFile(path.join(ROOT, 'app', 'mini.html'));
  mini.once('ready-to-show', () => mini && mini.showInactive());
  const remember = () => { if (mini && !mini.isDestroyed()) { S.miniBounds = mini.getBounds(); save(); } };
  mini.on('moved', remember); mini.on('resized', remember);
  mini.on('closed', () => { mini = null; });
}
function closeMini() { if (mini && !mini.isDestroyed()) mini.close(); mini = null; }

// ---------- settings ----------
function apply() {
  S.screenGlow ? openOverlay() : closeOverlay();
  S.mini ? openMini() : closeMini();
  S.tray ? makeTray() : destroyTray();
  if (process.platform === 'win32' || process.platform === 'darwin') {
    try { app.setLoginItemSettings({ openAtLogin: !!S.startup, args: ['--hidden'] }); } catch (e) {}
  }
  registerHotkeys();
}
function set(patch) {
  for (const k of Object.keys(DEFAULTS)) if (k in (patch || {}) && k !== 'miniBounds' && k !== 'trayTipShown') S[k] = !!patch[k];
  save(); apply(); tellMain(); buildTrayMenu();
  return state();
}

// ---------- tray ----------
function show() { const w = getMain(); if (!w) return; if (w.isMinimized()) w.restore(); w.show(); w.focus(); }
function makeTray() {
  if (tray) return;
  const img = nativeImage.createFromPath(path.join(ROOT, 'build', 'icon.png')).resize({ width: 32, height: 32 });
  tray = new Tray(img);
  tray.setToolTip('Afterglow');
  tray.on('click', show);
  tray.on('double-click', show);
  buildTrayMenu();
}
function destroyTray() { if (tray) { tray.destroy(); tray = null; } }
function buildTrayMenu() {
  if (!tray) return;
  const label = np.title ? (np.title + (np.artist ? ' · ' + np.artist : '')).slice(0, 60) : 'Nothing playing';
  tray.setToolTip(np.title ? 'Afterglow: ' + label : 'Afterglow');
  const toggle = (k) => () => set({ [k]: !S[k] });
  tray.setContextMenu(Menu.buildFromTemplate([
    { label, enabled: false },
    { label: np.playing ? 'Pause' : 'Play', click: () => sendCommand('playpause') },
    { label: 'Next song', click: () => sendCommand('next') },
    { label: 'Previous song', click: () => sendCommand('prev') },
    { type: 'separator' },
    { label: 'Open Afterglow', click: show },
    { label: 'Lyrics bar', type: 'checkbox', checked: S.mini, click: toggle('mini') },
    { label: 'Glow around my screen', type: 'checkbox', checked: S.screenGlow, click: toggle('screenGlow') },
    { type: 'separator' },
    { label: 'Start with Windows', type: 'checkbox', checked: S.startup, click: toggle('startup') },
    { label: 'Keep running here when closed', type: 'checkbox', checked: S.tray, click: toggle('tray') },
    { type: 'separator' },
    { label: 'Quit Afterglow', click: () => { app.isQuitting = true; app.quit(); } }
  ]));
}
function trayTip() {
  if (!tray || S.trayTipShown || process.platform !== 'win32') return;
  S.trayTipShown = true; save();
  try { tray.displayBalloon({ title: 'Afterglow is still running', content: 'It keeps following your music here. Right-click this icon for controls, or choose Quit.', iconType: 'info' }); } catch (e) {}
}

// ---------- global hotkeys ----------
const HOTKEYS = [
  ['CommandOrControl+Alt+Space', () => sendCommand('playpause')],
  ['CommandOrControl+Alt+Right', () => sendCommand('next')],
  ['CommandOrControl+Alt+Left', () => sendCommand('prev')],
  ['CommandOrControl+Alt+Up', () => sendCommand('volup')],
  ['CommandOrControl+Alt+Down', () => sendCommand('voldown')],
  ['CommandOrControl+Alt+L', () => set({ mini: !S.mini })],
  ['CommandOrControl+Alt+G', () => set({ screenGlow: !S.screenGlow })],
  ['CommandOrControl+Alt+A', show]
];
function registerHotkeys() {
  globalShortcut.unregisterAll();
  if (!S.hotkeys) return;
  for (const [acc, fn] of HOTKEYS) { try { globalShortcut.register(acc, fn); } catch (e) {} }
}

// ---------- messages from the main page ----------
function fx(data) {
  if (overlay && !overlay.isDestroyed()) overlay.webContents.send('fx', data);
  if (mini && !mini.isDestroyed()) mini.webContents.send('fx', data);
}
function lyric(data) { if (mini && !mini.isDestroyed()) mini.webContents.send('lyric', data); }
function nowPlaying(data) {
  const changed = data.title !== np.title || data.playing !== np.playing || data.artist !== np.artist;
  np = { title: data.title || '', artist: data.artist || '', playing: !!data.playing };
  if (changed) buildTrayMenu();
}

function init(mainGetter) {
  getMain = mainGetter;
  load(); apply();
  screen.on('display-metrics-changed', fitOverlay);
  screen.on('display-added', fitOverlay);
  screen.on('display-removed', fitOverlay);
  app.on('will-quit', () => globalShortcut.unregisterAll());
}

module.exports = {
  init, set, state, fx, lyric, nowPlaying, sendCommand, show, trayTip,
  keepInTray: () => !!(S.tray && tray), closeMini: () => set({ mini: false }), HOTKEYS: HOTKEYS.map(h => h[0])
};
