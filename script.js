/* balBul Studio Sticker — frontend */
(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const MAX_SEC = 15;
  const MAX_MB = 15;

  /* ---------------- util ---------------- */
  let toastT;
  function toast(msg, ms = 2600) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove("show"), ms);
  }
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtSize = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* penuh / diblok */ } },
  };
  function wiggle(el) { el.classList.remove("wiggle"); void el.offsetWidth; el.classList.add("wiggle"); }

  /* ---------------- server & sesi ---------------- */
  const qs = new URLSearchParams(location.search);
  if (qs.get("api")) store.set("balbul_api", qs.get("api").replace(/\/+$/, ""));
  let API = (store.get("balbul_api", "") || window.BALBUL_API_URL || "").replace(/\/+$/, "");

  // Server di laptop ngumumin alamat terbarunya ke ntfy.sh, web tinggal baca.
  const NTFY_TOPIC = "balbul-studio-bulbule-q7x2k9m4";
  let lastDiscover = 0;
  async function discoverApi() {
    if (store.get("balbul_api_manual", false)) return false;
    if (Date.now() - lastDiscover < 8000) return false;
    lastDiscover = Date.now();
    try {
      const res = await fetch(`https://ntfy.sh/${NTFY_TOPIC}/json?poll=1&since=12h`, { cache: "no-store" });
      const lines = (await res.text()).trim().split("\n").filter(Boolean);
      for (let i = lines.length - 1; i >= 0; i--) {
        const msg = JSON.parse(lines[i]);
        const url = msg.event === "message" && String(msg.message || "").trim();
        if (url && /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(url)) {
          if (url !== API) { API = url; store.set("balbul_api", url); return true; }
          return false;
        }
      }
    } catch { /* ntfy nggak kebuka, pakai alamat lama */ }
    return false;
  }

  let SID = store.get("balbul_sid", "");
  if (!/^[A-Za-z0-9_-]{24,64}$/.test(SID)) {
    const a = new Uint8Array(24);
    crypto.getRandomValues(a);
    SID = btoa(String.fromCharCode(...a)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    store.set("balbul_sid", SID);
  }

  async function api(path, opts = {}, timeout = 20000) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeout);
    try {
      const res = await fetch(`${API}${path}`, { ...opts, signal: ctl.signal });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw Object.assign(new Error(data.error || `Server error ${res.status}`), { status: res.status });
      return data;
    } finally {
      clearTimeout(t);
    }
  }

  /* ---------------- kartu WhatsApp ---------------- */
  const wa = { status: "boot", online: false, linkTab: store.get("balbul_tab", "qr"), phone: store.get("balbul_phone", ""), busy: false, lastKey: "" };
  let pollT;

  function schedulePoll(ms) { clearTimeout(pollT); pollT = setTimeout(poll, ms); }

  async function poll() {
    if (!API || wa.status === "boot" || (wa.status === "offline" && wa.failCount >= 1)) await discoverApi();
    if (!API) { wa.status = "noserver"; renderWa(); schedulePoll(10000); return; }
    try {
      const st = await api(`/api/session/${SID}`, {}, 15000);
      wa.online = true;
      wa.failCount = 0;
      Object.assign(wa, { status: st.status, qr: st.qr, code: st.code, me: st.me, error: st.error });
    } catch (e) {
      wa.online = false;
      wa.failCount = (wa.failCount || 0) + 1;
      wa.status = "offline";
    }
    renderWa();
    const fast = ["connecting", "qr", "code", "reconnecting"].includes(wa.status);
    schedulePoll(wa.status === "offline" ? 4000 : fast ? 2000 : wa.status === "open" ? 15000 : 6000);
  }

  async function startLink(method) {
    if (wa.busy) return;
    let phone = "";
    if (method === "code") {
      phone = ($("#phoneInput")?.value || "").replace(/\D/g, "");
      if (phone.startsWith("0")) phone = "62" + phone.slice(1);
      if (phone.length < 10) { toast("Masukin nomor WA yang bener, contoh 6281234567890"); return; }
      wa.phone = phone;
      store.set("balbul_phone", phone);
    }
    wa.busy = true;
    wa.status = "connecting";
    wa.lastKey = "";
    renderWa();
    try {
      const st = await api(`/api/session/${SID}/start`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ method, phone }) });
      Object.assign(wa, { status: st.status, qr: st.qr, code: st.code, me: st.me, error: st.error });
    } catch (e) {
      wa.status = "error";
      wa.error = e.message;
    }
    wa.busy = false;
    renderWa();
    schedulePoll(1500);
  }

  async function logout() {
    if (!confirmBox()) return;
    try { await api(`/api/session/${SID}/logout`, { method: "POST" }); } catch { /* abaikan */ }
    wa.status = "idle";
    wa.lastKey = "";
    renderWa();
    toast("WhatsApp diputus dari studio");
  }
  function confirmBox() { return window.confirm("Putuskan WhatsApp dari balBul Studio?"); }

  function stepsHtml(method) {
    return method === "code"
      ? `<ol class="steps">
          <li>Buka <b>WhatsApp</b> di HP nomor itu</li>
          <li>Tap <b>⋮ / Setelan</b> → <b>Perangkat tertaut</b> → <b>Tautkan perangkat</b></li>
          <li>Pilih <b>Tautkan dengan nomor telepon saja</b></li>
          <li>Masukin kode di atas</li></ol>`
      : `<ol class="steps">
          <li>Buka <b>WhatsApp</b> di HP</li>
          <li>Tap <b>⋮ / Setelan</b> → <b>Perangkat tertaut</b> → <b>Tautkan perangkat</b></li>
          <li>Arahkan kamera ke QR ini</li></ol>
          <p class="t-sub">Kalau kamu buka web ini di HP yang sama, pakai tab <b>Pakai Kode</b> aja.</p>`;
  }

  function renderWa() {
    const s = wa.status;
    const key = [s, wa.qr, wa.code, wa.me?.number, wa.error, wa.linkTab, wa.failCount > 3].join("|");
    updateTop();
    updateSend();
    if (key === wa.lastKey) return;
    wa.lastKey = key;
    const body = $("#waBody");
    $("#waCard").classList.toggle("on", s === "open");
    let h = "";
    if (s === "noserver") {
      h = `<p class="wa-title">Server belum dipasang</p>
        <p class="wa-text">Studio butuh server balBul buat nautin WhatsApp &amp; ngirim stiker. Isi alamat server dulu.</p>
        <button class="btn btn-primary" data-act="server">Atur Server</button>`;
    } else if (s === "boot" || (s === "offline" && !(wa.failCount > 3))) {
      h = `<p class="wa-title"><span class="spin"></span>Menghubungkan ke server…</p>
        <p class="wa-text">Lagi nyari server balBul di laptop…</p>`;
    } else if (s === "offline") {
      h = `<p class="wa-title">Server di laptop belum nyala</p>
        <p class="wa-text">Di laptop, buka folder <b>balbul-server</b> di Desktop, terus klik dua kali <b>start-windows.bat</b>. Halaman ini nyambung sendiri begitu server nyala.</p>`;
    } else if (s === "open") {
      h = `<p class="wa-title">WhatsApp Tertaut (${esc(wa.me?.number || "")}) • Siap Kirim Otomatis</p>
        <p class="wa-text">Stiker bersuara akan langsung masuk ke obrolan <b>Pesan ke Diri Sendiri (Anda)</b>.</p>
        <button class="btn btn-outline" data-act="logout"><svg viewBox="0 0 24 24"><use href="#i-gear" /></svg> Putuskan WA</button>`;
    } else if (s === "connecting" || s === "reconnecting") {
      h = `<p class="wa-title"><span class="spin"></span>${s === "reconnecting" ? "Menyambung ulang WhatsApp…" : "Menyiapkan tautan…"}</p>
        <p class="wa-text">Bentar ya, beberapa detik.</p>`;
    } else if (s === "qr") {
      h = `<p class="wa-title">Scan QR pakai WhatsApp</p>
        <div class="qr-wrap">${wa.qr ? `<img class="qr-img" src="${esc(wa.qr)}" alt="QR WhatsApp" />` : `<span class="spin"></span>`}</div>
        ${stepsHtml("qr")}
        <div class="row" style="margin-top:12px"><button class="btn btn-ghost" data-act="cancel">Batal</button></div>`;
    } else if (s === "code") {
      h = `<p class="wa-title">Masukin kode ini di WhatsApp</p>
        <div class="code-big">${esc(wa.code || "…")}</div>
        <div class="row" style="margin-top:10px">
          <button class="btn btn-primary" data-act="copy">Salin Kode</button>
          <button class="btn btn-ghost" data-act="cancel">Batal</button></div>
        ${stepsHtml("code")}`;
    } else {
      const note = s === "expired" ? `<p class="err">QR / kode udah kadaluarsa. Minta lagi ya.</p>`
        : s === "loggedout" ? `<p class="err">WhatsApp diputus dari HP. Tautkan ulang kalau mau lanjut.</p>`
        : s === "error" ? `<p class="err">${esc(wa.error || "Ada error")}</p>` : "";
      const isCode = wa.linkTab === "code";
      h = `<p class="wa-title">Tautkan WhatsApp Kamu</p>
        <p class="wa-text">Sambungin WhatsApp (nomor cadangan) biar stiker bersuara bisa dikirim otomatis ke chat kamu.</p>
        <div class="tabs2">
          <button class="tab2 ${isCode ? "" : "active"}" data-tab="qr"><svg viewBox="0 0 24 24"><use href="#i-qr" /></svg> Scan QR</button>
          <button class="tab2 ${isCode ? "active" : ""}" data-tab="code"><svg viewBox="0 0 24 24"><use href="#i-key" /></svg> Pakai Kode</button>
        </div>
        ${isCode
          ? `<div class="phone-row"><input type="tel" id="phoneInput" inputmode="numeric" placeholder="62812xxxxxxx" value="${esc(wa.phone)}" />
             <button class="btn btn-primary" data-act="code">Minta Kode</button></div>
             <p class="t-sub" style="margin-top:8px">Pakai kode 62 di depan, tanpa + atau spasi.</p>`
          : `<button class="btn btn-primary" data-act="qr"><svg viewBox="0 0 24 24"><use href="#i-qr" /></svg> Tampilkan QR</button>`}
        ${note}`;
    }
    body.innerHTML = h;
  }

  $("#waBody").addEventListener("click", (e) => {
    const t = e.target.closest("[data-act],[data-tab]");
    if (!t) return;
    if (t.dataset.tab) {
      wa.linkTab = t.dataset.tab;
      store.set("balbul_tab", wa.linkTab);
      renderWa();
      return;
    }
    const act = t.dataset.act;
    if (act === "qr") startLink("qr");
    else if (act === "code") startLink("code");
    else if (act === "cancel") logoutQuiet();
    else if (act === "logout") logout();
    else if (act === "server") openServer();
    else if (act === "copy") {
      navigator.clipboard?.writeText((wa.code || "").replace(/-/g, "")).then(() => toast("Kode disalin ✅"), () => toast("Salin manual ya"));
    }
  });
  $("#waBody").addEventListener("keydown", (e) => { if (e.target.id === "phoneInput" && e.key === "Enter") startLink("code"); });
  async function logoutQuiet() {
    try { await api(`/api/session/${SID}/logout`, { method: "POST" }); } catch { /* abaikan */ }
    wa.status = "idle";
    renderWa();
  }

  function updateTop() {
    const on = wa.status === "open";
    const chip = $("#connChip");
    chip.classList.toggle("on", wa.online);
    chip.querySelector("span").textContent = wa.online ? "Server online" : "Offline";
    const line = $("#statusLine");
    line.classList.toggle("on", on);
    line.querySelector("span").textContent = on ? "WhatsApp Kamu Tertaut" : "WhatsApp belum tertaut";
  }

  /* ---------------- media ---------------- */
  const st = { media: null, kind: null, url: null, duration: 0, start: 0, audio: null, audioUrl: null, shape: "full", border: true, mute: false };

  function kindOf(file) {
    const n = file.name.toLowerCase();
    if (file.type === "image/gif" || n.endsWith(".gif")) return "gif";
    if (file.type.startsWith("image/") || /\.(jpe?g|png|webp)$/.test(n)) return "image";
    if (file.type.startsWith("video/") || /\.(mp4|mov|webm|m4v)$/.test(n)) return "video";
    return null;
  }

  function setMedia(file) {
    if (!file) return;
    const kind = kindOf(file);
    if (!kind) { toast("Format nggak didukung. Pakai MP4, GIF, JPG, PNG, atau WebP"); return; }
    if (file.size > MAX_MB * 1048576) { toast(`File maksimal ${MAX_MB} MB ya`); return; }
    if (st.url) URL.revokeObjectURL(st.url);
    Object.assign(st, { media: file, kind, url: URL.createObjectURL(file), duration: 0, start: 0 });
    $("#mediaEmpty").hidden = true;
    $("#mediaFile").hidden = false;
    $("#mediaDrop").classList.add("has");
    $("#mediaName").textContent = file.name;
    const label = { video: "Video", gif: "GIF", image: "Gambar" }[kind];
    $("#mediaSub").textContent = `${label} · ${fmtSize(file.size)}`;
    $("#mediaThumb").innerHTML = kind === "video" ? `<video src="${st.url}#t=0.5" muted playsinline preload="metadata"></video>` : `<img src="${st.url}" alt="" />`;
    $("#trimBox").hidden = true;
    if (kind === "video") {
      const v = document.createElement("video");
      v.preload = "metadata";
      v.src = st.url;
      v.onloadedmetadata = () => {
        st.duration = v.duration || 0;
        $("#mediaSub").textContent = `Video · ${st.duration.toFixed(1)} dtk · ${fmtSize(file.size)}`;
        if (st.duration > MAX_SEC + 0.2) {
          const r = $("#trimStart");
          r.max = (st.duration - MAX_SEC).toFixed(1);
          r.value = 0;
          $("#trimBox").hidden = false;
          updateTrim();
        }
      };
    }
    renderPreview();
    updateSend();
  }
  function clearMedia(e) {
    e?.preventDefault();
    e?.stopPropagation();
    if (st.url) URL.revokeObjectURL(st.url);
    Object.assign(st, { media: null, kind: null, url: null, duration: 0, start: 0 });
    $("#mediaInput").value = "";
    $("#mediaEmpty").hidden = false;
    $("#mediaFile").hidden = true;
    $("#mediaDrop").classList.remove("has");
    $("#trimBox").hidden = true;
    renderPreview();
    updateSend();
  }
  function updateTrim() {
    st.start = Number($("#trimStart").value) || 0;
    const end = Math.min(st.duration, st.start + MAX_SEC);
    $("#trimLabel").textContent = `${st.start.toFixed(1)} – ${end.toFixed(1)} dtk`;
    const v = $("#pvMedia video");
    if (v) v.currentTime = st.start;
  }

  $("#mediaInput").addEventListener("change", (e) => setMedia(e.target.files[0]));
  $("#mediaClear").addEventListener("click", clearMedia);
  $("#trimStart").addEventListener("input", updateTrim);
  const drop = $("#mediaDrop");
  ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("drag"); }));
  ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("drag"); }));
  drop.addEventListener("drop", (e) => setMedia(e.dataTransfer.files[0]));

  /* ---------------- audio ---------------- */
  function setAudio(file, label) {
    if (!file) return;
    if (file.size > MAX_MB * 1048576) { toast(`Audio maksimal ${MAX_MB} MB`); return; }
    if (st.audioUrl) URL.revokeObjectURL(st.audioUrl);
    st.audio = file;
    st.audioUrl = URL.createObjectURL(file);
    const p = $("#audioPlayer");
    p.src = st.audioUrl;
    p.hidden = false;
    $("#audioTitle").textContent = label || file.name;
    $("#audioSub").textContent = `${fmtSize(file.size)} · dipotong otomatis maks ${MAX_SEC} dtk`;
    p.onloadedmetadata = () => {
      if (isFinite(p.duration)) $("#audioSub").textContent = `${p.duration.toFixed(1)} dtk · ${fmtSize(file.size)}${p.duration > MAX_SEC ? ` · dipotong jadi ${MAX_SEC} dtk` : ""}`;
    };
    $("#audioClear").hidden = false;
    $("#audioBox").classList.add("has");
    renderPreview();
  }
  function clearAudio() {
    if (st.audioUrl) URL.revokeObjectURL(st.audioUrl);
    st.audio = null;
    st.audioUrl = null;
    $("#audioInput").value = "";
    const p = $("#audioPlayer");
    p.pause();
    p.removeAttribute("src");
    p.hidden = true;
    $("#audioTitle").textContent = "Klik untuk menambahkan file audio";
    $("#audioSub").textContent = "Format didukung: MP3, OGG, WAV, M4A, AAC, WebM";
    $("#audioClear").hidden = true;
    $("#audioBox").classList.remove("has");
    renderPreview();
  }
  $("#audioInput").addEventListener("change", (e) => {
    const f = e.target.files[0];
    if (f && !(f.type.startsWith("audio/") || /\.(mp3|ogg|wav|m4a|aac|webm|opus)$/i.test(f.name))) { toast("Pilih file audio ya"); return; }
    setAudio(f);
  });
  $("#audioClear").addEventListener("click", clearAudio);

  // rekam mic
  let rec = null, recTimer = null, recStart = 0;
  $("#recBtn").addEventListener("click", async () => {
    if (rec && rec.state === "recording") { rec.stop(); return; }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { toast("Browser ini belum bisa rekam suara"); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { toast("Izin mic ditolak 🎙️"); return; }
    const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported?.(t));
    rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const chunks = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      clearInterval(recTimer);
      $("#recBtn").classList.remove("recording");
      $("#recLabel").textContent = "Rekam";
      const mime = rec.mimeType || "audio/webm";
      const blob = new Blob(chunks, { type: mime });
      if (blob.size < 800) { toast("Rekaman kosong, coba lagi"); return; }
      const ext = mime.includes("mp4") ? "m4a" : mime.includes("ogg") ? "ogg" : "webm";
      setAudio(new File([blob], `rekaman-balbul.${ext}`, { type: mime }), "🎙️ Rekaman kamu");
    };
    rec.start();
    recStart = Date.now();
    $("#recBtn").classList.add("recording");
    recTimer = setInterval(() => {
      const s = (Date.now() - recStart) / 1000;
      $("#recLabel").textContent = `Stop (${Math.floor(s)}/${MAX_SEC})`;
      if (s >= MAX_SEC) rec.stop();
    }, 200);
  });

  /* ---------------- bentuk & opsi ---------------- */
  $$(".shape").forEach((b) => b.addEventListener("click", () => {
    $$(".shape").forEach((x) => x.classList.toggle("active", x === b));
    st.shape = b.dataset.shape;
    $("#borderRow").hidden = st.shape === "full";
    renderPreview();
  }));
  $("#borderToggle").addEventListener("change", (e) => { st.border = e.target.checked; renderPreview(); });
  $("#muteToggle").addEventListener("change", (e) => { st.mute = e.target.checked; renderPreview(); });
  const packIn = $("#packName"), authorIn = $("#authorName");
  packIn.value = store.get("balbul_pack", "");
  authorIn.value = store.get("balbul_author", "");
  function updateNames() {
    $("#pvPack").textContent = packIn.value.trim() || "balBul Sticker";
    $("#pvAuthor").textContent = authorIn.value.trim() || "by balBul";
    store.set("balbul_pack", packIn.value);
    store.set("balbul_author", authorIn.value);
  }
  packIn.addEventListener("input", updateNames);
  authorIn.addEventListener("input", updateNames);
  updateNames();

  /* ---------------- pratinjau ---------------- */
  const hasSound = () => !!st.audio || (st.kind === "video" && !st.mute);

  function renderPreview() {
    const has = !!st.media;
    $("#pvEmpty").hidden = has;
    $("#pvSticker").hidden = !has;
    $("#pvBox").classList.toggle("has", has);
    $("#pvHint").hidden = !(has && hasSound());
    const snd = has && hasSound();
    $("#soundPill").textContent = snd ? "Dengan Suara" : "Tanpa Suara";
    $("#soundPill").classList.toggle("on", snd);
    $("#pvSoundIcon").hidden = !snd;
    if (!has) { $("#pvMedia").innerHTML = ""; return; }

    const m = $("#pvMedia");
    if (m.dataset.src !== st.url) {
      m.dataset.src = st.url;
      m.innerHTML = st.kind === "video"
        ? `<video src="${st.url}" muted loop playsinline autoplay preload="auto"></video>`
        : `<img src="${st.url}" alt="Pratinjau stiker" />`;
      const v = m.querySelector("video");
      if (v) {
        v.addEventListener("loadedmetadata", () => { v.currentTime = st.start; v.play().catch(() => {}); });
        v.addEventListener("timeupdate", () => { if (v.currentTime > st.start + MAX_SEC || v.currentTime < st.start - 0.3) v.currentTime = st.start; });
      }
    }
    m.className = `pv-media ${st.shape === "full" ? "full" : ""}`;
    const mask = st.shape === "full" ? "none" : `url(assets/shape-${st.shape}.png)`;
    m.style.webkitMaskImage = mask;
    m.style.maskImage = mask;
    const b = $("#pvBorder");
    if (st.shape !== "full" && st.border) { b.src = `assets/border-${st.shape}.png`; b.hidden = false; }
    else b.hidden = true;
  }

  $("#pvSticker").addEventListener("click", () => {
    wiggle($("#pvSticker"));
    if (!hasSound()) { toast("Stiker ini tanpa suara"); return; }
    if (st.audio) {
      const p = $("#audioPlayer");
      p.currentTime = 0;
      p.play().catch(() => {});
    } else {
      const v = $("#pvMedia video");
      if (v) { v.muted = false; v.currentTime = st.start; v.play().catch(() => {}); setTimeout(() => { v.muted = true; }, MAX_SEC * 1000); }
    }
  });

  /* ---------------- kirim ---------------- */
  let sending = false;
  function updateSend() {
    const btn = $("#sendBtn"), lbl = $("#sendLabel");
    if (sending) return;
    if (wa.status !== "open") { btn.disabled = true; lbl.textContent = "Tautkan WhatsApp dulu"; }
    else if (!st.media) { btn.disabled = true; lbl.textContent = "Pilih media dulu"; }
    else { btn.disabled = false; lbl.textContent = "Buat & Kirim ke WhatsApp"; }
  }

  $("#sendBtn").addEventListener("click", async () => {
    if (sending || wa.status !== "open" || !st.media) return;
    sending = true;
    const btn = $("#sendBtn");
    btn.disabled = true;
    btn.classList.add("busy");
    $("#sendLabel").textContent = "Mengunggah & memproses…";
    $("#progress").hidden = false;
    const fd = new FormData();
    fd.append("media", st.media, st.media.name);
    if (st.audio) fd.append("audio", st.audio, st.audio.name);
    fd.append("shape", st.shape);
    fd.append("border", st.border ? "1" : "0");
    fd.append("mute", st.mute ? "1" : "0");
    fd.append("start", String(st.start || 0));
    fd.append("pack", packIn.value.trim() || "balBul Sticker");
    fd.append("author", authorIn.value.trim() || "by balBul");
    const item = { name: st.media.name, at: Date.now(), shape: st.shape, ok: false, size: 0, duration: 0, hasAudio: hasSound() };
    try {
      const r = await api(`/api/session/${SID}/sticker`, { method: "POST", body: fd }, 240000);
      const blob = new Blob([Uint8Array.from(atob(r.webp), (c) => c.charCodeAt(0))], { type: "image/webp" });
      Object.assign(item, { ok: true, size: r.size, duration: r.duration, hasAudio: r.hasAudio, url: URL.createObjectURL(blob) });
      item.thumb = await thumbOf(item.url);
      toast("Terkirim! Cek chat Pesan ke Diri Sendiri di WhatsApp 🎉", 4000);
      mascotSay("Stikernya udah terkirim! 🚀");
    } catch (e) {
      item.error = e.message;
      toast(`Gagal: ${e.message}`, 4500);
      if (e.status === 409) poll();
    } finally {
      addHistory(item);
      sending = false;
      btn.classList.remove("busy");
      $("#progress").hidden = true;
      updateSend();
    }
  });

  function thumbOf(url) {
    return new Promise((res) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement("canvas");
        c.width = c.height = 104;
        c.getContext("2d").drawImage(img, 0, 0, 104, 104);
        try { res(c.toDataURL("image/png")); } catch { res(""); }
      };
      img.onerror = () => res("");
      img.src = url;
    });
  }

  /* ---------------- riwayat ---------------- */
  const sessionUrls = new Map(); // at -> blob url (cuma selama tab kebuka)
  function addHistory(item) {
    if (item.url) sessionUrls.set(item.at, item.url);
    const list = store.get("balbul_history", []);
    const { url, ...save } = item;
    list.unshift(save);
    store.set("balbul_history", list.slice(0, 12));
    renderHistory();
  }
  function renderHistory() {
    const list = store.get("balbul_history", []);
    $("#histCount").textContent = `${list.length} terbaru`;
    const ul = $("#histList");
    if (!list.length) { ul.innerHTML = `<li class="hist-empty">Belum ada stiker. Yuk bikin yang pertama!</li>`; return; }
    ul.innerHTML = list.map((it) => {
      const d = new Date(it.at);
      const when = d.toLocaleString("id-ID", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
      const url = sessionUrls.get(it.at);
      const thumb = it.thumb ? `style="background-image:url('${it.thumb}')"` : "";
      const meta = it.ok ? `${when} • ${fmtSize(it.size)} • ${it.duration ? `${it.duration} dtk` : "gambar"} • ${esc(it.shape)}${it.hasAudio ? " • 🔊" : ""}`
        : `${when} • ${esc(it.error || "gagal")}`;
      return `<li>
        <div class="hist-thumb" ${thumb}>${it.thumb ? "" : '<svg viewBox="0 0 24 24"><use href="#i-sound" /></svg>'}</div>
        <div class="hist-meta">
          <p class="hist-name"><span>${esc(it.name)}</span><span class="tag ${it.ok ? "ok" : "fail"}">${it.ok ? "Terkirim" : "Gagal"}</span></p>
          <p class="hist-sub">${meta}</p>
        </div>
        ${url ? `<a class="hist-dl" href="${url}" download="balbul-stiker.webp">Unduh</a>` : ""}
      </li>`;
    }).join("");
  }

  /* ---------------- pengaturan server ---------------- */
  function openServer() {
    $("#serverInput").value = API;
    $("#serverDialog").showModal();
  }
  $("#serverLink").addEventListener("click", (e) => { e.preventDefault(); openServer(); });
  $("#serverDialog").addEventListener("close", () => {
    if ($("#serverDialog").returnValue !== "save") return;
    const v = $("#serverInput").value.trim().replace(/\/+$/, "");
    if (v && !/^https?:\/\//.test(v)) { toast("Alamat harus diawali https://"); return; }
    API = v;
    store.set("balbul_api", v);
    store.set("balbul_api_manual", !!v); // kosongin = balik ke cari otomatis
    wa.status = "boot";
    wa.lastKey = "";
    wa.failCount = 0;
    renderWa();
    poll();
  });

  /* ---------------- maskot balBul (pixel art) ---------------- */
  const MAP = [
    ".......CC.......", ".......WW.......", "....WWWWWWWW....", "...WWWWWWWWWw...",
    "..WWNNNNNNNNWw..", "..WNNNNNNNNNNw..", "..WNNNNNNNNNNw..", "..WNNNNNNNNNNw..",
    "..WNNNNNNNNNNw..", "..WNNNNNNNNNNw..", "...WWWWWWWWWw...", ".....BBBBBB.....",
    "..bBBBCBBCBBBb..", "..b.BBBBBBBB.b..", "....BB....BB....", "....bb....bb....",
  ];
  const COL = { W: "#f8fafc", w: "#cbd5e1", N: "#0b1226", C: "#22d3ee", B: "#3b82f6", b: "#1d4ed8" };
  const EYES = {
    normal: [[6, 5], [6, 6], [7, 5], [7, 6], [6, 9], [6, 10], [7, 9], [7, 10]],
    happy: [[6, 5], [6, 6], [7, 4], [7, 7], [6, 9], [6, 10], [7, 8], [7, 11]],
    blink: [[7, 5], [7, 6], [7, 9], [7, 10]],
  };
  const MOUTH = { smile: [[9, 6], [9, 7], [9, 8], [9, 9]], open: [[9, 5], [9, 6], [9, 7], [9, 8], [9, 9], [9, 10]] };
  function drawBot(ctx, cell, mood = "normal", mouth = "smile") {
    ctx.clearRect(0, 0, 16 * cell, 16 * cell);
    MAP.forEach((row, r) => [...row].forEach((ch, c) => {
      if (ch === ".") return;
      ctx.fillStyle = COL[ch];
      ctx.fillRect(c * cell, r * cell, cell, cell);
    }));
    ctx.save();
    ctx.shadowColor = "#22d3ee";
    ctx.shadowBlur = cell;
    ctx.fillStyle = "#22d3ee";
    [...EYES[mood], ...MOUTH[mouth]].forEach(([r, c]) => ctx.fillRect(c * cell, r * cell, cell, cell));
    ctx.restore();
  }
  drawBot($("#logoBot").getContext("2d"), 2);
  const mctx = $("#mascotCanvas").getContext("2d");
  drawBot(mctx, 6);
  setInterval(() => { drawBot(mctx, 6, "blink"); setTimeout(() => drawBot(mctx, 6), 160); }, 3800);
  const LINES = ["Halo! Aku balBul 👋", "Upload video, aku jadiin stiker! 🎬", "Jangan lupa pakai nomor cadangan ya 📱", "Gas bikin stiker! 🚀"];
  let li = 0, bubT;
  function mascotSay(text) {
    const b = $("#mascotBubble");
    b.textContent = text;
    b.classList.add("show");
    clearTimeout(bubT);
    bubT = setTimeout(() => b.classList.remove("show"), 2800);
    drawBot(mctx, 6, "happy", "open");
    setTimeout(() => drawBot(mctx, 6), 900);
  }
  $("#mascot").addEventListener("click", () => { mascotSay(LINES[li++ % LINES.length]); wiggle($("#mascotCanvas")); });
  setTimeout(() => mascotSay(LINES[0]), 1200);

  /* ---------------- mulai ---------------- */
  renderHistory();
  renderWa();
  poll();
})();
