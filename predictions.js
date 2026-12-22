const db = require('./db');

const BUCKETS = ['0-5', '6-10', '11+'];

function isValidBucket(b) {
  return BUCKETS.includes(b);
}

function isAdjacent(a, b) {
  const ia = BUCKETS.indexOf(a);
  const ib = BUCKETS.indexOf(b);
  return Math.abs(ia - ib) === 1;
}

function isOverLocked(matchId, innings, over) {
  const latest = db.prepare(
    'SELECT innings, over FROM balls WHERE match_id = ? ORDER BY seq DESC LIMIT 1'
  ).get(matchId);

  if (!latest) return false;
  if (innings !== latest.innings) return true;

  const row = db.prepare(
    'SELECT 1 FROM balls WHERE match_id = ? AND innings = ? AND over = ? LIMIT 1'
  ).get(matchId, innings, over);
  return !!row;
}

function scoreOverIfComplete(matchId, innings, over) {
  const legalCount = db.prepare(
    'SELECT COUNT(*) as c FROM balls WHERE match_id = ? AND innings = ? AND over = ? AND is_legal = 1'
  ).get(matchId, innings, over).c;

  if (legalCount < 6) return false;

  const balls = db.prepare(
    'SELECT * FROM balls WHERE match_id = ? AND innings = ? AND over = ? AND is_legal = 1'
  ).all(matchId, innings, over);

  const totalRuns = balls.reduce((s, b) => s + b.runs + b.extra, 0);
  const actual = totalRuns <= 5 ? '0-5' : totalRuns <= 10 ? '6-10' : '11+';

  const preds = db.prepare(
    'SELECT * FROM predictions WHERE match_id = ? AND innings = ? AND over = ? AND scored = 0'
  ).all(matchId, innings, over);

  for (const p of preds) {
    let points = 0;
    if (p.bucket === actual) points = 10;
    else if (isAdjacent(p.bucket, actual)) points = 3;
    db.prepare('UPDATE predictions SET points = ?, scored = 1 WHERE id = ?').run(points, p.id);
  }

  return true;
}

module.exports = { isValidBucket, isOverLocked, scoreOverIfComplete, BUCKETS };