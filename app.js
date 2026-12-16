/* BudTracker (formerly Pere Finance) - simple income & expense tracker (NZ$ by default; each account can have its own currency). Vanilla JS, data in localStorage. */
'use strict';
(function () {
const SECTIONS = ['Grasscut', 'Livestream', 'Scaffold', "Wife's Work", 'Filming', 'Blessing', 'Personal/Household'];
const TYPES = ['Income', 'Expense'];
const CATEGORIES = ['Sales/Job income', 'Blessing', 'Wages', 'Interest', 'Fuel', 'Equipment & Tools', 'Maintenance & Repairs', 'Insurance', 'Health Insurance (Hubby)', 'Health Insurance (Wife)', 'Life Insurance (Hubby)', 'Life Insurance (Wife)', 'Subscriptions', 'Phone & Internet', 'Vehicle', 'Supplies', 'Food', 'Household', 'Other'];
const FREQ = { Weekly: 52, Fortnightly: 26, Monthly: 12, Quarterly: 4, Yearly: 1 };
const FREQS = Object.keys(FREQ);
const ASSET_TYPES = ['Vehicle', 'Tool', 'Equipment', 'Camera', 'Scaffold', 'Other'];
const COVERS = ['Vehicle', 'House', 'Tools', 'Life', 'Other'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const KEY = 'pere-finance-v1';

/* ---------- helpers ---------- */
const $ = (s, r) => (r || document).querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r2 = x => Math.round((x + Number.EPSILON) * 100) / 100;
const num = x => (typeof x === 'number' && isFinite(x) ? x : 0);
const uid = () => {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  const b = new Uint8Array(16); (window.crypto || {}).getRandomValues ? crypto.getRandomValues(b) : b.forEach((_, i) => { b[i] = Math.random() * 256 | 0; });
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128; const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
};
const nowISO = () => new Date().toISOString();
const COLLS = ['tx', 'accounts', 'insurance', 'subs', 'assets', 'maint', 'gc'];
const pad = n => String(n).padStart(2, '0');
function today() { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
/* ---------- currencies ---------- */
/* [code, symbol, name]. Common ones first. Accounts without a currency are NZD. */
const CURRENCIES = [
  ['NZD', 'NZ$', 'New Zealand dollar'], ['AUD', 'A$', 'Australian dollar'], ['USD', 'US$', 'US dollar'],
  ['EUR', '\u20AC', 'Euro'], ['GBP', '\u00A3', 'British pound'], ['FJD', 'FJ$', 'Fijian dollar'], ['CAD', 'C$', 'Canadian dollar'], ['JPY', '\u00A5', 'Japanese yen'],
  ['CNY', 'CN\u00A5', 'Chinese yuan'], ['SGD', 'S$', 'Singapore dollar'], ['HKD', 'HK$', 'Hong Kong dollar'], ['WST', 'WS$', 'Samoan tala'], ['TOP', 'T$', 'Tongan pa\u02BBanga'],
  ['VUV', 'VT ', 'Vanuatu vatu'], ['PGK', 'PGK ', 'Papua New Guinea kina'], ['XPF', 'CFP ', 'CFP franc'], ['PHP', '\u20B1', 'Philippine peso'], ['INR', '\u20B9', 'Indian rupee'],
  ['ZAR', 'R', 'South African rand'], ['CHF', 'CHF ', 'Swiss franc'], ['KRW', '\u20A9', 'South Korean won'], ['THB', '\u0E3F', 'Thai baht'], ['MYR', 'RM', 'Malaysian ringgit'],
  ['IDR', 'Rp', 'Indonesian rupiah'], ['AED', 'AED ', 'UAE dirham']
];
const CUR_BY = {}; CURRENCIES.forEach(c => { CUR_BY[c[0]] = c; });
const DEC0 = { JPY: 1, KRW: 1, VUV: 1, XPF: 1 };
/* Rough NZ$ per 1 unit, used only until live rates have loaded once (totals are then marked approximate). */
const FALLBACK = { AUD: 1.2, USD: 1.85, EUR: 2.0, GBP: 2.4, FJD: 0.8, CAD: 1.29, JPY: 0.0115, CNY: 0.28, SGD: 1.43, HKD: 0.24, WST: 0.66, TOP: 0.76, PHP: 0.029, INR: 0.02, ZAR: 0.106, CHF: 2.15, THB: 0.055, MYR: 0.445, AED: 0.5 };
function money(n, signed, cur) {
  cur = cur || 'NZD'; const d0 = !!DEC0[cur];
  n = d0 ? Math.round(num(n)) : r2(num(n)); const neg = n < 0;
  const s = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: d0 ? 0 : 2, maximumFractionDigits: d0 ? 0 : 2 });
  return (neg ? '-' : (signed && n > 0 ? '+' : '')) + (CUR_BY[cur] ? CUR_BY[cur][1] : cur + ' ') + s;
}
const curLabel = c => (CUR_BY[c] ? CUR_BY[c][1] : c).trim();
function acctCur(a) { return a && /^[A-Z]{3}$/.test(String(a.currency || '')) ? a.currency : 'NZD'; }
function curOfName(name) { return name ? acctCur(db.accounts.find(x => x.name === name)) : 'NZD'; }
/* exchange rates: fetched list (units per 1 NZD) is cached in localStorage; Settings can override per currency (NZ$ per 1 unit) */
const RKEY = 'budtracker-rates-v1';
function loadRates() { try { const x = JSON.parse(localStorage.getItem(RKEY)); if (x && x.rates && typeof x.rates === 'object') return x; } catch (e) { /* none */ } return null; }
let fx = loadRates();
function rateInfo(cur) {
  if (!cur || cur === 'NZD') return { rate: 1, kind: 'base' };
  const m = db.prefs && db.prefs.manualRates ? +db.prefs.manualRates[cur] : 0; if (m > 0 && isFinite(m)) return { rate: m, kind: 'manual' };
  const u = fx && fx.rates ? +fx.rates[cur] : 0; if (u > 0 && isFinite(u)) return { rate: 1 / u, kind: 'auto', date: fx.date };
  if (FALLBACK[cur]) return { rate: FALLBACK[cur], kind: 'estimate' };
  return { rate: 1, kind: 'none' };
}
const toNZD = (amt, cur) => num(amt) * rateInfo(cur).rate;
const txNZD = t => toNZD(t.amount, curOfName(t.account));
function foreignCurs() { const out = []; db.accounts.forEach(a => { const c = acctCur(a); if (c !== 'NZD' && !out.includes(c)) out.push(c); }); return out; }
const approx = () => foreignCurs().some(c => { const k = rateInfo(c).kind; return k === 'estimate' || k === 'none'; });
const ap = () => (approx() ? '\u2248 ' : '');
function rateText(c) { const r = rateInfo(c).rate; let t = r.toFixed(r < 0.1 ? 5 : 4).replace(/0+$/, ''); if (/\.\d?$/.test(t)) t = t.replace(/\.(\d?)$/, (m, d) => '.' + (d + '00').slice(0, 2)); return t; }
function shortUTC(iso) { const d = new Date(iso); return isNaN(d) ? '' : d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()].slice(0, 3); }
function fxLine(c) {
  const i = rateInfo(c);
  return c + '\u2192NZD ' + rateText(c) + ' \u00B7 ' + (i.kind === 'manual' ? 'your rate' : i.kind === 'auto' ? 'updated ' + shortUTC(i.date) : 'rough estimate, not updated yet');
}
function fxNoteHTML(id) {
  const f = foreignCurs(); if (!f.length) return '';
  return '<p class="small muted fxnote"' + (id ? ' id="' + id + '"' : '') + '>' + f.map(c => esc(fxLine(c))).join('<br>') + (approx() ? '<br><b>Totals are approximate until exchange rates load (needs internet once).</b>' : '') + '</p>';
}
let fxBusy = false;
async function getJSON(url) { const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 15000); try { const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); } finally { clearTimeout(tm); } }
const goodRates = r => r && typeof r === 'object' && Object.keys(r).some(k => r[k] > 0);
async function fetchRates() {
  try { const j = await getJSON('https://open.er-api.com/v6/latest/NZD'); if (j && j.result === 'success' && goodRates(j.rates)) return { rates: j.rates, date: new Date((j.time_last_update_unix || Date.now() / 1000) * 1000).toISOString(), fetched: nowISO(), src: 'open.er-api.com' }; } catch (e) { /* try the backup source */ }
  const j = await getJSON('https://api.frankfurter.dev/v1/latest?base=NZD');
  if (!j || !goodRates(j.rates)) throw new Error('no rates');
  return { rates: Object.assign({ NZD: 1 }, j.rates), date: (j.date || today()) + 'T00:00:00.000Z', fetched: nowISO(), src: 'frankfurter.dev' };
}
async function refreshRates(force) {
  if (fxBusy || !navigator.onLine) return false;
  if (!force) { if (!foreignCurs().length) return false; if (fx && fx.fetched && Date.now() - Date.parse(fx.fetched) < 6 * 3600 * 1000) return false; }
  fxBusy = true;
  try {
    fx = await fetchRates(); try { localStorage.setItem(RKEY, JSON.stringify(fx)); } catch (e) { /* storage full */ }
    if (!modal && !isTyping()) render();
    return true;
  } catch (e) { return false; } finally { fxBusy = false; }
}
function fmtNum(n, dp) { return num(n).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: dp == null ? 1 : dp }); }
function fmtDate(s) { if (!s) return ''; const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); return m ? (+m[3]) + ' ' + MONTHS[+m[2] - 1].slice(0, 3) + ' ' + m[1] : s; }
function parseNum(s) { if (typeof s === 'number') return s; s = String(s == null ? '' : s).replace(/[\s,$]|NZ/gi, ''); if (s === '') return NaN; return /^-?\d*\.?\d+$/.test(s) ? parseFloat(s) : NaN; }
const tone = n => (r2(n) > 0 ? 'pos' : r2(n) < 0 ? 'neg' : '');
const yearly = (cost, f) => r2(num(cost) * (FREQ[f] || 0));
const monthlyEq = (cost, f) => (num(cost) * (FREQ[f] || 0)) / 12;
const sum = (arr, f) => arr.reduce((a, x) => a + num(f(x)), 0);
const byName = (a, b) => String(a.name || a.policy || a.service || '').localeCompare(String(b.name || b.policy || b.service || ''));
const byDateDesc = (a, b) => (b.date || '').localeCompare(a.date || '') || (b.id || '').localeCompare(a.id || '');

/* ---------- storage ---------- */
function blank() {
  return { v: 1, tx: [], accounts: [], insurance: [], subs: [], assets: [], maint: [], gc: [], prefs: { section: 'Grasscut', account: '', cat: { Income: 'Sales/Job income', Expense: 'Other' } }, lastBackup: null, tomb: {}, sync: blankSync() };
}
function blankSync() { return { url: '', key: '', connected: false, since: 0, dirty: {}, lastOk: null, lastErr: '' }; }
/* ---------- attachments: each entry holds a list of photos/PDFs. The bytes live in IndexedDB (database "pere-finance"), keyed by attachment id. ---------- */
const SYNC_MAX = 8 * 1024 * 1024; // biggest file sent through the Apps Script endpoint (one request, base64); bigger files stay on the phone
let attErr = {}; // attachment id -> 'retry' | 'big' | 'gone' (memory only)
let attStats = { up: 0, down: 0 };
const isImg = m => /^image\//i.test(m || '');
const isPdf = (m, n) => /pdf/i.test(m || '') || /\.pdf$/i.test(n || '');
const attsOf = t => (t && Array.isArray(t.attachments) ? t.attachments : []);
const attIds = t => { const ids = attsOf(t).map(a => a && a.id).filter(Boolean); if (t && t.receiptId && !ids.includes(t.receiptId)) ids.push(t.receiptId); return ids; };
/* Old entries only have one receiptId. Give them an attachment for it (nothing is lost, receiptId/receiptFileId stay as they were so Drive sync of that photo keeps working). */
function migrateTx(t) {
  if (!t || typeof t !== 'object') return;
  if (!t.receiptId && t.receiptFileId) t.receiptId = 'drv-' + t.receiptFileId; // photo that so far only exists in Drive (added on another phone)
  if (!t.receiptId && !Array.isArray(t.attachments)) return;
  t.attachments = (Array.isArray(t.attachments) ? t.attachments : []).filter(a => a && typeof a.id === 'string' && a.id);
  if (t.receiptId && !t.attachments.some(a => a.id === t.receiptId)) t.attachments.unshift({ id: t.receiptId, name: 'Receipt photo', mime: 'image/jpeg', size: 0, added: t.updatedAt || '', fileId: t.receiptFileId || '', driveUrl: t.receiptUrl || '' });
  const pa = t.attachments.find(a => a.id === t.receiptId);
  if (pa && !pa.fileId && t.receiptFileId) { pa.fileId = t.receiptFileId; pa.driveUrl = pa.driveUrl || t.receiptUrl || ''; }
  if (pa && pa.fileId && !t.receiptFileId) { t.receiptFileId = pa.fileId; t.receiptUrl = pa.driveUrl || ''; }
}
function normalize(d) {
  const b = blank(); if (!d || typeof d !== 'object') return b;
  ['tx', 'accounts', 'insurance', 'subs', 'assets', 'maint', 'gc'].forEach(k => {
    b[k] = (Array.isArray(d[k]) ? d[k] : []).filter(x => x && typeof x === 'object').map(x => Object.assign({}, x, { id: x.id || uid() }));
  });
  b.tx.forEach(t => { t.amount = num(+t.amount); migrateTx(t); });
  if (d.prefs && typeof d.prefs === 'object') { b.prefs = Object.assign(b.prefs, d.prefs); b.prefs.cat = Object.assign({ Income: 'Sales/Job income', Expense: 'Other' }, d.prefs.cat || {}); }
  b.lastBackup = d.lastBackup || null;
  if (d.tomb && typeof d.tomb === 'object') b.tomb = d.tomb;
  if (d.sync && typeof d.sync === 'object') { b.sync = Object.assign(blankSync(), d.sync); if (!b.sync.dirty || typeof b.sync.dirty !== 'object') b.sync.dirty = {}; }
  return b;
}
function load() { try { const raw = localStorage.getItem(KEY); return raw ? normalize(JSON.parse(raw)) : blank(); } catch (e) { return blank(); } }
let db = load();
function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); return true; }
  catch (e) { toast('Could not save - phone storage may be full'); return false; }
}
function save() { const ok = persist(); scheduleSync(); updatePill(); refreshRates(false); return ok; }
/* every change gets a fresh updatedAt and is queued for sync */
function markDirty(coll, id) { (db.sync.dirty[coll] = db.sync.dirty[coll] || {})[id] = 1; }
function touch(coll, rec) { rec.updatedAt = nowISO(); markDirty(coll, rec.id); return rec; }
function upsert(coll, existing, rec) {
  let r;
  if (existing) { Object.assign(existing, rec); r = existing; if (!db[coll].includes(r)) db[coll].push(r); }
  else { r = Object.assign({ id: uid() }, rec); db[coll].push(r); }
  if (db.tomb[coll]) delete db.tomb[coll][r.id];
  return touch(coll, r);
}
function removeRec(coll, id) {
  const r = db[coll].find(x => x.id === id);
  db[coll] = db[coll].filter(x => x.id !== id);
  (db.tomb[coll] = db.tomb[coll] || {})[id] = { updatedAt: nowISO(), receiptFileId: r && r.receiptFileId || '' };
  markDirty(coll, id);
  if (r) attIds(r).forEach(id => idbDel(id).catch(() => {}));
}
/* Records from before sync existed have no updatedAt. Give them the oldest possible time, so when they are
   re-sent (e.g. opening the setup link again) a newer copy already in Google is never overwritten by an old one. */
const OLDEST = '1970-01-01T00:00:00.000Z';
function markAllDirty() { COLLS.forEach(k => { db[k].forEach(r => { if (!r.updatedAt) r.updatedAt = OLDEST; markDirty(k, r.id); }); Object.keys(db.tomb[k] || {}).forEach(id => markDirty(k, id)); }); }
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* ignore */ }

/* ---------- themes (saved per device in localStorage, never synced) ---------- */
const THEME_KEY = 'budtracker-theme-v1';
const THEMES = [
  { id: 'green', name: 'Green', tc: '#15803d', sw: ['#f3f5f3', '#ffffff', '#15803d'] },
  { id: 'ocean', name: 'Ocean', tc: '#1d4ed8', sw: ['#eef4fb', '#ffffff', '#1d4ed8'] },
  { id: 'violet', name: 'Violet', tc: '#6d28d9', sw: ['#f5f1fb', '#ffffff', '#6d28d9'] },
  { id: 'rose', name: 'Rose', tc: '#be185d', sw: ['#fdf1f4', '#ffffff', '#be185d'] },
  { id: 'sunset', name: 'Sunset', tc: '#c2410c', sw: ['#fff4ea', '#ffffff', '#c2410c'] },
  { id: 'midnight', name: 'Midnight', tc: '#0b1220', sw: ['#0b1220', '#141d30', '#60a5fa'] },
  { id: 'graphite', name: 'Graphite', tc: '#121212', sw: ['#121212', '#1e1e1e', '#f59e0b'] }
];
function getTheme() { try { const t = localStorage.getItem(THEME_KEY); if (THEMES.some(x => x.id === t)) return t; } catch (e) { /* default */ } return 'green'; }
function applyTheme(id) {
  const th = THEMES.find(x => x.id === id) || THEMES[0];
  document.documentElement.setAttribute('data-theme', th.id);
  const m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', th.tc);
}
function setTheme(id) { try { localStorage.setItem(THEME_KEY, id); } catch (e) { /* ignore */ } applyTheme(id); render(); }
applyTheme(getTheme());
function themeCardHTML() {
  const cur = getTheme();
  return '<div class="card" id="themeCard"><h2>Theme</h2><div class="themes" role="radiogroup" aria-label="Theme">' + THEMES.map(th => '<button type="button" class="theme' + (th.id === cur ? ' on' : '') + '" role="radio" aria-checked="' + (th.id === cur) + '" data-act="theme" data-v="' + th.id + '" aria-label="' + esc(th.name) + ' theme"><span class="sw" style="background:' + th.sw[0] + '"><b style="background:' + th.sw[2] + '"></b><i style="background:' + th.sw[1] + '"></i></span><span class="tn">' + esc(th.name) + (th.id === cur ? ' \u2713' : '') + '</span></button>').join('') +
    '</div><div class="small muted" style="margin-top:8px">Tap a colour to change the whole app. Saved on this phone only. Green follows your phone\'s light or dark setting.</div></div>';
}

/* ---------- ui state ---------- */
const now0 = new Date();
const ui = {
  route: 'home',
  period: { mode: 'month', y: now0.getFullYear(), m: now0.getMonth() + 1 },
  txp: { mode: 'all', y: now0.getFullYear(), m: now0.getMonth() + 1 },
  txf: { section: '', type: '', q: '', limit: 100 },
  maintAsset: ''
};
const ROUTES = ['home', 'tx', 'summary', 'accounts', 'more', 'insurance', 'subs', 'assets', 'maint', 'gc', 'backup', 'settings'];
const TITLES = { home: 'BudTracker', tx: 'Transactions', summary: 'Summary', accounts: 'Accounts', more: 'More', insurance: 'Insurance', subs: 'Subscriptions', assets: 'Assets', maint: 'Maintenance', gc: 'Grasscut Log', backup: 'Backup & Export', settings: 'Sync & settings' };
const SUBROUTES = ['insurance', 'subs', 'assets', 'maint', 'gc', 'backup', 'settings'];

function inPeriod(d, p) {
  if (!d) return false; p = p || ui.period;
  if (p.mode === 'all') return true;
  if (p.mode === 'year') return d.slice(0, 4) === String(p.y);
  return d.slice(0, 7) === p.y + '-' + pad(p.m);
}
function periodLabel(p) { p = p || ui.period; return p.mode === 'all' ? 'All time' : p.mode === 'year' ? String(p.y) : MONTHS[p.m - 1] + ' ' + p.y; }
function shiftPeriod(dir, p) {
  p = p || ui.period;
  if (p.mode === 'year') p.y += dir;
  else if (p.mode === 'month') { p.m += dir; if (p.m < 1) { p.m = 12; p.y--; } if (p.m > 12) { p.m = 1; p.y++; } }
}
function periodCardHTML(p, scope) {
  const sc = scope ? ' data-scope="' + scope + '"' : '', off = p.mode === 'all' ? ' disabled style="opacity:.3"' : '';
  return '<div class="card"><div class="seg" role="tablist">' + ['month', 'year', 'all'].map(m => '<button data-act="pmode"' + sc + ' data-v="' + m + '" class="' + (p.mode === m ? 'on' : '') + '">' + { month: 'Month', year: 'Year', all: 'All' }[m] + '</button>').join('') + '</div>' +
    '<div class="period"><button class="iconbtn" data-act="pprev"' + sc + ' aria-label="Previous"' + off + '>&#8249;</button><div class="lbl" id="plabel">' + esc(periodLabel(p)) + '</div><button class="iconbtn" data-act="pnext"' + sc + ' aria-label="Next"' + off + '>&#8250;</button></div></div>';
}

/* ---------- calculations ---------- */
function sectionTotals(fn) {
  const rows = SECTIONS.map(s => ({ name: s, inc: 0, exp: 0 })); const other = { name: 'Other / no section', inc: 0, exp: 0 };
  db.tx.forEach(t => {
    if (!fn(t.date)) return;
    const row = rows.find(r => r.name === t.section) || other;
    if (t.type === 'Income') row.inc += txNZD(t); else if (t.type === 'Expense') row.exp += txNZD(t);
  });
  if (other.inc || other.exp) rows.push(other);
  rows.forEach(r => { r.inc = r2(r.inc); r.exp = r2(r.exp); r.net = r2(r.inc - r.exp); });
  const total = { name: 'Total', inc: r2(sum(rows, r => r.inc)), exp: r2(sum(rows, r => r.exp)) }; total.net = r2(total.inc - total.exp);
  return { rows, total };
}
function accountStats() {
  const list = db.accounts.map(a => {
    let inc = 0, exp = 0;
    db.tx.forEach(t => { if (t.account === a.name) { if (t.type === 'Income') inc += num(t.amount); else if (t.type === 'Expense') exp += num(t.amount); } });
    const cur = acctCur(a), k = rateInfo(cur).rate, bal = r2(num(a.opening) + inc - exp);
    return Object.assign({}, a, { cur, inc: r2(inc), exp: r2(exp), bal, balNZD: r2(bal * k), incNZD: r2(inc * k), expNZD: r2(exp * k) });
  });
  const names = new Set(db.accounts.map(a => a.name));
  let un = 0, unCount = 0;
  db.tx.forEach(t => { if (!names.has(t.account)) { unCount++; un += t.type === 'Income' ? num(t.amount) : -num(t.amount); } });
  return { list, total: r2(sum(list, a => a.balNZD)), inTotal: r2(sum(list, a => a.incNZD)), outTotal: r2(sum(list, a => a.expNZD)), unCount, un: r2(un) };
}
function insTotals() { return { yearly: r2(sum(db.insurance, p => yearly(p.premium, p.frequency))), monthly: r2(sum(db.insurance, p => monthlyEq(p.premium, p.frequency))) }; }
function subTotals() { const a = db.subs.filter(s => s.active !== false); return { yearly: r2(sum(a, s => yearly(s.cost, s.frequency))), monthly: r2(sum(a, s => monthlyEq(s.cost, s.frequency))) }; }
function assetMaint(name) { return r2(sum(db.maint.filter(m => m.asset === name), m => m.cost)); }
const gcKm = e => (isFinite(e.startKm) && isFinite(e.endKm) && e.startKm !== null && e.endKm !== null && e.startKm !== '' && e.endKm !== '' ? num(e.endKm) - num(e.startKm) : 0);
function gcTotals(fn) {
  const l = db.gc.filter(e => fn(e.date));
  return { km: sum(l, gcKm), litres: sum(l, e => e.litres), fuel: r2(sum(l, e => e.fuelCost)), purch: r2(sum(l, e => e.purchaseCost)) };
}
/* 'Insurance' spend includes every category with "insurance" in its name (Health/Life Insurance (Hubby/Wife) ...). Other categories match exactly. */
const inCat = (c, cat) => cat === 'Insurance' ? /insurance/i.test(String(c || '')) : c === cat;
function spentCat(cat) { return r2(sum(db.tx.filter(t => t.type === 'Expense' && inCat(t.category, cat) && inPeriod(t.date)), t => txNZD(t))); }

/* ---------- toast / confirm ---------- */
let toastTimer;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2400); }
let confirmEl = null, confirmResolve = null;
function confirmBox(msg, okLabel) {
  return new Promise(res => {
    closeConfirm(false);
    const el = document.createElement('div'); el.className = 'confirm'; el.id = 'confirmBox';
    el.innerHTML = '<div class="box" role="alertdialog" aria-modal="true"><p>' + esc(msg) + '</p><div class="btns"><button class="btn" data-c="0">Cancel</button><button class="btn primary" data-c="1" style="background:var(--neg);color:var(--neg-ink)">' + esc(okLabel || 'Delete') + '</button></div></div>';
    el.addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b) closeConfirm(b.dataset.c === '1'); else if (e.target === el) closeConfirm(false); });
    document.body.appendChild(el); confirmEl = el; confirmResolve = res;
  });
}
function closeConfirm(v) { if (confirmEl) { confirmEl.remove(); confirmEl = null; const r = confirmResolve; confirmResolve = null; if (r) r(v); } }

/* ---------- form sheet ---------- */
let modal = null;
function fieldHTML(f, v) {
  const id = 'f_' + f.k; let inner = '';
  if (f.type === 'chips' || f.type === 'seg') {
    const cls = f.type === 'chips' ? 'chips' : 'seg';
    inner = '<div class="' + cls + '" id="' + id + '" data-k="' + f.k + '" data-v="' + esc(v) + '">' + f.opts.map(o => '<button type="button" class="' + (f.type === 'chips' ? 'chip' : '') + (o === v ? ' on' : '') + '" data-opt="' + esc(o) + '" data-tone="' + esc(o) + '" aria-pressed="' + (o === v) + '">' + esc(o) + '</button>').join('') + '</div>';
  } else if (f.type === 'select') {
    inner = '<select id="' + id + '">' + (f.blank != null ? '<option value="">' + esc(f.blank) + '</option>' : '') + f.opts.map(o => '<option value="' + esc(o) + '"' + (o === v ? ' selected' : '') + '>' + esc(f.labels && f.labels[o] ? f.labels[o] : o) + '</option>').join('') + '</select>';
  } else if (f.type === 'textarea') {
    inner = '<textarea id="' + id + '" rows="2">' + esc(v) + '</textarea>';
  } else if (f.type === 'date') {
    inner = '<input id="' + id + '" type="date" value="' + esc(v) + '">';
  } else {
    inner = '<input id="' + id + '" type="text" inputmode="' + (f.type === 'text' ? 'text' : 'decimal') + '" autocomplete="off"' + (f.cls === 'amount' ? ' class="amount"' : '') + ' placeholder="' + esc(f.ph || '') + '" value="' + esc(v) + '">';
  }
  return '<div class="field"><label for="' + id + '">' + esc(f.label) + (f.req ? ' *' : '') + '</label>' + inner + (f.hint ? '<div class="hint">' + esc(f.hint) + '</div>' : '') + '</div>';
}
function readValues(spec, root) {
  const out = {};
  spec.fields.forEach(f => {
    const el = $('#f_' + f.k, root);
    out[f.k] = (f.type === 'chips' || f.type === 'seg') ? el.dataset.v : el.value;
  });
  return out;
}
function setField(spec, root, k, val) {
  const f = spec.fields.find(x => x.k === k); const el = $('#f_' + k, root); if (!f || !el) return;
  if (f.type === 'chips' || f.type === 'seg') {
    el.dataset.v = val;
    el.querySelectorAll('button').forEach(b => { const on = b.dataset.opt === val; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  } else el.value = val;
}
/* spec: {title, fields, values, onSave(values)->errorString|undefined, onDelete, onChange(values,api,key), preview(values)->html, saveLabel} */
let backWait = null, backDone = null;
function openForm(spec) {
  if (backWait) { backWait.then(() => openForm(spec)); return; }
  closeModal(true);
  const el = document.createElement('div'); el.className = 'sheet'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', spec.title);
  el.innerHTML = '<div class="sheet-head"><button class="back" data-x="cancel" aria-label="Close">&#10005;</button><h2>' + esc(spec.title) + '</h2></div>' +
    '<div class="sheet-body"><div id="formErr"></div>' + (spec.extraHTML || '') + (spec.preview ? '<div class="preview" id="formPv"></div>' : '') +
    spec.fields.map(f => fieldHTML(f, spec.values[f.k] == null ? '' : spec.values[f.k])).join('') + '</div>' +
    '<div class="sheet-foot">' + (spec.onDelete ? '<button class="btn danger" data-x="delete">Delete</button>' : '') + '<button class="btn primary" data-x="save">' + esc(spec.saveLabel || 'Save') + '</button></div>';
  document.body.appendChild(el); document.body.classList.add('noscroll');
  history.pushState({ m: 1 }, '');
  modal = { el, spec };
  const api = { set: (k, v) => setField(spec, el, k, v), pv: h => { const p = $('#formPv', el); if (p) p.innerHTML = h; }, label: (k, t) => { const l = $('label[for="f_' + k + '"]', el), f = spec.fields.find(x => x.k === k); if (l) l.textContent = t + (f && f.req ? ' *' : ''); } };
  const changed = k => { const v = readValues(spec, el); if (spec.onChange) spec.onChange(v, api, k); if (spec.preview) api.pv(spec.preview(readValues(spec, el))); };
  if (spec.preview) api.pv(spec.preview(readValues(spec, el)));
  el.addEventListener('input', e => { const k = e.target.id && e.target.id.slice(2); if (k) changed(k); });
  el.addEventListener('change', e => { const k = e.target.id && e.target.id.slice(2); if (k) changed(k); });
  el.addEventListener('click', async e => {
    const opt = e.target.closest('[data-opt]');
    if (opt) { const box = opt.parentElement; box.dataset.v = opt.dataset.opt; setField(spec, el, box.dataset.k, opt.dataset.opt); changed(box.dataset.k); return; }
    const x = e.target.closest('[data-x]'); if (!x) return;
    if (x.dataset.x === 'cancel') closeModal();
    else if (x.dataset.x === 'save') {
      if (el.dataset.busy) return; el.dataset.busy = '1';
      let err; try { err = await spec.onSave(readValues(spec, el)); } catch (ex) { err = 'Could not save: ' + (ex && ex.message || ex); }
      delete el.dataset.busy;
      if (err) { $('#formErr', el).innerHTML = '<div class="err" role="alert">' + esc(err) + '</div>'; $('.sheet-body', el).scrollTop = 0; }
      else closeModal();
    } else if (x.dataset.x === 'delete') {
      if (await confirmBox(spec.deleteMsg || 'Delete this entry? This cannot be undone.')) { spec.onDelete(); closeModal(); }
    }
  });
  if (spec.onMount) spec.onMount(el, api);
  if (spec.focus) { const f = $('#f_' + spec.focus, el); if (f) setTimeout(() => f.focus(), 60); }
}
function closeModal(fromPop) {
  closeConfirm(false); closeViewer();
  if (modal && modal.spec.onClose) modal.spec.onClose();
  if (!modal) return; const m = modal; modal = null; m.el.remove(); document.body.classList.remove('noscroll');
  if (!fromPop && history.state && history.state.m) {
    backWait = new Promise(r => { backDone = () => { backWait = null; backDone = null; r(); }; });
    setTimeout(() => { if (backDone) backDone(); }, 600);
    history.back();
  }
  render();
}
window.addEventListener('popstate', () => { if (backDone) { backDone(); return; } if (modal) closeModal(true); });

/* ---------- forms for each record type ---------- */
function acctOpts() { return db.accounts.map(a => a.name); }
function txForm(t) {
  const isNew = !t; const type0 = t ? t.type : 'Expense';
  const vals = t ? { type: t.type, amount: String(t.amount), section: t.section, category: t.category, account: t.account || '', date: t.date, description: t.description || '', notes: t.notes || '' }
    : { type: 'Expense', amount: '', section: db.prefs.section || SECTIONS[0], category: db.prefs.cat.Expense, account: db.accounts.some(a => a.name === db.prefs.account) ? db.prefs.account : (db.accounts[0] ? db.accounts[0].name : ''), date: today(), description: '', notes: '' };
  const catOpts = CATEGORIES.slice(); if (t && t.category && !catOpts.includes(t.category)) catOpts.push(t.category);
  const secOpts = SECTIONS.slice(); if (t && t.section && !secOpts.includes(t.section)) secOpts.push(t.section);
  const accOpts = acctOpts(); if (t && t.account && !accOpts.includes(t.account)) accOpts.push(t.account);
  const rc = { items: attsOf(t).map(a => ({ id: a.id, name: a.name || 'Attachment', mime: a.mime || 'image/jpeg', size: a.size || 0, blob: null, url: '', isNew: false, added: a.added || '', fileId: a.fileId || '', driveUrl: a.driveUrl || '' })), ocrRun: 0, ocrDone: false };
  openForm({
    extraHTML: receiptBarHTML(),
    onMount: (el, api) => mountReceipt(el, api, rc, t),
    onClose: () => { rc.items.forEach(it => { if (it.url) URL.revokeObjectURL(it.url); }); rc.ocrRun++; },
    title: isNew ? 'Add income or expense' : 'Edit transaction', focus: isNew ? 'amount' : null, deleteMsg: 'Delete this transaction? This cannot be undone.',
    values: vals,
    fields: [
      { k: 'type', label: 'Type', type: 'seg', opts: TYPES },
      { k: 'amount', label: 'Amount (' + curLabel(curOfName(vals.account)) + ')', type: 'money', req: true, ph: '0.00', cls: 'amount' },
      { k: 'section', label: 'Section', type: 'chips', opts: secOpts },
      { k: 'category', label: 'Category', type: 'select', opts: catOpts },
      { k: 'account', label: 'Account', type: 'select', opts: accOpts, blank: accOpts.length ? '(no account)' : '(no accounts yet - add one in Accounts)' },
      { k: 'date', label: 'Date', type: 'date', req: true },
      { k: 'description', label: 'Description', type: 'text', ph: 'e.g. Fuel for mower' },
      { k: 'notes', label: 'Notes', type: 'textarea' }
    ],
    onChange: (v, api, k) => { if (k === 'account') api.label('amount', 'Amount (' + curLabel(curOfName(v.account)) + ')'); if (k === 'type' && v.type !== type0Ref.t) { type0Ref.t = v.type; api.set('category', db.prefs.cat[v.type] || 'Other'); } },
    onSave: async v => {
      const amt = parseNum(v.amount);
      if (!isFinite(amt) || amt <= 0) return 'Enter an amount greater than 0.';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date)) return 'Pick a date.';
      const rec = { type: v.type, amount: r2(amt), section: v.section, category: v.category, account: v.account, date: v.date, description: v.description.trim(), notes: v.notes.trim() };
      const items = rc.items, oldIds = t ? attIds(t) : [], keep = new Set(items.map(i => i.id));
      for (const it of items) if (it.isNew && it.blob) await idbPut(it.id, it.blob); // permanent copy inside the app
      const curA = attsOf(t);
      rec.attachments = items.map(i => { const c = curA.find(a => a.id === i.id) || {}; return { id: i.id, name: i.name, mime: i.mime, size: i.size, added: i.added, fileId: c.fileId || i.fileId || '', driveUrl: c.driveUrl || i.driveUrl || '' }; });
      const prim = (t && rec.attachments.find(a => a.id === t.receiptId)) || rec.attachments.find(a => isImg(a.mime) && (a.fileId || items.find(i => i.id === a.id && i.blob)));
      Object.assign(rec, { receiptId: prim ? prim.id : '', receiptFileId: prim ? prim.fileId : '', receiptUrl: prim ? prim.driveUrl : '' });
      upsert('tx', t, rec);
      db.prefs.section = v.section; if (v.account) db.prefs.account = v.account; db.prefs.cat[v.type] = v.category;
      if (!save()) return 'Could not save.';
      oldIds.filter(id => !keep.has(id)).forEach(id => idbDel(id).catch(() => {}));
      toast(t ? 'Saved changes' : (v.type === 'Income' ? 'Income added: ' : 'Expense added: ') + money(rec.amount, false, curOfName(rec.account)));
    },
    onDelete: t ? () => { removeRec('tx', t.id); save(); toast('Transaction deleted'); } : null
  });
  var type0Ref = { t: type0 };
}
function nameTaken(list, name, self, key) { return list.some(x => x !== self && String(x[key || 'name']).trim().toLowerCase() === name.toLowerCase()); }

function accountForm(a) {
  const curOpts = CURRENCIES.map(c => c[0]); if (a && !curOpts.includes(acctCur(a))) curOpts.push(acctCur(a));
  const curLabels = {}; CURRENCIES.forEach(c => { curLabels[c[0]] = c[0] + ' \u2013 ' + c[2] + ' (' + c[1].trim() + ')'; });
  openForm({
    title: a ? 'Edit account' : 'Add account', focus: a ? null : 'name', deleteMsg: 'Delete this account? Its transactions are kept but will no longer count toward any balance.',
    values: a ? { name: a.name, currency: acctCur(a), bank: a.bank || '', opening: a.opening === '' || a.opening == null ? '' : String(a.opening), notes: a.notes || '' } : { name: '', currency: 'NZD', bank: '', opening: '', notes: '' },
    fields: [
      { k: 'name', label: 'Account name', type: 'text', req: true, ph: 'e.g. BCI Everyday' },
      { k: 'currency', label: 'Currency', type: 'select', opts: curOpts, labels: curLabels, hint: 'Balances and transactions for this account show in this currency. Totals are converted to NZ$. Changing it later does not convert existing amounts.' },
      { k: 'bank', label: 'Bank', type: 'text', ph: 'e.g. Bank of the Cook Islands' },
      { k: 'opening', label: 'Opening balance (' + curLabel(acctCur(a)) + ')', type: 'money', ph: '0.00', hint: 'What was in the account when you started using this app. Can be negative.' },
      { k: 'notes', label: 'Notes', type: 'textarea' }
    ],
    onChange: (v, api, k) => { if (k === 'currency') api.label('opening', 'Opening balance (' + curLabel(v.currency) + ')'); },
    onSave: v => {
      const name = v.name.trim(); if (!name) return 'Enter an account name.';
      if (nameTaken(db.accounts, name, a)) return 'You already have an account with that name.';
      let op = 0; if (v.opening.trim() !== '') { op = parseNum(v.opening); if (!isFinite(op)) return 'Opening balance must be a number.'; }
      const rec = { name, currency: /^[A-Z]{3}$/.test(v.currency) ? v.currency : 'NZD', bank: v.bank.trim(), opening: r2(op), notes: v.notes.trim() };
      const old = a ? a.name : name; upsert('accounts', a, rec); if (a && old !== name) { db.tx.forEach(t => { if (t.account === old) { t.account = name; touch('tx', t); } }); db.subs.forEach(s => { if (s.account === old) { s.account = name; touch('subs', s); } }); if (db.prefs.account === old) db.prefs.account = name; }
      save(); toast('Account saved');
    },
    onDelete: a ? () => { removeRec('accounts', a.id); save(); toast('Account deleted'); } : null
  });
}
function freqPreview(costK, label) {
  return v => { const c = parseNum(v[costK]); if (!isFinite(c) || !v.frequency) return 'Enter the cost and how often it is paid to see ' + label + '.'; return 'Monthly: ' + money(monthlyEq(c, v.frequency)) + '  |  Yearly: ' + money(yearly(c, v.frequency)); };
}
function insuranceForm(p) {
  openForm({
    title: p ? 'Edit policy' : 'Add insurance policy', focus: p ? null : 'policy', deleteMsg: 'Delete this policy?',
    values: p ? { policy: p.policy, insurer: p.insurer || '', covers: p.covers || 'Vehicle', section: p.section || '', premium: String(p.premium), frequency: p.frequency, renewal: p.renewal || '', notes: p.notes || '' } : { policy: '', insurer: '', covers: 'Vehicle', section: '', premium: '', frequency: 'Monthly', renewal: '', notes: '' },
    fields: [
      { k: 'policy', label: 'Policy', type: 'text', req: true, ph: 'e.g. Ute insurance' },
      { k: 'insurer', label: 'Insurer', type: 'text' },
      { k: 'covers', label: 'Covers', type: 'select', opts: COVERS },
      { k: 'section', label: 'Section', type: 'select', opts: SECTIONS, blank: '(none)' },
      { k: 'premium', label: 'Premium (NZ$)', type: 'money', req: true, ph: '0.00' },
      { k: 'frequency', label: 'Frequency', type: 'select', opts: FREQS },
      { k: 'renewal', label: 'Renewal date', type: 'date' },
      { k: 'notes', label: 'Notes', type: 'textarea' }
    ],
    preview: freqPreview('premium', 'monthly and yearly cost'),
    onSave: v => {
      if (!v.policy.trim()) return 'Enter the policy name.';
      const pr = parseNum(v.premium); if (!isFinite(pr) || pr < 0) return 'Enter the premium as a number.';
      const rec = { policy: v.policy.trim(), insurer: v.insurer.trim(), covers: v.covers, section: v.section, premium: r2(pr), frequency: v.frequency, renewal: v.renewal, notes: v.notes.trim() };
      upsert('insurance', p, rec);
      save(); toast('Policy saved');
    },
    onDelete: p ? () => { removeRec('insurance', p.id); save(); toast('Policy deleted'); } : null
  });
}
function subForm(s) {
  const accOpts = acctOpts(); if (s && s.account && !accOpts.includes(s.account)) accOpts.push(s.account);
  openForm({
    title: s ? 'Edit subscription' : 'Add subscription', focus: s ? null : 'service', deleteMsg: 'Delete this subscription?',
    values: s ? { service: s.service, section: s.section || '', cost: String(s.cost), frequency: s.frequency, renewal: s.renewal || '', account: s.account || '', active: s.active === false ? 'No' : 'Yes', notes: s.notes || '' } : { service: '', section: '', cost: '', frequency: 'Monthly', renewal: '', account: '', active: 'Yes', notes: '' },
    fields: [
      { k: 'service', label: 'Service', type: 'text', req: true, ph: 'e.g. Netflix' },
      { k: 'section', label: 'Section', type: 'select', opts: SECTIONS, blank: '(none)' },
      { k: 'cost', label: 'Cost (NZ$)', type: 'money', req: true, ph: '0.00' },
      { k: 'frequency', label: 'Frequency', type: 'select', opts: FREQS },
      { k: 'renewal', label: 'Next billing date', type: 'date' },
      { k: 'account', label: 'Account', type: 'select', opts: accOpts, blank: '(none)' },
      { k: 'active', label: 'Active', type: 'seg', opts: ['Yes', 'No'] },
      { k: 'notes', label: 'Notes', type: 'textarea' }
    ],
    preview: freqPreview('cost', 'monthly and yearly cost'),
    onSave: v => {
      if (!v.service.trim()) return 'Enter the service name.';
      const c = parseNum(v.cost); if (!isFinite(c) || c < 0) return 'Enter the cost as a number.';
      const rec = { service: v.service.trim(), section: v.section, cost: r2(c), frequency: v.frequency, renewal: v.renewal, account: v.account, active: v.active !== 'No', notes: v.notes.trim() };
      upsert('subs', s, rec);
      save(); toast('Subscription saved');
    },
    onDelete: s ? () => { removeRec('subs', s.id); save(); toast('Subscription deleted'); } : null
  });
}
function assetForm(a) {
  const opt = x => (x === '' || x == null ? '' : String(x));
  openForm({
    title: a ? 'Edit asset' : 'Add asset', focus: a ? null : 'name', deleteMsg: 'Delete this asset? Its maintenance records are kept.',
    values: a ? { name: a.name, type: a.type || 'Tool', section: a.section || '', purchaseDate: a.purchaseDate || '', purchasePrice: opt(a.purchasePrice), value: opt(a.value), serial: a.serial || '', notes: a.notes || '' } : { name: '', type: 'Tool', section: '', purchaseDate: '', purchasePrice: '', value: '', serial: '', notes: '' },
    fields: [
      { k: 'name', label: 'Asset', type: 'text', req: true, ph: 'e.g. Honda mower' },
      { k: 'type', label: 'Type', type: 'select', opts: ASSET_TYPES },
      { k: 'section', label: 'Section', type: 'select', opts: SECTIONS, blank: '(none)' },
      { k: 'purchaseDate', label: 'Purchase date', type: 'date' },
      { k: 'purchasePrice', label: 'Purchase price (NZ$)', type: 'money', ph: '0.00' },
      { k: 'value', label: 'Current estimated value (NZ$)', type: 'money', ph: '0.00' },
      { k: 'serial', label: 'Serial / Rego', type: 'text' },
      { k: 'notes', label: 'Notes', type: 'textarea' }
    ],
    onSave: v => {
      const name = v.name.trim(); if (!name) return 'Enter the asset name.';
      if (nameTaken(db.assets, name, a)) return 'You already have an asset with that name.';
      const pp = v.purchasePrice.trim() === '' ? 0 : parseNum(v.purchasePrice), cv = v.value.trim() === '' ? 0 : parseNum(v.value);
      if (!isFinite(pp) || !isFinite(cv)) return 'Prices must be numbers.';
      const rec = { name, type: v.type, section: v.section, purchaseDate: v.purchaseDate, purchasePrice: r2(pp), value: r2(cv), serial: v.serial.trim(), notes: v.notes.trim() };
      const old = a ? a.name : name; upsert('assets', a, rec); if (a && old !== name) db.maint.forEach(m => { if (m.asset === old) { m.asset = name; touch('maint', m); } });
      save(); toast('Asset saved');
    },
    onDelete: a ? () => { removeRec('assets', a.id); save(); toast('Asset deleted'); } : null
  });
}
function maintForm(m) {
  if (!m && !db.assets.length) { toast('Add an asset first (Assets screen)'); return; }
  const assetOpts = db.assets.map(a => a.name); if (m && m.asset && !assetOpts.includes(m.asset)) assetOpts.push(m.asset);
  openForm({
    title: m ? 'Edit maintenance' : 'Add maintenance', focus: m ? null : 'work', deleteMsg: 'Delete this maintenance record?',
    values: m ? { date: m.date, asset: m.asset, work: m.work || '', cost: String(m.cost == null ? '' : m.cost), odo: m.odo == null ? '' : String(m.odo), next: m.next || '', notes: m.notes || '' } : { date: today(), asset: ui.maintAsset && assetOpts.includes(ui.maintAsset) ? ui.maintAsset : assetOpts[0], work: '', cost: '', odo: '', next: '', notes: '' },
    fields: [
      { k: 'date', label: 'Date', type: 'date', req: true },
      { k: 'asset', label: 'Asset', type: 'select', opts: assetOpts },
      { k: 'work', label: 'Work done', type: 'text', req: true, ph: 'e.g. Oil change, new blade' },
      { k: 'cost', label: 'Cost (NZ$)', type: 'money', ph: '0.00', hint: 'Also add it under + Add as an expense if you want it in your section totals.' },
      { k: 'odo', label: 'Odometer / hours', type: 'money' },
      { k: 'next', label: 'Next service due', type: 'date' },
      { k: 'notes', label: 'Notes', type: 'textarea' }
    ],
    onSave: v => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date)) return 'Pick a date.';
      if (!v.work.trim()) return 'Describe the work done.';
      const c = v.cost.trim() === '' ? 0 : parseNum(v.cost); if (!isFinite(c) || c < 0) return 'Cost must be a number.';
      let odo = ''; if (v.odo.trim() !== '') { odo = parseNum(v.odo); if (!isFinite(odo)) return 'Odometer/hours must be a number.'; }
      const rec = { date: v.date, asset: v.asset, work: v.work.trim(), cost: r2(c), odo, next: v.next, notes: v.notes.trim() };
      upsert('maint', m, rec);
      save(); toast('Maintenance saved');
    },
    onDelete: m ? () => { removeRec('maint', m.id); save(); toast('Record deleted'); } : null
  });
}
function gcForm(e) {
  const lastEnd = db.gc.filter(x => x.endKm !== '' && x.endKm != null).sort(byDateDesc)[0];
  const sv = x => (x === '' || x == null ? '' : String(x));
  openForm({
    title: e ? 'Edit Grasscut entry' : 'Add Grasscut entry', focus: e ? null : 'job', deleteMsg: 'Delete this log entry?',
    values: e ? { date: e.date, job: e.job || '', startKm: sv(e.startKm), endKm: sv(e.endKm), litres: sv(e.litres), fuelCost: sv(e.fuelCost), purchases: e.purchases || '', purchaseCost: sv(e.purchaseCost), notes: e.notes || '' } : { date: today(), job: '', startKm: lastEnd ? sv(lastEnd.endKm) : '', endKm: '', litres: '', fuelCost: '', purchases: '', purchaseCost: '', notes: '' },
    fields: [
      { k: 'date', label: 'Date', type: 'date', req: true },
      { k: 'job', label: 'Job / Client', type: 'text', ph: 'e.g. Muri job' },
      { k: 'startKm', label: 'Start km', type: 'money', hint: 'Pre-filled from your last End km.' },
      { k: 'endKm', label: 'End km', type: 'money' },
      { k: 'litres', label: 'Fuel litres', type: 'money' },
      { k: 'fuelCost', label: 'Fuel cost (NZ$)', type: 'money', hint: 'Mileage log only. Also add the fuel under + Add as a Grasscut expense so it counts in your totals.' },
      { k: 'purchases', label: 'Purchases', type: 'text', ph: 'e.g. Line, blades' },
      { k: 'purchaseCost', label: 'Purchase cost (NZ$)', type: 'money' },
      { k: 'notes', label: 'Notes', type: 'textarea' }
    ],
    preview: v => { const s = parseNum(v.startKm), en = parseNum(v.endKm); return isFinite(s) && isFinite(en) ? (en >= s ? 'Distance: ' + fmtNum(en - s, 1) + ' km' : 'End km is lower than start km') : 'Enter start and end km to see the distance.'; },
    onSave: v => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date)) return 'Pick a date.';
      const o = {}; const names = { startKm: 'Start km', endKm: 'End km', litres: 'Fuel litres', fuelCost: 'Fuel cost', purchaseCost: 'Purchase cost' };
      for (const k of Object.keys(names)) { const raw = v[k].trim(); if (raw === '') o[k] = ''; else { const n = parseNum(raw); if (!isFinite(n) || n < 0) return names[k] + ' must be a number.'; o[k] = k.endsWith('Cost') ? r2(n) : n; } }
      if (o.startKm !== '' && o.endKm !== '' && o.endKm < o.startKm) return 'End km must not be lower than start km.';
      const rec = Object.assign({ date: v.date, job: v.job.trim(), purchases: v.purchases.trim(), notes: v.notes.trim() }, o);
      upsert('gc', e, rec);
      save(); toast('Log entry saved');
    },
    onDelete: e ? () => { removeRec('gc', e.id); save(); toast('Entry deleted'); } : null
  });
}

/* ---------- screens ---------- */
const ICONS = {
  home: '<svg viewBox="0 0 24 24"><path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/></svg>',
  tx: '<svg viewBox="0 0 24 24"><path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/></svg>',
  accounts: '<svg viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="14" rx="3"/><path d="M2 10h20"/><path d="M16 15h2"/></svg>',
  summary: '<svg viewBox="0 0 24 24"><path d="M5 20v-8M12 20V5M19 20v-5"/></svg>',
  more: '<svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'
};
function emptyHTML(msg, btn, act) { return '<div class="empty">' + esc(msg) + (btn ? '<br><button class="btn primary" data-act="' + act + '">' + esc(btn) + '</button>' : '') + '</div>'; }
function summaryCards(items) { return '<div class="sum' + (items.some(i => String(i.v).length > 14) ? ' stack' : '') + '">' + items.map(i => '<div class="card"><b class="num ' + (i.tone || '') + '">' + i.v + '</b><span>' + esc(i.l) + '</span></div>').join('') + '</div>'; }

function homeHTML() {
  const p = ui.period, st = sectionTotals(inPeriod), acc = accountStats(), ins = insTotals(), sub = subTotals();
  const assetsVal = r2(sum(db.assets, a => a.value)), gc = gcTotals(inPeriod);
  let h = periodCardHTML(p);
  h += '<div class="card hero"><div class="muted small">Net - all sections</div><div class="big num ' + tone(st.total.net) + '" id="heroNet">' + ap() + money(st.total.net) + '</div>' +
    '<div class="two"><div><span class="muted small">Income</span><b class="num pos">' + money(st.total.inc) + '</b></div><div><span class="muted small">Expenses</span><b class="num neg">' + money(st.total.exp) + '</b></div></div></div>';
  if (!db.tx.length) h += '<div class="card">' + emptyHTML('Nothing recorded yet. Tap + Add to enter what you received or spent.', '+ Add first entry', 'add') + '</div>';
  h += '<div class="card"><h2>By section</h2>' + st.rows.map(r => '<div class="row" data-sec="' + esc(r.name) + '"><div class="l"><div class="t">' + esc(r.name) + '</div><div class="s num">In ' + money(r.inc) + ' &middot; Out ' + money(r.exp) + '</div></div><div class="r num ' + tone(r.net) + '">' + money(r.net) + '</div></div>').join('') +
    '<div class="row"><div class="l"><div class="t">Total</div></div><div class="r num ' + tone(st.total.net) + '">' + money(st.total.net) + '</div></div></div>';
  h += '<div class="card"><h2>Where you stand now</h2><a class="kv" href="#/accounts"><span>Account balances</span><b class="num ' + tone(acc.total) + '" id="homeAcc">' + ap() + money(acc.total) + '</b></a><a class="kv" href="#/assets"><span>Assets value (est.)</span><b class="num" id="homeAssets">' + money(assetsVal) + '</b></a><div class="small muted" style="margin-top:6px">Not limited to the period above.</div>' + fxNoteHTML('homeFx') + '</div>';
  h += '<div class="card"><h2>Insurance &amp; subscriptions</h2><div class="grid3"><span></span><span class="h">Monthly</span><span class="h">Yearly</span>' +
    '<a href="#/insurance">Insurance (policies)</a><span class="n num" id="insM">' + money(ins.monthly) + '</span><span class="n num" id="insY">' + money(ins.yearly) + '</span>' +
    '<a href="#/subs">Subscriptions (active)</a><span class="n num" id="subM">' + money(sub.monthly) + '</span><span class="n num" id="subY">' + money(sub.yearly) + '</span></div>' +
    '<div class="kv" style="margin-top:10px"><span>Insurance spent (' + esc(periodLabel()) + ')</span><b class="num" id="insSpent">' + money(spentCat('Insurance')) + '</b></div>' +
    '<div class="kv"><span>Subscriptions spent (' + esc(periodLabel()) + ')</span><b class="num" id="subSpent">' + money(spentCat('Subscriptions')) + '</b></div></div>';
  h += '<a class="card" href="#/gc" style="display:block"><h2>Grasscut - ' + esc(periodLabel()) + '</h2><div class="kv"><span>Kilometres</span><b class="num" id="gcKm">' + fmtNum(gc.km, 1) + ' km</b></div><div class="kv"><span>Fuel</span><b class="num" id="gcL">' + fmtNum(gc.litres || 0, 1) + ' L</b></div><div class="kv"><span>Fuel cost</span><b class="num" id="gcFuel">' + money(gc.fuel) + '</b></div></a>';
  return h;
}
function attBadge(t) {
  const a = attsOf(t);
  if (!a.length) return (t.receiptId || t.receiptFileId) ? ' &middot; <span title="Receipt photo">&#129534; receipt</span>' : '';
  return a.length === 1 && isImg(a[0].mime) ? ' &middot; <span title="Receipt photo">&#129534; receipt</span>' : ' &middot; <span title="Photos and documents attached">&#128206; ' + a.length + ' files</span>';
}
function txRowHTML(t) {
  const inc = t.type === 'Income';
  return '<button class="row" data-act="edittx" data-id="' + t.id + '"><div class="l"><div class="t">' + esc(t.description || t.category || '(no description)') + '</div><div class="s">' + esc(fmtDate(t.date)) + ' &middot; ' + esc(t.section) + (t.description && t.category ? ' &middot; ' + esc(t.category) : '') + (t.account ? ' &middot; ' + esc(t.account) : '') + attBadge(t) + '</div></div><div class="r num ' + (inc ? 'pos' : 'neg') + '">' + (inc ? '+' : '-') + money(t.amount, false, curOfName(t.account)).replace('-', '') + '</div></button>';
}
function txBase() {
  const f = ui.txf, q = f.q.trim().toLowerCase();
  return db.tx.filter(t => (!f.section || t.section === f.section) && inPeriod(t.date, ui.txp) &&
    (!q || [t.description, t.category, t.account, t.notes, t.section].some(x => String(x || '').toLowerCase().includes(q))));
}
function filteredTx() { const f = ui.txf; return txBase().filter(t => !f.type || t.type === f.type).sort(byDateDesc); }
function txListHTML() {
  if (!db.tx.length) return '<div class="card">' + emptyHTML('No transactions yet.', '+ Add first entry', 'add') + '</div>';
  const f = ui.txf, base = txBase(), inc = r2(sum(base.filter(t => t.type === 'Income'), txNZD)), exp = r2(sum(base.filter(t => t.type === 'Expense'), txNZD)), net = r2(inc - exp);
  const tabs = '<div class="seg tabs" id="txTabs" role="tablist" aria-label="Show">' + [['', 'All', net, tone(net)], ['Income', 'Income', inc, 'pos'], ['Expense', 'Expenses', exp, 'neg']].map(x =>
    '<button type="button" role="tab" id="tab' + (x[0] || 'All') + '" aria-selected="' + (f.type === x[0]) + '" data-act="ttab" data-v="' + x[0] + '" data-tone="' + x[0] + '" class="' + (f.type === x[0] ? 'on' : '') + '"><span class="tl">' + x[1] + '</span><span class="tv num ' + x[3] + '">' + ap() + money(x[2]) + '</span></button>').join('') + '</div>';
  const list = filteredTx(), mixed = list.some(t => curOfName(t.account) !== 'NZD');
  const kind = f.type === 'Income' ? 'income ' : f.type === 'Expense' ? 'expense ' : '';
  const count = '<p class="small muted countline" id="txCount">' + list.length + ' ' + kind + (list.length === 1 ? 'entry' : 'entries') + ' &middot; ' + esc(periodLabel(ui.txp)) + (mixed ? ' &middot; totals in NZ$ (other-currency accounts converted)' : '') + '</p>';
  if (!list.length) return tabs + count + '<div class="card"><div class="empty">No ' + (f.type === 'Income' ? 'income' : f.type === 'Expense' ? 'expenses' : 'transactions') + ' match these filters.</div></div>';
  const shown = list.slice(0, f.limit);
  return tabs + count + '<div class="card">' + shown.map(txRowHTML).join('') + '</div>' + (list.length > shown.length ? '<button class="btn block" data-act="moretx">Show more (' + (list.length - shown.length) + ' older)</button>' : '');
}
function txHTML() {
  const f = ui.txf;
  return '<div class="filters"><select id="fSec" aria-label="Section"><option value="">All sections</option>' + SECTIONS.map(s => '<option' + (f.section === s ? ' selected' : '') + ' value="' + esc(s) + '">' + esc(s) + '</option>').join('') + '</select>' +
    '<input id="fQ" type="search" placeholder="Search description, category, account" value="' + esc(f.q) + '" aria-label="Search"></div>' + periodCardHTML(ui.txp, 'tx') + '<div id="txlist">' + txListHTML() + '</div>';
}
/* ---------- Summary: totals only, no transaction lists ---------- */
function catTotals(type) {
  const m = {}; db.tx.forEach(t => { if (t.type !== type || !inPeriod(t.date)) return; const c = t.category || '(no category)'; m[c] = (m[c] || 0) + txNZD(t); });
  return Object.keys(m).map(k => ({ name: k, v: r2(m[k]) })).sort((a, b) => b.v - a.v || a.name.localeCompare(b.name));
}
function catRowsHTML(rows, total, cls) {
  if (!rows.length) return '<div class="empty small">Nothing recorded in this period.</div>';
  return rows.map(r => { const pc = total > 0 ? Math.min(100, Math.max(2, Math.round(r.v / total * 100))) : 0; return '<div class="crow" data-cat="' + esc(r.name) + '"><div class="ct"><span class="cn">' + esc(r.name) + '</span><b class="num ' + cls + '">' + money(r.v) + '</b></div><div class="bar" aria-hidden="true"><i class="' + cls + '" style="width:' + pc + '%"></i></div></div>'; }).join('');
}
function summaryHTML() {
  const st = sectionTotals(inPeriod).total, acc = accountStats(), ins = insTotals();
  const ic = catTotals('Income'), ec = catTotals('Expense');
  let h = periodCardHTML(ui.period);
  h += '<div class="card"><h2>' + esc(periodLabel()) + '</h2>' +
    '<div class="bigline"><span>Total income</span><b class="num pos" id="sumInc">' + ap() + money(st.inc) + '</b></div>' +
    '<div class="bigline"><span>Total expenses</span><b class="num neg" id="sumExp">' + ap() + money(st.exp) + '</b></div>' +
    '<div class="bigline"><span>Net (income &minus; expenses)</span><b class="num ' + tone(st.net) + '" id="sumNet">' + ap() + money(st.net) + '</b></div></div>';
  h += '<div class="card"><h2>Total balance</h2><div class="bigline"><span>All accounts, in NZ$</span><b class="num ' + tone(acc.total) + '" id="sumBal">' + ap() + money(acc.total) + '</b></div><div class="small muted">Not limited to the period above.</div>' + fxNoteHTML('sumFx') + '</div>';
  h += '<div class="card" id="sumIncCats"><h2>Income by category<span class="hv num">' + ap() + money(st.inc) + '</span></h2>' + catRowsHTML(ic, st.inc, 'pos') + '</div>';
  h += '<div class="card" id="sumExpCats"><h2>Expenses by category<span class="hv num">' + ap() + money(st.exp) + '</span></h2>' + catRowsHTML(ec, st.exp, 'neg') + '</div>';
  h += '<div class="card"><h2>Insurance</h2><div class="bigline"><span>Insurance paid (all insurance categories)</span><b class="num" id="sumIns">' + ap() + money(spentCat('Insurance')) + '</b></div>' +
    '<div class="kv"><span>Policies cost per year</span><b class="num" id="sumInsY">' + money(ins.yearly) + '</b></div></div>';
  return h;
}
function accountsHTML() {
  const a = accountStats();
  const fc = foreignCurs().length > 0, A = ap();
  let h = summaryCards([{ l: fc ? 'Total (NZ$)' : 'Total balance', v: A + money(a.total), tone: tone(a.total) }, { l: 'Money in', v: A + money(a.inTotal), tone: 'pos' }, { l: 'Money out', v: A + money(a.outTotal), tone: 'neg' }]);
  h += '<button class="btn primary block" data-act="addacc">+ Add account</button>';
  if (!a.list.length) return h + '<div class="card">' + emptyHTML('No accounts yet. Add your bank or cash accounts with their opening balance, then pick one when you add income or expenses.') + '</div>';
  h += '<div class="card">' + a.list.map(x => {
    const foreign = x.cur !== 'NZD', m = v => money(v, false, x.cur);
    return '<button class="row" data-act="editacc" data-id="' + x.id + '"><div class="l"><div class="t">' + esc(x.name) + (foreign ? '<span class="curtag">' + esc(x.cur) + '</span>' : '') + '</div><div class="s num">' + (x.bank ? esc(x.bank) + ' &middot; ' : '') + 'Opening ' + m(x.opening) + '</div><div class="s num">In ' + m(x.inc) + ' &middot; Out ' + m(x.exp) + '</div></div><div class="r num ' + tone(x.bal) + '">' + m(x.bal) + (foreign ? '<small class="eq">' + ap() + '\u2248 ' + money(x.balNZD) + '</small>' : '') + '<small>current</small></div></button>';
  }).join('') + '</div>' + fxNoteHTML('acctFx');
  if (a.unCount) h += '<p class="small muted">' + a.unCount + ' transaction' + (a.unCount > 1 ? 's have' : ' has') + ' no matching account (net ' + money(a.un) + ') and ' + (a.unCount > 1 ? 'are' : 'is') + ' not counted in balances.</p>';
  return h;
}
function insuranceHTML() {
  const t = insTotals();
  let h = summaryCards([{ l: 'Per month', v: money(t.monthly) }, { l: 'Per year', v: money(t.yearly) }]) + '<button class="btn primary block" data-act="addins">+ Add policy</button>';
  if (!db.insurance.length) return h + '<div class="card">' + emptyHTML('No policies yet.') + '</div>';
  return h + '<div class="card">' + db.insurance.slice().sort(byName).map(p => '<button class="row" data-act="editins" data-id="' + p.id + '"><div class="l"><div class="t">' + esc(p.policy) + '</div><div class="s">' + [p.insurer, p.covers, p.section].filter(Boolean).map(esc).join(' &middot; ') + '</div><div class="s num">' + money(p.premium) + ' ' + esc((p.frequency || '').toLowerCase()) + (p.renewal ? ' &middot; renews ' + esc(fmtDate(p.renewal)) : '') + '</div></div><div class="r num">' + money(monthlyEq(p.premium, p.frequency)) + '<small>/month &middot; ' + money(yearly(p.premium, p.frequency)) + '/yr</small></div></button>').join('') + '</div>';
}
function subsHTML() {
  const t = subTotals();
  let h = summaryCards([{ l: 'Active per month', v: money(t.monthly) }, { l: 'Active per year', v: money(t.yearly) }]) + '<button class="btn primary block" data-act="addsub">+ Add subscription</button>';
  if (!db.subs.length) return h + '<div class="card">' + emptyHTML('No subscriptions yet.') + '</div>';
  return h + '<div class="card">' + db.subs.slice().sort(byName).map(s => {
    const on = s.active !== false;
    return '<div class="row' + (on ? '' : ' off') + '"><button class="l" data-act="editsub" data-id="' + s.id + '" style="background:none;border:0;text-align:left;padding:0;min-height:44px"><div class="t">' + esc(s.service) + '</div><div class="s">' + [s.section, s.account].filter(Boolean).map(esc).join(' &middot; ') + '</div><div class="s num">' + money(s.cost) + ' ' + esc((s.frequency || '').toLowerCase()) + (s.renewal ? ' &middot; next ' + esc(fmtDate(s.renewal)) : '') + '</div></button><div class="r num">' + money(monthlyEq(s.cost, s.frequency)) + '<small>/mo &middot; ' + money(yearly(s.cost, s.frequency)) + '/yr</small></div><button class="switch' + (on ? ' on' : '') + '" role="switch" aria-checked="' + on + '" aria-label="Active" data-act="togsub" data-id="' + s.id + '"></button></div>';
  }).join('') + '</div>';
}
function assetsHTML() {
  const pp = r2(sum(db.assets, a => a.purchasePrice)), cv = r2(sum(db.assets, a => a.value)), mc = r2(sum(db.assets, a => assetMaint(a.name)));
  let h = summaryCards([{ l: 'Current value', v: money(cv) }, { l: 'Purchase price', v: money(pp) }, { l: 'Maintenance', v: money(mc) }]) + '<button class="btn primary block" data-act="addasset">+ Add asset</button>';
  if (!db.assets.length) return h + '<div class="card">' + emptyHTML('No assets yet. Add your vehicles, tools, cameras and scaffold.') + '</div>';
  return h + '<div class="card">' + db.assets.slice().sort(byName).map(a => '<button class="row" data-act="editasset" data-id="' + a.id + '"><div class="l"><div class="t">' + esc(a.name) + '</div><div class="s">' + [a.type, a.section, a.serial].filter(Boolean).map(esc).join(' &middot; ') + '</div><div class="s num">Bought ' + money(a.purchasePrice) + (a.purchaseDate ? ' ' + esc(fmtDate(a.purchaseDate)) : '') + ' &middot; Maint. ' + money(assetMaint(a.name)) + '</div></div><div class="r num">' + money(a.value) + '<small>est. value</small></div></button>').join('') + '</div>';
}
function maintHTML() {
  const names = db.assets.map(a => a.name); db.maint.forEach(m => { if (m.asset && !names.includes(m.asset)) names.push(m.asset); });
  if (ui.maintAsset && !names.includes(ui.maintAsset)) ui.maintAsset = '';
  const list = db.maint.filter(m => !ui.maintAsset || m.asset === ui.maintAsset).sort(byDateDesc);
  let h = summaryCards([{ l: 'Total cost' + (ui.maintAsset ? ' (' + ui.maintAsset + ')' : ''), v: money(sum(list, m => m.cost)) }, { l: 'Records', v: String(list.length) }]) +
    '<button class="btn primary block" data-act="addmaint">+ Add maintenance</button>' +
    (names.length ? '<div class="filters"><select id="fAsset" aria-label="Asset"><option value="">All assets</option>' + names.map(n => '<option value="' + esc(n) + '"' + (ui.maintAsset === n ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select></div>' : '');
  if (!db.assets.length) return h + '<div class="card">' + emptyHTML('Add an asset first, then record its servicing and repairs here.', 'Go to Assets', 'goassets') + '</div>';
  if (!list.length) return h + '<div class="card">' + emptyHTML('No maintenance recorded yet.') + '</div>';
  return h + '<div class="card">' + list.map(m => '<button class="row" data-act="editmaint" data-id="' + m.id + '"><div class="l"><div class="t">' + esc(m.work) + '</div><div class="s">' + esc(m.asset) + ' &middot; ' + esc(fmtDate(m.date)) + (m.odo !== '' && m.odo != null ? ' &middot; ' + esc(fmtNum(m.odo, 1)) + ' km/hrs' : '') + '</div>' + (m.next ? '<div class="s">Next due ' + esc(fmtDate(m.next)) + '</div>' : '') + '</div><div class="r num">' + money(m.cost) + '</div></button>').join('') + '</div>';
}
function gcHTML() {
  const all = gcTotals(() => true), per = gcTotals(inPeriod);
  let h = summaryCards([{ l: 'Km (all time)', v: fmtNum(all.km, 1) }, { l: 'Litres', v: fmtNum(all.litres, 1) }, { l: 'Fuel cost', v: money(all.fuel) }]) +
    '<div class="small muted" style="margin:-4px 0 12px">Purchases all time: ' + money(all.purch) + ' &middot; ' + esc(periodLabel()) + ': ' + fmtNum(per.km, 1) + ' km, ' + money(per.fuel) + ' fuel</div>' +
    '<button class="btn primary block" data-act="addgc">+ Add log entry</button>';
  if (!db.gc.length) return h + '<div class="card">' + emptyHTML('No log entries yet. Record each job with start and end km, fuel and purchases.') + '</div>';
  return h + '<div class="card">' + db.gc.slice().sort(byDateDesc).map(e => {
    const km = (e.startKm !== '' && e.endKm !== '' && e.startKm != null && e.endKm != null) ? gcKm(e) : null;
    return '<button class="row" data-act="editgc" data-id="' + e.id + '"><div class="l"><div class="t">' + esc(e.job || 'Grasscut job') + '</div><div class="s">' + esc(fmtDate(e.date)) + (e.startKm !== '' && e.startKm != null ? ' &middot; ' + fmtNum(e.startKm, 1) + ' to ' + (e.endKm === '' || e.endKm == null ? '?' : fmtNum(e.endKm, 1)) : '') + '</div><div class="s">' + [e.litres !== '' && e.litres != null ? fmtNum(e.litres, 1) + ' L' : '', e.purchases ? esc(e.purchases) + (e.purchaseCost ? ' ' + money(e.purchaseCost) : '') : ''].filter(Boolean).join(' &middot; ') + '</div></div><div class="r num">' + (km == null ? '-' : fmtNum(km, 1) + ' km') + '<small>' + (e.fuelCost !== '' && e.fuelCost != null ? money(e.fuelCost) + ' fuel' : '') + '</small></div></button>';
  }).join('') + '</div>';
}
function moreHTML() {
  const items = [['insurance', '🛡️', 'Insurance', db.insurance.length], ['subs', '🔁', 'Subscriptions', db.subs.length], ['assets', '🧰', 'Assets', db.assets.length], ['maint', '🔧', 'Maintenance', db.maint.length], ['gc', '🚜', 'Grasscut Log', db.gc.length], ['backup', '💾', 'Backup & Export', ''], ['settings', '🔄', 'Sync & settings', db.sync.connected ? 'On' : 'Off']];
  return '<div class="card more">' + items.map(i => '<a href="#/' + i[0] + '"><span class="ic">' + i[1] + '</span><span>' + esc(i[2]) + '</span><span class="c">' + i[3] + ' &#8250;</span></a>').join('') + '</div><p class="small muted">BudTracker &middot; amounts in NZ$ unless an account has its own currency &middot; ' + (syncOn() ? 'saved on this phone and synced privately with Google.' : 'your data is stored on this phone only.') + '</p>';
}
function backupHTML() {
  const total = ['tx', 'accounts', 'insurance', 'subs', 'assets', 'maint', 'gc'].reduce((a, k) => a + db[k].length, 0);
  const canShare = !!(navigator.canShare && navigator.share);
  return '<div class="card"><h2>Export</h2><button class="btn primary block" data-act="xlsx">Download Excel (.xlsx)</button><div class="small muted">Same sheets as your spreadsheet: Transactions, Accounts, Insurance, Subscriptions, Assets, Maintenance, Grasscut Log, plus a Dashboard snapshot.</div></div>' +
    '<div class="card"><h2>Backup &amp; restore</h2><button class="btn block" data-act="json">Download backup (.json)</button>' + (canShare ? '<button class="btn block" data-act="share">Share backup...</button>' : '') +
    '<button class="btn block" data-act="restore">Restore from backup file</button><input id="restoreFile" type="file" accept=".json,application/json" hidden>' +
    '<div class="small muted">' + total + ' records stored. Last backup: ' + (db.lastBackup ? esc(fmtDate(db.lastBackup.slice(0, 10))) : 'never') + '. Photos and PDFs attached to entries are included in the backup file, so it can be large. Restoring replaces everything on this phone, so use it to move to a new phone or copy your data to another phone.</div></div>' +
    '<div class="card"><h2>Danger zone</h2><button class="btn danger block" data-act="wipe">Erase all data on this phone</button></div>';
}

const SCREENS = { home: homeHTML, tx: txHTML, summary: summaryHTML, accounts: accountsHTML, more: moreHTML, insurance: insuranceHTML, subs: subsHTML, assets: assetsHTML, maint: maintHTML, gc: gcHTML, backup: backupHTML, settings: settingsHTML };
function render(keepScroll) {
  const sy = window.scrollY;
  const r = ui.route, sub = SUBROUTES.includes(r), tabOn = sub ? 'more' : r;
  const tab = (id, label) => '<a href="#/' + id + '" class="' + (tabOn === id ? 'on' : '') + '"' + (tabOn === id ? ' aria-current="page"' : '') + '>' + ICONS[id] + '<span>' + label + '</span></a>';
  $('#app').innerHTML = '<header class="hdr">' + (sub ? '<a class="back" href="#/more" aria-label="Back">&#8249;</a>' : '') + '<h1>' + esc(TITLES[r]) + '</h1>' + pillHTML() + '</header><main id="main">' + SCREENS[r]() + '</main>' +
    '<nav class="tabbar" aria-label="Main">' + tab('home', 'Home') + tab('tx', 'Activity') + '<button class="add" data-act="add" aria-label="Add income or expense">+ Add</button>' + tab('summary', 'Summary') + tab('accounts', 'Accounts') + tab('more', 'More') + '</nav>';
  updatePill();
  if (keepScroll !== false) window.scrollTo(0, sy);
}
function route() {
  if ((location.hash || '').startsWith('#setup=')) {
    handleSetupIfPresent();
    ui.route = 'home'; render(false); window.scrollTo(0, 0);
    return;
  }
  const h = (location.hash || '#/home').replace(/^#\/?/, '');
  ui.route = ROUTES.includes(h) ? h : 'home'; render(false); window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);

/* ---------- events ---------- */
const find = (list, id) => list.find(x => x.id === id);
document.addEventListener('click', async e => {
  const a = e.target.closest('[data-act]');
  if (!a) { const sec = e.target.closest('[data-sec]'); if (sec && ui.route === 'home') { ui.txf = { section: sec.dataset.sec === 'Other / no section' ? '' : sec.dataset.sec, type: '', q: '', limit: 100 }; ui.txp = Object.assign({}, ui.period); location.hash = '#/tx'; } return; }
  if (a.closest('.sheet')) return;
  const id = a.dataset.id;
  switch (a.dataset.act) {
    case 'add': txForm(null); break;
    case 'pmode': (a.dataset.scope === 'tx' ? ui.txp : ui.period).mode = a.dataset.v; ui.txf.limit = 100; render(); break;
    case 'pprev': shiftPeriod(-1, a.dataset.scope === 'tx' ? ui.txp : ui.period); ui.txf.limit = 100; render(); break;
    case 'pnext': shiftPeriod(1, a.dataset.scope === 'tx' ? ui.txp : ui.period); ui.txf.limit = 100; render(); break;
    case 'ttab': ui.txf.type = a.dataset.v; ui.txf.limit = 100; $('#txlist').innerHTML = txListHTML(); break;
    case 'theme': setTheme(a.dataset.v); break;
    case 'edittx': txForm(find(db.tx, id)); break;
    case 'moretx': ui.txf.limit += 100; $('#txlist').innerHTML = txListHTML(); break;
    case 'addacc': accountForm(null); break;
    case 'editacc': accountForm(find(db.accounts, id)); break;
    case 'addins': insuranceForm(null); break;
    case 'editins': insuranceForm(find(db.insurance, id)); break;
    case 'addsub': subForm(null); break;
    case 'editsub': subForm(find(db.subs, id)); break;
    case 'togsub': { const s = find(db.subs, id); if (s) { s.active = s.active === false; touch('subs', s); save(); render(); } break; }
    case 'addasset': assetForm(null); break;
    case 'editasset': assetForm(find(db.assets, id)); break;
    case 'goassets': location.hash = '#/assets'; break;
    case 'addmaint': maintForm(null); break;
    case 'editmaint': maintForm(find(db.maint, id)); break;
    case 'addgc': gcForm(null); break;
    case 'editgc': gcForm(find(db.gc, id)); break;
    case 'saverates': {
      const man = Object.assign({}, db.prefs.manualRates || {}); let bad = '';
      foreignCurs().forEach(c => { const el = $('#mr_' + c); if (!el) return; const t = el.value.trim(); if (t === '') { delete man[c]; return; } const v = parseNum(t); if (!isFinite(v) || v <= 0) bad = c; else man[c] = v; });
      if (bad) { toast('Enter a rate above 0 for ' + bad); break; }
      db.prefs.manualRates = man; save(); toast('Exchange rates saved'); render(); break;
    }
    case 'refreshrates': { const ok = await refreshRates(true); toast(ok ? 'Exchange rates updated' : (navigator.onLine ? 'Could not get rates - using the saved ones' : 'You are offline - using the saved rates')); if (!modal && !isTyping()) render(); break; }
    case 'xlsx': exportXlsx(); break;
    case 'sconnect': connectSync(); break;
    case 'ssync': if (!navigator.onLine) toast('You are offline - changes will sync when back online'); syncNow(); break;
    case 'sdisc': if (await confirmBox('Stop syncing on this phone? Your data stays on this phone and in Google.', 'Stop syncing')) { db.sync.connected = false; persist(); updatePill(); render(); } break;
    case 'json': downloadJSON(); break;
    case 'share': shareJSON(); break;
    case 'restore': $('#restoreFile').click(); break;
    case 'wipe':
      if (await confirmBox('Erase ALL data on this phone? Download a backup first. This cannot be undone.', 'Erase everything')) {
        if (await confirmBox('Really erase everything? This also disconnects sync on this phone. Data already in Google stays there.', 'Yes, erase')) { db = blank(); persist(); updatePill(); toast('All data erased'); render(); }
      }
      break;
  }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'fQ') { ui.txf.q = t.value; ui.txf.limit = 100; $('#txlist').innerHTML = txListHTML(); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'fSec') { ui.txf.section = t.value; ui.txf.limit = 100; $('#txlist').innerHTML = txListHTML(); }
  else if (t.id === 'fAsset') { ui.maintAsset = t.value; render(); }
  else if (t.id === 'restoreFile' && t.files && t.files[0]) restoreFile(t.files[0], t);
});

/* ---------- backup / export ---------- */
function stamp() { return today(); }
function download(blob, name) {
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 4000);
}
async function backupObj() {
  const files = {};
  for (const t of db.tx) for (const id of attIds(t)) {
    if (files[id]) continue;
    const blob = await idbGet(id).catch(() => null);
    if (blob) files[id] = { mime: blob.type || '', data: await blobToB64(blob) };
  }
  return { app: 'pere-finance', version: 3, exported: new Date().toISOString(), note: 'Photos and PDFs attached to entries are inside this file (files). Restoring puts them back on the phone.', data: Object.assign({}, db, { sync: undefined, tomb: undefined }), files };
}
function markBackup() { db.lastBackup = new Date().toISOString(); persist(); if (ui.route === 'backup') render(); }
async function downloadJSON() {
  let o; try { o = await backupObj(); } catch (e) { toast('Could not read the attached files for the backup'); return; }
  download(new Blob([JSON.stringify(o, null, 1)], { type: 'application/json' }), 'BudTracker_Backup_' + stamp() + '.json'); markBackup();
  const n = Object.keys(o.files).length; toast('Backup downloaded' + (n ? ' with ' + n + ' attached file' + (n === 1 ? '' : 's') : ''));
}
async function shareJSON() {
  try {
    const f = new File([JSON.stringify(await backupObj(), null, 1)], 'BudTracker_Backup_' + stamp() + '.json', { type: 'application/json' });
    if (navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: 'BudTracker backup' }); markBackup(); } else toast('Sharing files is not supported here - use Download');
  } catch (err) { if (err && err.name !== 'AbortError') toast('Could not share - use Download instead'); }
}
function restoreFile(file, input) {
  const rd = new FileReader();
  rd.onload = async () => {
    let obj; try { obj = JSON.parse(rd.result); } catch (e) { toast('That file is not a valid backup'); input.value = ''; return; }
    const data = obj && obj.app === 'pere-finance' && obj.data ? obj.data : null;
    if (!data || !Array.isArray(data.tx)) { toast('That is not a BudTracker backup'); input.value = ''; return; }
    const nd = normalize(data), files = obj.files && typeof obj.files === 'object' ? obj.files : {}, fids = Object.keys(files).filter(k => files[k] && typeof files[k].data === 'string');
    const n = ['tx', 'accounts', 'insurance', 'subs', 'assets', 'maint', 'gc'].reduce((a, k) => a + nd[k].length, 0);
    if (await confirmBox('Replace everything on this phone with this backup (' + n + ' records' + (fids.length ? ', ' + fids.length + ' attached file' + (fids.length === 1 ? '' : 's') : '') + (obj.exported ? ', saved ' + obj.exported.slice(0, 10) : '') + ')?', 'Restore')) {
      try { for (const id of fids) await idbPut(id, b64ToBlob(files[id].data, files[id].mime)); } catch (e) { toast('Could not restore the attached files - nothing was changed'); input.value = ''; return; }
      const keepSync = db.sync, keepTomb = db.tomb; db = nd; db.sync = keepSync; db.tomb = keepTomb; db.sync.since = 0; markAllDirty(); save(); toast('Backup restored'); render();
    }
    input.value = '';
  };
  rd.onerror = () => toast('Could not read that file');
  rd.readAsText(file);
}
let xlsxPromise;
function loadXLSX() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  if (xlsxPromise) return xlsxPromise;
  xlsxPromise = new Promise((res, rej) => {
    const s = document.createElement('script'); const inl = document.getElementById('xlsx-inline');
    if (inl) { s.textContent = inl.textContent; document.head.appendChild(s); window.XLSX ? res(window.XLSX) : rej(new Error('xlsx')); return; }
    s.src = 'vendor/xlsx.mini.min.js'; s.onload = () => res(window.XLSX); s.onerror = () => { xlsxPromise = null; rej(new Error('xlsx')); }; document.head.appendChild(s);
  });
  return xlsxPromise;
}
function serial(s) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? (Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86400000 : null; }
async function exportXlsx() {
  let X; try { X = await loadXLSX(); } catch (e) { toast('Excel export needs the app files - open the app once while online'); return; }
  const D = s => { const v = serial(s); return v == null ? null : { t: 'n', v, z: 'dd-mmm-yyyy' }; };
  const M = v => (v === '' || v == null ? null : { t: 'n', v: num(+v), z: '#,##0.00' });
  const N = v => (v === '' || v == null ? null : { t: 'n', v: num(+v) });
  const S = v => (v === '' || v == null ? null : { t: 's', v: String(v) });
  const F = (f, v, money) => (typeof v === 'number' ? { t: 'n', f, v, z: money ? '#,##0.00' : undefined } : { t: 's', f, v: v == null ? '' : v });
  const wb = X.utils.book_new();
  const add = (name, title, note, headers, rows, widths, side) => {
    const ws = X.utils.aoa_to_sheet([[title], [note], [], headers].concat(rows));
    ws['!cols'] = widths.map(w => ({ wch: w }));
    (side || []).forEach(s => X.utils.sheet_add_aoa(ws, s.rows, { origin: s.at }));
    X.utils.book_append_sheet(wb, ws, name);
    return ws;
  };
  const txs = db.tx.slice().sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const TL = Math.max(504, txs.length + 4);
  const st = sectionTotals(inPeriod), acc = accountStats(), ins = insTotals(), sub = subTotals(), gcp = gcTotals(inPeriod);
  /* Dashboard snapshot */
  const dash = [['BUDTRACKER'], ['Snapshot exported ' + today() + ' from the BudTracker app (values, NZ$)'], [], ['Period', periodLabel()], [], ['Section', 'Income', 'Expenses', 'Net']];
  st.rows.concat([st.total]).forEach(r => dash.push([r.name, M(r.inc), M(r.exp), M(r.net)]));
  dash.push([], ['OTHER TOTALS']);
  [['Insurance spent this period', spentCat('Insurance')], ['Subscriptions spent this period', spentCat('Subscriptions')], ['Insurance - monthly equivalent', ins.monthly], ['Insurance - yearly equivalent', ins.yearly], ['Subscriptions - monthly equivalent (active)', sub.monthly], ['Subscriptions - yearly equivalent (active)', sub.yearly], ['Total of all account balances', acc.total], ['Total asset value (current estimate)', r2(sum(db.assets, a => a.value))]].forEach(r => dash.push([r[0], M(r2(r[1]))]));
  dash.push(['Grasscut kilometres this period', N(r2(gcp.km))], ['Grasscut fuel cost this period', M(gcp.fuel)]);
  const dws = X.utils.aoa_to_sheet(dash); dws['!cols'] = [{ wch: 42 }, { wch: 16 }, { wch: 16 }, { wch: 16 }]; X.utils.book_append_sheet(wb, dws, 'Dashboard');
  /* Transactions */
  add('Transactions', 'Transactions', 'Exported from the BudTracker app. Amounts are positive, in the account currency (see Currency); Type says Income or Expense.', ['Date', 'Section', 'Type', 'Category', 'Description', 'Amount', 'Account', 'Notes', 'Receipt', 'Currency', 'Amount (NZ$)'],
    txs.map(t => [D(t.date), S(t.section), S(t.type), S(t.category), S(t.description), M(t.amount), S(t.account), S(t.notes), S(t.receiptUrl || (t.receiptId ? 'Photo on phone' : '')), S(curOfName(t.account)), M(r2(txNZD(t)))]), [12, 20, 10, 22, 30, 12, 18, 30, 40, 10, 14]);
  /* Accounts */
  const AL = 4 + Math.max(acc.list.length, 1);
  const tr = (col) => `Transactions!$${col}$5:$${col}$${TL}`;
  add('Accounts', 'Accounts', 'Money in, money out and current balance are calculated from Transactions.', ['Account name', 'Bank', 'Opening balance', 'Money in', 'Money out', 'Current balance', 'Notes', 'Currency', 'Balance (NZ$)'],
    acc.list.map((a, i) => { const r = i + 5; return [S(a.name), S(a.bank), M(a.opening), F(`IF(A${r}="","",SUMIFS(${tr('F')},${tr('G')},A${r},${tr('C')},"Income"))`, a.inc, 1), F(`IF(A${r}="","",SUMIFS(${tr('F')},${tr('G')},A${r},${tr('C')},"Expense"))`, a.exp, 1), F(`IF(A${r}="","",IF(C${r}="",0,C${r})+D${r}-E${r})`, a.bal, 1), S(a.notes), S(a.cur), M(a.balNZD)]; }),
    [22, 24, 16, 14, 14, 16, 30, 10, 16], [{ at: 'K4', rows: [['TOTALS (NZ$)'], ['All current balances', F(`SUM(I5:I${AL})`, acc.total, 1)], ['All money in', foreignCurs().length ? M(acc.inTotal) : F(`SUM(D5:D${AL})`, acc.inTotal, 1)], ['All money out', foreignCurs().length ? M(acc.outTotal) : F(`SUM(E5:E${AL})`, acc.outTotal, 1)]] }]);
  /* Insurance */
  const IL = 4 + Math.max(db.insurance.length, 1);
  const yf = (c, f, g) => `IF(OR(${g}="",${c}="",${f}=""),"",IF(${f}="Weekly",${c}*52,IF(${f}="Fortnightly",${c}*26,IF(${f}="Monthly",${c}*12,IF(${f}="Quarterly",${c}*4,IF(${f}="Yearly",${c},""))))))`;
  add('Insurance', 'Insurance', 'Yearly and monthly costs are calculated from Premium and Frequency.', ['Policy', 'Insurer', 'Covers', 'Section', 'Premium', 'Frequency', 'Yearly cost', 'Monthly cost', 'Renewal date', 'Notes'],
    db.insurance.map((p, i) => { const r = i + 5, y = yearly(p.premium, p.frequency); return [S(p.policy), S(p.insurer), S(p.covers), S(p.section), M(p.premium), S(p.frequency), F(yf(`E${r}`, `F${r}`, `A${r}`), y, 1), F(`IF(G${r}="","",G${r}/12)`, y / 12, 1), D(p.renewal), S(p.notes)]; }),
    [24, 20, 12, 18, 12, 14, 14, 14, 14, 30], [{ at: 'L4', rows: [['TOTALS'], ['All policies - yearly', F(`SUM(G5:G${IL})`, ins.yearly, 1)], ['All policies - monthly', F(`SUM(H5:H${IL})`, ins.monthly, 1)]] }]);
  /* Subscriptions */
  const SL = 4 + Math.max(db.subs.length, 1);
  add('Subscriptions', 'Subscriptions', 'Monthly and yearly costs are calculated from Cost and Frequency. Totals count Active = Yes only.', ['Service', 'Section', 'Cost', 'Frequency', 'Monthly cost', 'Yearly cost', 'Renewal/next billing date', 'Account', 'Active', 'Notes'],
    db.subs.map((s, i) => { const r = i + 5, y = yearly(s.cost, s.frequency); return [S(s.service), S(s.section), M(s.cost), S(s.frequency), F(`IF(OR(A${r}="",C${r}="",D${r}=""),"",IF(D${r}="Weekly",C${r}*52/12,IF(D${r}="Fortnightly",C${r}*26/12,IF(D${r}="Monthly",C${r},IF(D${r}="Quarterly",C${r}*4/12,IF(D${r}="Yearly",C${r}/12,""))))))`, y / 12, 1), F(yf(`C${r}`, `D${r}`, `A${r}`), y, 1), D(s.renewal), S(s.account), S(s.active === false ? 'No' : 'Yes'), S(s.notes)]; }),
    [24, 18, 12, 14, 14, 14, 24, 18, 8, 30], [{ at: 'K4', rows: [['TOTALS (Active = Yes only)'], ['Monthly', F(`SUMIFS(E5:E${SL},I5:I${SL},"Yes")`, sub.monthly, 1)], ['Yearly', F(`SUMIFS(F5:F${SL},I5:I${SL},"Yes")`, sub.yearly, 1)]] }]);
  /* Assets */
  const AsL = 4 + Math.max(db.assets.length, 1), ML = Math.max(104, db.maint.length + 4);
  add('Assets', 'Assets', 'Maintenance cost is added up from the Maintenance sheet.', ['Asset', 'Type', 'Section', 'Purchase date', 'Purchase price', 'Current est. value', 'Serial/Rego', 'Notes', 'Maintenance cost'],
    db.assets.map((a, i) => { const r = i + 5; return [S(a.name), S(a.type), S(a.section), D(a.purchaseDate), M(a.purchasePrice), M(a.value), S(a.serial), S(a.notes), F(`IF(A${r}="","",SUMIFS(Maintenance!$D$5:$D$${ML},Maintenance!$B$5:$B$${ML},A${r}))`, assetMaint(a.name), 1)]; }),
    [24, 12, 18, 14, 14, 16, 16, 30, 16], [{ at: 'K4', rows: [['TOTALS'], ['Purchase price', F(`SUM(E5:E${AsL})`, r2(sum(db.assets, a => a.purchasePrice)), 1)], ['Current est. value', F(`SUM(F5:F${AsL})`, r2(sum(db.assets, a => a.value)), 1)], ['Maintenance cost', F(`SUM(I5:I${AsL})`, r2(sum(db.assets, a => assetMaint(a.name))), 1)]] }]);
  /* Maintenance */
  add('Maintenance', 'Maintenance', 'Servicing and repairs for the tools and vehicles on the Assets sheet.', ['Date', 'Asset', 'Work done', 'Cost', 'Odometer/Hours', 'Next service due', 'Notes'],
    db.maint.slice().sort((a, b) => (a.date || '').localeCompare(b.date || '')).map(m => [D(m.date), S(m.asset), S(m.work), M(m.cost), N(m.odo), D(m.next), S(m.notes)]), [12, 24, 30, 12, 16, 16, 30],
    [{ at: 'I4', rows: [['TOTALS'], ['All maintenance costs', F(`SUM(D5:D${4 + Math.max(db.maint.length, 1)})`, r2(sum(db.maint, m => m.cost)), 1)]] }]);
  /* Grasscut Log */
  const GL = 4 + Math.max(db.gc.length, 1), gall = gcTotals(() => true);
  add('Grasscut Log', 'Grasscut Log', 'Mileage and fuel tracking only. Money totals come from Transactions.', ['Date', 'Job/Client', 'Start km', 'End km', 'Km', 'Fuel litres', 'Fuel cost', 'Purchases', 'Purchase cost', 'Notes'],
    db.gc.slice().sort((a, b) => (a.date || '').localeCompare(b.date || '')).map((e, i) => { const r = i + 5, hasKm = e.startKm !== '' && e.endKm !== '' && e.startKm != null && e.endKm != null; return [D(e.date), S(e.job), N(e.startKm), N(e.endKm), F(`IF(OR(C${r}="",D${r}=""),"",D${r}-C${r})`, hasKm ? gcKm(e) : '', 0), N(e.litres), M(e.fuelCost), S(e.purchases), M(e.purchaseCost), S(e.notes)]; }),
    [12, 24, 12, 12, 10, 12, 12, 24, 14, 30], [{ at: 'L4', rows: [['ALL-TIME TOTALS'], ['Kilometres', F(`SUM(E5:E${GL})`, gall.km, 0)], ['Fuel litres', F(`SUM(F5:F${GL})`, gall.litres, 0)], ['Fuel cost', F(`SUM(G5:G${GL})`, gall.fuel, 1)], ['Purchase cost', F(`SUM(I5:I${GL})`, gall.purch, 1)]] }]);
  /* Lists */
  const L = [['Sections', 'Types', 'Categories', 'Frequencies', 'Asset types', 'Covers', 'Yes / No']]; const mx = CATEGORIES.length;
  for (let i = 0; i < mx; i++) L.push([SECTIONS[i] || null, TYPES[i] || null, CATEGORIES[i] || null, FREQS[i] || null, ASSET_TYPES[i] || null, COVERS[i] || null, ['Yes', 'No'][i] || null]);
  const lws = X.utils.aoa_to_sheet([['Dropdown lists'], []].concat(L)); lws['!cols'] = Array(7).fill({ wch: 22 }); X.utils.book_append_sheet(wb, lws, 'Lists');
  try {
    const out = X.write(wb, { bookType: 'xlsx', type: 'array' });
    download(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'BudTracker_Tracker_' + stamp() + '.xlsx'); toast('Excel file downloaded');
  } catch (err) { toast('Could not create the Excel file'); }
}

/* ---------- receipts: local photo store (IndexedDB) ---------- */
let idbP;
function idb() {
  if (!idbP) idbP = new Promise((res, rej) => { const r = indexedDB.open('pere-finance', 1); r.onupgradeneeded = () => r.result.createObjectStore('receipts'); r.onsuccess = () => res(r.result); r.onerror = () => { idbP = null; rej(r.error); }; });
  return idbP;
}
function idbReq(mode, fn) { return idb().then(d => new Promise((res, rej) => { const tx = d.transaction('receipts', mode); const q = fn(tx.objectStore('receipts')); tx.oncomplete = () => res(q && q.result); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); })); }
function idbHas(k) { return k ? idbReq('readonly', s => s.count(k)).then(n => n > 0) : Promise.resolve(false); }
function idbGet(k) { return k ? idbReq('readonly', s => s.get(k)) : Promise.resolve(undefined); }
function idbPut(k, v) { return idbReq('readwrite', s => s.put(v, k)); }
function idbDel(k) { return k ? idbReq('readwrite', s => s.delete(k)) : Promise.resolve(); }
async function compressImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not open that photo')); i.src = url; });
    const sc = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * sc)); c.height = Math.max(1, Math.round(img.naturalHeight * sc));
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
    if (!blob) throw new Error('Could not compress photo');
    return blob;
  } finally { URL.revokeObjectURL(url); }
}
/* Shrink big photos (max 2000px, good JPEG quality). If that fails (e.g. a format the browser cannot draw) or makes the file bigger, keep the original bytes. */
async function prepareImage(src) {
  let out; try { out = await compressImage(src); } catch (e) { return { blob: src, converted: false }; }
  if (/jpe?g/i.test(src.type) && out.size >= src.size) return { blob: src, converted: false };
  return { blob: out, converted: true };
}
function blobToB64(blob) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(blob); }); }
function b64ToBlob(b64, mime) { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type: mime || 'image/jpeg' }); }

/* ---------- on-device OCR (Tesseract.js, bundled locally) ---------- */
let ocrWorkerP = null, ocrProgress = null;
function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.appendChild(s); }); }
function getOcr() {
  if (!ocrWorkerP) {
    ocrWorkerP = (async () => {
      if (!window.Tesseract) await loadScript('vendor/tesseract/tesseract.min.js');
      const base = new URL('vendor/tesseract/', location.href).href;
      return window.Tesseract.createWorker('eng', 1, { workerPath: base + 'worker.min.js', corePath: base + 'core', langPath: base + 'lang', workerBlobURL: false, logger: m => { if (ocrProgress) ocrProgress(m); } });
    })().catch(e => { ocrWorkerP = null; throw e; });
  }
  return ocrWorkerP;
}
const MONS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
function ymd(y, m, d) {
  y = +y; m = +m; d = +d; if (y < 100) y += 2000;
  if (!(y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  const dt = new Date(Date.UTC(y, m - 1, d)); return dt.getUTCDate() === d ? y + '-' + pad(m) + '-' + pad(d) : null;
}
const DATE_RES = [
  { re: /\b(\d{1,2})\s?[\/\-.]\s?(\d{1,2})\s?[\/\-.]\s?(\d{4}|\d{2})\b/g, f: m => ymd(m[3], m[2], m[1]) || (+m[2] > 12 ? ymd(m[3], m[1], m[2]) : null) },
  { re: /\b(20\d{2})[\/\-.](\d{1,2})[\/\-.](\d{1,2})\b/g, f: m => ymd(m[1], m[2], m[3]) },
  { re: /\b(\d{1,2})(?:st|nd|rd|th)?[\s\-]*(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?[\s\-,]*(\d{4}|\d{2})\b/gi, f: m => ymd(m[3], MONS[m[2].toLowerCase()], m[1]) },
  { re: /\b(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/gi, f: m => ymd(m[3], MONS[m[1].toLowerCase()], m[2]) }
];
function findDate(text, todayStr) {
  const t = text.replace(/(\d)[Oo]/g, '$10').replace(/[Oo](\d)/g, '0$1');
  const c = [];
  DATE_RES.forEach(d => { d.re.lastIndex = 0; let m; while ((m = d.re.exec(t))) { const v = d.f(m); if (v) c.push({ i: m.index, v }); } });
  c.sort((a, b) => a.i - b.i);
  const lim = todayStr ? (() => { const x = new Date(todayStr + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); })() : '9999';
  const ok = c.find(x => x.v <= lim); return ok ? ok.v : (c[0] ? c[0].v : '');
}
function stripDates(line) { let l = line; DATE_RES.forEach(d => { l = l.replace(new RegExp(d.re.source, 'gi'), ' '); }); return l.replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, ' '); }
function amountsIn(line) {
  const l = stripDates(line).replace(/(\d)\s+([.,])\s*(\d{2})\b/g, '$1$2$3').replace(/[Oo](?=\d)/g, '0').replace(/(?<=\d)[Oo]/g, '0');
  const re = /(?:NZ\$|\$|S(?=\d))?\s?(\d{1,3}(?:,\d{3})+|\d+)[.,](\d{2})(?!\d)/g, out = []; let m;
  while ((m = re.exec(l))) { const v = parseFloat(m[1].replace(/,/g, '') + '.' + m[2]); if (v > 0 && v < 100000) out.push(v); }
  return out;
}
const EXCL = /sub\s*-?\s*t[o0]ta[l1]|\bgst\b|\btax\b|change|cash|discount|saving|\bitems?\b|\bqty\b|rounding|tendered|tip\b/i;
const TOTAL_KEYS = [[/amount\s*due|balance\s*due|total\s*due|to\s*pay|grand\s*t[o0]ta[l1]|total\s*nz|total\s*\(?incl/i, 3], [/t[o0]ta[l1]/i, 2], [/balance|eftpos|\bcard\b|visa|mastercard|amount|paid/i, 1]];
function findTotal(lines) {
  let best = null;
  lines.forEach((ln, i) => {
    const strong = /t[o0]ta[l1]\s*\(?\s*inc/i.test(ln);
    if (EXCL.test(ln) && !strong) return;
    let score = strong ? 3 : 0; TOTAL_KEYS.forEach(([re, s]) => { if (!score && re.test(ln)) score = s; });
    if (!score) return;
    let a = amountsIn(ln); if (!a.length && lines[i + 1] && !EXCL.test(lines[i + 1])) a = amountsIn(lines[i + 1]);
    if (!a.length) return;
    const v = a[a.length - 1];
    if (!best || score > best.s || (score === best.s && v > best.v)) best = { v, s: score };
  });
  if (best) return best.v;
  let mx = 0; lines.forEach(ln => { if (!EXCL.test(ln)) amountsIn(ln).forEach(v => { if (v > mx) mx = v; }); });
  return mx || null;
}
function findMerchant(lines) {
  for (const raw of lines.slice(0, 6)) {
    const ln = raw.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9)]+$/g, '').trim();
    const letters = (ln.match(/[A-Za-z]/g) || []).length;
    if (letters < 3 || letters / Math.max(ln.replace(/\s/g, '').length, 1) < 0.6) continue;
    if (/tax\s*invoice|receipt|invoice|\bgst\b|\bph(one)?\b|\btel\b|www|http|@|welcome|^\d/i.test(ln)) continue;
    return ln === ln.toUpperCase() ? ln.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()) : ln;
  }
  return '';
}
const CAT_KEYS = [
  ['Fuel', /fuel|petrol|diesel|unleaded|gasoline|\b9[158]\b ?oct|\bltrs?\b|litres?|pacific energy|\btoa\b|triad|z energy|mobil|caltex|\bbp\b|pump/i],
  ['Equipment & Tools', /hardware|\btools?\b|bunnings|mitre ?10|drill|blade|trimmer|stihl|husqvarna|chainsaw|mower|spanner|scaffold/i],
  ['Food', /supermarket|foodland|prime foods|grocer|cafe|café|restaurant|bakery|takeaway|kfc|mcdonald|pizza|coffee|\bfood|bread|milk/i],
  ['Phone & Internet', /vodafone|bluesky|internet|top ?-?up|data pack|broadband|mobile|\bphone\b|wifi/i],
  ['Insurance', /insurance|premium|policy/i],
  ['Subscriptions', /subscription|netflix|spotify|adobe|youtube|microsoft 365|google one|membership/i],
  ['Maintenance & Repairs', /repair|mechanic|service|tyre|tire|\bparts\b|oil change|workshop|spark plug|battery/i],
  ['Vehicle', /\brego\b|registration|\bwof\b|warrant of fitness|vehicle|motors/i],
  ['Supplies', /stationery|office|supplies|printing|\bink\b|paper|cable|tape/i],
  ['Household', /kitchen|furniture|homeware|cleaning|laundry|household/i]
];
/* Health/medical insurance maps to a person's health category only when the receipt clearly names one person (Hubby/Alex or Wife); otherwise plain 'Insurance'. */
function refineInsurance(text, cat) {
  if (cat !== 'Insurance' || !/health|medical/i.test(text)) return cat;
  const alex = /\bhubby\b|\balex\b|\bpere\b/i.test(text), wife = /\bwife\b/i.test(text);
  if (alex && !wife) return 'Health Insurance (Hubby)';
  if (wife && !alex) return 'Health Insurance (Wife)';
  return 'Insurance';
}
function suggestCategory(text) {
  let best = null, bestN = 0;
  CAT_KEYS.forEach(([cat, re]) => { const n = (text.match(new RegExp(re.source, 'gi')) || []).length; if (n > bestN) { best = cat; bestN = n; } });
  return refineInsurance(text, best);
}
function parseReceipt(text, todayStr) {
  const lines = String(text || '').split(/\r?\n/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  return { merchant: findMerchant(lines), date: findDate(lines.join('\n'), todayStr || today()), total: findTotal(lines), category: suggestCategory(lines.join('\n')) };
}

/* receipt bar inside the Add/Edit form */
const PDF_ICON = '<svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>';
const sizeText = n => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
function receiptBarHTML() {
  return '<div class="small muted" style="font-weight:700;margin:0 0 5px">Photos &amp; documents</div><div class="rcbar"><button type="button" class="btn rcbtn" id="rcScan">&#128247; Scan</button><button type="button" class="btn rcbtn" id="rcPick">&#128444; Photos</button><button type="button" class="btn rcbtn" id="rcDoc">&#128196; PDF / file</button>' +
    '<input type="file" id="rcCam" accept="image/*" capture="environment" hidden><input type="file" id="rcGal" accept="image/*" multiple hidden><input type="file" id="rcFile" accept="application/pdf,.pdf,image/*" multiple hidden></div>' +
    '<div id="rcStatus" class="small muted" role="status"></div><div id="rcThumb"></div>';
}
function attState(it) {
  if (!syncOn() || it.isNew) return '';
  const e = attErr[it.id];
  if (e === 'big') return 'Over ' + sizeText(SYNC_MAX) + ' - stays on this phone only';
  if (!it.blob) return e === 'gone' ? 'Missing from Google Drive' : (it.fileId ? 'Waiting to download' : 'Waiting for the other phone to upload');
  if (!it.fileId) return e === 'retry' ? 'Will retry syncing' : 'Syncing...';
  return '\u2713 Synced';
}
function attListHTML(rc) {
  if (!rc.items.length) return '<p class="small muted attempty">Nothing attached yet. Photos and PDFs are copied into the app, so they stay even if you delete the originals from your gallery.</p>';
  let first = true;
  return '<div class="atts" id="attList">' + rc.items.map(it => {
    const img = isImg(it.mime), nm = esc(it.name || (img ? 'Photo' : 'Document')); let th, vid = '';
    if (!it.blob) th = '<span class="small muted" style="padding:4px;text-align:center">' + (syncOn() && it.fileId ? 'Waiting to download' : 'Not on this phone') + '</span>';
    else if (img) { th = '<img ' + (first ? 'id="rcImg" ' : '') + 'alt="' + nm + '" src="' + it.url + '">'; if (first) vid = ' id="rcView"'; first = false; }
    else th = '<span class="pdfic">' + PDF_ICON + 'PDF</span>';
    return '<div class="att' + (it.blob ? '' : ' miss') + '"><button type="button" class="thumb"' + vid + ' data-attopen="' + esc(it.id) + '" aria-label="Open ' + nm + '">' + th + '</button><div class="attn">' + nm + (it.size ? '<br>' + sizeText(it.size) : '') + (attState(it) ? '<br><span class="attst" data-st="' + esc(it.id) + '">' + esc(attState(it)) + '</span>' : '') + '</div>' +
      '<button type="button" class="attx" data-attrm="' + esc(it.id) + '" aria-label="Remove ' + nm + '">&#10005;</button></div>';
  }).join('') + '</div>';
}
async function mountReceipt(el, api, rc, t) {
  const live = () => modal && modal.el === el;
  const status = msg => { const s = $('#rcStatus', el); if (s) s.textContent = msg || ''; };
  const showAtts = () => { const h = $('#rcThumb', el); if (h) h.innerHTML = attListHTML(rc); };
  const setBlob = (it, b) => { if (it.url) URL.revokeObjectURL(it.url); it.blob = b; it.mime = b.type || it.mime; it.size = b.size; it.url = URL.createObjectURL(b); };
  showAtts();
  $('#rcScan', el).onclick = () => $('#rcCam', el).click();
  $('#rcPick', el).onclick = () => $('#rcGal', el).click();
  $('#rcDoc', el).onclick = () => $('#rcFile', el).click();
  el.addEventListener('click', e => {
    const rm = e.target.closest('[data-attrm]'), op = e.target.closest('[data-attopen]');
    if (rm) {
      const it = rc.items.find(x => x.id === rm.dataset.attrm); if (!it) return;
      rc.items = rc.items.filter(x => x !== it); if (it.url) URL.revokeObjectURL(it.url); showAtts();
      status('"' + (it.name || 'File') + '" will be removed when you save.');
    } else if (op) {
      const it = rc.items.find(x => x.id === op.dataset.attopen); if (!it) return;
      if (!it.blob) { status('That file is not on this phone (it was added on another device).'); return; }
      if (isImg(it.mime)) openViewer(it.url);
      else if (!window.open(it.url, '_blank')) { const a = document.createElement('a'); a.href = it.url; a.download = it.name || 'document.pdf'; document.body.appendChild(a); a.click(); a.remove(); }
    }
  });
  const runOcr = async it => {
    const run = ++rc.ocrRun; rc.ocrDone = true;
    try {
      status('Reading receipt... (first time can take a little while)');
      ocrProgress = m => { if (run === rc.ocrRun && m && m.status === 'recognizing text') status('Reading receipt... ' + Math.round((m.progress || 0) * 100) + '%'); };
      const w = await getOcr(); const res = await w.recognize(it.blob);
      if (run !== rc.ocrRun || !modal) return;
      const p = parseReceipt(res.data.text, today()); el.dataset.ocrText = res.data.text;
      const found = [];
      api.set('type', 'Expense');
      if (p.total) { api.set('amount', p.total.toFixed(2)); found.push('total ' + money(p.total)); }
      if (p.date) { api.set('date', p.date); found.push('date ' + fmtDate(p.date)); }
      if (p.merchant) { api.set('description', p.merchant); found.push('"' + p.merchant + '"'); }
      if (p.category) { api.set('category', p.category); found.push('category ' + p.category); }
      status(found.length ? 'Found ' + found.join(', ') + '. Please check before saving.' : 'Could not read the receipt clearly. The photo is attached; please type the details.');
    } catch (err) {
      if (run === rc.ocrRun) status('Photo attached, but reading it failed (' + (err && err.message || err) + ').');
    }
  };
  const addFiles = async files => {
    let added = 0, ocrItem = null, warn = '';
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* ignore */ }
    for (const f of files) {
      const nm = f.name || '';
      try {
        const pdf = isPdf(f.type, nm), image = isImg(f.type) || (!f.type && /\.(jpe?g|png|gif|webp|heic|heif|bmp)$/i.test(nm));
        if (!pdf && !image) { warn += ' "' + nm + '" is not a photo or PDF, so it was skipped.'; continue; }
        status('Saving ' + (nm || 'file') + '...');
        const buf = await f.arrayBuffer(); // copy the bytes now, so deleting the original later changes nothing
        let blob, name = nm || (pdf ? 'Document.pdf' : 'Photo.jpg');
        if (pdf) blob = new Blob([buf], { type: 'application/pdf' });
        else {
          const pr = await prepareImage(new Blob([buf], { type: f.type || 'image/jpeg' })); blob = pr.blob;
          if (pr.converted && !/\.jpe?g$/i.test(name)) name = name.replace(/\.[^.]+$/, '') + '.jpg';
        }
        if (!live()) return;
        const it = { id: uid(), name, mime: pdf ? 'application/pdf' : (blob.type || 'image/jpeg'), size: blob.size, blob, url: URL.createObjectURL(blob), isNew: true, added: nowISO() };
        rc.items.push(it); added++; showAtts();
        if (blob.size > SYNC_MAX) warn += ' "' + name + '" is ' + sizeText(blob.size) + ' - attached, but files over ' + sizeText(SYNC_MAX) + ' are not synced to your other phones.';
        if (!pdf && !ocrItem) ocrItem = it;
      } catch (err) { warn += ' Could not add "' + (nm || 'file') + '" (' + (err && err.message || err) + ').'; }
    }
    if (!live()) return;
    const amt = $('#f_amount', el);
    if (ocrItem && !rc.ocrDone && amt && !amt.value.trim()) { if (warn) status(warn.trim()); await runOcr(ocrItem); return; }
    status((added ? 'Added ' + added + ' file' + (added === 1 ? '' : 's') + '. Tap Save to keep ' + (added === 1 ? 'it' : 'them') + ' with this entry.' : '') + warn);
  };
  ['rcCam', 'rcGal', 'rcFile'].forEach(id => $('#' + id, el).addEventListener('change', ev => { const fs = Array.from(ev.target.files || []); ev.target.value = ''; if (fs.length) addFiles(fs); }));
  modal.attRefresh = async () => {
    if (!live() || !t) return;
    const cur = db.tx.find(x => x.id === t.id); if (!cur) return;
    for (const it of rc.items.slice()) {
      if (it.isNew) continue;
      const a = attsOf(cur).find(x => x.id === it.id); if (a) { it.fileId = a.fileId || ''; it.driveUrl = a.driveUrl || ''; }
      if (!it.blob) { const b = await idbGet(it.id).catch(() => null); if (!live()) return; if (b && rc.items.includes(it)) setBlob(it, b); }
    }
    if (live()) showAtts();
  };
  if (t) {
    for (const it of rc.items.slice()) {
      if (it.blob) continue;
      const b = await idbGet(it.id).catch(() => null);
      if (!live()) return; if (b && rc.items.includes(it)) setBlob(it, b);
    }
    if (!live()) return;
    showAtts();
    if (rc.items.some(i => !i.blob) && syncOn()) { status('Some files are still on their way from Google Drive.'); scheduleSync(100); }
  }
}
let viewerEl = null;
function openViewer(url) {
  if (!url) return; closeViewer();
  viewerEl = document.createElement('div'); viewerEl.className = 'viewer'; viewerEl.innerHTML = '<img alt="Photo, full size" src="' + url + '"><button class="back viewer-x" aria-label="Close">&#10005;</button>';
  viewerEl.addEventListener('click', closeViewer); document.body.appendChild(viewerEl);
}
function closeViewer() { if (viewerEl) { viewerEl.remove(); viewerEl = null; } }

/* ---------- Google sync ---------- */
let syncing = false, syncAgain = false, syncTimer = null, syncState = '';
function syncOn() { return !!(db.sync && db.sync.connected && db.sync.url && db.sync.key); }
function pendingCount() { return Object.values(db.sync.dirty || {}).reduce((a, o) => a + Object.keys(o).length, 0) + attStats.up + attStats.down; }
function scheduleSync(ms) { if (!syncOn()) return; clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, ms == null ? 1200 : ms); }
async function api(body, timeoutMs) {
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), timeoutMs || 45000);
  try {
    const r = await fetch(db.sync.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ key: db.sync.key }, body)), redirect: 'follow', signal: ctl.signal });
    if (!r.ok) throw new Error('server error ' + r.status);
    let j; try { j = await r.json(); } catch (e) { throw new Error('unexpected reply - check the Web app URL'); }
    if (!j.ok) throw new Error(j.error === 'bad key' ? 'the sync key is wrong' : (j.error || 'sync failed'));
    return j;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('timed out');
    if (e instanceof TypeError) throw new Error(navigator.onLine ? 'could not reach Google - check the Web app URL' : 'offline');
    throw e;
  } finally { clearTimeout(tm); }
}
function applyRemote(coll, r) {
  if (!r || typeof r.id !== 'string' || typeof r.updatedAt !== 'string') return false;
  const live = db[coll].find(x => x.id === r.id), tomb = (db.tomb[coll] || {})[r.id];
  const localAt = live ? (live.updatedAt || '') : (tomb ? tomb.updatedAt : '');
  if (localAt && localAt >= r.updatedAt) return false;
  if (db.sync.dirty[coll]) delete db.sync.dirty[coll][r.id];
  if (r.deleted) {
    if (live) { db[coll] = db[coll].filter(x => x !== live); attIds(live).forEach(id => idbDel(id).catch(() => {})); }
    (db.tomb[coll] = db.tomb[coll] || {})[r.id] = { updatedAt: r.updatedAt, receiptFileId: r.receiptFileId || '' };
  } else {
    const rec = Object.assign({}, r); delete rec.deleted;
    const oldAtts = live ? attsOf(live).slice() : [];
    if (live) {
      if (coll === 'tx' && live.receiptId && rec.receiptFileId && rec.receiptFileId === live.receiptFileId) { // keep local photo link
        const rid = rec.receiptId; rec.receiptId = live.receiptId;
        if (rid && rid !== rec.receiptId && Array.isArray(rec.attachments)) rec.attachments = rec.attachments.map(x => (x && x.id === rid ? Object.assign({}, x, { id: rec.receiptId }) : x));
      }
      Object.keys(live).forEach(k => { delete live[k]; }); Object.assign(live, rec);
    } else db[coll].push(rec);
    if (coll === 'tx') {
      migrateTx(live || rec);
      const keepIds = new Set(attIds(live || rec)); // removed on another phone: drop our copy (only files that were already in Drive)
      oldAtts.filter(a => a.fileId && !keepIds.has(a.id)).forEach(a => idbDel(a.id).catch(() => {}));
    }
    if (db.tomb[coll]) delete db.tomb[coll][r.id];
  }
  return true;
}
const isNet = e => /offline|could not reach|timed out/.test(String(e && e.message || e));
/* Every attachment goes to the Drive folder through the existing putReceipt call (one request per file, safe up to SYNC_MAX). The Drive file id is stored on the attachment, so it travels in the synced record. */
async function uploadAttachments() {
  let stop = false, left = 0;
  for (const t of db.tx.slice()) {
    for (const a of attsOf(t).slice()) {
      if (a.fileId) continue;
      const blob = await idbGet(a.id).catch(() => null); if (!blob) continue;
      if (blob.size > SYNC_MAX) { attErr[a.id] = 'big'; continue; }
      if (stop) { left++; continue; }
      try {
        const j = await api({ action: 'putReceipt', id: a.id, mime: blob.type || a.mime || 'application/octet-stream', data: await blobToB64(blob) }, 60000 + Math.round(blob.size / 40));
        delete attErr[a.id];
        const cur = db.tx.find(x => x.id === t.id), ca = cur && attsOf(cur).find(x => x.id === a.id);
        if (ca) { ca.fileId = j.fileId; ca.driveUrl = j.url || ''; if (cur.receiptId === ca.id) { cur.receiptFileId = j.fileId; cur.receiptUrl = j.url || ''; } touch('tx', cur); persist(); }
      } catch (e) { attErr[a.id] = 'retry'; left++; if (isNet(e)) stop = true; }
    }
  }
  attStats.up = left;
}
/* Files other phones uploaded: download any attachment we do not have yet (a few per sync; failures are retried next sync). */
async function downloadAttachments() {
  let n = 0, left = 0, stop = false;
  for (const t of db.tx.slice()) {
    for (const a of attsOf(t).slice()) {
      if (!a.fileId || attErr[a.id] === 'gone' || await idbHas(a.id).catch(() => false)) continue;
      if (n >= 10 || stop) { left++; continue; }
      try {
        const j = await api({ action: 'getReceipt', fileId: a.fileId }, 120000);
        const blob = b64ToBlob(j.data, j.mime || a.mime); await idbPut(a.id, blob); delete attErr[a.id]; n++;
        const ca = attsOf(db.tx.find(x => x.id === t.id)).find(x => x.id === a.id); if (ca) { ca.size = ca.size || blob.size; if (blob.type) ca.mime = blob.type; persist(); }
      } catch (e) {
        if (/receipt not found|bad file id/.test(String(e && e.message))) attErr[a.id] = 'gone'; else { attErr[a.id] = 'retry'; left++; if (isNet(e)) stop = true; }
      }
    }
  }
  attStats.down = left; return n;
}
async function syncNow() {
  if (!syncOn()) { updatePill(); return; }
  if (syncing) { syncAgain = true; return; }
  if (!navigator.onLine) { syncState = 'offline'; updatePill(); return; }
  syncing = true; syncState = 'syncing'; updatePill();
  try {
    await uploadAttachments();
    const changes = {}, sent = {};
    COLLS.forEach(k => {
      const ids = Object.keys(db.sync.dirty[k] || {}); if (!ids.length) return;
      changes[k] = []; sent[k] = {};
      ids.forEach(id => {
        const live = db[k].find(x => x.id === id), tomb = (db.tomb[k] || {})[id];
        if (live) { if (!live.updatedAt) live.updatedAt = OLDEST; changes[k].push(live); sent[k][id] = live.updatedAt; }
        else if (tomb) { changes[k].push({ id, deleted: true, updatedAt: tomb.updatedAt, receiptFileId: tomb.receiptFileId || '' }); sent[k][id] = tomb.updatedAt; }
        else delete db.sync.dirty[k][id];
      });
    });
    const res = await api({ action: 'sync', since: db.sync.since || 0, changes: JSON.parse(JSON.stringify(changes)) });
    COLLS.forEach(k => Object.keys(sent[k] || {}).forEach(id => {
      const live = db[k].find(x => x.id === id), tomb = (db.tomb[k] || {})[id];
      const at = live ? live.updatedAt : tomb ? tomb.updatedAt : null;
      if (at === sent[k][id] && db.sync.dirty[k]) delete db.sync.dirty[k][id];
    }));
    let applied = 0;
    COLLS.forEach(k => (res.changes && res.changes[k] || []).forEach(r => { if (applyRemote(k, r)) applied++; }));
    db.sync.since = res.rev; db.sync.lastOk = nowISO(); db.sync.lastErr = ''; syncState = 'ok';
    persist();
    if (applied) refreshView();
    const got = await downloadAttachments(); if (got) { refreshView(); if (attStats.down > 0) syncAgain = true; }
  } catch (e) {
    db.sync.lastErr = String(e && e.message || e); syncState = navigator.onLine ? 'error' : 'offline'; persist();
  } finally {
    syncing = false; updatePill(); if (ui.route === 'settings' && !isTyping()) render();
    if (modal && modal.attRefresh) modal.attRefresh().catch(() => {});
    if (syncAgain) { syncAgain = false; scheduleSync(300); }
  }
}
function isTyping() { const a = document.activeElement; return !!(a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.closest('#app')); }
function refreshView() { if (isTyping()) return; if (ui.route === 'tx') { const l = $('#txlist'); if (l) { l.innerHTML = txListHTML(); return; } } render(); }
function pillInfo() {
  if (!syncOn()) return null;
  const n = pendingCount();
  if (syncState === 'syncing') return { c: 'busy', t: 'Syncing...' };
  if (!navigator.onLine || syncState === 'offline') return { c: 'warn', t: 'Offline' + (n ? ' \u00b7 ' + n + ' waiting' : '') };
  if (syncState === 'error') return { c: 'bad', t: 'Sync problem' };
  if (n) return { c: 'busy', t: n + ' to sync' };
  return { c: 'good', t: 'Synced \u2713' };
}
function pillHTML() { return '<a href="#/settings" id="syncPill" class="pill" aria-live="polite"></a>'; }
function updatePill() {
  const p = $('#syncPill'); if (!p) return; const i = pillInfo();
  if (!i) { p.hidden = true; return; }
  p.hidden = false; p.className = 'pill ' + i.c; p.textContent = i.t;
}
function ago(iso) { if (!iso) return 'never'; const s = Math.round((Date.now() - Date.parse(iso)) / 1000); if (s < 60) return 'just now'; if (s < 3600) return Math.round(s / 60) + ' min ago'; if (s < 86400) return Math.round(s / 3600) + ' h ago'; return fmtDate(iso.slice(0, 10)); }
function ratesCardHTML() {
  const f = foreignCurs();
  let h = '<div class="card" id="ratesCard"><h2>Currencies &amp; exchange rates</h2>';
  if (!f.length) return h + '<p class="small muted" style="margin:0">All your accounts are in NZ$. To use another currency (for example an Australian account in AUD), open Accounts, tap an account and choose its Currency. Its exchange rate will appear here.</p></div>';
  h += '<p class="small muted" style="margin-top:0">Rates are fetched free when you are online (open.er-api.com, backup frankfurter.dev) and saved on this device, so the app still works offline. To use your own rate instead, type it below (NZ$ for 1 unit) and tap Save. Leave a box empty to use the automatic rate. Your own rates stay on this device.</p>';
  f.forEach(c => {
    const man = db.prefs.manualRates && db.prefs.manualRates[c] ? String(db.prefs.manualRates[c]) : '';
    h += '<div class="field"><label for="mr_' + c + '">' + c + ' → NZD (NZ$ for 1 ' + c + ')</label><input id="mr_' + c + '" type="text" inputmode="decimal" autocomplete="off" placeholder="Automatic" value="' + esc(man) + '"><div class="hint" id="mrh_' + c + '">' + esc(fxLine(c)) + '</div></div>';
  });
  return h + '<button class="btn primary block" data-act="saverates">Save my rates</button><button class="btn block" data-act="refreshrates">Refresh rates now</button><div id="ratesMsg"></div></div>';
}
function settingsHTML() {
  const s = db.sync, on = syncOn(), i = pillInfo();
  const nRc = db.tx.filter(t => t.receiptId || t.receiptFileId).length;
  return themeCardHTML() + '<div class="card"><h2>Sync between phones</h2>' +
    (on ? '<div class="kv"><span>Status</span><b class="st ' + (i ? i.c : '') + '" id="syncState">' + esc(i ? i.t : '') + '</b></div><div class="kv"><span>Last synced</span><b id="syncLast">' + esc(ago(s.lastOk)) + '</b></div><div class="kv"><span>Changes waiting</span><b id="syncPending">' + pendingCount() + '</b></div>' +
      (s.lastErr ? '<div class="err" id="syncErr" style="margin-top:8px">Last problem: ' + esc(s.lastErr) + '</div>' : '') +
      '<button class="btn primary block" data-act="ssync" style="margin-top:10px">Sync now</button>'
      : '<p class="small muted" style="margin-top:0">Not connected. Your data stays on this phone only. The easiest way to start syncing is to open the setup link or scan the QR code \u2014 it connects this phone automatically. You can also paste the Web app URL and sync key below.</p>') +
    '<div class="field"><label for="sUrl">Web app URL</label><input id="sUrl" type="url" inputmode="url" autocomplete="off" placeholder="https://script.google.com/macros/s/.../exec" value="' + esc(s.url) + '"></div>' +
    '<div class="field"><label for="sKey">Sync key</label><input id="sKey" type="password" autocomplete="off" placeholder="Paste the key from setup" value="' + esc(s.key) + '"></div>' +
    '<div id="sMsg"></div><button class="btn ' + (on ? '' : 'primary ') + 'block" data-act="sconnect">' + (on ? 'Save and reconnect' : 'Connect and sync') + '</button>' +
    (on ? '<button class="btn danger block" data-act="sdisc">Stop syncing on this phone</button>' : '') + '</div>' +
    ratesCardHTML() +
    '<div class="card"><h2>Photos &amp; documents</h2><div class="kv"><span>Files attached to entries</span><b id="attCount">' + db.tx.reduce((a, t) => a + attsOf(t).length, 0) + '</b></div><div class="kv"><span>Entries with a receipt photo</span><b>' + nRc + '</b></div>' + (on ? '<div class="kv"><span>Waiting to upload to Google Drive</span><b id="attUp">' + attStats.up + '</b></div><div class="kv"><span>Waiting to download from Google Drive</span><b id="attDown">' + attStats.down + '</b></div>' : '') + '<div class="small muted">Photos and PDFs are copied into the app, so deleting the original from your gallery does not remove them. They are included in Backup. When sync is on, every photo and PDF is uploaded to the "Pere Finance Receipts" folder in your Google Drive and downloaded by your other phones automatically. Files over ' + sizeText(SYNC_MAX) + ' are too big to sync and stay on the phone where you added them. Removing a file from an entry removes it from your other phones too; the copy in Drive is kept.</div></div>';
}
function b64urlDecode(s) {
  s = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
  if (s.length % 4) s += '===='.slice(s.length % 4);
  return atob(s);
}
function stripHashToHome() {
  try { history.replaceState(null, '', location.pathname + location.search + '#/home'); }
  catch (e) { location.hash = '#/home'; }
}
/* Setup link: #setup=<base64url of {"url","key"}>. The fragment stays on the phone and is removed at once. */
function parseSetupHash(hash) {
  const h = String(hash || '');
  if (!h.startsWith('#setup=')) return { kind: 'none' };
  let obj;
  try { obj = JSON.parse(b64urlDecode(decodeURIComponent(h.slice(7).replace(/\s/g, '')))); }
  catch (e) { return { kind: 'bad' }; }
  const url = (obj && obj.url || '').trim(), key = (obj && obj.key || '').trim();
  if (!/^https?:\/\/\S+$/.test(url) || key.length < 16) return { kind: 'bad' };
  return { kind: 'ok', url, key };
}
function handleSetupIfPresent() {
  const parsed = parseSetupHash(location.hash);
  if (parsed.kind === 'none') return false;
  stripHashToHome();
  if (parsed.kind !== 'ok') { toast('That setup link is not valid'); return true; }
  connectWith(parsed.url, parsed.key, 'Connected - syncing automatically');
  return true;
}
async function connectWith(url, key, toastMsg) {
  url = (url || '').trim(); key = (key || '').trim();
  const msg = h => { const el = $('#sMsg'); if (el) el.innerHTML = h; };
  if (!/^https?:\/\/\S+$/.test(url)) return msg('<div class="err">Paste the Web app URL (it starts with https://script.google.com/).</div>');
  if (key.length < 16) return msg('<div class="err">Paste the sync key from setup.</div>');
  msg('<div class="preview">Connecting...</div>');
  db.sync.url = url; db.sync.key = key; persist();
  try {
    if (navigator.onLine) await api({ action: 'ping' }, 30000);
    db.sync.connected = true; db.sync.since = 0; db.sync.lastErr = ''; markAllDirty(); persist();
    toast(toastMsg || 'Connected - syncing automatically'); render(); syncNow();
  } catch (e) {
    persist();
    toast('Could not connect: ' + (e.message || e));
    msg('<div class="err" id="connErr">Could not connect: ' + esc(e.message || e) + '</div>');
  }
}
async function connectSync() {
  const url = (($('#sUrl') && $('#sUrl').value) || '').trim(), key = (($('#sKey') && $('#sKey').value) || '').trim();
  return connectWith(url, key, 'Connected - syncing automatically');
}

/* ---------- boot ---------- */
window.__pf = { get db() { return db; }, ui, money, sectionTotals, accountStats, rateInfo, toNZD, acctCur, spentCat, refreshRates, get fx() { return fx; },  syncNow: () => syncNow(), parseReceipt, idbGet, get syncing() { return syncing; } };
const fromSetup = handleSetupIfPresent();
route();
updatePill();
if (syncOn() && !fromSetup) setTimeout(syncNow, 300);
setTimeout(() => refreshRates(false), 600);
setInterval(() => { if (document.visibilityState === 'visible') { if (syncOn()) syncNow(); if (ui.route === 'settings' && !isTyping()) render(); } }, 45000);
window.addEventListener('online', () => { updatePill(); syncNow(); refreshRates(false); });
window.addEventListener('offline', () => { if (syncOn()) syncState = 'offline'; updatePill(); });
function syncOnForeground() { if (syncOn()) syncNow(); refreshRates(false); }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncOnForeground(); });
window.addEventListener('focus', syncOnForeground, true);
window.addEventListener('pageshow', syncOnForeground, true);
document.addEventListener('focusin', syncOnForeground, true);
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => { /* offline support unavailable */ }); });
  // When an updated app version takes over, reload once so the new version (e.g. new name) shows straight away.
  const hadController = !!navigator.serviceWorker.controller; let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return;
    if (document.querySelector('.sheet')) return; // don't interrupt an entry being typed; the next open shows it
    reloaded = true; location.reload();
  });
}
})();
