// Markup for one person row. Shared by app.js and build.mjs (which pre-renders the empty rows so nothing shifts on load).
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const X_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
export function rowHtml(r, i) {
  const f = (k, label, max, ph) => `<div class="f f-${k}"><label for="${k}-${r.id}">${label} ${i + 1}</label><input id="${k}-${r.id}" data-id="${r.id}" data-k="${k}" maxlength="${max}" autocomplete="off" spellcheck="false" placeholder="${ph}" value="${esc(r[k])}"></div>`;
  return `<li>${f('name', 'Name', 40, i ? '' : 'e.g. Ann')}${f('house', 'Household', 30, i ? '' : 'e.g. Lees')}${f('wish', 'Wish', 160, i ? '' : 'e.g. size M, loves tea')}<button type="button" class="del" data-del="${r.id}" aria-label="Remove person ${i + 1}${r.name ? ` (${esc(r.name)})` : ''}">${X_ICON}</button></li>`;
}
