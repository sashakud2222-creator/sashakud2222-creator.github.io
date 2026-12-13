// HTML/SVG strings for the layout output. Shared by app.js and build.mjs (pre-rendered default). Numbers only, no user text.
import { inch16, mm0, mm1, KINDS, OPENING_NAMES, IN } from './batten.js';

const both = (v, unit, dp1) => unit === 'in' ? [inch16(v), dp1 ? mm1(v) : mm0(v)] : [dp1 ? mm1(v) : mm0(v), inch16(v)];
const cell = (v, unit) => { const [a, c] = both(v, unit); return `<span class="p">${a}</span> <span class="s">${c}</span>`; };
const fact = (dt, dd) => `<div><dt>${dt}</dt><dd>${dd}</dd></div>`;
const len = (v, unit) => { const [a, c] = both(v, unit, true); return `${a} <span class="s">(${c})</span>`; };
const n2 = v => +v.toFixed(2);

export function facts(l, unit) {
  return [
    fact('Wall', `${unit === 'in' ? inch16(l.W) : mm0(l.W)} wide × ${unit === 'in' ? inch16(l.H) : mm0(l.H)} high`),
    fact('Vertical battens', String(l.n)),
    fact('Gap between battens', len(l.gap, unit)),
    fact('On-center spacing', len(l.oc, unit)),
    fact('Ends', l.ends === 'gaps' ? `Gap at each end, first batten at ${unit === 'in' ? inch16(l.xs[0]) : mm0(l.xs[0])}` : 'Battens tight to both corners'),
    fact('Middle of the wall', l.centered === 'batten' ? 'A batten is centered' : 'A gap is centered'),
    fact('Full batten length', len(l.y1 - l.y0, unit)),
    l.rail > 0 ? fact('Top rail', `bottom edge at ${unit === 'in' ? inch16(l.y1) : mm0(l.y1)} from the floor`) : '',
    l.style === 'grid' ? fact('Grid boxes', `${l.rows} rows · ${unit === 'in' ? inch16(l.gap) : mm0(l.gap)} wide × ${unit === 'in' ? inch16(l.boxH) : mm0(l.boxH)} tall`) : '',
  ].join('');
}

export function svg(l, unit) {
  const { W, H } = l, M = Math.max(W, H), pad = M * 0.07, fs = M / 42, sw = M / 700, Y = y => n2(H - y);
  const r = (x, y, w, h, a) => `<rect x="${n2(x)}" y="${Y(y + h)}" width="${n2(w)}" height="${n2(h)}" ${a}/>`;
  const t = (x, y, s, a = '') => `<text x="${n2(x)}" y="${n2(y)}" font-size="${n2(fs)}" text-anchor="middle" ${a}>${s}</text>`;
  const f = v => unit === 'in' ? inch16(v) : mm0(v);
  const o = [];
  o.push(r(0, 0, W, H, `fill="#f7f4ee" stroke="#2c3a47" stroke-width="${n2(sw * 2)}"`));
  o.push(r(0, 0, W, l.topY, 'fill="#dfe5e1"'));
  if (l.bottom === 'keep') o.push(r(0, 0, W, l.base, `fill="#e9e3d6" stroke="#7b858c" stroke-width="${n2(sw)}" stroke-dasharray="${n2(sw * 4)}"`));
  for (const p of l.pieces) o.push(r(p.x, p.y, p.w, p.h, `fill="#ffffff" stroke="#2c3a47" stroke-width="${n2(sw)}"`));
  l.openings.forEach((op, i) => {
    o.push(r(op.x, op.y, op.w, op.h, `fill="${op.type === 'door' ? '#e6d6bd' : op.type === 'window' ? '#c8dbe8' : '#fdfcf9'}" stroke="#2c3a47" stroke-width="${n2(sw * 1.5)}"`));
    if (op.w > fs * 4 && op.h > fs * 1.5) o.push(t(op.x + op.w / 2, Y(op.y + op.h / 2) + fs / 3, `${OPENING_NAMES[op.type]} ${i + 1}`, 'fill="#2c3a47"'));
  });
  const step = Math.max(1, Math.ceil(fs * 1.8 / l.oc));
  l.battens.forEach((b, i) => { if (i % step === 0) o.push(t(b.xc, -pad * 0.35, String(b.i), 'fill="#2c3a47" font-weight="700"')); });
  // overall width and one gap
  const dy = H + pad * 0.75, tick = (x, y) => `<path d="M${n2(x)} ${n2(y - fs / 2)}v${n2(fs)}" stroke="#2c3a47" stroke-width="${n2(sw)}"/>`;
  o.push(`<path d="M0 ${n2(dy)}H${n2(W)}" stroke="#2c3a47" stroke-width="${n2(sw)}"/>`, tick(0, dy), tick(W, dy), t(W / 2, dy + fs * 1.3, f(W), 'fill="#2c3a47"'));
  const g0 = l.ends === 'gaps' ? 0 : l.xs[0] + l.batten, gy = Y(l.y0 + Math.min((l.y1 - l.y0) * 0.12, fs * 3));
  o.push(`<path d="M${n2(g0)} ${n2(gy)}H${n2(g0 + l.gap)}" stroke="#a5461a" stroke-width="${n2(sw * 1.5)}"/>`, tick(g0, gy).replace('#2c3a47', '#a5461a'), tick(g0 + l.gap, gy).replace('#2c3a47', '#a5461a'));
  if (l.gap > fs * 3.2) o.push(t(g0 + l.gap / 2, gy - fs * 0.45, f(l.gap), 'fill="#a5461a" font-weight="700"'));
  const label = `Elevation of a ${f(W)} by ${f(H)} wall with ${l.n} vertical battens spaced ${f(l.gap)} apart. Exact positions are in the marking table.`;
  return `<svg class="elev" viewBox="${n2(-pad)} ${n2(-pad)} ${n2(W + 2 * pad)} ${n2(H + pad * 2.3)}" role="img" aria-label="${label}" font-family="system-ui, sans-serif">${o.join('')}</svg>`;
}

export function marks(l, unit) {
  const full = l.y1 - l.y0;
  const rows = l.battens.map(b => {
    const cuts = b.cuts.length === 1 && Math.abs(b.cuts[0][1] - b.cuts[0][0] - full) < 0.01 ? 'full length'
      : b.cuts.length ? b.cuts.map(([p, q]) => unit === 'in' ? inch16(q - p) : mm0(q - p)).join(' + ') : 'none (inside an opening)';
    return `<tr><th scope="row">${b.i}</th><td>${cell(b.xl, unit)}</td><td>${cell(b.xc, unit)}</td><td>${cell(b.xr, unit)}</td><td>${cuts}</td></tr>`;
  }).join('');
  return `<table><caption>Batten marks, measured from the left corner</caption><thead><tr><th scope="col">Batten</th><th scope="col">Left edge</th><th scope="col">Center</th><th scope="col">Right edge</th><th scope="col">Pieces, bottom to top</th></tr></thead><tbody>${rows}</tbody></table>`;
}

export function gridRows(l, unit) {
  if (l.style !== 'grid' || !l.hys.length) return '';
  const rows = l.hys.map((y, k) => `<tr><th scope="row">${k + 1}</th><td>${cell(y, unit)}</td><td>${cell(y + l.batten, unit)}</td></tr>`).join('');
  return `<table><caption>Horizontal grid battens, measured up from the floor</caption><thead><tr><th scope="col">Row line</th><th scope="col">Bottom edge</th><th scope="col">Top edge</th></tr></thead><tbody>${rows}</tbody></table>`;
}

export function cuts(list, unit) {
  const rows = list.map(c => `<tr><td>${KINDS[c.kind]}</td><td>${cell(c.len, unit)}</td><td>${c.qty}</td></tr>`).join('');
  return `<table><caption>Cut list for this wall</caption><thead><tr><th scope="col">Part</th><th scope="col">Length</th><th scope="col">Qty</th></tr></thead><tbody>${rows}</tbody></table>`;
}

export function shop(groups, unit, walls) {
  const f = v => unit === 'in' ? inch16(v) : mm0(v);
  const rows = groups.map(g => {
    const what = g.kinds.map(k => ({ batten: 'vertical battens', hbatten: 'grid battens', rail: 'top rail', bottom: 'bottom rail' })[k]).join(', ');
    const plan = g.bins.map((b, i) => `<li>Board ${i + 1}: ${b.map(f).join(' + ')}</li>`).join('');
    return `<tr><td><strong>${f(g.thick)} × ${f(g.face)}</strong> boards, ${f(g.stock)} long${g.stock % (12 * IN) < 0.01 ? ` (${n2(g.stock / 12 / IN)} ft)` : ''}<br><span class="s">for ${what}</span></td>
<td class="buy">${g.boards}</td><td>${g.pieces} piece${g.pieces > 1 ? 's' : ''}${g.joins ? `, ${g.joins} joint${g.joins > 1 ? 's' : ''} where a part is longer than a board` : ''}<details><summary>Cutting plan</summary><ol>${plan}</ol></details></td></tr>`;
  }).join('');
  return `<table><caption>Boards to buy for ${walls === 1 ? 'this wall' : `all ${walls} walls`}</caption><thead><tr><th scope="col">Material</th><th scope="col">Buy</th><th scope="col">Pieces</th></tr></thead><tbody>${rows}</tbody></table>`;
}

export const warnings = l => l.warnings.length ? `<ul>${l.warnings.map(w => `<li>${w}</li>`).join('')}</ul>` : '';

// One opening's inputs. v holds the raw text values.
const OF = [['x', 'From left corner', 'To the outside edge of the casing.'], ['w', 'Width', 'Outside of the casing or cover plate.'], ['y', 'Bottom from floor', 'Sill or bottom of the casing. 0 for a door.'], ['h', 'Height', 'Outside of the casing or cover plate.']];
export function openingRow(i, v, unit) {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<fieldset class="opening" data-i="${i}"><legend>${OPENING_NAMES[v.type]} ${i + 1}</legend>
<div class="ofields">${OF.map(([k, lab, hint]) => `<div class="f"><label for="f-o${i}-${k}">${lab} <span class="u">${unit}</span></label>
<input id="f-o${i}-${k}" name="o${i}-${k}" data-o="${k}" value="${esc(v[k])}" inputmode="decimal" autocomplete="off" spellcheck="false" aria-describedby="h-o${i}-${k} e-o${i}-${k}">
<p class="hint" id="h-o${i}-${k}">${hint}</p><p class="err" id="e-o${i}-${k}" hidden></p></div>`).join('')}</div>
<button type="button" class="alt small" data-remove="${i}">Remove ${OPENING_NAMES[v.type].toLowerCase()} ${i + 1}</button></fieldset>`;
}
