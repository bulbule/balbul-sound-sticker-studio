# 🤖🔊 Balbul Sound Sticker Studio

Bikin stiker bersuara buat WA dalam 10 detik. 100% jalan di browser — tanpa backend, tanpa daftar, gratis.

## Fitur
- **Upload foto**: drag & drop / tap, support JPG, PNG, WebP, preview langsung
- **Pilih suara**: rekam dari mic (maks 10 detik), upload MP3/WAV, ketik teks → suara (Web Speech API), atau suara bawaan Balbul: "Halo!", "Wkwkwk", "Gas!", "Astaghfirullah"
- **Editor stiker**: crop otomatis 512×512 (bulat / kotak), zoom, geser posisi, teks atas/bawah, border putih ala stiker WA
- **Preview**: tap stiker → goyang + bunyi
- **Download**: stiker WebP (PNG kalau browser belum dukung WebP, mis. Safari iPhone) + suara MP3
- **Kirim ke WA**: pakai Web Share (kirim stiker + suara sekaligus di HP), fallback ke link `wa.me`
- **Galeri** 4 stiker contoh Balbul + **maskot** robot pixel di pojok

## Teknologi
- HTML + CSS + JavaScript murni
- Canvas API (crop & render stiker)
- MediaRecorder + Web Audio API (rekam & visual gelombang)
- Web Speech API (teks → suara)
- [lamejs](https://github.com/zhuker/lamejs) (`lame.min.js`, LGPL — berbasis [LAME](https://lame.sourceforge.io)) untuk convert ke MP3 di browser

## Catatan
- WhatsApp belum dukung stiker yang bisa bunyi. Jadi stiker dan suaranya dikirim sebagai 2 file.
- Suara teks & bawaan dibuat oleh mesin suara HP, jadi cuma bisa diputar di web (nggak bisa di-download MP3). Buat MP3 pakai Rekam / Upload.
- Rekam mic butuh HTTPS (GitHub Pages / Vercel sudah HTTPS).

## Jalanin lokal
Buka `index.html` langsung, atau:
```bash
python3 -m http.server 8000
# buka http://localhost:8000
```

## Deploy
**GitHub Pages**: Settings → Pages → Source: *Deploy from a branch* → `main` / `root` → Save.
**Vercel**: Import repo ini → Framework: *Other* → Deploy.

## File
```
index.html   # struktur halaman
style.css    # desain (cyan #22d3ee + navy #0f172a, Poppins)
script.js    # semua logika
lame.min.js  # encoder MP3
```
