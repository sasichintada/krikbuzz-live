const WebSocket = require('ws');

const matchId = process.argv[2] || 'demo';
const since = process.argv[3] || '0';

const ws = new WebSocket(`ws://localhost:4000/ws?matchId=${matchId}&since=${since}`);

let count = 0;
let lastSeq = parseInt(since, 10);

ws.on('open', () => {
  console.log(`Connected. matchId=${matchId} since=${since}`);
});

ws.on('message', (data) => {
  const msg = JSON.parse(data.toString());
  if (msg.type === 'ball') {
    count++;
    const gap = msg.seq - lastSeq;
    lastSeq = msg.seq;
    console.log(
      `#${count} seq=${msg.seq} ${msg.over}.${msg.ball_in_over} outcome=${msg.outcome} ` +
      `runs=${msg.runs} wicket=${msg.is_wicket} legal=${msg.is_legal} ` +
      (gap > 1 ? `GAP of ${gap - 1}` : '')
    );
  }
});

ws.on('close', () => console.log('Closed'));
ws.on('error', (e) => console.error('Error:', e.message));

setTimeout(() => { ws.close(); process.exit(0); }, 15000);