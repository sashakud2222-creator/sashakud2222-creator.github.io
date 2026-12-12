import { generate, stats, fullRounds, usableCourts } from './scheduler.js';

const KEY = 'faircourts:v1'; // everything stays in this browser's localStorage
const form = document.getElementById('rr-form');
const out = document.getElementById('rr-out');
const msg = document.getElementById('rr-msg');
const hint = document.getElementById('rr-hint');
const $ = sel => form.querySelector(sel);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lines = s => s.split(/\r?\n|,/).map(x => x.trim()).filter(Boolean);

let state = null; // { settings, labels, gender, schedule, scores }

function readForm() {
  const f = new FormData(form);
  const format = f.get('format');
  const int = (k, d) => { const v = parseInt(f.get(k), 10); return Number.isFinite(v) ? v : d; };
  return {
    format, courts: int('courts', 0), rounds: int('rounds', 0), minutes: int('minutes', 12),
    scoring: f.get('scoring'), names: f.get('names') || '', men: f.get('men') || '', women: f.get('women') || '',
    count: int('count', 0), menCount: int('menCount', 0), womenCount: int('womenCount', 0),
  };
}

// Returns { labels, gender } or throws a user-facing message.
function entries(s) {
  const fill = (list, count, word) => list.length ? list : Array.from({ length: count }, (_, i) => `${word} ${i + 1}`);
  let labels, gender = [];
  if (s.format === 'mixed') {
    const m = fill(lines(s.men), s.menCount, 'Man'), w = fill(lines(s.women), s.womenCount, 'Woman');
    labels = [...m, ...w];
    gender = [...m.map(() => 'm'), ...w.map(() => 'f')];
  } else {
    labels = fill(lines(s.names), s.count, s.format === 'fixed' ? 'Team' : 'Player');
  }
  if (labels.length > 64) throw new Error('Up to 64 entries are supported.');
  const seen = new Set();
  for (const l of labels) {
    const k = l.toLowerCase();
    if (seen.has(k)) throw new Error(`"${l}" is listed twice. Make each name unique (e.g. add an initial).`);
    seen.add(k);
  }
  return { labels, gender };
}

function updateHint() {
  const s = readForm();
  form.dataset.format = s.format;
  $('#names-label').textContent = s.format === 'fixed' ? 'Teams, one per line' : 'Player names, one per line';
  $('#count-label').textContent = s.format === 'fixed' ? 'or number of teams' : 'or number of players';
  // When names are typed, the count fields just mirror them.
  for (const [list, field] of [[s.names, 'count'], [s.men, 'menCount'], [s.women, 'womenCount']]) {
    const k = lines(list).length, el = form.elements[field];
    el.readOnly = k > 0;
    if (k) el.value = k;
  }
  let e;
  try { e = entries(s); } catch { hint.textContent = ''; return; }
  const n = e.labels.length;
  const fmt = s.format, gender = e.gender;
  const c = usableCourts({ n, courts: s.courts, format: fmt, gender });
  if (!n || !c) { hint.textContent = ''; return; }
  const full = fullRounds({ n, courts: s.courts, format: fmt, gender });
  const per = fmt === 'rotating' || fmt === 'mixed' ? 4 : 2;
  const sit = fmt === 'mixed' ? n - c * 4 : n - c * per;
  const what = fmt === 'rotating' ? 'partner everyone once' : fmt === 'mixed' ? 'partner every opposite-gender player once' : 'play everyone once';
  hint.textContent = `${c} court${c > 1 ? 's' : ''} in use, ${sit} sitting out each round. ` +
    `${full} rounds lets everyone ${what} (about ${Math.round(full * s.minutes / 5) * 5} min at ${s.minutes} min a game).` +
    (c < s.courts ? ` Not enough players to fill ${s.courts} courts.` : '');
}

function run(seed) {
  msg.textContent = '';
  const s = readForm();
  try {
    const { labels, gender } = entries(s);
    if (s.rounds > 60) throw new Error('Up to 60 rounds are supported.');
    const schedule = generate({ n: labels.length, courts: s.courts, rounds: s.rounds, format: s.format, gender, seed });
    state = { settings: s, labels, gender, seed, schedule, scores: {} };
    save();
    render();
    track('generate');
    out.querySelector('h2')?.focus();
  } catch (err) {
    msg.textContent = err.message;
  }
}

function render() {
  if (!state) { out.hidden = true; return; }
  const { labels, schedule, settings, scores } = state;
  const n = labels.length;
  const st = stats(schedule, n);
  const name = i => esc(labels[i]);
  const side = (ct, k) => schedule.size === 2 ? `${name(ct[2 * k])} &amp; ${name(ct[2 * k + 1])}` : name(ct[k]);
  const sideText = (ct, k) => schedule.size === 2 ? `${labels[ct[2 * k]]} & ${labels[ct[2 * k + 1]]}` : labels[ct[k]];
  const isDoubles = schedule.size === 2;
  const byeSpread = Math.max(...st.byes) - Math.min(...st.byes);

  const facts = [
    isDoubles && ['Repeat partners', st.repeatPartners === 0 ? 'none' : `${st.repeatPartners}`],
    ['Most games vs. the same opponent', st.maxOpp],
    ['Games each', st.gamesMin === st.gamesMax ? st.gamesMin : `${st.gamesMin}–${st.gamesMax}`],
    st.byes.some(Boolean) && ['Sit-outs each', byeSpread ? `${Math.min(...st.byes)}–${Math.max(...st.byes)}` : Math.max(...st.byes)],
    st.byes.some(Boolean) && ['Back-to-back sit-outs', st.maxSitRun > 1 ? 'some' : 'none'],
  ].filter(Boolean);

  let html = `<div class="out-head">
    <h2 tabindex="-1">${schedule.rounds.length} rounds · ${schedule.courts} court${schedule.courts > 1 ? 's' : ''} · ${n} ${settings.format === 'fixed' ? 'teams' : 'players'}</h2>
    <div class="actions no-print">
      <button type="button" data-act="print">Print</button>
      <button type="button" data-act="copy">Copy as text</button>
      <button type="button" data-act="shuffle">Reshuffle</button>
      <button type="button" data-act="clear" class="quiet">Clear</button>
    </div></div>
    <dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <ol class="rounds">`;
  schedule.rounds.forEach((rd, r) => {
    html += `<li class="round"><h3>Round ${r + 1}</h3><table class="courts"><tbody>`;
    rd.courts.forEach((ct, c) => {
      const sc = scores[`${r}-${c}`] || ['', ''];
      const lab = k => `Round ${r + 1}, court ${c + 1}, score for ${sideText(ct, k)}`;
      html += `<tr><th scope="row">Court ${c + 1}</th>
        <td class="side">${side(ct, 0)}</td>
        <td class="score"><input inputmode="numeric" pattern="[0-9]*" maxlength="3" data-r="${r}" data-c="${c}" data-k="0" value="${esc(sc[0])}" aria-label="${esc(lab(0))}"></td>
        <td class="vs" aria-hidden="true">vs</td>
        <td class="score"><input inputmode="numeric" pattern="[0-9]*" maxlength="3" data-r="${r}" data-c="${c}" data-k="1" value="${esc(sc[1])}" aria-label="${esc(lab(1))}"></td>
        <td class="side">${side(ct, 1)}</td></tr>`;
    });
    html += `</tbody></table>`;
    if (rd.sit.length) html += `<p class="sit"><span>Sitting out</span> ${rd.sit.map(name).join(', ')}</p>`;
    html += `</li>`;
  });
  html += `</ol><section class="standings" aria-labelledby="st-h"><h2 id="st-h">Standings</h2><div id="st-body"></div></section>`;
  out.innerHTML = html;
  out.hidden = false;
  renderStandings();
}

function renderStandings() {
  const box = out.querySelector('#st-body');
  const { labels, schedule, scores, settings } = state;
  const rows = labels.map((l, i) => ({ i, l, p: 0, w: 0, d: 0, pf: 0, pa: 0 }));
  let entered = 0;
  schedule.rounds.forEach((rd, r) => rd.courts.forEach((ct, c) => {
    const sc = scores[`${r}-${c}`];
    if (!sc || sc[0] === '' || sc[1] === '') return;
    entered++;
    const a = +sc[0], b = +sc[1], half = schedule.size === 2 ? 2 : 1;
    ct.forEach((p, idx) => {
      const mine = idx < half ? a : b, theirs = idx < half ? b : a, row = rows[p];
      row.p++; row.pf += mine; row.pa += theirs;
      if (mine > theirs) row.w++; else if (mine === theirs) row.d++;
    });
  }));
  if (!entered) { box.innerHTML = '<p class="empty">Enter scores above and the table fills in here. Scores are saved in this browser only.</p>'; return; }
  const per = (x, p) => p ? x / p : 0;
  const byPoints = settings.scoring === 'points';
  rows.sort((x, y) => (!x.p - !y.p) || (byPoints
    ? per(y.pf, y.p) - per(x.pf, x.p) || per(y.pf - y.pa, y.p) - per(x.pf - x.pa, x.p)
    : per(y.w + y.d / 2, y.p) - per(x.w + x.d / 2, x.p) || per(y.pf - y.pa, y.p) - per(x.pf - x.pa, x.p) || y.pf - x.pf));
  const f1 = x => (Math.round(x * 10) / 10).toString();
  box.innerHTML = `<p class="note">${entered} of ${schedule.rounds.reduce((s, rd) => s + rd.courts.length, 0)} games scored. Ranked by ${byPoints ? 'points per game, then point difference per game' : 'win %, then point difference per game'} so sit-outs do not count against anyone.</p>
  <div class="table-wrap" tabindex="0" role="region" aria-label="Table, scrolls sideways on small screens"><table class="st"><thead><tr><th scope="col">#</th><th scope="col">Name</th><th scope="col">Played</th><th scope="col">Won</th><th scope="col">Points for</th><th scope="col">Against</th><th scope="col">${byPoints ? 'Pts / game' : 'Win %'}</th></tr></thead><tbody>
  ${rows.map((r, k) => `<tr><td>${k + 1}</td><th scope="row">${esc(r.l)}</th><td>${r.p}</td><td>${r.w}</td><td>${r.pf}</td><td>${r.pa}</td><td>${byPoints ? f1(per(r.pf, r.p)) : Math.round(per(r.w + r.d / 2, r.p) * 100) + '%'}</td></tr>`).join('')}
  </tbody></table></div>`;
}

function asText() {
  const { labels, schedule } = state;
  const side = (ct, k) => schedule.size === 2 ? `${labels[ct[2 * k]]} & ${labels[ct[2 * k + 1]]}` : labels[ct[k]];
  return schedule.rounds.map((rd, r) => [`Round ${r + 1}`,
    ...rd.courts.map((ct, c) => `  Court ${c + 1}: ${side(ct, 0)} vs ${side(ct, 1)}`),
    ...(rd.sit.length ? [`  Sitting out: ${rd.sit.map(i => labels[i]).join(', ')}`] : [])].join('\n')).join('\n\n');
}

function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage full or blocked: app still works, just not saved */ } }

function restore() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!s?.schedule?.rounds) return;
    state = s;
    for (const [k, v] of Object.entries(s.settings)) {
      const el = form.elements[k];
      if (!el) continue;
      if (el instanceof RadioNodeList) { for (const r of el) r.checked = r.value === v; } else el.value = v;
    }
    render();
  } catch { localStorage.removeItem(KEY); }
}

// Prefill from links such as /?players=8&courts=2&rounds=7 (counts only, never names).
function prefill() {
  const q = new URLSearchParams(location.search);
  if (![...q.keys()].length) return false;
  const set = (name, v) => { if (v && /^\d{1,2}$/.test(v)) form.elements[name].value = v; };
  set('count', q.get('players')); set('courts', q.get('courts')); set('rounds', q.get('rounds'));
  const fmt = q.get('format');
  if (fmt) for (const r of form.elements.format) r.checked = r.value === fmt;
  return true;
}

// Privacy-safe usage counter: event name only, no inputs. No-op unless an analytics script defines it.
function track(name) { try { window.goatcounter?.count?.({ path: `event-${name}`, event: true }); } catch { /* ignore */ } }

form.addEventListener('input', e => { if (e.target.name !== 'rounds') autoRounds(e.target); updateHint(); });
form.addEventListener('submit', e => { e.preventDefault(); run(Math.floor(Math.random() * 2 ** 31)); });

// Keep rounds at the "everyone once" value until the user edits it, capped to a typical session.
function autoRounds(target) {
  if (form.dataset.roundsTouched || target?.name === 'minutes' || target?.name === 'scoring') return;
  const s = readForm();
  try {
    const { labels, gender } = entries(s);
    const full = fullRounds({ n: labels.length, courts: s.courts, format: s.format, gender });
    if (full) form.elements.rounds.value = Math.min(full, 12);
  } catch { /* hint shows nothing until input is valid */ }
}
form.elements.rounds.addEventListener('input', () => { form.dataset.roundsTouched = '1'; });

out.addEventListener('input', e => {
  const t = e.target;
  if (!t.matches('input[data-r]')) return;
  t.value = t.value.replace(/\D/g, '').slice(0, 3);
  const k = `${t.dataset.r}-${t.dataset.c}`;
  const cur = state.scores[k] || ['', ''];
  cur[+t.dataset.k] = t.value;
  state.scores[k] = cur;
  save();
  renderStandings();
});

out.addEventListener('click', async e => {
  const act = e.target.closest('button[data-act]')?.dataset.act;
  if (!act) return;
  if (act === 'print') { track('print'); window.print(); }
  if (act === 'shuffle') {
    if (Object.keys(state.scores).length && !confirm('Reshuffling clears the scores you entered. Continue?')) return;
    run(Math.floor(Math.random() * 2 ** 31));
  }
  if (act === 'clear') {
    if (!confirm('Clear this schedule and its scores from this browser?')) return;
    state = null; localStorage.removeItem(KEY); out.hidden = true; out.innerHTML = '';
    form.querySelector('button[type=submit]').focus();
  }
  if (act === 'copy') {
    try { await navigator.clipboard.writeText(asText()); e.target.textContent = 'Copied'; track('copy'); }
    catch { e.target.textContent = 'Copy failed – use Print'; }
    setTimeout(() => { e.target.textContent = 'Copy as text'; }, 2000);
  }
});

if (prefill()) { form.dataset.roundsTouched = new URLSearchParams(location.search).get('rounds') ? '1' : ''; autoRounds(); updateHint(); }
else { autoRounds(); updateHint(); restore(); updateHint(); }
