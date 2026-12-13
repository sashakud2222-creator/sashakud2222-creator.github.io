// Shift-pattern engine. Pure, shared by the browser, build.mjs and the tests.
// Dates are integer day numbers (days since 1970-01-01, proleptic Gregorian, UTC). No local time is ever used,
// so daylight-saving changes and the user's time zone cannot move a shift by a day.
const DAY = 864e5;
export const mod = (a, n) => ((a % n) + n) % n;
export const dayOf = (y, m, d) => Date.UTC(y, m - 1, d) / DAY;
export function fromDay(n) {
  const t = new Date(n * DAY), y = t.getUTCFullYear(), m = t.getUTCMonth() + 1, d = t.getUTCDate();
  return { y, m, d, iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` };
}
export function toDay(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso).trim());
  if (!m) return NaN;
  const n = dayOf(+m[1], +m[2], +m[3]);
  return fromDay(n).iso === m[0] ? n : NaN; // rejects 2027-02-30
}
export const weekday = n => mod(n + 4, 7); // 0 = Sunday; 1970-01-01 was a Thursday
export const daysInMonth = (y, m) => dayOf(y, m + 1, 1) - dayOf(y, m, 1);
export const MIN_YEAR = 1900, MAX_YEAR = 2200;
export const CREW_IDS = ['A', 'B', 'C', 'D', 'E', 'F'];
export const CODE_NAME = { D: 'day', N: 'night', W: '24-hour', K: 'Kelly day' };

// cycle: one character per day. D day, N night, W 24-hour, - off.
// crews: [id, offset, as]. A crew is on day 1 of the cycle `offset` days after the start date. `as` turns every on-day into that code.
const P = (name, cycle, crews, hours, day1) => ({ name, cycle, crews, hours, day1 });
export const PATTERNS = {
  '24-48': P('24/48 (24 on, 48 off)', 'W--', [['A', 0], ['B', 1], ['C', 2]], 24, 'a day crew A starts a 24-hour shift'),
  '48-96': P('48/96 (48 on, 96 off)', 'WW----', [['A', 0], ['B', 2], ['C', 4]], 24, 'the first day of a 48-hour block for crew A'),
  '24-72': P('24/72 (24 on, 72 off)', 'W---', [['A', 0], ['B', 1], ['C', 2], ['D', 3]], 24, 'a day crew A starts a 24-hour shift'),
  pitman: P('Pitman 2-2-3, fixed days and nights', 'DD--DDD--DD---', [['A', 0], ['B', 7], ['C', 0, 'N'], ['D', 7, 'N']], 12, 'the first of the 2 days crew A works (C works the same dates on nights)'),
  'pitman-rot': P('Pitman 2-2-3, rotating days and nights (28 days)', 'DD--DDD--DD---NN--NNN--NN---', [['A', 0], ['B', 7], ['C', 14], ['D', 21]], 12, 'the first of the 2 days crew A works, before 2 weeks of days and 2 weeks of nights'),
  dupont: P('DuPont (4 weeks)', 'NNNN---DDD-NNN---DDDD-------', [['A', 0], ['B', 7], ['C', 14], ['D', 21]], 12, 'the first of the 4 nights crew A works'),
  '4on4off': P('4 on 4 off, fixed days and nights', 'DDDD----', [['A', 0], ['B', 4], ['C', 0, 'N'], ['D', 4, 'N']], 12, 'the first of the 4 days crew A works (C works the same dates on nights)'),
  '4on4off-rot': P('4 on 4 off, rotating (4 days, 4 off, 4 nights, 4 off)', 'DDDD----NNNN----', [['A', 0], ['B', 4], ['C', 8], ['D', 12]], 12, 'the first of the 4 days crew A works'),
  '2-2-4': P('2-2-4 (2 days, 2 nights, 4 off)', 'DDNN----', [['A', 0], ['B', 2], ['C', 4], ['D', 6]], 12, 'the first of the 2 days crew A works'),
  '5-2': P('5/2 (5 on, 2 off)', 'DDDDD--', [['A', 0]], 8, 'the first workday of a week, usually a Monday'),
  custom: P('Custom cycle', '', [], 12, 'day 1 of your cycle for crew A'),
};

export function parseCycle(str) {
  const s = String(str ?? '').toUpperCase().replace(/[\s,]+/g, '').replace(/[O._]/g, '-');
  if (!s) return { error: 'Type the cycle, one letter per day, for example DDNN----.' };
  const bad = s.replace(/[DNW-]/g, '');
  if (bad) return { error: `Use only D (day), N (night), W (24-hour) and O or - (off). Not allowed: ${[...new Set(bad)].join(' ').slice(0, 20)}` };
  if (s.length < 2 || s.length > 42) return { error: `The cycle must be 2 to 42 days long. This one is ${s.length}.` };
  if (!/[DNW]/.test(s)) return { error: 'The cycle needs at least one working day (D, N or W).' };
  return { cycle: s };
}

const int = v => (/^-?\d+$/.test(String(v).trim()) ? +v : NaN);

// settings -> plan, or { errs: [[field, message]] }
export function plan(s) {
  const errs = [], pat = PATTERNS[s.p];
  if (!pat) return { errs: [['p', 'Pick a pattern.']] };
  let { cycle, crews } = pat;
  if (s.p === 'custom') {
    const c = parseCycle(s.cyc), n = int(s.n), step = int(s.step);
    if (c.error) errs.push(['cyc', c.error]); else cycle = c.cycle;
    if (!(n >= 1 && n <= 6)) errs.push(['n', 'Choose 1 to 6 crews.']);
    if (!(step >= 0 && step <= 41)) errs.push(['step', 'Enter 0 to 41 days.']);
    crews = CREW_IDS.slice(0, n >= 1 && n <= 6 ? n : 1).map((id, i) => [id, i * (step || 0)]);
  }
  const anchor = toDay(s.a), ay = Number.isFinite(anchor) ? fromDay(anchor).y : 0;
  if (!(ay >= MIN_YEAR && ay <= MAX_YEAR)) errs.push(['a', `Enter a real date between ${MIN_YEAR} and ${MAX_YEAR}.`]);
  const hours = int(s.h);
  if (!(hours >= 1 && hours <= 24)) errs.push(['h', 'Hours per shift must be a whole number from 1 to 24.']);
  const every = int(s.ke ?? 0), group = int(s.kg ?? 1);
  if (!(every === 0 || (every >= 2 && every <= 30))) errs.push(['ke', 'Kelly day must be every 2 to 30 shifts, or none.']);
  else if (every && !(group >= 1 && group <= every)) errs.push(['kg', `Kelly group must be 1 to ${every}.`]);
  if (errs.length) return { errs };
  const onBefore = [0];
  for (const ch of cycle) onBefore.push(onBefore.at(-1) + (ch === '-' ? 0 : 1));
  const me = CREW_IDS.indexOf(s.me);
  return {
    errs, name: pat.name, cycle, len: cycle.length, hours, anchor, onBefore, perCycle: onBefore.at(-1),
    crews: crews.map(([id, off, as]) => ({ id, off, as })), me: me >= 0 && me < crews.length ? me : 0,
    kelly: every ? { every, group } : null,
  };
}

// Phase of a crew on a day: 0 = day 1 of the cycle. Works for any day before or after the start date.
const phase = (pl, i, day) => day - pl.anchor - pl.crews[i].off;

// Shift number of crew i on a working day: 0 = its first shift on or after its own day 1 (negative before that).
export function shiftIndex(pl, i, day) {
  const p = phase(pl, i, day);
  return Math.floor(p / pl.len) * pl.perCycle + pl.onBefore[mod(p, pl.len)];
}

// Kelly day rule: every `every`-th shift of your crew is your day off. Shifts are numbered 1, 2, 3, ... from the
// crew's first shift on or after its day 1 (each working day counts as one shift); Kelly group g takes shifts
// g, g + every, g + 2 x every, ... and the count continues backwards before the start date. Only your crew (pl.me) gets K.
export function code(pl, i, day, kelly = true) {
  const c = pl.crews[i];
  let ch = pl.cycle[mod(phase(pl, i, day), pl.len)];
  if (ch === '-') return '-';
  if (c.as) ch = c.as;
  if (kelly && pl.kelly && i === pl.me && mod(shiftIndex(pl, i, day), pl.kelly.every) === pl.kelly.group - 1) return 'K';
  return ch;
}

// Crews working a day, day/24-hour crews before night crews: [[crewIndex, code]]
export function onDuty(pl, day) {
  const out = [];
  pl.crews.forEach((_, i) => { const ch = code(pl, i, day); if (ch !== '-') out.push([i, ch]); });
  return out.sort((a, b) => (a[1] === 'N') - (b[1] === 'N'));
}

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
// Days after which your own schedule (with Kelly days) repeats.
export const period = pl => pl.len * (pl.kelly ? pl.kelly.every / gcd(pl.perCycle, pl.kelly.every) : 1);

export function coverage(pl) {
  const rows = [];
  for (let t = 0; t < pl.len; t++) {
    const r = { D: 0, N: 0, W: 0 };
    pl.crews.forEach((_, i) => { const ch = code(pl, i, pl.anchor + t, false); if (ch !== '-') r[ch]++; });
    rows.push(r);
  }
  const key = r => `${r.W} ${r.D} ${r.N}`, same = rows.every(r => key(r) === key(rows[0]));
  const empty = rows.filter(r => !r.D && !r.N && !r.W).length;
  const crews = n => `${n} crew${n === 1 ? '' : 's'}`;
  if (same) {
    const r = rows[0], parts = [];
    if (r.W) parts.push(`${crews(r.W)} on 24-hour duty`);
    if (r.D) parts.push(r.N ? `${r.D} day ${r.D === 1 ? 'crew' : 'crews'}` : `${crews(r.D)} on days`);
    if (r.N) parts.push(`${r.N} night ${r.N === 1 ? 'crew' : 'crews'}`);
    return { even: true, empty, text: `Every day: ${parts.join(' and ')}` };
  }
  const tot = rows.map(r => r.D + r.N + r.W);
  return { even: false, empty, text: empty ? `Gaps: nobody works on ${empty} of the ${pl.len} days in the cycle` : `Uneven: ${Math.min(...tot)} to ${Math.max(...tot)} crews work per day` };
}

// Your crew's hours: average per week, and the fewest and most in one workweek starting on weekday ws
// (0 Sunday, 1 Monday). Kelly days count as off. Checks every distinct week: lcm(period, 7) days.
export function hours(pl, ws = 0) {
  const avg = pl.hours * pl.perCycle / pl.len * 7 * (pl.kelly ? (pl.kelly.every - 1) / pl.kelly.every : 1);
  const P = period(pl), start = pl.anchor + mod(ws - weekday(pl.anchor), 7);
  let min = Infinity, max = 0;
  for (let w = 0; w < P / gcd(P, 7); w++) {
    let n = 0;
    for (let j = 0; j < 7; j++) { const ch = code(pl, pl.me, start + 7 * w + j); if (ch !== '-' && ch !== 'K') n++; }
    min = Math.min(min, n);
    max = Math.max(max, n);
  }
  return { avg, min: min * pl.hours, max: max * pl.hours, period: P };
}

// Count codes for one crew between two days (to exclusive).
export function tally(pl, i, from, to) {
  const t = { D: 0, N: 0, W: 0, K: 0, '-': 0 };
  for (let d = from; d < to; d++) t[code(pl, i, d)]++;
  return t;
}

// Weeks of a month: arrays of 7 day numbers, null outside the month. ws: 0 = Sunday first, 1 = Monday first.
export function monthWeeks(y, m, ws = 0) {
  const first = dayOf(y, m, 1), n = daysInMonth(y, m), lead = mod(weekday(first) - ws, 7), weeks = [];
  for (let k = -lead; k < n; k += 7) weeks.push(Array.from({ length: 7 }, (_, j) => (k + j >= 0 && k + j < n ? first + k + j : null)));
  return weeks;
}

// ---- iCalendar (RFC 5545)
export const escText = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
export const cleanLabel = s => String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
const enc = new TextEncoder();
// Lines longer than 75 octets are folded: CRLF + one space, never splitting a UTF-8 character.
export function fold(line) {
  let out = '', n = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (n + b > 75) { out += '\r\n '; n = 1; }
    out += ch;
    n += b;
  }
  return out;
}
const ymd = day => fromDay(day).iso.replace(/-/g, '');
function fnv(s) {
  let h = 0x811c9dc5;
  for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}

// All-day events for your crew from day `from` to `to` (exclusive). Runs of the same code merge into one event.
// UIDs depend only on the schedule (pattern, start date, crew, Kelly rule) and the event's first day, so the same
// settings exported twice give the same UIDs and a calendar app updates events instead of duplicating them.
export function ics(pl, from, to, { label = '', stamp = '19700101T000000Z' } = {}) {
  const crew = pl.crews[pl.me], lab = cleanLabel(label), sig = fnv(JSON.stringify([pl.cycle, crew.off, crew.as || '', pl.anchor, pl.kelly, crew.id]));
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ShiftWall//Shift calendar 1.0//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${escText(`${lab || 'Shifts'} – crew ${crew.id}`)}`];
  for (let d = from; d < to;) {
    const ch = code(pl, pl.me, d);
    let e = d + 1;
    while (e < to && code(pl, pl.me, e) === ch) e++;
    if (ch !== '-') {
      const n = e - d, what = ch === 'K' ? (n > 1 ? `${n} Kelly days off` : 'Kelly day off') : `${n > 1 ? n + ' ' : ''}${CODE_NAME[ch]} shift${n > 1 ? 's' : ''}`;
      lines.push('BEGIN:VEVENT', `UID:${ymd(d)}-${crew.id}-${ch}-${sig}@shiftwall`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${ymd(d)}`, `DTEND;VALUE=DATE:${ymd(e)}`,
        `SUMMARY:${escText(`${lab ? lab + ': ' : ''}Crew ${crew.id} ${what}`)}`,
        `DESCRIPTION:${escText(`${pl.name}. ${ch === 'K' ? `Your crew works, you are off (Kelly every ${pl.kelly.every} shifts, group ${pl.kelly.group}).` : `${pl.hours} h per shift.`} A night shift is shown on the date it starts. All-day event: no times.`)}`,
        `TRANSP:${ch === 'K' ? 'TRANSPARENT' : 'OPAQUE'}`, 'END:VEVENT');
    }
    d = e;
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
