// Gallery wall math and drawings. Pure module, shared by the browser, build.mjs and the tests.
// Lengths are inches. "up" values are heights above the floor; arrangement-local y runs down from the top edge.
export const CM = 2.54, MM = 25.4;
export const HANGERS = { wire: 'Wire', sawtooth: 'Sawtooth', drings: 'Two D-rings' };
export const LAYOUTS = { grid: 'Grid', row: 'Row', salon: 'Salon' };
export const MAX_FRAMES = 30;
const r2 = v => Math.round(v * 100) / 100;

// "1.75", "1,5", "3/4", "1 3/4", "1-3/4" -> number; anything else (blank too) -> NaN.
export function parseNum(s) {
  s = String(s ?? '').trim().replace(/^(\d*),(\d+)$/, '$1.$2');
  let m = s.match(/^(\d+(?:\.\d*)?|\.\d+)$/);
  if (m) return Number(m[1]);
  m = s.match(/^(?:(\d+)(?:\s+|-))?(\d+)\/(\d+)$/);
  return m && +m[3] > 0 ? +(m[1] || 0) + m[2] / m[3] : NaN;
}

// Nearest 1/16 in as a reduced fraction of a non-negative value: 23.4375 -> "23 7/16", 0.5 -> "1/2".
export function frac(inches, den = 16) {
  let n = Math.round(Math.abs(inches) * den), d = den;
  const w = Math.floor(n / den);
  n -= w * den;
  while (n && n % 2 === 0) { n /= 2; d /= 2; }
  return n ? (w ? `${w} ${n}/${d}` : `${n}/${d}`) : String(w);
}
export const fmtIn = x => `${frac(x)} in`;
export const fmtCm = x => `${(Math.abs(x) * CM).toFixed(1)} cm`;
// Both units, the chosen one first.
export const both = (x, u) => u === 'cm' ? `${fmtCm(x)} (${fmtIn(x)})` : `${fmtIn(x)} (${fmtCm(x)})`;
export const one = (x, u) => u === 'cm' ? fmtCm(x) : fmtIn(x);

// Where each nail sits relative to the frame: dx from the vertical centre line (+ right), dy below the top edge.
// Wire: drop is measured from the top of the frame to the wire pulled up taut at the centre, which is where it rests on the nail.
export function nailOffsets(f) {
  return f.hanger === 'drings' ? [{ dx: -f.spacing / 2, dy: f.drop }, { dx: f.spacing / 2, dy: f.drop }] : [{ dx: 0, dy: f.drop }];
}

// Frame top-left corners inside the arrangement box (x right, y down) plus the box size W x H.
export function arrange(frames, { layout = 'grid', cols = 3, gap = 2, align = 'center' } = {}) {
  const n = frames.length, pos = [];
  if (layout === 'row') {
    const H = Math.max(...frames.map(f => f.h));
    let x = 0;
    for (const f of frames) { pos.push({ x, y: align === 'top' ? 0 : align === 'bottom' ? H - f.h : (H - f.h) / 2 }); x += f.w + gap; }
    return { W: x - gap, H, pos };
  }
  if (layout === 'grid') {
    // Each frame is centred in its cell; cells share the widest frame of their column and the tallest of their row.
    const c = Math.min(cols, n), rows = Math.ceil(n / c);
    const colW = Array.from({ length: c }, (_, j) => Math.max(...frames.filter((_, i) => i % c === j).map(f => f.w)));
    const rowH = Array.from({ length: rows }, (_, r) => Math.max(...frames.slice(r * c, r * c + c).map(f => f.h)));
    const span = k => colW.slice(0, k).reduce((a, b) => a + b, 0) + gap * Math.max(0, k - 1);
    const W = span(c);
    let y = 0;
    for (let r = 0; r < rows; r++) {
      const k = Math.min(c, n - r * c), shift = (W - span(k)) / 2; // a short last row is centred
      for (let j = 0; j < k; j++) {
        const f = frames[r * c + j], x0 = shift + span(j) + (j ? gap : 0);
        pos.push({ x: x0 + (colW[j] - f.w) / 2, y: y + (rowH[r] - f.h) / 2 });
      }
      y += rowH[r] + gap;
    }
    return { W, H: y - gap, pos };
  }
  // Salon: built out from the centre. The largest frame takes the middle column; the others fill columns of stacked frames,
  // largest first, no taller than the limit below, each added on the narrower side. Stacked neighbours are exactly `gap` apart,
  // and so are the widest frames of neighbouring columns; narrower frames are centred in their column.
  const order = frames.map((f, i) => i).sort((a, b) => frames[b].w * frames[b].h - frames[a].w * frames[a].h || a - b);
  // Column height limit: the tallest frame, or the side of a square with the frames' total area if that is more (keeps big sets from becoming a long strip).
  const limit = Math.max(...frames.map(f => f.h), Math.sqrt(frames.reduce((a, f) => a + f.w * f.h, 0))) + 1e-9, columns = [];
  while (order.length) {
    const col = [order.shift()];
    let h = frames[col[0]].h;
    for (let k = 0; k < order.length;) {
      if (h + gap + frames[order[k]].h <= limit) { h += gap + frames[order[k]].h; col.push(...order.splice(k, 1)); } else k++;
    }
    columns.push({ col, h, w: Math.max(...col.map(i => frames[i].w)) });
  }
  const seq = [columns[0]];
  let lw = 0, rw = 0; // each column goes on the narrower side, right first
  for (const c of columns.slice(1)) if (rw <= lw) { seq.push(c); rw += c.w + gap; } else { seq.unshift(c); lw += c.w + gap; }
  const H = Math.max(...columns.map(c => c.h));
  let x = 0;
  for (const c of seq) {
    let y = (H - c.h) / 2;
    for (const i of c.col) { pos[i] = { x: x + (c.w - frames[i].w) / 2, y }; y += frames[i].h + gap; }
    x += c.w + gap;
  }
  return { W: x - gap, H, pos };
}

// Height of the nail above the floor for one frame (the hanging-height calculator; plan() gives the same numbers).
export const nailHeight = ({ h, drop, anchor = 'eye', eye = 57, furnH = 0, above = 8 }) => (anchor === 'eye' ? eye + h / 2 : furnH + above + h) - drop;

// Everything the planner shows. Centre point: cx from the left end of the wall, cy above the floor.
export function plan(p) {
  const a = arrange(p.frames, p);
  const cx = p.centerX ?? p.wallW / 2;
  const cy = p.anchor === 'furniture' ? p.furnH + p.above + a.H / 2 : p.eye;
  const left = cx - a.W / 2, top = cy + a.H / 2, bottom = cy - a.H / 2;
  const frames = p.frames.map((f, i) => {
    const x = a.pos[i].x, ftop = top - a.pos[i].y;
    const nails = nailOffsets(f).map(o => {
      const nx = x + f.w / 2 + o.dx, up = ftop - o.dy;
      return { x: nx, wx: left + nx, up, dx: left + nx - cx, dy: up - cy };
    });
    return { ...f, n: i + 1, x, left: left + x, top: ftop, bottom: ftop - f.h, nails };
  });
  const warn = [], u = p.unit;
  if (left < -1e-9) warn.push(`The arrangement runs ${one(-left, u)} past the left end of the wall.`);
  if (left + a.W > p.wallW + 1e-9) warn.push(`The arrangement runs ${one(left + a.W - p.wallW, u)} past the right end of the wall.`);
  if (top > p.wallH + 1e-9) warn.push(`The top of the arrangement is ${one(top - p.wallH, u)} above the ceiling height.`);
  if (bottom < -1e-9) warn.push(`The bottom of the arrangement is ${one(-bottom, u)} below the floor. Raise the centre or use fewer rows.`);
  if (p.anchor === 'furniture' && p.furnW > 0 && a.W > p.furnW + 1e-9) warn.push(`The arrangement is wider than the furniture below it (${one(a.W, u)} against ${one(p.furnW, u)}).`);
  return { W: a.W, H: a.H, cx, cy, left, top, bottom, frames, warn };
}

// [[field, message]] for impossible or out-of-range input. Field names match the form; frame fields are "w-0", "drop-2" and so on.
export function validate(p) {
  const e = [], u = p.unit, bad = (k, m) => e.push([k, m]);
  const range = (k, v, lo, hi, name) => {
    if (!Number.isFinite(v)) bad(k, `Enter the ${name} as a number, for example ${u === 'cm' ? '40.5' : '16 or 10 1/2'}.`);
    else if (v < lo - 1e-9 || v > hi + 1e-9) bad(k, `The ${name} must be between ${one(lo, u)} and ${one(hi, u)}.`);
    else return true;
  };
  range('wallW', p.wallW, 12, 1200, 'wall width');
  range('wallH', p.wallH, 48, 360, 'ceiling height');
  if (!p.frames.length) bad('frames', 'Add at least one frame.');
  if (p.frames.length > MAX_FRAMES) bad('frames', `Plan at most ${MAX_FRAMES} frames at a time.`);
  p.frames.forEach((f, i) => {
    const okW = range('w-' + i, f.w, 1, 120, 'frame width'), okH = range('h-' + i, f.h, 1, 120, 'frame height');
    if (range('drop-' + i, f.drop, 0, 120, 'hanger drop') && okH && f.drop >= f.h) bad('drop-' + i, 'The drop must be less than the frame height. Measure from the top edge of the frame down to the hanger.');
    if (f.hanger === 'drings' && range('spacing-' + i, f.spacing, 0.25, 120, 'D-ring spacing') && okW && f.spacing > f.w) bad('spacing-' + i, 'The D-rings cannot be further apart than the frame is wide. Measure centre to centre.');
  });
  range('gap', p.gap, 0, 24, 'gap');
  if (p.layout === 'grid' && !(Number.isInteger(p.cols) && p.cols >= 1 && p.cols <= 12)) bad('cols', 'Choose 1 to 12 columns.');
  if (p.anchor === 'furniture') {
    range('furnH', p.furnH, 0, 96, 'furniture height'); range('above', p.above, 0, 48, 'space above the furniture');
    range('furnW', p.furnW, 0, 600, 'furniture width');
  } else range('eye', p.eye, 36, 84, 'centre height');
  if (p.centerX !== null && range('centerX', p.centerX, 0, 1200, 'centre position') && Number.isFinite(p.wallW) && p.centerX > p.wallW) bad('centerX', 'The centre must be on the wall: no more than the wall width from its left end.');
  return e;
}

// ---- Prefill links: sizes and hardware only, always in inches. "16x20w3" = 16 x 20 in, wire, 3 in drop; "24x36d2_16" = D-rings 16 in apart.
const CODE = { wire: 'w', sawtooth: 's', drings: 'd' }, UNCODE = { w: 'wire', s: 'sawtooth', d: 'drings' };
const num = v => String(r2(v));
export function toHash(q) {
  const f = q.frames.map(f => `${num(f.w)}x${num(f.h)}${CODE[f.hanger]}${num(f.drop)}${f.hanger === 'drings' ? '_' + num(f.spacing) : ''}`).join(',');
  return `l=${q.layout}&c=${q.cols ?? 3}&g=${num(q.gap)}${q.align && q.align !== 'center' ? '&a=' + q.align : ''}&f=${f}`;
}
export function fromHash(h) {
  const s = new URLSearchParams(String(h).replace(/^#/, ''));
  const frames = (s.get('f') || '').split(',').map(c => c.match(/^([\d.]+)x([\d.]+)([wsd])([\d.]+)(?:_([\d.]+))?$/)).filter(Boolean)
    .slice(0, MAX_FRAMES).map(m => ({ w: +m[1], h: +m[2], hanger: UNCODE[m[3]], drop: +m[4], spacing: m[3] === 'd' ? +(m[5] || 0) : 0 }));
  if (!frames.length || !LAYOUTS[s.get('l')]) return null;
  return { layout: s.get('l'), cols: Math.min(12, Math.max(1, parseInt(s.get('c'), 10) || 3)), gap: Math.min(24, +s.get('g') || 0),
    align: ['top', 'bottom'].includes(s.get('a')) ? s.get('a') : 'center', frames };
}

// Ready-made arrangements (gallery-wall-layouts page and prefill links).
const rep = (k, f) => Array.from({ length: k }, () => ({ ...f }));
const WIRE = (w, h, drop) => ({ w, h, hanger: 'wire', drop, spacing: 0 });
const DR = (w, h, drop, spacing) => ({ w, h, hanger: 'drings', drop, spacing });
const SAW = (w, h) => ({ w, h, hanger: 'sawtooth', drop: 0.5, spacing: 0 });
export const PRESETS = [
  { id: 'grid-6', name: 'Six-frame grid, 16 × 20', layout: 'grid', cols: 3, gap: 2, frames: rep(6, WIRE(16, 20, 3)),
    use: 'Two rows of three matching frames. Fits above a 72–84 in sofa or on an open wall. The classic look for a photo series.' },
  { id: 'grid-9', name: 'Nine-frame grid, 11 × 14', layout: 'grid', cols: 3, gap: 2, frames: rep(9, SAW(11, 14)),
    use: 'A 3 × 3 square of small frames. Reads as one large piece, so it can fill a wall on its own. Even gaps matter most here.' },
  { id: 'row-3', name: 'Row of three, 24 × 36', layout: 'row', cols: 3, gap: 3, frames: rep(3, DR(24, 36, 3, 18)),
    use: 'Three large prints side by side with centres on one line. Suits a long sofa, a bed or a hallway.' },
  { id: 'row-5', name: 'Row of five, bottom edges aligned', layout: 'row', cols: 5, gap: 2.5, align: 'bottom',
    frames: [WIRE(11, 14, 2.5), WIRE(16, 20, 3), WIRE(12, 16, 2.5), WIRE(16, 20, 3), WIRE(11, 14, 2.5)],
    use: 'Mixed sizes on a shared bottom line, as if they stood on a ledge. Good above a console or a low cabinet.' },
  { id: 'salon-1-6', name: 'Salon wall: one 24 × 36 and six smaller', layout: 'salon', cols: 3, gap: 2,
    frames: [DR(24, 36, 3, 16), WIRE(16, 20, 3), WIRE(16, 20, 3), WIRE(11, 14, 2.5), WIRE(11, 14, 2.5), WIRE(11, 14, 2.5), WIRE(11, 14, 2.5)],
    use: 'A large anchor piece in the middle with stacks of smaller frames on both sides. Every gap between stacked frames is the same.' },
  { id: 'salon-mixed', name: 'Mixed salon wall, ten frames', layout: 'salon', cols: 3, gap: 2,
    frames: [DR(18, 24, 2.5, 12), DR(18, 24, 2.5, 12), WIRE(11, 14, 2.5), WIRE(11, 14, 2.5), WIRE(11, 14, 2.5), WIRE(11, 14, 2.5), SAW(8, 10), SAW(8, 10), SAW(8, 10), SAW(8, 10)],
    use: 'Portrait and small frames packed tight around two medium anchors. A starting point for a family photo wall.' },
];

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hangText = (f, u) => f.hanger === 'drings' ? `D-rings ${one(f.spacing, u)} apart, ${one(f.drop, u)} drop` : `${HANGERS[f.hanger].toLowerCase()}, ${one(f.drop, u)} drop`;
const nailName = (f, k) => f.nails.length > 1 ? (k ? 'Right' : 'Left') : '1';
const side = (v, u, pos, neg, zero) => Math.abs(v) < 1 / 32 ? zero : `${both(v, u)} ${v > 0 ? pos : neg}`;

// Table cells for one nail under the chosen reference: 'edge' (left edge of arrangement + floor), 'wall' (left end of wall + floor), 'center'.
export function nailCells(nl, ref, u) {
  if (ref === 'center') return [side(nl.dx, u, 'right', 'left', 'on the centre line'), side(nl.dy, u, 'above', 'below', 'level with the centre')];
  return [both(ref === 'wall' ? nl.wx : nl.x, u), both(nl.up, u)];
}
export const REFS = {
  edge: ['From the left edge of the arrangement', 'Above the floor'],
  wall: ['From the left end of the wall', 'Above the floor'],
  center: ['Left or right of the centre line', 'Above or below the centre point'],
};

// Scaled preview of the wall (crop = arrangement only). One SVG unit = 1 in.
export function previewSvg(P, p, { crop = false, label = 'Wall preview' } = {}) {
  const fy = up => r2(p.wallH - up);
  let x0 = 0, x1 = p.wallW, y0 = 0, y1 = p.wallH;
  if (crop) { x0 = P.left - 4; x1 = P.left + P.W + 4; y0 = p.wallH - P.top - 4; y1 = p.wallH - P.bottom + 4; }
  else { x0 = Math.min(0, P.left - 2); x1 = Math.max(p.wallW, P.left + P.W + 2); y0 = Math.min(0, fy(P.top) - 2); y1 = Math.max(p.wallH, fy(P.bottom) + 2) + 1; }
  const vw = r2(x1 - x0), vh = r2(y1 - y0), k = Math.max(vw, vh * 1.4) / 100; // marker size relative to the view
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r2(x0)} ${r2(y0)} ${vw} ${vh}" role="img" aria-label="${esc(label)}">`;
  if (!crop) {
    s += `<rect class="wall" x="0" y="0" width="${p.wallW}" height="${p.wallH}"/><path class="floor" d="M${r2(x0)} ${p.wallH}H${r2(x1)}"/>`;
    if (p.anchor === 'furniture' && p.furnW > 0 && p.furnH > 0) s += `<rect class="furn" x="${r2(P.cx - p.furnW / 2)}" y="${fy(p.furnH)}" width="${r2(p.furnW)}" height="${r2(p.furnH)}"/>`;
    s += `<path class="guide" d="M${r2(x0)} ${fy(P.cy)}H${r2(x1)}M${r2(P.cx)} ${r2(y0)}V${p.wallH}"/>`;
  }
  for (const f of P.frames) {
    const fs = r2(Math.min(f.w, f.h) * 0.4);
    s += `<rect class="pic" x="${r2(f.left)}" y="${fy(f.top)}" width="${r2(f.w)}" height="${r2(f.h)}"/>` +
      `<text class="fnum" x="${r2(f.left + f.w / 2)}" y="${r2(fy(f.top) + f.h / 2 + fs * 0.35)}" font-size="${fs}" text-anchor="middle">${f.n}</text>` +
      f.nails.map(nl => `<circle class="nail" cx="${r2(nl.wx)}" cy="${fy(nl.up)}" r="${r2(Math.max(0.35, k * 0.9))}"/>`).join('');
  }
  if (!crop) s += `<path class="cpt" d="M${r2(P.cx - 2 * k)} ${fy(P.cy)}h${r2(4 * k)}M${r2(P.cx)} ${r2(fy(P.cy) - 2 * k)}v${r2(4 * k)}"/>`;
  return s + '</svg>';
}

// Result panel HTML (also pre-rendered by build.mjs).
export function views(P, p, ref = 'edge') {
  const u = p.unit, nails = P.frames.reduce((a, f) => a + f.nails.length, 0);
  const facts = [
    ['Arrangement size', `${one(P.W, u)} × ${one(P.H, u)}`],
    ['Centre point', `${one(P.cx, u)} from the left end, ${one(P.cy, u)} up`],
    ['Top and bottom edges', `${one(P.top, u)} and ${one(P.bottom, u)} above the floor`],
    ['Left edge of arrangement', `${one(P.left, u)} from the left end of the wall`],
    ['Nails', `${nails} for ${P.frames.length} frame${P.frames.length > 1 ? 's' : ''}`],
  ];
  const [hx, hy] = REFS[ref];
  const rows = P.frames.flatMap(f => f.nails.map((nl, k) => [`${f.n}`, nailName(f, k), ...nailCells(nl, ref, u)]));
  const table = `<table><caption>Nail positions: where the hanger rests on each nail. ${esc(hx)}; ${esc(hy.toLowerCase())}.</caption>` +
    `<thead><tr><th scope="col">Frame</th><th scope="col">Nail</th><th scope="col">${esc(hx)}</th><th scope="col">${esc(hy)}</th></tr></thead><tbody>` +
    rows.map(r => `<tr><th scope="row">${r[0]}</th>${r.slice(1).map(v => `<td>${esc(v)}</td>`).join('')}</tr>`).join('') + '</tbody></table>';
  const start = ref === 'center'
    ? `Mark the centre point ${both(P.cx, u)} from the left end of the wall and ${both(P.cy, u)} above the floor. Draw a level line and a plumb line through it. Measure every nail from that point.`
    : ref === 'wall' ? 'Measure every nail from the left end of the wall (the corner or the trim) and up from the floor, not from the top of the baseboard.'
    : `Mark the left edge of the arrangement ${both(P.left, u)} from the left end of the wall and draw a plumb line there. Measure across from that line and up from the floor.`;
  const steps = `<li>${esc(start)}</li>` + P.frames.map(f => {
    const where = f.nails.map((nl, k) => { const [a, b] = nailCells(nl, ref, u); return `${f.nails.length > 1 ? (k ? 'right nail ' : 'left nail ') : 'nail '}${a} ${ref === 'center' ? 'and' : 'across,'} ${b}${ref === 'center' ? '' : ' up'}`; }).join('; ');
    return `<li><strong>Frame ${f.n}</strong> (${one(f.w, u)} × ${one(f.h, u)}, ${esc(hangText(f, u))}): ${esc(where)}.${f.nails.length > 1 ? ' Check the two marks with a level.' : ''} Top edge ends at ${esc(both(f.top, u))}.</li>`;
  }).join('');
  return {
    facts: facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join(''),
    preview: previewSvg(P, p, { label: `Scaled wall preview with ${P.frames.length} frames and ${nails} nail marks. Exact positions are in the table.` }),
    table, steps: `<ol>${steps}</ol>`,
    warn: P.warn.map(w => `<li>${esc(w)}</li>`).join(''),
  };
}

// ---- True-scale paper templates. One SVG user unit = 1 mm.
export const PAPER = { letter: [215.9, 279.4, 'Letter'], a4: [210, 297, 'A4'] };
export const MARGIN = 10, OVERLAP = 10, FOOT = 58, MAX_PAGES = 60;

// Frame outline at full size with the nail marks. 'strip' keeps only the top of the frame down to 2 in below the nails.
export function templateDrawing(f, u, ref, strip = false) {
  const M = 8, W = f.w * MM, Hf = f.h * MM, dropMm = f.drop * MM;
  const H = strip ? Math.min(Hf, dropMm + 2 * MM) : Hf, open = H < Hf - 1e-6;
  const X = x => r2(M + x), Y = y => r2(M + y);
  let body = open ? `<path class="cut" d="M${X(0)} ${Y(H)}V${Y(0)}H${X(W)}V${Y(H)}" fill="none" stroke="#000" stroke-width="0.5"/><path d="M${X(0)} ${Y(H)}H${X(W)}" fill="none" stroke="#555" stroke-width="0.3" stroke-dasharray="3 2"/>`
    : `<rect class="cut" x="${X(0)}" y="${Y(0)}" width="${r2(W)}" height="${r2(H)}" fill="none" stroke="#000" stroke-width="0.5"/>`;
  body += `<path d="M${X(W / 2)} ${Y(0)}V${Y(H)}" fill="none" stroke="#777" stroke-width="0.25" stroke-dasharray="4 2"/>`;
  if (f.nails.length > 1) body += `<path d="M${X(0)} ${Y(dropMm)}H${X(W)}" fill="none" stroke="#777" stroke-width="0.25" stroke-dasharray="4 2"/>`;
  const where = f.nails.map(nl => { const [a, b] = nailCells(nl, ref, u); return ref === 'center' ? `${a} / ${b}` : `${a} across, ${b} up`; });
  nailOffsets(f).forEach((o, k) => {
    const x = X(W / 2 + o.dx * MM), y = Y(o.dy * MM);
    body += `<path class="nailmark" d="M${r2(x - 8)} ${y}h16M${x} ${r2(y - 8)}v16M${r2(x + 3)} ${y}a3 3 0 1 0 -6 0a3 3 0 1 0 6 0" fill="none" stroke="#c0182c" stroke-width="0.4"/>` +
      `<text x="${r2(x + 4)}" y="${r2(y - 2.5)}" font-size="3.5" fill="#c0182c">NAIL</text><text x="${r2(x + 4)}" y="${r2(y + 5.5)}" font-size="2.8" fill="#c0182c">${esc(where[k])}</text>`;
  });
  const lines = [`Frame ${f.n} · ${one(f.w, u)} × ${one(f.h, u)} · ${hangText(f, u)}`,
    ...where.map((w, k) => `${f.nails.length > 1 ? (k ? 'Right nail: ' : 'Left nail: ') : 'Nail: '}${w}`),
    ...(open ? ['Top part of the frame only (saves paper).'] : []), 'Tape up with the top edge level. Nail through the marks. Tear the paper off.'];
  const ty = M + H + 7;
  body += `<text x="${X(W / 2 + 6)}" y="${Y(Math.max(H / 2, dropMm + 16))}" font-size="${r2(Math.min(20, Math.max(6, W / 8)))}" fill="#999">${f.n}</text>` +
    `<text x="${X(2)}" y="${Y(-2)}" font-size="3" fill="#555">TOP OF FRAME</text>` +
    `<g font-family="Arial, Helvetica, sans-serif" font-size="3.4" fill="#000">${lines.map((l, i) => `<text x="${M}" y="${r2(ty + 5 * i)}">${esc(l)}</text>`).join('')}</g>`;
  return { w: r2(Math.max(W + 2 * M, 160)), h: r2(ty + 5 * lines.length), body: `<g font-family="Arial, Helvetica, sans-serif">${body}</g>` };
}

// Picks portrait or landscape (fewer pages wins, portrait on a tie). Each page: tile on top, calibration footer below.
export function pageLayout(w, h, paper) {
  const [pw, ph, name] = PAPER[paper];
  const opt = land => {
    const W = r2((land ? ph : pw) - 2 * MARGIN - 1), H = r2((land ? pw : ph) - 2 * MARGIN - 1), tw = W, th = r2(H - FOOT);
    const k = (L, t) => L <= t ? 1 : Math.ceil((L - OVERLAP) / (t - OVERLAP));
    const cols = k(w, tw), rows = k(h, th);
    return { name, paper, land, tw, th, cols, rows, pages: cols * rows };
  };
  const a = opt(false), b = opt(true);
  return b.pages < a.pages ? b : a;
}

// One SVG per page, cropped from the drawing; crosshair marks sit in the middle of each 10 mm overlap so they print on both pages.
export function tiles(d, L, prefix = '') {
  const sx = L.tw - OVERLAP, sy = L.th - OVERLAP, cross = (x, y) => `M${r2(x - 5)} ${r2(y)}h10M${r2(x)} ${r2(y - 5)}v10M${r2(x + 2.5)} ${r2(y)}a2.5 2.5 0 1 0 -5 0a2.5 2.5 0 1 0 5 0`;
  let m = '';
  for (let c = 1; c < L.cols; c++) for (let y = 10; y < L.rows * sy + OVERLAP; y += 45) m += cross(c * sx + OVERLAP / 2, y);
  for (let r = 1; r < L.rows; r++) for (let x = 10; x < L.cols * sx + OVERLAP; x += 45) m += cross(x, r * sy + OVERLAP / 2);
  const marks = m ? `<path class="reg" d="${m}" fill="none" stroke="#555" stroke-width="0.25"/>` : '';
  const out = [];
  for (let r = 0; r < L.rows; r++) for (let c = 0; c < L.cols; c++) {
    const x = r2(c * sx), y = r2(r * sy), label = prefix + String.fromCharCode(65 + r) + (c + 1);
    out.push({ label, svg: `<svg xmlns="http://www.w3.org/2000/svg" class="tile" width="${L.tw}mm" height="${L.th}mm" viewBox="${x} ${y} ${L.tw} ${L.th}">${d.body}${marks}` +
      `<rect x="${r2(x + 0.15)}" y="${r2(y + 0.15)}" width="${r2(L.tw - 0.3)}" height="${r2(L.th - 0.3)}" fill="none" stroke="#000" stroke-width="0.3"/>` +
      `<text x="${r2(x + OVERLAP + 4)}" y="${r2(y + OVERLAP + 8)}" font-family="Arial, sans-serif" font-size="5" fill="#555">${label}</text></svg>` });
  }
  return out;
}

const CAL = '<rect class="cal50" x="1" y="1" width="50" height="50" fill="none" stroke="#000" stroke-width="0.3"/><rect class="cal2in" x="57" y="1" width="50.8" height="50.8" fill="none" stroke="#000" stroke-width="0.3"/>' +
  '<g font-family="Arial, sans-serif" font-size="4" text-anchor="middle" fill="#000"><text x="26" y="25">50 mm</text><text x="26" y="31">square</text><text x="82.4" y="25">2 in</text><text x="82.4" y="31">square</text></g>';
export const calSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="cal" width="110mm" height="53mm" viewBox="0 0 110 53" aria-hidden="true">${CAL}</svg>`;

// ---- Form markup shared by build.mjs (pre-rendered defaults) and app.js (frame rows added in the browser).
export const DROP_HINT = {
  wire: 'Top edge to the wire, pulled up taut.',
  sawtooth: 'Top edge to the teeth.',
  drings: 'Top edge to the inside top of the rings, pulled up.',
};
export const field = (name, label, value, hint, { len = true, opt = false, hide = false, cls = '' } = {}) => `<div class="f${cls ? ' ' + cls : ''}"${hide ? ' hidden' : ''}>
  <label for="f-${name}">${label}${len ? ' <span class="u" data-u>in</span>' : ''}</label>
  <input id="f-${name}" name="${name}" value="${esc(value)}" inputmode="decimal" autocomplete="off" spellcheck="false"${len ? ' data-len' : ''}${opt ? ' data-opt' : ''} aria-describedby="${hint ? `h-${name} ` : ''}e-${name}">
  ${hint ? `<p class="hint" id="h-${name}">${hint}</p>` : ''}
  <p class="err" id="e-${name}" hidden></p>
</div>`;
export const frameFields = (i, f, u) => `<fieldset class="frame" data-i="${i}"><legend>Frame ${i + 1}</legend><div class="fgrid">
${field('w-' + i, 'Width', f.w, '')}${field('h-' + i, 'Height', f.h, '')}
<div class="f"><label for="f-hanger-${i}">Hanger</label><select id="f-hanger-${i}" name="hanger-${i}">${Object.entries(HANGERS).map(([v, l]) => `<option value="${v}"${v === f.hanger ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
${field('drop-' + i, 'Drop', f.drop, DROP_HINT[f.hanger] || DROP_HINT.wire)}${field('spacing-' + i, 'Ring spacing', f.spacing, 'Centre to centre.', { hide: f.hanger !== 'drings' })}
<div class="f rmf"><button type="button" class="rm" data-rm="${i}" aria-label="Remove frame ${i + 1}">Remove</button></div>
</div></fieldset>`.replace(/data-u>in</g, `data-u>${u}<`);

// Form state (strings as typed) -> numbers in inches for plan() and validate(). Blank optional fields: furniture width 0, centre = middle.
export const DEFAULT = {
  unit: 'in', wallW: '120', wallH: '96', layout: 'grid', cols: '3', align: 'center', gap: '2', anchor: 'eye', eye: '57',
  furnW: '84', furnH: '34', above: '8', centerX: '', ref: 'edge', paper: 'letter', tpl: 'strip', tplFrame: 'all',
  frames: Array.from({ length: 6 }, () => ({ w: '16', h: '20', hanger: 'wire', drop: '3', spacing: '10' })),
};
export function params(s) {
  const k = s.unit === 'cm' ? 1 / CM : 1, L = v => parseNum(v) * k, blank = v => String(v ?? '').trim() === '';
  return {
    unit: s.unit, wallW: L(s.wallW), wallH: L(s.wallH), layout: s.layout, cols: +s.cols, align: s.align, gap: L(s.gap), anchor: s.anchor,
    eye: L(s.eye), furnW: blank(s.furnW) ? 0 : L(s.furnW), furnH: L(s.furnH), above: L(s.above), centerX: blank(s.centerX) ? null : L(s.centerX),
    frames: s.frames.map(f => ({ w: L(f.w), h: L(f.h), hanger: HANGERS[f.hanger] ? f.hanger : 'wire', drop: L(f.drop), spacing: f.hanger === 'drings' ? L(f.spacing) : 0 })),
  };
}
