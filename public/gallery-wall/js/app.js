// UI for the planner and the hanging-height calculator. All math and drawing comes from hang.js; this file reads the form and writes the result.
import { DEFAULT, params, plan, validate, views, frameFields, DROP_HINT, fromHash, templateDrawing, pageLayout, tiles, calSvg, PAPER, MAX_PAGES,
  MAX_FRAMES, CM, nailHeight, both, parseNum } from './hang.js';

const $ = id => document.getElementById(id);
const track = name => { try { window.goatcounter?.count?.({ path: `event-${name}`, event: true }); } catch { /* analytics is optional */ } };
const toUnit = (v, unit) => String(unit === 'cm' ? +(v * CM).toFixed(2) : +v.toFixed(4));
// Converts every length input between in and cm when the unit radio changes.
function convert(inputs, from, to) {
  if (from !== to) for (const i of inputs) {
    const v = parseNum(i.value);
    if ('len' in i.dataset && Number.isFinite(v)) i.value = toUnit(from === 'cm' ? v / CM : v, to);
  }
}
function showErrors(form, errs, key = k => k) {
  for (const box of form.querySelectorAll('.err[id^="e-"]')) {
    const k = box.id.slice(2), m = errs.find(e => key(e[0]) === k), input = form.elements[k];
    box.hidden = !m;
    box.textContent = m ? m[1] : '';
    if (input?.setAttribute) { if (m) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid'); }
  }
  $('invalid').hidden = !errs.length;
  $('result').hidden = !!errs.length;
}

const planner = $('planner');
if (planner) {
  const form = planner, el = form.elements, list = $('frames'), KEY = 'nailmark:v1';
  const SIMPLE = ['wallW', 'wallH', 'cols', 'align', 'gap', 'eye', 'furnW', 'furnH', 'above', 'centerX', 'ref', 'paper', 'tpl', 'tplFrame'], RADIO = ['unit', 'layout', 'anchor'];
  let unit = el.unit.value;

  const readFrames = () => [...list.querySelectorAll('.frame')].map((_, i) => Object.fromEntries(['w', 'h', 'hanger', 'drop', 'spacing'].map(k => [k, el[`${k}-${i}`].value])));
  const read = () => ({ ...Object.fromEntries([...SIMPLE, ...RADIO].map(k => [k, el[k].value])), frames: readFrames() });
  const lens = () => form.querySelectorAll('input[data-len]');

  const drawFrames = (frames, keep = el.tplFrame.value) => {
    list.innerHTML = frames.map((f, i) => frameFields(i, f, unit)).join('');
    list.classList.toggle('single', frames.length === 1);
    $('add').disabled = $('dup').disabled = frames.length >= MAX_FRAMES;
    el.tplFrame.innerHTML = `<option value="all">All frames</option>` + frames.map((_, i) => `<option value="${i + 1}">Frame ${i + 1}</option>`).join('');
    el.tplFrame.value = +keep <= frames.length ? keep : 'all';
  };
  const toggles = () => {
    const show = (sel, on) => { for (const n of form.querySelectorAll(sel)) n.hidden = !on; };
    show('.only-grid', el.layout.value === 'grid'); show('.only-row', el.layout.value === 'row');
    show('.only-eye', el.anchor.value === 'eye'); show('.only-furniture', el.anchor.value === 'furniture');
  };
  const write = s => {
    for (const k of RADIO) el[k].value = s[k];
    unit = el.unit.value;
    drawFrames(s.frames, s.tplFrame);
    for (const k of SIMPLE) { el[k].value = s[k]; if (el[k].value !== String(s[k])) el[k].value = DEFAULT[k]; } // a stale stored value falls back to the default
    for (const n of form.querySelectorAll('[data-u]')) n.textContent = unit;
    toggles();
  };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(read())); } catch { /* private mode: nothing saved */ } };
  const load = () => {
    let s = structuredClone(DEFAULT);
    try {
      const st = JSON.parse(localStorage.getItem(KEY));
      if (st && Array.isArray(st.frames) && st.frames.length) s = { ...s, ...Object.fromEntries(Object.entries(st).filter(([k, v]) => k in DEFAULT && typeof v === 'string')),
        frames: st.frames.slice(0, MAX_FRAMES).map(f => Object.fromEntries(['w', 'h', 'hanger', 'drop', 'spacing'].map(k => [k, String(f?.[k] ?? '')]))) };
    } catch { /* ignore a broken stored plan */ }
    const q = fromHash(location.hash);
    if (q) {
      const L = v => toUnit(v, s.unit);
      s = { ...s, layout: q.layout, cols: String(Math.min(8, q.cols)), gap: L(q.gap), align: q.align, tplFrame: 'all',
        frames: q.frames.map(f => ({ w: L(f.w), h: L(f.h), hanger: f.hanger, drop: L(f.drop), spacing: L(f.spacing || 10) })) };
      history.replaceState(null, '', location.pathname);
    }
    return s;
  };

  const render = () => {
    const s = read(), p = params(s), errs = validate(p);
    showErrors(form, errs);
    if (errs.length) { $('sheets').replaceChildren(); return; }
    const P = plan(p), v = views(P, p, s.ref);
    $('facts').innerHTML = v.facts;
    $('warn').innerHTML = v.warn;
    $('preview').innerHTML = v.preview;
    $('table').innerHTML = v.table;
    $('steps').innerHTML = v.steps;
    const pick = s.tplFrame === 'all' ? P.frames : P.frames.filter(f => String(f.n) === s.tplFrame);
    const sets = pick.map(f => { const d = templateDrawing(f, unit, s.ref, s.tpl === 'strip'); return { f, d, L: pageLayout(d.w, d.h, s.paper) }; });
    const total = sets.reduce((a, x) => a + x.L.pages, 0), big = total > MAX_PAGES, paper = PAPER[s.paper][2];
    $('print-tpl').disabled = big;
    $('pnote').textContent = big
      ? `The templates need ${total} pages, more than the ${MAX_PAGES}-page limit. Choose “Top strip only”, or print one frame at a time.`
      : `Paper templates: ${total} ${paper} page${total > 1 ? 's' : ''} for ${pick.length === 1 ? `frame ${pick[0].n}` : `${pick.length} frames`}, each with a 2 in and a 50 mm check square.`;
    $('sheets').innerHTML = big ? '' : sets.flatMap(({ f, d, L }) => tiles(d, L, `${f.n}-`).map((t, i, all) =>
      `<div class="sheet ${L.paper}-${L.land ? 'l' : 'p'}">${t.svg}<div class="sfoot">${calSvg}<div class="stext"><p class="plabel">Frame ${f.n} · page ${t.label} <span>(${i + 1} of ${all.length})</span></p>` +
      '<p>Print at 100% or “Actual size”, not “Fit”. Measure both squares: 50 mm and 2 in. If either is off, fix the print scale first.</p>' +
      (all.length > 1 ? '<p>Trim the left and top margin of each page along the frame line, lay it over its neighbour and line up the ⊕ marks. Tape the joins.</p>' : '') + '</div></div></div>')).join('');
  };
  const update = () => { render(); save(); };
  const focusFrame = i => el[`w-${i}`]?.focus();

  form.addEventListener('input', e => {
    const n = e.target.name || '';
    if (n === 'unit') { convert(lens(), unit, el.unit.value); unit = el.unit.value; for (const s of form.querySelectorAll('[data-u]')) s.textContent = unit; }
    if (n.startsWith('hanger-')) {
      const i = n.slice(7);
      el[`spacing-${i}`].closest('.f').hidden = e.target.value !== 'drings';
      $(`h-drop-${i}`).textContent = DROP_HINT[e.target.value];
    }
    if (n === 'layout' || n === 'anchor') toggles();
    update();
  });
  list.addEventListener('click', e => {
    const b = e.target.closest('[data-rm]');
    if (!b) return;
    const frames = readFrames(), i = +b.dataset.rm;
    frames.splice(i, 1);
    drawFrames(frames);
    update();
    (el[`w-${Math.min(i, frames.length - 1)}`] || $('add')).focus();
  });
  const addFrame = copy => {
    const frames = readFrames(), L = v => toUnit(v, unit);
    frames.push(copy ? { ...frames.at(-1) } : { w: L(11), h: L(14), hanger: 'wire', drop: L(2), spacing: L(8) });
    drawFrames(frames);
    update();
    focusFrame(frames.length - 1);
  };
  $('add').addEventListener('click', () => addFrame(false));
  $('dup').addEventListener('click', () => addFrame(true));
  $('reset').addEventListener('click', () => { try { localStorage.removeItem(KEY); } catch { /* nothing stored */ } write(structuredClone(DEFAULT)); render(); });
  $('print-plan').addEventListener('click', () => { track('print-plan'); window.print(); });
  $('print-tpl').addEventListener('click', () => { document.body.classList.add('print-tpl'); track('print-templates'); window.print(); });
  addEventListener('afterprint', () => document.body.classList.remove('print-tpl'));

  addEventListener('hashchange', () => { if (fromHash(location.hash)) { write(load()); update(); } });
  write(load());
  update();
}

const hform = $('height');
if (hform) {
  const form = hform, el = form.elements, nums = [...form.querySelectorAll('input[inputmode]')];
  let unit = el.unit.value;
  const render = () => {
    const k = unit === 'cm' ? 1 / CM : 1, v = n => parseNum(el[n].value) * k, anchor = el.anchor.value;
    const p = { unit, wallW: 120, wallH: 360, layout: 'row', gap: 0, anchor, eye: v('eye'), furnH: v('furnH'), above: v('above'), furnW: 0, centerX: null,
      frames: [{ w: 1, h: v('h'), hanger: 'wire', drop: v('drop'), spacing: 0 }] };
    const errs = validate(p);
    showErrors(form, errs, key => key.replace(/-0$/, ''));
    if (errs.length) return;
    const f = p.frames[0], nail = nailHeight({ ...p, h: f.h, drop: f.drop }), top = nail + f.drop;
    $('hnail').textContent = both(nail, unit);
    $('hfacts').innerHTML = `<div><dt>Top edge of the frame</dt><dd>${both(top, unit)}</dd></div><div><dt>Bottom edge</dt><dd>${both(top - f.h, unit)}</dd></div>`;
  };
  form.addEventListener('input', e => {
    if (e.target.name === 'unit') { convert(nums, unit, el.unit.value); unit = el.unit.value; for (const s of form.querySelectorAll('[data-u]')) s.textContent = unit; }
    if (e.target.name === 'anchor') for (const [sel, on] of [['.only-eye', el.anchor.value === 'eye'], ['.only-furniture', el.anchor.value === 'furniture']]) for (const n of form.querySelectorAll(sel)) n.hidden = !on;
    render();
  });
  render();
}
