// Jalanin cloudflared (quick tunnel) dari server, terus umumin alamatnya ke ntfy.sh
// biar web balBul bisa nemu alamat server terbaru sendiri (alamat trycloudflare ganti tiap restart).
import { spawn } from 'node:child_process';

export const NTFY_TOPIC = process.env.NTFY_TOPIC || 'balbul-studio-bulbule-q7x2k9m4';
const URL_RE = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/;

let current = null;
let republishTimer = null;

export const tunnelUrl = () => current;

async function announce(url) {
  try {
    const res = await fetch(`https://ntfy.sh/${NTFY_TOPIC}`, {
      method: 'POST',
      body: url,
      headers: { Title: 'balBul server', Tags: 'robot', Cache: 'yes' },
    });
    console.log(res.ok ? `[tunnel] alamat diumumkan: ${url}` : `[tunnel] gagal umumin alamat (${res.status})`);
  } catch (e) {
    console.log(`[tunnel] gagal umumin alamat: ${e.message}`);
  }
}

export function startTunnel(port) {
  const proc = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--url', `http://localhost:${port}`], {
    windowsHide: true,
  });
  const onData = (buf) => {
    const m = String(buf).match(URL_RE);
    if (m && m[0] !== current) {
      current = m[0];
      console.log('');
      console.log('==========================================================');
      console.log(` Server online di: ${current}`);
      console.log(' Buka: https://bulbule.github.io/balbul-sound-sticker-studio/');
      console.log(' (web otomatis nemu alamat ini, nggak perlu copy-paste)');
      console.log('==========================================================');
      console.log('');
      announce(current);
      clearInterval(republishTimer);
      republishTimer = setInterval(() => announce(current), 3 * 60 * 60 * 1000); // ntfy nyimpen 12 jam
    }
  };
  proc.stdout.on('data', onData);
  proc.stderr.on('data', onData);
  proc.on('error', (e) => console.log(`[tunnel] cloudflared nggak bisa jalan: ${e.message}`));
  proc.on('exit', (code) => {
    console.log(`[tunnel] cloudflared berhenti (${code}), nyalain ulang 5 detik lagi...`);
    current = null;
    setTimeout(() => startTunnel(port), 5000);
  });
  const stop = () => { try { proc.kill(); } catch { /* ignore */ } };
  process.once('exit', stop);
  process.once('SIGINT', () => { stop(); process.exit(0); });
  return proc;
}
