// Gift-exchange draw: who gives to whom, respecting the rules. Pure module (no DOM), shared by browser and tests.
// Result: to[g] = index of the person giver g buys for.

const pool = new Uint32Array(512);
let used = pool.length;
// Unbiased random integer in [0, n) from the platform CSPRNG.
export function randInt(n) {
  const limit = 2 ** 32 - (2 ** 32 % n);
  for (;;) {
    if (used === pool.length) { crypto.getRandomValues(pool); used = 0; }
    const x = pool[used++];
    if (x < limit) return x % n;
  }
}

export class DrawError extends Error {}

export const listNames = (names, max = 6) => {
  const a = names.length > max ? [...names.slice(0, max - 1), `${names.length - max + 1} others`] : names;
  return a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`;
};

// names: string[]; exclude: [giver, recipient][] index pairs (giver must not draw recipient);
// noMutual: no A->B with B->A; loop: one single chain through everyone.
// Returns { to, uniform }. uniform=false means the draw came from search + random swaps (approximately uniform).
export function draw(names, { exclude = [], noMutual = false, loop = false, tries } = {}) {
  const n = names.length;
  if (n < 2) throw new DrawError('Add at least 2 people.');
  const ok = Array.from({ length: n }, (_, g) => Array.from({ length: n }, (_, r) => g !== r));
  for (const [g, r] of exclude) ok[g][r] = false;
  if (n === 2 && noMutual) throw new DrawError(`With only two people, ${names[0]} and ${names[1]} can only draw each other. Untick "No swapped pairs" or add more people.`);
  const match = explainImpossible(names, ok);
  const valid = to => to.every((r, g) => ok[g][r] && !(noMutual && to[r] === g));

  // Rejection sampling: draw uniformly at random (stopping early at the first broken rule) until a draw
  // fits. Every valid draw is then exactly equally likely.
  tries ??= Math.ceil(3e6 / n);
  for (let t = 0; t < tries; t++) {
    const to = loop ? tryCycle(n, ok) : tryPerm(n, ok);
    if (to && valid(to)) return { to, uniform: true };
  }

  // Too restrictive for sampling: find one valid draw, then shuffle it with random valid swaps
  // (a Markov chain whose stationary distribution is uniform over the draws it can reach).
  let state = !loop && !noMutual ? match : search(n, ok, noMutual, loop);
  if (!state) throw new DrawError(`No draw fits all the rules together. ${loop ? '"One big loop"' : '"No swapped pairs"'} plus the exclusions leaves no possible arrangement. Untick it or remove a rule.`);
  if (loop) state = orderOf(state);
  const toOf = s => loop ? cycleOf(s) : s;
  for (let step = 0, steps = Math.min(40 * n * n, 400000); step < steps; step++) {
    const i = randInt(n), j = randInt(n);
    if (i === j) continue;
    [state[i], state[j]] = [state[j], state[i]];
    if (!valid(toOf(state))) [state[i], state[j]] = [state[j], state[i]];
  }
  return { to: toOf(state), uniform: false };
}

// Fisher-Yates, giving up as soon as someone draws a name they are not allowed.
function tryPerm(n, ok) {
  const a = [...Array(n).keys()];
  for (let g = 0; g < n; g++) {
    const k = g + randInt(n - g);
    [a[g], a[k]] = [a[k], a[g]];
    if (!ok[g][a[g]]) return null;
  }
  return a;
}

// Uniform random cyclic order (each n-cycle comes from exactly n orders), giving up early.
function tryCycle(n, ok) {
  const a = [...Array(n).keys()];
  for (let i = 0; i < n; i++) {
    const k = i + randInt(n - i);
    [a[i], a[k]] = [a[k], a[i]];
    if (i && !ok[a[i - 1]][a[i]]) return null;
  }
  return ok[a[n - 1]][a[0]] ? cycleOf(a) : null;
}

const cycleOf = order => { const to = []; order.forEach((p, i) => { to[p] = order[(i + 1) % order.length]; }); return to; };
const orderOf = to => { const o = [0]; while (o.length < to.length) o.push(to[o.at(-1)]); return o; };

// Throws a DrawError naming the people involved if no draw can exist; otherwise returns one valid
// assignment (a perfect matching givers -> recipients, ignoring noMutual/loop).
function explainImpossible(names, ok) {
  const n = names.length, idx = [...Array(n).keys()];
  for (const g of idx) if (!idx.some(r => ok[g][r])) throw new DrawError(`${names[g]} isn't allowed to draw anyone. Remove one of ${names[g]}'s rules.`);
  for (const r of idx) if (!idx.some(g => ok[g][r])) throw new DrawError(`Nobody is allowed to draw ${names[r]}. Remove one of the rules about ${names[r]}.`);
  const owner = new Array(n).fill(-1); // recipient -> giver
  const augment = (g, seen) => {
    for (const r of idx) if (ok[g][r] && !seen[r]) {
      seen[r] = true;
      if (owner[r] < 0 || augment(owner[r], seen)) { owner[r] = g; return true; }
    }
    return false;
  };
  for (const g of idx) {
    const seen = new Array(n).fill(false);
    if (augment(g, seen)) continue;
    // Hall's theorem: the givers reachable from g by alternating paths share fewer recipients than they number.
    const givers = new Set([g]), recips = new Set(), queue = [g];
    while (queue.length) {
      const x = queue.shift();
      for (const r of idx) if (ok[x][r] && !recips.has(r)) {
        recips.add(r);
        if (owner[r] >= 0 && !givers.has(owner[r])) { givers.add(owner[r]); queue.push(owner[r]); }
      }
    }
    for (const x of idx) if (idx.every(r => !ok[x][r] || recips.has(r))) givers.add(x); // everyone else boxed into the same names
    const byIndex = s => [...s].sort((a, b) => a - b).map(i => names[i]);
    const G = byIndex(givers), R = byIndex(recips);
    throw new DrawError(`${listNames(G)} are only allowed to draw ${listNames(R)}: that is ${G.length} people for ${R.length} name${R.length === 1 ? '' : 's'}. Remove a rule or a household link for one of them.`);
  }
  const to = [];
  owner.forEach((g, r) => { to[g] = r; });
  return to;
}

// Depth-first search with random order and a work budget. Returns to[] or null if proven impossible.
function search(n, ok, noMutual, loop) {
  let work = 3e7;
  const to = new Array(n).fill(-1), taken = new Array(n).fill(false);
  const options = g => {
    if ((work -= n) < 0) throw new DrawError('These rules are too tight to solve quickly. Remove a rule or untick an option, then draw again.');
    const o = [];
    for (let r = 0; r < n; r++) if (ok[g][r] && !taken[r] && !(noMutual && to[r] === g)) o.push(r);
    for (let i = o.length - 1; i > 0; i--) { const k = randInt(i + 1); [o[i], o[k]] = [o[k], o[i]]; }
    return o;
  };
  const perm = done => {
    if (done === n) return true;
    let g = -1, opts = null; // most-constrained giver first
    for (let x = 0; x < n; x++) if (to[x] < 0) {
      const o = options(x);
      if (!o.length) return false;
      if (!opts || o.length < opts.length) { g = x; opts = o; }
    }
    for (const r of opts) {
      to[g] = r; taken[r] = true;
      if (perm(done + 1)) return true;
      to[g] = -1; taken[r] = false;
    }
    return false;
  };
  const cycle = (cur, done) => {
    if (done === n) { if (!ok[cur][0]) return false; to[cur] = 0; return true; }
    // Warnsdorff's rule: visit the person with the fewest onward choices first (random tie-break)
    const opts = options(cur).map(r => [options(r).length, r]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    for (const r of opts) {
      to[cur] = r; taken[r] = true;
      if (cycle(r, done + 1)) return true;
      to[cur] = -1; taken[r] = false;
    }
    return false;
  };
  if (loop) taken[0] = true;
  return (loop ? cycle(0, 1) : perm(0)) ? to : null;
}
