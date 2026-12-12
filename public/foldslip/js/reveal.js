import { unseal } from './seal.js';
import { esc } from './rows.js';

const card = document.getElementById('rv-card');
const BASE = document.documentElement.dataset.base || '';
// Keep the fragment intact when the keyboard user follows the skip link.
document.querySelector('.skip').addEventListener('click', event => {
  event.preventDefault();
  document.getElementById('main').focus();
});

function showError(title, text) {
  document.title = 'Link problem – Foldslip';
  card.innerHTML = `<div class="rv-error"><h1>${title}</h1><p>${text}</p>
<p>Ask the organiser to copy your link again and send it as one piece. Some apps cut long links or add characters when a link is copied by hand.</p>
<p><a href="${BASE}/">Organising your own draw?</a></p></div>`;
}

async function open() {
  const frag = location.hash.slice(1);
  card.classList.remove('rv-open');
  card.replaceChildren();
  if (!frag) return showError('There is no slip in this link', 'This page opens a private slip from the end of a link, after the # sign, and this link has nothing there.');
  if (!crypto.subtle) return showError('This page needs a secure connection', 'Open the link with https:// at the start.');
  let s;
  try { s = await unseal(frag); } catch (e) {
    if (location.hash.slice(1) === frag) showError('This link looks damaged', esc(e.message) + ' It may have been cut off or changed while it was copied.');
    return;
  }
  if (location.hash.slice(1) !== frag) return;
  const word = s.k === 'santa' ? 'Secret Santa' : 'gift exchange';
  const date = s.d ? new Date(s.d + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '';
  document.title = `Your ${word} slip – Foldslip`;
  const extra = [['Their wish', s.w], ['Budget', s.b], ['Exchange date', date], ['Note from the organiser', s.n]].filter(x => x[1]);
  card.innerHTML = `<div class="rv-tab"><h1 class="for">For ${esc(s.g)}</h1><p class="ev">${esc(s.e || (s.k === 'santa' ? 'Secret Santa' : 'Gift exchange'))}</p></div>
<div class="rv-inside">
  <div class="rv-result" id="rv-result" hidden></div>
  <div class="rv-cover" id="rv-cover"><p>Not ${esc(s.g)}? Close this page. This slip is meant for ${esc(s.g)} only.</p><button type="button" class="go" id="rv-open">Open my slip</button></div>
</div>
<div class="rv-foot"><p>Draw code <b>${esc(s.c)}</b>. If the organiser redraws, use the slip with the newest code.</p>
<p>Keep this link private. Anyone with it can open your slip, including someone with access to your browser history.</p></div>`;
  document.getElementById('rv-open').addEventListener('click', () => {
    const result = document.getElementById('rv-result');
    result.innerHTML = `<p class="lbl">You are buying a gift for</p>
    <p class="name">${esc(s.r)}</p>
    ${extra.length ? `<dl>${extra.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}`;
    result.hidden = false;
    card.classList.add('rv-open');
    const name = card.querySelector('.name');
    name.tabIndex = -1;
    name.focus();
    document.getElementById('rv-cover').inert = true;
  });
}
open();
addEventListener('hashchange', open);
addEventListener('pageshow', event => { if (event.persisted) open(); });
