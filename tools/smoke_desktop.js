const { _electron } = require('playwright');
(async () => {
  const app = await _electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', '.'], env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: '1' } });
  const errs = [];
  app.on('window', w => { w.on('pageerror', e => errs.push(w.url().split('/').pop() + ': ' + e.message)); w.on('console', m => { if (m.type() === 'error') errs.push(w.url().split('/').pop() + ': ' + m.text()); }); });
  const win = await app.firstWindow();
  win.on('pageerror', e => errs.push('index: ' + e.message));
  await win.waitForTimeout(2500);
  const st = await win.evaluate(async () => ({ desk: await window.afterglow.desktop.get(), dc: await window.afterglow.discord.get(), upd: await window.afterglow.update.check(), ver: await window.afterglow.version() }));
  await win.evaluate(() => window.afterglow.desktop.set({ screenGlow: true, mini: true }));
  await win.waitForTimeout(3000);
  const wins = app.windows().map(w => w.url().split('/').pop());
  const mini = app.windows().find(w => w.url().endsWith('mini.html'));
  const overlay = app.windows().find(w => w.url().endsWith('overlay.html'));
  const miniText = mini ? await mini.evaluate(() => ({ cur: document.getElementById('cur').textContent, next: document.getElementById('next').textContent, glow: getComputedStyle(document.documentElement).getPropertyValue('--glow') })) : null;
  if (mini) await mini.screenshot({ path: '/home/claude/shot_mini.png' });
  if (overlay) await overlay.screenshot({ path: '/home/claude/shot_overlay.png' });
  const bounds = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map(w => ({ t: w.getTitle(), b: w.getBounds(), top: w.isAlwaysOnTop(), vis: w.isVisible() })));
  const settingsShot = await win.evaluate(() => { document.getElementById('setBtn').click(); return { sysHint: document.getElementById('sysHint').textContent, dkGlow: document.getElementById('dkGlow').checked, dkMini: document.getElementById('dkMini').checked, dc: document.getElementById('dcSetup').hidden }; });
  await win.waitForTimeout(400); await win.screenshot({ path: '/home/claude/shot_settings.png' });
  // tray-style remote command reaches the page (demo pauses)
  const before = await win.evaluate(() => document.getElementById('play').getAttribute('aria-label'));
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find(x => x.getTitle() === 'Afterglow'); w.webContents.send('remote:cmd', 'playpause'); });
  await win.waitForTimeout(300);
  const after = await win.evaluate(() => document.getElementById('play').getAttribute('aria-label'));
  // closing hides to tray instead of quitting
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find(x => x.getTitle() === 'Afterglow').close(); });
  await win.waitForTimeout(500);
  const afterClose = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map(w => w.getTitle() + ':' + (w.isVisible() ? 'shown' : 'hidden')));
  await win.evaluate(() => window.afterglow.desktop.set({ screenGlow: false, mini: false }));
  await win.waitForTimeout(500);
  const afterOff = app.windows().map(w => w.url().split('/').pop());
  console.log(JSON.stringify({ st, wins, miniText, bounds, settingsShot, remote: [before, after], afterClose, afterOff, errs }, null, 1));
  await app.evaluate(({ app }) => { app.isQuitting = true; app.quit(); });
})().catch(e => { console.error('FAIL', e); process.exit(1); });
