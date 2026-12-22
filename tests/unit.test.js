/*
 * Unit tests for prediction scoring + lock logic.
 * Run: node tests/unit.test.js
 */
const assert = require('assert');
const { isValidBucket, isOverLocked } = require('../predictions');
const db = require('../db');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log('  PASS:', name);
    passed++;
  } catch (err) {
    console.log('  FAIL:', name, '—', err.message);
    failed++;
  }
}

console.log('\n=== Unit tests: predictions ===');

test('isValidBucket accepts 0-5, 6-10, 11+', () => {
  assert.strictEqual(isValidBucket('0-5'), true);
  assert.strictEqual(isValidBucket('6-10'), true);
  assert.strictEqual(isValidBucket('11+'), true);
});

test('isValidBucket rejects invalid buckets', () => {
  assert.strictEqual(isValidBucket('99'), false);
  assert.strictEqual(isValidBucket(''), false);
  assert.strictEqual(isValidBucket('5-10'), false);
});

const TEST_MATCH = 'unit_test_' + Date.now();

test('isOverLocked returns false for a future over with no balls', () => {
  assert.strictEqual(isOverLocked(TEST_MATCH, 1, 5), false);
});

test('isOverLocked returns true when a ball exists for the over', () => {
  db.prepare(
    `INSERT INTO balls (match_id, seq, innings, over, ball_in_over, runs, extra, is_wicket, is_legal, outcome)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(TEST_MATCH, 1, 1, 3, 1, 1, 0, 0, 1, '1');
  assert.strictEqual(isOverLocked(TEST_MATCH, 1, 3), true);
});

test('isOverLocked returns true for a past innings', () => {
  assert.strictEqual(isOverLocked(TEST_MATCH, 0, 0), true);
});

db.prepare('DELETE FROM balls WHERE match_id = ?').run(TEST_MATCH);
db.prepare('DELETE FROM predictions WHERE match_id = ?').run(TEST_MATCH);

console.log(`\nResult: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);