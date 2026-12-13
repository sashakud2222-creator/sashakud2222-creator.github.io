// UI for the generator. Math lives in shifts.js, HTML in views.js; this file reads the form, saves settings and writes the result.
import { plan, PATTERNS, CREW_IDS, ics, dayOf, MIN_YEAR, MAX_YEAR } from './shifts.js';
import { sheetHtml, factsHtml, todayText } from './views.js';

const form = document.getElementById('tool');
if (form) {
  const el = form.elements, $ = id => document.getElementById(id);
  const KEY = 'shiftwall:v1:' + location.pathname;
  const COLS = [0, 1, 2, 3, 4, 5].map(i => 'col' + i);
  const FIELDS = ['p', 'cyc', 'n', 'step', 'a', 'h', 'me', 'ke', 'kg', 'label', 'ws', 'paper', 'v', 'y', 'm', 'len', ...COLS];
  const SHARE = ['p', 'cyc', 'n', 'step', 'a', 'h', 'me', 'ke', 'kg', 'ws', 'v', 'y', 'm']; // no title, no colors
  const now = new Date(), today = dayOf(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const note = t => { $('note').textContent = t; };
  let last = null;

  const read = () => Object.fromEntries(FIELDS.map(k => [k, el[k].value]));
  const options = (sel, list) => {
    const keep = sel.value;
    sel.replaceChildren(...list.map(([v, l]) => new Option(l, v)));
    if (list.some(([v]) => v === keep)) sel.value = keep;
  };
  // Crew and Kelly group menus depend on the pattern and the Kelly rule.
  const sync = () => {
    const p = el.p.value, custom = p === 'custom', n = custom ? Math.min(Math.max(+el.n.value || 1, 1), 6) : PATTERNS[p].crews.length;
    $('custom').hidden = !custom;
    $('day1').textContent = PATTERNS[p].day1;
    if (el.me.options.length !== n) options(el.me, CREW_IDS.slice(0, n).map(c => [c, c]));
    for (const l of form.querySelectorAll('.col')) l.hidden = +l.dataset.i >= n;
    const ke = +el.ke.value;
    if (el.kg.options.length !== Math.max(ke, 1)) options(el.kg, Array.from({ length: Math.max(ke, 1) }, (_, i) => [String(i + 1), String(i + 1)]));
    el.kg.disabled = !ke;
    form.querySelector('.fm').hidden = el.v.value !== 'month';
  };
  // Untrusted values (storage, link) only ever go through .value of existing controls.
  const set = (k, v) => {
    if (!FIELDS.includes(k) || v === null || v === undefined || typeof v === 'object') return;
    const c = el[k], s = String(v).slice(0, 60);
    if (c instanceof RadioNodeList) { if ([...c].some(r => r.value === s)) c.value = s; }
    else if (c.tagName === 'SELECT') { if ([...c.options].some(o => o.value === s)) c.value = s; }
    else if (c.type === 'color') { if (/^#[0-9a-f]{6}$/i.test(s)) c.value = s; }
    else c.value = s;
  };
  const apply = obj => {
    for (const k of ['p', 'n', 'ke']) set(k, obj[k]);
    sync();
    for (const k of FIELDS) set(k, obj[k]);
  };

  // Black or white text, whichever contrasts more with the crew color.
  const lum = hex => { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(x => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const colors = () => COLS.forEach((k, i) => {
    const L = lum(el[k].value);
    document.documentElement.style.setProperty('--c' + i, el[k].value);
    document.documentElement.style.setProperty('--t' + i, (L + 0.05) / 0.05 >= 1.05 / (L + 0.05) ? '#111' : '#fff');
  });

  const showErr = (name, msg) => {
    const box = $('e-' + name), c = el[name];
    if (!box) return;
    box.hidden = !msg;
    box.textContent = msg || '';
    if (msg) c.setAttribute('aria-invalid', 'true'); else c.removeAttribute('aria-invalid');
  };

  const save = s => { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; } };

  function render() {
    sync();
    const s = read(), pl = plan(s), y = /^\d{4}$/.test(s.y.trim()) ? +s.y : NaN;
    const errs = [...pl.errs];
    if (!(y >= MIN_YEAR && y <= MAX_YEAR)) errs.push(['y', `Enter a year from ${MIN_YEAR} to ${MAX_YEAR}.`]);
    for (const k of ['p', 'cyc', 'n', 'step', 'a', 'h', 'ke', 'kg', 'y']) showErr(k, errs.find(e => e[0] === k)?.[1]);
    $('invalid').hidden = !errs.length;
    $('result').hidden = !!errs.length;
    colors();
    if (!save(s)) note('Could not save your settings in this browser. The calendar still works.');
    if (errs.length) { last = null; return; }
    const v = { view: s.v, y, m: +s.m, ws: +s.ws, paper: s.paper, label: s.label, today };
    last = { pl, v, s };
    $('now').hidden = false;
    $('now').textContent = todayText(pl, today);
    $('facts').innerHTML = factsHtml(pl, v);
    $('sheet').innerHTML = sheetHtml(pl, v);
  }

  const step = dir => {
    const y = +el.y.value;
    if (!Number.isFinite(y)) return;
    if (el.v.value === 'month') {
      const m = +el.m.value + dir;
      el.m.value = String(((m + 11) % 12) + 1);
      el.y.value = String(y + (m < 1 ? -1 : m > 12 ? 1 : 0));
    } else el.y.value = String(y + dir);
    render();
  };

  const track = name => { try { window.goatcounter?.count?.({ path: `event-${name}`, event: true }); } catch { /* analytics is optional */ } };

  // Load: page defaults < saved settings < link parameters.
  let saved = null;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { saved = JSON.parse(raw); if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('bad'); }
  } catch { saved = null; try { localStorage.removeItem(KEY); } catch { /* storage blocked */ } }
  if (saved) apply(saved);
  const q = new URLSearchParams(location.search), fromLink = Object.fromEntries(SHARE.filter(k => q.has(k)).map(k => [k, q.get(k)]));
  if (Object.keys(fromLink).length) apply(fromLink);
  else if (!saved && el.v.value === 'month') { const t = new Date(); el.y.value = String(t.getFullYear()); el.m.value = String(t.getMonth() + 1); }

  form.addEventListener('input', e => {
    if (e.target.name === 'p' && e.target.value !== 'custom') el.h.value = String(PATTERNS[e.target.value].hours);
    if (e.target.name === 'p' && e.target.value === 'custom') el.h.value = '12';
    note('');
    render();
  });
  form.addEventListener('submit', e => { e.preventDefault(); render(); });
  $('prev').addEventListener('click', () => step(-1));
  $('next').addEventListener('click', () => step(1));
  $('print').addEventListener('click', () => { track('print-' + el.v.value); window.print(); });
  $('ics').addEventListener('click', () => {
    if (!last) return;
    const { pl, v, s } = last, n = +s.len, from = v.view === 'month' ? dayOf(v.y, v.m, 1) : dayOf(v.y, 1, 1);
    const to = v.view === 'month' ? dayOf(v.y + n, v.m, 1) : dayOf(v.y + n, 1, 1);
    const text = ics(pl, from, to, { label: s.label, stamp: new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '') });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
    a.download = `crew-${pl.crews[pl.me].id}-shifts-${v.y}${n > 1 ? '-' + (v.y + n - 1) : ''}.ics`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    note(`Downloaded ${(text.match(/BEGIN:VEVENT/g) || []).length} all-day events for crew ${pl.crews[pl.me].id}. Import the file in your calendar app.`);
    track('ics');
  });
  $('link').addEventListener('click', async () => {
    const s = read(), q = new URLSearchParams();
    for (const k of SHARE) if (k !== 'cyc' && k !== 'n' && k !== 'step' || s.p === 'custom') q.set(k, s[k]);
    const url = `${location.origin}${location.pathname}?${q}`;
    try { await navigator.clipboard.writeText(url); note('Link copied. It holds the pattern, day 1, crew, Kelly rule and view, not your title.'); }
    catch { note('Copy this link: ' + url); }
    track('link');
  });
  render();
}
