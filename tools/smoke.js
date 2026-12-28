// Launches the real app under a virtual screen, takes a screenshot of its window, and reports page errors.
const { _electron } = require('playwright');
(async () => {
  const app = await _electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', '.'], env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: '1' } });
  const win = await app.firstWindow();
  const errs = []; win.on('pageerror', e => errs.push(e.message)); win.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await win.waitForTimeout(3000);
  const info = await win.evaluate(async () => ({ title: document.title, bridge: !!window.afterglow, keys: Object.keys(window.afterglow || {}).concat(Object.keys((window.afterglow||{}).spotify||{})), status: await window.afterglow.spotify.status(), setup: !document.getElementById('spSetup').hidden, sheet: !document.getElementById('alongSheet').hidden, node: typeof require }));
  let badLogin; try { await win.evaluate(() => window.afterglow.spotify.login('x')); } catch (e) { badLogin = e.message; }
  if (!badLogin) badLogin = await win.evaluate(() => window.afterglow.spotify.login('x').then(() => 'ok', e => e.code + ': ' + e.message));
  await win.screenshot({ path: '/home/claude/shot_real.png' });
  console.log(JSON.stringify({ info, badLogin, errs }, null, 1));
  await app.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
