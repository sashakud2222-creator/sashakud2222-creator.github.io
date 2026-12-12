// Geometry and drawings for true-scale fabrication templates. Pure module, shared by the browser, build.mjs and tests.
// Lengths are mm and angles are degrees. In every drawing one SVG user unit is 1 mm.
export const IN = 25.4;
export const PAPER = { letter: [215.9, 279.4, 'Letter'], a4: [210, 297, 'A4'] };
export const MARGIN = 10, OVERLAP = 10, FOOT = 58, MAX_PAGES = 60;
const rad = d => d * Math.PI / 180;
const r2 = v => Math.round(v * 100) / 100;
const N = 1440; // samples around the tube: every 0.25°, includes 0°, 90°, 180° and 270° exactly

// "1.75", "1,5", "3/4", "1 3/4", "1-3/4" -> number; anything else -> NaN. Blank -> NaN.
export function parseNum(s) {
  s = String(s ?? '').trim().replace(/^(\d*),(\d+)$/, '$1.$2');
  let m = s.match(/^(\d+(?:\.\d*)?|\.\d+)$/);
  if (m) return Number(m[1]);
  m = s.match(/^(?:(\d+)(?:\s+|-))?(\d+)\/(\d+)$/);
  return m && +m[3] > 0 ? +(m[1] || 0) + m[2] / m[3] : NaN;
}

// Nearest 1/32 in as a reduced fraction: 0.8125 -> "13/16", 1.5 -> "1 1/2".
export function frac(inches, den = 32) {
  let n = Math.round(inches * den), d = den;
  const w = Math.floor(n / den);
  n -= w * den;
  while (n && n % 2 === 0) { n /= 2; d /= 2; }
  return n ? (w ? `${w} ${n}/${d}` : `${n}/${d}`) : String(w);
}
export const len = (mm, u) => u === 'in' ? `${(mm / IN).toFixed(3)} in` : `${mm.toFixed(1)} mm`;
const lenF = (mm, u) => u === 'in' ? `${len(mm, u)} (${frac(mm / IN)})` : len(mm, u);
const deg = d => `${r2(d)}°`;

// Branch (cut) tube meets a header tube. Header axis = x, branch axis a = (cos θ, 0, sin θ), offset e along y.
// A branch surface point is e·ŷ + rc(cos φ·u + sin φ·ŷ) + t·a with u = (sin θ, 0, −cos θ); it lies on the header when
// y² + z² = R², which gives t(φ). The cut line is wrapped on the outside of the branch, so the arc length uses OD.
export function coping({ od, wall = 0, inside = false, header, angle, offset = 0 }) {
  const R = header / 2, rc = od / 2 - (inside ? wall : 0), th = rad(angle);
  const t = f => (Math.sqrt(Math.max(0, R * R - (offset + rc * Math.sin(f)) ** 2)) + rc * Math.cos(f) * Math.cos(th)) / Math.sin(th);
  return wrapShape(t, od);
}

// Plane cut at `angle` from square: t(φ) = r·tan(α)·cos φ.
export function miter({ od, angle }) {
  const k = od / 2 * Math.tan(rad(angle));
  return wrapShape(f => k * Math.cos(f), od);
}

// a(φ) = distance from the square line (through the deepest point of the cut) to the cut line, towards the tube end.
function wrapShape(t, od) {
  const ts = Array.from({ length: N + 1 }, (_, i) => t(2 * Math.PI * i / N));
  const tmax = Math.max(...ts), tmin = Math.min(...ts), wrap = Math.PI * od;
  return { wrap, tmax, depth: tmax - tmin, at: d => Math.max(0, tmax - t(rad(d))), pts: ts.map((v, i) => [wrap * i / N, tmax - v]) };
}

// Cone or truncated cone from end diameters and vertical height or slant height. Equal diameters = cylinder (rectangle).
export function cone({ top, bottom, height, slant }) {
  const R2 = Math.max(top, bottom) / 2, R1 = Math.min(top, bottom) / 2, d = R2 - R1;
  const L = slant ?? Math.hypot(height, d), h = height ?? Math.sqrt(L * L - d * d);
  if (d === 0) return { rect: true, R1, R2, L, h, wrap: 2 * Math.PI * R2 };
  const rho2 = L * R2 / d, rho1 = rho2 - L, sweep = 360 * d / L; // similar triangles; outer arc = 2πR2
  return { R1, R2, L, h, rho1, rho2, sweep, chord2: 2 * rho2 * Math.sin(rad(sweep / 2)), chord1: 2 * rho1 * Math.sin(rad(sweep / 2)) };
}

// Returns [[field, message]] for impossible or out-of-range input (values already in mm).
export function validate(kind, p, u) {
  const e = [], bad = (k, m) => e.push([k, m]), ok = k => !e.some(x => x[0] === k);
  const range = (k, lo, hi, name, isLen = true) => {
    const v = p[k], show = x => isLen ? len(x, u) : deg(x);
    if (!Number.isFinite(v)) bad(k, `Enter the ${name} as a number, for example ${isLen ? (u === 'in' ? '1.75 or 1 3/4' : '44.5') : '45'}.`);
    else if (v < lo || v > hi) bad(k, `The ${name} must be between ${show(lo)} and ${show(hi)}.`);
  };
  if (kind === 'coping') {
    range('od', 3, 3000, 'branch OD'); range('header', 3, 3000, 'header OD');
    range('angle', 15, 90, 'angle', false); range('wall', 0, 3000, 'wall thickness'); range('offset', 0, 3000, 'offset');
    if (ok('od') && ok('wall') && p.wall >= p.od / 2) bad('wall', 'The wall must be thinner than half the branch OD.');
    if (ok('od') && ok('header') && p.od > p.header) bad('od', 'The branch tube (the one you cut) cannot be larger than the header tube. Swap the two sizes, or enter equal sizes.');
    else if (ok('od') && ok('header') && ok('offset') && p.od / 2 + p.offset > p.header / 2 + 1e-6)
      bad('offset', `With these sizes the offset can be at most ${len((p.header - p.od) / 2, u)}. More and the branch hangs past the side of the header.`);
  } else if (kind === 'miter') {
    range('od', 3, 3000, 'pipe OD'); range('angle', 0, 75, 'cut angle', false);
    if (ok('angle') && p.angle === 0) bad('angle', 'A 0° cut is a square cut and needs no template. Enter the angle from square, for example 45.');
  } else {
    range('top', 0, 5000, 'top diameter'); range('bottom', 0, 5000, 'bottom diameter'); range('hval', 0, 5000, p.slantMode ? 'slant height' : 'height'); range('seam', 0, 200, 'seam allowance');
    if (ok('top') && ok('bottom') && Math.max(p.top, p.bottom) < 1) bad('bottom', 'At least one diameter must be 1 mm or more.');
    if (ok('hval') && p.hval === 0) bad('hval', 'The height must be more than 0.');
    else if (ok('hval') && ok('top') && ok('bottom') && p.slantMode && p.hval <= Math.abs(p.top - p.bottom) / 2)
      bad('hval', `The slant height must be longer than half the difference of the diameters (${len(Math.abs(p.top - p.bottom) / 2, u)}).`);
    if (!e.length && p.seam >= cone(coneArgs(p)).L / 2) bad('seam', 'The seam allowance must be less than half the slant height.');
  }
  return e;
}
const coneArgs = p => ({ top: p.top, bottom: p.bottom, [p.slantMode ? 'slant' : 'height']: p.hval });

// Unrolled tube template: width = wrap (π·OD), seam lines at both ends, square line through the deepest point.
function wrapDrawing(s, lines, n) {
  const M = 8, top = 12, yb = top + s.depth, hb = yb + 25, w = Math.max(s.wrap + 2 * M, 130), h = hb + 4 + 5 * lines.length;
  const X = x => r2(M + x), Y = a => r2(yb - a);
  const cut = s.pts.map(([x, a], i) => `${i ? 'L' : 'M'}${X(x)} ${Y(a)}`).join('') + `L${X(s.wrap)} ${r2(hb)}L${X(0)} ${r2(hb)}Z`;
  let st = '';
  for (let i = 1; i < n; i++) st += `M${X(s.wrap * i / n)} ${Y(s.at(360 * i / n))}V${r2(hb)}`;
  const q = [0, 90, 180, 270, 360].map(d => `<text x="${X(s.wrap * d / 360)}" y="${r2(yb + 6)}" text-anchor="${d === 0 ? 'start' : d === 360 ? 'end' : 'middle'}">${d}°</text>`).join('');
  return {
    w: r2(w), h: r2(h),
    body: `<path d="${st}" fill="none" stroke="#7b858d" stroke-width="0.2"/><path d="M${X(0)} ${r2(yb)}H${X(s.wrap)}" fill="none" stroke="#333" stroke-width="0.25" stroke-dasharray="3 1.5"/>` +
      `<path class="cut" d="${cut}" fill="none" stroke="#000" stroke-width="0.35"/><g font-family="Arial, Helvetica, sans-serif" font-size="3" fill="#000">${q}` +
      lines.map((l, i) => `<text x="${M}" y="${r2(hb + 6 + 5 * i)}">${l}</text>`).join('') + '</g>',
  };
}

// Flat pattern: sector of an annulus with the apex above, or a rectangle for a cylinder. Optional glue/seam tab on the right edge.
function coneDrawing(c, seam, lines) {
  let poly, fold, tab = [];
  if (c.rect) {
    const W = c.wrap, H = c.L;
    poly = [[0, 0], [W, 0], [W, H], [0, H]]; fold = [[W, 0], [W, H]];
    if (seam) tab = [[W, 0], [W + seam, seam], [W + seam, H - seam], [W, H]];
  } else {
    const B = rad(c.sweep) / 2, P = (r, b) => [r * Math.sin(b), r * Math.cos(b)], k = Math.max(32, Math.ceil(c.sweep * 4));
    const arc = r => Array.from({ length: k + 1 }, (_, i) => P(r, -B + 2 * B * i / k));
    poly = [...arc(c.rho2), ...(c.rho1 > 0 ? arc(c.rho1).reverse() : [[0, 0]])];
    const p1 = P(c.rho1, B), p2 = P(c.rho2, B), dx = Math.sin(B), dy = Math.cos(B), nx = Math.cos(B), ny = -Math.sin(B);
    fold = [p1, p2];
    if (seam) tab = [p1, p2, [p2[0] + seam * (nx - dx), p2[1] + seam * (ny - dy)], [p1[0] + seam * (nx + dx), p1[1] + seam * (ny + dy)]];
  }
  const all = [...poly, ...tab], xs = all.map(p => p[0]), ys = all.map(p => p[1]), M = 8;
  const x0 = Math.min(...xs), y0 = Math.min(...ys), pw = Math.max(...xs) - x0, ph = Math.max(...ys) - y0;
  const path = pts => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${r2(x - x0 + M)} ${r2(y - y0 + M)}`).join('');
  const hb = ph + 2 * M;
  return {
    w: r2(Math.max(pw + 2 * M, 130)), h: r2(hb + 4 + 5 * lines.length),
    body: (tab.length ? `<path d="${path(tab)}" fill="none" stroke="#000" stroke-width="0.3"/><path d="${path(fold)}" fill="none" stroke="#333" stroke-width="0.25" stroke-dasharray="3 1.5"/>` : '') +
      `<path class="cut" d="${path(poly)}Z" fill="none" stroke="#000" stroke-width="0.35"/><g font-family="Arial, Helvetica, sans-serif" font-size="3" fill="#000">` +
      lines.map((l, i) => `<text x="${M}" y="${r2(hb + 6 + 5 * i)}">${l}</text>`).join('') + '</g>',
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
export function tiles(d, L) {
  const sx = L.tw - OVERLAP, sy = L.th - OVERLAP, cross = (x, y) => `M${r2(x - 5)} ${r2(y)}h10M${r2(x)} ${r2(y - 5)}v10M${r2(x + 2.5)} ${r2(y)}a2.5 2.5 0 1 0 -5 0a2.5 2.5 0 1 0 5 0`;
  let m = '';
  for (let c = 1; c < L.cols; c++) for (let y = 10; y < L.rows * sy + OVERLAP; y += 45) m += cross(c * sx + OVERLAP / 2, y);
  for (let r = 1; r < L.rows; r++) for (let x = 10; x < L.cols * sx + OVERLAP; x += 45) m += cross(x, r * sy + OVERLAP / 2);
  const marks = m ? `<path class="reg" d="${m}" fill="none" stroke="#555" stroke-width="0.25"/>` : '';
  const out = [];
  for (let r = 0; r < L.rows; r++) for (let c = 0; c < L.cols; c++) {
    const x = r2(c * sx), y = r2(r * sy), label = String.fromCharCode(65 + r) + (c + 1);
    out.push({ label, svg: `<svg xmlns="http://www.w3.org/2000/svg" class="tile" width="${L.tw}mm" height="${L.th}mm" viewBox="${x} ${y} ${L.tw} ${L.th}">${d.body}${marks}` +
      `<rect x="${r2(x + 0.15)}" y="${r2(y + 0.15)}" width="${r2(L.tw - 0.3)}" height="${r2(L.th - 0.3)}" fill="none" stroke="#000" stroke-width="0.3"/>` +
      `<text x="${r2(x + OVERLAP + 4)}" y="${r2(y + OVERLAP + 8)}" font-family="Arial, sans-serif" font-size="5" fill="#555">${label}</text></svg>` });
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

// Everything one page view needs. p holds mm values; u is the display unit; n is the station count.
export function build(kind, p, u, n, paper) {
  let draw, facts, table;
  if (kind === 'cone') {
    const c = cone(coneArgs(p));
    const what = c.rect ? 'Cylinder' : c.R1 ? 'Truncated cone' : 'Cone';
    draw = coneDrawing(c, p.seam, [`${what}: top ${len(p.top, u)}, bottom ${len(p.bottom, u)}, ${p.slantMode ? 'slant' : 'height'} ${len(p.hval, u)}`,
      c.rect ? `Rectangle ${len(c.wrap, u)} × ${len(c.L, u)}${p.seam ? ` + seam ${len(p.seam, u)}` : ''}` : `Sector ${deg(c.sweep)}, radii ${len(c.rho2, u)} and ${len(c.rho1, u)}${p.seam ? `, seam ${len(p.seam, u)}` : ''}`,
      'Cut on the solid line. Fold or glue on the dashed line. Print at 100%.']);
    facts = c.rect ? [['Pattern', 'rectangle (top = bottom)'], ['Width (π × D)', lenF(c.wrap, u)], ['Height', lenF(c.L, u)]]
      : [['Sector angle', deg(c.sweep)], ['Outer radius', lenF(c.rho2, u)], ['Inner radius', lenF(c.rho1, u)]];
    table = { cap: 'Layout measurements for drawing the pattern with a trammel, string or tape', head: ['Measurement', 'Value'],
      rows: c.rect ? [['Width = π × diameter', lenF(c.wrap, u)], ['Height', lenF(c.L, u)], ['Seam allowance (extra, one side)', lenF(p.seam, u)]] : [
        ['Outer radius, apex to large end', lenF(c.rho2, u)], ['Inner radius, apex to small end', lenF(c.rho1, u)], ['Sector angle', deg(c.sweep)],
        ['Outer arc length = π × large diameter', lenF(2 * Math.PI * c.R2, u)], ['Inner arc length = π × small diameter', lenF(2 * Math.PI * c.R1, u)],
        ['Straight chord between outer arc ends', lenF(c.chord2, u)], ['Straight chord between inner arc ends', lenF(c.chord1, u)],
        ['Slant height (pattern width)', lenF(c.L, u)], ['Vertical height', lenF(c.h, u)], ['Seam allowance (extra, one side)', lenF(p.seam, u)]] };
  } else {
    const s = kind === 'coping' ? coping(p) : miter(p);
    draw = wrapDrawing(s, kind === 'coping'
      ? [`Coping: branch ${len(p.od, u)} OD, header ${len(p.header, u)} OD, ${deg(p.angle)}, offset ${len(p.offset, u)}`,
        `${p.wall ? `Cut to the ${p.inside ? 'inside' : 'outside'} of a ${len(p.wall, u)} wall · ` : ''}wrap ${len(s.wrap, u)} · depth ${len(s.depth, u)}`,
        'Cut on the solid line, keep the side with the dashed square line. Print at 100%.']
      : [`Miter: pipe ${len(p.od, u)} OD, cut ${deg(p.angle)} from square`, `Wrap ${len(s.wrap, u)} · short to long point ${len(s.depth, u)}`,
        'Cut on the solid line, keep the side with the dashed square line. Print at 100%.'], n);
    facts = [['Wrap length (π × OD)', lenF(s.wrap, u)], [kind === 'coping' ? 'Cope depth' : 'Short to long point', lenF(s.depth, u)]];
    if (kind === 'miter') facts.push(['Two pieces make a turn of', deg(2 * p.angle)]);
    table = { cap: `Cut line at ${n} stations, measured from a square line drawn around the tube through the deepest point (0 at that line)`,
      head: ['Station', 'Angle', 'Around the tube from the 0° line', 'Square line to cut line'],
      rows: Array.from({ length: n }, (_, i) => [String(i + 1), deg(360 * i / n), lenF(s.wrap * i / n, u), lenF(s.at(360 * i / n), u)]) };
  }
  const L = layout(draw.w, draw.h, paper);
  facts.push(['Template size', `${len(draw.w, u)} × ${len(draw.h, u)}`], ['Prints on', `${L.pages} ${L.name} page${L.pages > 1 ? 's' : ''}, ${L.land ? 'landscape' : 'portrait'}`]);
  return { draw, facts, table, L };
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
      b.table.rows.map(r => `<tr>${r.map((v, i) => i ? `<td>${esc(v)}</td>` : `<th scope="row">${esc(v)}</th>`).join('')}</tr>`).join('') + '</tbody></table>',
  };
}
