// UI for the board generator. Layout, drawings and tables come from board.js; this file reads the form and writes the result.
import { parseNum, validate, build, views, tiles, svgDoc, csv, calSvg, IN, MAX_PAGES } from './board.js';

const form = document.querySelector('form.tool-form');
if (form) {
  const el = form.elements, $ = id => document.getElementById(id), KEY = 'cribbage-board-v1';
  const nums = [...form.querySelectorAll('input[inputmode]')], sels = [...form.querySelectorAll('select')];
  let unit = el.unit.value, last = null;

  const read = () => {
    const p = {};
    for (const i of nums) p[i.name] = parseNum(i.value) * (unit === 'in' ? IN : 1);
    for (const s of sels) p[s.name] = /^\d+$/.test(s.value) ? +s.value : s.value;
    return p;
  };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ unit, ...Object.fromEntries([...nums, ...sels].map(i => [i.name, i.value])) })); } catch { /* storage may be off */ } };

  // Prefill from a preset link (?unit=in&length=12...) or the last saved form. Only known fields and plain numbers/options are used.
  const apply = o => {
    if (o.unit === 'in' || o.unit === 'mm') { el.unit.value = o.unit; unit = o.unit; }
    for (const i of nums) if (o[i.name] != null && Number.isFinite(parseNum(o[i.name]))) i.value = String(o[i.name]).trim();
    for (const s of sels) if (o[s.name] != null && [...s.options].some(x => x.value === o[s.name])) s.value = o[s.name];
  };
  const q = Object.fromEntries(new URLSearchParams(location.search));
  if (Object.keys(q).length) apply(q);
  else { try { apply(JSON.parse(localStorage.getItem(KEY)) || {}); } catch { /* ignore bad saved state */ } }

  const setUnit = () => {
    const next = el.unit.value;
    if (next !== unit) for (const i of nums) {
      const v = parseNum(i.value);
      // mm keeps 2 decimals, so inches snap back to the 1/64 they came from (1/8 in, not 0.1248)
      if (Number.isFinite(v)) { const x = v / IN, k = Math.round(x * 64); i.value = String(next === 'mm' ? +(v * IN).toFixed(2) : Math.abs(x * 64 - k) < 0.02 ? k / 64 : +x.toFixed(4)); }
    }
    unit = next;
    for (const s of form.querySelectorAll('[data-u]')) s.textContent = unit;
  };

  const render = () => {
    const p = read(), errs = validate(p, unit);
    for (const i of nums) {
      const m = errs.filter(e => e[0] === i.name), box = $('e-' + i.name);
      if (m.length) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid');
      box.hidden = !m.length;
      box.textContent = m.map(x => x[1]).join(' ');
    }
    $('invalid').hidden = !errs.length;
    $('invalid').textContent = errs.length ? `The template is hidden until this is fixed: ${errs[0][1]}` : '';
    $('result').hidden = !!errs.length;
    if (errs.length) { $('sheets').replaceChildren(); last = null; return; }
    const b = last = build(p, unit, el.paper.value), v = views(b, 'Board template preview. Exact hole positions are in the coordinate table.');
    $('facts').innerHTML = v.facts;
    $('preview').innerHTML = v.preview;
    $('ord').innerHTML = v.table;
    $('count').textContent = String(b.P.holes.length);
    const { L } = b, big = L.pages > MAX_PAGES;
    $('print').disabled = big;
    $('pnote').textContent = big
      ? `This template needs ${L.pages} pages, more than the ${MAX_PAGES}-page print limit. Use the SVG or the coordinate table.`
      : `${L.pages > 1 ? `${L.pages} ${L.name} pages (${L.cols} across, ${L.rows} down) with 10 mm overlaps` : `One ${L.name} page`}, ${L.land ? 'landscape' : 'portrait'}. Each page has a 50 mm and a 2 in check square. Open the coordinate table first if you want it printed too.`;
    $('sheets').innerHTML = big ? '' : tiles(b.draw, L).map((t, i, all) => `<div class="sheet ${L.paper}-${L.land ? 'l' : 'p'}">${t.svg}<div class="sfoot">${calSvg}<div class="stext">` +
      `<p class="plabel">Page ${t.label} <span>(${i + 1} of ${all.length})</span></p><p>Print at 100% or “Actual size”, not “Fit”. Measure both squares with a ruler: 50 mm and 2 in. If either is off, fix the print scale before you drill.</p>` +
      (all.length > 1 ? '<p>Trim the left and top margin of each page along the frame, lay it over its neighbour and line up the ⊕ marks. Tape the joins.</p>' : '') + '</div></div></div>').join('');
  };

  const track = name => { try { window.goatcounter?.count?.({ path: `event-board-${name}`, event: true }); } catch { /* analytics is optional */ } };
  const download = (text, type, name) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  form.addEventListener('input', e => { if (e.target.name === 'unit') setUnit(); render(); save(); });
  $('defaults').addEventListener('click', () => {
    form.reset();
    unit = el.unit.value;
    for (const s of form.querySelectorAll('[data-u]')) s.textContent = unit;
    try { localStorage.removeItem(KEY); } catch { /* storage may be off */ }
    render();
  });
  $('print').addEventListener('click', () => { track('print'); window.print(); });
  $('dl').addEventListener('click', () => { if (last) { download(svgDoc(last.draw), 'image/svg+xml', 'cribbage-board-template.svg'); track('svg'); } });
  $('csv').addEventListener('click', () => { if (last) { download(csv(last.P), 'text/csv', 'cribbage-board-holes.csv'); track('csv'); } });
  setUnit();
  render();
  save();
}
