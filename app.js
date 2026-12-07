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
const DEFAULT_SETTINGS = { name: 'Akshdeep Singh', currency: '₹', budget: 0 };

const pad = n => String(n).padStart(2, '0');
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
let state = normalize(loadLegacy());
let db = null;
let view = 'home';
let booted = false;      // no view transitions until first data load
let viewMonth = monthKey(new Date());
let period = 'all';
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
  if (added && await save()) toast(`Logged ${added} recurring expense${added > 1 ? 's' : ''}`);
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
    ${b ? `<div class="meter ${spent > b ? 'over' : pct > 85 ? 'warn' : ''}"><span style="width:${pct}%"></span></div>` : ''}`;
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

  renderPace(k, items, dim, dayNow, budget, inMonth(pk));
  renderBreakdown(items, total);
  renderStats(k, items, total, dayNow, isNow);
  renderUpcoming();
  renderYear();

  const recent = sortExpenses(state.expenses, 'new').slice(0, 6);
  const box = $('#recent');
  box.innerHTML = recent.length ? recent.map(row).join('') : empty('Nothing here yet', 'Your money story starts with one little entry.');
  box.classList.toggle('stagger', !!opts.animate);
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
  $('#paceChart').innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      <defs><linearGradient id="heroFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#17171a" stop-opacity=".18"/><stop offset="1" stop-color="#17171a" stop-opacity="0"/></linearGradient></defs>
      ${cmp.length > 1 ? `<path class="pace" d="${cmpPath}"/>` : ''}
      <path class="area" d="${area}"/>
      <path class="line" d="${line}" pathLength="1"/>
    </svg>
    <span class="dot" style="left:${x(last[0]) / W * 100}%;top:${y(last[1]) / H * 100}%"></span>`;
  $('#paceLegend').innerHTML = `<span><i></i>Spending, day by day</span>${cmp.length > 1 ? `<span><i class="dash"></i>${budget ? 'Budget pace' : 'Last month'}</span>` : ''}`;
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
  const segs = groups.map(g => {
    const len = g.total / total * C, gap = groups.length > 1 ? Math.min(3, len / 3) : 0;
    const s = `<circle r="${r}" cx="50" cy="50" stroke="${vivid(g.color)}" stroke-dasharray="${Math.max(0.01, len - gap)} ${C}" stroke-dashoffset="${-offset}"/>`;
    offset += len; return s;
  }).join('');
  const top = groups[0];
  const shown = groups.slice(0, 5), rest = groups.slice(5);
  const rows = shown.map(g => `<div class="legend-row"><i style="background:${vivid(g.color)}"></i><span>${esc(g.emoji)} ${esc(g.name)}</span><b>${compact(g.total)}</b></div>`).join('')
    + (rest.length ? `<div class="legend-row"><i style="background:var(--line)"></i><span>${rest.length} more</span><b>${compact(sum(rest.map(g => ({ amount: g.total }))))}</b></div>` : '');
  $('#breakdown').innerHTML = `<div class="donut"><svg viewBox="0 0 100 100"><circle r="${r}" cx="50" cy="50" stroke="var(--surface-2)"/>${segs}</svg>
    <div class="center"><b>${Math.round(top.total / total * 100)}%</b><small>${esc(top.name)}</small></div></div><div class="legend">${rows}</div>`;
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
    const k = monthKey(new Date(now.getFullYear(), now.getMonth() - i, 1));
    months.push({ k, sum: sum(inMonth(k)) });
  }
  const max = Math.max(1, ...months.map(m => m.sum));
  $('#yearTotal').textContent = money(months.reduce((a, m) => a + m.sum, 0), { round: true });
  const el = $('#yearChart');
  el.innerHTML = months.map((m, i) => `<button class="month-col${m.k === viewMonth ? ' current' : ''}" data-month="${m.k}" style="--i:${i}" title="${monthName(m.k)}: ${money(m.sum)}" aria-label="${monthName(m.k)}: ${money(m.sum)}">
      <span class="tip">${m.sum ? compact(m.sum) : '—'}</span>
      <div class="month-track"><div class="month-bar" data-h="${m.sum ? Math.max(4, m.sum / max * 100) : 0}"></div></div>
      <span>${monthName(m.k, { month: 'narrow' })}</span></button>`).join('');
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
      ${b ? `<div class="meter ${pct > 100 ? 'over' : pct > 85 ? 'warn' : ''}"><span data-w="${Math.min(100, pct)}" style="background:${vivid(c.color)}"></span></div>` : ''}
    </button>`;
  }).join('') + `<button class="category-card add" id="addCatCard">${icon('plus')} New category</button>`;
  $('#categoryGrid').classList.toggle('stagger', !!opts.animate);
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
  const match = sortExpenses(state.expenses, 'new').find(x => x.name.toLowerCase() === e.target.value.trim().toLowerCase());
  if (match && !editing) { formCat = match.category; formMethod = match.method || formMethod; renderFormChips(); }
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
  toast(wasEditing ? 'Expense updated' : repeat ? 'Added — and it will repeat monthly' : 'Expense added');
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
  toast(id ? 'Category updated' : 'Category created');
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
  const t = e.target.closest('button,[data-id],a[data-view]');
  if (!t) return;
  const d = t.dataset;
  if (t.matches('a[data-view]')) e.preventDefault();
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
  if (d.month) { viewMonth = d.month; render(); $('.hero').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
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
  if (ok) { document.activeElement?.blur(); toast('Settings saved'); }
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
$('#export').addEventListener('click', () => exportCSV(filteredExpenses(), 'pocket-expenses.csv'));
$('#exportAll').addEventListener('click', () => exportCSV(state.expenses, 'pocket-expenses-all.csv'));
$('#backup').addEventListener('click', () => {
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
    const settings = data.settings ? { name: data.settings.name, currency: data.settings.currency, budget: data.settings.budget } : state.settings;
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
    await runRecurring();
    switchView(view, false);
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
  await runRecurring();
  render();
});
