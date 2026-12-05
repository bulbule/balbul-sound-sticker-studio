// Kelola sesi WhatsApp per pengguna (tautkan via QR atau kode pairing).
import fs from 'node:fs/promises';
import path from 'node:path';
import QRCode from 'qrcode';
import pino from 'pino';
import makeWASocket, {
  useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers, jidNormalizedUser,
} from '@whiskeysockets/baileys';

const logger = pino({ level: process.env.WA_LOG || 'silent' });
const DATA_DIR = process.env.DATA_DIR || path.resolve('data');
const MAX_SESSIONS = Number(process.env.MAX_SESSIONS || 30);
const sessions = new Map();

let waVersion = null;
async function version() {
  if (!waVersion) {
    try { waVersion = (await fetchLatestBaileysVersion()).version; } catch { /* pakai bawaan Baileys */ }
  }
  return waVersion || undefined;
}

const dirOf = (sid) => path.join(DATA_DIR, 'sessions', sid);
const maskNumber = (n) => (n.length > 8 ? `+${n.slice(0, 5)}••••${n.slice(-4)}` : `+${n}`);

export const getSession = (sid) => sessions.get(sid);

export function touch(sid) {
  const s = sessions.get(sid);
  if (s) s.lastSeen = Date.now();
}

export function publicState(sid) {
  const s = sessions.get(sid);
  if (!s) return { status: 'idle' };
  return {
    status: s.status, // idle | connecting | qr | code | open | reconnecting | expired | loggedout | error
    method: s.method,
    qr: s.status === 'qr' ? s.qrDataUrl : null,
    code: s.status === 'code' ? s.code : null,
    me: s.status === 'open' ? s.me : null,
    error: s.error || null,
  };
}

async function closeSock(s) {
  if (!s.sock) return;
  try { s.sock.ev.removeAllListeners(); } catch { /* ignore */ }
  try { s.sock.end(undefined); } catch { /* ignore */ }
  s.sock = null;
}

async function connect(s) {
  await fs.mkdir(dirOf(s.sid), { recursive: true });
  const { state, saveCreds } = await useMultiFileAuthState(dirOf(s.sid));
  const sock = makeWASocket({
    auth: state,
    logger,
    version: await version(),
    browser: Browsers.macOS('Chrome'),
    markOnlineOnConnect: false,
    syncFullHistory: false,
    shouldSyncHistoryMessage: () => false,
    generateHighQualityLinkPreview: false,
  });
  s.sock = sock;
  s.codeRequested = false;
  s.qrCount = 0;

  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (s.sock !== sock) return; // socket lama
    try {
      if (qr) {
        s.qrCount++;
        if (s.method === 'code' && s.phone && !state.creds.registered) {
          if (!s.codeRequested) {
            s.codeRequested = true;
            const code = await sock.requestPairingCode(s.phone);
            s.code = (code || '').match(/.{1,4}/g)?.join('-') || code;
            s.status = 'code';
          }
        } else {
          s.qrDataUrl = await QRCode.toDataURL(qr, { margin: 1, width: 360 });
          s.status = 'qr';
        }
      }
      if (connection === 'open') {
        const id = jidNormalizedUser(sock.user.id);
        const number = id.split('@')[0];
        s.me = { jid: id, number: maskNumber(number), name: sock.user.name || sock.user.notify || '' };
        s.status = 'open';
        s.error = null;
        s.retries = 0;
        s.qrDataUrl = null;
        s.code = null;
      }
      if (connection === 'close') {
        const code = lastDisconnect?.error?.output?.statusCode;
        s.sock = null;
        if (s.stopped) return;
        if (code === DisconnectReason.loggedOut) {
          s.status = 'loggedout';
          s.me = null;
          await fs.rm(dirOf(s.sid), { recursive: true, force: true });
          return;
        }
        if (!state.creds.registered && (code === DisconnectReason.timedOut || s.qrCount >= 5)) {
          s.status = 'expired'; // QR / kode kadaluarsa, user minta ulang
          return;
        }
        if (s.retries >= 6) { s.status = 'error'; s.error = 'Koneksi WhatsApp putus, coba tautkan ulang'; return; }
        s.retries++;
        s.status = state.creds.registered ? 'reconnecting' : 'connecting';
        setTimeout(() => { if (!s.stopped && !s.sock) connect(s).catch(fail(s)); },
          code === DisconnectReason.restartRequired ? 300 : 1500 * s.retries);
      }
    } catch (e) {
      fail(s)(e);
    }
  });
}

const fail = (s) => (e) => {
  s.status = 'error';
  s.error = e?.message || String(e);
};

export async function startSession(sid, { method = 'qr', phone } = {}) {
  let s = sessions.get(sid);
  if (s && ['open', 'reconnecting'].includes(s.status)) return s;
  if (!s && sessions.size >= MAX_SESSIONS) throw new Error('Server lagi penuh, coba lagi nanti');
  if (s) { s.stopped = true; await closeSock(s); }
  // mulai bersih kalau belum pernah tertaut
  const credsFile = path.join(dirOf(sid), 'creds.json');
  const registered = await fs.readFile(credsFile, 'utf8').then((t) => JSON.parse(t).registered).catch(() => false);
  if (!registered) await fs.rm(dirOf(sid), { recursive: true, force: true });

  s = { sid, method, phone, status: 'connecting', retries: 0, lastSeen: Date.now(), stopped: false };
  sessions.set(sid, s);
  connect(s).catch(fail(s));
  return s;
}

export async function logoutSession(sid) {
  const s = sessions.get(sid);
  if (s) {
    s.stopped = true;
    try { await s.sock?.logout(); } catch { /* ignore */ }
    await closeSock(s);
    sessions.delete(sid);
  }
  await fs.rm(dirOf(sid), { recursive: true, force: true });
}

/** Sambung ulang sesi yang udah tertaut pas server nyala lagi (kalau disk-nya awet). */
export async function restoreSessions() {
  const root = path.join(DATA_DIR, 'sessions');
  const dirs = await fs.readdir(root).catch(() => []);
  for (const sid of dirs) {
    const ok = await fs.readFile(path.join(root, sid, 'creds.json'), 'utf8').then((t) => JSON.parse(t).registered).catch(() => false);
    if (ok) {
      const s = { sid, method: 'qr', status: 'reconnecting', retries: 0, lastSeen: Date.now(), stopped: false };
      sessions.set(sid, s);
      connect(s).catch(fail(s));
    }
  }
  return sessions.size;
}

// Bersihin sesi yang ditinggal waktu lagi nunggu QR/kode
setInterval(() => {
  const now = Date.now();
  for (const s of sessions.values()) {
    if (s.status !== 'open' && s.status !== 'reconnecting' && now - s.lastSeen > 10 * 60_000) {
      s.stopped = true;
      closeSock(s);
      sessions.delete(s.sid);
    }
  }
}, 60_000).unref();
