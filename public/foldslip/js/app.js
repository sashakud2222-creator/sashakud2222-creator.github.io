import { draw, randInt, DrawError } from './draw.js';
import { seal, unseal } from './seal.js';
import { rowHtml, esc, X_ICON } from './rows.js';

const KEY = 'foldslip:v1'; // the organiser's list and sealed links, in this browser only
const MAX = 100;
const form = document.getElementById('gd-form');
const out = document.getElementById('gd-out');
const msg = document.getElementById('gd-msg');
const rowsEl = document.getElementById('rows');
const slipsEl = document.getElementById('slips');
const $ = id => document.getElementById(id);
const remember = $('remember');
const storageMsg = $('storage-msg');
const BASE = document.documentElement.dataset.base || '';
const EV = { name: 'ev-name', budget: 'ev-budget', date: 'ev-date', note: 'ev-note' };
const unsaved = 'Keep this tab open until you have copied the links or printed the slips. This draw may be lost on reload.';

let nextId = 1;
const blank = () => ({ id: nextId++, name: '', house: '', wish: '' });
const emptyState = () => ({ rows: [blank(), blank(), blank(), blank()], rules: [], noMutual: false, loop: false, ev: { name: '', budget: '', date: '', note: '' }, draw: null });
let state = emptyState();
function validState(s) {
  const text = (value, limit) => typeof value === 'string' && value.length <= limit;
  if (!Array.isArray(s?.rows) || !s.rows.length || s.rows.length > MAX || !s.rows.every(r =>
    Number.isSafeInteger(r?.id) && r.id > 0 && r.id < 1e9 && text(r.name, 40) && text(r.house, 30) && text(r.wish, 160))) return false;
  const ids = new Set(s.rows.map(r => r.id));
  if (ids.size !== s.rows.length || !Array.isArray(s.rules) || s.rules.length > MAX * (MAX - 1) ||
      !s.rules.every(r => ids.has(r?.from) && ids.has(r.to) && r.from !== r.to)) return false;
  if (typeof s.noMutual !== 'boolean' || typeof s.loop !== 'boolean' || !text(s.ev?.name, 60) ||
      !text(s.ev.budget, 30) || !text(s.ev.date, 10) || !text(s.ev.note, 300)) return false;
  if (s.ev.date) {
    const date = $('ev-date').cloneNode();
    date.value = s.ev.date;
    if (!date.value || !date.validity.valid) return false;
  }
  const d = s.draw;
  return d === null || (['santa', 'exchange'].includes(d?.kind) && text(d.code, 4) && /^[A-Z0-9]{4}$/.test(d.code) &&
    text(d.at, 30) && Number.isFinite(Date.parse(d.at)) && Array.isArray(d.people) && d.people.length >= 2 && d.people.length <= MAX &&
    d.people.every(p => text(p?.name, 40) && p.name.trim() && text(p.frag, 8192) && /^[A-Za-z0-9_-]{60,}$/.test(p.frag)));
}
try {
  const saved = JSON.parse(localStorage.getItem(KEY));
  if (saved !== null && !validState(saved)) throw new Error('Unreadable list');
  if (saved) {
    state = saved;
    nextId = Math.max(...state.rows.map(r => r.id)) + 1;
    remember.checked = true;
  }
} catch { storageMsg.textContent = 'Could not load a saved list. You can still draw names in this tab.'; }
function clearStorage() {
  try { localStorage.removeItem(KEY); storageMsg.textContent = ''; }
  catch { storageMsg.textContent = 'Could not erase saved data. Clear site data in your browser settings.'; }
}
function save() {
  if (!remember.checked) return;
  try { localStorage.setItem(KEY, JSON.stringify(state)); storageMsg.textContent = ''; }
  catch {
    remember.checked = false;
    if ($('save-note')) $('save-note').textContent = unsaved;
    storageMsg.textContent = 'Changes are only in this tab. The browser could not save them. An earlier copy may remain on this device.';
  }
}
remember.addEventListener('change', () => {
  if (remember.checked) save();
  else clearStorage();
  renderOut();
});
$('clear-all').addEventListener('click', () => {
  if (!confirm('Erase all Foldslip names, details, rules and links from this browser? Links already sent will still work.')) return;
  clearStorage();
  form.reset();
  clearError();
  nextId = 1;
  state = emptyState();
  renderRows(); renderOut();
  $('name-1').focus();
});
addEventListener('storage', e => {
  if (!remember.checked || (e.key !== KEY && e.key !== null)) return;
  remember.checked = false;
  storageMsg.textContent = 'Another tab changed the saved list. Saving here is off. Reload to see the latest saved data.';
  renderOut();
});

// ---- People rows
function renderRows() {
  rowsEl.innerHTML = state.rows.map(rowHtml).join('');
  renderRules();
}
const named = () => state.rows.filter(r => r.name.trim());

function renderRules() {
  const labels = new Map(state.rows.map((r, i) => [r.id, r.name.trim() || `Person ${i + 1}`]));
  state.rules = state.rules.filter(r => labels.has(r.from) && labels.has(r.to));
  const opts = named().map(r => `<option value="${r.id}">${esc(r.name.trim())}</option>`).join('');
  for (const id of ['ow-from', 'ow-to']) {
    const sel = $(id), keep = sel.value;
    sel.innerHTML = opts || '<option value="">Add names first</option>';
    if ([...sel.options].some(o => o.value === keep)) sel.value = keep;
  }
  if ($('ow-to').options.length > 1 && $('ow-to').value === $('ow-from').value) $('ow-to').selectedIndex = $('ow-from').selectedIndex ? 0 : 1;
  $('ow-list').innerHTML = state.rules.map((r, i) => {
    const label = `${esc(labels.get(r.from))} must not draw ${esc(labels.get(r.to))}`;
    return `<li>${label}<button type="button" data-rule="${i}" aria-label="Remove rule: ${label}">${X_ICON}</button></li>`;
  }).join('');
}

form.addEventListener('input', e => {
  const t = e.target;
  if (t === remember) return;
  clearError();
  if (t === $('paste') || t.tagName === 'SELECT') return;
  if (t.dataset.id) {
    const r = state.rows.find(x => x.id === +t.dataset.id);
    r[t.dataset.k] = t.value;
    if (t.dataset.k === 'name') renderRules();
  } else if (t.id === 'noMutual' || t.id === 'loop') state[t.id] = t.checked;
  else for (const [k, id] of Object.entries(EV)) if (t.id === id) state.ev[k] = t.value;
  save();
});

// Enter in a row moves to the same field in the next row (adding one at the end) instead of submitting.
rowsEl.addEventListener('keydown', e => {
  const t = e.target;
  if (e.key !== 'Enter' || e.isComposing || !t.dataset.id) return;
  e.preventDefault();
  const i = state.rows.findIndex(r => r.id === +t.dataset.id);
  if (i === state.rows.length - 1) { if (!addRows([blank()])) return; }
  $(`${t.dataset.k}-${state.rows[i + 1].id}`).focus();
});

function addRows(list) {
  if (state.rows.length + list.length > MAX) { fail(`Up to ${MAX} people can take part in one draw.`); return false; }
  state.rows.push(...list);
  renderRows(); save();
  return true;
}
$('add-row').addEventListener('click', () => { if (addRows([blank()])) $(`name-${state.rows.at(-1).id}`).focus(); });
$('paste-add').addEventListener('click', () => {
  const lines = $('paste').value.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (!lines.length) return fail('Paste one name per line first.', $('paste'));
  if (lines.length > MAX) return fail(`Up to ${MAX} people can take part in one draw.`, $('paste'));
  const list = lines.map(l => {
    const [name, ...house] = l.split(',');
    return { ...blank(), name: name.trim(), house: house.join(',').trim() };
  });
  if (list.some(r => !r.name || r.name.length > 40 || r.house.length > 30)) return fail('Each line needs a name up to 40 characters and an optional household up to 30.', $('paste'));
  const keepRows = state.rows.filter(r => r.name.trim() || r.house.trim() || r.wish.trim());
  const before = state.rows;
  state.rows = keepRows;
  if (!addRows(list)) { state.rows = before; return; }
  $('paste').value = '';
  $('paste').removeAttribute('aria-invalid');
  msg.textContent = '';
  $(`name-${list[0].id}`).focus();
});
rowsEl.addEventListener('click', e => {
  const b = e.target.closest('[data-del]');
  if (!b) return;
  const i = state.rows.findIndex(r => r.id === +b.dataset.del);
  state.rows.splice(i, 1);
  if (!state.rows.length) state.rows.push(blank());
  renderRows(); save();
  const next = state.rows[Math.min(i, state.rows.length - 1)];
  $(`name-${next.id}`).focus();
});
$('ow-add').addEventListener('click', () => {
  const from = +$('ow-from').value, to = +$('ow-to').value;
  if (!from || !to) return fail('Type some names first, then add one-way rules.', $(`name-${state.rows[0].id}`));
  if (from === to) return fail('Nobody draws themselves. Pick two different people.');
  if (!state.rules.some(r => r.from === from && r.to === to)) state.rules.push({ from, to });
  msg.textContent = '';
  renderRules(); save();
});
$('ow-list').addEventListener('click', e => {
  const b = e.target.closest('[data-rule]');
  if (!b) return;
  state.rules.splice(+b.dataset.rule, 1);
  renderRules(); save();
  $('ow-from').focus();
});

// ---- Draw
function clearError() {
  msg.textContent = '';
  $('field-error')?.remove();
  const invalid = form.querySelector('[aria-invalid]');
  invalid?.removeAttribute('aria-invalid');
  invalid?.removeAttribute('aria-describedby');
}
function fail(text, input) {
  clearError();
  msg.textContent = text;
  if (!input) return msg.scrollIntoView({ block: 'center' });
  const hint = document.createElement('span');
  hint.id = 'field-error';
  hint.className = 'error';
  hint.textContent = text;
  input.after(hint);
  input.setAttribute('aria-invalid', 'true');
  input.setAttribute('aria-describedby', hint.id);
  input.focus();
}
form.addEventListener('submit', async e => {
  e.preventDefault();
  if (form.inert) return;
  clearError();
  const people = named();
  const missing = state.rows.find(r => !r.name.trim() && (r.house.trim() || r.wish.trim() ||
    state.rules.some(rule => r.id === rule.from || r.id === rule.to)));
  if (missing) return fail('Add a name for this household, wish or rule, or remove this row.', $(`name-${missing.id}`));
  if (!$('ev-date').validity.valid) return fail('Enter a complete date or leave the date blank.', $('ev-date'));
  const seen = new Map();
  for (const r of people) {
    const k = r.name.trim().normalize().toLowerCase();
    if (seen.has(k)) return fail(`"${r.name.trim()}" is listed twice. Add an initial so each name is different.`, $(`name-${r.id}`));
    seen.set(k, r);
  }
  if (people.length < 2) return fail('Add at least 2 names.', $(`name-${(state.rows.find(r => !r.name.trim()) || state.rows[0]).id}`));
  if (people.length > MAX) return fail(`Up to ${MAX} people can take part in one draw.`);
  if (!crypto.subtle) return fail('This page needs a secure (https) connection to make private links. Open it over https and try again.');
  if (state.draw && !confirm('Replace the current draw? Links you have already sent will keep showing the old result.')) return;

  const names = people.map(r => r.name.trim());
  const pos = new Map(people.map((r, i) => [r.id, i]));
  const exclude = state.rules.map(r => [pos.get(r.from), pos.get(r.to)]);
  const houses = people.map(r => r.house.trim().normalize().toLowerCase());
  houses.forEach((h, a) => { if (h) houses.forEach((h2, b) => { if (a !== b && h === h2) exclude.push([a, b]); }); });

  let result;
  try { result = draw(names, { exclude, noMutual: state.noMutual, loop: state.loop }); } catch (err) {
    if (err instanceof DrawError) return fail(err.message);
    throw err;
  }
  const kind = form.dataset.kind;
  const code = Array.from({ length: 4 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[randInt(31)]).join('');
  const ev = Object.fromEntries(Object.keys(EV).map(k => [k, state.ev[k].trim()]));
  let frags;
  form.inert = out.inert = true;
  try {
    frags = await Promise.all(people.map((p, g) => {
      const r = people[result.to[g]];
      return seal({ k: kind, c: code, g: names[g], r: names[result.to[g]], w: r.wish.trim(), e: ev.name, b: ev.budget, d: ev.date, n: ev.note });
    }));
  } catch {
    return fail('Could not create the links in this browser. Try drawing again or use another browser.');
  } finally { form.inert = out.inert = false; }
  state.draw = { code, kind, at: new Date().toISOString(), uniform: result.uniform, people: names.map((name, i) => ({ name, frag: frags[i] })) };
  save();
  renderOut(true);
});

// ---- Result
const linkOf = p => `${location.origin}${BASE}/reveal/#${p.frag}`;
function renderOut(focus) {
  const d = state.draw;
  if (!d) { out.hidden = true; out.innerHTML = ''; return; }
  const when = new Date(d.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const share = 'share' in navigator;
  out.hidden = false;
  out.innerHTML = `<div class="out-head"><h2 id="out-h" tabindex="-1">Names drawn and sealed</h2>
<p class="meta">Draw code <b>${esc(d.code)}</b> · ${d.people.length} people · ${esc(when)}</p>
<p>Send each person their own link privately. Changes to the form do not change these slips. To change the matches or details, draw again and send the new links.</p>
<p class="small" id="save-note">${remember.checked ? 'Saved in this browser. You can reopen this page to copy a link again.' : unsaved}</p>
${d.uniform ? '' : '<p class="small">Your rules are tight, so this draw was found by search and then shuffled. It follows every rule, but not every possible arrangement was exactly equally likely.</p>'}</div>
<div class="out-body">
<ul class="links">${d.people.map((p, i) => `<li><span class="who">${esc(p.name)}${p.action === 'copied' || p.action === 'shared' ? `<span class="sent">${p.action}</span>` : ''}</span><span class="btns"><button type="button" data-copy="${i}" aria-label="Copy link for ${esc(p.name)}">Copy link</button>${share ? `<button type="button" data-share="${i}" aria-label="Share ${esc(p.name)}'s link">Share</button>` : ''}</span></li>`).join('')}</ul>
<p class="small" id="gd-status" role="status"></p>
<div class="actions">
  <button type="button" class="primary" data-act="slips">Print fold-up slips</button>
  <button type="button" data-act="list" aria-expanded="false" aria-controls="full-list">Show the full list</button>
  <button type="button" class="quiet" data-act="clear">Delete this draw</button>
</div>
<div id="full-list" class="full-list" hidden></div>
<p class="small">Copying a link does not send it. Print preview shows every match. Printed slips omit the group note, so pass any instructions along separately.</p>
</div>`;
  if (focus) $('out-h').focus();
}

const status = t => { $('gd-status').textContent = t; };
function markAction(i, action) {
  state.draw.people[i].action = action;
  save();
  const who = out.querySelectorAll('.links .who')[i];
  who.querySelector('.sent')?.remove();
  who.insertAdjacentHTML('beforeend', `<span class="sent">${action}</span>`);
}
async function allSlips(d) {
  try {
    const slips = await Promise.all(d.people.map(p => unseal(p.frag)));
    if (slips.some((s, i) => s.c !== d.code || s.k !== d.kind || s.g !== d.people[i].name)) throw new Error();
    return slips;
  } catch {
    if (d === state.draw) status('A saved slip could not be opened. Check your original messages or draw again.');
  }
}

out.addEventListener('click', async e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = state.draw;
  if (b.dataset.copy) {
    const i = +b.dataset.copy, url = linkOf(d.people[i]);
    try { await navigator.clipboard.writeText(url); }
    catch { prompt(`Copy ${d.people[i].name}'s link:`, url); return; }
    if (d !== state.draw) return;
    status(`${d.people[i].name}'s link copied. Paste it into a private message to ${d.people[i].name}.`);
    markAction(i, 'copied');
  } else if (b.dataset.share) {
    const i = +b.dataset.share, p = d.people[i];
    const word = d.kind === 'santa' ? 'Secret Santa' : 'gift exchange';
    try {
      await navigator.share({ title: `Your ${word} slip`, text: `Open your ${word} slip in private. It shows who you are buying for.`, url: linkOf(p) });
      if (d === state.draw) markAction(i, 'shared');
    } catch (error) { if (d === state.draw && error.name !== 'AbortError') status('Could not share. Try Copy link instead.'); }
  } else if (b.dataset.act === 'slips') {
    const slips = await allSlips(d);
    if (!slips || d !== state.draw) return;
    slipsEl.innerHTML = slips.map(slipHtml).join('');
    document.body.classList.add('print-slips');
    print();
  } else if (b.dataset.act === 'list') {
    const box = $('full-list');
    if (box.hidden && !confirm('Show who drew whom on this screen? Only do this if the draw doesn\'t need to be secret from you.')) return;
    if (box.hidden) {
      const slips = await allSlips(d);
      if (!slips || d !== state.draw) return;
      box.innerHTML = `<div class="table-wrap" tabindex="0" role="region" aria-label="Full list of pairings"><table class="st"><caption class="vh">Who gives to whom</caption><thead><tr><th scope="col">Giver</th><th scope="col">Buys for</th><th scope="col">Their wish</th></tr></thead><tbody>${slips.map(s => `<tr><th scope="row">${esc(s.g)}</th><td>${esc(s.r)}</td><td>${esc(s.w)}</td></tr>`).join('')}</tbody></table></div>`;
    } else box.innerHTML = '';
    box.hidden = !box.hidden;
    b.textContent = box.hidden ? 'Show the full list' : 'Hide the full list';
    b.setAttribute('aria-expanded', String(!box.hidden));
  } else if (b.dataset.act === 'clear') {
    if (!confirm('Delete these links and keep the form? Use Clear all data to erase the form too. Links already sent will still work.')) return;
    state.draw = null;
    save();
    renderOut();
    form.querySelector('.go').focus();
  }
});
addEventListener('afterprint', () => { document.body.classList.remove('print-slips'); slipsEl.innerHTML = ''; });

function slipHtml(s) {
  const date = s.d ? new Date(s.d + 'T12:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const info = [s.e, s.b && `Budget ${s.b}`, date].filter(Boolean).map(esc).join(' · ');
  return `<div class="slip">
<div class="s-tab"><b>For ${esc(s.g)}</b><small>${info || (s.k === 'santa' ? 'Secret Santa' : 'Gift exchange')} · draw ${esc(s.c)}</small></div>
<div class="s-in"><p class="l">You are buying a gift for <span class="fold">fold the cover up over this panel</span></p><p class="n">${esc(s.r)}</p>${s.w ? `<p class="w">Their wish: ${esc(s.w)}</p>` : ''}</div>
<div class="s-cover"><span>cover · fold up</span></div>
</div>`;
}

// ---- Restore saved state
renderRows();
$('noMutual').checked = state.noMutual;
$('loop').checked = state.loop;
for (const [k, id] of Object.entries(EV)) $(id).value = state.ev[k] || '';
renderOut();
