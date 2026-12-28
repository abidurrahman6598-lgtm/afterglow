const Module = require('module');
const fakeElectron = { app: { getVersion: () => '1.2.0', getAppPath: () => process.cwd(), exit() { console.log('app.exit called'); } } };
const orig = Module._load;
let repo = 'someone/afterglow';
Module._load = function (r, ...a) {
  if (r === 'electron') return fakeElectron;
  if (r.endsWith('package.json') && a[0] && a[0].filename && a[0].filename.includes('updater')) return { afterglow: { updateRepo: repo } };
  if (r === 'child_process') return { spawn: (f, args) => { console.log('spawn', require('path').basename(f), args.join(' ')); return { unref() {} }; } };
  return orig.call(this, r, ...a);
};
global.fetch = async (url) => {
  if (url.includes('/releases/latest')) return { ok: true, status: 200, json: async () => ({ tag_name: 'v1.3.0', body: 'New stuff', assets: [{ name: 'Afterglow-Setup.exe', browser_download_url: 'https://github.com/x/releases/download/v1.3.0/Afterglow-Setup.exe', size: 6 }] }) };
  if (url.includes('Afterglow-Setup.exe')) { const chunks = [new Uint8Array([1, 2, 3]), new Uint8Array([4, 5, 6])]; let i = 0; return { ok: true, status: 200, headers: { get: () => '6' }, body: { getReader: () => ({ read: async () => i < chunks.length ? { done: false, value: chunks[i++] } : { done: true } }) } }; }
  throw new Error(url);
};
(async () => {
  const up = require('../lib/updater.js');
  console.log('check', JSON.stringify(await up.check()));
  const prog = []; await up.install(p => prog.push(p)); console.log('progress', prog.join(','));
  await new Promise(r => setTimeout(r, 600));
  const dc = require('../lib/discord.js');
  dc.onStateChange(s => console.log('discord state', JSON.stringify(s)));
  await dc.connect('123456789012345678');
  dc.update({ title: 'x', playing: true });
  await new Promise(r => setTimeout(r, 300));
  await dc.disconnect(); console.log('discord disconnected cleanly');
  process.exit(0);
})();
