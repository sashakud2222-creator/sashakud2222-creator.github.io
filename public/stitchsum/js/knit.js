// Stitchsum engine: pure functions shared by the browser (app.js) and the build (build.mjs).
// Every result carries `steps` (the arithmetic, in words) so the page can show its working.

// use = stitches the operation consumes, make = stitches it leaves on the needle/hook.
export const METHODS = {
  M1: { kind: 'inc', use: 0, make: 1, abbr: 'M1', name: 'make one (lifted bar), worked between stitches' },
  kfb: { kind: 'inc', use: 1, make: 2, abbr: 'kfb', name: 'knit front and back of the same stitch' },
  yo: { kind: 'inc', use: 0, make: 1, abbr: 'yo', name: 'yarn over (leaves a small hole)' },
  k2tog: { kind: 'dec', use: 2, make: 1, abbr: 'k2tog', name: 'knit 2 together (leans right)' },
  ssk: { kind: 'dec', use: 2, make: 1, abbr: 'ssk', name: 'slip, slip, knit (leans left)' },
  p2tog: { kind: 'dec', use: 2, make: 1, abbr: 'p2tog', name: 'purl 2 together' },
  cinc: { kind: 'inc', use: 1, make: 2, crochet: true, name: 'two stitches in the same stitch' },
  cdec: { kind: 'dec', use: 2, make: 1, crochet: true, name: 'two stitches worked together' },
};
export const CROCHET_STITCHES = ['sc', 'hdc', 'dc'];

const fmt = x => Number.isInteger(x) ? String(x) : x.toFixed(2).replace(/0$/, '');
const cap = s => s.replace(/[a-z]/, c => c.toUpperCase());
const isInt = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;

function words(method, st) {
  const m = METHODS[method];
  if (!m.crochet) return { op: m.abbr, plain: n => `${method === 'p2tog' ? 'p' : 'k'}${n}` };
  return {
    op: m.kind === 'inc' ? `2 ${st} in next st` : `${st}2tog`,
    plain: n => n === 1 ? `${st} in next st` : `${st} in next ${n} sts`,
  };
}

// Even spread of P plain stitches around C operations.
// Split a long gap across the edges. A flat M1 needs a stitch on either side of the bar.
function spreadRuns(P, C, flat) {
  const edge = flat ? Math.ceil(P / C) : 0, gaps = flat ? C - 1 : C;
  const runs = flat ? [Math.floor(edge / 2)] : [];
  const before = i => Math.floor(i * (P - edge) / gaps);
  for (let i = 1; i <= gaps; i++) runs.push(before(i) - before(i - 1));
  return { runs, tail: Math.ceil(edge / 2) };
}

// Same gaps, but the longer ones worked as one block: fewer pieces to read.
function groupedRuns(spread, flat) {
  const inner = flat ? spread.runs.slice(1) : spread.runs.slice();
  inner.sort((a, b) => b - a);
  return { runs: flat ? [spread.runs[0], ...inner] : inner, tail: spread.tail };
}

function rle(runs) {
  const g = [];
  for (const r of runs) g.length && g[g.length - 1].run === r ? g[g.length - 1].n++ : g.push({ run: r, n: 1 });
  return g;
}
const same = (a, b) => a.run === b.run && a.n === b.n;
// Smallest p so that groups is groups[0..p) repeated (at least twice).
function period(groups) {
  for (let p = 2; p <= groups.length / 2; p++) {
    if (groups.length % p) continue;
    if (groups.every((g, i) => same(g, groups[i % p]))) return p;
  }
  return 0;
}

// Turn a layout into pattern text. Returns { text, pieces } (pieces = how many items a knitter reads).
function write({ runs, tail }, w) {
  const unit = r => (r > 0 ? `${w.plain(r)}, ` : '') + w.op;
  const groupText = g => g.n === 1 ? unit(g.run) : `[${unit(g.run)}] ${g.n} times`;
  const groups = rle(runs);
  let parts = [], pieces;
  // try a repeating body, with or without a different first group (the flat edge)
  for (const skip of [0, 1]) {
    const rest = groups.slice(skip), p = period(rest);
    if (p) {
      const body = rest.slice(0, p).map(groupText).join(', ');
      parts = [...groups.slice(0, skip).map(groupText), `*${body}; rep from * ${rest.length / p - 1} more times (${rest.length / p} in all)`];
      pieces = skip + p;
      break;
    }
  }
  if (!parts.length) {
    const lone = groups.length === 1 && groups[0].n > 1;
    parts = lone ? [`*${unit(groups[0].run)}; rep from * ${groups[0].n - 1} more times (${groups[0].n} in all)`] : groups.map(groupText);
    pieces = groups.length;
  }
  if (tail > 0) { parts.push(w.plain(tail)); pieces++; }
  return { text: cap(parts.join(', ')), pieces };
}

/**
 * Increase or decrease evenly across one row (flat) or round.
 * change: + to increase, - to decrease. method: key of METHODS. st: crochet stitch for crochet methods.
 */
export function evenly({ sts, change, flat = false, method = 'M1', st = 'sc' }) {
  const m = METHODS[method];
  const where = flat ? 'row' : 'round';
  if (!Object.hasOwn(METHODS, method)) return { error: 'Choose an increase or decrease method.' };
  if (m.crochet && !CROCHET_STITCHES.includes(st)) return { error: 'Choose sc, hdc or dc.' };
  if (!isInt(sts, 1, 5000)) return { error: 'Enter how many stitches you have now: a whole number from 1 to 5000.' };
  if (!Number.isInteger(change)) return { error: 'Enter a whole number of stitches to add or remove.' };
  if (change === 0) return { error: `The counts are the same, so there is nothing to spread: work the ${where} as set.` };
  const C = Math.abs(change), T = sts + change;
  const kind = change > 0 ? 'inc' : 'dec';
  if (kind !== m.kind) return { error: `${kind === 'inc' ? 'Pick an increase' : 'Pick a decrease'} method for this change.` };
  const label = m.crochet ? words(method, st).op : m.abbr;
  if (kind === 'dec' && C * 2 > sts) {
    return { error: `Each ${label} uses 2 stitches, so ${sts} sts allow at most ${Math.floor(sts / 2)} decreases in one ${where} (down to ${sts - Math.floor(sts / 2)} sts). Work the rest on a second ${where}.` };
  }
  if (kind === 'inc' && C > sts) {
    return { error: `That more than doubles the stitches. One ${where} can add at most ${sts} (one increase per stitch); split the rest over another ${where}.` };
  }
  if (flat && method === 'M1' && C === sts) {
    return { error: `A flat row of ${sts} stitches has only ${sts - 1} bars between stitches for M1. Choose kfb to double the stitch count.` };
  }
  const P = sts - C * m.use;
  const spread = spreadRuns(P, C, flat);
  const w = words(method, st);
  const a = write(spread, w), grouped = groupedRuns(spread, flat), b = write(grouped, w);
  const pick = a.pieces <= b.pieces ? spread : grouped;
  const text = (a.pieces <= b.pieces ? a : b).text;

  // Gaps between neighbouring operations, counted in original stitches (plain run + what the next op uses).
  const gaps = flat ? [pick.runs[0] + pick.tail, ...pick.runs.slice(1)] : pick.runs;
  const gapMin = Math.min(...gaps), gapMax = Math.max(...gaps);
  const steps = [];
  steps.push(kind === 'inc' ? `${T} − ${sts} = ${C} increases.` : `${sts} − ${T} = ${C} decreases.`);
  steps.push(m.use === 0
    ? `${label} is worked between stitches and uses none of them, so all ${sts} stitches are worked plain.`
    : `Each ${label} uses ${m.use === 1 ? '1 stitch' : `${m.use} stitches`}: ${C} × ${m.use} = ${C * m.use}. That leaves ${sts} − ${C * m.use} = ${P} plain stitches.`);
  if (P > 0) {
    const q = Math.floor(P / C), r = P % C;
    steps.push(`${P} ÷ ${C} = ${fmt(P / C)}, so the plain gaps are ${r ? `${q} and ${q + 1} stitches (${C - r} × ${q} + ${r} × ${q + 1} = ${P})` : `${q} stitches each (${C} × ${q} = ${P})`}.`);
    if (flat) steps.push(`Split one gap between the two edges. Work ${pick.runs[0]} plain at the start and ${pick.tail} at the end.`);
    else steps.push('In the round there are no edges: every gap sits between two shaping stitches, and the last one closes the round.');
  } else steps.push(`No plain stitches are left: every stitch is part of a ${label}.`);
  steps.push(`Check: ${sts} − ${C * m.use} used + ${C * m.make} made = ${sts - C * m.use + C * m.make} sts.`);
  return {
    target: T, change, kind, flat, method, label, plain: P,
    runs: pick.runs, tail: pick.tail, gapMin, gapMax, every: [gapMin + m.use, gapMax + m.use],
    text: `${text}. ${T} sts.`, steps,
  };
}

// Recount a layout for the pattern tests.
export function recount({ runs, tail, method }) {
  const m = METHODS[method];
  const plain = runs.reduce((s, r) => s + r, 0) + tail;
  return { used: plain + runs.length * m.use, made: plain + runs.length * m.make };
}

const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

/**
 * Shape over several rows (sleeve, waist, raglan): change from `from` to `to` stitches over `rows` rows,
 * `per` stitches on each shaping row. evenOnly: flat work, keep every shaping row on the same side.
 * order: 'short-first' | 'long-first'.
 */
export function overRows({ from, to, rows, per = 2, flat = true, evenOnly = false, order = 'short-first' }) {
  const R = flat ? 'row' : 'round';
  if (!isInt(from, 1, 5000) || !isInt(to, 1, 5000)) return { error: 'Enter the start and end stitch counts as whole numbers from 1 to 5000.' };
  if (!isInt(rows, 1, 2000)) return { error: `Enter how many ${R}s you have for the shaping (1 to 2000).` };
  if (!isInt(per, 1, 100)) return { error: `Enter the stitches changed on each shaping ${R} (usually 2).` };
  const diff = to - from, kind = diff > 0 ? 'inc' : 'dec', D = Math.abs(diff);
  if (!diff) return { error: `Start and end counts are the same: no shaping needed, just work ${rows} ${R}s straight.` };
  if (D % per) {
    const lo = from + Math.sign(diff) * Math.floor(D / per) * per, hi = from + Math.sign(diff) * Math.ceil(D / per) * per;
    const options = [lo, hi].filter(x => x >= 1 && x <= 5000 && x !== from);
    return { error: `${D} sts can't be split into shaping ${R}s of ${per}. ${options.length ? 'End on ' + options.join(' or ') + ' sts, or change' : 'Change'} the number of stitches per shaping ${R}.` };
  }
  const N = D / per, step = flat && evenOnly ? 2 : 1, slots = Math.floor(rows / step);
  if (N > slots) {
    return { error: `${N} shaping ${R}s need at least ${N * step} ${R}s${step === 2 ? ' when shaping only on every other row' : ''}, but you have ${rows}. Add ${R}s or change more stitches per shaping ${R}.` };
  }
  if (per > Math.min(from, to)) {
    return { error: `The narrow end has only ${Math.min(from, to)} stitches. For single increases or paired decreases, change fewer stitches per shaping ${R}.` };
  }
  const a = Math.floor(slots / N), r = slots % N;
  const iv = [...Array(N - r).fill(a * step), ...Array(r).fill((a + 1) * step)];
  if (order === 'long-first') iv.reverse();
  const extra = rows - slots * step;
  // schedule
  let row = 0, count = from;
  const schedule = iv.map(x => { row += x; count += Math.sign(diff) * per; return { row, sts: count }; });
  const groups = rle(iv).map(g => `${g.run === 1 ? `every ${R}` : `every ${ord(g.run)} ${R}`} ${g.n === 1 ? 'once' : g.n === 2 ? 'twice' : `${g.n} times`}`);
  const how = per === 2 ? (flat ? '1 st at each end' : '2 sts (1 on each side of the marker)') : per === 1 ? '1 st' : `${per} sts`;
  const verb = kind === 'inc' ? 'Increase' : 'Decrease';
  const text = `${verb} ${how} of ${groups.length > 2 ? groups.slice(0, -1).join(', ') + ', then ' + groups.at(-1) : groups.join(', then ')}.`
    + (extra ? ` Work 1 ${R} straight to finish.` : '') + ` (${to} sts, ${rows} ${R}s.)`;
  const steps = [
    `${kind === 'inc' ? `${to} − ${from}` : `${from} − ${to}`} = ${D} sts. ${D} ÷ ${per} per shaping ${R} = ${N} shaping ${R}s.`,
    step === 2
      ? `Shaping only on every other ${R}: ${rows} ${R}s give ${slots} pairs${extra ? ` (plus 1 spare ${R})` : ''}. ${slots} ÷ ${N} = ${fmt(slots / N)} pairs per shaping ${R}.`
      : `${rows} ÷ ${N} = ${fmt(rows / N)} ${R}s per shaping ${R}.`,
    r ? `So ${N - r} gaps of ${a * step} and ${r} of ${(a + 1) * step}: ${N - r} × ${a * step} + ${r} × ${(a + 1) * step} = ${slots * step} ${R}s.`
      : `So every gap is ${a * step} ${R}s: ${N} × ${a * step} = ${slots * step} ${R}s.`,
    `"Every ${ord(iv[0])} ${R}" means: work ${iv[0] - 1} ${R}${iv[0] - 1 === 1 ? '' : 's'} plain, then shape on the next one. Count from the first ${R} of this section.`,
    `Check: ${from} ${kind === 'inc' ? '+' : '−'} ${N} × ${per} = ${schedule.at(-1).sts} sts.`,
  ];
  if (step === 2) steps.push(`All shaping ${R}s are even-numbered (${schedule.slice(0, 3).map(s => s.row).join(', ')}…), so they all fall on the same side of the work.`);
  return { kind, shapingRows: N, intervals: iv, schedule, extra, text, steps };
}

// ---- Gauge
export const CM_PER_IN = 2.54;
// gauge: { count, over, unit } e.g. 22 sts over 4 in. Returns stitches (or rows) per cm.
export const perCm = ({ count, over, unit }) => count / (over * (unit === 'in' ? CM_PER_IN : 1));
// Nearest positive count of the form k * multiple + plus (k >= 0).
export function roundTo(x, multiple = 1, plus = 0) {
  if (!(multiple >= 1)) multiple = 1;
  return Math.max(plus || multiple, Math.round((x - plus) / multiple) * multiple + plus);
}

/** Convert pattern counts to your gauge. pattern/yours: { sts, rows, over, unit }. counts: [{ n, what: 'sts'|'rows' }] */
export function convertGauge({ pattern, yours, counts, multiple = 1, plus = 0 }) {
  const valid = g => g && ['in', 'cm'].includes(g.unit) && [g.sts, g.rows, g.over].every(x => Number.isFinite(x) && x >= 1 && x <= 999) && g.over <= 100;
  if (!valid(pattern) || !valid(yours)) return { error: 'Enter 1 to 999 stitches and rows for both gauges, measured over 1 to 100 inches or cm.' };
  if (!isInt(multiple, 1, 100) || !isInt(plus, 0, 100)) return { error: 'Use a whole number from 1 to 100 for the repeat and 0 to 100 for the extra stitches.' };
  if (!Array.isArray(counts) || counts.some(c => !isInt(c?.n, 1, 99999) || !['sts', 'rows'].includes(c.what))) return { error: 'Enter whole pattern counts from 1 to 99999, separated by spaces or commas.' };
  const p = { sts: perCm({ count: pattern.sts, over: pattern.over, unit: pattern.unit }), rows: perCm({ count: pattern.rows, over: pattern.over, unit: pattern.unit }) };
  const y = { sts: perCm({ count: yours.sts, over: yours.over, unit: yours.unit }), rows: perCm({ count: yours.rows, over: yours.over, unit: yours.unit }) };
  const ratio = { sts: y.sts / p.sts, rows: y.rows / p.rows };
  const out = counts.map(c => {
    const cm = c.n / p[c.what], exact = c.n * ratio[c.what];
    const yours_ = c.what === 'sts' ? roundTo(exact, multiple, plus) : roundTo(exact);
    return { ...c, cm, inch: cm / CM_PER_IN, exact, yours: yours_, asWrittenCm: c.n / y[c.what] };
  });
  return {
    p, y, ratio, out,
    steps: [
      `Pattern: ${pattern.sts} sts and ${pattern.rows} rows over ${pattern.over} ${pattern.unit} = ${fmt(p.sts * 10)} sts and ${fmt(p.rows * 10)} rows per 10 cm.`,
      `Yours: ${yours.sts} sts and ${yours.rows} rows over ${yours.over} ${yours.unit} = ${fmt(y.sts * 10)} sts and ${fmt(y.rows * 10)} rows per 10 cm.`,
      `Multiply stitch counts by ${fmt(y.sts * 10)} ÷ ${fmt(p.sts * 10)} = ${ratio.sts.toFixed(3)} and row counts by ${fmt(y.rows * 10)} ÷ ${fmt(p.rows * 10)} = ${ratio.rows.toFixed(3)}.`,
    ],
  };
}

// ---- Crochet circle and ball
/**
 * start: stitches in the first round (6 sc, 8 hdc, 12 dc are usual). rounds: increase rounds including round 1.
 * shape 'circle' | 'ball'. stagger: offset increases on even rounds so the circle doesn't turn into a polygon.
 */
export function circle({ start = 6, rounds = 6, st = 'sc', shape = 'circle', stagger = true, even }) {
  if (!isInt(start, 3, 24)) return { error: 'Start with 3 to 24 stitches in the ring (6 for sc is usual).' };
  if (!isInt(rounds, 1, 60)) return { error: 'Enter 1 to 60 increase rounds.' };
  if (!CROCHET_STITCHES.includes(st)) st = 'sc';
  const out = [{ n: 1, text: `${start} ${st} in a magic ring`, sts: start }];
  const next = (k, dec) => {
    const op = dec ? `${st}2tog` : `2 ${st} in next st`, run = k - 2;
    if (run === 0) return dec ? `${st}2tog ${start} times` : `2 ${st} in each st around`;
    const unit = `${run === 1 ? `${st} in next st` : `${st} in next ${run} sts`}, ${op}`;
    const h = Math.floor(run / 2);
    if (stagger && k % 2 === 0 && h > 0) {
      const a = `${st} in next ${h === 1 ? 'st' : h + ' sts'}`, b = run - h;
      return `${a}, ${op}, [${unit}] ${start - 1} times, ${st} in next ${b === 1 ? 'st' : b + ' sts'}`;
    }
    return `[${unit}] ${start} times`;
  };
  for (let k = 2; k <= rounds; k++) out.push({ n: k, text: cap(next(k, false)), sts: start * k });
  if (shape === 'ball') {
    const E = even === undefined ? Math.max(rounds - 1, 1) : even;
    if (!isInt(E, 0, 60)) return { error: 'Enter 0 to 60 rounds worked even.' };
    if (rounds < 2) return { error: 'A ball needs at least 2 increase rounds.' };
    const max = start * rounds, first = rounds + 1;
    if (E) out.push({ n: first, to: E > 1 ? first + E - 1 : undefined, text: cap(`${st} in each st around`), sts: max });
    let n = first + E;
    for (let k = rounds; k >= 2; k--, n++) out.push({ n, text: cap(next(k, true)), sts: start * (k - 1), stuff: k === Math.min(3, rounds) });
  }
  const last = out.at(-1).sts;
  return {
    rounds: out, steps: [
      `Each increase round after the ring adds ${start} sts, one in each of the ${start} wedges. Round k has ${start} × k sts.`,
      `From round 2, work (k − 2) plain + 1 increase per wedge. That uses ${start} × (k − 1) sts, exactly the previous round.`,
      stagger ? 'Even-numbered rounds start halfway into a wedge, so the increases don\'t stack into corners.' : 'Increases stack in the same place each round; that makes a hexagon-like shape with 6 starting stitches.',
      shape === 'ball' ? `Decrease rounds mirror the increases and end on ${last} sts.` : `Last round: ${last} sts.`,
    ],
  };
}
