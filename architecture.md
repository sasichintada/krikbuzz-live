# Krikbuzz Live — System Architecture

## 1. Overview

Krikbuzz Live follows a single-process client-server architecture. The frontend communicates with the Node.js backend through REST APIs and WebSockets.

The system supports real-time cricket updates, fan predictions, leaderboards, chat, AI-assisted features, and offline scorecard access.

## 2. Architecture Diagram

```text
                   ┌──────────────────────────┐
                   │       Web Browser        │
                   │                          │
                   │  HTML / CSS / JavaScript │
                   │  Scoreboard              │
                   │  Predictions             │
                   │  Leaderboard             │
                   │  Fan Chat                │
                   │  Ask the Match           │
                   └────────────┬─────────────┘
                                │
                    REST API + WebSocket
                                │
                   ┌────────────▼─────────────┐
                   │       Node.js Server     │
                   │                          │
                   │       Express 5          │
                   │       WebSocket (ws)     │
                   └────────────┬─────────────┘
                                │
           ┌────────────────────┼────────────────────┐
           │                    │                    │
  ┌────────▼────────┐  ┌────────▼────────┐  ┌────────▼────────┐
  │ Authentication  │  │ Match Simulator │  │ Predictions     │
  │ JWT + bcrypt    │  │ Ball generation │  │ Scoring         │
  └─────────────────┘  └─────────────────┘  └─────────────────┘
           │                    │                    │
           └────────────────────┼────────────────────┘
                                │
                     ┌──────────▼──────────┐
                     │       SQLite       │
                     │                    │
                     │ Users              │
                     │ Matches            │
                     │ Balls              │
                     │ Predictions        │
                     │ Chat Messages      │
                     └────────────────────┘
                                │
                     ┌──────────▼──────────┐
                     │      AI Layer       │
                     │                    │
                     │ Groq Commentary    │
                     │ Chat Moderation    │
                     │ Innings Summary    │
                     │ SQL-first Ask      │
                     └────────────────────┘
```

## 3. Technology Components

| Component | Technology | Responsibility |
|---|---|---|
| Frontend | HTML, CSS, JavaScript | User interface |
| HTTP Server | Express 5 | REST API handling |
| Real-time Server | ws | Live event broadcasting |
| Database | SQLite | Persistent application data |
| Authentication | JWT, bcryptjs | User authentication |
| AI Services | Groq | Commentary and moderation |
| Simulator | Node.js | Automatic ball generation |
| PWA | Service Worker | Offline functionality |

## 4. Database Design

### Users

Stores user information and authentication details.

```sql
users (
  id,
  email UNIQUE,
  password_hash,
  name,
  role
)
```

### Matches

Stores cricket match information.

```sql
matches (
  id PRIMARY KEY,
  name,
  status
)
```

### Balls

Stores individual ball events.

```sql
balls (
  id,
  match_id,
  seq,
  innings,
  over,
  ball_in_over,
  runs,
  extra,
  is_wicket,
  is_legal,
  outcome,
  commentary,
  created_at,
  UNIQUE(match_id, seq)
)
```

### Predictions

Stores user predictions and scores.

```sql
predictions (
  id,
  match_id,
  user_id,
  innings,
  over,
  bucket,
  points,
  scored,
  UNIQUE(match_id, user_id, innings, over)
)
```

### Chat Messages

Stores fan messages.

```sql
chat_messages (
  id,
  match_id,
  user_id,
  text,
  created_at
)
```

## 5. Important Design Decisions

### 5.1 Replay-before-live mechanism

When a client reconnects, it sends its last received sequence number.

The server:

1. Reads the last sequence number.
2. Queries all balls with a higher sequence number.
3. Sends missed events in ascending order.
4. Adds the connection to the live broadcast group.

This approach avoids a replay-to-live subscription gap within the current single-process implementation.

### 5.2 SQL-first question answering

The Ask the Match module uses SQL queries to retrieve match statistics.

The application:

1. Receives a user question.
2. Identifies supported question patterns.
3. Retrieves the relevant data from SQLite.
4. Generates a grounded response from the retrieved values.
5. Returns a refusal for unsupported questions.

This reduces the possibility of fabricated numerical answers.

### 5.3 Asynchronous AI commentary

AI commentary is generated asynchronously for notable deliveries such as wickets and boundaries.

For other deliveries, deterministic commentary is used.

The WebSocket broadcast process does not wait for the AI response.

### 5.4 Database selection

SQLite with WAL mode was selected to simplify deployment and support the current single-process architecture.

For larger workloads, PostgreSQL can be considered to support greater write concurrency.

### 5.5 Chat rate limiting

An in-memory sliding-window rate limiter restricts each user to five messages within ten seconds.

For multi-instance deployment, a shared Redis-based rate limiter would be more appropriate.

## 6. Realtime Data Flow

```text
Ball Simulator
      |
      v
Generate Ball Event
      |
      v
Save Event in SQLite
      |
      v
Assign Sequence Number
      |
      v
Broadcast through WebSocket
      |
      v
Connected Browser Clients
      |
      v
Update Live Scoreboard
```

## 7. Scalability Considerations

The current implementation uses a single Node.js process.

Potential bottlenecks at larger audience sizes include:

1. WebSocket connection and broadcast capacity.
2. Slow-client message queues and memory usage.
3. SQLite write contention.
4. AI API rate limits.

### Proposed improvements

| Bottleneck | Proposed Solution |
|---|---|
| WebSocket scaling | Redis Pub/Sub and multiple gateways |
| Slow clients | Backpressure management and resynchronization |
| Database writes | PostgreSQL |
| AI request limits | Caching and paid API capacity |

These improvements are proposed future enhancements, not currently implemented features.

## 8. Progressive Web App

The application uses a Service Worker to cache the app shell and support offline scorecard access.

- Static assets are cached.
- Ball history uses network-first retrieval with cache fallback.
- Authentication and interactive operations require network access.
- Reconnection uses the last stored sequence number to retrieve missed events.

## 9. Voice Interaction

The browser Web Speech API provides voice input for Ask the Match.

The recognized speech is inserted into the question input and processed through the same SQL-first question-answering flow.

## 10. Conclusion

Krikbuzz Live combines real-time communication, persistent match data, prediction scoring, fan interaction, and grounded AI features in a lightweight application architecture.

The design prioritizes reliable event delivery, non-blocking live updates, and straightforward deployment while identifying practical improvements for future scalability.
