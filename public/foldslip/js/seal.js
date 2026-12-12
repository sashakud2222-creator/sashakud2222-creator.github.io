// Seals one person's slip into a URL-fragment string: AES-GCM with a fresh random 128-bit key per person.
// The key travels inside the same fragment, so this keeps the name unreadable from the link text and detects
// damaged links. It does not protect against someone who has the whole link: they can open it.
// Layout (base64url): version(1) | key(16) | iv(12) | ciphertext+tag

const VERSION = 1, AAD = new Uint8Array([VERSION]);
const te = new TextEncoder(), td = new TextDecoder('utf-8', { fatal: true });

// The link carries its own key, so anyone can create one. Validate the decrypted data too.
const limits = { g: 40, r: 40, w: 160, e: 60, b: 30, d: 10, n: 300, c: 4, k: 8 };
export function validSlip(s) {
  if (!s || !Object.entries(limits).every(([k, limit]) => typeof s[k] === 'string' && s[k].length <= limit)) return false;
  if (s.d && (!/^\d{4}-\d{2}-\d{2}$/.test(s.d) || !Number.isFinite(Date.parse(s.d)) || new Date(s.d).toISOString().slice(0, 10) !== s.d)) return false;
  return ['santa', 'exchange'].includes(s.k) && /^[A-Z0-9]{4}$/.test(s.c) && !!s.g.trim() && !!s.r.trim() && s.g !== s.r;
}

export class SealError extends Error {}

export const toB64 = bytes => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const fromB64 = s => {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new SealError('bad characters');
  return Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
};

export async function seal(data) {
  const key = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const k = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: AAD }, k, te.encode(JSON.stringify(data))));
  return toB64(new Uint8Array([VERSION, ...key, ...iv, ...ct]));
}

export async function unseal(fragment) {
  if (typeof fragment !== 'string' || fragment.length > 8192) throw new SealError('Unexpected link length.');
  let b;
  try { b = fromB64(decodeURIComponent(fragment).trim()); } catch { throw new SealError('The part after the # sign does not unlock.'); }
  if (b.length < 1 + 16 + 12 + 16 + 2) throw new SealError('The part after the # sign is too short.');
  if (b[0] !== VERSION) throw new SealError('This link was made by a different version of the site.');
  try {
    const k = await crypto.subtle.importKey('raw', b.slice(1, 17), 'AES-GCM', false, ['decrypt']);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(17, 29), additionalData: AAD }, k, b.slice(29));
    const data = JSON.parse(td.decode(pt));
    if (!validSlip(data)) throw new SealError('Invalid slip.');
    return data;
  } catch { throw new SealError('The part after the # sign does not unlock.'); }
}
