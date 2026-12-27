/* 展示层格式化工具：时间、哈希、数量、时长 */

export function hh(h, a, b) {
  if (!h) return '—';
  const head = a == null ? 10 : a;
  const tail = b == null ? 8 : b;
  if (h.length <= head + tail + 1) return h;
  return h.slice(0, head) + '…' + h.slice(-tail);
}

export function fmtTime(iso, withSec) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  let s;
  try {
    s = d.toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' });
  } catch (e) {
    s = d.toISOString().slice(0, 19).replace('T', ' ');
  }
  return withSec === false ? s.slice(0, 16) : s;
}

export function fmtClock(d) {
  const p = (n) => String(n).padStart(2, '0');
  return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}

export function num(n) {
  return n == null ? '—' : Number(n).toLocaleString('en-US');
}

export function ago(ms) {
  if (ms == null) return '—';
  if (ms < 1000) return ms + ' ms';
  if (ms < 60000) return (ms / 1000).toFixed(1) + ' s';
  const m = Math.floor(ms / 60000);
  if (m < 60) return m + ' 分钟';
  const h = Math.floor(m / 60);
  if (h < 24) return h + ' 小时';
  return Math.floor(h / 24) + ' 天';
}

export function spanDays(a, b) {
  const d1 = new Date(a).getTime();
  const d2 = new Date(b).getTime();
  if (isNaN(d1) || isNaN(d2)) return '—';
  const days = Math.round((d2 - d1) / 86400000);
  if (days >= 1) return days + ' 天';
  const hours = Math.max(1, Math.round((d2 - d1) / 3600000));
  return hours + ' 小时';
}

export function nowLocal() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return (
    d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
    'T' + p(d.getHours()) + ':' + p(d.getMinutes())
  );
}
