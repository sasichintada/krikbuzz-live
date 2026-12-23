# Krikbuzz Live — Real-Time Cricket Match Centre with AI

A mobile-first, real-time cricket match centre featuring WebSocket live score updates, deterministic reconnect replay, over-locked predictions, live leaderboards, real-time fan chat with rate limiting and AI moderation, grounded Ask the Match Q&A, and an always-running ball simulator.

- **Live Demo:** https://krikbuzz-live-z7x7.onrender.com
- **GitHub Repository:** https://github.com/sasichintada/krikbuzz-live

## Technology Stack

| Layer | Technology |
|---|---|
| Backend | Node.js, Express 5 |
| Real-time communication | WebSocket (`ws`) |
| Database | SQLite, better-sqlite3, WAL |
| Authentication | bcryptjs, JWT |
| AI Integration | Groq API |
| Frontend | HTML, CSS, Vanilla JavaScript |
| PWA | Service Worker, Web App Manifest |
| Voice | Browser Web Speech API |
| Notifications | Browser Notification API |

## Features

### 1. Authentication and User Roles
- Secure registration and login using bcrypt password hashing.
- JWT-based authentication.
- Separate Fan and Admin roles.
- Protected admin-only endpoints.

### 2. Live Cricket Match Updates
- Automatic ball simulation every 3 seconds.
- Real-time updates through WebSockets.
- Sequential ball numbering.
- Legal-ball-only over calculation.
- Automatic innings rollover.

### 3. Reconnect and Replay
- Stores the last received ball sequence in localStorage.
- Reconnects using the `since` sequence parameter.
- Server replays missed balls in ascending sequence order before enabling live broadcasts.
- Prevents gaps between historical replay and live updates.

### 4. Match Predictions and Leaderboard
- Fans predict runs in three buckets: 0–5, 6–10, and 11+.
- One prediction per user per over.
- Predictions lock when the over begins.
- Scoring: 10 points for an exact prediction and 3 points for an adjacent prediction.
- Live leaderboard updates.

### 5. Real-Time Fan Chat
- WebSocket-based chat.
- Maximum of 5 messages per user within 10 seconds.
- Rate limiting returns HTTP 429.
- AI-based moderation with a regex fallback.
- Rejected abusive messages return HTTP 422.

### 6. AI Features
- AI-generated commentary for notable deliveries.
- Deterministic commentary fallback when AI is unavailable.
- SQL-first Ask the Match question answering.
- Refuses questions that cannot be answered from available match data.
- Three-highlight innings summaries.

### 7. Progressive Web App
- Installable application.
- Offline scorecard caching.
- Offline connectivity indicator.
- Browser wicket notifications.
- Voice-enabled Ask the Match.

## Getting Started

### Prerequisites
- Node.js
- npm
- Git
- Groq API key (optional)

### Installation

```bash
git clone https://github.com/sasichintada/krikbuzz-live.git
cd krikbuzz-live
npm install
```

Create your environment file:

```bash
cp .env.example .env
```

Configure the following environment variables:

| Variable | Description |
|---|---|
| `JWT_SECRET` | Secret used for signing JWT tokens |
| `PORT` | Server port (default: 4000) |
| `ADMIN_EMAIL` | Admin account email |
| `ADMIN_PASSWORD` | Admin account password |
| `GROQ_API_KEY` | Groq API key for AI features |

Start the application:

```bash
node --env-file=.env server.js
```

Open:

`http://localhost:4000`

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Health check |
| POST | `/api/auth/signup` | User registration |
| POST | `/api/auth/login` | User login |
| GET | `/api/matches` | Retrieve matches |
| GET | `/api/matches/:id/balls` | Retrieve ball history |
| WS | `/ws?matchId=:id&since=:seq` | Real-time match updates and replay |
| POST | `/api/matches/:id/predictions` | Submit prediction |
| GET | `/api/matches/:id/leaderboard` | Retrieve leaderboard |
| POST | `/api/matches/:id/chat` | Send chat message |
| GET | `/api/matches/:id/chat` | Retrieve chat messages |
| POST | `/api/matches/:id/ask` | Ask match-related questions |
| POST | `/api/matches/:id/simulate` | Admin-only simulation endpoint |

## Testing

Run tests using:

```bash
npm test
```

Test files:

- `tests/unit.test.js` — Unit tests for prediction buckets and over-locking.
- `tests/contract.test.js` — HTTP API contract tests.
- `test-ws.js` — WebSocket replay verification.
- `test-load.js` — 50-client WebSocket load test.

## Performance and Verification

- WebSocket load test with 50 concurrent clients.
- Observed maximum update spread of approximately 123 ms on the live deployment.
- Replay-before-live mechanism verified for reconnecting clients.
- Prediction scoring and over-locking tested.
- Chat rate limiting and moderation tested.

These are observed project test results, not guaranteed production capacity.

## Project Structure

```text
krikbuzz-live/
├── server.js
├── simulator.js
├── db.js
├── auth.js
├── ai.js
├── ask.js
├── predictions.js
├── public/
├── tests/
├── test-ws.js
├── test-load.js
├── make-icons.js
├── .env.example
├── .gitignore
├── README.md
└── ARCHITECTURE.md
```

## Architecture Highlights

**Replay-before-live:** The server retrieves all missed balls using the client's last sequence number, sends them in order, and then subscribes the client to live updates.

**SQL-first AI:** Match-related numerical answers are calculated directly from SQLite. The application returns grounded answers rather than allowing an LLM to invent match statistics.

**Non-blocking commentary:** AI commentary runs asynchronously, with deterministic fallbacks to ensure the live feed is not blocked by AI response times.

**Scalability:** The current implementation uses a single Node.js process and SQLite. Redis Pub/Sub, stateless WebSocket gateways, and PostgreSQL are potential next steps for larger deployments.

## Future Improvements

- Redis Pub/Sub for multi-instance WebSocket scaling.
- Slow-client backpressure handling and automatic resynchronization.
- PostgreSQL for higher database write throughput.
- Improved AI commentary and match insights.
- Expanded load testing for larger concurrent audiences.

## License

This project is developed as a software engineering project. Contact the repository owner for reuse and distribution permissions.
