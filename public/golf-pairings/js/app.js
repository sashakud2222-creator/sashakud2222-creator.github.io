import { generate, stats, groupSizes, bounds, MAX_GOLFERS, MAX_ROUNDS } from './pairings.js';

// Everything stays in this browser's localStorage, one slot per generator page.
const PAGE = location.pathname.match(/\/(golf-trip-pairings|golf-scramble-teams)\/?$/)?.[1];
const KEY = PAGE ? `teeledger:v1:${PAGE}` : 'teeledger:v1';
const form = document.getElementById('gp-form');
const out = document.getElementById('gp-out');
const msg = document.getElementById('gp-msg');
const hint = document.getElementById('gp-hint');
const UNIT = form.dataset.unit; // "Group" or "Team"
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lines = s => s.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
const WORDS = { 2: 'twosome', 3: 'threesome', 4: 'foursome' };
const plural = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
const describe = sizes => [4, 3, 2].map(k => [k, sizes.filter(x => x === k).length]).filter(([, c]) => c)
  .map(([k, c]) => UNIT === 'Team' ? `${plural(c, 'team')} of ${k}` : plural(c, WORDS[k])).join(' and ');
const fmtH = v => (v < 0 ? '+' + (-v) : String(v));

let state = null; // { settings, labels, hcp, seed, schedule }

function readForm() {
  const f = new FormData(form);
  const num = k => Number(f.get(k));
  return { names: f.get('names') || '', count: num('count'), size: num('size'), rounds: num('rounds') };
}

// "Name, 12.4" / "Name<TAB>+1.5" -> handicap. Returns { labels, hcp } or throws a user-facing message.
function entries(s) {
  const rows = lines(s.names);
  if (!rows.length) {
    if (!Number.isInteger(s.count) || s.count < 2) throw new Error('Enter at least 2 golfers.');
    if (s.count > MAX_GOLFERS) throw new Error(`Up to ${MAX_GOLFERS} golfers are supported.`);
    return { labels: Array.from({ length: s.count }, (_, i) => `Golfer ${i + 1}`), hcp: null };
  }
  if (rows.length > MAX_GOLFERS) throw new Error(`Up to ${MAX_GOLFERS} golfers are supported. You listed ${rows.length}.`);
  const labels = [], hcp = [];
  for (const row of rows) {
    const m = row.match(/^(.*?)\s*[,\t]\s*([+-]?\d{1,2}(?:\.\d+)?)$/);
    const name = (m ? m[1] : row).trim();
    if (!name) throw new Error(`"${row}" has a handicap but no name.`);
    if (name.length > 40) throw new Error(`"${name.slice(0, 20)}…" is too long. Keep names under 40 characters.`);
    labels.push(name);
    if (m) {
      const v = m[2].startsWith('+') ? -Number(m[2].slice(1)) : Number(m[2]); // a plus handicap is better than scratch
      if (v < -10 || v > 54) throw new Error(`Handicap for ${name} must be between +10 and 54.`);
      hcp.push(v);
    } else hcp.push(null);
  }
  if (rows.length < 2) throw new Error('Enter at least 2 golfers.');
  const seen = new Set();
  for (const l of labels) {
    const k = l.toLowerCase();
    if (seen.has(k)) throw new Error(`"${l}" is listed twice. Make each name unique (add an initial).`);
    seen.add(k);
  }
  const given = hcp.filter(v => v !== null).length;
  if (given && given < hcp.length) throw new Error(`Add a handicap for every golfer or for none. Missing: ${labels.filter((_, i) => hcp[i] === null).slice(0, 3).join(', ')}${hcp.length - given > 3 ? '…' : ''}.`);
  return { labels, hcp: given ? hcp : null };
}

function checkSettings(s) {
  if (![2, 3, 4].includes(s.size)) throw new Error(`Pick a ${UNIT.toLowerCase()} size.`);
  if (!Number.isInteger(s.rounds) || s.rounds < 1 || s.rounds > MAX_ROUNDS) throw new Error(`Rounds must be a whole number from 1 to ${MAX_ROUNDS}.`);
}

function updateHint() {
  const s = readForm();
  const k = lines(s.names).length;
  form.elements.count.readOnly = k > 0;
  if (k) form.elements.count.value = k;
  let e;
  try { e = entries(s); checkSettings(s); } catch { hint.textContent = ''; return; }
  const n = e.labels.length, sizes = groupSizes(n, s.size), b = bounds(n, sizes, s.rounds);
  let t = `${n} golfers: ${describe(sizes)} each round.`;
  if (b.noRepeatRounds !== null && s.rounds > b.noRepeatRounds) t += ` Some repeat partners are unavoidable after ${plural(b.noRepeatRounds, 'round')}.`;
  else if (b.noRepeatRounds !== null && s.rounds > 1) t += ` Up to ${b.noRepeatRounds} rounds without a repeat partner are possible at most.`;
  if (e.hcp) t += ` Handicaps found: ${UNIT.toLowerCase()}s will be balanced.`;
  else if (UNIT === 'Team') t += ' Without handicaps, teams are drawn at random.';
  hint.textContent = t;
}

function run(seed) {
  msg.textContent = '';
  const s = readForm();
  try {
    const { labels, hcp } = entries(s);
    checkSettings(s);
    const schedule = generate({ n: labels.length, size: s.size, rounds: s.rounds, hcp, seed });
    state = { settings: s, labels, hcp, seed, schedule };
    save();
    render();
    track('generate');
    out.querySelector('h2')?.focus();
  } catch (err) {
    msg.textContent = err.message;
    msg.focus();
  }
}

function render() {
  if (!state) { out.hidden = true; return; }
  const { labels, hcp, schedule } = state;
  const n = labels.length, st = stats(schedule, n, hcp), b = st.bound;
  const name = i => esc(labels[i]);
  const best = st.cost === b.cost && st.maxPair === b.maxPair;
  const facts = [
    ['Most rounds two golfers share', `${st.maxPair}${st.maxPair > b.maxPair ? ` <small>(at least ${b.maxPair} possible)</small>` : ''}`],
    ['Pairs never together', `${st.never} of ${b.pairs}`],
    ['Repeat pairings', st.repeats || 'none'],
    ['Playing partners each', st.partnersMin === st.partnersMax ? st.partnersMin : `${st.partnersMin}–${st.partnersMax}`],
    hcp && ['Biggest gap in average handicap', st.hcpGap.toFixed(1)],
  ].filter(Boolean);
  const verdict = n < 3 || schedule.sizes.length < 2 ? '' : best
    ? 'This draw meets the lower bound: no schedule can spread playing partners more evenly.'
    : 'This draw is close to the lower bound but not proven best. Reshuffle to try another search.';
  let html = `<div class="out-head">
    <h2 tabindex="-1">${plural(schedule.rounds.length, 'round')} · ${n} golfers · ${describe(schedule.sizes)}</h2>
    <div class="actions no-print">
      <button type="button" data-act="print">Print</button>
      <button type="button" data-act="copy">Copy as text</button>
      <button type="button" data-act="shuffle">Reshuffle</button>
      <button type="button" data-act="clear" class="quiet">Clear</button>
    </div></div>
    <dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    ${verdict ? `<p class="verdict">${verdict}</p>` : ''}
    <ol class="rounds">`;
  schedule.rounds.forEach((rd, r) => {
    html += `<li class="round"><h3>Round ${r + 1}</h3><table class="card"><tbody>`;
    rd.forEach((g, i) => {
      g = [...g].sort((x, y) => x - y); // list order, easier to scan
      const tot = hcp ? g.reduce((s, p) => s + hcp[p], 0) : 0;
      html += `<tr><th scope="row">${UNIT} ${i + 1}<span class="tee" aria-hidden="true">Tee ____</span></th>
        <td><ul class="names">${g.map(p => `<li>${name(p)}${hcp ? ` <span class="h">${fmtH(hcp[p])}</span>` : ''}</li>`).join('')}</ul>
        ${hcp ? `<p class="tot">Total ${fmtH(Math.round(tot * 10) / 10)} · avg ${fmtH(Math.round(tot / g.length * 10) / 10)}</p>` : ''}</td></tr>`;
    });
    html += `</tbody></table></li>`;
  });
  html += `</ol>`;
  if (n > 2) {
    const head = labels.map((l, i) => `<th scope="col"><abbr title="${name(i)}">${i + 1}</abbr></th>`).join('');
    const rows = labels.map((l, a) => `<tr><th scope="row"><span class="num">${a + 1}</span> ${name(a)}</th>${labels.map((_, c) => {
      const t = st.together[a][c];
      return a === c ? '<td class="self"></td>' : `<td class="t${Math.min(t, 2)}">${t}</td>`;
    }).join('')}</tr>`).join('');
    html += `<section class="matrix-sec${n > 28 ? ' wide' : ''}" aria-labelledby="mx-h"><h2 id="mx-h">Who plays with whom</h2>
      <p class="note">Each cell is the number of rounds two golfers share a ${UNIT.toLowerCase()}. Column numbers match the row numbers.${n > 28 ? ' Not printed for more than 28 golfers.' : ''}</p>
      <div class="table-wrap" tabindex="0" role="region" aria-label="Rounds together for each pair, scrolls sideways"><table class="matrix"><thead><tr><th scope="col">Golfer</th>${head}</tr></thead><tbody>${rows}</tbody></table></div></section>`;
  }
  out.innerHTML = html;
  out.hidden = false;
}

function asText() {
  const { labels, hcp, schedule } = state;
  const st = stats(schedule, labels.length);
  return [...schedule.rounds.map((rd, r) => [`Round ${r + 1}`,
    ...rd.map((g, i) => `  ${UNIT} ${i + 1}: ${[...g].sort((x, y) => x - y).map(p => labels[p] + (hcp ? ` (${fmtH(hcp[p])})` : '')).join(', ')}`)].join('\n')),
  `Most rounds two golfers share: ${st.maxPair}. Pairs never together: ${st.never} of ${st.bound.pairs}.`].join('\n\n');
}

function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { msg.textContent = 'Could not save in this browser. Print or copy your pairings before leaving.'; } }

// Accept only the shape this app saves; anything else (corrupt, old or hand-edited) is dropped before render().
function validState(s) {
  const obj = v => v && typeof v === 'object' && !Array.isArray(v);
  if (!obj(s) || !obj(s.settings) || !Array.isArray(s.labels) || !obj(s.schedule)) return false;
  const n = s.labels.length, { sizes, rounds } = s.schedule;
  if (n < 2 || n > MAX_GOLFERS || !s.labels.every(l => typeof l === 'string' && l.length <= 40)) return false;
  if (s.hcp !== null && !(Array.isArray(s.hcp) && s.hcp.length === n && s.hcp.every(v => Number.isFinite(v) && v >= -10 && v <= 54))) return false;
  if (!Array.isArray(sizes) || !sizes.every(k => Number.isInteger(k) && k >= 2 && k <= 5) || sizes.reduce((a, k) => a + k, 0) !== n) return false;
  if (!Array.isArray(rounds) || !rounds.length || rounds.length > MAX_ROUNDS) return false;
  return rounds.every(rd => Array.isArray(rd) && rd.length === sizes.length &&
    rd.every((g, i) => Array.isArray(g) && g.length === sizes[i] && g.every(p => Number.isInteger(p) && p >= 0 && p < n)) &&
    new Set(rd.flat()).size === n);
}

function forget() {
  try { localStorage.removeItem(KEY); } catch { msg.textContent = 'Storage is blocked. Check your browser settings to clear saved data.'; }
}

function restore() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { forget(); return; }
  if (!validState(s)) { if (s !== null) forget(); return; }
  state = s;
  const { names, count, size, rounds } = s.settings;
  if (typeof names === 'string') form.elements.names.value = names;
  for (const [k, v] of [['count', count], ['rounds', rounds]]) if (Number.isInteger(v)) form.elements[k].value = v;
  for (const r of form.elements.size) r.checked = Number(r.value) === size;
  render();
}

// Prefill from links such as ?golfers=12&size=4&rounds=4 (counts only, never names).
function prefill() {
  const q = new URLSearchParams(location.search);
  if (!['golfers', 'size', 'rounds'].some(k => q.has(k))) return false; // e.g. ?utm_source=… keeps the saved draw
  const ok = v => v && /^\d{1,2}$/.test(v);
  if (ok(q.get('golfers'))) { form.elements.names.value = ''; form.elements.count.value = q.get('golfers'); }
  if (ok(q.get('rounds'))) form.elements.rounds.value = q.get('rounds');
  if (['2', '3', '4'].includes(q.get('size'))) for (const r of form.elements.size) r.checked = r.value === q.get('size');
  return true;
}

// Privacy-safe usage counter: event name only, no inputs. No-op unless the analytics script is present.
function track(name) { try { window.goatcounter?.count?.({ path: `event-${name}`, event: true }); } catch { /* ignore */ } }

form.addEventListener('input', updateHint);
form.addEventListener('submit', e => { e.preventDefault(); run(Math.floor(Math.random() * 2 ** 31)); });
form.querySelector('button.go').disabled = false;

out.addEventListener('click', async e => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const act = btn.dataset.act;
  if (act === 'print') { track('print'); window.print(); }
  if (act === 'shuffle' && confirm('Replace these pairings with a new draw? The current one will be lost.')) run(Math.floor(Math.random() * 2 ** 31));
  if (act === 'clear' && confirm('Clear these pairings from this browser?')) {
    state = null; forget(); out.hidden = true; out.innerHTML = '';
    form.querySelector('button.go').focus();
  }
  if (act === 'copy') {
    try { await navigator.clipboard.writeText(asText()); btn.textContent = 'Copied'; track('copy'); }
    catch { btn.textContent = 'Copy failed: use Print'; }
    setTimeout(() => { btn.textContent = 'Copy as text'; }, 2000);
  }
});

if (!prefill()) restore();
updateHint();
