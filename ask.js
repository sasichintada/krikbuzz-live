const db = require('./db');
const { callLLM } = require('./ai');

const REFUSAL = "I can only answer questions based on the match data. I can't answer that.";

function queryMatch(matchId, question) {
  const q = question.toLowerCase();

  if (/\btop\s*scorer\b|\bhighest\b/.test(q)) {
    const row = db.prepare(
      `SELECT outcome, COUNT(*) as c
       FROM balls WHERE match_id = ? AND is_wicket = 0 AND runs > 0
       GROUP BY outcome ORDER BY c DESC LIMIT 1`
    ).get(matchId);
    if (!row) return null;
    return {
      label: 'top scoring shot',
      data: {
        statement: `The most frequent scoring shot is ${row.outcome} run${row.outcome === '1' ? '' : 's'}, hit ${row.c} times.`,
        outcome: row.outcome,
        count: row.c
      }
    };
  }

  if (/\bsix(es)?\b/.test(q)) {
    const row = db.prepare(
      "SELECT COUNT(*) as c FROM balls WHERE match_id = ? AND outcome = '6'"
    ).get(matchId);
    return {
      label: 'sixes',
      data: {
        statement: `${row.c} sixes have been hit.`,
        sixes: row.c
      }
    };
  }

  if (/\bfour(s)?\b/.test(q)) {
    const row = db.prepare(
      "SELECT COUNT(*) as c FROM balls WHERE match_id = ? AND outcome = '4'"
    ).get(matchId);
    return {
      label: 'fours',
      data: {
        statement: `${row.c} fours have been hit.`,
        fours: row.c
      }
    };
  }

  if (/\bwicket(s)?\b|\bhow many out\b/.test(q)) {
    const row = db.prepare(
      'SELECT COUNT(*) as w FROM balls WHERE match_id = ? AND is_wicket = 1'
    ).get(matchId);
    return {
      label: 'wickets',
      data: {
        statement: `There have been ${row.w} wickets.`,
        wickets: row.w
      }
    };
  }

  if (/\btotal\b|\bscore\b|\bhow many runs\b/.test(q)) {
    const row = db.prepare(
      `SELECT COALESCE(SUM(runs + extra), 0) as runs,
              COALESCE(SUM(is_wicket), 0) as wickets
       FROM balls WHERE match_id = ?`
    ).get(matchId);
    return {
      label: 'total score',
      data: {
        statement: `Total score is ${row.runs}/${row.wickets}.`,
        runs: row.runs,
        wickets: row.wickets
      }
    };
  }

  if (/\blast ball\b|\bcurrent over\b/.test(q)) {
    const row = db.prepare(
      'SELECT innings, over, ball_in_over, outcome, runs FROM balls WHERE match_id = ? ORDER BY seq DESC LIMIT 1'
    ).get(matchId);
    if (!row) return null;
    return {
      label: 'latest ball',
      data: {
        statement: `Latest ball: innings ${row.innings}, over ${row.over}.${row.ball_in_over}, outcome ${row.outcome}, ${row.runs} run${row.runs === 1 ? '' : 's'}.`,
        innings: row.innings,
        over: row.over,
        ball_in_over: row.ball_in_over,
        outcome: row.outcome,
        runs: row.runs
      }
    };
  }

  return null;
}

async function answerQuestion(matchId, question) {
  const result = queryMatch(matchId, question);
  if (!result) return REFUSAL;

  if (result.data && result.data.statement) {
    return result.data.statement;
  }

  const prompt =
    `Match data (${result.label}): ${JSON.stringify(result.data)}. ` +
    `Question: "${question}". ` +
    `Answer using ONLY the data above. Do not invent any numbers or names. ` +
    `If the data doesn't answer the question, say you cannot answer.`;

  const llm = await callLLM(
    'You are a cricket stats assistant. Use only the provided data. Never fabricate numbers.',
    prompt,
    60
  );

  if (!llm) {
    return `According to stored data: ${result.label} — ${JSON.stringify(result.data)}`;
  }
  return llm;
}

module.exports = { answerQuestion, queryMatch, REFUSAL };