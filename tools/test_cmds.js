const Module = require('module'); const handlers = {};
const fakeElectron = { app: { getVersion: () => '1.1.0', getPath: () => '/tmp/afterglow-test2', requestSingleInstanceLock: () => true, quit() {}, on() {}, whenReady: () => Promise.resolve() },
  BrowserWindow: Object.assign(function () { return { once() {}, loadFile() {}, on() {}, isMinimized: () => false, focus() {}, webContents: { setWindowOpenHandler() {}, on() {} } }; }, { getAllWindows: () => [] }),
  ipcMain: { handle: (c, f) => handlers[c] = f }, shell: { openExternal() {} }, safeStorage: { isEncryptionAvailable: () => false }, Menu: { setApplicationMenu() {} } };
const orig = Module._load; Module._load = function (r, ...a) { return r === 'electron' ? fakeElectron : orig.call(this, r, ...a); };
const log = []; let mode = 'ok';
const R = (status, body) => ({ ok: status < 300, status, text: async () => body ? JSON.stringify(body) : '', json: async () => body, headers: { get: () => null }, arrayBuffer: async () => new Uint8Array([1]).buffer });
global.fetch = async (url, o = {}) => {
  if (url.includes('accounts.spotify.com')) return R(200, { access_token: 'AT', expires_in: 3600, scope: 'user-read-currently-playing user-read-playback-state' });
  if (url.includes('i.scdn.co')) return { ...R(200, {}), headers: { get: () => 'image/jpeg' } };
  log.push(o.method + ' ' + url.replace('https://api.spotify.com/v1', '') + (o.body ? ' ' + o.body : ''));
  if (mode === 'premium') return R(403, { error: { status: 403, message: 'Player command failed: Premium required', reason: 'PREMIUM_REQUIRED' } });
  if (mode === 'nodev') return R(404, { error: { status: 404, message: 'Player command failed: No active device found', reason: 'NO_ACTIVE_DEVICE' } });
  if (url.includes('/me/library/contains')) return R(200, [true]);
  if (url.includes('/me/player/queue')) return R(200, { queue: [{ type: 'track', name: 'Q1', uri: 'spotify:track:q1', duration_ms: 100000, artists: [{ name: 'A' }], album: { images: [{ url: 'https://i.scdn.co/x', width: 64 }] } }] });
  if (url.includes('/me/player/devices')) return R(200, { devices: [{ id: 'd1', name: 'ABID', type: 'Computer', is_active: true }] });
  return R(204);
};
const fs = require('fs'); fs.mkdirSync('/tmp/afterglow-test2', { recursive: true });
fs.writeFileSync('/tmp/afterglow-test2/spotify.json', JSON.stringify({ clientId: 'c'.repeat(32), refresh: 'RT', scope: 'user-read-currently-playing user-read-playback-state' }));
require('../main.js');
(async () => {
  await new Promise(r => setTimeout(r, 10));
  const C = c => handlers['sp:cmd'](null, c);
  console.log('status', JSON.stringify(await handlers['sp:status']()));
  for (const c of [{ action: 'pause' }, { action: 'play' }, { action: 'next' }, { action: 'prev' }, { action: 'seek', value: 61234.6 }, { action: 'volume', value: 105 }, { action: 'shuffle', value: true }, { action: 'repeat', value: 'track' }, { action: 'like', value: true, uri: 'spotify:track:a' }, { action: 'like', value: false, uri: 'spotify:track:a' }, { action: 'liked', uri: 'spotify:track:a' }, { action: 'queue' }, { action: 'devices' }, { action: 'transfer', value: 'd1' }]) {
    const r = await C(c); if (r && r.__err) console.log('ERR', c.action, r.code); else if (['liked', 'queue', 'devices'].includes(c.action)) console.log(c.action, JSON.stringify(r).slice(0, 160));
  }
  mode = 'premium'; console.log('premium ->', JSON.stringify(await C({ action: 'next' })));
  mode = 'nodev'; console.log('nodev ->', (await C({ action: 'play' })).code);
  console.log(log.join('\n'));
})();
