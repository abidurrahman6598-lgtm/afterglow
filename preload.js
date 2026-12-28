// Gives the pages a small, fixed set of calls into the app. Nothing else from Node is exposed.
const { contextBridge, ipcRenderer } = require('electron');

async function call(channel, ...args) {
  const r = await ipcRenderer.invoke(channel, ...args);
  if (r && r.__err) {
    const e = new Error(r.message);
    e.code = r.code; e.retryAfterMs = r.retryAfterMs;
    throw e;
  }
  return r;
}
const listen = channel => cb => { const f = (_e, d) => cb(d); ipcRenderer.on(channel, f); return () => ipcRenderer.removeListener(channel, f); };

contextBridge.exposeInMainWorld('afterglow', {
  spotify: {
    status: () => call('sp:status'),
    login: clientId => call('sp:login', clientId),
    logout: () => call('sp:logout'),
    nowPlaying: () => call('sp:now'),
    command: cmd => call('sp:cmd', cmd)
  },
  lyrics: query => call('lyrics', query),
  open: url => call('open', url),
  toggleFullscreen: () => call('win:fullscreen'),
  setOnTop: on => call('win:ontop', on),
  version: () => call('app:version'),

  // desktop features
  desktop: { get: () => call('desk:get'), set: patch => call('desk:set', patch), onChanged: listen('desktop:changed') },
  sendFx: data => ipcRenderer.send('fx', data),
  sendLyric: data => ipcRenderer.send('lyric', data),
  sendNowPlaying: data => ipcRenderer.send('np', data),
  onRemote: listen('remote:cmd'),
  remote: cmd => ipcRenderer.send('remote', cmd),
  onFx: listen('fx'),
  onLyric: listen('lyric'),

  discord: { get: () => call('discord:get'), set: patch => call('discord:set', patch), onState: listen('discord:state') },
  card: { save: (dataUrl, name) => call('card:save', dataUrl, name), show: p => call('card:show', p) },
  update: { check: () => call('update:check'), install: () => call('update:install'), onAvailable: listen('update:available'), onProgress: listen('update:progress') }
});
