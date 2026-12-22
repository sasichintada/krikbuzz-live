const WebSocket = require('ws');

const N = 50;
const received = new Map();
const ballSentAt = new Map();

for (let i = 0; i < N; i++) {
  const ws = new WebSocket(`ws://localhost:4000/ws?matchId=demo&since=999999`);
  ws.on('message', (data) => {
    const msg = JSON.parse(data.toString());
    if (msg.type === 'ball') {
      if (!ballSentAt.has(msg.seq)) ballSentAt.set(msg.seq, Date.now());
      const rec = received.get(i) || [];
      rec.push({ seq: msg.seq, at: Date.now() });
      received.set(i, rec);
    }
  });
  ws.on('error', () => {});
}

setTimeout(() => {
  console.log(`\n=== LOAD TEST RESULTS (${N} clients) ===`);
  const seqs = [...ballSentAt.keys()].sort((a, b) => a - b);
  let maxSpread = 0;
  for (const seq of seqs) {
    const firstAt = ballSentAt.get(seq);
    const lastArrival = Math.max(
      ...Array.from({ length: N }, (_, i) => {
        const rec = (received.get(i) || []).find(r => r.seq === seq);
        return rec ? rec.at : firstAt;
      })
    );
    const spread = lastArrival - firstAt;
    if (spread > maxSpread) maxSpread = spread;
    console.log(`seq=${seq}: spread across ${N} clients = ${spread}ms`);
  }
  console.log(`\nMax spread: ${maxSpread}ms (requirement: <1000ms)`);
  console.log(maxSpread < 1000 ? 'PASS' : 'FAIL');
  process.exit(0);
}, 10000);