// balBul Studio Sticker — API server
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { startSession, publicState, getSession, logoutSession, touch, restoreSessions } from './lib/sessions.js';
import { processSticker, MAX_SECONDS, SHAPES } from './lib/media.js';
import { sendSticker } from './lib/soundSticker.js';
import { startTunnel } from './lib/tunnel.js';

const PORT = Number(process.env.PORT || 3000);
const MAX_MB = Number(process.env.MAX_UPLOAD_MB || 15);
const origins = (process.env.ALLOWED_ORIGINS || '*').split(',').map((s) => s.trim()).filter(Boolean);

const app = express();
app.set('trust proxy', 1);
app.use(cors({ origin: origins.includes('*') ? true : origins }));
app.use(express.json({ limit: '20kb' }));

const upload = multer({
  dest: path.join(os.tmpdir(), 'balbul-uploads'),
  limits: { fileSize: MAX_MB * 1024 * 1024, files: 2 },
});

const SID_RE = /^[A-Za-z0-9_-]{24,64}$/;
function sidOf(req, res) {
  const sid = req.params.sid;
  if (!SID_RE.test(sid || '')) { res.status(400).json({ error: 'ID sesi nggak valid' }); return null; }
  return sid;
}

// antrean ffmpeg biar CPU server gratisan nggak jebol
let queue = Promise.resolve();
let waiting = 0;
function enqueue(job) {
  waiting++;
  const p = queue.then(job, job);
  queue = p.catch(() => {}).finally(() => { waiting--; });
  return p;
}

app.get('/', (req, res) => res.json({ ok: true, name: 'balBul Studio Sticker API' }));
app.get('/api/health', (req, res) => res.json({ ok: true, maxSeconds: MAX_SECONDS, maxMB: MAX_MB, shapes: SHAPES, queue: waiting }));

app.get('/api/session/:sid', (req, res) => {
  const sid = sidOf(req, res);
  if (!sid) return;
  touch(sid);
  res.json(publicState(sid));
});

app.post('/api/session/:sid/start', async (req, res) => {
  const sid = sidOf(req, res);
  if (!sid) return;
  const method = req.body?.method === 'code' ? 'code' : 'qr';
  let phone = String(req.body?.phone || '').replace(/\D/g, '');
  if (phone.startsWith('0')) phone = `62${phone.slice(1)}`;
  if (method === 'code' && (phone.length < 10 || phone.length > 15)) {
    return res.status(400).json({ error: 'Nomor WA nggak valid. Contoh: 6281234567890' });
  }
  try {
    await startSession(sid, { method, phone });
    res.json(publicState(sid));
  } catch (e) {
    res.status(503).json({ error: e.message });
  }
});

app.post('/api/session/:sid/logout', async (req, res) => {
  const sid = sidOf(req, res);
  if (!sid) return;
  await logoutSession(sid);
  res.json({ status: 'idle' });
});

const lastSend = new Map();
app.post('/api/session/:sid/sticker',
  upload.fields([{ name: 'media', maxCount: 1 }, { name: 'audio', maxCount: 1 }]),
  async (req, res) => {
    const files = [...(req.files?.media || []), ...(req.files?.audio || [])];
    const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'balbul-'));
    const cleanup = () => Promise.all([
      fs.rm(workDir, { recursive: true, force: true }),
      ...files.map((f) => fs.rm(f.path, { force: true })),
    ]);
    try {
      const sid = sidOf(req, res);
      if (!sid) return;
      const s = getSession(sid);
      if (!s || s.status !== 'open') return res.status(409).json({ error: 'WhatsApp belum tertaut' });
      if (Date.now() - (lastSend.get(sid) || 0) < 4000) return res.status(429).json({ error: 'Sabar, tunggu beberapa detik dulu ya' });
      const media = req.files?.media?.[0];
      if (!media) return res.status(400).json({ error: 'Upload video, GIF, atau gambar dulu' });
      lastSend.set(sid, Date.now());

      const b = req.body || {};
      const result = await enqueue(() => processSticker({
        mediaPath: media.path,
        audioPath: req.files?.audio?.[0]?.path,
        shape: b.shape,
        border: b.border === '1',
        mute: b.mute === '1',
        start: Number(b.start) || 0,
        pack: String(b.pack || '').slice(0, 60),
        author: String(b.author || '').slice(0, 60),
        workDir,
      }));
      const live = getSession(sid);
      if (!live || live.status !== 'open' || !live.sock) throw new Error('Koneksi WhatsApp keputus pas proses, coba lagi');
      const id = await sendSticker(live.sock, live.me.jid, result.webp, result.ogg, result.animated, result.duration || MAX_SECONDS);
      res.json({
        ok: true,
        id,
        webp: result.webp.toString('base64'),
        size: result.webp.length,
        duration: result.duration,
        animated: result.animated,
        hasAudio: !!result.ogg,
      });
    } catch (e) {
      console.error('[sticker]', e);
      if (!res.headersSent) res.status(500).json({ error: e.message || 'Gagal bikin stiker' });
    } finally {
      cleanup().catch(() => {});
    }
  });

app.use((err, req, res, next) => { // error multer (file kegedean dll)
  if (err?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: `File maksimal ${MAX_MB} MB` });
  console.error(err);
  res.status(500).json({ error: err.message || 'Server error' });
});

app.listen(PORT, async () => {
  const n = await restoreSessions().catch(() => 0);
  console.log(`balBul Studio Sticker API jalan di port ${PORT} (${n} sesi dipulihkan)`);
  if (process.env.TUNNEL === '1') startTunnel(PORT);
});
