/* Krikbuzz Live — frontend app (notifications + PWA + voice Ask) */

const API_BASE = '';
const MATCH_ID = 'demo';
const LS_TOKEN = 'kb_token';
const LS_USER = 'kb_user';
const LS_LAST_SEQ = 'kb_lastSeq';

let allBalls = [];
let lastSeq = parseInt(localStorage.getItem(LS_LAST_SEQ) || '0', 10) || 0;
let ws = null;
let wsReconnectTimer = null;
let chatMessages = [];
let selectedBucket = null;
let authMode = 'login';

const $ = (id) => document.getElementById(id);

const els = {
  loginBtn: $('loginBtn'),
  livePill: $('livePill'),
  wsPill: $('wsPill'),
  wsPillText: $('wsPillText'),
  notifBtn: $('notifBtn'),
  homeMatchState: $('homeMatchState'),
  homeScore: $('homeScore'),
  homeScoreRuns: $('homeScoreRuns'),
  homeScoreOvers: $('homeScoreOvers'),
  homeScoreCrr: $('homeScoreCrr'),
  homeScoreWkts: $('homeScoreWkts'),
  homeScoreInnings: $('homeScoreInnings'),
  homeLastBalls: $('homeLastBalls'),
  homeTopPlayersState: $('homeTopPlayersState'),
  homeTopPlayers: $('homeTopPlayers'),
  liveState: $('liveState'),
  liveScoreboard: $('liveScoreboard'),
  liveRuns: $('liveRuns'),
  liveOvers: $('liveOvers'),
  liveCrr: $('liveCrr'),
  liveWkts: $('liveWkts'),
  liveInningsTag: $('liveInningsTag'),
  feedState: $('feedState'),
  feed: $('feed'),
  predGate: $('predGate'),
  predForm: $('predForm'),
  predOverNum: $('predOverNum'),
  bucketRow: $('bucketRow'),
  predSubmit: $('predSubmit'),
  predMsg: $('predMsg'),
  predBoardState: $('predBoardState'),
  predBoard: $('predBoard'),
  lbState: $('lbState'),
  lbList: $('lbList'),
  lbEmpty: $('lbEmpty'),
  chatGate: $('chatGate'),
  chatList: $('chatList'),
  chatState: $('chatState'),
  chatForm: $('chatForm'),
  chatInput: $('chatInput'),
  chatMsg: $('chatMsg'),
  askGate: $('askGate'),
  askForm: $('askForm'),
  askInput: $('askInput'),
  askBtn: $('askBtn'),
  askAnswer: $('askAnswer'),
  askState: $('askState'),
  askMsg: $('askMsg'),
  askChips: $('askChips'),
  voiceBtn: $('voiceBtn'),
  voiceMsg: $('voiceMsg'),
  authForm: $('authForm'),
  authEmail: $('authEmail'),
  authPassword: $('authPassword'),
  authName: $('authName'),
  authNameField: $('authNameField'),
  loginSubmit: $('loginSubmit'),
  signupToggle: $('signupToggle'),
  authMsg: $('authMsg'),
};

function getToken() { return localStorage.getItem(LS_TOKEN) || ''; }
function getUser() {
  try { return JSON.parse(localStorage.getItem(LS_USER) || 'null'); }
  catch { return null; }
}
function isLoggedIn() { return !!getToken(); }

async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  const token = getToken();
  if (token) headers['Authorization'] = 'Bearer ' + token;
  const res = await fetch(API_BASE + path, { ...options, headers });
  let data = null;
  try { data = await res.json(); } catch {}
  if (!res.ok) {
    const err = new Error((data && data.error) || 'Request failed (' + res.status + ')');
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function fmtTime(iso) {
  const d = iso ? new Date(iso) : new Date();
  if (isNaN(d)) return '';
  return d.toTimeString().slice(0, 8);
}

function setMsg(el, text, kind) {
  if (!el) return;
  el.textContent = text || '';
  el.classList.remove('ok', 'err');
  if (text && kind) el.classList.add(kind);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function computeScore(balls) {
  let runs = 0, wickets = 0, legal = 0;
  let innings = balls.length ? balls[balls.length - 1].innings : null;
  let lastBall = null;
  for (const b of balls) {
    runs += Number(b.runs || 0) + Number(b.extra || 0);
    if (b.is_wicket === 1) wickets += 1;
    if (b.is_legal === 1) legal += 1;
    lastBall = b;
  }
  const overs = Math.floor(legal / 6) + '.' + (legal % 6);
  const crr = legal > 0 ? (runs / (legal / 6)).toFixed(2) : '–';
  return { runs, wickets, overs, crr, innings, lastBall };
}

function ballBadgeInfo(b) {
  if (b.is_wicket === 1) return { text: 'W', cls: 'f-wicket', circle: 'b-wicket' };
  const outcome = (b.outcome || '').toString().toLowerCase();
  if (outcome === 'nb' || outcome === 'wd') return { text: outcome, cls: 'f-extra', circle: 'b-extra' };
  const runs = Number(b.runs || 0);
  if (runs === 4 || runs === 6) return { text: String(runs), cls: 'f-boundary', circle: 'b-boundary' };
  return { text: String(runs), cls: '', circle: '' };
}

function lastBall() { return allBalls.length ? allBalls[allBalls.length - 1] : null; }

/* ---------- Wicket push notifications ---------- */

function requestNotificationPermission() {
  if (!('Notification' in window)) return;
  if (Notification.permission === 'default') {
    Notification.requestPermission()
      .then(() => updateNotifBtn())
      .catch(() => {});
  }
}

function updateNotifBtn() {
  const btn = els.notifBtn;
  if (!btn) return;
  if (!('Notification' in window)) { btn.style.display = 'none'; return; }
  if (Notification.permission === 'granted') {
    btn.textContent = '🔔';
    btn.style.opacity = '1';
    btn.title = 'Wicket notifications enabled';
  } else if (Notification.permission === 'denied') {
    btn.textContent = '🔕';
    btn.style.opacity = '0.5';
    btn.title = 'Notifications blocked in browser';
  } else {
    btn.textContent = '🔔';
    btn.style.opacity = '0.5';
    btn.title = 'Click to enable wicket notifications';
  }
}

function notifyIfWicket(ball) {
  if (!ball || ball.is_wicket !== 1) return;
  if (!('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  const title = 'Wicket!';
  const body = `Over ${ball.over}.${ball.ball_in_over} — ${ball.commentary || 'Wicket falls!'}`;
  try {
    const n = new Notification(title, {
      body,
      icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" fill="%23dc2626"/><text x="50" y="62" text-anchor="middle" font-size="48" fill="white" font-family="sans-serif" font-weight="bold">W</text></svg>',
      tag: 'krikbuzz-wicket-' + ball.seq,
    });
    n.onclick = () => {
      window.focus();
      navigate('live');
      n.close();
    };
  } catch {}
}

/* ---------- Scoreboard + feed ---------- */

function renderScoreboard() {
  const s = computeScore(allBalls);

  els.homeMatchState.hidden = true;
  els.homeScore.hidden = false;
  els.homeScoreRuns.textContent = s.runs + '/' + s.wickets;
  els.homeScoreOvers.textContent = s.overs + ' ov';
  els.homeScoreCrr.textContent = s.crr;
  els.homeScoreWkts.textContent = s.wickets;
  els.homeScoreInnings.textContent = s.innings != null ? s.innings : '–';
  els.homeLastBalls.innerHTML = '';
  for (const b of allBalls.slice(-6).reverse()) {
    const info = ballBadgeInfo(b);
    const dot = document.createElement('span');
    dot.className = 'ball' + (info.circle ? ' ' + info.circle : '');
    dot.textContent = info.text;
    els.homeLastBalls.appendChild(dot);
  }

  els.liveState.hidden = true;
  els.liveScoreboard.hidden = false;
  els.liveRuns.textContent = s.runs + '/' + s.wickets;
  els.liveOvers.textContent = s.overs;
  els.liveCrr.textContent = s.crr;
  els.liveWkts.textContent = s.wickets;
  els.liveInningsTag.textContent = 'Innings ' + (s.innings != null ? s.innings : 1);

  els.feedState.hidden = allBalls.length > 0;
  els.feed.hidden = allBalls.length === 0;

  if (s.lastBall) {
    els.predOverNum.textContent = String((s.lastBall.over || 0) + 1);
  }
}

function renderFeedRow(b) {
  const info = ballBadgeInfo(b);
  const row = document.createElement('div');
  row.className = 'feed-row';

  const badge = document.createElement('div');
  badge.className = 'feed-badge' + (info.cls ? ' ' + info.cls : '');
  badge.textContent = info.text;
  row.appendChild(badge);

  const body = document.createElement('div');
  body.className = 'feed-body';

  const meta = document.createElement('div');
  meta.className = 'feed-meta';
  const overTxt = document.createElement('span');
  overTxt.textContent = b.over + '.' + b.ball_in_over + (b.is_legal === 0 ? ' (' + (b.outcome || 'extra') + ')' : '');
  const time = document.createElement('span');
  time.className = 'feed-time';
  time.textContent = fmtTime(b.created_at);
  meta.appendChild(overTxt);
  meta.appendChild(time);
  body.appendChild(meta);

  const cmt = document.createElement('p');
  cmt.className = 'feed-commentary';
  cmt.textContent = b.commentary || '…';
  body.appendChild(cmt);

  row.appendChild(body);
  return row;
}

function renderFeed() {
  els.feed.innerHTML = '';
  const recent = allBalls.slice(-60).reverse();
  for (const b of recent) els.feed.appendChild(renderFeedRow(b));
  els.feedState.hidden = recent.length > 0;
  els.feed.hidden = recent.length === 0;
}

/* ---------- Leaderboard ---------- */

function renderLeaderboardList(list, stateEl, listEl) {
  if (!list.length) {
    stateEl.textContent = 'No predictions yet.';
    stateEl.classList.remove('error');
    stateEl.hidden = false;
    listEl.hidden = true;
    return;
  }
  stateEl.hidden = true;
  listEl.hidden = false;
  listEl.innerHTML = '';
  list.slice(0, 5).forEach((row, i) => {
    const li = document.createElement('li');
    if (i < 3) li.className = 'rank-' + (i + 1);
    const rank = document.createElement('span');
    rank.className = 'lb-rank';
    rank.textContent = '#' + (i + 1);
    const name = document.createElement('span');
    name.className = 'lb-name';
    name.textContent = row.name || 'Player';
    const pts = document.createElement('span');
    pts.className = 'lb-pts';
    pts.textContent = row.total + ' pts';
    li.appendChild(rank); li.appendChild(name); li.appendChild(pts);
    listEl.appendChild(li);
  });
}

async function loadLeaderboard() {
  try {
    const data = await api('/api/matches/' + MATCH_ID + '/leaderboard');
    const list = (data && data.leaderboard) || [];
    renderLeaderboardList(list, els.lbState, els.lbList);
    renderLeaderboardList(list, els.homeTopPlayersState, els.homeTopPlayers);
    renderLeaderboardList(list, els.predBoardState, els.predBoard);
  } catch (e) {
    const msg = 'Could not load leaderboard.';
    els.lbState.textContent = msg; els.lbState.classList.add('error'); els.lbState.hidden = false;
    els.homeTopPlayersState.textContent = msg;
    els.predBoardState.textContent = msg;
  }
}

/* ---------- Auth ---------- */

function updateAuthUI() {
  const user = getUser();
  if (user && user.name) {
    els.loginBtn.innerHTML = '<span>' + escapeHtml(user.name) + '</span>';
  } else {
    els.loginBtn.textContent = 'Log in';
  }
  const logged = isLoggedIn();
  els.predGate.hidden = logged;
  els.predForm.hidden = !logged;
  els.chatGate.hidden = logged;
  els.chatForm.hidden = !logged;
  els.askGate.hidden = logged;
  els.askForm.hidden = !logged;
}

function setAuthMode(mode) {
  authMode = mode;
  const signup = mode === 'signup';
  els.authNameField.hidden = !signup;
  els.loginSubmit.textContent = signup ? 'Sign up' : 'Log in';
  els.signupToggle.textContent = signup ? 'Log in instead' : 'Sign up';
  setMsg(els.authMsg, '', null);
}

async function handleAuth(e) {
  e.preventDefault();
  setMsg(els.authMsg, '', null);
  const email = els.authEmail.value.trim();
  const password = els.authPassword.value;
  if (!email || !password) {
    setMsg(els.authMsg, 'Please enter email and password.', 'err');
    return;
  }
  const body = { email, password };
  if (authMode === 'signup') body.name = els.authName.value.trim();
  els.loginSubmit.disabled = true;
  try {
    const data = await api('/api/auth/' + authMode, { method: 'POST', body: JSON.stringify(body) });
    if (!data || !data.token || !data.user) throw new Error('Unexpected response from server.');
    localStorage.setItem(LS_TOKEN, data.token);
    localStorage.setItem(LS_USER, JSON.stringify(data.user));
    setAuthMode('login');
    els.authForm.reset();
    updateAuthUI();
    connectWS();
    navigate('home');
  } catch (err) {
    setMsg(els.authMsg, err.message, 'err');
  } finally {
    els.loginSubmit.disabled = false;
  }
}

function handleLoginBtnClick() {
  if (isLoggedIn()) {
    if (confirm('Log out?')) {
      localStorage.removeItem(LS_TOKEN);
      localStorage.removeItem(LS_USER);
      updateAuthUI();
      navigate('home');
    }
    return;
  }
  els.authForm.reset();
  setAuthMode('login');
  navigate('auth');
}

/* ---------- Predictions ---------- */

async function submitPrediction() {
  const lb = lastBall();
  if (!lb) {
    setMsg(els.predMsg, 'No match data yet — try again shortly.', 'err');
    return;
  }
  if (!selectedBucket) {
    setMsg(els.predMsg, 'Pick a run bucket first.', 'err');
    return;
  }
  els.predSubmit.disabled = true;
  try {
    await api('/api/matches/' + MATCH_ID + '/predictions', {
      method: 'POST',
      body: JSON.stringify({ innings: lb.innings, over: lb.over + 1, bucket: selectedBucket }),
    });
    setMsg(els.predMsg, 'Predicted ' + selectedBucket + ' for over ' + (lb.over + 1), 'ok');
  } catch (err) {
    setMsg(els.predMsg, err.message, 'err');
  } finally {
    els.predSubmit.disabled = false;
  }
}

/* ---------- Chat ---------- */

function renderChatMessage(m, prepend) {
  const row = document.createElement('div');
  row.className = 'chat-msg';

  const av = document.createElement('div');
  av.className = 'avatar';
  av.textContent = (m.name || '?').trim().charAt(0).toUpperCase();

  const body = document.createElement('div');
  const name = document.createElement('div');
  name.className = 'chat-name';
  name.textContent = m.name || 'Fan';
  const text = document.createElement('p');
  text.className = 'chat-text';
  text.textContent = m.text || '';
  body.appendChild(name);
  body.appendChild(text);

  row.appendChild(av);
  row.appendChild(body);
  if (prepend && els.chatList.firstChild) {
    els.chatList.insertBefore(row, els.chatList.firstChild);
  } else {
    els.chatList.appendChild(row);
    els.chatList.scrollTop = els.chatList.scrollHeight;
  }
}

async function loadChat() {
  try {
    const data = await api('/api/matches/' + MATCH_ID + '/chat');
    chatMessages = (data && data.messages) || [];
    els.chatState.hidden = chatMessages.length > 0;
    els.chatList.hidden = chatMessages.length === 0;
    els.chatList.innerHTML = '';
    for (const m of chatMessages) renderChatMessage(m, false);
  } catch (e) {
    els.chatState.textContent = 'Could not load chat.';
    els.chatState.classList.add('error');
    els.chatState.hidden = false;
  }
}

async function sendChat(e) {
  e.preventDefault();
  const text = els.chatInput.value.trim();
  if (!text) return;
  if (!isLoggedIn()) {
    setMsg(els.chatMsg, 'Please log in first.', 'err');
    return;
  }
  try {
    await api('/api/matches/' + MATCH_ID + '/chat', {
      method: 'POST',
      body: JSON.stringify({ text }),
    });
    els.chatInput.value = '';
    setMsg(els.chatMsg, '', null);
  } catch (err) {
    setMsg(els.chatMsg, err.message, 'err');
  }
}

/* ---------- Ask AI ---------- */

async function askAI(question) {
  if (!question) return;
  if (!isLoggedIn()) {
    setMsg(els.askMsg, 'Please log in first.', 'err');
    return;
  }
  setMsg(els.askMsg, '', null);
  els.askAnswer.hidden = true;
  els.askState.hidden = false;
  els.askBtn.disabled = true;
  try {
    const data = await api('/api/matches/' + MATCH_ID + '/ask', {
      method: 'POST',
      body: JSON.stringify({ question }),
    });
    els.askState.hidden = true;
    els.askAnswer.textContent = (data && data.answer) || 'No answer received.';
    els.askAnswer.hidden = false;
  } catch (err) {
    els.askState.hidden = true;
    setMsg(els.askMsg, err.message, 'err');
  } finally {
    els.askBtn.disabled = false;
  }
}

/* ---------- Voice Ask (Web Speech API) ---------- */

let recognition = null;
let isListening = false;

function initVoice() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    if (els.voiceBtn) els.voiceBtn.style.display = 'none';
    return;
  }
  recognition = new SpeechRecognition();
  recognition.lang = 'en-IN';
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  recognition.onstart = () => {
    isListening = true;
    if (els.voiceBtn) els.voiceBtn.textContent = '⏹';
    setMsg(els.voiceMsg, 'Listening… speak your question', null);
  };

  recognition.onresult = (event) => {
    const transcript = event.results[0][0].transcript.trim();
    setMsg(els.voiceMsg, 'Heard: "' + transcript + '"', null);
    if (els.askInput) els.askInput.value = transcript;
    askAI(transcript);
  };

  recognition.onerror = (event) => {
    setMsg(els.voiceMsg, 'Voice error: ' + (event.error || 'unknown'), 'err');
  };

  recognition.onend = () => {
    isListening = false;
    if (els.voiceBtn) els.voiceBtn.textContent = '🎤';
  };
}

if (els.voiceBtn) {
  els.voiceBtn.addEventListener('click', () => {
    if (!recognition) {
      initVoice();
      if (!recognition) {
        alert('Voice input is not supported in this browser. Try Chrome or Edge.');
        return;
      }
    }
    if (isListening) {
      recognition.stop();
    } else {
      try { recognition.start(); } catch {}
    }
  });
}

/* ---------- WebSocket ---------- */

function setWsState(state, label) {
  els.wsPill.dataset.state = state;
  els.wsPillText.textContent = label;
  els.livePill.hidden = state !== 'live';
}

function wsUrl() {
  const base = API_BASE !== '' ? API_BASE : window.location.origin;
  const url = base.replace(/^http/, 'ws');
  return url + '/ws?matchId=' + MATCH_ID + '&since=' + lastSeq;
}

function connectWS() {
  if (ws) {
    ws.onclose = null;
    try { ws.close(); } catch {}
    ws = null;
  }
  clearTimeout(wsReconnectTimer);

  try {
    ws = new WebSocket(wsUrl());
  } catch (e) {
    setWsState('offline', 'Offline');
    scheduleReconnect();
    return;
  }

  ws.onopen = () => setWsState('live', 'Live');
  ws.onmessage = (event) => {
    let msg;
    try { msg = JSON.parse(event.data); } catch { return; }
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'ball') {
      const seq = Number(msg.seq || 0);
      allBalls.push(msg);
      if (allBalls.length > 200) allBalls = allBalls.slice(-200);
      if (seq > lastSeq) {
        lastSeq = seq;
        localStorage.setItem(LS_LAST_SEQ, String(lastSeq));
      }
      renderScoreboard();
      renderFeed();
      notifyIfWicket(msg);
    } else if (msg.type === 'chat') {
      chatMessages.push(msg);
      els.chatState.hidden = true;
      els.chatList.hidden = false;
      renderChatMessage(msg, true);
    }
  };
  ws.onclose = () => {
    setWsState('reconnecting', 'Reconnecting');
    scheduleReconnect();
  };
  ws.onerror = () => { try { ws.close(); } catch {} };
}

function scheduleReconnect() {
  clearTimeout(wsReconnectTimer);
  wsReconnectTimer = setTimeout(connectWS, 2000);
}

/* ---------- Navigation ---------- */

const PAGES = ['home', 'live', 'predictions', 'leaderboard', 'fanzone', 'askai', 'auth'];

function navigate(page) {
  if (!PAGES.includes(page)) page = 'home';
  for (const p of PAGES) {
    const el = $('page-' + p);
    if (el) el.hidden = p !== page;
  }
  document.querySelectorAll('[data-nav]').forEach((a) => {
    a.classList.toggle('active', a.dataset.nav === page);
  });
  window.scrollTo({ top: 0 });
  if (page === 'leaderboard') loadLeaderboard();
  if (page === 'fanzone') loadChat();
}

document.addEventListener('click', (e) => {
  const navEl = e.target.closest('[data-nav]');
  if (navEl) {
    e.preventDefault();
    navigate(navEl.dataset.nav);
    return;
  }
  const loginEl = e.target.closest('[data-nav-open-login]');
  if (loginEl) {
    e.preventDefault();
    els.authForm.reset();
    setAuthMode('login');
    navigate('auth');
  }
});

/* ---------- Wire up ---------- */

els.loginBtn.addEventListener('click', handleLoginBtnClick);

if (els.notifBtn) {
  els.notifBtn.addEventListener('click', () => {
    if (!('Notification' in window)) {
      alert('Notifications not supported in this browser.');
      return;
    }
    if (Notification.permission === 'granted') {
      alert('Wicket notifications are already enabled.');
      return;
    }
    Notification.requestPermission().then((perm) => {
      updateNotifBtn();
      if (perm === 'granted') {
        new Notification('Krikbuzz Live', { body: 'Wicket notifications enabled.' });
      } else {
        alert('Notifications blocked. Enable them in browser settings.');
      }
    });
  });
}

els.authForm.addEventListener('submit', handleAuth);
els.signupToggle.addEventListener('click', () => setAuthMode(authMode === 'login' ? 'signup' : 'login'));

els.bucketRow.addEventListener('click', (e) => {
  const btn = e.target.closest('.bucket');
  if (!btn) return;
  selectedBucket = btn.dataset.bucket;
  els.bucketRow.querySelectorAll('.bucket').forEach((b) =>
    b.classList.toggle('selected', b === btn));
  els.predSubmit.disabled = false;
});
els.predSubmit.addEventListener('click', submitPrediction);
els.chatForm.addEventListener('submit', sendChat);
els.askForm.addEventListener('submit', (e) => {
  e.preventDefault();
  askAI(els.askInput.value.trim());
});
els.askChips.addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  const q = chip.textContent;
  els.askInput.value = q;
  askAI(q);
});

/* ---------- PWA: register service worker + offline detection ---------- */

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/service-worker.js').catch(() => {});
  });
}

function updateOnlineStatus() {
  if (!navigator.onLine) {
    document.body.classList.add('is-offline');
    setWsState('offline', 'Offline');
  } else {
    document.body.classList.remove('is-offline');
    if (ws && ws.readyState === 1) setWsState('live', 'Live');
  }
}
window.addEventListener('online', updateOnlineStatus);
window.addEventListener('offline', updateOnlineStatus);

/* ---------- Boot ---------- */

if (!navigator.onLine) {
  document.body.classList.add('is-offline');
}

updateAuthUI();
updateNotifBtn();
navigate('home');
loadLeaderboard();
loadChat();
requestNotificationPermission();
connectWS();
initVoice();