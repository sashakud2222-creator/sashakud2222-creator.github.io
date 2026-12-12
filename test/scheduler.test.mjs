import test from 'node:test';
import assert from 'node:assert/strict';
import { generate, stats, fullRounds, usableCourts } from '../public/js/scheduler.js';

// Every round: each player appears exactly once (on a court or sitting out).
function assertValid(s, n) {
  for (const rd of s.rounds) {
    const seen = [...rd.courts.flat(), ...rd.sit].sort((a, b) => a - b);
    assert.deepEqual(seen, [...Array(n).keys()]);
  }
}

test('8 players / 2 courts / 7 rounds: everyone partners everyone exactly once', () => {
  const s = generate({ n: 8, courts: 2, rounds: 7, seed: 42 });
  assertValid(s, 8);
  const st = stats(s, 8);
  assert.equal(st.maxPartner, 1);
  assert.ok(st.distinctPartners.every(d => d === 7));
  assert.deepEqual([st.gamesMin, st.gamesMax], [7, 7]);
});

test('odd counts: byes differ by at most 1 and nobody sits twice in a row', () => {
  for (const [n, c] of [[5, 1], [9, 2], [10, 2], [11, 2], [13, 3], [14, 3], [15, 3]]) {
    const R = Math.min(fullRounds({ n, courts: c, format: 'rotating' }), 12);
    const s = generate({ n, courts: c, rounds: R, seed: 1 });
    assertValid(s, n);
    const st = stats(s, n);
    assert.ok(Math.max(...st.byes) - Math.min(...st.byes) <= 1, `${n}/${c} byes`);
    assert.ok(st.maxSitRun <= 1, `${n}/${c} back-to-back`);
  }
});

test('no avoidable repeat partners for common sizes', () => {
  for (const [n, c] of [[8, 2], [9, 2], [12, 3], [16, 4], [20, 5]]) {
    const R = Math.min(fullRounds({ n, courts: c, format: 'rotating' }), 12);
    assert.equal(stats(generate({ n, courts: c, rounds: R, seed: 3 }), n).maxPartner, 1, `${n}/${c}`);
  }
});

test('fixed teams: full round robin, each pair meets once', () => {
  const s = generate({ n: 6, courts: 3, rounds: 5, format: 'fixed', seed: 2 });
  assertValid(s, 6);
  const st = stats(s, 6);
  assert.equal(st.maxOpp, 1);
  for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) assert.equal(st.opponents[a][b], 1);
});

test('mixed doubles: every team is one man + one woman', () => {
  const gender = ['m', 'm', 'm', 'm', 'f', 'f', 'f', 'f', 'f'];
  const s = generate({ n: 9, courts: 2, rounds: 5, format: 'mixed', gender, seed: 5 }); // 5 rounds: each man can meet all 5 women once
  assertValid(s, 9);
  for (const rd of s.rounds) for (const ct of rd.courts) assert.deepEqual(ct.map(i => gender[i]), ['m', 'f', 'm', 'f']);
  assert.equal(stats(s, 9).maxPartner, 1);
});

test('deterministic for the same seed', () => {
  const a = generate({ n: 10, courts: 2, rounds: 8, seed: 99 });
  const b = generate({ n: 10, courts: 2, rounds: 8, seed: 99 });
  assert.deepEqual(a, b);
});

test('usable courts and errors', () => {
  assert.equal(usableCourts({ n: 7, courts: 2, format: 'rotating' }), 1);
  assert.equal(usableCourts({ n: 7, courts: 5, format: 'singles' }), 3);
  assert.equal(fullRounds({ n: 8, courts: 2, format: 'rotating' }), 7);
  assert.throws(() => generate({ n: 3, courts: 1, rounds: 3 }), /at least 4/);
  assert.throws(() => generate({ n: 4, courts: 1, rounds: 0 }), /Rounds/);
  assert.throws(() => generate({ n: 5, courts: 1, rounds: 3, format: 'mixed', gender: ['m', 'f', 'f', 'f', 'f'] }), /2 men and 2 women/);
});
