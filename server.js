const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const http = require('http');
const { WebSocketServer } = require('ws');
const db = require('./db');
const { signToken, auth, adminOnly } = require('./auth');
const { startSimulator, setBroadcast } = require('./simulator');
const { isAbusive, generateCommentary } = require('./ai');
const { isValidBucket, isOverLocked, scoreOverIfComplete } = require('./predictions');
const { answerQuestion } = require('./ask');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// ---------- Health ----------

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

// ---------- Auth ----------

app.post('/api/auth/signup', async (req, res) => {
  const { email, password, name } = req.body || {};
  if (!email || !password || !name) {
    return res.status(400).json({ error: 'email, password, name required' });
  }
  try {
    const hash = await bcrypt.hash(password, 10);
    const result = db.prepare(
      'INSERT INTO users (email, password_hash, name) VALUES (?, ?, ?)'
    ).run(email, hash, name);
    const user = { id: result.lastInsertRowid, email, name, role: 'fan' };
    res.status(201).json({ token: signToken(user), user });
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'Email already exists' });
    }
    res.status(500).json({ error: 'Signup failed' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body || {};
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!row || !(await bcrypt.compare(password, row.password_hash))) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  const user = { id: row.id, email: row.email, name: row.name, role: row.role };
  res.json({ token: signToken(user), user });
});

// ---------- Matches ----------

app.get('/api/matches', (req, res) => {
  const matches = db.prepare('SELECT * FROM matches').all();
  res.json({ matches });
});

app.get('/api/matches/:id/balls', (req, res) => {
  const since = parseInt(req.query.since || '0', 10);
  const balls = db.prepare(
    'SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC'
  ).all(req.params.id, since);
  res.json({ balls });
});

app.post('/api/matches/:id/simulate', auth, adminOnly, (req, res) => {
  res.json({ ok: true, message: 'Simulator is always running for demo match' });
});

// ---------- Predictions ----------

app.post('/api/matches/:id/predictions', auth, (req, res) => {
  const { innings, over, bucket } = req.body || {};
  const matchId = req.params.id;

  if (!isValidBucket(bucket)) {
    return res.status(400).json({ error: 'bucket must be 0-5, 6-10, or 11+' });
  }

  if (isOverLocked(matchId, innings, over)) {
    return res.status(409).json({ error: 'Over already started — locked' });
  }

  try {
    db.prepare(
      'INSERT INTO predictions (match_id, user_id, innings, over, bucket) VALUES (?, ?, ?, ?, ?)'
    ).run(matchId, req.user.id, innings, over, bucket);
    res.status(201).json({ ok: true });
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'Already predicted for this over' });
    }
    res.status(500).json({ error: 'Prediction failed' });
  }
});

app.get('/api/matches/:id/leaderboard', (req, res) => {
  const rows = db.prepare(`
    SELECT u.id, u.name, COALESCE(SUM(p.points), 0) as total
    FROM predictions p
    JOIN users u ON u.id = p.user_id
    WHERE p.match_id = ?
    GROUP BY p.user_id
    ORDER BY total DESC
    LIMIT 100
  `).all(req.params.id);
  res.json({ leaderboard: rows });
});

// ---------- Chat ----------

const chatRate = new Map();

app.post('/api/matches/:id/chat', auth, async (req, res) => {
  const { text } = req.body || {};
  if (!text || typeof text !== 'string' || !text.trim()) {
    return res.status(400).json({ error: 'text required' });
  }

  const now = Date.now();
  const times = (chatRate.get(req.user.id) || []).filter(t => now - t < 10000);
  if (times.length >= 5) {
    return res.status(429).json({ error: 'Rate limit: 5 messages per 10 seconds' });
  }
  times.push(now);
  chatRate.set(req.user.id, times);

  const abusive = await isAbusive(text);
  if (abusive) {
    return res.status(422).json({ error: 'Message blocked by moderation' });
  }

  const result = db.prepare(
    'INSERT INTO chat_messages (match_id, user_id, text) VALUES (?, ?, ?)'
  ).run(req.params.id, req.user.id, text);

  broadcastChat(req.params.id, {
    id: result.lastInsertRowid,
    user_id: req.user.id,
    name: req.user.name,
    text,
    created_at: new Date().toISOString()
  });

  res.status(201).json({
    ok: true,
    id: result.lastInsertRowid,
    user: { id: req.user.id, name: req.user.name },
    text
  });
});

app.get('/api/matches/:id/chat', (req, res) => {
  const messages = db.prepare(`
    SELECT c.id, c.text, c.created_at, u.id as user_id, u.name
    FROM chat_messages c JOIN users u ON u.id = c.user_id
    WHERE c.match_id = ?
    ORDER BY c.id DESC LIMIT 100
  `).all(req.params.id);
  res.json({ messages: messages.reverse() });
});

// ---------- Ask the match ----------

app.post('/api/matches/:id/ask', auth, async (req, res) => {
  const { question } = req.body || {};
  if (!question || typeof question !== 'string') {
    return res.status(400).json({ error: 'question required' });
  }
  try {
    const answer = await answerQuestion(req.params.id, question);
    res.json({ answer });
  } catch (e) {
    res.status(500).json({ error: 'Ask failed' });
  }
});

// ---------- HTTP server + WebSocket ----------

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });
const clients = new Map(); // matchId -> Set<WebSocket>

function broadcastBall(ball) {
  scoreOverIfComplete(ball.match_id, ball.innings, ball.over);

  const set = clients.get(ball.match_id);
  if (set) {
    const msg = JSON.stringify({ type: 'ball', ...ball });
    for (const ws of set) {
      if (ws.readyState === 1) ws.send(msg);
    }
  }

  generateCommentary(ball)
    .then(line => {
      db.prepare('UPDATE balls SET commentary = ? WHERE match_id = ? AND seq = ?')
        .run(line, ball.match_id, ball.seq);
    })
    .catch(() => {});
}

function broadcastChat(matchId, message) {
  const set = clients.get(matchId);
  if (!set) return;
  const msg = JSON.stringify({ type: 'chat', ...message });
  for (const ws of set) {
    if (ws.readyState === 1) ws.send(msg);
  }
}

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname !== '/ws') {
    socket.destroy();
    return;
  }

  const matchId = url.searchParams.get('matchId') || 'demo';
  const since = parseInt(url.searchParams.get('since') || '0', 10);

  wss.handleUpgrade(req, socket, head, (ws) => {
    // STEP 1: Replay missed balls from DB, in seq order
    const missed = db.prepare(
      'SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC'
    ).all(matchId, since);

    for (const b of missed) {
      ws.send(JSON.stringify({ type: 'ball', ...b }));
    }

    // STEP 2: Only AFTER replay, add to the live broadcast set
    if (!clients.has(matchId)) clients.set(matchId, new Set());
    clients.get(matchId).add(ws);

    ws.on('close', () => {
      clients.get(matchId)?.delete(ws);
    });

    ws.on('error', () => {
      clients.get(matchId)?.delete(ws);
    });
  });
});

setBroadcast(broadcastBall);

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`Krikbuzz API + WS on http://localhost:${PORT}`);
  startSimulator();
});