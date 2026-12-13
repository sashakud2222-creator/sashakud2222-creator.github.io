// Cribbage board hole layout and true-scale drawings. Pure module, shared by the browser, build.mjs and the tests.
// Lengths are mm. In every drawing one SVG user unit is 1 mm. Board coordinates: origin at the lower-left corner, x along the length, y up.
export const IN = 25.4;
export const PAPER = { letter: [215.9, 279.4, 'Letter'], a4: [210, 297, 'A4'] };
export const MARGIN = 10, OVERLAP = 10, FOOT = 58, MAX_PAGES = 60;
export const MIN_WEB = 0.8; // least wood between two holes (about 1/32 in)
export const ROWS = { 2: '2 rows of 60 (out and back)', 3: '3 rows of 40 (S track)', 4: '4 rows of 30 (twice around)', 6: '6 rows of 20 (compact)' };
export const DEFAULTS = { length: 14 * IN, width: 4 * IN, margin: 0.25 * IN, hole: 0.125 * IN, pitch: 0.1875 * IN, gap: 0.3125 * IN, row: 0.25 * IN, center: 0.5 * IN, tracks: 3, rows: 2, start: 2, game: 'track' };
const r2 = v => Math.round(v * 100) / 100;

// "1.75", "1,5", "3/16", "1 3/4", "1-3/4" -> number; anything else (or blank) -> NaN.
export function parseNum(s) {
  s = String(s ?? '').trim().replace(/^(\d*),(\d+)$/, '$1.$2');
  let m = s.match(/^(\d+(?:\.\d*)?|\.\d+)$/);
  if (m) return Number(m[1]);
  m = s.match(/^(?:(\d+)(?:\s+|-))?(\d+)\/(\d+)$/);
  return m && +m[3] > 0 ? +(m[1] || 0) + m[2] / m[3] : NaN;
}

// Nearest 1/64 in as a reduced fraction: 0.1875 -> "3/16", 1.5 -> "1 1/2".
export function frac(inches, den = 64) {
  let n = Math.round(inches * den), d = den;
  const w = Math.floor(n / den);
  n -= w * den;
  while (n && n % 2 === 0) { n /= 2; d /= 2; }
  return n ? (w ? `${w} ${n}/${d}` : `${n}/${d}`) : String(w);
}
export const len = (mm, u) => u === 'in' ? `${(mm / IN).toFixed(3)} in` : `${mm.toFixed(1)} mm`;
const lenF = (mm, u) => u === 'in' ? `${len(mm, u)} (${frac(mm / IN)})` : len(mm, u);

// Hole pattern before it is placed on the board (y down, track 1 at the top).
// Each track is 120 holes in groups of 5, split into `rows` straight rows that alternate direction.
// Row r of every track sits in band r; the track order flips in every other band, so the tracks nest like U shapes
// (track 1 is the outside loop) and the playing holes are symmetric about both centre lines.
export function pattern({ tracks, rows, pitch, gap, row, center, start, game }) {
  const per = 120 / rows, G = per / 5, rowLen = G * 4 * pitch + (G - 1) * gap, band = (tracks - 1) * row + center;
  const rowY = (r, t) => r * band + (r % 2 ? tracks - 1 - t : t) * row;
  const xAt = (r, i) => { const x = Math.floor(i / 5) * (4 * pitch + gap) + (i % 5) * pitch; return r % 2 ? rowLen - x : x; };
  const endLeft = rows % 2 === 0, gx = endLeft ? -gap : rowLen + gap; // the last row ends on the left when rows is even
  const holes = [];
  for (let t = 1; t <= tracks; t++) {
    for (let k = 0; k < start; k++) holes.push({ track: t, hole: `S${k + 1}`, x: -gap - (start - 1 - k) * pitch, y: rowY(0, t - 1) });
    for (let n = 0; n < 120; n++) holes.push({ track: t, hole: String(n + 1), x: xAt(Math.floor(n / per), n % per), y: rowY(Math.floor(n / per), t - 1) });
    if (game === 'track') holes.push({ track: t, hole: 'G', x: gx, y: rowY(rows - 1, t - 1) });
  }
  if (game === 'shared') holes.push({ track: 0, hole: 'G', x: endLeft ? (start ? -gap - (start - 1) * pitch : 0) - gap : rowLen + gap, y: ((rows - 1) * band + (tracks - 1) * row) / 2 });
  return { holes, rowLen, per };
}

// Places the pattern in the middle of the board. need = smallest board that keeps `margin` from every hole edge.
export function place(p) {
  const { holes, rowLen, per } = pattern(p), xs = holes.map(h => h.x), ys = holes.map(h => h.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), xc = (x0 + x1) / 2, yc = (y0 + y1) / 2;
  const span = [x1 - x0 + p.hole, y1 - y0 + p.hole];
  return {
    rowLen, per, span, need: [span[0] + 2 * p.margin, span[1] + 2 * p.margin], edge: [(p.length - span[0]) / 2, (p.width - span[1]) / 2],
    holes: holes.map(h => ({ ...h, X: p.length / 2 + h.x - xc, Y: p.width / 2 - (h.y - yc) })),
  };
}

// Returns [[field, message]] for impossible or out-of-range input (values already in mm).
export function validate(p, u) {
  const e = [], bad = (k, m) => e.push([k, m]), ok = k => !e.some(x => x[0] === k);
  const num = (k, lo, hi, name) => {
    if (!Number.isFinite(p[k])) bad(k, `Enter the ${name} as a number, for example ${u === 'in' ? '0.25 or 1/4' : '6.4'}.`);
    else if (p[k] < lo || p[k] > hi) bad(k, `The ${name} must be between ${len(lo, u)} and ${len(hi, u)}.`);
  };
  num('length', 50, 1500, 'board length'); num('width', 20, 600, 'board width'); num('margin', 0, 100, 'edge margin');
  num('hole', 1, 13, 'hole diameter'); num('pitch', 1, 50, 'hole spacing'); num('gap', 1, 100, 'group spacing');
  num('row', 1, 100, 'row spacing'); num('center', 1, 200, 'centre gap');
  if (ok('hole')) for (const [k, name] of [['pitch', 'hole spacing'], ['row', 'row spacing'], ['center', 'centre gap']])
    if (ok(k) && p[k] < p.hole + MIN_WEB) bad(k, `With ${len(p.hole, u)} holes the ${name} must be at least ${len(p.hole + MIN_WEB, u)}, or less than ${len(MIN_WEB, u)} of wood is left between holes.`);
  if (ok('pitch') && ok('gap') && p.gap < p.pitch) bad('gap', `The group spacing must be at least the hole spacing (${len(p.pitch, u)}) so the groups of five stand apart.`);
  if (!e.length) {
    const { need } = place(p), size = `This layout needs a board at least ${len(need[0], u)} long and ${len(need[1], u)} wide (with ${len(p.margin, u)} edge margins).`;
    if (need[0] > p.length + 1e-6) bad('length', `${size} Make the board longer, reduce the hole or group spacing${p.rows < 6 ? ', or choose more rows per track' : ''}.`);
    if (need[1] > p.width + 1e-6) bad('width', `${size} Make the board wider, reduce the row spacing or centre gap${p.rows > 2 ? ', or choose fewer rows per track' : ''}.`);
  }
  return e;
}

// Board outline, dashed centre lines with edge ticks, and every hole as a circle with a centre cross.
function drawing(p, P, lines) {
  const D = 8, w = Math.max(p.length + 2 * D, 130), hb = D + p.width, h = hb + 6 + 5 * lines.length;
  const X = x => r2(D + x), Y = y => r2(D + p.width - y), r = p.hole / 2, c = Math.min(r + 0.6, 1.6);
  const holes = P.holes.map(o => `<circle cx="${X(o.X)}" cy="${Y(o.Y)}" r="${r2(r)}"/>`).join('');
  const cross = P.holes.map(o => `M${r2(X(o.X) - c)} ${Y(o.Y)}h${r2(2 * c)}M${X(o.X)} ${r2(Y(o.Y) - c)}v${r2(2 * c)}`).join('');
  const labels = P.holes.filter(o => o.hole === (p.start ? 'S1' : '1')).map(o => `<text x="${r2(X(o.X) - r - 1.2)}" y="${r2(Y(o.Y) + 1)}" text-anchor="end">${o.track}</text>`).join('');
  return {
    w: r2(w), h: r2(h), pts: P.holes.map(o => [X(o.X), Y(o.Y)]),
    body: `<path d="M${X(p.length / 2)} ${r2(D - 4)}V${r2(hb + 4)}M${r2(D - 4)} ${Y(p.width / 2)}H${r2(D + p.length + 4)}" fill="none" stroke="#666" stroke-width="0.2" stroke-dasharray="3 1.5"/>` +
      `<rect class="cut" x="${D}" y="${D}" width="${r2(p.length)}" height="${r2(p.width)}" fill="none" stroke="#000" stroke-width="0.35"/>` +
      `<g class="holes" fill="none" stroke="#000" stroke-width="0.2">${holes}</g><path class="cross" d="${cross}" fill="none" stroke="#000" stroke-width="0.15"/>` +
      `<g font-family="Arial, Helvetica, sans-serif" font-size="2.6" fill="#000">${labels}</g>` +
      `<g font-family="Arial, Helvetica, sans-serif" font-size="3" fill="#000">${lines.map((l, i) => `<text x="${D}" y="${r2(hb + 7 + 5 * i)}">${l}</text>`).join('')}</g>`,
  };
}

// Picks portrait or landscape (fewer pages wins, portrait on a tie). Each page: tile on top, calibration footer below.
export function layout(w, h, paper) {
  const [pw, ph, name] = PAPER[paper];
  const opt = land => {
    const W = r2((land ? ph : pw) - 2 * MARGIN - 1), H = r2((land ? pw : ph) - 2 * MARGIN - 1), tw = W, th = r2(H - FOOT);
    const k = (L, t) => L <= t ? 1 : Math.ceil((L - OVERLAP) / (t - OVERLAP));
    const cols = k(w, tw), rows = k(h, th);
    return { name, paper, land, W, H, tw, th, cols, rows, pages: cols * rows };
  };
  const a = opt(false), b = opt(true);
  return b.pages < a.pages ? b : a;
}

// One SVG per page, cropped from the drawing; crosshair marks sit in the middle of each 10 mm overlap so they print on both pages.
// Marks within 8 mm of a hole are left out so they cannot be mistaken for a drill point.
export function tiles(d, L) {
  const sx = L.tw - OVERLAP, sy = L.th - OVERLAP, cross = (x, y) => d.pts.some(([a, b]) => Math.hypot(a - x, b - y) < 8) ? '' : `M${r2(x - 5)} ${r2(y)}h10M${r2(x)} ${r2(y - 5)}v10M${r2(x + 2.5)} ${r2(y)}a2.5 2.5 0 1 0 -5 0a2.5 2.5 0 1 0 5 0`;
  let m = '';
  for (let c = 1; c < L.cols; c++) for (let y = 10; y < L.rows * sy + OVERLAP; y += 45) m += cross(c * sx + OVERLAP / 2, y);
  for (let r = 1; r < L.rows; r++) for (let x = 10; x < L.cols * sx + OVERLAP; x += 45) m += cross(x, r * sy + OVERLAP / 2);
  const marks = m ? `<path class="reg" d="${m}" fill="none" stroke="#555" stroke-width="0.25"/>` : '';
  const out = [];
  for (let r = 0; r < L.rows; r++) for (let c = 0; c < L.cols; c++) {
    const x = r2(c * sx), y = r2(r * sy), label = String.fromCharCode(65 + r) + (c + 1);
    out.push({ label, svg: `<svg xmlns="http://www.w3.org/2000/svg" class="tile" width="${L.tw}mm" height="${L.th}mm" viewBox="${x} ${y} ${L.tw} ${L.th}">${d.body}${marks}` +
      `<rect x="${r2(x + 0.15)}" y="${r2(y + 0.15)}" width="${r2(L.tw - 0.3)}" height="${r2(L.th - 0.3)}" fill="none" stroke="#000" stroke-width="0.3"/>` +
      `<text x="${r2(x + OVERLAP + 4)}" y="${r2(y + L.th - OVERLAP - 3)}" font-family="Arial, sans-serif" font-size="5" fill="#555">${label}</text></svg>` });
  }
  return out;
}

const CAL = '<rect class="cal50" x="1" y="1" width="50" height="50" fill="none" stroke="#000" stroke-width="0.3"/><rect class="cal2in" x="57" y="1" width="50.8" height="50.8" fill="none" stroke="#000" stroke-width="0.3"/>' +
  '<g font-family="Arial, sans-serif" font-size="4" text-anchor="middle" fill="#000"><text x="26" y="25">50 mm</text><text x="26" y="31">square</text><text x="82.4" y="25">2 in</text><text x="82.4" y="31">square</text></g>';
export const calSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="cal" width="110mm" height="53mm" viewBox="0 0 110 53" aria-hidden="true">${CAL}</svg>`;

// Whole template as one true-scale SVG file, with the calibration squares below it.
export const svgDoc = d => {
  const H = r2(d.h + 60);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${d.w}mm" height="${H}mm" viewBox="0 0 ${d.w} ${H}"><rect width="${d.w}" height="${H}" fill="#fff"/>${d.body}<g transform="translate(8 ${r2(d.h + 4)})">${CAL}</g></svg>\n`;
};

// Hole coordinates for a CNC or a drill press fence; origin = lower-left corner of the board.
export const csv = P => 'track,hole,x_in,y_in,x_mm,y_mm\n' + P.holes.map(h => [h.track || 'shared', h.hole, (h.X / IN).toFixed(4), (h.Y / IN).toFixed(4), h.X.toFixed(2), h.Y.toFixed(2)].join(',')).join('\n') + '\n';

const holeName = h => h.hole === 'G' ? 'Game' : h.hole[0] === 'S' ? `Start ${h.hole.slice(1)}` : h.hole;

// Everything one page view needs. p holds mm values; u is the display unit.
export function build(p, u, paper) {
  const P = place(p), perTrack = 120 + p.start + (p.game === 'track' ? 1 : 0);
  const draw = drawing(p, P, [
    `Cribbage board ${len(p.length, u)} × ${len(p.width, u)} · ${p.tracks} tracks · ${ROWS[p.rows]} · ${P.holes.length} holes of ${len(p.hole, u)}`,
    `Hole spacing ${len(p.pitch, u)} · groups of 5 every ${len(4 * p.pitch + p.gap, u)} · rows ${len(p.row, u)} apart · centre gap ${len(p.center, u)}`,
    'Cut on the solid line. Drill at each cross. Line up the dashed centre lines with lines on the wood. Print at 100%.']);
  const facts = [
    ['Holes per track', `${p.start ? `${p.start} start + ` : ''}120${p.game === 'track' ? ' + game' : ''} = ${perTrack}`],
    ['Total holes', `${P.holes.length}${p.game === 'shared' ? ' (one shared game hole)' : ''}`],
    ['Row length (centres)', lenF(P.rowLen, u)],
    ['Smallest board', `${len(P.need[0], u)} × ${len(P.need[1], u)}`],
    ['Edge to hole', `${len(P.edge[0], u)} ends · ${len(P.edge[1], u)} sides`],
  ];
  const L = layout(draw.w, draw.h, paper);
  facts.push(['Prints on', `${L.pages} ${L.name} page${L.pages > 1 ? 's' : ''}, ${L.land ? 'landscape' : 'portrait'}`]);
  const table = {
    cap: 'Hole centres measured from the lower-left corner of the board (x along the length, y across)',
    head: ['Track', 'Hole', 'x (in)', 'y (in)', 'x (mm)', 'y (mm)'],
    rows: P.holes.map(h => [h.track ? String(h.track) : 'Shared', holeName(h), (h.X / IN).toFixed(3), (h.Y / IN).toFixed(3), h.X.toFixed(2), h.Y.toFixed(2)]),
  };
  return { draw, facts, table, L, P };
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// HTML for the result panel (also pre-rendered by build.mjs).
export function views(b, label) {
  const { draw: d, L } = b, sx = L.tw - OVERLAP, sy = L.th - OVERLAP, fs = r2(Math.max(5, d.w / 45));
  let grid = '';
  if (L.pages > 1 && L.pages <= MAX_PAGES) for (let r = 0; r < L.rows; r++) for (let c = 0; c < L.cols; c++)
    grid += `<rect x="${r2(c * sx)}" y="${r2(r * sy)}" width="${L.tw}" height="${L.th}"/><text x="${r2(c * sx + 2)}" y="${r2(r * sy + fs + 1)}" font-size="${fs}">${String.fromCharCode(65 + r)}${c + 1}</text>`;
  return {
    facts: b.facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join(''),
    preview: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${d.w} ${d.h}" role="img" aria-label="${esc(label)}"><rect class="sheet-bg" width="${d.w}" height="${d.h}" fill="#fff"/>${d.body}${grid ? `<g class="grid">${grid}</g>` : ''}</svg>`,
    table: `<table><caption>${esc(b.table.cap)}</caption><thead><tr>${b.table.head.map(h => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>` +
      b.table.rows.map(r => `<tr>${r.map((v, i) => `<td>${esc(v)}</td>`).join('')}</tr>`).join('') + '</tbody></table>',
  };
}
