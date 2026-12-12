// Stitchsum UI: reads the form, calls the engine (knit.js), renders the pattern sheet.
import { evenly, overRows, convertGauge, roundTo, circle, METHODS, CM_PER_IN } from './knit.js';

const form = document.getElementById('tool');
const out = document.getElementById('out');
const KEY = 'stitchsum:' + location.pathname;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const v = name => form.elements[name]?.value ?? '';
const n = name => v(name).trim() === '' ? NaN : Number(v(name));
const f1 = x => (Math.round(x * 10) / 10).toString();
const track = name => window.goatcounter?.count?.({ path: name, event: true });
let copyText = '';

const status = document.createElement('p');
status.className = 'sr-only';
status.setAttribute('aria-live', 'polite');
form.append(status);
let statusTimer;
const announce = msg => { clearTimeout(statusTimer); statusTimer = setTimeout(() => { status.textContent = msg; }, 700); };

function save() {
  const data = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'radio') { if (el.checked) data[el.name] = el.value; }
    else data[el.name] = el.type === 'checkbox' ? el.checked : el.value;
  }
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* storage full or blocked: still works, just won't remember */ }
}
function restore() {
  let data;
  try { data = JSON.parse(localStorage.getItem(KEY)); } catch { return; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return;
  for (const el of form.elements) {
    if (!el.name || !Object.hasOwn(data, el.name)) continue;
    const value = data[el.name];
    if (el.type === 'radio') {
      if (el.value === value) el.checked = true;
    } else if (el.type === 'checkbox') {
      if (typeof value === 'boolean') el.checked = value;
    } else if (typeof value === 'string' && (!el.options || [...el.options].some(o => o.value === value))) {
      el.value = value;
    }
  }
}

function sheet(title, body, { key = '', copy = '', copyLabel = 'Copy instructions' } = {}) {
  copyText = copy;
  out.innerHTML = `<h2 id="out-h" tabindex="-1">${esc(title)}</h2>${body}
<div class="buttons actions">${copy ? `<button type="button" data-act="copy">${copyLabel}</button>` : ''}<button type="button" data-act="print">Print</button></div>
${key ? `<div class="key"><dl>${key}</dl></div>` : ''}`;
}
function fail(msg) {
  copyText = '';
  out.innerHTML = `<h2 id="out-h" tabindex="-1">Check the numbers</h2><p class="error">${esc(msg)}</p>`;
  announce(msg);
}
const keyItems = pairs => pairs.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('');
const stepsHtml = steps => `<h3>The arithmetic</h3><ol class="steps">${steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>`;

// ---- Increase / decrease evenly
function chart(r, method) {
  const m = METHODS[method];
  const sym = m.kind === 'inc' ? (method === 'yo' ? 'yo' : 'inc') : method === 'ssk' ? 'ssk' : 'dec';
  const op = (m.make === 2 ? '<i></i>' : '') + `<i class="op ${sym}"></i>`;
  let html = '';
  for (const run of r.runs) html += '<i></i>'.repeat(run) + op;
  return html + '<i></i>'.repeat(r.tail);
}
function runEvenly(e) {
  const S = n('sts');
  if (e?.target?.name === 'target') {
    const T = n('target');
    if (!Number.isInteger(T) || T < 1 || T > 10000) {
      form.elements.by.value = '';
      return fail('Enter a whole number from 1 to 10000 for the stitches wanted.');
    }
    if (!Number.isInteger(S)) return fail('Enter the current stitch count first.');
    form.elements.dir.value = T >= S ? 'inc' : 'dec';
    form.elements.by.value = Math.abs(T - S);
  } else if (Number.isInteger(S) && Number.isInteger(n('by'))) {
    form.elements.target.value = S + (v('dir') === 'inc' ? 1 : -1) * n('by');
  } else if (e?.target?.name === 'by' || e?.target?.name === 'sts') form.elements.target.value = '';
  const dir = v('dir'), flat = v('flat') === 'flat', crochet = form.dataset.craft === 'crochet';
  form.dataset.dir = dir;
  form.querySelector('label[for=by]').textContent = dir === 'inc' ? 'Stitches to add' : 'Stitches to remove';
  const method = crochet ? (dir === 'inc' ? 'cinc' : 'cdec') : v(dir === 'inc' ? 'incm' : 'decm');
  const st = crochet ? v('st') : 'sc';
  const by = n('by');
  if (!Number.isInteger(by) || by < 0) return fail('Enter how many stitches to add or remove, or the stitches you want to end with.');
  const r = evenly({ sts: S, change: dir === 'inc' ? by : -by, flat, method, st });
  if (r.error) return fail(r.error);
  const where = flat ? 'row' : 'round', word = dir === 'inc' ? 'increase' : 'decrease';
  const [a, b] = r.every;
  const summary = `From ${S} to ${r.target} sts, ${flat ? 'worked flat' : 'in the round'}, with ${r.label}: one ${word} per ${a === b ? a : `${a} to ${b}`} stitches of the old ${where}.`;
  const cells = r.target <= 1200 ? `<div class="chart" role="img" aria-label="Chart of the new ${where}: ${r.target} squares, ${by} of them ${word}s">${chart(r, method)}</div>
<p class="chart-cap">One square per stitch of the new ${where}, in the order you work them. <span class="sw" aria-hidden="true"></span>Shaded: ${esc(r.label)}. Heavier line every 10 sts.</p>` : `<p class="chart-cap">The chart is drawn for up to 1200 stitches.</p>`;
  const m = METHODS[method];
  const key = crochet
    ? [[st, { sc: 'single crochet', hdc: 'half double crochet', dc: 'double crochet' }[st]], [`2 ${st} in next st`, 'increase: 2 stitches in the same stitch'], [`${st}2tog`, 'decrease: 2 stitches worked together'], ['[ ] 3 times', 'work the brackets 3 times'], ['rep from *', 'repeat from the asterisk'], ['sts', 'stitches']]
    : [method === 'p2tog' ? ['p', 'purl'] : ['k', 'knit'], [m.abbr, m.name], ['[ ] 3 times', 'work the brackets 3 times'], ['rep from *', 'repeat from the asterisk'], ['sts', 'stitches']];
  sheet(`Next ${where}: ${word} ${by} sts evenly`, `<p class="summary">${esc(summary)}</p>
<p class="instr"><b>${flat ? 'Row' : 'Round'}</b> ${esc(r.text)}</p>${cells}${stepsHtml(r.steps)}`, { key: keyItems(key), copy: `${summary}\n${flat ? 'Row' : 'Round'}: ${r.text}` });
  announce(`${r.text}`);
}

// ---- Shaping over rows
function taper(r, from, rows) {
  const max = Math.max(from, ...r.schedule.map(s => s.sts)), H = 150, half = w => w / max * 88;
  const y = row => (H - row / rows * H).toFixed(1);
  let w = from, left = [`${100 - half(w)},${H}`];
  for (const s of r.schedule) { left.push(`${100 - half(w)},${y(s.row)}`); w = s.sts; left.push(`${100 - half(w)},${y(s.row)}`); }
  left.push(`${100 - half(w)},0`);
  const right = left.map(p => { const [x, yy] = p.split(','); return `${(200 - x).toFixed(1)},${yy}`; }).reverse();
  return `<svg class="taper" viewBox="-2 -2 204 154" aria-hidden="true"><polygon points="${[...left, ...right].join(' ')}" fill="#f3e1dc" stroke="#26211d" stroke-width="1"/></svg>`;
}
function lengthHelper(e) {
  const unit = v('lenu');
  form.querySelector('label[for=rg]').textContent = unit === 'in' ? 'Rows per 4 in' : 'Rows per 10 cm';
  if (!e || e.target.name === 'rows') form.querySelector('#len-out').textContent = '';
  if (!e?.target?.closest('#lenbox')) return;
  const len = n('len'), rg = n('rg'), per = unit === 'in' ? 4 : 10, msg = form.querySelector('#len-out');
  if (!(len >= 0.1 && len <= 500 && rg >= 1 && rg <= 200)) {
    form.elements.rows.value = '';
    msg.textContent = 'Enter a length from 0.1 to 500 and 1 to 200 rows per swatch.';
    return;
  }
  const rows = Math.round(len * rg / per);
  form.elements.rows.value = rows;
  msg.textContent = `${len} ${unit} × ${rg} rows ÷ ${per} ${unit} = ${f1(len * rg / per)}, so ${rows} rows. Filled in above.`;
}
function runRows(e) {
  lengthHelper(e);
  const flat = v('flat') === 'flat';
  form.dataset.flat = flat ? 'flat' : 'round';
  form.querySelector('label[for=rows]').textContent = flat ? 'Rows to shape over' : 'Rounds to shape over';
  const from = n('from'), to = n('to'), rows = n('rows');
  const r = overRows({ from, to, rows, per: n('per'), flat, evenOnly: flat && form.elements.even.checked, order: v('order') });
  if (r.error) return fail(r.error);
  const R = flat ? 'Row' : 'Round';
  const table = `<ol class="sched"><li>Start <span>${from} sts</span></li>${r.schedule.map(s => `<li>${R} ${s.row} <span>${s.sts} sts</span></li>`).join('')}${r.extra ? `<li>${R} ${rows} <span>plain</span></li>` : ''}</ol>`;
  sheet(`${r.kind === 'inc' ? 'Increase' : 'Decrease'} from ${from} to ${to} sts over ${rows} ${R.toLowerCase()}s`,
    `<p class="instr">${esc(r.text)}</p>${taper(r, from, rows)}<h3>${R} by ${R.toLowerCase()}</h3><p class="note">Print the list to mark off each shaping ${R.toLowerCase()}. Work the unlisted ${R.toLowerCase()}s plain.</p>${table}${stepsHtml(r.steps)}`,
    { copy: r.text, key: keyItems([['st, sts', 'stitch, stitches'], [`every 6th ${R.toLowerCase()}`, `5 ${R.toLowerCase()}s plain, shape on the 6th`]]) });
  announce(r.text);
}

// ---- Gauge
const list = s => s.split(/[\s,;]+/).filter(Boolean).map(x => /^\d+$/.test(x) ? Number(x) : NaN);
const both = cm => `${f1(cm)} cm<br><span class="note">${f1(cm / CM_PER_IN)} in</span>`;
function runGauge() {
  const g = p => ({ sts: n(p + 'sts'), rows: n(p + 'rows'), over: n(p + 'over'), unit: v(p + 'unit') });
  const pattern = g('p'), yours = g('y');
  const mult = n('mult'), plus = n('plus');
  const sts = list(v('slist')), rows = list(v('rlist'));
  if (sts.length > 40 || rows.length > 40) return fail('Enter up to 40 counts in each list.');
  const counts = [...sts.map(x => ({ n: x, what: 'sts' })), ...rows.map(x => ({ n: x, what: 'rows' }))];
  const r = convertGauge({ pattern, yours, counts, multiple: mult, plus });
  if (r.error) return fail(r.error);
  const label = name => `<span class="compact-label" aria-hidden="true">${name}</span>`;
  const row = o => `<tr><td>${label('Pattern')}${o.n} ${o.what}</td><td>${label('Measures')}${both(o.cm)}</td><td>${label('Your count')}<strong>${o.yours} ${o.what}</strong>${Math.abs(o.exact - o.yours) > 0.05 ? ` <span class="note">(${f1(o.exact)})</span>` : ''}</td><td>${label('If unchanged')}${both(o.asWrittenCm)}</td></tr>`;
  const table = r.out.length ? `<div class="table-wrap" tabindex="0" role="region" aria-label="Converted counts"><table><thead><tr><th scope="col">Pattern</th><th scope="col">Measures</th><th scope="col">Your count</th><th scope="col">If unchanged</th></tr></thead><tbody>${r.out.map(row).join('')}</tbody></table></div><p class="note">If unchanged: the size you get if you knit the pattern's count at your gauge.</p>` : '<p class="empty">Add stitch or row counts from your pattern to convert them.</p>';
  const mv = n('mval'), mu = v('munit');
  let measure = '';
  const results = r.out.map(o => `${o.n} ${o.what} -> ${o.yours} ${o.what}`);
  if (v('mval') && !(mv >= 0.1 && mv <= 1000)) return fail('Enter a width or length from 0.1 to 1000, or leave it empty.');
  if (mv > 0) {
    const cm = mu === 'in' ? mv * CM_PER_IN : mv;
    const count = roundTo(cm * r.y.sts, mult, plus);
    results.push(`${mv} ${mu} -> ${count} sts wide or ${roundTo(cm * r.y.rows)} rows long`);
    measure = `<h3>${f1(mv)} ${mu} (${mu === 'in' ? f1(cm) + ' cm' : f1(cm / CM_PER_IN) + ' in'})</h3><p>At your gauge: <strong>${count} sts</strong> wide or <strong>${roundTo(cm * r.y.rows)} rows</strong> long. The rounded width is ${f1(count / r.y.sts)} cm. At the pattern gauge: ${roundTo(cm * r.p.sts)} sts or ${roundTo(cm * r.p.rows)} rows.</p>`;
  }
  const off = r.ratio.sts - 1;
  const warn = Math.abs(off) > 0.1 ? `<p class="note">Your swatch has ${Math.round(Math.abs(off) * 100)}% ${off > 0 ? 'more' : 'fewer'} stitches per cm than the pattern. Check the fabric and the fit after rounding.</p>` : '';
  const steps = [...r.steps, `We round your stitch counts to the nearest positive multiple of ${mult}${plus ? ` plus ${plus}` : ''}. Values in brackets show the conversion to one decimal place.`, '4 in equals 10.16 cm exactly. Both gauges use the same units for comparison.'];
  sheet('Pattern counts at your gauge', `<p class="summary">Multiply stitches by ${r.ratio.sts.toFixed(3)} and rows by ${r.ratio.rows.toFixed(3)}.</p>${warn}${table}${measure}${stepsHtml(steps)}`,
    { copy: results.join('\n'), copyLabel: 'Copy results' });
  announce(`Multiply stitches by ${r.ratio.sts.toFixed(3)}.`);
}

// ---- Crochet circle / ball
function runCircle() {
  const shape = v('shape');
  form.dataset.shape = shape;
  const st = v('st');
  const r = circle({ start: n('start'), rounds: n('rounds'), st, shape, stagger: form.elements.stagger.checked, even: shape === 'ball' ? n('even') : undefined });
  if (r.error) return fail(r.error);
  const items = r.rounds.map(x => `<li><b>Rnd ${x.n}${x.to ? `–${x.to}` : ''}:</b> ${esc(x.text)}. <span class="ct">(${x.sts} sts)</span>${x.stuff ? '<span class="tip">Stuff the ball firmly before this round; the opening gets small after it.</span>' : ''}</li>`);
  if (shape === 'ball') items.push(`<li><b>Finish:</b> fasten off, thread the tail through the front loops of the last ${r.rounds.at(-1).sts} sts and pull closed.</li>`);
  const text = r.rounds.map(x => `Rnd ${x.n}${x.to ? `-${x.to}` : ''}: ${x.stuff ? 'Stuff before this round. ' : ''}${x.text}. (${x.sts} sts)`).join('\n')
    + (shape === 'ball' ? `\nFinish: fasten off, thread the tail through the front loops of the last ${r.rounds.at(-1).sts} sts and pull closed.` : '');
  const chain = { sc: 'ch 1', hdc: 'ch 2', dc: 'ch 3' }[st];
  sheet(shape === 'ball' ? `Ball, ${r.rounds.reduce((m, x) => Math.max(m, x.sts), 0)} sts at the widest` : `Flat circle, ${r.rounds.at(-1).sts} sts in the last round`,
    `<ol class="round-list">${items.join('')}</ol>${stepsHtml(r.steps)}`,
    { copy: text, key: keyItems([[st, { sc: 'single crochet', hdc: 'half double crochet', dc: 'double crochet' }[st]], [`2 ${st} in next st`, 'increase'], [`${st}2tog`, 'decrease'], ['Rnd', `round. Worked in a spiral: mark the first stitch. If you join each round, sl st to the first st and ${chain}; the chain does not count.`]]) });
  announce(`${r.rounds.at(-1).n} rounds.`);
}

const RUN = { evenly: runEvenly, rows: runRows, gauge: runGauge, circle: runCircle }[form.dataset.tool];
restore();
RUN();
form.addEventListener('input', e => { RUN(e); save(); });
form.addEventListener('change', e => { if (e.target.type === 'radio' || e.target.type === 'checkbox' || e.target.tagName === 'SELECT') { RUN(e); save(); } });
form.addEventListener('submit', e => {
  e.preventDefault(); RUN(); save();
  out.classList.remove('fresh'); void out.offsetWidth; out.classList.add('fresh');
  document.getElementById('out-h')?.focus();
});
form.addEventListener('reset', () => setTimeout(() => {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  RUN();
}));
form.querySelector('[type=submit]').disabled = false;
out.addEventListener('click', e => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'print') { track('print-' + form.dataset.tool); print(); }
  if (act === 'copy' && copyText) {
    const failed = () => { e.target.textContent = 'Copy failed. Select the text instead.'; };
    if (!navigator.clipboard?.writeText) return failed();
    navigator.clipboard.writeText(copyText).then(() => { e.target.textContent = 'Copied'; track('copy-' + form.dataset.tool); }, failed);
  }
});
