'use strict';
/* =========================================================
   Pocket — personal expense tracker (no build, no deps)
   Data lives in IndexedDB ('pocket-store' → 'state').
   ========================================================= */

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

const PALETTE = ['#e6ddff', '#ffe8d3', '#ddf1df', '#fce1e7', '#e0efff', '#fff2c9', '#e8e5f7', '#d9f0e9', '#ffd9d0', '#d6f0f7', '#f3e1ff', '#e9f5c8'];
const METHODS = [['upi', 'UPI', '⚡'], ['card', 'Card', '💳'], ['cash', 'Cash', '💵'], ['other', 'Other', '•']];
const DEFAULT_CATS = [['Food & drinks', '🍔'], ['Shopping', '🛍️'], ['Transport', '🚕'], ['Bills', '⚡'], ['Fun', '🎟️'], ['Health', '💊'], ['Groceries', '🥑'], ['Other', '✳️']]
  .map((x, i) => ({ id: 'c' + i, name: x[0], emoji: x[1], color: PALETTE[i] }));
const DEFAULT_SETTINGS = { name: 'Akshdeep Singh', currency: '₹', budget: 0, alertAt: 80, notify: false };
// Ready-made categories offered on the Budgets page.
const SUGGESTED_CATS = [['Rent', '🏠'], ['Subscriptions', '📺'], ['Education', '📚'], ['Travel', '✈️'], ['Fuel', '⛽'], ['Personal care', '💇'], ['Gifts', '🎁'], ['Family', '👪'], ['Investments', '📈'], ['Pets', '🐾']];
// Words in an expense name that point to a category, matched against category names.
// The first category name in each list that exists in the user's categories wins.
const KEYWORDS = [
  [['Groceries'], /\b(blinkit|zepto|instamart|bigbasket|big basket|dmart|d-mart|jiomart|grofers|kirana|grocer\w*|vegetables?|sabzi|fruits?|milk|dairy|reliance fresh|more supermarket|spencers?)\b/i],
  [['Food & drinks', 'Food'], /\b(swiggy|zomato|domino'?s|pizza|kfc|mcdonald'?s|burger|subway|starbucks|cafe|café|coffee|chai|tea|restaurant|dhaba|canteen|mess|lunch|dinner|breakfast|snacks?|juice|bakery|haldiram'?s|biryani|momos?|eatsure|food)\b/i],
  [['Fuel', 'Transport'], /\b(petrol|diesel|fuel|indian ?oil|iocl|hpcl|bpcl|hp petrol|shell)\b/i],
  [['Transport'], /\b(uber|ola|rapido|auto|rickshaw|cab|taxi|metro|bus|train|irctc|railways?|redbus|fastag|toll|parking|blablacar|namma yatri)\b/i],
  [['Travel', 'Transport'], /\b(makemytrip|goibibo|cleartrip|ixigo|indigo|air ?india|vistara|spicejet|akasa|flight|hotel|oyo|airbnb|trip)\b/i],
  [['Subscriptions', 'Fun'], /\b(netflix|spotify|hotstar|disney|prime video|youtube premium|jiocinema|sonyliv|zee5|apple music|icloud|google one|chatgpt|claude|github|notion|subscription)\b/i],
  [['Fun'], /\b(bookmyshow|pvr|inox|movie|cinema|concert|steam|playstation|xbox|game|gaming|bowling|party|club|pub)\b/i],
  [['Bills'], /\b(airtel|jio|vodafone|\bvi\b|bsnl|recharge|postpaid|prepaid|broadband|wifi|wi-fi|electricity|pspcl|bses|tata power|adani|water bill|gas|lpg|indane|bharat gas|dth|tata play|insurance|emi|bill)\b/i],
  [['Rent'], /\b(rent|pg|hostel|landlord|maintenance)\b/i],
  [['Health'], /\b(pharmacy|chemist|medical|medicines?|apollo|medplus|1mg|pharmeasy|netmeds|hospital|clinic|doctor|dentist|lab|diagnostics?|gym|cult\.?fit)\b/i],
  [['Education'], /\b(books?|udemy|coursera|course|tuition|fees|college|school|exam|stationery|xerox|printout)\b/i],
  [['Personal care'], /\b(salon|haircut|barber|spa|nykaa|grooming|cosmetics)\b/i],
  [['Shopping'], /\b(amazon|flipkart|myntra|ajio|meesho|snapdeal|croma|reliance digital|decathlon|ikea|lenskart|clothes|shoes|shopping|mall)\b/i],
  [['Gifts'], /\b(gift|birthday|anniversary)\b/i]
];

const pad = n => String(n).padStart(2, '0');
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
let state = normalize(loadLegacy());
let db = null;
let view = 'home';
let booted = false;      // no view transitions until first data load
let viewMonth = monthKey(new Date());
let period = 'all';
let dayFilter = '';      // yyyy-mm-dd picked on the spending calendar
let calDay = '';         // day opened inside the spending calendar
let donutSel = '';       // category picked on the donut
let yearCat = '';        // category the 12-month chart is filtered to
let demo = null;         // real state while sample data is on screen
let paceData = null;     // numbers behind the hero chart, for scrubbing
let editing = null;       // expense id being edited
let editingCat = null;    // category id being edited
let photoData = '';
let formCat = null, formMethod = '', catColor = PALETTE[0];

/* ---------- helpers ---------- */
function loadLegacy() {
  try { return JSON.parse(localStorage.getItem('pocket-data-v1')); } catch { return null; }
}
function normalize(s) {
  s = s && typeof s === 'object' ? s : {};
  return {
    categories: Array.isArray(s.categories) && s.categories.length ? s.categories : structuredClone(DEFAULT_CATS),
    expenses: Array.isArray(s.expenses) ? s.expenses : [],
    recurring: Array.isArray(s.recurring) ? s.recurring : [],
    alertLog: s.alertLog && typeof s.alertLog === 'object' && !Array.isArray(s.alertLog) ? s.alertLog : {},
    settings: { ...DEFAULT_SETTINGS, ...(s.settings || {}) }
  };
}
function ymd(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function monthKey(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; }
const today = () => ymd(new Date());
function keyToDate(k) { const [y, m] = k.split('-').map(Number); return new Date(y, m - 1, 1); }
function shiftMonth(k, n) { const d = keyToDate(k); d.setMonth(d.getMonth() + n); return monthKey(d); }
function daysIn(k) { const d = keyToDate(k); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); }
const fmtDate = (d, o = { day: 'numeric', month: 'short', year: 'numeric' }) => new Date(d + 'T12:00:00').toLocaleDateString('en-IN', o);
const monthName = (k, o = { month: 'long', year: 'numeric' }) => keyToDate(k).toLocaleDateString('en-IN', o);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cur = () => state.settings.currency || '₹';
function money(n, opts = {}) {
  const v = Number(n) || 0;
  const s = Math.abs(v).toLocaleString('en-IN', { maximumFractionDigits: opts.round ? 0 : 2 });
  return (v < 0 ? '−' : '') + cur() + s;
}
function compact(n) {
  const v = Number(n) || 0;
  if (v >= 1e7) return cur() + (v / 1e7).toFixed(1).replace(/\.0$/, '') + 'Cr';
  if (v >= 1e5) return cur() + (v / 1e5).toFixed(1).replace(/\.0$/, '') + 'L';
  if (v >= 1e3) return cur() + (v / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';
  return cur() + Math.round(v);
}
const sum = arr => arr.reduce((a, e) => a + Number(e.amount), 0);
const inMonth = k => state.expenses.filter(e => e.date.startsWith(k));
const cat = id => state.categories.find(c => c.id === id) || { id: '', name: 'Other', emoji: '✳️', color: '#eeeeee' };
const method = id => METHODS.find(m => m[0] === id);
const icon = (name, cls = 'ic') => `<svg class="${cls}"><use href="#i-${name}"/></svg>`;

/* ---------- auto-categorise ---------- */
// 1) the category last used for the same name, 2) keyword rules, 3) "Other".
function guessCategory(name) {
  const n = String(name || '').trim().toLowerCase();
  if (!n) return null;
  const past = sortExpenses(state.expenses, 'new').find(x => x.name.toLowerCase() === n && state.categories.some(c => c.id === x.category));
  if (past) return past.category;
  const byName = label => state.categories.find(c => c.name.toLowerCase() === label.toLowerCase());
  for (const [labels, re] of KEYWORDS) {
    if (!re.test(n)) continue;
    for (const l of labels) { const c = byName(l); if (c) return c.id; }
  }
  return null;
}
const fallbackCategory = () => (state.categories.find(c => c.name.toLowerCase() === 'other') || state.categories[0])?.id;

// "swiggy 320", "uber 180 yesterday", "₹1,250 shoes card" → expense fields.
function parseQuick(text) {
  let t = ' ' + String(text || '').replace(/\s+/g, ' ') + ' ';
  const re = /(?<=\s)(?:₹|rs\.?|inr)?\s?(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s?(?:₹|rs\.?|rupees?|inr|\/-)?(?=\s)/gi;
  const all = [...t.matchAll(re)];
  if (!all.length) return null;
  const m = all.at(-1);
  const amount = Number(m[1].replace(/,/g, ''));
  t = t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length);
  let date = today();
  if (/\b(yesterday|kal)\b/i.test(t)) { const d = new Date(); d.setDate(d.getDate() - 1); date = ymd(d); }
  t = t.replace(/\b(yesterday|today|aaj|kal)\b/ig, ' ');
  let methodId = '';
  const mm = /\b(upi|gpay|phonepe|paytm|card|credit card|debit card|cash)\b/i.exec(t);
  if (mm) { const w = mm[1].toLowerCase(); methodId = w === 'cash' ? 'cash' : /card/.test(w) ? 'card' : 'upi'; t = t.replace(mm[0], ' '); }
  t = t.replace(/\b(for|on|at|via|by|paid|spent)\b/ig, ' ').replace(/\s+/g, ' ').trim();
  const name = t ? t[0].toUpperCase() + t.slice(1) : '';
  return amount > 0 ? { amount, name, date, method: methodId } : null;
}

// Pastel category colour → stronger colour for charts.
function vivid(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return '#8a7cf0';
  const n = parseInt(m[1], 16);
  let r = (n >> 16) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0;
  const d = max - min;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6; else if (max === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  const dark = document.documentElement.classList.contains('dark');
  return `hsl(${Math.round(h)} ${d ? 72 : 8}% ${dark ? 66 : 58}%)`;
}

/* ---------- storage ---------- */
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('pocket-store', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('data');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function readDB() {
  return new Promise((resolve, reject) => {
    const req = db.transaction('data').objectStore('data').get('state');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function save() {
  if (demo) return true; // sample data is never written
  try {
    if (!db) throw Error('Storage unavailable');
    await new Promise((resolve, reject) => {
      const tx = db.transaction('data', 'readwrite');
      tx.objectStore('data').put(state, 'state');
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    return true;
  } catch {
    toast('Could not save. Check device storage and try again.');
    return false;
  }
}
// Apply a mutation, save, roll back on failure.
async function commit(mutate) {
  if (demo) { toast('This is sample data. Leave the sample to add your own.', { label: 'Leave sample', run: exitDemo }); return false; }
  const before = structuredClone(state);
  mutate();
  if (!(await save())) { state = before; render(); return false; }
  render();
  return true;
}

/* ---------- toast ---------- */
let toastTimer;
function toast(text, action) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(text)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
  if (action) t.querySelector('button').onclick = () => { t.classList.remove('show'); action.run(); };
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), action ? 6000 : 3000);
}

/* ---------- animated numbers ---------- */
function countTo(el, value, fmt = money) {
  const from = Number(el.dataset.v || 0);
  el.dataset.v = value;
  if (reduceMotion.matches || from === value) { el.textContent = fmt(value); return; }
  const start = performance.now(), dur = 750;
  cancelAnimationFrame(el._raf);
  const step = now => {
    const p = Math.min(1, (now - start) / dur), e = 1 - Math.pow(1 - p, 4);
    el.textContent = fmt(from + (value - from) * e);
    if (p < 1) el._raf = requestAnimationFrame(step);
  };
  el._raf = requestAnimationFrame(step);
}

/* ---------- sample data (never saved) ---------- */
function sampleState() {
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const cats = structuredClone(DEFAULT_CATS);
  [3000, 2500, 1500, 0, 1000, 0, 2500, 0].forEach((b, i) => { if (b) cats[i].budget = b; });
  const names = [['Swiggy', 'Zomato', 'Chai', 'Dominos', 'Canteen'], ['Amazon', 'Myntra', 'Flipkart'], ['Uber', 'Rapido', 'Metro card'], ['Airtel recharge', 'Electricity'], ['BookMyShow', 'Steam'], ['Pharmacy'], ['Blinkit', 'Zepto', 'DMart'], ['Gift']];
  const ranges = [[60, 420], [300, 1600], [50, 380], [299, 1100], [149, 650], [90, 450], [120, 850], [200, 700]];
  const now = new Date(), expenses = [];
  for (let m = 5; m >= 0; m--) {
    const d0 = new Date(now.getFullYear(), now.getMonth() - m, 1), k = monthKey(d0);
    const last = m ? daysIn(k) : now.getDate(), n = Math.round((m ? 30 : 32 * last / daysIn(k)) + rnd() * 10);
    for (let i = 0; i < n; i++) {
      const c = Math.min(7, Math.floor(rnd() * rnd() * 8)), [a, b] = ranges[c];
      expenses.push({ id: 's' + m + '_' + i, name: names[c][Math.floor(rnd() * names[c].length)], amount: Math.round(a + rnd() * (b - a)), date: `${k}-${pad(1 + Math.floor(rnd() * last))}`, category: 'c' + c, method: ['upi', 'upi', 'upi', 'card', 'cash'][Math.floor(rnd() * 5)], note: '', photo: '', created: i });
    }
  }
  return normalize({ categories: cats, expenses, recurring: [{ id: 'sr', name: 'Spotify', amount: 119, category: 'c4', method: 'card', day: 24, lastLogged: shiftMonth(monthKey(now), -1) }], settings: { ...state.settings, budget: 14000 } });
}
function enterDemo() { if (demo) return; demo = state; state = sampleState(); viewMonth = monthKey(new Date()); render({ animate: true }); }
function exitDemo() { if (!demo) return; state = demo; demo = null; donutSel = ''; yearCat = ''; calDay = ''; render({ animate: true }); toast('Back to your own data'); }

/* ---------- recurring ---------- */
async function runRecurring() {
  const t = today(), now = t.slice(0, 7);
  let added = 0;
  for (const r of state.recurring) {
    let m = shiftMonth(r.lastLogged, 1);
    while (m <= now) {
      const date = `${m}-${pad(Math.min(r.day, daysIn(m)))}`;
      if (date > t) break;
      state.expenses.push({
        id: uid(), name: r.name, amount: r.amount, date, category: r.category,
        note: r.note || '', photo: '', method: r.method || '', recurringId: r.id, created: Date.now() + added
      });
      r.lastLogged = m; added++;
      m = shiftMonth(m, 1);
    }
  }
  return added && await save() ? `Logged ${added} recurring expense${added > 1 ? 's' : ''}` : '';
}

/* ---------- budget alerts ---------- */
const alertAt = () => Math.min(100, Math.max(50, Number(state.settings.alertAt) || 80));
// One entry per limit (monthly budget + each category budget) for month k.
function budgetAlerts(k = monthKey(new Date())) {
  const at = alertAt() / 100, items = inMonth(k);
  const isNow = k === monthKey(new Date()), dim = daysIn(k), dayNow = isNow ? new Date().getDate() : dim;
  const list = [];
  const add = (scope, name, emoji, color, spent, limit) => {
    if (!(limit > 0)) return;
    const pct = spent / limit;
    const projected = isNow && dayNow >= 5 ? spent / dayNow * dim : spent;
    const level = pct > 1 ? 'over' : pct >= at ? 'near' : isNow && spent > 0 && projected > limit * 1.05 ? 'pace' : '';
    list.push({ scope, name, emoji, color, spent, limit, pct, projected, level, daysLeft: dim - dayNow });
  };
  add('total', 'Monthly budget', '✳', '', sum(items), Number(state.settings.budget) || 0);
  state.categories.forEach(c => add(c.id, c.name, c.emoji, c.color, sum(items.filter(e => e.category === c.id)), Number(c.budget) || 0));
  return list;
}
const LEVEL_RANK = { over: 3, near: 2, pace: 1, '': 0 };
function alertTitle(a) {
  const total = a.scope === 'total';
  if (a.level === 'over') return total ? `You're ${money(a.spent - a.limit, { round: true })} over your monthly budget` : `${a.name} is ${money(a.spent - a.limit, { round: true })} over its limit`;
  if (a.level === 'near') return total ? `You've used ${Math.round(a.pct * 100)}% of your monthly budget` : `${a.name} is at ${Math.round(a.pct * 100)}% of its limit`;
  return total ? 'At this pace you’ll cross your monthly budget' : `${a.name} is on pace to cross its limit`;
}
// Warn once per limit and level each month. Returns a short line for the caller's toast.
async function checkAlerts() {
  const k = monthKey(new Date()), log = state.alertLog;
  const fresh = budgetAlerts(k).filter(a => (a.level === 'near' || a.level === 'over') && !log[`${k}:${a.scope}:${a.level}`]);
  if (!fresh.length) return '';
  fresh.forEach(a => { log[`${k}:${a.scope}:${a.level}`] = Date.now(); if (a.level === 'over') log[`${k}:${a.scope}:near`] ||= Date.now(); });
  const keep = shiftMonth(k, -1);
  Object.keys(log).forEach(key => { if (key.slice(0, 7) < keep) delete log[key]; });
  await save();
  fresh.sort((a, b) => LEVEL_RANK[b.level] - LEVEL_RANK[a.level] || b.pct - a.pct);
  if (state.settings.notify) notify(fresh);
  return 'Heads up: ' + alertTitle(fresh[0]) + (fresh.length > 1 ? ` (+${fresh.length - 1} more)` : '');
}
async function notify(list) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const title = list[0].level === 'over' ? 'Pocket: over your limit' : 'Pocket: close to your limit';
  const opts = { body: list.map(alertTitle).join('\n'), icon: '/icon.svg', badge: '/icon.svg', tag: 'pocket-alert', data: { url: '/#home' } };
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
    if (reg) await reg.showNotification(title, opts); else new Notification(title, opts);
  } catch { /* notifications are best-effort */ }
}
function nextDue(r) {
  const m = shiftMonth(r.lastLogged, 1);
  return `${m}-${pad(Math.min(r.day, daysIn(m)))}`;
}

/* =========================================================
   Rendering
   ========================================================= */
function render(opts = {}) {
  const s = state.settings;
  $('#footName').textContent = s.name ? s.name.split(' ')[0] + '’s' : 'your';
  $('#formCurrency').textContent = cur().trim();
  if (view === 'home') renderHome(opts);
  if (view === 'activity') renderActivity(opts);
  if (view === 'categories') renderCategories(opts);
  if (view === 'settings') renderSettings();
  renderSideCard();
}

function renderSideCard() {
  const k = monthKey(new Date()), spent = sum(inMonth(k)), b = Number(state.settings.budget) || 0;
  const pct = b ? Math.min(100, spent / b * 100) : 0;
  $('#sideCard').innerHTML = `<span class="eyebrow">${esc(monthName(k, { month: 'long' }))}</span><b>${money(spent, { round: true })}</b>
    <span class="muted">${b ? `${Math.round(spent / b * 100)}% of ${money(b, { round: true })} budget` : 'spent so far'}</span>
    ${b ? `<div class="meter ${spent > b ? 'over' : pct >= alertAt() ? 'warn' : ''}"><span style="width:${pct}%"></span></div>` : ''}`;
}

function renderHome(opts) {
  const k = viewMonth, thisMonth = monthKey(new Date()), isNow = k === thisMonth;
  const items = inMonth(k), total = sum(items);
  const dim = daysIn(k), dayNow = isNow ? new Date().getDate() : dim;
  const budget = Number(state.settings.budget) || 0;

  $('#monthLabel').textContent = monthName(k);
  $('#nextMonth').disabled = k >= thisMonth;
  countTo($('#total'), total);

  // vs previous month (same point in month if current)
  const pk = shiftMonth(k, -1);
  const prevItems = inMonth(pk).filter(e => !isNow || Number(e.date.slice(8)) <= dayNow);
  const prev = sum(prevItems);
  const chip = $('#deltaChip');
  if (prev > 0 && total > 0) {
    const d = (total - prev) / prev * 100;
    chip.hidden = false;
    chip.className = 'chip ' + (d > 0 ? 'up' : 'down');
    chip.textContent = `${d > 0 ? '↑' : '↓'} ${Math.abs(Math.round(d))}% vs ${isNow ? 'this point last month' : monthName(pk, { month: 'short' })}`;
  } else chip.hidden = true;

  // budget line
  const meter = $('#budgetMeter');
  if (budget) {
    const left = budget - total, pct = total / budget * 100;
    meter.hidden = false;
    meter.className = 'meter' + (left < 0 ? ' over' : '');
    requestAnimationFrame(() => meter.firstElementChild.style.width = Math.min(100, pct) + '%');
    const daysLeft = dim - dayNow + 1;
    $('#budgetLine').innerHTML = left >= 0
      ? `<b>${money(left, { round: true })}</b> left of ${money(budget, { round: true })}${isNow ? ` · about <b>${money(left / daysLeft, { round: true })}/day</b> for ${daysLeft} day${daysLeft > 1 ? 's' : ''}` : ''}`
      : `<b>${money(-left, { round: true })} over</b> your ${money(budget, { round: true })} budget`;
  } else {
    meter.hidden = true;
    $('#budgetLine').innerHTML = items.length
      ? `${items.length} expense${items.length > 1 ? 's' : ''} · <button class="link" style="color:inherit;text-decoration:underline" data-go="settings">set a monthly budget</button>`
      : 'A fresh page. Add your first expense to start the story.';
  }

  // month-end forecast
  const fc = $('#forecast');
  if (isNow && dayNow >= 5 && total > 0 && dayNow < dim) {
    const proj = total / dayNow * dim, end = fmtDate(`${k}-${pad(dim)}`, { day: 'numeric', month: 'short' });
    const over = budget && proj > budget;
    fc.hidden = false;
    fc.className = 'forecast' + (over ? ' bad' : '');
    fc.innerHTML = `At this pace: about <b>${money(proj, { round: true })}</b> by ${end}${budget ? (over ? `, ${money(proj - budget, { round: true })} over budget` : ', inside your budget') : ''}`;
  } else fc.hidden = true;

  const banner = $('#demoBanner');
  banner.hidden = !demo && state.expenses.length > 0;
  banner.className = 'demo-banner' + (demo ? ' on' : '');
  banner.innerHTML = demo
    ? `<span><b>You're looking at sample data.</b> Nothing here is saved. Try tapping the charts.</span><button class="btn primary" data-demo="off">Back to my data</button>`
    : `<span><b>Nothing logged on this device yet.</b> Pocket keeps data in each browser, so a new link starts empty. Peek at the charts with sample data, or restore a backup from Settings.</span><button class="btn primary" data-demo="on">Show sample data</button>`;

  renderAlertStrip(k);
  renderLimits();
  renderPace(k, items, dim, dayNow, budget, inMonth(pk));
  renderBreakdown(items, total);
  animateCal = !!opts.animate;
  renderCalendar(k, items, isNow ? today() : '');
  renderStats(k, items, total, dayNow, isNow);
  renderUpcoming();
  renderYear();

  const recent = sortExpenses(state.expenses, 'new').slice(0, 6);
  const box = $('#recent');
  box.innerHTML = recent.length ? recent.map(row).join('') : empty('Nothing here yet', 'Your money story starts with one little entry.');
  box.classList.toggle('stagger', !!opts.animate);
}

function renderAlertStrip(k) {
  const box = $('#alertStrip');
  const list = k === monthKey(new Date()) ? budgetAlerts(k).filter(a => a.level).sort((a, b) => LEVEL_RANK[b.level] - LEVEL_RANK[a.level] || b.pct - a.pct) : [];
  box.hidden = !list.length;
  box.innerHTML = list.slice(0, 4).map((a, i) => {
    const left = a.limit - a.spent;
    const sub = a.level === 'over' ? `${money(a.spent, { round: true })} spent of ${money(a.limit, { round: true })}`
      : a.level === 'near' ? `${money(left, { round: true })} left${a.daysLeft ? ` for ${a.daysLeft} day${a.daysLeft > 1 ? 's' : ''}, about ${money(left / a.daysLeft, { round: true })}/day` : ''}`
      : `Heading for about ${money(a.projected, { round: true })} against ${money(a.limit, { round: true })}`;
    return `<button class="alert lv-${a.level}" data-go="categories" style="--i:${i};--p:${Math.min(100, a.pct * 100)}">
      <span class="ring"><span>${esc(a.emoji)}</span></span>
      <span class="alert-text"><b>${esc(alertTitle(a))}</b><small>${sub}</small></span></button>`;
  }).join('') + (list.length > 4 ? `<span class="alert-more">+${list.length - 4} more in Budgets</span>` : '');
}

function renderLimits() {
  const k = monthKey(new Date()), list = budgetAlerts(k);
  const box = $('#limits');
  if (!list.length) {
    box.innerHTML = `<p class="empty-small">Give your month a budget, or put a limit on any category. Pocket warns you at ${alertAt()}% and again if you cross it.</p>
      <button class="btn outline limits-cta" data-go="categories">${icon('plus')}Set a limit</button>`;
    return;
  }
  const dayPct = new Date().getDate() / daysIn(k) * 100;
  list.sort((a, b) => (b.scope === 'total') - (a.scope === 'total') || b.pct - a.pct);
  box.innerHTML = `<div class="limit-list">${list.slice(0, 6).map(a => {
    const pct = Math.round(a.pct * 100), left = a.limit - a.spent;
    const color = a.scope === 'total' ? 'var(--ink)' : vivid(a.color);
    return `<div class="limit lv-${a.level}">
      <div class="limit-top"><span>${esc(a.emoji)} ${esc(a.scope === 'total' ? 'Whole month' : a.name)}</span><b>${pct}%</b></div>
      <div class="limit-bar" style="--c:${color}"><span data-w="${Math.min(100, pct)}"></span><i class="at" style="left:${alertAt()}%" title="Warning at ${alertAt()}%"></i><i class="now" style="left:${dayPct}%" title="Where you'd be at an even pace today"></i></div>
      <small>${left >= 0 ? `${money(left, { round: true })} left of ${money(a.limit, { round: true })}` : `${money(-left, { round: true })} over ${money(a.limit, { round: true })}`}</small>
    </div>`;
  }).join('')}</div>
  <p class="limit-key"><i class="at"></i>warning at ${alertAt()}% <i class="now"></i>even pace for today</p>`;
  requestAnimationFrame(() => requestAnimationFrame(() => box.querySelectorAll('.limit-bar span').forEach(s => s.style.width = s.dataset.w + '%')));
}

let animateCal = false;
function renderCalendar(k, items, todayStr) {
  const dim = daysIn(k), lead = (keyToDate(k).getDay() + 6) % 7; // Monday first
  const daily = Array(dim).fill(0);
  items.forEach(e => { daily[Number(e.date.slice(8)) - 1] += Number(e.amount); });
  const vals = daily.filter(v => v > 0).sort((a, b) => a - b);
  const q = p => vals[Math.floor((vals.length - 1) * p)];
  const cuts = vals.length ? [q(.25), q(.5), q(.8)] : [];
  const lvl = v => !v ? 0 : v <= cuts[0] ? 1 : v <= cuts[1] ? 2 : v <= cuts[2] ? 3 : 4;
  const heads = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(d => `<span class="cal-h">${d}</span>`).join('');
  const blanks = '<span></span>'.repeat(lead);
  const cells = daily.map((v, i) => {
    const d = `${k}-${pad(i + 1)}`, future = todayStr && d > todayStr;
    const label = `${fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' })}: ${v ? money(v, { round: true }) : 'no spending'}`;
    return `<button class="cal-d lv${lvl(v)}${d === todayStr ? ' today' : ''}${d === calDay ? ' sel' : ''}" style="--i:${i}" ${future ? 'disabled' : `data-cal="${d}"`} title="${label}" aria-label="${label}" aria-pressed="${d === calDay}">${i + 1}</button>`;
  }).join('');
  const weekend = daily.reduce((a, v, i) => { const wd = (lead + i) % 7; return wd >= 5 ? a + v : a; }, 0), tot = sum(items);
  if (calDay && !calDay.startsWith(k)) calDay = '';
  let panel;
  if (calDay) {
    const list = sortExpenses(items.filter(e => e.date === calDay), 'high');
    panel = `<div class="cal-panel"><div class="cal-panel-head"><b>${fmtDate(calDay, { weekday: 'short', day: 'numeric', month: 'short' })}</b><strong>${money(sum(list), { round: true })}</strong></div>
      ${list.length ? list.slice(0, 3).map(e => `<div class="cal-item"><span>${esc(cat(e.category).emoji)} ${esc(e.name)}</span><b>${money(e.amount, { round: true })}</b></div>`).join('') + (list.length > 3 ? `<div class="cal-item muted"><span>${list.length - 3} more</span></div>` : '') : '<div class="cal-item muted"><span>A no-spend day ✳</span></div>'}
      ${list.length ? `<button class="link" data-day="${calDay}">Open in Activity ${icon('arrow')}</button>` : ''}</div>`;
  } else panel = `<p class="cal-foot">${tot ? `Weekends took <b>${Math.round(weekend / tot * 100)}%</b> of this month’s spending. Tap a day to see what went where.` : 'Days fill in as you spend.'}</p>`;
  const box = $('#calendar');
  box.innerHTML = `<div class="cal">${heads}${blanks}${cells}</div>${panel}`;
  box.classList.toggle('pop', !!animateCal); animateCal = false;
}

function renderPace(k, items, dim, dayNow, budget, prevItems) {
  const daily = Array(dim).fill(0);
  items.forEach(e => { daily[Number(e.date.slice(8)) - 1] += Number(e.amount); });
  const cum = []; let run = 0;
  for (let i = 0; i < dayNow; i++) { run += daily[i]; cum.push(run); }
  // comparison: budget pace, else last month cumulative
  let cmp = [];
  if (budget) cmp = [[0, 0], [dim, budget]];
  else {
    const pd = Array(daysIn(shiftMonth(k, -1))).fill(0);
    prevItems.forEach(e => { pd[Number(e.date.slice(8)) - 1] += Number(e.amount); });
    let r = 0; cmp = [[0, 0]];
    pd.slice(0, dim).forEach((v, i) => { r += v; cmp.push([i + 1, r]); });
  }
  const max = Math.max(1, run, ...cmp.map(p => p[1])) * 1.08;
  const W = 300, H = 120;
  const x = d => d / dim * W, y = v => H - v / max * H;
  const pts = [[0, 0], ...cum.map((v, i) => [i + 1, v])];
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join('');
  const area = line + `L${x(pts.at(-1)[0]).toFixed(1)},${H}L0,${H}Z`;
  const cmpPath = cmp.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join('');
  const last = pts.at(-1);
  paceData = { k, dim, dayNow, daily, cum, budget, cmp };
  $('#paceChart').innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      <defs><linearGradient id="heroFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#17171a" stop-opacity=".18"/><stop offset="1" stop-color="#17171a" stop-opacity="0"/></linearGradient></defs>
      ${cmp.length > 1 ? `<path class="pace" d="${cmpPath}"/>` : ''}
      <path class="area" d="${area}"/>
      <path class="line" d="${line}" pathLength="1"/>
    </svg>
    <span class="dot" style="left:${x(last[0]) / W * 100}%;top:${y(last[1]) / H * 100}%"></span>
    <span class="scrub" hidden><i></i><b></b></span>`;
  $('#paceChart').dataset.max = max;
  $('#paceLegend').innerHTML = `<span><i></i>Spending, day by day</span>${cmp.length > 1 ? `<span><i class="dash"></i>${budget ? 'Budget pace' : 'Last month'}</span>` : ''}<span class="hint">Drag across the chart to see any day</span>`;
}

function renderBreakdown(items, total) {
  const groups = state.categories.map(c => ({ ...c, total: sum(items.filter(e => e.category === c.id)) }))
    .filter(c => c.total > 0).sort((a, b) => b.total - a.total);
  if (!groups.length) {
    $('#breakdown').innerHTML = '<p class="empty-small">Your spending breakdown shows up here once you add an expense this month.</p>';
    return;
  }
  const r = 42, C = 2 * Math.PI * r;
  let offset = 0;
  if (donutSel && !groups.some(g => g.id === donutSel)) donutSel = '';
  const segs = groups.map(g => {
    const len = g.total / total * C, gap = groups.length > 1 ? Math.min(3, len / 3) : 0;
    const s = `<circle r="${r}" cx="50" cy="50" stroke="${vivid(g.color)}" data-donut="${esc(g.id)}" class="${donutSel && donutSel !== g.id ? 'dim' : ''}${donutSel === g.id ? ' sel' : ''}" stroke-dasharray="0 ${C}" data-len="${Math.max(0.01, len - gap)}" stroke-dashoffset="${-offset}"><title>${esc(g.name)}: ${money(g.total, { round: true })}</title></circle>`;
    offset += len; return s;
  }).join('');
  const pick = groups.find(g => g.id === donutSel) || groups[0];
  const shown = groups.slice(0, 5), rest = groups.slice(5);
  const rows = shown.map(g => `<button type="button" class="legend-row${donutSel === g.id ? ' sel' : ''}${donutSel && donutSel !== g.id ? ' dim' : ''}" data-donut="${esc(g.id)}" aria-pressed="${donutSel === g.id}"><i style="background:${vivid(g.color)}"></i><span>${esc(g.emoji)} ${esc(g.name)}</span><b>${compact(g.total)}</b></button>`).join('')
    + (rest.length ? `<div class="legend-row"><i style="background:var(--line)"></i><span>${rest.length} more</span><b>${compact(sum(rest.map(g => ({ amount: g.total }))))}</b></div>` : '');
  const count = items.filter(e => e.category === pick.id).length;
  $('#breakdown').innerHTML = `<div class="donut"><svg viewBox="0 0 100 100"><circle r="${r}" cx="50" cy="50" stroke="var(--surface-2)"/>${segs}</svg>
    <div class="center"><b>${Math.round(pick.total / total * 100)}%</b><small>${esc(pick.name)}</small>${donutSel ? `<small class="strong">${money(pick.total, { round: true })} · ${count}×</small>` : ''}</div></div><div class="legend">${rows}</div>`;
  const grow = () => $$('#breakdown circle[data-len]').forEach(c => c.setAttribute('stroke-dasharray', `${c.dataset.len} ${C}`));
  reduceMotion.matches ? grow() : requestAnimationFrame(() => requestAnimationFrame(grow));
}

function renderStats(k, items, total, dayNow, isNow) {
  const avg = total / Math.max(1, dayNow);
  const biggest = items.reduce((a, e) => (!a || Number(e.amount) > Number(a.amount) ? e : a), null);
  const byDay = {};
  items.forEach(e => byDay[e.date] = (byDay[e.date] || 0) + Number(e.amount));
  const topDay = Object.entries(byDay).sort((a, b) => b[1] - a[1])[0];
  const noSpend = Array.from({ length: dayNow }, (_, i) => `${k}-${pad(i + 1)}`).filter(d => !byDay[d]).length;
  const methods = {};
  items.forEach(e => { if (e.method) methods[e.method] = (methods[e.method] || 0) + Number(e.amount); });
  const topMethod = Object.entries(methods).sort((a, b) => b[1] - a[1])[0];
  const stat = (label, value, sub) => `<div class="stat"><small>${label}</small><b>${value}</b><span>${sub}</span></div>`;
  $('#stats').innerHTML = [
    stat('Daily average', money(avg, { round: true }), isNow ? `over ${dayNow} day${dayNow > 1 ? 's' : ''}` : 'for the month'),
    stat('Biggest spend', biggest ? money(biggest.amount, { round: true }) : '—', biggest ? esc(biggest.name) : 'nothing yet'),
    stat('No-spend days', String(noSpend), noSpend ? 'nice restraint ✳' : 'every day counted'),
    topMethod ? stat('Mostly paid by', `${method(topMethod[0])?.[2] || ''} ${method(topMethod[0])?.[1] || ''}`, compact(topMethod[1]))
      : stat('Busiest day', topDay ? fmtDate(topDay[0], { day: 'numeric', month: 'short' }) : '—', topDay ? money(topDay[1], { round: true }) : 'nothing yet')
  ].join('');
}

function renderUpcoming() {
  const list = [...state.recurring].sort((a, b) => nextDue(a).localeCompare(nextDue(b)));
  if (!list.length) {
    $('#upcoming').innerHTML = `<p class="empty-small">No recurring expenses yet. Turn on <b>Repeat every month</b> when adding rent, subscriptions or bills.</p>`;
    return;
  }
  const t = new Date(today() + 'T12:00:00');
  $('#upcoming').innerHTML = list.slice(0, 4).map(r => {
    const due = nextDue(r), days = Math.round((new Date(due + 'T12:00:00') - t) / 864e5);
    return `<div class="up-row"><div class="when"><b>${Number(due.slice(8))}</b><small>${fmtDate(due, { month: 'short' })}</small></div>
      <div class="info"><b>${esc(cat(r.category).emoji)} ${esc(r.name)}</b><small>${days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`}</small></div>
      <strong>${money(r.amount, { round: true })}</strong></div>`;
  }).join('') + `<p class="up-total">${money(sum(list), { round: true })} every month across ${list.length} item${list.length > 1 ? 's' : ''}</p>`;
}

function renderYear() {
  const now = new Date(), months = [];
  for (let i = 11; i >= 0; i--) {
    const k = monthKey(new Date(now.getFullYear(), now.getMonth() - i, 1)), items = inMonth(k);
    const parts = {};
    items.forEach(e => { parts[e.category] = (parts[e.category] || 0) + Number(e.amount); });
    months.push({ k, sum: sum(items), parts });
  }
  // colour the 5 biggest categories of the year, group the rest
  const yearly = {};
  months.forEach(m => Object.entries(m.parts).forEach(([c, v]) => { yearly[c] = (yearly[c] || 0) + v; }));
  const top = Object.entries(yearly).sort((a, b) => b[1] - a[1]).slice(0, 5).map(x => x[0]);
  if (yearCat && !yearly[yearCat]) yearCat = '';
  const val = m => yearCat ? (m.parts[yearCat] || 0) : m.sum;
  const max = Math.max(1, ...months.map(val));
  $('#yearTotal').textContent = money(months.reduce((a, m) => a + val(m), 0), { round: true });
  $('#yearFilter').innerHTML = Object.keys(yearly).length > 1 ? [['', 'All']].concat(top.map(c => [c, `${cat(c).emoji} ${cat(c).name}`])).map(([c, l]) => `<button type="button" class="chip-opt" data-year-cat="${esc(c) || 'all'}" aria-pressed="${yearCat === c}">${esc(l)}</button>`).join('') : '';
  const el = $('#yearChart');
  el.innerHTML = months.map((m, i) => {
    const rest = m.sum - top.reduce((a, c) => a + (m.parts[c] || 0), 0);
    const segs = yearCat ? (m.parts[yearCat] ? `<i style="flex:1;background:${vivid(cat(yearCat).color)}"></i>` : '')
      : top.filter(c => m.parts[c]).map(c => `<i style="flex:${m.parts[c]};background:${vivid(cat(c).color)}"></i>`).join('') + (rest > 0 ? `<i style="flex:${rest}" class="rest"></i>` : '');
    m = { ...m, sum: val(m) };
    return `<button class="month-col${m.k === viewMonth ? ' current' : ''}" data-month="${m.k}" style="--i:${i}" title="${monthName(m.k)}: ${money(m.sum)}" aria-label="${monthName(m.k)}: ${money(m.sum)}">
      <span class="tip">${m.sum ? compact(m.sum) : '—'}</span>
      <div class="month-track"><div class="month-bar" data-h="${m.sum ? Math.max(4, m.sum / max * 100) : 0}">${segs}</div></div>
      <span>${monthName(m.k, { month: 'narrow' })}</span></button>`;
  }).join('');
  const sel = months.find(m => m.k === viewMonth);
  if (sel) {
    const v = val(sel), active = months.filter(m => val(m) > 0), avg = active.length > 1 ? active.reduce((a, m) => a + val(m), 0) / active.length : 0;
    const best = Object.entries(sel.parts).sort((a, b) => b[1] - a[1])[0];
    $('#yearDetail').innerHTML = `<b>${monthName(sel.k)}</b> · ${money(v, { round: true })}${avg ? ` · ${v >= avg ? `${Math.round((v / avg - 1) * 100)}% above` : `${Math.round((1 - v / avg) * 100)}% below`} your monthly average` : ''}${!yearCat && best ? ` · most on ${esc(cat(best[0]).name)}` : ''}`;
  }
  $('#yearLegend').hidden = !!yearCat;
  $('#yearLegend').innerHTML = top.map(c => `<span><i style="background:${vivid(cat(c).color)}"></i>${esc(cat(c).name)}</span>`).join('') + (Object.keys(yearly).length > 5 ? '<span><i class="rest"></i>Everything else</span>' : '');
  requestAnimationFrame(() => requestAnimationFrame(() => el.querySelectorAll('.month-bar').forEach(b => b.style.height = b.dataset.h + '%')));
}

function row(e, i = 0) {
  const c = cat(e.category), m = method(e.method);
  return `<div class="tx" data-id="${esc(e.id)}" role="button" tabindex="0" style="--i:${i}">
    <div class="cat-icon" style="background:${c.color}">${esc(c.emoji)}</div>
    <div class="tx-info"><b>${esc(e.name)}</b><small>${esc(c.name)} · ${fmtDate(e.date, { day: 'numeric', month: 'short' })}${m ? ` <span class="pill">${m[1]}</span>` : ''}${e.recurringId ? icon('repeat') : ''}${e.photo ? icon('clip') : ''}</small></div>
    <div class="tx-amount">−${money(e.amount)}</div></div>`;
}
function empty(title, text) {
  return `<div class="empty"><div class="empty-icon">✳</div><b>${title}</b>${text}</div>`;
}
function sortExpenses(list, how) {
  const s = [...list];
  const byDate = (a, b) => b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0);
  if (how === 'old') s.sort((a, b) => -byDate(a, b));
  else if (how === 'high') s.sort((a, b) => b.amount - a.amount);
  else if (how === 'low') s.sort((a, b) => a.amount - b.amount);
  else s.sort(byDate);
  return s;
}
function filteredExpenses() {
  const q = $('#search').value.trim().toLowerCase(), f = $('#filter').value, mf = $('#methodFilter').value;
  const t = today(), thisM = t.slice(0, 7), lastM = shiftMonth(thisM, -1);
  const d90 = new Date(); d90.setDate(d90.getDate() - 89); const from90 = ymd(d90);
  return state.expenses.filter(e => {
    if (dayFilter && e.date !== dayFilter) return false;
    if (period === 'month' && !e.date.startsWith(thisM)) return false;
    if (period === 'last' && !e.date.startsWith(lastM)) return false;
    if (period === '90' && e.date < from90) return false;
    if (f && e.category !== f) return false;
    if (mf && e.method !== mf) return false;
    if (q && !`${e.name} ${e.note || ''} ${cat(e.category).name} ${e.amount}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

function renderActivity(opts) {
  fillSelects();
  const how = $('#sort').value, list = sortExpenses(filteredExpenses(), how);
  const df = $('#dayFilter');
  df.hidden = !dayFilter;
  if (dayFilter) df.innerHTML = `<span>Showing ${fmtDate(dayFilter, { weekday: 'long', day: 'numeric', month: 'long' })}</span><button class="link" data-clear-day="1">${icon('x')}Show all days</button>`;
  $('#activitySummary').innerHTML = `<span>${list.length} expense${list.length === 1 ? '' : 's'}</span><b>${money(sum(list))}</b>`;
  const box = $('#allTransactions');
  if (!list.length) {
    box.innerHTML = `<div class="tx-list">${empty('No expenses found', 'Try a different search, period or filter.')}</div>`;
    return;
  }
  let i = 0;
  if (how === 'new' || how === 'old') {
    const groups = new Map();
    list.forEach(e => { if (!groups.has(e.date)) groups.set(e.date, []); groups.get(e.date).push(e); });
    const t = today(), y = ymd(new Date(Date.now() - 864e5));
    box.innerHTML = [...groups].map(([d, items]) => {
      const label = d === t ? 'Today' : d === y ? 'Yesterday' : fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short', year: d.slice(0, 4) === t.slice(0, 4) ? undefined : 'numeric' });
      return `<div class="day-group" style="--i:${i}"><div class="day-head"><span>${label}</span><b>${money(sum(items))}</b></div>${items.map(e => row(e, i++)).join('')}</div>`;
    }).join('');
  } else {
    box.innerHTML = `<div class="tx-list">${list.map((e, n) => row(e, n)).join('')}</div>`;
  }
  box.classList.toggle('stagger', !!opts.animate);
}

function renderCategories(opts) {
  const k = monthKey(new Date()), items = inMonth(k);
  const budgeted = state.categories.filter(c => Number(c.budget) > 0);
  $('#catSummary').textContent = `${state.categories.length} categories · ${budgeted.length} with a budget · ${monthName(k, { month: 'long' })}`;
  $('#categoryGrid').innerHTML = state.categories.map((c, i) => {
    const spent = sum(items.filter(e => e.category === c.id)), b = Number(c.budget) || 0, count = state.expenses.filter(e => e.category === c.id).length;
    const pct = b ? spent / b * 100 : 0;
    return `<button class="category-card" data-edit-cat="${esc(c.id)}" style="--i:${i}">
      <div class="top-row"><div class="cat-icon" style="background:${c.color}">${esc(c.emoji)}</div><span class="edit-hint">${icon('edit')}</span></div>
      <b>${esc(c.name)}</b>
      <div class="spent">${money(spent, { round: true })}</div>
      <div class="sub">${b ? (spent > b ? `${money(spent - b, { round: true })} over ${money(b, { round: true })}` : `${money(b - spent, { round: true })} left of ${money(b, { round: true })}`) : `this month · ${count} total`}</div>
      ${b ? `<div class="meter ${pct > 100 ? 'over' : pct >= alertAt() ? 'warn' : ''}"><span data-w="${Math.min(100, pct)}" style="background:${vivid(c.color)}"></span></div>` : ''}
    </button>`;
  }).join('') + `<button class="category-card add" id="addCatCard">${icon('plus')} New category</button>`;
  $('#categoryGrid').classList.toggle('stagger', !!opts.animate);
  const have = new Set(state.categories.map(c => c.name.toLowerCase()));
  const ideas = SUGGESTED_CATS.map((x, i) => [x, i]).filter(([x]) => !have.has(x[0].toLowerCase()));
  $('#catSuggest').innerHTML = ideas.length ? `<span class="eyebrow">Add in one tap</span><div class="chips compact">${ideas.map(([x, i]) => `<button type="button" class="chip-opt" data-suggest="${i}">${icon('plus')}${x[1]} ${esc(x[0])}</button>`).join('')}</div>` : '';
  requestAnimationFrame(() => requestAnimationFrame(() => $$('#categoryGrid .meter span').forEach(s => s.style.width = s.dataset.w + '%')));
}

function renderSettings() {
  const f = $('#settingsForm'), s = state.settings;
  if (!f.contains(document.activeElement)) {
    f.elements.name.value = s.name || '';
    f.elements.currency.value = s.currency;
    f.elements.budget.value = s.budget || '';
  }
  syncSegmented($('#themeSeg'), 'theme', localStorage.getItem('pocket-theme') || 'system');
  syncSegmented($('#alertSeg'), 'alert', String(alertAt()));
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  $('#notifyToggle').checked = !!s.notify && perm === 'granted';
  $('#notifyHint').textContent = perm === 'unsupported' ? 'This browser can’t show notifications. On iPhone, add Pocket to your Home Screen first.'
    : perm === 'denied' ? 'Notifications are blocked for Pocket. Allow them in your browser’s site settings.'
    : 'Also show alerts as notifications on this device';
  $('#recurringList').innerHTML = state.recurring.length ? state.recurring.map(r => `<div class="rec-row">
      <div class="cat-icon" style="background:${cat(r.category).color}">${esc(cat(r.category).emoji)}</div>
      <div class="info"><b>${esc(r.name)} · ${money(r.amount)}</b><small>Day ${r.day} of every month · next ${fmtDate(nextDue(r), { day: 'numeric', month: 'short' })}</small></div>
      <button class="btn outline danger" data-stop-rec="${esc(r.id)}">Stop</button></div>`).join('')
    : '<p class="empty-small" style="margin-top:12px">Nothing recurring yet.</p>';
  const photos = state.expenses.filter(e => e.photo).length;
  $('#storageInfo').textContent = `${state.expenses.length} expenses · ${photos} receipt photo${photos === 1 ? '' : 's'} stored on this device.`;
  if (navigator.storage?.estimate) navigator.storage.estimate().then(e => {
    if (e.usage) $('#storageInfo').textContent += ` Using about ${(e.usage / 1048576).toFixed(1)} MB.`;
  });
}

function fillSelects() {
  const opts = state.categories.map(c => `<option value="${esc(c.id)}">${esc(c.emoji)} ${esc(c.name)}</option>`).join('');
  const f = $('#filter'), v = f.value;
  f.innerHTML = '<option value="">All categories</option>' + opts; f.value = v;
  const mf = $('#methodFilter');
  if (mf.options.length === 1) mf.insertAdjacentHTML('beforeend', METHODS.map(m => `<option value="${m[0]}">${m[2]} ${m[1]}</option>`).join(''));
}

/* ---------- segmented control glider ---------- */
function syncSegmented(seg, key, value) {
  let glider = seg.querySelector('.glider');
  if (!glider) { glider = document.createElement('span'); glider.className = 'glider'; seg.prepend(glider); }
  let active = null;
  seg.querySelectorAll('button').forEach(b => {
    const on = b.dataset[key] === value;
    b.setAttribute('aria-checked', on);
    if (on) active = b;
  });
  if (active) requestAnimationFrame(() => {
    glider.style.width = active.offsetWidth + 'px';
    glider.style.transform = `translateX(${active.offsetLeft}px)`;
  });
}

/* =========================================================
   Navigation
   ========================================================= */
const TITLES = {
  home: () => [`Hey, ${esc((state.settings.name || 'there').split(' ')[0])} <span class="wave">✳</span>`, 'A little look at where your money goes.'],
  activity: () => ['Activity', 'Every little expense, all in one place.'],
  categories: () => ['Budgets', 'A place — and a limit — for every kind of spending.'],
  settings: () => ['Settings', 'Make Pocket feel like yours.']
};
function switchView(next, push = true) {
  if (!TITLES[next]) next = 'home';
  const go = () => {
    view = next;
    $$('.view').forEach(v => v.classList.toggle('hidden', v.id !== next + 'View'));
    $$('[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === next));
    const [t, s] = TITLES[next]();
    $('#pageTitle').innerHTML = t;
    $('#pageSubtitle').textContent = s;
    // re-trigger entry animation
    const v = $('#' + next + 'View'); v.style.animation = 'none'; v.offsetHeight; v.style.animation = '';
    render({ animate: true });
    if (next === 'activity') syncSegmented($('#periodSeg'), 'period', period);
  };
  if (push && location.hash !== '#' + next) history.pushState(null, '', '#' + next);
  if (booted && document.startViewTransition && !reduceMotion.matches && view !== next) document.startViewTransition(go);
  else go();
  window.scrollTo({ top: 0, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
}
window.addEventListener('popstate', () => switchView(location.hash.slice(1) || 'home', false));

/* =========================================================
   Dialogs
   ========================================================= */
function openDialog(d) { d.classList.remove('closing'); d.showModal(); }
function closeDialog(d) {
  if (!d.open || d.classList.contains('closing')) return;
  if (reduceMotion.matches) { d.close(); return; }
  d.classList.add('closing');
  const done = () => { d.classList.remove('closing'); d.close(); };
  d.addEventListener('animationend', done, { once: true });
  setTimeout(() => d.open && d.classList.contains('closing') && done(), 400);
}
$$('dialog').forEach(d => {
  d.addEventListener('cancel', e => { e.preventDefault(); closeDialog(d); });
  d.addEventListener('click', e => { if (e.target === d) closeDialog(d); }); // backdrop
});

/* ---------- expense form ---------- */
function renderFormChips() {
  $('#catChips').innerHTML = state.categories.map(c => `<button type="button" class="chip-opt" data-pick-cat="${esc(c.id)}" aria-pressed="${c.id === formCat}">${esc(c.emoji)} ${esc(c.name)}</button>`).join('');
  $('#methodChips').innerHTML = METHODS.map(m => `<button type="button" class="chip-opt" data-pick-method="${m[0]}" aria-pressed="${m[0] === formMethod}">${m[2]} ${m[1]}</button>`).join('');
}
function openForm(e, duplicate = false) {
  editing = e && !duplicate ? e.id : null;
  photoData = e?.photo || '';
  const f = $('#expenseForm');
  f.reset();
  f.elements.name.value = e?.name || '';
  f.elements.amount.value = e?.amount || '';
  f.elements.date.value = duplicate ? today() : (e?.date || today());
  f.elements.note.value = e?.note || '';
  formCat = e?.category && state.categories.some(c => c.id === e.category) ? e.category : state.categories[0]?.id;
  formMethod = e?.method || '';
  renderFormChips();
  $('#repeatRow').hidden = !!editing;
  $('#formTitle').textContent = editing ? 'Edit expense' : duplicate ? 'Add it again' : 'Add an expense';
  $('#nameSuggestions').innerHTML = [...new Set(sortExpenses(state.expenses, 'new').map(x => x.name))].slice(0, 30).map(n => `<option value="${esc(n)}">`).join('');
  preview();
  openDialog($('#expenseDialog'));
  setTimeout(() => {
    $('#catChips [aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    if (matchMedia('(pointer: fine)').matches) f.elements.amount.focus();
  }, 60);
}
function preview() {
  $('#photoPreview').innerHTML = photoData ? `<img src="${photoData}" alt="Receipt preview"><button type="button" id="removePhoto" class="link danger">Remove photo</button>` : '';
}
// Suggest the category last used for a name.
$('#expenseForm').elements.name.addEventListener('change', e => {
  if (editing) return;
  const match = sortExpenses(state.expenses, 'new').find(x => x.name.toLowerCase() === e.target.value.trim().toLowerCase());
  if (match) { formCat = match.category; formMethod = match.method || formMethod; renderFormChips(); return; }
  const g = guessCategory(e.target.value);
  if (g) { formCat = g; renderFormChips(); }
});
$('#photo').addEventListener('change', e => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas'), scale = Math.min(1, 1200 / Math.max(img.width, img.height));
      canvas.width = img.width * scale; canvas.height = img.height * scale;
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      photoData = canvas.toDataURL('image/jpeg', .72);
      preview();
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
});
$('#expenseForm').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  const entry = {
    id: editing || uid(), name: f.elements.name.value.trim(), amount: Number(f.elements.amount.value),
    date: f.elements.date.value, category: formCat, method: formMethod, note: f.elements.note.value.trim(), photo: photoData, created: Date.now()
  };
  if (!entry.name || !entry.category || !(entry.amount > 0) || !entry.date) { toast('Add a name, amount and category'); return; }
  const repeat = !editing && f.elements.repeat.checked;
  const wasEditing = editing;
  const ok = await commit(() => {
    if (wasEditing) {
      const old = state.expenses.find(x => x.id === wasEditing);
      entry.created = old.created; if (old.recurringId) entry.recurringId = old.recurringId;
      state.expenses = state.expenses.map(x => x.id === wasEditing ? entry : x);
    } else {
      if (repeat) {
        const rid = uid();
        state.recurring.push({ id: rid, name: entry.name, amount: entry.amount, category: entry.category, method: entry.method, note: entry.note, day: Number(entry.date.slice(8)), lastLogged: entry.date.slice(0, 7) });
        entry.recurringId = rid;
      }
      state.expenses.push(entry);
    }
  });
  if (!ok) return;
  closeDialog($('#expenseDialog'));
  if (!wasEditing && view === 'home' && !entry.date.startsWith(viewMonth)) { viewMonth = entry.date.slice(0, 7) > monthKey(new Date()) ? monthKey(new Date()) : entry.date.slice(0, 7); render(); }
  const heads = await checkAlerts();
  toast((wasEditing ? 'Expense updated' : repeat ? 'Added, and it will repeat monthly' : 'Expense added') + (heads ? ' · ' + heads : ''));
});

/* ---------- detail ---------- */
function detail(id) {
  const e = state.expenses.find(x => x.id === id);
  if (!e) return;
  const c = cat(e.category), m = method(e.method);
  $('#detailContent').innerHTML = `<div class="grabber"></div>
    <div class="modal-head"><div><span class="eyebrow">Expense details</span><h2>${esc(e.name)}</h2></div>
      <button class="icon-btn" data-close="detailDialog" aria-label="Close">${icon('x')}</button></div>
    <div class="detail-amount">${money(e.amount)}</div>
    <div class="detail-meta"><span class="pill">${esc(c.emoji)} ${esc(c.name)}</span><span class="pill">${fmtDate(e.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span>${m ? `<span class="pill">${m[2]} ${m[1]}</span>` : ''}${e.recurringId ? `<span class="pill">${icon('repeat')} Monthly</span>` : ''}</div>
    ${e.note ? `<p class="detail-note">${esc(e.note)}</p>` : ''}
    ${e.photo ? `<img class="detail-photo" src="${e.photo}" alt="Receipt photo">` : ''}
    <div class="detail-actions">
      <button class="btn outline" data-edit="${esc(e.id)}">${icon('edit')}Edit</button>
      <button class="btn outline" data-dup="${esc(e.id)}">${icon('copy')}Again</button>
      <button class="btn outline danger" data-delete="${esc(e.id)}">${icon('trash')}Delete</button>
    </div>`;
  openDialog($('#detailDialog'));
}

/* ---------- category form ---------- */
function openCatForm(c) {
  editingCat = c?.id || null;
  const f = $('#categoryForm');
  f.reset();
  f.elements.name.value = c?.name || '';
  f.elements.emoji.value = c?.emoji || '✳️';
  f.elements.budget.value = c?.budget || '';
  catColor = c?.color || PALETTE[state.categories.length % PALETTE.length];
  $('#catFormTitle').textContent = c ? 'Edit category' : 'New category';
  $('#deleteCategory').hidden = !c;
  renderSwatches();
  openDialog($('#categoryDialog'));
}
function renderSwatches() {
  $('#swatches').innerHTML = PALETTE.map(p => `<button type="button" class="swatch" data-swatch="${p}" style="background:${p}" aria-label="Colour ${p}" aria-pressed="${p === catColor}"></button>`).join('');
}
$('#categoryForm').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, name = f.elements.name.value.trim();
  if (!name) return;
  if (state.categories.some(c => c.id !== editingCat && c.name.toLowerCase() === name.toLowerCase())) { toast('That category already exists'); return; }
  const data = { name, emoji: f.elements.emoji.value.trim() || '✳️', color: catColor, budget: Math.max(0, Number(f.elements.budget.value) || 0) };
  const id = editingCat;
  if (!await commit(() => {
    if (id) state.categories = state.categories.map(c => c.id === id ? { ...c, ...data } : c);
    else state.categories.push({ id: uid(), ...data });
  })) return;
  closeDialog($('#categoryDialog'));
  const heads = await checkAlerts();
  toast((id ? 'Category updated' : 'Category created') + (heads ? ' · ' + heads : ''));
});
$('#deleteCategory').addEventListener('click', async () => {
  const id = editingCat;
  const n = state.expenses.filter(x => x.category === id).length;
  if (n) { toast(`Move or delete its ${n} expense${n > 1 ? 's' : ''} first`); return; }
  if (state.categories.length === 1) { toast('Keep at least one category'); return; }
  if (state.recurring.some(r => r.category === id)) { toast('A recurring expense uses this category'); return; }
  if (!confirm('Delete this category?')) return;
  if (await commit(() => { state.categories = state.categories.filter(c => c.id !== id); })) {
    closeDialog($('#categoryDialog')); toast('Category deleted');
  }
});

/* =========================================================
   Global events
   ========================================================= */
document.addEventListener('click', async e => {
  const t = e.target.closest('button,[data-id],[data-donut],a[data-view]');
  if (!t) return;
  const d = t.dataset;
  if (t.matches('a[data-view]')) e.preventDefault();
  if (d.view || d.go) dayFilter = '';
  if (d.day) { dayFilter = d.day; period = 'all'; $('#search').value = ''; switchView('activity'); }
  if (d.clearDay) { dayFilter = ''; render({ animate: true }); }
  if (d.alert) {
    const v = Number(d.alert);
    syncSegmented($('#alertSeg'), 'alert', d.alert);
    if (await commit(() => { state.settings.alertAt = v; })) { const heads = await checkAlerts(); toast(`Pocket will warn you at ${v}%` + (heads ? ' · ' + heads : '')); }
  }
  if (d.suggest) {
    const [name, emoji] = SUGGESTED_CATS[Number(d.suggest)] || [];
    if (name && !state.categories.some(c => c.name.toLowerCase() === name.toLowerCase())
      && await commit(() => state.categories.push({ id: uid(), name, emoji, color: PALETTE[state.categories.length % PALETTE.length], budget: 0 }))) toast(`${name} added. Tap it to set a limit.`);
  }
  if (d.view) switchView(d.view);
  if (d.go) {
    switchView(d.go);
    if (d.anchor) setTimeout(() => $('#' + d.anchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350);
  }
  if (d.close) closeDialog($('#' + d.close));
  if (t.id === 'addBtn' || t.id === 'mobileAdd') openForm();
  if (t.id === 'newCategory' || t.id === 'addCatCard') openCatForm();
  if (d.editCat) openCatForm(state.categories.find(c => c.id === d.editCat));
  if (t.id === 'removePhoto') { photoData = ''; $('#photo').value = ''; preview(); }
  if (d.pickCat) { formCat = d.pickCat; $$('[data-pick-cat]').forEach(b => b.setAttribute('aria-pressed', b === t)); }
  if (d.pickMethod) { formMethod = formMethod === d.pickMethod ? '' : d.pickMethod; $$('[data-pick-method]').forEach(b => b.setAttribute('aria-pressed', b.dataset.pickMethod === formMethod)); }
  if (d.swatch) { catColor = d.swatch; $$('[data-swatch]').forEach(b => b.setAttribute('aria-pressed', b === t)); }
  if (d.id) detail(d.id);
  if (d.month) { viewMonth = d.month; render(); }
  if (d.donut) { donutSel = donutSel === d.donut ? '' : d.donut; renderBreakdown(inMonth(viewMonth), sum(inMonth(viewMonth))); }
  if (d.cal) { calDay = calDay === d.cal ? '' : d.cal; renderCalendar(viewMonth, inMonth(viewMonth), viewMonth === monthKey(new Date()) ? today() : ''); }
  if (d.yearCat) { yearCat = d.yearCat === 'all' ? '' : d.yearCat; renderYear(); }
  if (d.demo) d.demo === 'on' ? enterDemo() : exitDemo();
  if (d.period) { period = d.period; syncSegmented($('#periodSeg'), 'period', period); render({ animate: true }); }
  if (d.theme) setTheme(d.theme);
  if (d.edit) { const item = state.expenses.find(x => x.id === d.edit); closeDialog($('#detailDialog')); setTimeout(() => openForm(item), 230); }
  if (d.dup) { const item = state.expenses.find(x => x.id === d.dup); closeDialog($('#detailDialog')); setTimeout(() => openForm(item, true), 230); }
  if (d.delete) {
    const removed = state.expenses.find(x => x.id === d.delete);
    if (!await commit(() => { state.expenses = state.expenses.filter(x => x.id !== d.delete); })) return;
    closeDialog($('#detailDialog'));
    toast('Expense deleted', { label: 'Undo', run: () => commit(() => state.expenses.push(removed)).then(ok => ok && toast('Restored')) });
  }
  if (d.stopRec) {
    const r = state.recurring.find(x => x.id === d.stopRec);
    if (r && confirm(`Stop repeating “${r.name}”? Past entries stay.`)) {
      await commit(() => { state.recurring = state.recurring.filter(x => x.id !== r.id); }) && toast('Recurring expense stopped');
    }
  }
});

/* ---------- drag across the hero chart ---------- */
function scrubAt(clientX) {
  const box = $('#paceChart'), p = paceData, tip = box.querySelector('.scrub');
  if (!p || !tip) return;
  const r = box.getBoundingClientRect();
  const day = Math.max(1, Math.min(p.dayNow, Math.round((clientX - r.left) / r.width * p.dim)));
  const spent = p.cum[day - 1] || 0, max = Number(box.dataset.max) || 1;
  const pace = p.budget ? p.budget * day / p.dim : (p.cmp.find(c => c[0] === day) || [0, null])[1];
  tip.hidden = false;
  tip.style.left = day / p.dim * 100 + '%';
  tip.querySelector('i').style.top = (1 - spent / max) * 100 + '%';
  tip.classList.toggle('flip', day / p.dim > .6);
  tip.querySelector('b').innerHTML = `${fmtDate(`${p.k}-${pad(day)}`, { day: 'numeric', month: 'short' })}<br>${money(spent, { round: true })} so far${p.daily[day - 1] ? `<small>+${money(p.daily[day - 1], { round: true })} that day</small>` : '<small>no spending that day</small>'}${pace != null ? `<small>${p.budget ? 'Budget pace' : 'Last month'}: ${money(pace, { round: true })}</small>` : ''}`;
}
const paceBox = $('#paceChart');
paceBox.addEventListener('pointerdown', e => { paceBox.setPointerCapture?.(e.pointerId); scrubAt(e.clientX); });
paceBox.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.buttons) scrubAt(e.clientX); });
paceBox.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { const s = paceBox.querySelector('.scrub'); if (s) s.hidden = true; } });

$('#prevMonth').addEventListener('click', () => { viewMonth = shiftMonth(viewMonth, -1); render(); });
$('#nextMonth').addEventListener('click', () => { if (viewMonth < monthKey(new Date())) { viewMonth = shiftMonth(viewMonth, 1); render(); } });

document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.tx')) { e.preventDefault(); detail(e.target.dataset.id); return; }
  if (e.target.matches('input,select,textarea') || e.metaKey || e.ctrlKey || e.altKey || $('dialog[open]')) return;
  if (e.key === 'n' || e.key === 'N') { e.preventDefault(); openForm(); }
  if (e.key === '/') { e.preventDefault(); if (view !== 'activity') switchView('activity'); setTimeout(() => $('#search').focus(), 50); }
  if (view === 'home' && e.key === 'ArrowLeft') $('#prevMonth').click();
  if (view === 'home' && e.key === 'ArrowRight') $('#nextMonth').click();
});

let searchTimer;
$('#search').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => render(), 120); });
['#filter', '#methodFilter', '#sort'].forEach(s => $(s).addEventListener('change', () => render({ animate: true })));

$('#settingsForm').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  const ok = await commit(() => {
    state.settings = { ...state.settings, name: f.elements.name.value.trim(), currency: f.elements.currency.value, budget: Math.max(0, Number(f.elements.budget.value) || 0) };
  });
  if (ok) { document.activeElement?.blur(); const heads = await checkAlerts(); toast('Settings saved' + (heads ? ' · ' + heads : '')); }
});

$('#notifyToggle').addEventListener('change', async e => {
  const on = e.target.checked;
  if (on) {
    if (!('Notification' in window)) { e.target.checked = false; toast('This browser can’t show notifications'); return; }
    const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (p !== 'granted') { e.target.checked = false; renderSettings(); toast(p === 'denied' ? 'Notifications are blocked for Pocket in your browser settings' : 'Notifications stay off for now'); return; }
  }
  if (!await commit(() => { state.settings.notify = on; })) return;
  toast(on ? 'Done. Alerts will also show as notifications.' : 'Notifications off. Alerts still show in Pocket.');
});

/* ---------- quick add ---------- */
function quickPreview() {
  const p = parseQuick($('#quickInput').value);
  const g = $('#quickGuess');
  if (!p) { g.textContent = ''; return; }
  const c = cat(guessCategory(p.name) || fallbackCategory());
  g.textContent = `${c.emoji} ${c.name} · ${money(p.amount)}${p.date !== today() ? ' · yesterday' : ''}`;
}
$('#quickInput').addEventListener('input', quickPreview);
$('#quickAdd').addEventListener('submit', async e => {
  e.preventDefault();
  const input = $('#quickInput'), p = parseQuick(input.value);
  if (!p) { toast(input.value.trim() ? 'Add an amount too, like “chai 20”' : 'Type what you spent, like “swiggy 320”'); input.focus(); return; }
  const category = guessCategory(p.name) || fallbackCategory();
  const entry = { id: uid(), name: p.name || cat(category).name, amount: p.amount, date: p.date, category, method: p.method, note: '', photo: '', created: Date.now() };
  if (!await commit(() => state.expenses.push(entry))) return;
  input.value = ''; quickPreview();
  const heads = await checkAlerts();
  toast(`Added ${entry.name}, ${money(entry.amount)} in ${cat(category).name}` + (heads ? ' · ' + heads : ''), { label: 'Edit', run: () => openForm(state.expenses.find(x => x.id === entry.id)) });
});

/* ---------- theme ---------- */
const darkMQ = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const t = localStorage.getItem('pocket-theme') || 'system';
  const dark = t === 'dark' || (t === 'system' && darkMQ.matches);
  document.documentElement.classList.toggle('dark', dark);
  $('#themeColor').content = dark ? '#0e0e11' : '#f4f2ee';
  $('#themeToggle use').setAttribute('href', dark ? '#i-moon' : '#i-sun');
}
function setTheme(t) {
  const go = () => { localStorage.setItem('pocket-theme', t); applyTheme(); render(); };
  if (document.startViewTransition && !reduceMotion.matches) document.startViewTransition(go); else go();
}
$('#themeToggle').addEventListener('click', () => setTheme(document.documentElement.classList.contains('dark') ? 'light' : 'dark'));
darkMQ.addEventListener('change', () => { applyTheme(); render(); });

/* ---------- export / backup ---------- */
function download(name, blob) {
  const a = document.createElement('a'), url = URL.createObjectURL(blob);
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function exportCSV(list, name) {
  const lines = [['Date', 'Name', 'Amount', 'Category', 'Payment method', 'Recurring', 'Note'],
    ...sortExpenses(list, 'old').map(e => [e.date, e.name, e.amount, cat(e.category).name, method(e.method)?.[1] || '', e.recurringId ? 'yes' : '', e.note || ''])];
  const csv = lines.map(r => r.map(v => {
    let s = String(v);
    if (/^[=+\-@]/.test(s)) s = "'" + s; // avoid spreadsheet formula injection
    return '"' + s.replace(/"/g, '""') + '"';
  }).join(',')).join('\n');
  download(name, new Blob(['﻿' + csv], { type: 'text/csv' }));
}
$('#export').addEventListener('click', () => demo ? toast('This is sample data') : exportCSV(filteredExpenses(), 'pocket-expenses.csv'));
$('#exportAll').addEventListener('click', () => demo ? toast('This is sample data') : exportCSV(state.expenses, 'pocket-expenses-all.csv'));
$('#backup').addEventListener('click', () => {
  if (demo) { toast('Leave the sample data first, so the backup has your own expenses.'); return; }
  download('pocket-backup-' + today() + '.json', new Blob([JSON.stringify({ version: 2, ...state }, null, 2)], { type: 'application/json' }));
  toast('Backup downloaded');
});
function validBackup(data) {
  const isStr = v => typeof v === 'string';
  if (!data || (data.version !== 1 && data.version !== 2)) return false;
  if (!Array.isArray(data.categories) || !data.categories.length || !Array.isArray(data.expenses)) return false;
  if (!data.categories.every(c => isStr(c.id) && isStr(c.name) && isStr(c.emoji) && /^#[0-9a-f]{6}$/i.test(c.color) && (c.budget == null || Number.isFinite(c.budget)))) return false;
  const catIds = new Set(data.categories.map(c => c.id));
  if (!data.expenses.every(x => isStr(x.id) && isStr(x.name) && isStr(x.date) && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && Number.isFinite(x.amount) && x.amount > 0 && catIds.has(x.category)
    && (!x.photo || /^data:image\/jpeg;base64,/.test(x.photo)) && (x.method == null || isStr(x.method)))) return false;
  if (data.recurring != null && !(Array.isArray(data.recurring) && data.recurring.every(r => isStr(r.id) && isStr(r.name) && Number.isFinite(r.amount) && r.amount > 0 && catIds.has(r.category) && Number.isInteger(r.day) && r.day >= 1 && r.day <= 31 && /^\d{4}-\d{2}$/.test(r.lastLogged)))) return false;
  if (data.settings != null && (typeof data.settings !== 'object' || (data.settings.name != null && !isStr(data.settings.name)) || (data.settings.currency != null && !isStr(data.settings.currency)) || (data.settings.budget != null && !Number.isFinite(data.settings.budget)))) return false;
  return true;
}
$('#restore').addEventListener('change', async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!validBackup(data)) throw Error('Invalid backup');
    if (!confirm('Restore this backup? It will replace the expenses, categories and settings currently on this device.')) return;
    const settings = data.settings ? { name: data.settings.name, currency: data.settings.currency, budget: data.settings.budget, alertAt: Number.isFinite(data.settings.alertAt) ? data.settings.alertAt : undefined } : state.settings;
    Object.keys(settings).forEach(k => settings[k] === undefined && delete settings[k]);
    if (await commit(() => { state = normalize({ categories: data.categories, expenses: data.expenses, recurring: data.recurring || [], settings }); })) toast('Backup restored');
  } catch {
    toast('Could not restore this backup file.');
  } finally { e.target.value = ''; }
});

/* ---------- PWA ---------- */
let installEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('#installBox').hidden = false; });
$('#installBtn').addEventListener('click', async () => {
  if (!installEvt) return;
  installEvt.prompt();
  await installEvt.userChoice;
  installEvt = null; $('#installBox').hidden = true;
});
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => {});

/* ---------- boot ---------- */
$('#today').textContent = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
applyTheme();
switchView(location.hash.slice(1) || 'home', false);
(async () => {
  try {
    db = await openDB();
    const stored = await readDB();
    if (stored) state = normalize(stored);
    else if (localStorage.getItem('pocket-data-v1')) await save();
    const logged = await runRecurring();
    switchView(view, false);
    const heads = await checkAlerts();
    if (logged || heads) toast([logged, heads].filter(Boolean).join(' · '));
  } catch {
    toast('Storage unavailable in this browser.');
  } finally {
    booted = true;
  }
})();
// Keep things fresh when the app is reopened on a new day.
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !db) return;
  $('#today').textContent = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  const logged = await runRecurring();
  render();
  const heads = await checkAlerts();
  if (logged || heads) toast([logged, heads].filter(Boolean).join(' · '));
});
