// HTML for the month view, the one-page year and the legend. Shared by build.mjs (pre-rendered default) and app.js.
import { monthWeeks, onDuty, code, fromDay, weekday, CODE_NAME, coverage, hours, tally, dayOf, cleanLabel } from './shifts.js';

export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const sr = t => `<span class="sr"> ${t}</span>`;
const cls = (i, ch) => `c${i}${ch === 'N' ? ' n' : ch === 'K' ? ' k' : ''}`;
const head = (ws, len) => `<thead><tr>${Array.from({ length: 7 }, (_, j) => { const w = WD[(j + ws) % 7]; return `<th scope="col"><abbr title="${w}">${w.slice(0, len)}</abbr></th>`; }).join('')}</tr></thead>`;
const chipWord = (pl, i, ch) => ch === 'K' ? `crew ${pl.crews[i].id} works, your Kelly day` : `${CODE_NAME[ch]} shift`;

export function monthHtml(pl, y, m, ws = 0, today = null) {
  const rows = monthWeeks(y, m, ws).map(w => `<tr>${w.map(d => {
    if (d === null) return '<td class="x"></td>';
    const chips = onDuty(pl, d).map(([i, ch]) => `<span class="ch ${cls(i, ch)}">${pl.crews[i].id}${sr(chipWord(pl, i, ch))}</span>`).join('');
    return `<td${d === today ? ' class="today" aria-current="date"' : ''}><span class="dn">${fromDay(d).d}</span><span class="chips">${chips}</span></td>`;
  }).join('')}</tr>`).join('');
  return `<table class="month"><caption>${MONTHS[m - 1]} ${y}</caption>${head(ws, 3)}<tbody>${rows}</tbody></table>`;
}

// mode 'all': every crew in each day cell. mode 'mine': only your crew, the cell shaded by its shift.
export function yearHtml(pl, y, mode, ws = 0) {
  return `<div class="year ${mode}">${MONTHS.map((name, k) => {
    const rows = monthWeeks(y, k + 1, ws).map(w => `<tr>${w.map(d => {
      if (d === null) return '<td class="x"></td>';
      const n = fromDay(d).d;
      if (mode === 'mine') {
        const ch = code(pl, pl.me, d);
        return ch === '-' ? `<td>${n}</td>` : `<td class="on ${cls(pl.me, ch)}">${n}${sr(chipWord(pl, pl.me, ch))}</td>`;
      }
      return `<td><span class="dn">${n}</span><span class="sts">${onDuty(pl, d).map(([i, ch]) => `<span class="st ${cls(i, ch)}">${pl.crews[i].id}${sr(chipWord(pl, i, ch))}</span>`).join('')}</span></td>`;
    }).join('')}</tr>`).join('');
    return `<table class="mini"><caption>${name}</caption>${head(ws, 2)}<tbody>${rows}</tbody></table>`;
  }).join('')}</div>`;
}

export function legendHtml(pl, mode) {
  const crews = mode === 'mine' ? [pl.me] : pl.crews.map((_, i) => i);
  const codes = new Set(pl.crews.flatMap((c, i) => [...new Set(pl.cycle.replace(/-/g, ''))].map(ch => c.as || ch)));
  const items = crews.map(i => `<li><span class="sw c${i}">${pl.crews[i].id}</span>Crew ${pl.crews[i].id}${mode === 'mine' ? ' (you)' : ''}</li>`);
  if (codes.has('D') || codes.has('W')) items.push(`<li><span class="sw c${pl.me}">${pl.crews[pl.me].id}</span>${codes.has('N') ? 'Light: ' : ''}${codes.has('W') && codes.has('D') ? 'day or 24-hour' : codes.has('W') ? '24-hour' : 'day'} shift</li>`);
  if (codes.has('N')) items.push(`<li><span class="sw c${pl.me} n">${pl.crews[pl.me].id}</span>Dark: night shift (on the date it starts)</li>`);
  if (pl.kelly) items.push(`<li><span class="sw c${pl.me} k">${pl.crews[pl.me].id}</span>Dashed: your Kelly day off</li>`);
  return `<ul class="legend">${items.join('')}</ul>`;
}

// The printable sheet: title line, legend and the chosen view.
export function sheetHtml(pl, v) {
  const lab = cleanLabel(v.label), me = pl.crews[pl.me].id;
  const what = v.view === 'month' ? `${MONTHS[v.m - 1]} ${v.y}` : `${v.y}`;
  const title = `${lab || pl.name} – ${v.view === 'mine' ? `crew ${me}, ` : ''}${what}`;
  const sub = [pl.name, `Day 1: ${fromDay(pl.anchor).iso}`, pl.kelly ? `Kelly every ${pl.kelly.every} shifts, group ${pl.kelly.group} (crew ${me})` : ''].filter(Boolean).join(' · ');
  const body = v.view === 'month' ? monthHtml(pl, v.y, v.m, v.ws, v.today) : yearHtml(pl, v.y, v.view === 'mine' ? 'mine' : 'all', v.ws);
  return `<div class="sheet ${v.paper} v-${v.view}"><div class="shead"><h2 id="sheet-h" tabindex="-1">${esc(title)}</h2><p>${esc(sub)}</p></div>${legendHtml(pl, v.view === 'mine' ? 'mine' : 'all')}${body}</div>`;
}

const hrs = n => `${+n.toFixed(1)} h`;
export function factsHtml(pl, v) {
  const cov = coverage(pl), h = hours(pl, v.ws), me = pl.crews[pl.me].id;
  const t = tally(pl, pl.me, dayOf(v.y, 1, 1), dayOf(v.y + 1, 1, 1)), worked = t.D + t.N + t.W;
  const rows = [
    ['Cycle', `${pl.len} days, ${pl.crews.length} crew${pl.crews.length > 1 ? 's' : ''}`],
    ['Coverage', cov.text],
    [`Crew ${me} average`, `${hrs(h.avg)} a week`],
    [`Crew ${me} per workweek`, h.min === h.max ? hrs(h.min) : `${hrs(h.min)} to ${hrs(h.max)}`],
    [`Crew ${me} in ${v.y}`, `${worked} shifts${pl.kelly ? `, ${t.K} Kelly days` : ''}`],
    ['Your schedule repeats', `every ${h.period} days`],
  ];
  return rows.map(([k, val]) => `<div><dt>${esc(k)}</dt><dd>${esc(val)}</dd></div>`).join('');
}

export function todayText(pl, day) {
  const on = onDuty(pl, day).map(([i, ch]) => ch === 'K' ? `crew ${pl.crews[i].id} (your Kelly day)` : `crew ${pl.crews[i].id} on ${CODE_NAME[ch]} shift`);
  const { y, m, d } = fromDay(day);
  return `Today, ${WD[weekday(day)]} ${MONTHS[m - 1]} ${d}, ${y}: ${on.length ? on.join(', ') : 'nobody on duty'}.`;
}

// One full cycle, crews as rows and days as columns, starting at day 1 (no Kelly days).
export function cycleChart(pl, caption) {
  const days = Array.from({ length: pl.len }, (_, t) => pl.anchor + t);
  const letter = { D: 'D', N: 'N', W: '24', '-': '' };
  return `<div class="table-wrap" tabindex="0" role="region" aria-label="${esc(caption)}"><table class="chart"><caption>${esc(caption)}</caption>` +
    `<thead><tr><th scope="col">Crew</th>${days.map((_, t) => `<th scope="col">${t + 1}</th>`).join('')}</tr></thead><tbody>` +
    pl.crews.map((c, i) => `<tr><th scope="row">${c.id}</th>${days.map(d => { const ch = code(pl, i, d, false); return ch === '-' ? '<td><span aria-hidden="true">·</span><span class="sr">off</span></td>' : `<td class="on ${cls(i, ch)}">${letter[ch]}${sr(CODE_NAME[ch])}</td>`; }).join('')}</tr>`).join('') +
    '</tbody></table></div>';
}

