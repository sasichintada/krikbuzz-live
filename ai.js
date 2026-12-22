const GROQ_API_KEY = process.env.GROQ_API_KEY || '';
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = 'openai/gpt-oss-120b';

async function callLLM(systemPrompt, userPrompt, maxTokens = 60) {
  if (!GROQ_API_KEY) {
    return null;
  }
  try {
    const res = await fetch(GROQ_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${GROQ_API_KEY}`
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ],
        max_tokens: maxTokens,
        temperature: 0.7
      })
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.error('Groq error:', res.status, errText.slice(0, 200));
      return null;
    }
    const data = await res.json();
    return data.choices?.[0]?.message?.content?.trim() || null;
  } catch (e) {
    console.error('LLM call failed:', e.message);
    return null;
  }
}

// Returns true if the message is abusive.
// Local regex is a backstop so blatant abuse is blocked even if the LLM is down.
async function isAbusive(text) {
  const banned = /\b(idiot|stupid|hate you|shut up|kill|fuck|shit|bastard|asshole|moron|dumb)\b/i;
  if (banned.test(text)) return true;

  const result = await callLLM(
    'You are a moderation classifier. Reply with exactly one word: ABUSIVE or OK. Block insults, slurs, threats, harassment. Allow normal cricket chat and mild frustration.',
    `Message: "${text}"`,
    5
  );
  if (!result) return false; // fail open when LLM unavailable
  return result.toUpperCase().includes('ABUSIVE');
}

// One line of commentary from ball data only. Falls back to a deterministic line.
async function generateCommentary(ball) {
  const fallback =
    `Over ${ball.over}.${ball.ball_in_over}: ` +
    (ball.is_wicket
      ? 'Wicket!'
      : ball.outcome === 'nb'
        ? 'No ball called.'
        : ball.outcome === 'wd'
          ? 'Wide called.'
          : `${ball.runs} run${ball.runs === 1 ? '' : 's'}.`);

  const notable = ball.is_wicket || ball.runs >= 4;
  if (!notable) return fallback;

  const prompt =
    `Cricket delivery data: over ${ball.over}.${ball.ball_in_over}, ` +
    `outcome "${ball.outcome}", runs ${ball.runs}, ` +
    `wicket ${ball.is_wicket ? 'yes' : 'no'}. ` +
    `Write ONE short commentary line (max 12 words). Do not invent player names or scores.`;

  const line = await callLLM(
    'You are a cricket commentator. Use only the data given. Never invent names or numbers.',
    prompt,
    30
  );
  return line || fallback;
}
async function generateInningsSummary(matchId, innings) {
  const db = require('./db');
  const balls = db.prepare(
    'SELECT * FROM balls WHERE match_id = ? AND innings = ?'
  ).all(matchId, innings);
  if (balls.length === 0) return null;

  const runs = balls.reduce((s, b) => s + b.runs + b.extra, 0);
  const wickets = balls.filter(b => b.is_wicket).length;
  const sixes = balls.filter(b => b.outcome === '6').length;
  const fours = balls.filter(b => b.outcome === '4').length;
  const legal = balls.filter(b => b.is_legal).length;
  const overs = Math.floor(legal / 6) + '.' + (legal % 6);

  const summary = { innings, runs, wickets, overs, sixes, fours };

  const llm = await callLLM(
    'You are a cricket analyst. Use only the data given. Produce exactly 3 short highlight bullets.',
    `Innings ${innings} data: ${JSON.stringify(summary)}. Give 3 highlights.`,
    120
  );

  return {
    ...summary,
    highlights: llm || [
      `Innings ${innings}: ${runs}/${wickets} in ${overs} overs.`,
      `Hit ${fours} fours and ${sixes} sixes.`,
      `Played ${legal} legal balls.`
    ]
  };
}

module.exports = { callLLM, isAbusive, generateCommentary, generateInningsSummary };
