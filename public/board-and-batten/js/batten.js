// BattenPlan engine: length parsing/formatting, even batten spacing, wall layout with openings, and board packing.
// Pure ES module shared by the browser and build.mjs. All lengths inside are millimetres (floats).

export const IN = 25.4;
export const KERF = IN / 8; // saw kerf allowed between cuts on one board
const EPS = 0.01;
export const MAX_BATTENS = 400, MAX_OPENINGS = 12, MAX_WALLS = 12;

// ---------------------------------------------------------------- lengths

function mixed(s) {
  s = s.trim();
  if (/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(s)) return Number(s);
  const m = /^(?:(\d+)(?:\s+|\s*-\s*))?(\d+)\/(\d+)$/.exec(s);
  return m && +m[3] > 0 ? Number(m[1] || 0) + +m[2] / +m[3] : NaN;
}

// Text -> mm. Bare numbers use `unit` ('in' or 'mm'). Accepts 23 5/8, 23-5/8, 8', 7'6", 96in, 2440mm, 244 cm, 2.4 m.
export function parseLength(text, unit) {
  const raw = String(text ?? '').trim();
  if (!raw || raw.length > 40) return NaN;
  const s = raw.toLowerCase()
    .replace(/[′’´`]/g, "'").replace(/[″”]|''/g, '"')
    .replace(/^([1-9]\d{0,2}(?:,\d{3})+)(?=\.|$|\s|[a-z'"])/, m => m.replaceAll(',', ''))
    .replace(/,/g, '.')
    .replace(/(feet|foot|ft)(?![a-z])\.?/g, "'").replace(/(inches|inch|in)\b\.?/g, '"');
  const met = /^(\d+(?:\.\d*)?|\.\d+)\s*(mm|cm|m)$/.exec(s);
  if (met) return +met[1] * { mm: 1, cm: 10, m: 1000 }[met[2]];
  const ft = /^([^'"]+)'(?:\s*-?\s*([^'"]+)"?)?$/.exec(s);
  if (ft) return (mixed(ft[1]) * 12 + (ft[2] ? mixed(ft[2]) : 0)) * IN;
  const inch = /^([^'"]+)"$/.exec(s);
  if (inch) return mixed(inch[1]) * IN;
  return mixed(s) * (unit === 'in' ? IN : 1);
}

const gcd = (a, b) => b ? gcd(b, a % b) : a;
// mm -> inches rounded to the nearest 1/16, e.g. 23 5/8″
export function inch16(mm) {
  const n = Math.round(mm / IN * 16), whole = Math.floor(n / 16), num = n % 16, g = gcd(num, 16);
  return (num ? `${whole ? whole + ' ' : ''}${num / g}/${16 / g}` : String(whole)) + '″';
}
export const mm0 = mm => `${Math.round(mm)} mm`;
export const mm1 = mm => `${+mm.toFixed(1)} mm`;
export const fmt = (mm, unit) => unit === 'in' ? inch16(mm) : mm0(mm);

// mm -> text for an input box in `unit`: exact 1/16 fractions stay fractions, other inch values get 3 decimals.
export function formatInput(mm, unit) {
  if (unit === 'mm') return String(+mm.toFixed(2));
  const v = mm / IN, n = Math.round(v * 16);
  return Math.abs(v * 16 - n) < 0.004 ? inch16(mm).slice(0, -1) : String(+v.toFixed(3)); // mm inputs keep 2 decimals, so 3/4 in comes back as 3/4, not 0.752
}

// ---------------------------------------------------------------- spacing

// Equal clear gaps. ends 'corners': battens tight to both corners, n-1 gaps. ends 'gaps': a gap at each end, n+1 gaps.
// mode 'gap': pick the count whose gap is closest to `gap`; center 'batten' / 'gap' forces an odd / even count.
export function spacing({ width: W, batten: b, mode, gap: t, count, ends, center = 'auto' }) {
  const corners = ends !== 'gaps';
  const gapOf = n => (W - n * b) / (corners ? n - 1 : n + 1);
  const nMin = corners ? 2 : 1, nMax = Math.ceil(W / b - 1e-9) - 1; // largest n with n·b < W
  if (nMax < nMin) throw new Error(corners ? 'The wall is too narrow for two battens.' : 'The wall is too narrow for a batten.');
  let n;
  if (mode === 'count') {
    n = count;
    if (!Number.isInteger(n) || n < nMin) throw new Error(`Use a whole number of at least ${nMin} battens.`);
    if (n > nMax) throw new Error(`${n} battens do not fit: at most ${nMax} fit on this wall.`);
  } else {
    if (!(t > 0)) throw new Error('Enter a target gap above zero.');
    const want = center === 'batten' ? 1 : center === 'gap' ? 0 : -1;
    let best = Infinity;
    for (let k = nMin; k <= nMax; k++) {
      if (want >= 0 && k % 2 !== want) continue;
      const d = Math.abs(gapOf(k) - t);
      if (d < best - 1e-9) { best = d; n = k; }
    }
    if (n === undefined) throw new Error('Only one batten fits, so it cannot be centered on a gap.');
  }
  if (n > MAX_BATTENS) throw new Error(`That needs ${n} battens; the limit is ${MAX_BATTENS} per wall.`);
  const g = gapOf(n), x0 = corners ? 0 : g;
  return { n, gap: g, oc: g + b, xs: Array.from({ length: n }, (_, i) => x0 + i * (g + b)), centered: n % 2 ? 'batten' : 'gap' };
}

// ---------------------------------------------------------------- wall layout

// [s, e] minus every [a, b] in cuts -> remaining intervals longer than EPS
export function subtract(s, e, cuts) {
  let out = [[s, e]];
  for (const [a, b] of cuts) out = out.flatMap(([p, q]) => b <= p || a >= q ? [[p, q]] : [[p, a], [b, q]].filter(([u, v]) => v - u > EPS));
  return out.filter(([u, v]) => v - u > EPS);
}

export const OPENING_NAMES = { window: 'Window', door: 'Door', outlet: 'Outlet' };
export const KINDS = { batten: 'Vertical batten', hbatten: 'Grid batten (horizontal)', rail: 'Top rail', bottom: 'Bottom board' };

/**
 * s: shared settings (mm): style 'vertical'|'grid'|'wainscot', top, rail, bottom 'none'|'keep'|'new', base, batten, thick,
 *    mode 'gap'|'count', gap, ends 'corners'|'gaps', center, rows ('auto' or integer), stock, railStock
 * wall: { width, height, count, openings: [{ type, x, w, y, h }] }
 * Returns a layout, or { errors: { field: message } }. Opening fields are keyed o<i>-x, o<i>-w, o<i>-y, o<i>-h.
 */
export function layout(s, wall) {
  const errors = {};
  const pos = (k, v, label) => { if (!(v > 0)) errors[k] ??= `Enter ${label} above zero.`; };
  const W = wall.width, H = wall.height;
  pos('width', W, 'the wall width'); pos('height', H, 'the wall height'); pos('batten', s.batten, 'the batten width');
  if (!(s.thick > 0)) errors.thick = 'Enter the batten thickness above zero.';
  if (!(s.rail >= 0)) errors.rail = 'Enter the top rail width, or 0 for none.';
  const hasBottom = s.bottom !== 'none';
  if (hasBottom) pos('base', s.base, 'the bottom board height');
  pos('stock', s.stock, 'the batten board length');
  if (s.style !== 'vertical' || s.rail > 0 || s.bottom === 'new') pos('railStock', s.railStock, 'the rail board length');
  if (Object.keys(errors).length) return { errors };
  const topY = s.style === 'wainscot' ? s.top : H;
  if (s.style === 'wainscot' && !(topY > 0 && topY <= H + EPS)) return { errors: { top: topY > H ? 'The wainscot is taller than the wall.' : 'Enter the wainscot height above zero.' } };
  const y0 = hasBottom ? s.base : 0, y1 = topY - s.rail;
  if (y1 - y0 < s.batten) return { errors: { [s.rail > 0 ? 'rail' : 'base']: 'The top rail and bottom board leave no room for battens.' } };

  const ops = wall.openings || [];
  ops.forEach((o, i) => {
    const k = `o${i}-`;
    if (!(o.x >= 0)) errors[k + 'x'] = 'Enter the distance from the left corner (0 or more).';
    else if (!(o.w > 0)) errors[k + 'w'] = 'Enter a width above zero.';
    else if (o.x + o.w > W + EPS) errors[k + 'w'] = 'The opening runs past the right corner.';
    if (!(o.y >= 0)) errors[k + 'y'] = 'Enter the height from the floor (0 for a door).';
    else if (!(o.h > 0)) errors[k + 'h'] = 'Enter a height above zero.';
    else if (o.y + o.h > H + EPS) errors[k + 'h'] = 'The opening runs above the ceiling.';
  });
  if (Object.keys(errors).length) return { errors };

  let sp;
  try { sp = spacing({ width: W, batten: s.batten, mode: s.mode, gap: s.gap, count: wall.count, ends: s.ends, center: s.center }); }
  catch (e) { return { errors: { [s.mode === 'count' ? 'count' : W <= s.batten * 2 ? 'width' : 'gap']: e.message } }; }
  const b = s.batten, pieces = [], warnings = [];
  const name = o => `${OPENING_NAMES[o.type]} ${ops.indexOf(o) + 1}`;
  const inY = (a, c) => ops.filter(o => o.y < c - EPS && o.y + o.h > a + EPS); // openings crossing a height band
  const fieldOps = inY(y0, y1);
  ops.forEach((o, i) => ops.slice(i + 1).forEach(q => {
    if (o.x < q.x + q.w - EPS && q.x < o.x + o.w - EPS && o.y < q.y + q.h - EPS && q.y < o.y + o.h - EPS) warnings.push(`${name(o)} overlaps ${name(q)}. Check their positions.`);
  }));

  // vertical battens, cut around openings
  const battens = sp.xs.map((xl, i) => {
    const xr = xl + b, hit = fieldOps.filter(o => o.x < xr - EPS && o.x + o.w > xl + EPS);
    for (const o of hit) {
      if (o.type === 'outlet') warnings.push(`Batten ${i + 1} crosses ${name(o)}. Cut around the box and fit a box extender, or move the outlet.`);
      else if (o.x > xl + EPS || o.x + o.w < xr - EPS) warnings.push(`Batten ${i + 1} sits partly over the edge of ${name(o)} (${inch16(Math.min(xr, o.x + o.w) - Math.max(xl, o.x))} overlap). Notch it, or change the gap or count to clear the opening.`);
    }
    const cuts = subtract(y0, y1, hit.map(o => [o.y, o.y + o.h]));
    for (const [p, q] of cuts) {
      pieces.push({ kind: 'batten', x: xl, y: p, w: b, h: q - p, len: q - p });
      if (cuts.length > 1 || hit.length) if (q - p < 2 * IN) warnings.push(`Batten ${i + 1} leaves a ${inch16(q - p)} piece next to an opening. You may skip it or adjust the spacing.`);
    }
    return { i: i + 1, xl, xc: xl + b / 2, xr, cuts };
  });

  // horizontal boards: full-width rails, or grid battens in the spaces between vertical battens
  const hboard = (kind, yb, yt, spans) => {
    const hit = inY(yb, yt);
    for (const [a, c] of spans) for (const [p, q] of subtract(a, c, hit.map(o => [o.x, o.x + o.w]))) pieces.push({ kind, x: p, y: yb, w: q - p, h: yt - yb, len: q - p });
  };
  if (s.rail > 0) hboard('rail', y1, topY, [[0, W]]);
  if (s.bottom === 'new') hboard('bottom', 0, s.base, [[0, W]]);

  let rows = 1, boxH = y1 - y0, hys = [];
  if (s.style === 'grid') {
    const F = y1 - y0;
    rows = s.rows === 'auto' ? Math.max(1, Math.round((F + b) / (sp.gap + b))) : s.rows;
    if (!Number.isInteger(rows) || rows < 1 || rows > 100) return { errors: { rows: 'Choose 1 to 100 rows.' } };
    boxH = (F - (rows - 1) * b) / rows;
    if (boxH <= EPS) return { errors: { rows: 'That many rows do not fit in the wall height.' } };
    const spans = [];
    if (s.ends === 'gaps') spans.push([0, sp.xs[0]]);
    for (let i = 0; i + 1 < sp.n; i++) spans.push([sp.xs[i] + b, sp.xs[i + 1]]);
    if (s.ends === 'gaps') spans.push([sp.xs[sp.n - 1] + b, W]);
    for (let k = 1; k < rows; k++) {
      const yb = y0 + k * boxH + (k - 1) * b;
      hys.push(yb);
      hboard('hbatten', yb, yb + b, spans);
    }
  }
  return { W, H, topY, y0, y1, style: s.style, bottom: s.bottom, base: s.base, rail: s.rail, batten: b, ends: s.ends,
    ...sp, battens, rows, boxH, hys, pieces, warnings, openings: ops };
}

// ---------------------------------------------------------------- cut list and purchase

// Group pieces by kind and length to the nearest 1/16 in.
export function cutList(pieces) {
  const m = new Map();
  for (const p of pieces) {
    const k = p.kind + ':' + Math.round(p.len / IN * 16);
    const r = m.get(k) || m.set(k, { kind: p.kind, len: p.len, qty: 0 }).get(k);
    r.qty++;
  }
  const order = Object.keys(KINDS);
  return [...m.values()].sort((a, c) => order.indexOf(a.kind) - order.indexOf(c.kind) || c.len - a.len);
}

// Best-fit decreasing on one stock length (the StickPlan idea, minimal). Pieces longer than a board are split
// into full boards plus a remainder (each split is one joint). n cuts on a board need n-1 kerfs.
export function pack(lengths, stock, kerf = KERF) {
  const items = [];
  let joins = 0;
  for (const L of lengths) {
    let r = L;
    while (r > stock + EPS) { items.push(stock); r -= stock; joins++; }
    if (r > EPS) items.push(Math.min(r, stock));
  }
  items.sort((a, c) => c - a);
  const bins = [];
  for (const L of items) {
    let best = null;
    for (const bin of bins) if (bin.free >= L + kerf - EPS && (!best || bin.free < best.free)) best = bin;
    if (!best) bins.push(best = { cuts: [], free: stock + kerf });
    best.cuts.push(L);
    best.free -= L + kerf;
  }
  const total = items.reduce((a, L) => a + L, 0);
  return { boards: bins.length, bins: bins.map(x => x.cuts), joins, total, lower: Math.ceil(items.reduce((a, L) => a + L + kerf, 0) / (stock + kerf) - 1e-9) };
}

// Boards to buy for all wall layouts: one row per board face width.
export function shopping(s, layouts) {
  const groups = new Map();
  for (const l of layouts) for (const p of l.pieces) {
    const face = p.kind === 'rail' ? s.rail : p.kind === 'bottom' ? s.base : s.batten;
    const key = Math.round(face * 10);
    if (!groups.has(key)) groups.set(key, { face, kinds: new Set(), lengths: [], stock: Math.abs(face - s.batten) < EPS ? s.stock : s.railStock });
    const g = groups.get(key);
    g.kinds.add(p.kind);
    g.lengths.push(p.len);
  }
  return [...groups.values()].sort((a, c) => a.face - c.face).map(g => ({ face: g.face, thick: s.thick, stock: g.stock, kinds: [...g.kinds], pieces: g.lengths.length, ...pack(g.lengths, g.stock) }));
}

// ---------------------------------------------------------------- plan (raw text in, layouts out)

export const LEN_FIELDS = ['top', 'rail', 'base', 'batten', 'thick', 'gap', 'stock', 'railStock'];
const base = { style: 'vertical', top: '36', rail: '3 1/2', bottom: 'keep', base: '4', batten: '2 1/2', thick: '3/4', mode: 'gap', gap: '16', ends: 'corners', center: 'auto', rows: 'auto', stock: '96', railStock: '96' };
export const PRESETS = {
  vertical: { unit: 'in', s: base, walls: [{ width: '144', height: '96', count: '9', openings: [{ type: 'window', x: '52', w: '40', y: '34', h: '52' }] }] },
  wainscot: { unit: 'in', s: { ...base, style: 'wainscot', gap: '12' }, walls: [{ width: '144', height: '96', count: '9', openings: [{ type: 'door', x: '96', w: '38', y: '0', h: '83' }] }] },
  grid: { unit: 'in', s: { ...base, style: 'grid', rail: '2 1/2', gap: '20' }, walls: [{ width: '120', height: '96', count: '6', openings: [{ type: 'outlet', x: '34', w: '2 3/4', y: '12', h: '4 1/2' }] }] },
};
export const OPENING_DEFAULTS = { window: { w: '40', y: '34', h: '52' }, door: { w: '38', y: '0', h: '83' }, outlet: { w: '2 3/4', y: '12', h: '4 1/2' } };

const int = v => /^\s*\d+\s*$/.test(v) ? +v : NaN;
export function plan(raw) {
  const u = raw.unit, s = { ...raw.s };
  for (const k of LEN_FIELDS) s[k] = parseLength(raw.s[k], u);
  if (s.bottom === 'none') s.base = 0;
  if (raw.s.rail.trim() === '0') s.rail = 0;
  s.rows = raw.s.rows === 'auto' ? 'auto' : int(raw.s.rows);
  const walls = raw.walls.map(w => ({ width: parseLength(w.width, u), height: parseLength(w.height, u), count: int(w.count),
    openings: w.openings.map(o => ({ type: o.type, x: o.x.trim() === '0' ? 0 : parseLength(o.x, u), w: parseLength(o.w, u), y: o.y.trim() === '0' ? 0 : parseLength(o.y, u), h: parseLength(o.h, u) })) }));
  const layouts = walls.map(w => layout(s, w));
  const ok = layouts.filter(l => !l.errors);
  return { s, layouts, shop: ok.length ? shopping(s, ok) : [], okWalls: ok.length };
}
