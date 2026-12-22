/*
 * Contract tests for Krikbuzz Live backend.
 * Run: node tests/contract.test.js
 * Requires server at http://localhost:4000
 */
const BASE = 'http://localhost:4000';
let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log('  PASS:', name);
    passed++;
  } catch (err) {
    console.log('  FAIL:', name, '—', err.message);
    failed++;
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'assertion failed');
}

async function req(path, options = {}) {
  const res = await fetch(BASE + path, options);
  let data = null;
  try { data = await res.json(); } catch {}
  return { status: res.status, data };
}

(async () => {
  console.log('\n=== Contract tests ===');

  const email = 'contract_' + Date.now() + '@test.com';
  let token = '';

  await test('GET /api/health returns status ok', async () => {
    const { status, data } = await req('/api/health');
    assert(status === 200, 'expected 200, got ' + status);
    assert(data.status === 'ok', 'expected {status:"ok"}');
  });

  await test('POST /api/auth/signup returns token + user', async () => {
    const { status, data } = await req('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'secret123', name: 'Contract Tester' })
    });
    assert(status === 201, 'expected 201, got ' + status);
    assert(typeof data.token === 'string', 'missing token');
    assert(data.user && data.user.role === 'fan', 'expected role fan');
    token = data.token;
  });

  await test('Duplicate signup returns 409', async () => {
    const { status } = await req('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'secret123', name: 'Contract Tester' })
    });
    assert(status === 409, 'expected 409, got ' + status);
  });

  await test('POST /api/auth/login returns token', async () => {
    const { status, data } = await req('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'secret123' })
    });
    assert(status === 200, 'expected 200, got ' + status);
    assert(typeof data.token === 'string', 'missing token');
  });

  await test('Login with wrong password returns 401', async () => {
    const { status } = await req('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'wrong' })
    });
    assert(status === 401, 'expected 401, got ' + status);
  });

  await test('GET /api/matches includes demo', async () => {
    const { status, data } = await req('/api/matches');
    assert(status === 200, 'expected 200');
    assert(data.matches.some(m => m.id === 'demo'), 'missing demo match');
  });

  await test('GET /api/matches/demo/balls returns increasing seq', async () => {
    const { status, data } = await req('/api/matches/demo/balls?since=0');
    assert(status === 200, 'expected 200');
    assert(Array.isArray(data.balls), 'balls not array');
    for (let i = 1; i < data.balls.length; i++) {
      assert(data.balls[i].seq > data.balls[i - 1].seq, 'seq not increasing at index ' + i);
    }
  });

  await test('Fan token on /simulate returns 403', async () => {
    const { status } = await req('/api/matches/demo/simulate', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token }
    });
    assert(status === 403, 'expected 403, got ' + status);
  });

  await test('Predictions — invalid bucket returns 400', async () => {
    const { status } = await req('/api/matches/demo/predictions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ innings: 1, over: 999, bucket: 'bogus' })
    });
    assert(status === 400, 'expected 400, got ' + status);
  });

  await test('Predictions — past over returns 409', async () => {
    const { status } = await req('/api/matches/demo/predictions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ innings: 1, over: 0, bucket: '6-10' })
    });
    assert(status === 409, 'expected 409, got ' + status);
  });

  await test('Leaderboard returns array', async () => {
    const { status, data } = await req('/api/matches/demo/leaderboard');
    assert(status === 200, 'expected 200');
    assert(Array.isArray(data.leaderboard), 'leaderboard not array');
  });

  await test('Chat — empty text returns 400', async () => {
    const { status } = await req('/api/matches/demo/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ text: '' })
    });
    assert(status === 400, 'expected 400, got ' + status);
  });

  await test('Chat — GET returns messages array', async () => {
    const { status, data } = await req('/api/matches/demo/chat');
    assert(status === 200, 'expected 200');
    assert(Array.isArray(data.messages), 'messages not array');
  });

  await test('Ask — missing question returns 400', async () => {
    const { status } = await req('/api/matches/demo/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({})
    });
    assert(status === 400, 'expected 400, got ' + status);
  });

  await test('Ask — total score is grounded', async () => {
    const { status, data } = await req('/api/matches/demo/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ question: 'what is the total score?' })
    });
    assert(status === 200, 'expected 200');
    assert(typeof data.answer === 'string' && data.answer.length > 0, 'empty answer');
    assert(/Total score is \d+\/\d+/.test(data.answer), 'answer format wrong: ' + data.answer);
  });

  await test('Ask — unanswerable returns refusal', async () => {
    const { status, data } = await req('/api/matches/demo/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ question: 'who will win this match?' })
    });
    assert(status === 200, 'expected 200');
    assert(data.answer.includes('only answer'), 'expected refusal, got: ' + data.answer);
  });

  console.log(`\nResult: ${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
})();