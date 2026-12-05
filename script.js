/* =========================================================
   Balbul Sound Sticker Studio — 100% client-side
   Canvas API (stiker) · MediaRecorder (rekam) · Web Speech (TTS)
   lamejs (convert MP3 di browser)
   ========================================================= */
(() => {
  "use strict";

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const S = 512; // ukuran stiker WA

  /* ---------------- KARAKTER BALBUL (pixel art 16x16) ---------------- */
  const BALBUL_MAP = [
    ".......CC.......",
    ".......WW.......",
    "....WWWWWWWW....",
    "...WWWWWWWWWw...",
    "..WWNNNNNNNNWw..",
    "..WNNNNNNNNNNw..",
    "..WNNNNNNNNNNw..",
    "..WNNNNNNNNNNw..",
    "..WNNNNNNNNNNw..",
    "..WNNNNNNNNNNw..",
    "...WWWWWWWWWw...",
    ".....BBBBBB.....",
    "..bBBBCBBCBBBb..",
    "..b.BBBBBBBB.b..",
    "....BB....BB....",
    "....bb....bb....",
  ];
  const COLORS = { W: "#f8fafc", w: "#cbd5e1", N: "#0b1226", C: "#22d3ee", B: "#3b82f6", b: "#1d4ed8" };
  const EYES = {
    normal: [[6, 5], [6, 6], [7, 5], [7, 6], [6, 9], [6, 10], [7, 9], [7, 10]],
    happy: [[6, 5], [6, 6], [7, 4], [7, 7], [6, 9], [6, 10], [7, 8], [7, 11]],
    wide: [[5, 5], [5, 6], [6, 5], [6, 6], [7, 5], [7, 6], [5, 9], [5, 10], [6, 9], [6, 10], [7, 9], [7, 10]],
    blink: [[7, 5], [7, 6], [7, 9], [7, 10]],
    sad: [[7, 5], [7, 6], [6, 4], [7, 9], [7, 10], [6, 11]],
  };
  const MOUTH = {
    smile: [[9, 6], [9, 7], [9, 8], [9, 9]],
    open: [[9, 5], [9, 6], [9, 7], [9, 8], [9, 9], [9, 10]],
    o: [[9, 7], [9, 8]],
    flat: [[9, 7], [9, 8]],
  };

  function drawBalbul(ctx, x, y, cell, mood = "normal", mouth = "smile") {
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    BALBUL_MAP.forEach((row, r) => {
      [...row].forEach((ch, c) => {
        if (ch === ".") return;
        ctx.fillStyle = COLORS[ch];
        ctx.fillRect(Math.round(x + c * cell), Math.round(y + r * cell), Math.ceil(cell), Math.ceil(cell));
      });
    });
    // mata & mulut glowing
    ctx.shadowColor = "#22d3ee";
    ctx.shadowBlur = cell * 1.2;
    ctx.fillStyle = "#22d3ee";
    [...(EYES[mood] || EYES.normal), ...(MOUTH[mouth] || MOUTH.smile)].forEach(([r, c]) =>
      ctx.fillRect(Math.round(x + c * cell), Math.round(y + r * cell), Math.ceil(cell), Math.ceil(cell))
    );
    ctx.restore();
  }

  /* ---------------- UTIL ---------------- */
  let toastTimer;
  function toast(msg, ms = 2400) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), ms);
  }
  function wiggle(el) {
    el.classList.remove("wiggle");
    void el.offsetWidth;
    el.classList.add("wiggle");
  }
  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  function loadImage(src) {
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = rej;
      img.src = src;
    });
  }
  function shapePath(ctx, shape, inset) {
    ctx.beginPath();
    if (shape === "circle") {
      ctx.arc(S / 2, S / 2, S / 2 - inset, 0, Math.PI * 2);
    } else {
      const w = S - inset * 2, r = 56;
      if (ctx.roundRect) ctx.roundRect(inset, inset, w, w, r);
      else {
        const x = inset, y = inset;
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + w, r);
        ctx.arcTo(x + w, y + w, x, y + w, r);
        ctx.arcTo(x, y + w, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
      }
    }
  }
  function drawStickerText(ctx, text, pos, color) {
    if (!text) return;
    let size = 78;
    ctx.font = `800 ${size}px Poppins, Inter, sans-serif`;
    while (ctx.measureText(text).width > S - 70 && size > 26) {
      size -= 2;
      ctx.font = `800 ${size}px Poppins, Inter, sans-serif`;
    }
    const y = pos === "bottom" ? S - 58 : 82;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(8, size * 0.24);
    ctx.strokeStyle = "#0f172a";
    ctx.strokeText(text, S / 2, y);
    ctx.fillStyle = color;
    ctx.fillText(text, S / 2, y);
  }

  /* ---------------- SUARA ---------------- */
  const BUILTIN = [
    { id: "halo", label: "Halo!", say: "Halo!", mood: "happy", mouth: "open", bg: ["#22d3ee", "#3b82f6"] },
    { id: "wkwk", label: "Wkwkwk", say: "wak wak wak wak wak", mood: "happy", mouth: "open", bg: ["#facc15", "#f97316"] },
    { id: "gas", label: "Gas!", say: "Gaaas!", mood: "wide", mouth: "open", bg: ["#f43f5e", "#f97316"] },
    { id: "astag", label: "Astaghfirullah", say: "Astaghfirullah", mood: "sad", mouth: "o", bg: ["#10b981", "#0ea5e9"] },
  ];
  const STYLES = {
    robot: { pitch: 1.6, rate: 1.05 },
    normal: { pitch: 1, rate: 1 },
    chipmunk: { pitch: 2, rate: 1.35 },
    deep: { pitch: 0.2, rate: 0.85 },
  };

  let audioCtx;
  function getAC() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    return audioCtx;
  }
  function robotBeep() {
    try {
      const ac = getAC();
      const t = ac.currentTime;
      [880, 1320, 990].forEach((f, i) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = "square";
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t + i * 0.07);
        g.gain.exponentialRampToValueAtTime(0.08, t + i * 0.07 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.07 + 0.065);
        o.connect(g).connect(ac.destination);
        o.start(t + i * 0.07);
        o.stop(t + i * 0.07 + 0.07);
      });
    } catch (e) { /* abaikan */ }
  }

  let voices = [];
  function loadVoices() { voices = window.speechSynthesis ? speechSynthesis.getVoices() : []; }
  if (window.speechSynthesis) {
    loadVoices();
    speechSynthesis.onvoiceschanged = loadVoices;
  }
  function speak(text, style = "robot") {
    if (!window.speechSynthesis) {
      toast("Browser ini belum dukung suara teks 😢");
      return;
    }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "id-ID";
    const v = voices.find((v) => /id[-_]ID/i.test(v.lang)) || voices.find((v) => /^id/i.test(v.lang)) || voices.find((v) => /ms|en/i.test(v.lang));
    if (v) u.voice = v;
    const st = STYLES[style] || STYLES.robot;
    u.pitch = st.pitch;
    u.rate = st.rate;
    speechSynthesis.speak(u);
  }

  let currentAudio = null;
  function stopAll() {
    if (currentAudio) { currentAudio.pause(); currentAudio = null; }
    if (window.speechSynthesis) speechSynthesis.cancel();
  }

  // state suara yang dipilih
  let sound = { kind: "builtin", id: "halo" };
  let soundUrl = null;
  let mp3Cache = null; // {key, blob}

  function playBuiltin(id) {
    const b = BUILTIN.find((x) => x.id === id) || BUILTIN[0];
    stopAll();
    robotBeep();
    speak(b.say, "robot");
  }
  function playSound() {
    stopAll();
    if (sound.blob) {
      currentAudio = new Audio(soundUrl);
      currentAudio.play().catch(() => toast("Gagal putar suara"));
    } else if (sound.kind === "tts") {
      if (sound.style === "robot") robotBeep();
      speak(sound.text, sound.style);
    } else {
      playBuiltin(sound.id);
    }
  }
  function setSound(s) {
    sound = s;
    if (soundUrl) URL.revokeObjectURL(soundUrl);
    soundUrl = s.blob ? URL.createObjectURL(s.blob) : null;
    mp3Cache = null;
    const lbl = $("#soundLabel");
    if (s.kind === "builtin") lbl.innerHTML = `Suara: <b>${BUILTIN.find((b) => b.id === s.id).label}</b> (bawaan)`;
    else if (s.kind === "tts") lbl.innerHTML = `Suara teks: <b>${escapeHtml(s.text)}</b>`;
    else if (s.kind === "record") lbl.innerHTML = `Suara: <b>Rekaman kamu</b> 🎙️`;
    else lbl.innerHTML = `File: <b>${escapeHtml(s.name)}</b>`;
    $("#btnDlAudio").disabled = !s.blob;
    $("#dlNote").textContent = s.blob ? "" : "Suara bawaan & teks cuma bisa diputar di web. Buat file MP3, pakai Rekam atau Upload.";
    if (s.blob) prepareMp3(); // siapin di background biar tombol share cepat
  }
  function escapeHtml(t) { return String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

  /* ---------------- KONVERSI MP3 ---------------- */
  function decodeAudio(buf) {
    const ac = getAC();
    return new Promise((res, rej) => {
      const p = ac.decodeAudioData(buf, res, rej);
      if (p && p.then) p.then(res, rej);
    });
  }
  function floatTo16(f32) {
    const out = new Int16Array(f32.length);
    for (let i = 0; i < f32.length; i++) {
      const s = Math.max(-1, Math.min(1, f32[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }
  function monoData(ab) {
    if (ab.numberOfChannels === 1) return ab.getChannelData(0);
    const a = ab.getChannelData(0), b = ab.getChannelData(1), m = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) m[i] = (a[i] + b[i]) / 2;
    return m;
  }
  function encodeWav(samples, sr) {
    const buf = new ArrayBuffer(44 + samples.length * 2), v = new DataView(buf);
    const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    w(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); w(8, "WAVE"); w(12, "fmt ");
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    w(36, "data"); v.setUint32(40, samples.length * 2, true);
    samples.forEach((s, i) => v.setInt16(44 + i * 2, s, true));
    return new Blob([buf], { type: "audio/wav" });
  }
  async function toMp3(blob) {
    // file MP3 asli? langsung pakai
    if (/mpeg|mp3/.test(blob.type) || /\.mp3$/i.test(blob.name || "")) return { blob, ext: "mp3" };
    const ab = await decodeAudio(await blob.arrayBuffer());
    const sr = ab.sampleRate;
    const pcm = floatTo16(monoData(ab));
    if (!window.lamejs) return { blob: encodeWav(pcm, sr), ext: "wav" };
    const enc = new lamejs.Mp3Encoder(1, sr, 128);
    const parts = [];
    for (let i = 0; i < pcm.length; i += 1152) {
      const d = enc.encodeBuffer(pcm.subarray(i, i + 1152));
      if (d.length) parts.push(new Uint8Array(d));
    }
    const end = enc.flush();
    if (end.length) parts.push(new Uint8Array(end));
    return { blob: new Blob(parts, { type: "audio/mpeg" }), ext: "mp3" };
  }
  async function prepareMp3() {
    const key = sound;
    try {
      const r = await toMp3(sound.blob);
      if (sound === key) mp3Cache = { key, ...r };
      return r;
    } catch (e) {
      console.error(e);
      return null;
    }
  }

  /* ---------------- EDITOR STIKER ---------------- */
  const editor = $("#editorCanvas");
  const ectx = editor.getContext("2d");
  const finalImg = $("#finalPreview");
  const state = { img: null, shape: "circle", zoom: 1, ox: 0, oy: 0, text: "", pos: "top", color: "#ffffff", border: true };
  let stickerBlob = null, stickerExt = "webp", blobTimer, rafPending = false;

  function drawSticker(ctx, st) {
    ctx.clearRect(0, 0, S, S);
    const pad = st.border ? 22 : 4;
    const box = S - pad * 2;
    ctx.save();
    shapePath(ctx, st.shape, pad);
    ctx.clip();
    if (st.img) {
      const iw = st.img.naturalWidth || st.img.width, ih = st.img.naturalHeight || st.img.height;
      const sc = Math.max(box / iw, box / ih) * st.zoom;
      const dw = iw * sc, dh = ih * sc;
      const mx = Math.max(0, (dw - box) / 2), my = Math.max(0, (dh - box) / 2);
      st.ox = Math.max(-mx, Math.min(mx, st.ox));
      st.oy = Math.max(-my, Math.min(my, st.oy));
      ctx.drawImage(st.img, S / 2 - dw / 2 + st.ox, S / 2 - dh / 2 + st.oy, dw, dh);
    }
    ctx.restore();
    if (st.border) {
      ctx.save();
      shapePath(ctx, st.shape, pad);
      ctx.shadowColor = "rgba(0,0,0,0.35)";
      ctx.shadowBlur = 10;
      ctx.lineWidth = pad * 2 - 6;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
      ctx.restore();
    }
    drawStickerText(ctx, st.text, st.pos, st.color);
  }

  function render() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      drawSticker(ectx, state);
      finalImg.src = editor.toDataURL("image/png");
      clearTimeout(blobTimer);
      blobTimer = setTimeout(makeStickerBlob, 250);
    });
  }
  function makeStickerBlob() {
    editor.toBlob((b) => {
      if (!b) return;
      stickerBlob = b;
      stickerExt = b.type === "image/webp" ? "webp" : "png";
    }, "image/webp", 0.92);
  }

  // drag buat geser foto
  let drag = null;
  editor.addEventListener("pointerdown", (e) => {
    drag = { x: e.clientX, y: e.clientY, ox: state.ox, oy: state.oy };
    editor.setPointerCapture(e.pointerId);
  });
  editor.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const k = S / editor.clientWidth;
    state.ox = drag.ox + (e.clientX - drag.x) * k;
    state.oy = drag.oy + (e.clientY - drag.y) * k;
    render();
  });
  ["pointerup", "pointercancel"].forEach((ev) => editor.addEventListener(ev, () => (drag = null)));

  $$(".seg-btn").forEach((b) =>
    b.addEventListener("click", () => {
      $$(".seg-btn").forEach((x) => x.classList.toggle("active", x === b));
      state.shape = b.dataset.shape;
      render();
    })
  );
  $("#zoom").addEventListener("input", (e) => { state.zoom = +e.target.value; render(); });
  $("#stickerText").addEventListener("input", (e) => { state.text = e.target.value; render(); });
  $("#textPos").addEventListener("change", (e) => { state.pos = e.target.value; render(); });
  $("#textColor").addEventListener("input", (e) => { state.color = e.target.value; render(); });
  $("#borderToggle").addEventListener("change", (e) => { state.border = e.target.checked; render(); });

  /* ---------------- UPLOAD FOTO ---------------- */
  const fileInput = $("#fileInput"), dz = $("#dropzone");
  async function useImageFile(file) {
    if (!file) return;
    if (!/image\/(jpeg|png|webp)/.test(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) {
      toast("Format harus JPG, PNG, atau WebP ya");
      return;
    }
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImage(url);
      setImage(img, url);
      toast("Foto siap! ✨");
    } catch {
      toast("Foto gagal dibaca, coba foto lain");
    }
  }
  function setImage(img, previewSrc) {
    state.img = img;
    state.ox = state.oy = 0;
    state.zoom = 1;
    $("#zoom").value = 1;
    const p = $("#uploadPreview");
    p.src = previewSrc;
    p.hidden = false;
    $("#dzEmpty").hidden = true;
    $("#btnChangePhoto").hidden = false;
    render();
  }
  fileInput.addEventListener("change", () => useImageFile(fileInput.files[0]));
  $("#btnChangePhoto").addEventListener("click", () => fileInput.click());
  ["dragenter", "dragover"].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add("drag"); }));
  ["dragleave", "drop"].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove("drag"); }));
  dz.addEventListener("drop", (e) => useImageFile(e.dataTransfer.files[0]));

  function balbulPhoto(mood = "happy", bg = ["#22d3ee", "#3b82f6"]) {
    const c = document.createElement("canvas");
    c.width = c.height = 800;
    const x = c.getContext("2d");
    const g = x.createLinearGradient(0, 0, 800, 800);
    g.addColorStop(0, bg[0]);
    g.addColorStop(1, bg[1]);
    x.fillStyle = g;
    x.fillRect(0, 0, 800, 800);
    x.fillStyle = "rgba(255,255,255,0.12)";
    for (let i = 0; i < 18; i++) x.fillRect((i * 137) % 800, (i * 251) % 800, 18, 18);
    drawBalbul(x, 160, 150, 30, mood, "open");
    return c.toDataURL("image/png");
  }
  $("#btnSamplePhoto").addEventListener("click", async () => {
    const src = balbulPhoto();
    setImage(await loadImage(src), src);
    toast("Pakai foto Balbul 🤖");
  });

  /* ---------------- TAB SUARA ---------------- */
  $$(".tab").forEach((t) =>
    t.addEventListener("click", () => {
      $$(".tab").forEach((x) => x.classList.toggle("active", x === t));
      $$(".tab-panel").forEach((p) => p.classList.toggle("active", p.dataset.panel === t.dataset.tab));
    })
  );

  // bawaan
  const chips = $("#builtinChips");
  BUILTIN.forEach((b, i) => {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "chip" + (i === 0 ? " active" : "");
    el.textContent = b.label;
    el.addEventListener("click", () => {
      $$(".chip").forEach((c) => c.classList.toggle("active", c === el));
      setSound({ kind: "builtin", id: b.id });
      playBuiltin(b.id);
    });
    chips.appendChild(el);
  });

  // TTS
  $("#btnTts").addEventListener("click", () => {
    const text = $("#ttsText").value.trim();
    if (!text) { toast("Ketik teksnya dulu ya ✍️"); return; }
    $$(".chip").forEach((c) => c.classList.remove("active"));
    setSound({ kind: "tts", text, style: $("#ttsStyle").value });
    playSound();
  });

  // upload audio
  $("#audioInput").addEventListener("change", (e) => {
    const f = e.target.files[0];
    if (!f) return;
    if (!/audio/.test(f.type) && !/\.(mp3|wav|m4a|ogg)$/i.test(f.name)) { toast("Pilih file MP3 / WAV ya"); return; }
    $("#audioName").textContent = `✅ ${f.name} (${(f.size / 1024).toFixed(0)} KB)`;
    $$(".chip").forEach((c) => c.classList.remove("active"));
    setSound({ kind: "upload", blob: f, name: f.name });
    playSound();
  });

  // rekam
  const recBtn = $("#btnRecord"), recTime = $("#recTime"), recStatus = $("#recStatus");
  const wave = $("#recWave"), wctx = wave.getContext("2d");
  let rec = null, recStream = null, recChunks = [], recStart = 0, recTick = null, analyser = null, waveRaf = null;
  const MAX_REC = 10;

  function drawWaveIdle() {
    wctx.clearRect(0, 0, wave.width, wave.height);
    wctx.fillStyle = "rgba(34,211,238,0.35)";
    for (let i = 0; i < 60; i++) wctx.fillRect(i * 10 + 2, 28, 6, 4);
  }
  drawWaveIdle();
  function drawWave() {
    if (!analyser) return;
    const data = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteTimeDomainData(data);
    wctx.clearRect(0, 0, wave.width, wave.height);
    wctx.fillStyle = "#22d3ee";
    const step = Math.floor(data.length / 60);
    for (let i = 0; i < 60; i++) {
      const v = Math.abs(data[i * step] - 128) / 128;
      const h = Math.max(4, v * 56 * 1.8);
      wctx.fillRect(i * 10 + 2, 30 - h / 2, 6, h);
    }
    waveRaf = requestAnimationFrame(drawWave);
  }
  function fmt(s) { return "00:" + String(Math.floor(s)).padStart(2, "0"); }

  async function startRec() {
    if (!navigator.mediaDevices || !window.MediaRecorder) {
      toast("Browser ini belum dukung rekam suara 😢");
      return;
    }
    try {
      recStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      toast("Izin mic ditolak. Aktifkan mic di pengaturan browser ya 🎙️", 3500);
      return;
    }
    const types = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"];
    const mimeType = types.find((t) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t));
    rec = new MediaRecorder(recStream, mimeType ? { mimeType } : undefined);
    recChunks = [];
    rec.ondataavailable = (e) => e.data.size && recChunks.push(e.data);
    rec.onstop = () => {
      const blob = new Blob(recChunks, { type: rec.mimeType || "audio/webm" });
      recStream.getTracks().forEach((t) => t.stop());
      cancelAnimationFrame(waveRaf);
      analyser = null;
      drawWaveIdle();
      recBtn.classList.remove("recording");
      clearInterval(recTick);
      if (blob.size < 500) { recStatus.textContent = "Rekaman kosong, coba lagi"; return; }
      recStatus.textContent = "✅ Rekaman siap! Tap lagi buat rekam ulang";
      $$(".chip").forEach((c) => c.classList.remove("active"));
      setSound({ kind: "record", blob });
      toast("Rekaman disimpan 🎉");
    };
    try {
      const ac = getAC();
      const src = ac.createMediaStreamSource(recStream);
      analyser = ac.createAnalyser();
      analyser.fftSize = 1024;
      src.connect(analyser);
      drawWave();
    } catch { /* visual opsional */ }
    rec.start();
    recStart = performance.now();
    recBtn.classList.add("recording");
    recStatus.textContent = "Lagi ngerekam... tap buat stop";
    recTick = setInterval(() => {
      const s = (performance.now() - recStart) / 1000;
      recTime.textContent = `${fmt(Math.min(s, MAX_REC))} / 00:10`;
      if (s >= MAX_REC) stopRec();
    }, 100);
  }
  function stopRec() { if (rec && rec.state === "recording") rec.stop(); }
  recBtn.addEventListener("click", () => (rec && rec.state === "recording" ? stopRec() : startRec()));

  $("#btnPlaySound").addEventListener("click", playSound);

  /* ---------------- PREVIEW (tap = goyang + bunyi) ---------------- */
  finalImg.addEventListener("click", () => { wiggle(finalImg); playSound(); });

  /* ---------------- DOWNLOAD & SHARE ---------------- */
  function getStickerBlob() {
    return new Promise((res) => {
      if (stickerBlob) return res(stickerBlob);
      editor.toBlob((b) => { stickerBlob = b; stickerExt = b.type === "image/webp" ? "webp" : "png"; res(b); }, "image/webp", 0.92);
    });
  }
  $("#btnDlSticker").addEventListener("click", async () => {
    const b = await getStickerBlob();
    downloadBlob(b, `balbul-stiker.${stickerExt}`);
    toast(stickerExt === "webp" ? "Stiker WebP ke-download ✅" : "Browser ini belum bisa WebP, jadi PNG ✅", 3000);
  });
  $("#btnDlAudio").addEventListener("click", async () => {
    if (!sound.blob) return;
    toast("Lagi convert ke MP3... ⏳");
    const r = (mp3Cache && mp3Cache.key === sound && mp3Cache) || (await prepareMp3());
    if (!r) { toast("Gagal convert suara 😢"); return; }
    downloadBlob(r.blob, `balbul-suara.${r.ext}`);
    toast(r.ext === "mp3" ? "Suara MP3 ke-download ✅" : "Suara ke-download (WAV) ✅");
  });
  $("#btnWa").addEventListener("click", async () => {
    const shareText = `Cek stiker bersuara aku! Bikin sendiri di Balbul Sound Sticker Studio 👉 ${location.href}`;
    const sb = await getStickerBlob();
    const files = [new File([sb], `balbul-stiker.${stickerExt}`, { type: sb.type })];
    if (sound.blob && mp3Cache && mp3Cache.key === sound) {
      files.push(new File([mp3Cache.blob], `balbul-suara.${mp3Cache.ext}`, { type: mp3Cache.blob.type }));
    }
    if (navigator.canShare) {
      for (const set of [files, files.slice(0, 1)]) {
        try {
          if (navigator.canShare({ files: set })) {
            await navigator.share({ files: set, text: shareText });
            return;
          }
        } catch (e) {
          if (e.name === "AbortError") return;
        }
      }
    }
    // fallback: download file + buka WA
    downloadBlob(sb, `balbul-stiker.${stickerExt}`);
    if (files[1]) setTimeout(() => downloadBlob(files[1], files[1].name), 400);
    toast("File ke-download. Lampirin di chat WA ya 📎", 3500);
    setTimeout(() => window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, "_blank"), 700);
  });

  /* ---------------- GALERI + HERO ---------------- */
  function exampleSticker(canvas, b) {
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, S, S);
    ctx.save();
    shapePath(ctx, "circle", 22);
    ctx.clip();
    const g = ctx.createLinearGradient(0, 0, S, S);
    g.addColorStop(0, b.bg[0]);
    g.addColorStop(1, b.bg[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = "rgba(255,255,255,0.15)";
    for (let i = 0; i < 12; i++) ctx.fillRect((i * 97) % S, (i * 173) % S, 12, 12);
    drawBalbul(ctx, 112, 140, 18, b.mood, b.mouth);
    ctx.restore();
    ctx.save();
    shapePath(ctx, "circle", 22);
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = 10;
    ctx.lineWidth = 38;
    ctx.strokeStyle = "#fff";
    ctx.stroke();
    ctx.restore();
    drawStickerText(ctx, b.label, "top", "#ffffff");
  }
  const gallery = $("#gallery");
  BUILTIN.forEach((b) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "g-item";
    item.setAttribute("aria-label", `Stiker ${b.label}`);
    const c = document.createElement("canvas");
    c.width = c.height = S;
    item.append(c);
    const span = document.createElement("span");
    span.textContent = "🔊 " + b.label;
    item.append(span);
    gallery.append(item);
    item.addEventListener("click", () => { wiggle(c); playBuiltin(b.id); });
    item._draw = () => exampleSticker(c, b);
  });

  const heroCanvas = $("#heroCanvas"), heroSticker = $("#heroSticker");
  const heroData = { ...BUILTIN[0], label: "Halo!" };
  const heroTap = () => { wiggle(heroCanvas); playBuiltin("halo"); };
  heroSticker.addEventListener("click", heroTap);
  heroSticker.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); heroTap(); } });

  /* ---------------- MASKOT ---------------- */
  const mascotC = $("#mascotCanvas"), mctx = mascotC.getContext("2d");
  const brandCanvas = $(".brand-bot");
  function drawMascot(mood) {
    mctx.clearRect(0, 0, 96, 96);
    drawBalbul(mctx, 0, 0, 6, mood, mood === "happy" ? "open" : "smile");
  }
  drawMascot("normal");
  const bctx = brandCanvas.getContext("2d");
  drawBalbul(bctx, 0, 0, 2, "normal");
  setInterval(() => { drawMascot("blink"); setTimeout(() => drawMascot("normal"), 160); }, 3800);

  const bubble = $("#mascotBubble");
  const LINES = ["Halo! Aku Balbul 👋", "Yuk bikin stiker! 🎨", "Tap stikernya ya 🔊", "Gas terus! 🚀", "Wkwkwk 😆"];
  let lineIdx = 0, bubbleTimer;
  function showBubble(text) {
    bubble.textContent = text;
    bubble.classList.add("show");
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => bubble.classList.remove("show"), 2600);
  }
  $("#mascot").addEventListener("click", () => {
    const line = LINES[lineIdx++ % LINES.length];
    showBubble(line);
    drawMascot("happy");
    setTimeout(() => drawMascot("normal"), 900);
    wiggle(mascotC);
    stopAll();
    robotBeep();
    speak(line.replace(/[^\p{L}\p{N}!?. ]/gu, "").replace("Wkwkwk", "wak wak wak"), "robot");
  });
  setTimeout(() => showBubble(LINES[0]), 1200);

  /* ---------------- INIT ---------------- */
  async function init() {
    try { await document.fonts.load("800 40px Poppins"); } catch { /* font fallback */ }
    exampleSticker(heroCanvas, heroData);
    $$(".g-item").forEach((i) => i._draw());
    const src = balbulPhoto();
    state.img = await loadImage(src); // default foto Balbul biar editor nggak kosong
    render();
    setSound({ kind: "builtin", id: "halo" });
  }
  init();
})();
