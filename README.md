# 🤖🔊 balBul Studio Sticker

Bikin **stiker WhatsApp bersuara** dari video, GIF, atau gambar, terus kirim otomatis ke chat **Pesan ke Diri Sendiri** di WhatsApp kamu. Tampilan & alurnya terinspirasi Flowia Studio Stiker.

**Web:** https://bulbule.github.io/balbul-sound-sticker-studio/

## Alur
1. **Tautkan WhatsApp**: scan QR, atau pakai kode pairing (Perangkat tertaut → Tautkan dengan nomor telepon).
2. **Upload media**: video MP4/MOV/WebM, GIF, atau gambar (maks 15 detik / 15 MB). Video panjang bisa dipotong.
3. **Audio tambahan (opsional)**: MP3, OGG, WAV, M4A, AAC, WebM, atau rekam langsung dari mic.
4. **Pilih bentuk**: Full, Crop, Circle, Rounded, Love, Star (+ border putih).
5. Opsi **Hapus Suara**, **Nama Pack & Author** (EXIF stiker).
6. **Buat & Kirim**: server bikin WebP 512×512 + audio Ogg/Opus, terus dikirim sebagai stiker bersuara ke WA kamu.

## Struktur
```
index.html, style.css, script.js, config.js   → frontend (GitHub Pages)
assets/                                        → bentuk & border buat pratinjau
server/                                        → API Node.js (Baileys + ffmpeg)
render.yaml                                    → deploy server ke Render
```

## Server (`/server`)
- Node.js 20+, [Baileys](https://github.com/WhiskeySockets/Baileys) 7, ffmpeg (libwebp + libopus)
- Endpoint: `GET /api/session/:sid`, `POST /api/session/:sid/start` (`{method:"qr"|"code", phone}`), `POST /api/session/:sid/logout`, `POST /api/session/:sid/sticker` (multipart: `media`, `audio`, `shape`, `border`, `mute`, `start`, `pack`, `author`)
- Env: `PORT`, `ALLOWED_ORIGINS`, `DATA_DIR`, `MAX_SESSIONS`, `MAX_SECONDS`, `MAX_UPLOAD_MB`

Jalanin lokal:
```bash
cd server
npm install
npm start          # http://localhost:3000
```
Lalu buka web dengan `?api=http://localhost:3000`, atau isi lewat "Pengaturan server" di bawah halaman.

### Jalanin di laptop Windows + cloudflared (gratis, tanpa kartu)
1. Download repo ini (Code → Download ZIP) dan ekstrak.
2. Buka folder `server`, klik dua kali **start-windows.bat** (pertama kali dia install ffmpeg & cloudflared, terus minta dijalankan ulang).
3. Salin alamat `https://xxxx.trycloudflare.com` yang muncul, lalu buka di HP:
   `https://bulbule.github.io/balbul-sound-sticker-studio/?api=https://xxxx.trycloudflare.com`
4. Laptop & jendela itu harus tetap nyala selama studio dipakai. Alamat trycloudflare berubah tiap dijalankan ulang.

### Deploy ke Render (butuh kartu buat verifikasi)
[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/bulbule/balbul-sound-sticker-studio)

Setelah jadi, isi alamat server di `config.js` (`window.BALBUL_API_URL`).
Catatan: paket gratis Render tidur kalau 15 menit nggak dipakai dan disknya nggak awet, jadi WhatsApp mungkin perlu ditautkan ulang setelah server bangun.

## ⚠️ Penting
- Pakai **nomor WhatsApp cadangan**. Koneksi lewat Perangkat Tertaut memakai library tidak resmi (Baileys), jadi ada risiko nomor dibatasi/diblokir.
- Format stiker bersuara adalah hasil reverse-engineering komunitas (pesan field 134 → stickerMessage + AudioMessage), bukan API resmi Meta, dan bisa berubah kapan saja.
- Stiker bersuara baru bisa diputar di WhatsApp versi terbaru (fiturnya masih bertahap).
