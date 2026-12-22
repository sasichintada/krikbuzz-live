const db = require('./db');

const OUTCOMES = [0, 0, 0, 1, 1, 1, 2, 2, 3, 4, 4, 6, 'W', 'nb', 'wd'];

const state = {
  innings: 1,
  over: 0,
  ballInOver: 0,
  seq: 0,
  totalRuns: 0,
  wickets: 0
};

let broadcastFn = null;

function setBroadcast(fn) {
  broadcastFn = fn;
}

function deliverBall() {
  const outcome = OUTCOMES[Math.floor(Math.random() * OUTCOMES.length)];
  const isLegal = outcome !== 'nb' && outcome !== 'wd';
  const isWicket = outcome === 'W';
  const runs = typeof outcome === 'number' ? outcome : 0;
  const extra = isLegal ? 0 : 1;

  state.seq += 1;

  if (isLegal) {
    state.ballInOver += 1;
  }

  state.totalRuns += runs + extra;
  if (isWicket) state.wickets += 1;

  const ball = {
    match_id: 'demo',
    seq: state.seq,
    innings: state.innings,
    over: state.over,
    ball_in_over: state.ballInOver,
    runs,
    extra,
    is_wicket: isWicket ? 1 : 0,
    is_legal: isLegal ? 1 : 0,
    outcome: String(outcome)
  };

  db.prepare(
    `INSERT INTO balls (match_id, seq, innings, over, ball_in_over, runs, extra, is_wicket, is_legal, outcome)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    ball.match_id, ball.seq, ball.innings, ball.over, ball.ball_in_over,
    ball.runs, ball.extra, ball.is_wicket, ball.is_legal, ball.outcome
  );

  if (broadcastFn) broadcastFn(ball);

  // Rollover when the current over reaches 6 legal balls
  if (isLegal && state.ballInOver >= 6) {
    state.over += 1;
    state.ballInOver = 0;
  }

  // End innings at 20 overs
  if (state.over >= 20) {
    const finishedInnings = state.innings;
    state.innings += 1;
    state.over = 0;
    state.ballInOver = 0;

    const { generateInningsSummary } = require('./ai');
    generateInningsSummary('demo', finishedInnings).then(s => {
      if (s) console.log('Innings summary:', JSON.stringify(s));
    }).catch(() => {});
  }

  return ball;
}

function startSimulator() {
  const last = db.prepare(
    'SELECT * FROM balls WHERE match_id = ? ORDER BY seq DESC LIMIT 1'
  ).get('demo');

  if (last) {
    state.seq = last.seq;
    state.innings = last.innings;
    state.over = last.over;

    // Sanitize ball_in_over: must be in 0..5 for "in-progress over"
    // or 6 meaning "over just completed — roll over on next delivery".
    let bio = Number(last.ball_in_over) || 0;
    if (bio < 0 || bio >= 6) {
      bio = 0;
      state.over += 1;
    }
    state.ballInOver = bio;
  }

  console.log(
    `Simulator started at seq ${state.seq}, over ${state.over}.${state.ballInOver}`
  );

  setInterval(deliverBall, 3000);
}

module.exports = { startSimulator, setBroadcast, deliverBall, state };