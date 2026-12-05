// Kirim stiker bersuara "native" WhatsApp lewat Baileys.
//
// Format kabel (hasil reverse-engineering komunitas, belum resmi dari Meta):
//   Message
//     └─ 134 audioStickerMessage (bentuknya kayak FutureProofMessage)
//          └─ 1 message
//               └─ 26 stickerMessage
//                    ├─ field stiker biasa
//                    ├─ 24 premium = 0
//                    ├─ 25 emoji (opsional)
//                    └─ 26 AudioMessage (audio Ogg/Opus yang udah di-upload)
//
// Baileys belum kenal field 134 & 24–26, jadi encoder proto.Message di-patch:
// cuma stiker yang audionya didaftarin di sini yang ditulis ulang. Pesan lain normal.
import { proto, prepareWAMessageMedia, generateWAMessageFromContent } from '@whiskeysockets/baileys';

const pendingAudio = new Map(); // base64(fileSha256) -> bytes AudioMessage
let patched = false;

function varint(n) {
  const out = [];
  let v = Number(n);
  while (v > 127) { out.push((v & 0x7f) | 0x80); v = Math.floor(v / 128); }
  out.push(v);
  return Buffer.from(out);
}
const lenField = (field, bytes) => Buffer.concat([varint((field << 3) | 2), varint(bytes.length), Buffer.from(bytes)]);
const intField = (field, value) => Buffer.concat([varint(field << 3), varint(value)]);

function installPatch() {
  if (patched) return;
  patched = true;
  const originalEncode = proto.Message.encode;
  proto.Message.encode = function encodeWithSoundSticker(message, writer) {
    const sticker = message && message.stickerMessage;
    const key = sticker && sticker.fileSha256 ? Buffer.from(sticker.fileSha256).toString('base64') : null;
    const audioBytes = key ? pendingAudio.get(key) : null;
    if (!audioBytes) return originalEncode.call(this, message, writer);

    const rest = { ...message };
    delete rest.stickerMessage;
    const w = originalEncode.call(this, rest, writer);
    const stickerBytes = Buffer.from(proto.Message.StickerMessage.encode(sticker).finish());
    const soundSticker = Buffer.concat([
      stickerBytes,
      intField(24, 0),
      lenField(25, Buffer.from('🔊', 'utf8')),
      lenField(26, audioBytes),
    ]);
    w.uint32((134 << 3) | 2).bytes(lenField(1, lenField(26, soundSticker)));
    return w;
  };
}

/**
 * Kirim stiker (pakai suara kalau ada) ke jid.
 * @param sock socket Baileys yang udah "open"
 * @param {string} jid tujuan (nomor sendiri = Pesan ke Diri Sendiri)
 * @param {Buffer} webp stiker 512x512
 * @param {Buffer|null} ogg audio Ogg/Opus
 * @param {boolean} animated
 * @param {number} seconds durasi audio (perkiraan)
 */
export async function sendSticker(sock, jid, webp, ogg, animated, seconds = 0) {
  if (!ogg) {
    const sent = await sock.sendMessage(jid, { sticker: webp, isAnimated: animated });
    return sent?.key?.id;
  }
  installPatch();
  const upload = { upload: sock.waUploadToServer };
  const [st, au] = await Promise.all([
    prepareWAMessageMedia({ sticker: webp }, upload),
    prepareWAMessageMedia({ audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: false, seconds: Math.max(1, Math.round(seconds)) }, upload),
  ]);
  const stickerMessage = st?.stickerMessage;
  const audioMessage = au?.audioMessage;
  if (!stickerMessage?.fileSha256 || !audioMessage?.url) throw new Error('Upload media ke WhatsApp gagal');
  stickerMessage.isAnimated = !!animated;
  stickerMessage.width = 512;
  stickerMessage.height = 512;

  const key = Buffer.from(stickerMessage.fileSha256).toString('base64');
  pendingAudio.set(key, Buffer.from(proto.Message.AudioMessage.encode(audioMessage).finish()));
  try {
    const msg = generateWAMessageFromContent(jid, { stickerMessage }, { userJid: sock.user?.id });
    await sock.relayMessage(jid, msg.message, { messageId: msg.key.id });
    return msg.key.id;
  } finally {
    // kasih jeda biar retry/resend internal masih bisa nemu audionya
    setTimeout(() => pendingAudio.delete(key), 60_000);
  }
}
