// Discord status: shows "Listening to <song>" on your Discord profile while Afterglow follows a song.
// Needs a Discord application ID (free, made once at discord.com/developers/applications).
const { Client } = require('@xhayper/discord-rpc');

const LISTENING = 2;
let client = null, clientId = '', ready = false, connecting = false;
let last = null, lastSentAt = 0, pending = null, timer = null, retryTimer = null;
let onState = () => {};

function status() { return { connected: ready, clientId }; }

async function connect(id) {
  if (!id) return;
  if (client && clientId === id && (ready || connecting)) return;
  await disconnect();
  clientId = id; connecting = true;
  client = new Client({ clientId: id, transport: { type: 'ipc' } });
  client.on('ready', () => { ready = true; connecting = false; onState(status()); if (last) push(last, true); });
  client.on('disconnected', () => { ready = false; onState(status()); scheduleRetry(); });
  try { await client.login(); }
  catch (e) { ready = false; connecting = false; onState({ ...status(), error: 'Discord isn’t open, or the Application ID is wrong. Afterglow will keep trying.' }); scheduleRetry(); }
}
function scheduleRetry() {
  clearTimeout(retryTimer);
  if (!clientId) return;
  retryTimer = setTimeout(() => { const id = clientId; clientId = ''; connect(id); }, 30000);
}
async function disconnect() {
  clearTimeout(retryTimer); clearTimeout(timer); pending = null;
  if (client) { try { if (ready) await client.user?.clearActivity(); } catch (e) {} try { await client.destroy(); } catch (e) {} }
  client = null; ready = false; connecting = false; clientId = '';
}

// Discord accepts about 5 updates per 20 seconds, so updates are spaced at least 4 seconds apart.
function update(np) {
  last = np;
  const wait = Math.max(0, 4200 - (Date.now() - lastSentAt));
  pending = np;
  if (timer) return;
  timer = setTimeout(() => { timer = null; const p = pending; pending = null; if (p) push(p); }, wait);
}
async function push(np, force) {
  if (!ready || !client || !client.user) return;
  lastSentAt = Date.now();
  try {
    if (!np || !np.title || !np.playing) { await client.user.clearActivity(); return; }
    const a = {
      type: LISTENING,
      details: np.title.slice(0, 120),
      state: (np.line ? np.line : (np.artist ? 'by ' + np.artist : 'Afterglow')).slice(0, 120),
      largeImageText: (np.artist || np.title).slice(0, 120),
      instance: false
    };
    if (np.artUrl) a.largeImageKey = np.artUrl;
    if (np.prog != null && np.dur) { const now = Date.now(); a.startTimestamp = Math.round(now - np.prog * 1000); a.endTimestamp = Math.round(now + (np.dur - np.prog) * 1000); }
    await client.user.setActivity(a);
  } catch (e) { /* Discord closed mid-update; the disconnect handler retries */ }
}

module.exports = { connect, disconnect, update, status, onStateChange: fn => { onState = fn; } };
