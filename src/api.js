// Thin fetch wrapper + session storage + formatting helpers.
const SESSION_KEY = 'hr_session';

export function getSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY));
  } catch {
    return null;
  }
}

export function saveSession(session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}

function authHeader() {
  const s = getSession();
  return s?.token ? { Authorization: `Bearer ${s.token}` } : {};
}

export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) clearSession();
    throw new Error(data.error || 'Something went wrong. Please try again.');
  }
  return data;
}

// Downloads a file from an authenticated endpoint (used for receipts).
export async function download(path, filename) {
  const res = await fetch(`/api${path}`, { headers: authHeader() });
  if (!res.ok) throw new Error('Receipt not available.');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// ₹ with Indian digit grouping, e.g. ₹62,400
export const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');

// "Karthik Menon" -> "Karthik" (tiles and billing use first names, as in the design)
export const firstName = (name) => (name || '').split(' ')[0];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// '2026-12-15' -> '15 Dec'
export function shortDay(isoDate) {
  const [, m, d] = isoDate.split('-').map(Number);
  return `${String(d).padStart(2, '0')} ${MONTHS[m - 1]}`;
}

// ISO timestamp -> '04 Dec · 6:40 PM'
export function stamp(iso) {
  const d = new Date(iso);
  const hours = d.getHours();
  const h12 = hours % 12 || 12;
  const mins = String(d.getMinutes()).padStart(2, '0');
  return `${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()]} · ${h12}:${mins} ${hours < 12 ? 'AM' : 'PM'}`;
}

// Payment method labels shown in bill subtitles ("Paid on 05 Nov via UPI").
export const METHOD_LABEL = { upi: 'UPI', cash: 'cash', owner: 'owner confirmation' };
