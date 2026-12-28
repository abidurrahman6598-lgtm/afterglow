// Runs main.js with a stand-in Electron and fetch, then exercises lyrics + nowPlaying + token refresh.
const Module = require('module'); const handlers = {};
const fakeElectron = {
  app: { getVersion: () => '1.0.0', getPath: () => '/tmp/afterglow-test', requestSingleInstanceLock: () => true, quit() {}, on() {}, whenReady: () => Promise.resolve() },
  BrowserWindow: Object.assign(function () { return { once() {}, loadFile() {}, on() {}, isMinimized: () => false, focus() {}, webContents: { setWindowOpenHandler() {}, on() {} } }; }, { getAllWindows: () => [] }), ipcMain: { handle: (c, f) => handlers[c] = f }, shell: { openExternal() {} },
  safeStorage: { isEncryptionAvailable: () => false }, Menu: { setApplicationMenu() {} }
};
const orig = Module._load; Module._load = function (r, ...a) { return r === 'electron' ? fakeElectron : orig.call(this, r, ...a); };
const seen = [];
global.fetch = async (url, opts = {}) => {
  seen.push(String(url).replace(/\?.*/, '') + ' ' + (opts.headers && (opts.headers['User-Agent'] || opts.headers.Authorization || '') || ''));
  const J = (status, body, headers = {}) => ({ ok: status < 300, status, json: async () => body, headers: { get: k => headers[k.toLowerCase()] || null }, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer });
  if (url.includes('lrclib.net/api/get')) return J(404, { code: 404 });
  if (url.includes('lrclib.net/api/search')) return J(200, [{ duration: 150, plainLyrics: 'p' }, { duration: 212, syncedLyrics: '[00:01.00] a' }, { duration: 300, syncedLyrics: '[00:01.00] far' }]);
  if (url.includes('accounts.spotify.com/api/token')) return J(200, { access_token: 'AT', expires_in: 3600 });
  if (url.includes('/v1/me/player')) return J(200, { is_playing: true, progress_ms: 61000, currently_playing_type: 'track', item: { type: 'track', uri: 'spotify:track:X', name: 'THE GREATEST', duration_ms: 246000, artists: [{ name: 'Billie Eilish' }], album: { images: [{ url: 'https://i.scdn.co/a', width: 640 }, { url: 'https://i.scdn.co/b', width: 300 }, { url: 'https://i.scdn.co/c', width: 64 }] } } });
  if (url.includes('i.scdn.co')) return { ...J(200, {}), headers: { get: () => 'image/jpeg' } };
  throw new Error('unexpected ' + url);
};
require('fs').mkdirSync('/tmp/afterglow-test', { recursive: true });
require('fs').writeFileSync('/tmp/afterglow-test/spotify.json', JSON.stringify({ clientId: 'c'.repeat(32), refresh: 'RT' }));
require('../main.js');
(async () => {
  console.log('channels', Object.keys(handlers).join(','));
  // cfg loads in whenReady (never resolves here) -> load manually via status before/after
  console.log('lyrics', JSON.stringify(await handlers['lyrics'](null, { title: 'THE GREATEST (feat. X)', artist: 'Billie Eilish, Y', dur: 213 })));
  console.log('badId', JSON.stringify(await handlers['sp:login'](null, 'nope')));
  await new Promise(r => setTimeout(r, 10)); console.log('status', JSON.stringify(await handlers['sp:status']())); console.log('now', JSON.stringify(await handlers['sp:now']()));
  console.log(seen.join('\n'));
})();
