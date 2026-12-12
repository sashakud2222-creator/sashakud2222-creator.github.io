import { parseLength, formatLength, formatStock, solve, groupPatterns, UNITS } from './cutlist.js';
import { PRESETS } from './presets.js';

const $ = (s, el = document) => el.querySelector(s);
const form = $('#cl-form'), out = $('#cl-out'), msg = $('#cl-msg'), status = $('#cl-status'), unitSel = $('#unit');
const KEY = 'stickplan:v1:' + form.dataset.page; // everything stays in this browser's localStorage
const noun = form.dataset.noun;
const lists = { parts: $('#parts'), stocks: $('#stocks') };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const plural = (n, w = noun) => `${n} ${w}${n === 1 ? '' : 's'}`;
const money = c => (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
let last = null, dirty = false;

function track(name) { try { window.goatcounter?.count?.({ path: `event-${name}`, event: true }); } catch { /* ignore */ } }

function addRow(kind, vals = []) {
  const li = $('#tpl-' + kind).content.firstElementChild.cloneNode(true);
  li.querySelectorAll('input').forEach((el, i) => { if (vals[i] != null) el.value = vals[i]; });
  lists[kind].append(li);
  return li;
}
function renumber() {
  for (const [kind, ul] of Object.entries(lists)) {
    const name = kind === 'parts' ? 'part' : 'stock';
    [...ul.children].forEach((li, i) => {
      li.setAttribute('aria-label', `${name[0].toUpperCase() + name.slice(1)} ${i + 1}`);
      $('.rm', li).setAttribute('aria-label', `Remove ${name} ${i + 1}`);
    });
  }
  const mode = unitSel.value === 'in' ? 'text' : 'decimal'; // inches need space, / ' " on the keyboard
  form.querySelectorAll('.p-len, .s-len, #kerf, #trim, #keep').forEach(el => { el.inputMode = mode; });
}

const rowVals = kind => [...lists[kind].children].map(li => [...li.querySelectorAll('input')].map(el => el.value));
function read() {
  return { unit: unitSel.value, kerf: $('#kerf').value, trim: $('#trim').value, keep: $('#keep').value, parts: rowVals('parts'), stocks: rowVals('stocks') };
}
function fill(s) {
  unitSel.value = s.unit; unitSel.dataset.prev = s.unit;
  $('#kerf').value = s.kerf ?? ''; $('#trim').value = s.trim ?? '0'; $('#keep').value = s.keep ?? '';
  for (const kind of ['parts', 'stocks']) {
    lists[kind].replaceChildren();
    (s[kind].length ? s[kind] : [[]]).forEach(v => addRow(kind, v));
  }
  renumber();
}
const fromPreset = p => ({ unit: p.unit, kerf: p.kerf, trim: p.trim || '0', keep: p.keep, parts: p.parts.map(r => [r[0], r[1], r[2]]), stocks: p.stocks.map(r => [r[0], r[1] ?? '', r[2] ?? '']) });
function storageWarning(text = 'Browser storage is unavailable. Copy or print your plan before leaving.') {
  $('#save-note').hidden = false;
  $('#save-note').textContent = text;
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ ...read(), solved: !!last, dirty })); }
  catch { storageWarning(); }
}
function edited() {
  if (last) status.textContent = 'The list has changed. Plan the cuts again to update the result.';
  last = null; dirty = true; out.hidden = true; save();
}

// ---- validation: text -> numbers for the solver, with messages tied to fields
function validate() {
  const unit = unitSel.value, errors = [];
  const ex = unit === 'in' ? `23 5/8, 23.625 or 7'6"` : `2440, 2440 mm or 2.4 m`;
  const bad = (el, text) => { errors.push({ el, text }); return null; };
  const len = (el, what, { zero = false } = {}) => {
    const t = el.value.trim();
    if (!t) return zero ? 0 : bad(el, `${what}: enter a length.`);
    const v = parseLength(t, unit);
    if (!Number.isFinite(v)) return bad(el, `${what}: "${t}" is not a length. Try ${ex}.`);
    if (v <= 0 && !zero) return bad(el, `${what}: the length must be more than 0.`);
    return v;
  };
  const int = (el, what, dflt) => {
    const t = el.value.trim();
    if (!t) return dflt;
    const v = Number(t);
    return /^\d+$/.test(t) && v >= 1 && v <= 5000 ? v : bad(el, `${what}: quantity must be a whole number from 1 to 5000${dflt === null ? ', or empty for any number' : ''}.`);
  };
  const parts = [], stocks = [], labels = [];
  [...lists.parts.children].forEach((li, i) => {
    const [l, q, lab] = li.querySelectorAll('input');
    if (!l.value.trim() && !lab.value.trim() && ['', '1'].includes(q.value.trim())) return;
    const v = len(l, `Part ${i + 1}`), n = int(q, `Part ${i + 1}`, 1);
    if (v != null && n != null) { parts.push({ len: v, qty: n }); labels.push(lab.value.trim()); }
  });
  let currency;
  [...lists.stocks.children].forEach((li, i) => {
    const [l, q, pr] = li.querySelectorAll('input');
    if (!l.value.trim() && !q.value.trim() && !pr.value.trim()) return;
    const v = len(l, `Stock ${i + 1}`), n = int(q, `Stock ${i + 1}`, null);
    let price = null;
    const pt = pr.value.trim();
    if (pt) {
      const m = /^[$€£]?\s*(\d+(?:[.,]\d{1,2})?)$/.exec(pt);
      if (m) {
        price = Math.round(parseFloat(m[1].replace(',', '.')) * 100);
        const symbol = pt.match(/^[$€£]/)?.[0];
        if (symbol && currency && symbol !== currency) bad(pr, 'Use one currency for all stock prices.');
        if (symbol) currency = symbol;
        if (price > 150_000_000) bad(pr, 'Enter a stock price up to 1,500,000.');
      }
      else bad(pr, `Stock ${i + 1}: price "${pt}" should be a number like 12.50.`);
    }
    if (v != null) stocks.push({ len: v, qty: n ?? null, price });
  });
  const kerf = len($('#kerf'), 'Kerf', { zero: true }), trim = len($('#trim'), 'Trim', { zero: true }), keep = len($('#keep'), 'Keep offcuts from', { zero: true });
  if (!errors.length && !parts.length) bad($('.p-len', lists.parts), 'Add at least one part with a length.');
  if (!errors.length && !stocks.length) bad($('.s-len', lists.stocks), 'Add at least one stock length.');
  if (!errors.length && stocks.some(s => s.price != null)) {
    const missing = [...lists.stocks.children].find(li => $('.s-len', li).value.trim() && !$('.s-price', li).value.trim());
    if (missing) bad($('.s-price', missing), 'Give a price for every stock length, or for none.');
  }
  return { errors, job: { parts, stocks, kerf, trim }, labels, keep, unit };
}

function showErrors(errors) {
  msg.innerHTML = errors.length === 1 ? `<p>${esc(errors[0].text)}</p>` : `<p>Please fix ${errors.length} things:</p><ul>${errors.map(e => `<li>${esc(e.text)}</li>`).join('')}</ul>`;
  for (const e of errors) if (e.el) { e.el.setAttribute('aria-invalid', 'true'); e.el.setAttribute('aria-describedby', 'cl-msg'); }
}

function clearErrors() {
  form.querySelectorAll('[aria-invalid]').forEach(el => { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); });
  msg.innerHTML = '';
}

function run({ focus = true } = {}) {
  clearErrors();
  const v = validate();
  if (v.errors.length) {
    showErrors(v.errors); out.hidden = true; last = null; save();
    if (focus) (v.errors[0].el || msg).focus();
    return;
  }
  const sh = UNITS[v.unit].short;
  try {
    const plan = solve({ ...v.job, fmt: t => `${formatLength(t, v.unit)} ${sh}` });
    last = { plan, ...v };
  } catch (e) {
    showErrors([{ text: e.message }]); out.hidden = true; last = null; save();
    if (focus) msg.focus();
    return;
  }
  render();
  save();
  if (focus) track('plan');
  status.textContent = summary();
  if (focus) $('#plan-h').focus();
}

const stockName = j => formatStock(last.job.stocks[j].len, last.unit);
function buyLine() {
  const { plan } = last;
  return plan.perStock.map((x, j) => x.count ? `${plural(x.count)} at ${stockName(j)}` : '').filter(Boolean).join(' + ');
}
function summary() {
  const { plan } = last;
  return `Plan ready: ${buyLine()}${plan.usePrice ? `, cost ${money(plan.cost)}` : ''}, waste ${plan.wastePct.toFixed(1)}%${plan.optimal ? ', proven optimal' : ''}.`;
}
function verdict() {
  const { plan, unit } = last, lb = plan.lb, sh = UNITS[unit].short;
  if (plan.optimal === 'bound') return `<strong>Proven optimal.</strong> It matches the lower bound, so no plan can ${lb.count != null && !plan.usePrice ? `use fewer than ${plural(lb.count)}` : plan.usePrice ? 'cost less' : 'use less stock'}.`;
  if (plan.optimal === 'search') return `<strong>Proven optimal.</strong> The search ruled out every better arrangement for these lengths, quantities and prices.`;
  if (lb.count != null && !plan.usePrice) return `<strong>Not proven optimal.</strong> No plan can use fewer than ${plural(lb.count)}; this one uses ${plan.count}, so at most ${plural(plan.count - lb.count)} could be saved.`;
  const cost = plan.usePrice ? plan.cost : plan.stockLen;
  if (cost === lb.cost) return `<strong>Minimum ${plan.usePrice ? 'cost' : 'stock length'} reached.</strong> A plan using fewer pieces may still exist.`;
  const gap = Math.ceil((cost - lb.cost) * 1000 / cost) / 10;
  return `<strong>Not proven optimal.</strong> At most ${gap}% of this plan’s ${plan.usePrice ? 'cost' : 'stock length'} could be saved. The lower bound is ${plan.usePrice ? money(lb.cost) : `${formatLength(lb.cost, unit)} ${sh} of stock`}.`;
}

function segs(b) {
  const { job, labels, unit, keep } = last, L = job.stocks[b.stock].len, f = t => formatLength(t, unit);
  const w = t => (t / L * 100).toFixed(4);
  let h = '';
  if (job.trim) h += `<span class="seg trim" data-w="${w(job.trim)}"></span>`;
  b.parts.forEach((i, k) => {
    const lab = labels[i];
    h += `<span class="seg part" data-w="${w(job.parts[i].len)}"><span class="in">${lab ? `<span class="lab">${esc(lab)}</span> ` : ''}<span class="len">${f(job.parts[i].len)}</span></span></span>`;
    if (k < b.parts.length - 1) h += `<span class="seg kerf" data-w="${w(job.kerf)}"></span>`;
  });
  const lastKerf = b.kerfLoss - job.kerf * (b.parts.length - 1);
  if (lastKerf > 0) h += `<span class="seg kerf" data-w="${w(lastKerf)}"></span>`;
  if (b.offcut) h += `<span class="seg off ${b.offcut >= keep ? 'keep' : 'scrap'}" data-w="${w(b.offcut)}"><span class="in"><span class="len">${f(b.offcut)}</span></span></span>`;
  if (job.trim) h += `<span class="seg trim" data-w="${w(job.trim)}"></span>`;
  return h;
}

function render() {
  const { plan, job, labels, unit, keep } = last, f = t => formatLength(t, unit), sh = UNITS[unit].short;
  const groups = groupPatterns(plan);
  const partText = i => `${f(job.parts[i].len)}${labels[i] ? ` ${labels[i]}` : ''}`;
  const offs = plan.bins.filter(b => b.offcut > 0 && b.offcut >= keep).map(b => b.offcut).sort((a, b) => b - a);
  const offGroups = [];
  for (const o of offs) { const g = offGroups.find(x => x.len === o); g ? g.n++ : offGroups.push({ len: o, n: 1 }); }
  let idx = 0;
  out.innerHTML = `<div class="out-head"><h2 id="plan-h" tabindex="-1">Use ${esc(buyLine())}</h2>
  <div class="actions no-print"><button type="button" data-act="copy">Copy as text</button><button type="button" data-act="print">Print</button></div></div>
  <dl class="facts">
    <div><dt>Stock</dt><dd>${plural(plan.count)}</dd></div>
    ${plan.usePrice ? `<div><dt>Cost</dt><dd>${money(plan.cost)}</dd></div>` : ''}
    <div><dt>Waste</dt><dd>${plan.wastePct.toFixed(1)}%</dd><dd class="sub">${f(plan.waste)} ${sh}, kerf ${f(plan.kerfLoss)}</dd></div>
    <div><dt>Lower bound</dt><dd>${plan.lb.count != null && !plan.usePrice ? plural(plan.lb.count) : plan.usePrice ? money(plan.lb.cost) : `${f(plan.lb.cost)} ${sh}`}</dd><dd class="sub">${(plan.usePrice ? plan.cost : plan.stockLen) === plan.lb.cost ? 'reached' : 'no plan can beat it'}</dd></div>
    <div><dt>Offcuts to keep</dt><dd>${offs.length}</dd><dd class="sub">${keep ? `${f(keep)} ${sh} or longer` : 'any length'}</dd></div>
  </dl>
  <p class="verdict">${verdict()}</p>
  <h3>Cut list by pattern</h3>
  <p class="note">Lengths in ${UNITS[unit].name}. Kerf ${f(job.kerf)}${job.trim ? `, trim ${f(job.trim)} each end` : ''}. Each bar shows one stock piece. Repeat the listed cuts on every piece in its group.</p>
  <ol class="plan">${groups.map(g => {
    const from = idx + 1; idx += g.count;
    const ids = g.count > 1 ? `${noun}s ${from}–${idx}` : `${noun} ${from}`;
    const parts = g.parts.map(partText).join(', ');
    return `<li class="cut"><p class="cut-line"><span class="times">Cut ${g.count} ×</span> <span class="what">${esc(stockName(g.stock))}</span> <span class="ids">(${ids})</span><br><span class="list">${esc(parts)}</span></p>
    <div class="bar" role="img" aria-label="${esc(`${stockName(g.stock)}: ${parts}, offcut ${f(g.offcut)}`)}">${segs(g)}</div>
    <p class="left">Offcut ${f(g.offcut)}${g.offcut ? (g.offcut >= keep ? ' <span class="tag keep">keep</span>' : ' <span class="tag">scrap</span>') : ''}</p></li>`;
  }).join('')}</ol>
  <div class="two">
  <section><h3>Shopping list</h3>
  <div class="table-wrap" tabindex="0" role="region" aria-label="Shopping list"><table class="st"><thead><tr><th scope="col">Stock length</th><th scope="col">Pieces</th>${plan.usePrice ? '<th scope="col">Each</th><th scope="col">Cost</th>' : ''}</tr></thead><tbody>
  ${plan.perStock.map((x, j) => x.count ? `<tr><th scope="row">${esc(stockName(j))}</th><td>${x.count}</td>${plan.usePrice ? `<td>${money(job.stocks[j].price)}</td><td>${money(x.cost)}</td>` : ''}</tr>` : '').join('')}
  </tbody>${plan.usePrice || plan.perStock.filter(x => x.count).length > 1 ? `<tfoot><tr><th scope="row">Total</th><td>${plan.count}</td>${plan.usePrice ? `<td></td><td>${money(plan.cost)}</td>` : ''}</tr></tfoot>` : ''}</table></div></section>
  <section><h3>Offcuts to keep</h3>${offGroups.length ? `<ul class="offs">${offGroups.map(g => `<li>${g.n} × ${f(g.len)} ${sh}</li>`).join('')}</ul>` : `<p class="note">None ${keep ? `of ${f(keep)} ${sh} or longer` : ''}.</p>`}</section>
  </div>`;
  out.querySelectorAll('[data-w]').forEach(el => { el.style.width = el.dataset.w + '%'; }); // CSSOM, allowed by the CSP
  out.hidden = false;
}

function asText() {
  const { plan, job, labels, unit, keep } = last, f = t => formatLength(t, unit), sh = UNITS[unit].short;
  const lines = [`StickPlan cut plan (lengths in ${UNITS[unit].name})`, `Kerf ${f(job.kerf)}${job.trim ? `, trim ${f(job.trim)} each end` : ''}`, '',
    `Use: ${buyLine()}${plan.usePrice ? ` (cost ${money(plan.cost)})` : ''}`,
    `Waste: ${plan.wastePct.toFixed(1)}% (${f(plan.waste)} ${sh}, of which kerf ${f(plan.kerfLoss)})`,
    verdict().replace(/<[^>]+>/g, ''), ''];
  groupPatterns(plan).forEach(g => lines.push(`Cut ${g.count} × ${stockName(g.stock)}: ${g.parts.map(i => f(job.parts[i].len) + (labels[i] ? ` ${labels[i]}` : '')).join(', ')}  | offcut ${f(g.offcut)}`));
  const offs = plan.bins.filter(b => b.offcut > 0 && b.offcut >= keep).map(b => f(b.offcut));
  if (offs.length) lines.push('', `Offcuts to keep: ${offs.join(', ')}`);
  return lines.join('\n');
}

// ---- events
form.addEventListener('submit', e => { e.preventDefault(); run(); });
form.addEventListener('input', e => { if (e.target.matches('input')) edited(); });
form.addEventListener('click', e => {
  const addBtn = e.target.closest('[data-add]');
  if (addBtn) {
    const kind = addBtn.dataset.add, max = kind === 'parts' ? 200 : 20;
    if (lists[kind].children.length >= max) {
      showErrors([{ text: `The limit is ${max} rows in this list. Combine identical lengths or split the job.` }]);
      msg.focus(); return;
    }
    const li = addRow(kind); renumber(); $('input', li).focus(); edited(); return;
  }
  const rm = e.target.closest('.rm');
  if (rm) {
    const li = rm.closest('li'), ul = li.parentElement;
    if (ul.children.length === 1) { li.querySelectorAll('input').forEach(el => { el.value = el.classList.contains('p-qty') ? '1' : ''; }); $('input', li).focus(); }
    else { const next = li.nextElementSibling || li.previousElementSibling; li.remove(); $('.rm', next).focus(); }
    renumber(); edited();
  }
});
unitSel.addEventListener('change', () => {
  const from = unitSel.dataset.prev, to = unitSel.value;
  clearErrors();
  const converted = [];
  for (const el of form.querySelectorAll('.p-len, .s-len, #kerf, #trim, #keep')) {
    if (!el.value.trim()) continue;
    const v = parseLength(el.value, from);
    const ticks = Math.round(v * UNITS[to].ticks / UNITS[from].ticks * UNITS[from].mm / UNITS[to].mm);
    const text = formatLength(ticks, to);
    if (!Number.isFinite(v) || (v && !ticks) || parseLength(text, to) !== ticks) {
      unitSel.value = from;
      showErrors([{ el, text: 'Correct the highlighted length before changing units. It is invalid or outside the supported range.' }]);
      el.focus(); return;
    }
    converted.push([el, text]);
  }
  for (const [el, text] of converted) el.value = text;
  unitSel.dataset.prev = to; renumber(); edited();
});
$('#load-preset').addEventListener('click', () => {
  if (dirty && !confirm('Replace your parts and stock with this example?')) return;
  fill(fromPreset(PRESETS.find(p => p.id === $('#preset').value)));
  dirty = false; track('preset'); run();
});
out.addEventListener('click', async e => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'print') { track('print'); print(); }
  if (act === 'copy') {
    const btn = e.target.closest('button');
    try { await navigator.clipboard.writeText(asText()); btn.textContent = 'Copied'; track('copy'); }
    catch { btn.textContent = 'Copy failed'; }
    setTimeout(() => { btn.textContent = 'Copy as text'; }, 2000);
  }
});
form.querySelector('[data-act=clear]').addEventListener('click', () => {
  if (!confirm('Clear all parts and stock from this page? This cannot be undone.')) return;
  fill({ ...read(), parts: [], stocks: [] });
  clearErrors(); status.textContent = '';
  last = null; dirty = false; out.hidden = true; out.innerHTML = '';
  try { localStorage.removeItem(KEY); } catch { storageWarning('This browser blocked deletion. Clear the site data in your browser settings.'); }
  $('.p-len', lists.parts).focus();
});

// ---- start: restore this browser's saved job, else keep the example rendered in the page
const validRows = (rows, max) => Array.isArray(rows) && rows.length <= max &&
  rows.every(row => Array.isArray(row) && row.length === 3 && row.every(v => typeof v === 'string' && v.length <= 256));
let s;
try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); }
catch { storageWarning(); }
if (s && Object.hasOwn(UNITS, s.unit) && validRows(s.parts, 200) && validRows(s.stocks, 20) &&
    [s.kerf, s.trim, s.keep].every(v => typeof v === 'string' && v.length <= 256)) {
  fill(s); dirty = !!s.dirty;
  if (s.solved) run({ focus: false });
} else {
  renumber(); run({ focus: false });
}
unitSel.dataset.prev = unitSel.value;
