// Round-robin scheduler. Pure functions, no DOM: used by the browser app and by build.mjs.
// A schedule is { size, rounds: [{ courts: [[a0,a1,b0,b1] | [a,b]], sit: [ids] }] } with player ids 0..n-1.
// Court array = side A seats then side B seats; `size` = players per side (2 doubles, 1 singles/fixed teams).

const W_PARTNER = 100; // a repeated partner is the worst outcome
const W_OPP = 10;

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

function shuffle(arr, rand) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// format: 'rotating' | 'mixed' | 'singles' | 'fixed'. gender[i] is 'm'|'f' (only for mixed).
export function usableCourts({ n, courts, format, gender = [] }) {
  if (format === 'mixed') {
    const m = gender.filter(g => g === 'm').length;
    return Math.max(0, Math.min(courts, Math.floor(m / 2), Math.floor((n - m) / 2)));
  }
  return Math.max(0, Math.min(courts, Math.floor(n / (format === 'rotating' ? 4 : 2))));
}

// Rounds needed so every pair can partner once (doubles) or meet once (singles/fixed).
export function fullRounds({ n, courts, format, gender = [] }) {
  const c = usableCourts({ n, courts, format, gender });
  if (!c) return 0;
  if (format === 'rotating') return Math.ceil((n * (n - 1)) / (4 * c));
  if (format === 'mixed') {
    const m = gender.filter(g => g === 'm').length;
    return Math.ceil((m * (n - m)) / (2 * c)); // every man partners every woman once
  }
  return Math.ceil((n * (n - 1)) / (2 * c));
}

// Pick who sits out each round: fewest byes first, then whoever sat longest ago, random tie-break.
function pickSitters(ids, count, byes, lastBye, rand, r) {
  const keyed = ids.map(id => [byes[id], lastBye[id] === r - 1 ? 1 : 0, rand(), id]);
  keyed.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]);
  return keyed.slice(0, count).map(k => k[3]);
}

function pairsOfCourt(court, size) {
  const out = []; // [a, b, isPartner]
  if (size === 2) {
    out.push([court[0], court[1], true], [court[2], court[3], true]);
    for (const a of [court[0], court[1]]) for (const b of [court[2], court[3]]) out.push([a, b, false]);
  } else out.push([court[0], court[1], false]);
  return out;
}

function makeCounter(n) {
  const P = Array.from({ length: n }, () => new Int16Array(n));
  const O = Array.from({ length: n }, () => new Int16Array(n));
  // Adds (sign=+1) or removes (-1) a court's pairs; returns the change in sum-of-squares cost.
  const apply = (court, size, sign) => {
    let d = 0;
    for (const [a, b, partner] of pairsOfCourt(court, size)) {
      const M = partner ? P : O;
      const c = M[a][b];
      const next = c + sign;
      d += (partner ? W_PARTNER : W_OPP) * (next * next - c * c);
      M[a][b] = M[b][a] = next;
    }
    return d;
  };
  return { P, O, apply };
}

function attempt({ n, courts, rounds, format, gender }, rand, budget) {
  const size = format === 'rotating' || format === 'mixed' ? 2 : 1;
  const per = size * 2;
  const byes = new Array(n).fill(0);
  const lastBye = new Array(n).fill(-1);
  const all = [...Array(n).keys()];
  const men = all.filter(i => gender[i] === 'm');
  const women = all.filter(i => gender[i] !== 'm');
  const sched = [];

  for (let r = 0; r < rounds; r++) {
    let sit, courtsArr = [];
    if (format === 'mixed') {
      const sm = pickSitters(men, men.length - 2 * courts, byes, lastBye, rand, r);
      const sw = pickSitters(women, women.length - 2 * courts, byes, lastBye, rand, r);
      sit = [...sm, ...sw];
      const pm = shuffle(men.filter(i => !sm.includes(i)), rand);
      const pw = shuffle(women.filter(i => !sw.includes(i)), rand);
      for (let c = 0; c < courts; c++) courtsArr.push([pm[2 * c], pw[2 * c], pm[2 * c + 1], pw[2 * c + 1]]);
    } else {
      sit = pickSitters(all, n - courts * per, byes, lastBye, rand, r);
      const play = shuffle(all.filter(i => !sit.includes(i)), rand);
      for (let c = 0; c < courts; c++) courtsArr.push(play.slice(c * per, c * per + per));
    }
    for (const s of sit) { byes[s]++; lastBye[s] = r; }
    sched.push({ courts: courtsArr, sit });
  }

  // Hill-climb: swap two seats inside a round while total cost drops.
  const cnt = makeCounter(n);
  let cost = 0;
  for (const rd of sched) for (const ct of rd.courts) cost += cnt.apply(ct, size, 1);
  const seats = courts * per;
  let improved = true;
  while (improved && budget.left > 0) {
    improved = false;
    for (const rd of sched) {
      if (budget.left <= 0) break; // out of work: keep the (valid) schedule as improved so far
      budget.left -= (seats * (seats - 1)) / 2;
      for (let x = 0; x < seats; x++) {
        for (let y = x + 1; y < seats; y++) {
          const cx = Math.floor(x / per), cy = Math.floor(y / per);
          const sx = x % per, sy = y % per;
          if (format === 'mixed' && sx % 2 !== sy % 2) continue; // seat parity = gender
          if (cx === cy && size === 2 && Math.floor(sx / 2) === Math.floor(sy / 2)) continue; // same team: no-op
          if (cx === cy && size === 1) continue; // singles: same match either way
          const touched = cx === cy ? [rd.courts[cx]] : [rd.courts[cx], rd.courts[cy]];
          let d = 0;
          for (const ct of touched) d += cnt.apply(ct, size, -1);
          const A = rd.courts[cx], B = rd.courts[cy];
          [A[sx], B[sy]] = [B[sy], A[sx]];
          for (const ct of touched) d += cnt.apply(ct, size, 1);
          if (d < 0) { cost += d; improved = true; continue; }
          for (const ct of touched) cnt.apply(ct, size, -1);
          [A[sx], B[sy]] = [B[sy], A[sx]];
          for (const ct of touched) cnt.apply(ct, size, 1);
        }
      }
    }
  }
  return { size, rounds: sched, cost };
}

// Work cap in seat-swap evaluations, so big inputs (64 players, 60 rounds) take ~0.3-0.5 s in desktop Node
// instead of 3-4 s (which froze phones). Counted, not timed, so results stay deterministic per seed.
export const DEFAULT_WORK = 5e5;

// Main entry. players: number of entries; gender only for 'mixed'. Deterministic for a given seed.
export function generate({ n, courts, rounds, format = 'rotating', gender = [], seed = 1, attempts, work = DEFAULT_WORK }) {
  if (!Number.isInteger(n) || n < 2) throw new Error('Need at least 2 entries.');
  if (!Number.isInteger(courts) || courts < 1) throw new Error('Courts must be at least 1.');
  const c = usableCourts({ n, courts, format, gender });
  if (!c) throw new Error(format === 'mixed' ? 'Mixed doubles needs at least 2 men and 2 women.' : format === 'rotating' ? 'Doubles needs at least 4 players.' : 'Need at least 2 entries.');
  if (!Number.isInteger(rounds) || rounds < 1) throw new Error('Rounds must be at least 1.');
  const tries = attempts ?? Math.max(6, Math.min(60, Math.floor(6000 / (n * rounds))));
  const rand = rng(seed);
  const budget = { left: work };
  let best = null;
  for (let t = 0; t < tries && (t === 0 || budget.left > 0); t++) {
    const s = attempt({ n, courts: c, rounds, format, gender }, rand, budget);
    if (!best || s.cost < best.cost) best = s;
  }
  return { size: best.size, courts: c, rounds: best.rounds };
}

// Fairness numbers shown next to every schedule.
export function stats(schedule, n) {
  const { size, rounds } = schedule;
  const cnt = makeCounter(n);
  const games = new Array(n).fill(0), byes = new Array(n).fill(0);
  const run = new Array(n).fill(0); let maxSitRun = 0;
  rounds.forEach(rd => {
    for (const ct of rd.courts) { cnt.apply(ct, size, 1); for (const p of ct) games[p]++; }
    const sitting = new Set(rd.sit);
    for (let i = 0; i < n; i++) { run[i] = sitting.has(i) ? run[i] + 1 : 0; maxSitRun = Math.max(maxSitRun, run[i]); }
    for (const s of rd.sit) byes[s]++;
  });
  let maxPartner = 0, maxOpp = 0, repeatPartners = 0;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
    maxPartner = Math.max(maxPartner, cnt.P[a][b]);
    maxOpp = Math.max(maxOpp, cnt.O[a][b]);
    if (cnt.P[a][b] > 1) repeatPartners += cnt.P[a][b] - 1;
  }
  const distinctPartners = [...Array(n).keys()].map(a => cnt.P[a].reduce((s, v) => s + (v > 0), 0));
  return {
    games, byes, maxPartner, maxOpp, repeatPartners, maxSitRun, distinctPartners,
    gamesMin: Math.min(...games), gamesMax: Math.max(...games),
    partners: cnt.P, opponents: cnt.O,
  };
}
