// UI for the wall layout tool. Math is in batten.js, HTML strings in view.js; this file reads the form and writes the output.
import { plan, PRESETS, OPENING_DEFAULTS, LEN_FIELDS, OPENING_NAMES, parseLength, formatInput, cutList, MAX_OPENINGS, MAX_WALLS } from './batten.js';
import * as V from './view.js';

const form = document.getElementById('plan');
if (form) {
  const $ = id => document.getElementById(id), preset = form.dataset.preset, KEY = 'battenplan:' + preset;
  const clone = o => JSON.parse(JSON.stringify(o));
  const WALL_FIELDS = ['width', 'height', 'count'];
  let st = clone(PRESETS[preset]), cur = 0;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved?.v === 1 && ['in', 'mm'].includes(saved.st.unit) && Object.keys(PRESETS[preset].s).every(k => typeof saved.st.s[k] === 'string')
      && saved.st.walls.length && saved.st.walls.every(w => WALL_FIELDS.every(k => typeof w[k] === 'string') && w.openings.every(o => o.type in OPENING_NAMES))) {
      st = saved.st; cur = Math.min(saved.cur | 0, st.walls.length - 1);
    }
  } catch { /* no saved plan */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ v: 1, st, cur })); } catch { /* storage full or blocked */ } };
  const wall = () => st.walls[cur];

  const visible = () => {
    for (const el of form.querySelectorAll('[data-show]')) {
      const [, k, neg, v] = /^(\w+)(!?)=(\w+)$/.exec(el.dataset.show);
      el.hidden = (st.s[k] === v) === !!neg;
    }
  };

  // State -> form (after load, wall switch, unit switch, add/remove)
  const sync = () => {
    for (const el of form.elements) {
      if (!el.name) continue;
      if (el.type === 'radio') el.checked = (el.name === 'unit' ? st.unit : st.s[el.name]) === el.value;
      else if (el.name in st.s) el.value = st.s[el.name];
      else if (WALL_FIELDS.includes(el.name)) el.value = wall()[el.name];
    }
    $('f-wall').innerHTML = st.walls.map((_, i) => `<option value="${i}"${i === cur ? ' selected' : ''}>Wall ${i + 1}</option>`).join('');
    $('delwall').hidden = st.walls.length < 2;
    $('addwall').disabled = st.walls.length >= MAX_WALLS;
    $('openings').innerHTML = wall().openings.map((o, i) => V.openingRow(i, o, st.unit)).join('');
    $('noopen').hidden = wall().openings.length > 0;
    for (const b of form.querySelectorAll('[data-add]')) b.disabled = wall().openings.length >= MAX_OPENINGS;
    for (const u of form.querySelectorAll('.u')) u.textContent = st.unit;
    $('outwall').textContent = `for wall ${cur + 1}`;
    visible();
  };

  const render = () => {
    const p = plan(st), l = p.layouts[cur], errs = l.errors || {};
    for (const box of form.querySelectorAll('.err[id^="e-"]')) {
      const name = box.id.slice(2), m = errs[name], input = form.elements[name];
      box.hidden = !m;
      box.textContent = m || '';
      if (input?.setAttribute) m ? input.setAttribute('aria-invalid', 'true') : input.removeAttribute('aria-invalid');
    }
    $('invalid').hidden = !l.errors;
    $('result').hidden = !!l.errors;
    if (!l.errors) {
      $('facts').innerHTML = V.facts(l, st.unit);
      $('draw').innerHTML = V.svg(l, st.unit);
      $('warn').innerHTML = V.warnings(l);
      $('marks').innerHTML = V.marks(l, st.unit);
      $('grows').innerHTML = V.gridRows(l, st.unit);
      $('grows').hidden = !$('grows').innerHTML;
      $('cuts').innerHTML = V.cuts(cutList(l.pieces), st.unit);
    }
    const bad = p.layouts.map((x, i) => x.errors ? i + 1 : 0).filter(Boolean);
    $('shop').innerHTML = p.shop.length ? V.shop(p.shop, st.unit, p.okWalls) : '';
    $('shop').hidden = !p.shop.length;
    $('shopnote').textContent = (bad.length ? `Wall ${bad.join(', ')} ${bad.length > 1 ? 'have' : 'has'} an error and ${bad.length > 1 ? 'are' : 'is'} left out of the boards to buy. ` : '') +
      'Counts allow 1/8 in for each saw cut. Parts longer than a board are joined from two boards. Buy a spare or two for bad ends and mistakes.';
    save();
  };

  const setUnit = next => {
    const conv = v => { const mm = parseLength(v, st.unit); return Number.isFinite(mm) ? formatInput(mm, next) : v; };
    for (const k of LEN_FIELDS) st.s[k] = conv(st.s[k]);
    for (const w of st.walls) {
      w.width = conv(w.width); w.height = conv(w.height);
      for (const o of w.openings) for (const k of ['x', 'w', 'y', 'h']) o[k] = conv(o[k]);
    }
    st.unit = next;
    sync();
  };

  form.addEventListener('input', e => {
    const t = e.target, n = t.name;
    if (n === 'unit') setUnit(t.value);
    else if (n === 'wall') { cur = +t.value; sync(); }
    else if (t.dataset.o) wall().openings[+t.closest('[data-i]').dataset.i][t.dataset.o] = t.value;
    else if (WALL_FIELDS.includes(n)) wall()[n] = t.value;
    else if (n in st.s) { st.s[n] = t.value; visible(); }
    render();
  });
  form.addEventListener('submit', e => e.preventDefault());
  form.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.add) {
      const os = wall().openings, d = OPENING_DEFAULTS[b.dataset.add], wmm = parseLength(wall().width, st.unit), wd = parseLength(d.w, 'in');
      const conv = v => formatInput(parseLength(v, 'in'), st.unit);
      os.push({ type: b.dataset.add, x: Number.isFinite(wmm) && wmm > wd ? formatInput(Math.round((wmm - wd) / 2), st.unit) : '0', w: conv(d.w), y: conv(d.y), h: conv(d.h) });
      sync(); render();
      $(`f-o${os.length - 1}-x`).focus();
    } else if (b.dataset.remove) {
      wall().openings.splice(+b.dataset.remove, 1);
      sync(); render();
      (form.querySelector('[data-add]')).focus();
    } else if (b.id === 'addwall') {
      st.walls.push({ ...clone(wall()), openings: [] });
      cur = st.walls.length - 1;
      sync(); render();
      $('f-width').focus();
    } else if (b.id === 'delwall') {
      st.walls.splice(cur, 1);
      cur = Math.max(0, cur - 1);
      sync(); render();
      $('f-wall').focus();
    }
  });
  const track = name => { try { window.goatcounter?.count?.({ path: `event-${preset}-${name}`, event: true }); } catch { /* analytics is optional */ } };
  $('print').addEventListener('click', () => { track('print'); window.print(); });
  let closed = []; // the printed sheet shows every cutting plan
  addEventListener('beforeprint', () => { closed = [...document.querySelectorAll('#shop details:not([open])')]; closed.forEach(d => { d.open = true; }); });
  addEventListener('afterprint', () => closed.forEach(d => { d.open = false; }));
  $('reset').addEventListener('click', () => {
    if (!confirm('Replace your walls and settings with the example?')) return;
    st = clone(PRESETS[preset]); cur = 0;
    sync(); render();
    $('out-h').focus();
  });
  sync();
  render();
}
