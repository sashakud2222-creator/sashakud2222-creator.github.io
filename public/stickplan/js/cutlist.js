// StickPlan engine: length parsing/formatting and a 1D cutting-stock solver. Pure ES module, no DOM.
// All lengths inside are integer "ticks" of the project unit, so comparisons are exact.

export const UNITS = {
  in: { ticks: 1024, mm: 25.4, name: 'inches', short: 'in' }, // 1/1024 in: every fraction a woodworker types is exact
  mm: { ticks: 1000, mm: 1, name: 'millimetres', short: 'mm', dp: 3 },
  cm: { ticks: 10000, mm: 10, name: 'centimetres', short: 'cm', dp: 4 },
  m: { ticks: 1e6, mm: 1000, name: 'metres', short: 'm', dp: 6 },
};

const MIXED = /^(?:(\d+)(?:\s+|\s*-\s*))?(\d+)\/(\d+)$/;
const SUFFIX = { mm: 'mm', millimeter: 'mm', millimeters: 'mm', millimetre: 'mm', millimetres: 'mm', cm: 'cm', m: 'm', meter: 'm', meters: 'm', metre: 'm', metres: 'm' };

function mixed(s) {
  s = s.trim();
  if (/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(s)) return Number(s);
  const m = MIXED.exec(s);
  return m && +m[3] > 0 ? Number(m[1] || 0) + +m[2] / +m[3] : NaN;
}

// Text -> ticks of `unit`. Accepts 23 5/8, 23-5/8, 23.625, 8', 8ft, 7'6", 7' 6 1/2", 96in, 2440mm, 2.4 m.
// Returns NaN when the text is not a length. Empty text -> NaN (caller decides if optional).
export function parseLength(text, unit) {
  const U = UNITS[unit], raw = String(text ?? '').trim();
  if (!raw || raw.length > 64 || !Object.hasOwn(UNITS, unit)) return NaN;
  const s = raw.toLowerCase()
    .replace(/[′’´`]/g, "'").replace(/[″”]|''/g, '"')
    .replace(/^\s*([1-9]\d{0,2}(?:,\d{3})+)(?=\.|$|\s|[a-z'"])/, m => m.replaceAll(',', ''))
    .replace(/,/g, '.') // 1,200 -> 1200; 2,5 -> 2.5; 0,125 -> 0.125
    .replace(/(feet|foot|ft)(?![a-z])\.?/g, "'").replace(/(inches|inch|in)\b\.?/g, '"');
  const met = /^(\d+(?:\.\d*)?|\.\d+)\s*([a-z]+)$/.exec(s);
  let mm;
  if (met) {
    if (!Object.hasOwn(SUFFIX, met[2])) return NaN;
    mm = parseFloat(met[1]) * UNITS[SUFFIX[met[2]]].mm;
  } else {
    const ft = /^([^'"]+)'(?:\s*-?\s*(\d[^'"]*)"?|\s*(\.\d+)"?)?$/.exec(s); // feet, then optional inches
    const inch = /^([^'"]*)"$/.exec(s);
    if (ft) {
      const f = mixed(ft[1]), i = mixed(ft[2] || ft[3] || '0');
      mm = (f * 12 + i) * 25.4;
    } else if (inch) mm = mixed(inch[1]) * 25.4;
    else {
      const v = mixed(s); // bare number: project unit
      return roundTicks(v * U.ticks);
    }
  }
  return roundTicks(mm / U.mm * U.ticks);
}

// Keep cost × 10,000 + count exact even at 5,000 pieces. Reject sub-tick inputs that become zero.
const MAX_TICKS = 150_000_000;
function roundTicks(v) {
  const t = Math.round(v);
  return t <= MAX_TICKS && (v === 0 || t > 0) ? t : NaN;
}

function gcd(a, b) { while (b) [a, b] = [b, a % b]; return a; }

// Keep every tick. Use readable fractions through 1/64", then enough decimals to round-trip.
export function formatLength(ticks, unit) {
  const U = UNITS[unit];
  if (unit !== 'in') return String(+(ticks / U.ticks).toFixed(U.dp));
  if (ticks % 16) {
    const decimal = +(ticks / U.ticks).toFixed(3);
    return String(Math.round(decimal * U.ticks) === ticks ? decimal : +(ticks / U.ticks).toFixed(4));
  }
  const n = ticks / 16, whole = Math.floor(n / 64), num = n % 64;
  if (!num) return String(whole);
  const g = gcd(num, 64);
  return `${whole ? whole + ' ' : ''}${num / g}/${64 / g}`;
}

export const formatStock = (ticks, unit) => `${formatLength(ticks, unit)} ${unit}` +
  (unit === 'in' && ticks % (12 * 1024) === 0 ? ` (${ticks / 12288} ft)` : '');

// ---------------------------------------------------------------- solver

function rng(seed) { // mulberry32
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

/**
 * parts:  [{ len, qty }]  (ticks, integer qty)
 * stocks: [{ len, qty: number|null (null = unlimited), price: number|null (integer cents) }]
 * kerf, trim: ticks. trim is removed from EACH end of every stock piece; the trim cut's kerf falls in the trimmed waste.
 * Kerf rule: n parts need n-1 kerfs between them, plus one more only if material is left after the last part
 * (if less than a kerf is left, the blade eats it). So a stock fits parts when sum(len) + kerf*(n-1) <= usable.
 * Objective: minimise total price if prices are given, else total stock length; then fewest pieces.
 * Throws Error with a user-facing message (lengths shown with `fmt`) when the job is impossible.
 */
export function solve({ parts, stocks, kerf = 0, trim = 0, seed = 7, timeLimit = 500, fmt = String }) {
  const t0 = Date.now();
  if (!parts.length) throw new Error('Add at least one part to cut.');
  if (!stocks.length) throw new Error('Add at least one stock length.');
  if (parts.length > 200 || stocks.length > 20) throw new Error('Use up to 200 part rows and 20 stock rows per plan.');
  const valid = x => Number.isInteger(x) && x >= 0 && x <= MAX_TICKS;
  if (!valid(kerf) || !valid(trim)) throw new Error('Kerf and trim cannot be negative or outside the supported range.');
  const priced = stocks.map(s => s.price != null);
  if (priced.some(Boolean) && !priced.every(Boolean)) throw new Error('Give a price for every stock length, or for none.');
  const usePrice = priced[0];
  const T = stocks.length;
  const cap = stocks.map((s, j) => {
    if (!valid(s.len) || !s.len) throw new Error(`Stock ${j + 1} needs a positive length.`);
    if (s.qty != null && (!Number.isInteger(s.qty) || s.qty < 1 || s.qty > 5000)) throw new Error(`Stock ${j + 1} needs a whole quantity from 1 to 5000 or a blank.`);
    if (s.price != null && !valid(s.price)) throw new Error(`Stock ${j + 1} needs a price from 0 to 1,500,000.`);
    const u = s.len - 2 * trim;
    if (u <= 0) throw new Error(`Stock ${j + 1} (${fmt(s.len)}) is used up by the end trim.`);
    return u + kerf;
  });
  const cost = stocks.map(s => usePrice ? s.price : s.len);
  const supply = stocks.map(s => s.qty == null ? Infinity : s.qty);
  const total = parts.reduce((a, p) => a + p.qty, 0);
  if (total > 5000) throw new Error(`That is ${total} parts; the limit is 5000 per plan.`);

  // Identical lengths are merged into one "size" so the search does not try equivalent swaps.
  const bySize = new Map();
  const maxCap = Math.max(...cap.filter((c, j) => supply[j] > 0));
  parts.forEach((p, i) => {
    if (!valid(p.len) || !p.len || !Number.isInteger(p.qty) || p.qty < 1) throw new Error(`Part ${i + 1} needs a length above zero and a whole quantity of at least 1.`);
    const s = p.len + kerf;
    if (s > maxCap) throw new Error(`Part ${i + 1} (${fmt(p.len)}) is longer than the longest usable stock (${fmt(maxCap - kerf)}${trim ? ' after end trim' : ''}).`);
    if (!bySize.has(s)) bySize.set(s, []);
    bySize.get(s).push(i);
  });
  const size = [...bySize.keys()].sort((a, b) => b - a); // descending
  const n = size.length;
  const qty0 = size.map(s => bySize.get(s).reduce((a, i) => a + parts[i].qty, 0));
  const totalSize = size.reduce((a, s, k) => a + s * qty0[k], 0);

  // ---- lower bound on cost (and on piece count when one stock type is usable)
  const order = [...Array(T).keys()].filter(j => supply[j] > 0).sort((a, b) => cost[a] / cap[a] - cost[b] / cap[b]);
  let need = totalSize, lbCost = 0;
  for (const j of order) {
    const take = Math.min(need, supply[j] * cap[j]);
    // At most the final piece is fractional. Divide only its remainder to avoid float drift.
    lbCost += Math.floor(take / cap[j]) * cost[j] + Number((BigInt(take % cap[j]) * BigInt(cost[j]) + BigInt(cap[j] - 1)) / BigInt(cap[j]));
    need -= take;
  }
  if (need > 0) throw new Error('Not enough stock: the quantities you have cannot hold all the parts plus saw kerf. Add stock or remove a quantity limit.');
  let lbCount = null;
  if (order.length === 1) {
    const c = cap[order[0]];
    const big = size.reduce((a, s, k) => a + (2 * s > c ? qty0[k] : 0), 0); // no two of these share a piece
    let most = 0, room = c; // most parts any one piece can hold: take the shortest first
    for (let k = n - 1; k >= 0; k--) { const t = Math.min(qty0[k], Math.floor(room / size[k])); most += t; room -= t * size[k]; if (t < qty0[k]) break; }
    lbCount = Math.max(Math.ceil(totalSize / c), big, Math.ceil(total / most));
    if (lbCount > supply[order[0]]) throw new Error(`Not enough stock: this job needs at least ${lbCount} pieces of ${fmt(stocks[order[0]].len)} but only ${supply[order[0]]} are available.`);
    lbCost = lbCount * cost[order[0]];
  }

  const W = 10000; // objective = cost * W + pieces
  const objOf = bins => bins.reduce((a, b) => a + cost[b.t] * W + 1, 0);
  const lbObj = lbCost * W + (lbCount ?? 1);
  const rand = rng(seed);

  // Best subset of remaining sizes for one bin of capacity c (bounded DFS). `forced` size index must be included.
  function bestFill(c, cnt, forced) {
    const take = new Array(n).fill(0);
    let base = 0;
    if (forced >= 0) { take[forced] = 1; base = size[forced]; }
    if (Date.now() - t0 >= timeLimit) { // shortcut: finish unusually large jobs with a linear fill once the search budget runs out
      for (let k = 0; k < n; k++) {
        const more = Math.min(cnt[k] - take[k], Math.floor((c - base) / size[k]));
        take[k] += more; base += more * size[k];
      }
      return { sum: base, take };
    }
    const idx = [], suf = [];
    for (let k = 0; k < n; k++) if (cnt[k] - take[k] > 0) idx.push(k);
    suf[idx.length] = 0;
    for (let q = idx.length - 1; q >= 0; q--) suf[q] = suf[q + 1] + size[idx[q]] * (cnt[idx[q]] - take[idx[q]]);
    let best = base, bestTake = take.slice(), nodes = 0;
    (function dfs(q, sum) {
      if (sum > best) { best = sum; bestTake = take.slice(); if (best === c) return true; }
      if (q === idx.length || ++nodes > 4000 || sum + suf[q] <= best) return false;
      const k = idx[q], m = Math.min(cnt[k] - take[k], Math.floor((c - sum) / size[k]));
      for (let t = m; t >= 0 && nodes <= 4000; t--) {
        take[k] += t;
        if (dfs(q + 1, sum + t * size[k])) return true;
        take[k] -= t;
      }
      return false;
    })(0, base);
    return { sum: best, take: bestTake };
  }

  // Sequential heuristic: open the bin (stock type + contents) with the lowest cost per length used.
  function greedy(cnt, avail, noise) {
    const bins = [];
    let left = size.reduce((a, s, k) => a + s * cnt[k], 0);
    while (left > 0) {
      const big = cnt.findIndex(x => x > 0);
      let best = null;
      const fitsAll = order.filter(j => avail[j] > 0 && cap[j] >= left);
      if (fitsAll.length && order.length === 1) {
        const j = fitsAll.reduce((a, b) => cost[b] < cost[a] || (cost[b] === cost[a] && cap[b] < cap[a]) ? b : a);
        best = { j, take: cnt.slice() };
      } else for (const j of order) {
        if (avail[j] <= 0) continue;
        const f = bestFill(cap[j], cnt, size[big] <= cap[j] ? big : -1);
        if (!f.sum) continue;
        const score = cost[j] / f.sum * (1 + noise * rand());
        if (!best || score < best.score - 1e-12 || (Math.abs(score - best.score) <= 1e-12 && f.sum > best.sum)) best = { j, take: f.take, score, sum: f.sum };
      }
      if (!best) return null;
      const bin = { t: best.j, cnt: best.take, fill: 0 };
      for (let k = 0; k < n; k++) { cnt[k] -= best.take[k]; bin.fill += best.take[k] * size[k]; }
      left -= bin.fill; avail[best.j]--;
      bins.push(bin);
    }
    return bins;
  }

  // Move each bin to the cheapest stock type that still holds its contents.
  function downgrade(bins) {
    const avail = supply.slice();
    for (const b of bins) avail[b.t]--;
    for (const b of [...bins].sort((x, y) => y.fill - x.fill)) {
      for (const j of order) if (j !== b.t && avail[j] > 0 && cap[j] >= b.fill && (cost[j] < cost[b.t] || (cost[j] === cost[b.t] && cap[j] < cap[b.t]))) {
        avail[b.t]++; avail[j]--; b.t = j;
      }
    }
    return bins;
  }

  let best = greedy(qty0.slice(), supply.slice(), 0);
  // A greedy dead end with limited stock can still have an exact solution.
  if (best) best = downgrade(best);
  let bestObj = best ? objOf(best) : Infinity;
  let proven = bestObj <= lbObj ? 'bound' : null;
  const sq = bins => bins.reduce((a, b) => a + (b.fill / cap[b.t]) ** 2, 0);

  // Ruin and recreate: empty a few bins, refill the gaps in the others (best fit), repack the rest greedily.
  if (best && !proven) {
    let cur = best, curObj = bestObj, curSq = sq(best);
    for (let it = 0; it < 4000 && Date.now() - t0 < timeLimit * 0.6; it++) {
      const bins = cur.map(b => ({ t: b.t, cnt: b.cnt.slice(), fill: b.fill }));
      const k = Math.min(bins.length, 1 + Math.floor(rand() * 3));
      const cnt = new Array(n).fill(0);
      for (let r = 0; r < k; r++) {
        let pick = Math.floor(rand() * bins.length);
        if (r === 0 && rand() < 0.6) pick = bins.reduce((a, b, i) => b.fill / cap[b.t] < bins[a].fill / cap[bins[a].t] ? i : a, 0);
        const [b] = bins.splice(pick, 1);
        for (let q = 0; q < n; q++) cnt[q] += b.cnt[q];
      }
      for (let q = 0; q < n; q++) while (cnt[q] > 0) {
        let bi = -1;
        for (let i = 0; i < bins.length; i++) {
          const res = cap[bins[i].t] - bins[i].fill;
          if (res >= size[q] && (bi < 0 || res < cap[bins[bi].t] - bins[bi].fill)) bi = i;
        }
        if (bi < 0) break;
        bins[bi].cnt[q]++; bins[bi].fill += size[q]; cnt[q]--;
      }
      const avail = supply.slice();
      for (const b of bins) avail[b.t]--;
      const extra = greedy(cnt, avail, it % 2 ? 0.08 : 0);
      if (!extra) continue;
      const next = downgrade(bins.concat(extra)), o = objOf(next), s = sq(next);
      if (o < curObj || (o === curObj && s >= curSq)) { cur = next; curObj = o; curSq = s; }
      if (o < bestObj) { best = next; bestObj = o; if (o <= lbObj) { proven = 'bound'; break; } }
    }
  }

  // Exact branch and bound for small jobs: proves optimality or finds a better plan.
  const items = [];
  size.forEach((s, k) => { for (let q = 0; q < qty0[k]; q++) items.push(k); });
  if (!proven && items.length <= 60 && T <= 6) {
    const N = items.length, suf = new Array(N + 1).fill(0);
    for (let i = N - 1; i >= 0; i--) suf[i] = suf[i + 1] + size[items[i]];
    const minRatio = Math.min(...order.map(j => cost[j] / cap[j]));
    const binT = [], res = [], where = new Array(N), avail = supply.slice();
    let nodes = 0, aborted = false, found = null, free = 0, curCost = 0;
    const deadline = t0 + timeLimit;
    (function dfs(i) {
      if (aborted) return;
      if ((++nodes & 1023) === 0 && Date.now() > deadline) { aborted = true; return; }
      const nb = binT.length;
      if (i === N) {
        const o = curCost * W + nb;
        if (o < bestObj) { bestObj = o; found = { where: where.slice(), binT: binT.slice() }; }
        return;
      }
      const lack = suf[i] - free;
      const lower = curCost * W + nb + (lack > 0 ? Math.floor(lack * minRatio) * W + 1 : 0);
      if (lower >= bestObj) return;
      const s = size[items[i]];
      const from = i > 0 && items[i] === items[i - 1] ? where[i - 1] : 0; // identical items in nondecreasing bins
      const seen = new Set();
      for (let b = from; b < nb; b++) {
        if (res[b] < s) continue;
        const key = binT[b] + ',' + res[b];
        if (seen.has(key)) continue;
        seen.add(key);
        res[b] -= s; free -= s; where[i] = b;
        dfs(i + 1);
        res[b] += s; free += s;
        if (aborted) return;
      }
      for (const j of order) {
        if (avail[j] <= 0 || cap[j] < s) continue;
        binT.push(j); res.push(cap[j] - s); avail[j]--; free += cap[j] - s; curCost += cost[j]; where[i] = nb;
        dfs(i + 1);
        binT.pop(); res.pop(); avail[j]++; free -= cap[j] - s; curCost -= cost[j];
        if (aborted) return;
      }
    })(0);
    if (found) {
      best = found.binT.map(t => ({ t, cnt: new Array(n).fill(0), fill: 0 }));
      found.where.forEach((b, i) => { best[b].cnt[items[i]]++; best[b].fill += size[items[i]]; });
    }
    if (!aborted && !best) throw new Error('Not enough stock. No arrangement fits these lengths and quantities. Check the stock limits.');
    if (!aborted) proven = 'search';
    else if (bestObj <= lbObj) proven = 'bound';
  }

  if (!best) throw new Error('No plan found within the search limit. Check stock quantities or split the job into smaller batches.');

  // ---- map sizes back to the user's part rows and describe each stock piece
  const queue = size.map(s => bySize.get(s).map(i => ({ i, left: parts[i].qty })));
  const pull = k => { const q = queue[k]; while (!q[0].left) q.shift(); q[0].left--; return q[0].i; };
  const out = best.sort((a, b) => cost[b.t] - cost[a.t] || b.fill - a.fill).map(b => {
    const ps = [];
    for (let k = 0; k < n; k++) for (let q = 0; q < b.cnt[k]; q++) ps.push(pull(k));
    ps.sort((x, y) => parts[y].len - parts[x].len || x - y);
    const sumP = ps.reduce((a, i) => a + parts[i].len, 0);
    const usable = stocks[b.t].len - 2 * trim;
    const rest = usable - sumP - kerf * (ps.length - 1);
    return { stock: b.t, parts: ps, offcut: Math.max(0, rest - kerf), kerfLoss: kerf * (ps.length - 1) + Math.min(kerf, rest) };
  });
  const per = stocks.map(() => ({ count: 0, cost: 0 }));
  for (const b of out) { per[b.stock].count++; per[b.stock].cost += cost[b.stock]; }
  const stockLen = out.reduce((a, b) => a + stocks[b.stock].len, 0);
  const partLen = parts.reduce((a, p) => a + p.len * p.qty, 0);
  return {
    bins: out, perStock: per, usePrice,
    count: out.length, cost: usePrice ? per.reduce((a, x) => a + x.cost, 0) : null,
    stockLen, partLen, waste: stockLen - partLen, wastePct: (stockLen - partLen) / stockLen * 100,
    kerfLoss: out.reduce((a, b) => a + b.kerfLoss, 0),
    lb: { cost: lbCost, count: lbCount }, optimal: proven, ms: Date.now() - t0,
  };
}

// Identical stock pieces (same stock, same parts in the same order) -> one line with a count.
export function groupPatterns(plan) {
  const map = new Map();
  for (const b of plan.bins) {
    const key = b.stock + ':' + b.parts.join(',');
    if (map.has(key)) map.get(key).count++;
    else map.set(key, { ...b, count: 1 });
  }
  return [...map.values()];
}
