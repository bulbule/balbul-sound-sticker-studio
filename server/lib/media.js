// Media pipeline: video / GIF / gambar (+ audio) -> stiker WhatsApp 512x512 WebP + audio Ogg/Opus.
// Cuma butuh ffmpeg + ffprobe (dengan encoder libwebp & libopus).
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets');

export const MAX_SECONDS = Number(process.env.MAX_SECONDS || 15);
const MAX_ANIM_BYTES = Number(process.env.MAX_ANIM_BYTES || 1_000_000); // WA nerima ~1 MB
const MAX_STATIC_BYTES = 100_000;
export const SHAPES = ['full', 'crop', 'circle', 'rounded', 'love', 'star'];

async function ffmpeg(args) {
  await run('ffmpeg', ['-hide_banner', '-v', 'error', '-y', ...args], { maxBuffer: 64 * 1024 * 1024 });
}

export async function probe(file) {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file]);
  return JSON.parse(stdout);
}

const IMAGE_CODECS = new Set(['png', 'mjpeg', 'webp', 'bmp', 'tiff', 'jpeg2000']);

export function detectKind(info) {
  const fmt = info.format?.format_name || '';
  const v = (info.streams || []).find((s) => s.codec_type === 'video');
  if (!v) return 'audio';
  if (fmt.includes('gif')) return 'gif';
  if (IMAGE_CODECS.has(v.codec_name) && (/image2|_pipe|png|webp/.test(fmt) || !Number(info.format?.duration))) return 'image';
  return 'video';
}

const hasAudio = (info) => (info.streams || []).some((s) => s.codec_type === 'audio');

function fitFilter(shape) {
  if (shape === 'full') {
    return 'scale=512:512:force_original_aspect_ratio=decrease:flags=lanczos,format=rgba,' +
      'pad=512:512:(ow-iw)/2:(oh-ih)/2:color=black@0';
  }
  return 'scale=512:512:force_original_aspect_ratio=increase:flags=lanczos,crop=512:512,format=rgba';
}

/** Susun argumen ffmpeg buat 1 percobaan encode. */
function stickerArgs({ media, kind, shape, border, start, dur, fps, quality, out }) {
  const animated = kind !== 'image';
  const inputs = [];
  if (kind === 'video') inputs.push('-ss', String(start));
  if (animated) inputs.push('-t', String(dur));
  inputs.push('-i', media);

  const useMask = shape !== 'full';
  const loopArgs = animated ? ['-loop', '1', '-t', String(dur)] : [];
  let idx = 1;
  let maskIdx = -1, borderIdx = -1;
  if (useMask) { inputs.push(...loopArgs, '-i', path.join(ASSETS, `mask-${shape}.png`)); maskIdx = idx++; }
  if (useMask && border) { inputs.push(...loopArgs, '-i', path.join(ASSETS, `border-${shape}.png`)); borderIdx = idx++; }

  let graph = `[0:v]${animated ? `fps=${fps},` : ''}${fitFilter(shape)}[v0]`;
  let last = 'v0';
  if (maskIdx > 0) {
    graph += `;[${maskIdx}:v]format=gray,scale=512:512[m];[${last}][m]alphamerge[v1]`;
    last = 'v1';
  }
  if (borderIdx > 0) {
    graph += `;[${last}][${borderIdx}:v]overlay=0:0:format=auto${animated ? ':shortest=1' : ''},format=rgba[v2]`;
    last = 'v2';
  }

  return [
    ...inputs,
    '-filter_complex', graph, '-map', `[${last}]`, '-an',
    '-c:v', 'libwebp', '-lossless', '0', '-q:v', String(quality), '-compression_level', '4',
    ...(animated ? ['-loop', '0'] : ['-frames:v', '1']),
    '-map_metadata', '-1', out,
  ];
}

async function encodeSticker(opts, workDir) {
  const out = path.join(workDir, 'sticker.webp');
  const animated = opts.kind !== 'image';
  const plan = animated
    ? (() => {
        const f = opts.dur <= 6 ? 15 : opts.dur <= 10 ? 12 : 10;
        return [[f, 60], [f, 42], [Math.max(8, f - 4), 35], [8, 25], [6, 18], [5, 10]];
      })()
    : [[0, 85], [0, 65], [0, 45], [0, 30]];
  const limit = animated ? MAX_ANIM_BYTES : MAX_STATIC_BYTES;
  let buf;
  for (const [fps, quality] of plan) {
    await ffmpeg(stickerArgs({ ...opts, fps, quality, out }));
    buf = await fs.readFile(out);
    if (buf.length <= limit) break;
  }
  return buf;
}

async function encodeAudio(src, start, dur, workDir) {
  const out = path.join(workDir, 'sound.ogg');
  await ffmpeg([
    ...(start > 0 ? ['-ss', String(start)] : []), '-t', String(dur), '-i', src,
    '-vn', '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '64k', '-application', 'audio',
    '-map_metadata', '-1', out,
  ]);
  const buf = await fs.readFile(out);
  return buf.length > 200 ? buf : null; // kosong = tanpa suara
}

/* ---------- EXIF stiker WhatsApp (nama pack & author) ---------- */
function webpDims(chunks) {
  const vp8 = chunks.find((c) => c.id === 'VP8 ');
  if (vp8) return { w: vp8.data.readUInt16LE(6) & 0x3fff, h: vp8.data.readUInt16LE(8) & 0x3fff, alpha: false };
  const vp8l = chunks.find((c) => c.id === 'VP8L');
  if (vp8l) {
    const bits = vp8l.data.readUInt32LE(1);
    return { w: (bits & 0x3fff) + 1, h: ((bits >>> 14) & 0x3fff) + 1, alpha: ((bits >>> 28) & 1) === 1 };
  }
  return { w: 512, h: 512, alpha: true };
}

export function addExif(webp, { pack, author, emojis = ['🔊'] }) {
  if (webp.toString('ascii', 0, 4) !== 'RIFF' || webp.toString('ascii', 8, 12) !== 'WEBP') throw new Error('Bukan file WebP');
  const json = Buffer.from(JSON.stringify({
    'sticker-pack-id': `balbul-${Date.now().toString(36)}`,
    'sticker-pack-name': pack,
    'sticker-pack-publisher': author,
    emojis,
  }), 'utf8');
  const head = Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0, 0, 0, 0, 0x16, 0x00, 0x00, 0x00]);
  head.writeUInt32LE(json.length, 14);
  const exif = Buffer.concat([head, json]);

  let chunks = [];
  for (let off = 12; off + 8 <= webp.length;) {
    const id = webp.toString('ascii', off, off + 4);
    const size = webp.readUInt32LE(off + 4);
    chunks.push({ id, data: webp.subarray(off + 8, off + 8 + size) });
    off += 8 + size + (size & 1);
  }
  chunks = chunks.filter((c) => c.id !== 'EXIF');
  let vp8x = chunks.find((c) => c.id === 'VP8X');
  if (!vp8x) {
    const { w, h, alpha } = webpDims(chunks);
    const d = Buffer.alloc(10);
    d[0] = alpha ? 0x10 : 0;
    d.writeUIntLE(w - 1, 4, 3);
    d.writeUIntLE(h - 1, 7, 3);
    vp8x = { id: 'VP8X', data: d };
    chunks.unshift(vp8x);
  } else {
    vp8x.data = Buffer.from(vp8x.data);
  }
  vp8x.data[0] |= 0x08;
  chunks.push({ id: 'EXIF', data: exif });

  const parts = chunks.map(({ id, data }) => {
    const h = Buffer.alloc(8);
    h.write(id, 0, 'ascii');
    h.writeUInt32LE(data.length, 4);
    return Buffer.concat([h, data, data.length & 1 ? Buffer.alloc(1) : Buffer.alloc(0)]);
  });
  const body = Buffer.concat([Buffer.from('WEBP'), ...parts]);
  const riff = Buffer.alloc(8);
  riff.write('RIFF', 0, 'ascii');
  riff.writeUInt32LE(body.length, 4);
  return Buffer.concat([riff, body]);
}

/**
 * Proses utama.
 * @returns {{webp: Buffer, ogg: Buffer|null, animated: boolean, duration: number, kind: string}}
 */
export async function processSticker({ mediaPath, audioPath, shape = 'full', border = false, mute = false, start = 0, pack, author, workDir }) {
  if (!SHAPES.includes(shape)) shape = 'full';
  const info = await probe(mediaPath);
  const kind = detectKind(info);
  if (kind === 'audio') throw new Error('File media harus video, GIF, atau gambar');

  const srcDur = kind === 'image' ? 0 : Number(info.format?.duration) || 3;
  const s = kind === 'video' ? Math.min(Math.max(0, Number(start) || 0), Math.max(0, srcDur - 0.5)) : 0;
  const dur = kind === 'image' ? 0 : Math.round(Math.min(MAX_SECONDS, Math.max(0.5, srcDur - s)) * 100) / 100;

  let webp = await encodeSticker({ media: mediaPath, kind, shape, border, start: s, dur }, workDir);
  webp = addExif(webp, { pack: pack || 'balBul Sticker', author: author || 'by balBul' });

  let ogg = null;
  if (audioPath) {
    const ai = await probe(audioPath);
    if (!hasAudio(ai)) throw new Error('File audio nggak ada suaranya');
    ogg = await encodeAudio(audioPath, 0, MAX_SECONDS, workDir);
  } else if (kind === 'video' && !mute && hasAudio(info)) {
    ogg = await encodeAudio(mediaPath, s, dur, workDir);
  }
  return { webp, ogg, animated: kind !== 'image', duration: dur, kind };
}
