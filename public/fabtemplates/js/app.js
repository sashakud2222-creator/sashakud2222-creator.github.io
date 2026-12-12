// UI for the three template tools. Geometry and drawings come from templates.js; this file only reads the form and writes the result.
import { parseNum, validate, build, views, tiles, svgDoc, calSvg, IN, MAX_PAGES } from './templates.js';

const form = document.querySelector('form.tool-form');
if (form) {
  const kind = form.dataset.tool, el = form.elements, $ = id => document.getElementById(id);
  const nums = [...form.querySelectorAll('input[inputmode]')];
  let unit = el.unit.value, last = null;

  const read = () => {
    const p = {};
    for (const i of nums) {
      const v = i.value.trim() === '' && 'opt' in i.dataset ? 0 : parseNum(i.value);
      p[i.name] = 'len' in i.dataset ? v * (unit === 'in' ? IN : 1) : v;
    }
    p.inside = el.side?.value === 'inside';
    p.slantMode = el.hmode?.value === 'slant';
    return p;
  };

  const setUnit = () => {
    const next = el.unit.value;
    if (next !== unit) for (const i of nums) {
      const v = parseNum(i.value);
      if ('len' in i.dataset && Number.isFinite(v)) i.value = String(next === 'mm' ? +(v * IN).toFixed(2) : +(v / IN).toFixed(4));
    }
    unit = next;
    for (const s of form.querySelectorAll('[data-u]')) s.textContent = unit;
  };

  const render = () => {
    const p = read(), errs = validate(kind, p, unit);
    for (const i of nums) {
      const m = errs.find(e => e[0] === i.name), box = $('e-' + i.name);
      if (m) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid');
      box.hidden = !m;
      box.textContent = m ? m[1] : '';
    }
    $('invalid').hidden = !errs.length;
    $('result').hidden = !!errs.length;
    if (errs.length) { $('sheets').replaceChildren(); last = null; return; }
    const b = last = build(kind, p, unit, +(el.stations?.value || 24), el.paper.value), v = views(b, 'Template preview. Exact measurements are in the table below.');
    $('facts').innerHTML = v.facts;
    $('preview').innerHTML = v.preview;
    $('ord').innerHTML = v.table;
    const { L } = b, big = L.pages > MAX_PAGES;
    $('print').disabled = big;
    $('pnote').textContent = big
      ? `This template needs ${L.pages} pages, more than the ${MAX_PAGES}-page print limit. Lay it out from the measurement table, or download the SVG for a plotter.`
      : `${L.pages > 1 ? `${L.pages} ${L.name} pages (${L.cols} across, ${L.rows} down) with 10 mm overlaps` : `One ${L.name} page`}, ${L.land ? 'landscape' : 'portrait'}, plus a page with the measurement table. Each page has a 50 mm and a 2 in check square.`;
    $('sheets').innerHTML = big ? '' : tiles(b.draw, L).map((t, i, all) => `<div class="sheet ${L.paper}-${L.land ? 'l' : 'p'}">${t.svg}<div class="sfoot">${calSvg}<div class="stext">` +
      `<p class="plabel">Page ${t.label} <span>(${i + 1} of ${all.length})</span></p><p>Print at 100% or “Actual size”, not “Fit”. Measure both squares with a ruler: 50 mm and 2 in. If either is off, fix the print scale before you cut.</p>` +
      (all.length > 1 ? '<p>Trim the left and top margin of each page along the frame, lay it over its neighbour and line up the ⊕ marks. Tape the joins.</p>' : '') + '</div></div></div>').join('');
  };

  const track = name => { try { window.goatcounter?.count?.({ path: `event-${kind}-${name}`, event: true }); } catch { /* analytics is optional */ } };

  form.addEventListener('input', e => { if (e.target.name === 'unit') setUnit(); render(); });
  $('print').addEventListener('click', () => { track('print'); window.print(); });
  $('dl').addEventListener('click', () => {
    if (!last) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([svgDoc(last.draw)], { type: 'image/svg+xml' }));
    a.download = `${kind === 'coping' ? 'tube-coping' : kind === 'miter' ? 'pipe-miter' : 'cone'}-template.svg`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    track('svg');
  });
  setUnit();
  render();
}
