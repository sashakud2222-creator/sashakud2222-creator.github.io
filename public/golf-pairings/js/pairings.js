// Golf pairings engine. Pure functions, no DOM: used by the browser app, build.mjs and the tests.
// A schedule is { sizes: [golfers per group], rounds: [[[ids of group 1], [ids of group 2], ...], ...] }, ids 0..n-1.
// Objective: sum over all pairs of (rounds together)^3, so repeats spread as evenly as possible and a third
// round together costs far more than a second. Quality is reported against lower bounds on sum t^2 and max t.
// Optional handicaps break ties: they never cost an extra repeat.

export const MAX_GOLFERS = 48, MAX_ROUNDS = 10;

export function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Groups of at most `size`, sizes as even as possible (larger groups first), never a single.
export function groupSizes(n, size) {
  let g = Math.ceil(n / size);
  if (Math.floor(n / g) < 2) g = Math.floor(n / 2); // odd count in twosomes: one threesome instead of a single
  const base = Math.floor(n / g), extra = n % g;
  return Array.from({ length: g }, (_, i) => base + (i < extra ? 1 : 0));
}

// Lower bounds no schedule can beat. cost: on sum t^2. maxPair: on the most rounds any pair shares.
// neverMin: pairs that must stay apart. noRepeatRounds: most rounds possible without any repeat (null if unknown).
export function bounds(n, sizes, rounds) {
  const pairs = n * (n - 1) / 2;
  const meetings = rounds * sizes.reduce((s, k) => s + k * (k - 1) / 2, 0);
  const q = Math.floor(meetings / pairs), r = meetings % pairs;
  let cost = r * (q + 1) ** 2 + (pairs - r) * q * q;
  let maxPair = Math.ceil(meetings / pairs);
  // Pigeonhole: a group of k spread over the g groups of any earlier round shares at least
  // minShared(k) pairs with them (k split as evenly as possible; capacities ignored, so still a lower bound).
  const g = sizes.length;
  const minShared = k => { const b = Math.floor(k / g), e = k % g; return e * (b + 1) * b / 2 + (g - e) * b * (b - 1) / 2; };
  const share = sizes.reduce((s, k) => s + minShared(k), 0);
  // sum t^2 = meetings + 2 * sum C(t,2), and sum C(t,2) = pairs shared, summed over every two rounds.
  cost = Math.max(cost, meetings + share * rounds * (rounds - 1));
  if (share && rounds > 1) maxPair = Math.max(maxPair, 2);
  const uniform = sizes.every(k => k === sizes[0]);
  if (uniform) maxPair = Math.max(maxPair, Math.ceil(rounds * (sizes[0] - 1) / (n - 1)));
  const noRepeatRounds = share ? 1 : uniform ? Math.floor((n - 1) / (sizes[0] - 1)) : null;
  return { pairs, meetings, cost, maxPair, neverMin: Math.max(0, pairs - meetings), noRepeatRounds };
}

function shuffle(arr, rand) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Mutable search state for one schedule: pair counts T, group of each golfer, handicap sums per group.
function makeState(n, sizes, rounds, h, hScale, target) {
  const T = new Int16Array(n * n);
  const where = rounds.map(rd => { const w = new Int8Array(n); rd.forEach((g, i) => g.forEach(p => { w[p] = i; })); return w; });
  let rep = 0, hc = 0;
  const S = rounds.map(rd => rd.map(g => (h ? g.reduce((s, p) => s + h[p], 0) : 0)));
  for (const rd of rounds) for (const g of rd) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
    const k = g[i] * n + g[j];
    rep += 3 * T[k] * (T[k] + 1) + 1;
    T[k]++; T[g[j] * n + g[i]]++;
  }
  if (h) S.forEach(sr => sr.forEach((v, i) => { hc += (v - target[i]) ** 2 * hScale; }));
  const st = { T, where, S, rep, hc, rounds };
  // Change in repeat cost and handicap cost if golfers a and b (different groups of round r) swap.
  st.delta = (r, a, b) => {
    const A = rounds[r][where[r][a]], B = rounds[r][where[r][b]];
    let d = 0;
    // (t+1)^3 - t^3 = 3t(t+1) + 1 for the new pair, t^3 - (t-1)^3 = 3t(t-1) + 1 for the old one
    for (const x of A) if (x !== a) { const o = T[a * n + x], w = T[b * n + x]; d += 3 * (w * (w + 1) - o * (o - 1)); }
    for (const y of B) if (y !== b) { const o = T[b * n + y], w = T[a * n + y]; d += 3 * (w * (w + 1) - o * (o - 1)); }
    let dh = 0;
    if (h) {
      const ga = where[r][a], gb = where[r][b], m = h[b] - h[a], sa = S[r][ga] - target[ga], sb = S[r][gb] - target[gb];
      dh = ((sa + m) ** 2 - sa * sa + (sb - m) ** 2 - sb * sb) * hScale;
    }
    return [d, dh];
  };
  st.swap = (r, a, b, d, dh) => {
    const ga = where[r][a], gb = where[r][b], A = rounds[r][ga], B = rounds[r][gb];
    for (const x of A) if (x !== a) { T[a * n + x]--; T[x * n + a]--; T[b * n + x]++; T[x * n + b]++; }
    for (const y of B) if (y !== b) { T[b * n + y]--; T[y * n + b]--; T[a * n + y]++; T[y * n + a]++; }
    A[A.indexOf(a)] = b; B[B.indexOf(b)] = a;
    where[r][a] = gb; where[r][b] = ga;
    if (h) { S[r][ga] += h[b] - h[a]; S[r][gb] -= h[b] - h[a]; }
    st.rep += d; st.hc += dh;
  };
  return st;
}

const copy = rounds => rounds.map(rd => rd.map(g => g.slice()));

function attempt(n, sizes, R, h, hScale, target, rand, iters, lb) {
  const rounds = [];
  for (let r = 0; r < R; r++) {
    const perm = shuffle([...Array(n).keys()], rand);
    let k = 0;
    rounds.push(sizes.map(s => perm.slice(k, (k += s))));
  }
  let st = makeState(n, sizes, rounds, h, hScale, target);
  let best = copy(rounds), bestScore = st.rep + st.hc;
  // Simulated annealing on repeats (sideways moves allowed); the best schedule by repeats, then handicap, is kept.
  const T0 = 3, T1 = 0.15;
  for (let it = 0; it < iters && sizes.length > 1; it++) {
    if (!h && st.rep === lb) break;
    const r = Math.floor(rand() * R), a = Math.floor(rand() * n), b = Math.floor(rand() * n);
    if (st.where[r][a] === st.where[r][b]) continue;
    const [d, dh] = st.delta(r, a, b);
    if (d <= 0 || (d > 0 && rand() < Math.exp(-d / (T0 * (T1 / T0) ** (it / iters))))) {
      st.swap(r, a, b, d, dh);
      if (st.rep + st.hc < bestScore - 1e-12) { bestScore = st.rep + st.hc; best = copy(rounds); }
    }
  }
  // Polish the best schedule: take every strictly improving swap until none is left.
  st = makeState(n, sizes, best, h, hScale, target);
  for (let pass = 0, improved = true; improved && pass < 50; pass++) {
    improved = false;
    for (let r = 0; r < R; r++) for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
      if (st.where[r][a] === st.where[r][b]) continue;
      const [d, dh] = st.delta(r, a, b);
      if (d < 0 || (d === 0 && dh < -1e-12)) { st.swap(r, a, b, d, dh); improved = true; }
    }
    // Two golfers trading places in every round keeps the repeat cost, so it is a free handicap move.
    if (h) for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
      let dh = 0;
      for (let r = 0; r < R; r++) if (st.where[r][a] !== st.where[r][b]) dh += st.delta(r, a, b)[1];
      if (dh >= -1e-12) continue;
      for (let r = 0; r < R; r++) if (st.where[r][a] !== st.where[r][b]) st.swap(r, a, b, ...st.delta(r, a, b));
      improved = true;
    }
  }
  return { rounds: best, rep: st.rep, score: st.rep + st.hc };
}

// Search work in swap tries, counted not timed, so a seed always gives the same schedule.
// About 0.2 s in desktop Node for 32 golfers x 8 rounds (measured 2026-12-13); most inputs stop early at the lower bound.
export const DEFAULT_WORK = 2e6;

// hcp: optional array of n numbers (plus handicaps as negatives). Deterministic for a given seed.
export function generate({ n, size = 4, rounds = 1, hcp = null, seed = 1, work = DEFAULT_WORK, restarts = 4 }) {
  if (!Number.isInteger(n) || n < 2) throw new Error('Enter at least 2 golfers.');
  if (n > MAX_GOLFERS) throw new Error(`Up to ${MAX_GOLFERS} golfers are supported.`);
  if (![2, 3, 4].includes(size)) throw new Error('Group size must be 2, 3 or 4.');
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > MAX_ROUNDS) throw new Error(`Rounds must be a whole number from 1 to ${MAX_ROUNDS}.`);
  if (hcp && (hcp.length !== n || !hcp.every(Number.isFinite))) throw new Error('Handicaps must be numbers, one per golfer.');
  const sizes = groupSizes(n, size);
  const b = bounds(n, sizes, rounds), q = Math.floor(b.meetings / b.pairs), r = b.meetings % b.pairs;
  const lb = r * (q + 1) ** 3 + (b.pairs - r) * q ** 3; // sum t^3 when spread perfectly evenly: stop early if reached
  let h = hcp, hScale = 0, target = [];
  if (h) {
    const lo = Math.min(...h), hi = Math.max(...h), mean = h.reduce((s, v) => s + v, 0) / n;
    if (hi === lo) h = null;
    else {
      // |group sum - size x mean| <= size x range, so the whole handicap term stays below 1 (one repeat step).
      hScale = 1 / (1e-9 + 1.001 * rounds * sizes.reduce((s, k) => s + (k * (hi - lo)) ** 2, 0));
      target = sizes.map(k => k * mean);
    }
  }
  const rand = rng(seed);
  let best = null;
  for (let t = 0; t < restarts; t++) {
    const s = attempt(n, sizes, rounds, h, hScale, target, rand, Math.floor(work / restarts), lb);
    if (!best || s.score < best.score) best = s;
    if (!h && best.rep === lb) break;
  }
  return { sizes, rounds: best.rounds };
}

// Fairness numbers shown with every schedule. hcp optional.
export function stats(schedule, n, hcp = null) {
  const { sizes, rounds } = schedule;
  const together = Array.from({ length: n }, () => new Array(n).fill(0));
  for (const rd of rounds) for (const g of rd) for (const a of g) for (const b of g) if (a !== b) together[a][b]++;
  let maxPair = 0, never = 0, repeats = 0, cost = 0;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
    const t = together[a][b];
    maxPair = Math.max(maxPair, t); never += t === 0; repeats += Math.max(0, t - 1); cost += t * t;
  }
  const partners = together.map(row => row.filter(Boolean).length);
  const out = { together, maxPair, never, repeats, cost, partnersMin: Math.min(...partners), partnersMax: Math.max(...partners), bound: bounds(n, sizes, rounds.length) };
  if (hcp) {
    // Per round: largest gap between group average handicaps.
    out.hcpGap = Math.max(...rounds.map(rd => {
      const avg = rd.map(g => g.reduce((s, p) => s + hcp[p], 0) / g.length);
      return Math.max(...avg) - Math.min(...avg);
    }));
  }
  return out;
}
