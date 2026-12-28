// Update checker: looks at the latest GitHub release of the repo named in package.json ("afterglow.updateRepo"),
// and if it's newer, downloads its Afterglow-Setup.exe and runs it silently, then Afterglow restarts on the new version.
const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const pkg = require('../package.json');
const REPO = (pkg.afterglow && pkg.afterglow.updateRepo) || '';
let found = null;

const newer = (a, b) => {
  const pa = String(a).replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0); }
  return false;
};

async function check() {
  if (!REPO) return { configured: false, current: app.getVersion() };
  let r;
  try { r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Afterglow-updater' } }); }
  catch (e) { return { configured: true, current: app.getVersion(), error: 'No internet connection.' }; }
  if (r.status === 404) return { configured: true, current: app.getVersion(), latest: app.getVersion(), upToDate: true };
  if (!r.ok) return { configured: true, current: app.getVersion(), error: 'GitHub answered ' + r.status + '.' };
  const j = await r.json();
  const asset = (j.assets || []).find(a => /setup.*\.exe$/i.test(a.name));
  const latest = String(j.tag_name || '').replace(/^v/, '');
  if (!asset || !newer(latest, app.getVersion())) { found = null; return { configured: true, current: app.getVersion(), latest, upToDate: true }; }
  found = { version: latest, url: asset.browser_download_url, size: asset.size, notes: String(j.body || '').slice(0, 600) };
  return { configured: true, current: app.getVersion(), latest, upToDate: false, update: { version: found.version, size: found.size, notes: found.notes } };
}

async function install(onProgress) {
  if (!found) throw Object.assign(new Error('No update is waiting.'), { code: 'no_update' });
  const file = path.join(os.tmpdir(), `Afterglow-Setup-${found.version}.exe`);
  const r = await fetch(found.url, { headers: { 'User-Agent': 'Afterglow-updater' } });
  if (!r.ok || !r.body) throw Object.assign(new Error('The download failed (' + r.status + ').'), { code: 'download_failed' });
  const total = +r.headers.get('content-length') || found.size || 0;
  const out = fs.createWriteStream(file);
  let got = 0;
  const reader = r.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    got += value.length; out.write(Buffer.from(value));
    if (total) onProgress(Math.round(got / total * 100));
  }
  await new Promise((res, rej) => { out.end(); out.on('finish', res); out.on('error', rej); });
  // /S = silent install over the current copy; the installer reopens Afterglow when it's done.
  spawn(file, ['/S'], { detached: true, stdio: 'ignore' }).unref();
  setTimeout(() => app.exit(0), 400);
  return { ok: true };
}

module.exports = { check, install, configured: () => !!REPO };
