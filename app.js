'use strict';
/*
  Imposter: multiplayer secret-word game.
  The host's phone runs the room. Other phones join with a 5-letter room code and talk to the host
  over WebRTC (PeerJS), or through a public MQTT relay when a direct link fails. The host sends every player only their own secret, so nobody can see another
  player's word on their screen.
*/

const PREFIX = 'imposter-kw-room-';              // namespaces our room ids on the public PeerJS server
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ROOM_TTL = 6 * 60 * 60 * 1000;            // resume / rejoin offered for 6 hours

/* ---------- small helpers ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rand = n => Math.floor(Math.random() * n);
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const genCode = () => Array.from({ length: 5 }, () => CODE_CHARS[rand(CODE_CHARS.length)]).join('');
const MAX_PLAYERS = 50;
const MAX_IMP = 20;
const maxImp = n => Math.max(1, n - 2);   // always leave at least 2 regular players
const initial = n => esc((n || '?').trim().charAt(0).toUpperCase());
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} }
};

/* ---------- this device ---------- */
const me = { pid: store.get('pid', null) || newId(), name: store.get('name', ''), lang: store.get('lang', 'en') };
store.set('pid', me.pid);

let role = null;          // 'host' | 'guest' | null
let peer = null;
let hostConn = null;      // guest -> host connection
let guestMode = 'p2p';    // guest: 'p2p' (direct WebRTC) or 'relay' (through a public broker)
let relayTimer = null, reconnectTries = 0;
let H = null;             // host: the full room state (only exists on the host's phone)
let S = null;             // the view of the room this phone is allowed to see
const conns = new Map();  // host: pid -> connection
let turnTimer = null, tickTimer = null, retryTimer = null, joinTimeout = null, toastTimer = null, leaveTimer = null;
let wakeLock = null, installEvt = null;

const ui = {
  screen: 'home', msg: '', code: '', joinCode: '', revealed: false, peek: false,
  recvAt: 0, lastKey: '', offline: false, leaveArm: false
};
const urlRoom = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
if (urlRoom) ui.joinCode = urlRoom;

const wordOf = w => me.lang === 'kn' ? w[1] : w[0];
const wordHTML = (w, cls = 'word') => `<span class="${cls}" lang="${me.lang}">${esc(wordOf(w))}</span>`;
const nameOf = pid => (S?.players.find(p => p.pid === pid) || {}).name || 'Someone';

function toast(t) {
  const el = $('#toast'); el.textContent = t; el.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

/* =====================================================================
   HOST
   ===================================================================== */
let hostResuming = false;

function hostStart(resume) {
  role = 'host'; ui.screen = 'connecting'; ui.msg = resume ? `Reopening room ${resume.code}…` : 'Creating your room…';
  hostResuming = !!resume;
  if (resume) {
    H = resume;
    H.players.forEach(p => { p.connected = p.pid === me.pid; });
    const self = H.players.find(p => p.pid === me.pid); if (self) self.name = me.name;
  } else {
    H = {
      code: genCode(), phase: 'lobby',
      players: [{ pid: me.pid, name: me.name, score: 0, connected: true }],
      settings: { mode: 'classic', imposters: 1, cats: Object.keys(CATS), clueRounds: 2, turnTime: 0, hint: true },
      game: null, used: []
    };
  }
  render();
  openHostPeer(0);
}

function openHostPeer(attempt) {
  peer = new Peer(PREFIX + H.code);
  peer.on('open', () => {
    hostResuming = false;
    ui.screen = 'room';
    if (H.phase === 'clues') armTurnTimer(true);
    openHostRelays();
    sync(); keepAwake();
  });
  peer.on('connection', conn => {
    conn.on('data', d => hostOnData(conn, d));
    conn.on('close', () => hostConnClosed(conn));
    conn.on('error', () => {});
  });
  peer.on('disconnected', () => { if (!peer.destroyed) setTimeout(() => { try { peer.reconnect(); } catch {} }, 1500); });
  peer.on('error', e => {
    if (e.type === 'unavailable-id') {
      peer.destroy();
      if (!hostResuming) { H.code = genCode(); openHostPeer(0); }
      else if (attempt < 10) { ui.msg = `Reopening room ${H.code}… (try ${attempt + 2})`; render(); setTimeout(() => openHostPeer(attempt + 1), 3000); }
      else { store.del('hostRoom'); fail(`Room ${H.code} could not be reopened. Host a new room.`); }
    } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) {
      // The direct-link server is down or blocked: run the room on the relay alone.
      if (ui.screen === 'connecting') {
        if (typeof mqtt === 'undefined') { fail('Could not reach the game server. Check your internet connection and try again.'); return; }
        hostResuming = false; ui.screen = 'room'; openHostRelays(); sync(); keepAwake();
      }
    } else if (e.type === 'browser-incompatible') {
      fail('This browser cannot host games. Use Chrome or Safari.');
    }
  });
}

function hostConnClosed(conn) {
  const pid = conn.pidBound;
  if (pid && conns.get(pid) === conn) {
    conns.delete(pid);
    const p = H && H.players.find(x => x.pid === pid);
    if (p) { p.connected = false; sync(); }
  }
}

/* ---------- relay fallback ----------
   A direct WebRTC link fails when phones are on different networks (mobile data, strict Wi-Fi)
   and no TURN server is available. Then messages go through a public MQTT broker instead.
   The host listens on every broker; a guest uses the first broker it reaches. Each guest gets
   a private mailbox topic named by a random key, so only that phone receives its own secret. */
const RELAYS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const RELAY_ROOT = 'imposter-kw/v1/';
const relayKey = newId() + newId();
let relayClients = [];                // host: one client per broker; guest: the one in use
const relayConns = new Map();         // host: guest key -> relay connection

function mqttOpts(extra) {
  return { clientId: 'imp-' + newId(), keepalive: 20, reconnectPeriod: 2000, connectTimeout: 8000, clean: true, ...extra };
}

function openHostRelays() {
  if (typeof mqtt === 'undefined' || relayClients.some(c => c.roomCode === H.code)) return;
  closeRelays();
  const code = H.code, base = RELAY_ROOT + code;
  relayClients = RELAYS.map(url => {
    const client = mqtt.connect(url, mqttOpts());
    client.roomCode = code;
    client.on('connect', () => client.subscribe(base + '/up', { qos: 1 }));
    client.on('message', (_t, buf) => {
      let m; try { m = JSON.parse(buf.toString()); } catch { return; }
      if (!m || typeof m.k !== 'string' || !m.d || role !== 'host') return;
      let conn = relayConns.get(m.k);
      if (m.d.type === 'gone') { if (conn) { relayConns.delete(m.k); conn.closed = true; hostConnClosed(conn); } return; }
      if (!conn || conn.client !== client) {
        conn = {
          client, key: m.k, closed: false,
          get open() { return !this.closed && this.client.connected; },
          send(msg) { this.client.publish(base + '/to/' + this.key, JSON.stringify(msg), { qos: 1 }); },
          close() { this.closed = true; relayConns.delete(this.key); }
        };
        relayConns.set(m.k, conn);
      }
      hostOnData(conn, m.d);
    });
    client.on('error', () => {});
    return client;
  });
}

function closeRelays() {
  for (const c of relayClients) { try { c.end(false); } catch {} }
  relayClients = []; relayConns.clear();
}

// Guest: reach the host through whichever broker connects first.
function guestRelay() {
  if (role !== 'guest' || guestMode === 'relay' || typeof mqtt === 'undefined') return;
  guestMode = 'relay';
  clearTimeout(retryTimer); retryTimer = null; clearTimeout(relayTimer);
  try { peer && peer.destroy(); } catch {}
  const code = ui.code, base = RELAY_ROOT + code;
  const will = { topic: base + '/up', payload: JSON.stringify({ k: relayKey, d: { type: 'gone' } }), qos: 1 };
  let chosen = null;
  relayClients = RELAYS.map(url => {
    const client = mqtt.connect(url, mqttOpts({ will }));
    client.on('connect', () => {
      if (chosen && chosen !== client) return;
      if (!chosen) {
        chosen = client;
        for (const other of relayClients) if (other !== client) { try { other.end(true); } catch {} }
        relayClients = [client];
        hostConn = {
          get open() { return client.connected; },
          send(msg) { client.publish(base + '/up', JSON.stringify({ k: relayKey, d: msg }), { qos: 1 }); },
          close() {}
        };
      }
      // Runs again after every reconnect: subscribe to this phone's mailbox and say hello.
      client.subscribe(base + '/to/' + relayKey, { qos: 1 }, () => hostConn.send({ type: 'join', pid: me.pid, name: me.name }));
    });
    client.on('message', (_t, buf) => { if (client !== chosen) return; try { onGuestData(JSON.parse(buf.toString())); } catch {} });
    client.on('offline', () => { if (client === chosen && S) { ui.offline = true; renderBanner(); } });
    client.on('error', () => {});
    return client;
  });
}

function cleanName(n) { return String(n || '').replace(/\s+/g, ' ').trim().slice(0, 18) || 'Player'; }
function uniqueName(name, pid) {
  let out = name, k = 2;
  while (H.players.some(p => p.pid !== pid && p.name.toLowerCase() === out.toLowerCase())) out = `${name} ${k++}`;
  return out;
}

function hostOnData(conn, d) {
  if (!d || typeof d !== 'object') return;
  if (d.type === 'join') {
    const pid = String(d.pid || '').slice(0, 40); if (!pid) return;
    const name = cleanName(d.name);
    let p = H.players.find(x => x.pid === pid);
    if (!p) {
      if (H.players.length >= MAX_PLAYERS) { conn.send({ type: 'error', msg: `This room is full (${MAX_PLAYERS} players).` }); setTimeout(() => conn.close(), 400); return; }
      p = { pid, name: uniqueName(name, pid), score: 0, connected: true };
      H.players.push(p);
    } else { p.name = uniqueName(name, pid); p.connected = true; }
    const old = conns.get(pid);
    if (old && old !== conn) { try { old.close(); } catch {} }
    conns.set(pid, conn); conn.pidBound = pid;
    sync(); return;
  }
  if (!conn.pidBound) return;
  hostAct(conn.pidBound, d);
}

function hostAct(pid, d) {
  const g = H.game, isHost = pid === me.pid;
  switch (d.type) {
    case 'seen':
      if (H.phase === 'reveal' && g.pids.includes(pid)) { g.ready[pid] = true; if (g.pids.every(x => g.ready[x])) startClues(); }
      break;
    case 'done':
      if (H.phase === 'clues' && (currentSpeaker() === pid || isHost)) advanceTurn();
      break;
    case 'vote':
      if (H.phase === 'vote' && g.pids.includes(pid) && g.pids.includes(d.target) && d.target !== pid) {
        g.votes[pid] = d.target;
        if (g.pids.every(x => g.votes[x])) tally();
      }
      break;
    case 'guess':
      if (H.phase === 'guess' && pid === g.votedOut && Number.isInteger(d.i) && g.options[d.i]) {
        g.guess = d.i;
        finish(g.options[d.i][0] === g.word[0] ? 'stolen' : 'crew');
      }
      break;
    /* host-only controls */
    case 'settings': if (isHost && H.phase === 'lobby') applySettings(d.s || {}); break;
    case 'start': if (isHost && (H.phase === 'lobby' || H.phase === 'result')) newGame(); break;
    case 'kick':
      if (isHost && H.phase === 'lobby' && d.pid !== me.pid) {
        const c = conns.get(d.pid);
        if (c) { try { c.send({ type: 'kicked' }); } catch {} setTimeout(() => { try { c.close(); } catch {} }, 300); conns.delete(d.pid); }
        H.players = H.players.filter(p => p.pid !== d.pid);
      }
      break;
    case 'forceClues': if (isHost && H.phase === 'reveal') startClues(); break;
    case 'toVote': if (isHost && H.phase === 'clues') startVote(); break;
    case 'tallyNow': if (isHost && H.phase === 'vote' && Object.keys(g.votes).length) tally(); break;
    case 'lobby': if (isHost) { clearTimeout(turnTimer); H.phase = 'lobby'; } break;
  }
  sync();
}

function applySettings(s) {
  const st = H.settings;
  if (s.mode === 'classic' || s.mode === 'undercover') st.mode = s.mode;
  if (Number.isInteger(s.imposters)) st.imposters = Math.min(Math.max(1, s.imposters), MAX_IMP);
  if (Number.isInteger(s.clueRounds)) st.clueRounds = Math.min(Math.max(1, s.clueRounds), 5);
  if ([0, 15, 30, 45, 60].includes(s.turnTime)) st.turnTime = s.turnTime;
  if (typeof s.hint === 'boolean') st.hint = s.hint;
  if (Array.isArray(s.cats)) { const c = s.cats.filter(k => CATS[k]); if (c.length) st.cats = c; }
}

function newGame() {
  const pids = H.players.filter(p => p.connected).map(p => p.pid);
  if (pids.length < 3) { if (role === 'host') toast('You need at least 3 connected players.'); return; }
  if (H.settings.imposters > maxImp(pids.length)) {
    if (role === 'host') toast(`Too many imposters for ${pids.length} players. Choose ${maxImp(pids.length)} or fewer.`);
    return;
  }
  const pool = H.settings.cats.flatMap(k => CATS[k].words.map((_, i) => k + ':' + i));
  let avail = pool.filter(x => !H.used.includes(x));
  if (!avail.length) { H.used = []; avail = pool; }
  const key = avail[rand(avail.length)]; H.used.push(key);
  const [cat, i] = key.split(':'); const w = CATS[cat].words[+i];
  // Words with a paired similar word swap at random. Words without one get another word
  // from the same category as the Undercover imposter's word.
  const A = [w[0], w[1]];
  let B, swap = false;
  if (w[2]) { B = [w[2], w[3]]; swap = Math.random() < 0.5; }
  else { const o = CATS[cat].words.filter(x => x[0] !== w[0]); const p = o[rand(o.length)]; B = [p[0], p[1]]; }
  const nImp = Math.min(H.settings.imposters, maxImp(pids.length));
  H.game = {
    no: (H.game?.no || 0) + 1, pids, cat, word: swap ? B : A, decoy: swap ? A : B, clue: [w[4], w[5]],
    imps: shuffle(pids).slice(0, nImp), ready: {}, rounds: [], clueRound: 0, turn: 0, turnEnds: null,
    votes: {}, tally: null, votedOut: null, outcome: null, options: null, guess: null, deltas: {}
  };
  H.phase = 'reveal';
}

function startClues() {
  const g = H.game, rounds = [];
  for (let r = 0; r < H.settings.clueRounds; r++) {
    let order = shuffle(g.pids);
    const prev = rounds[r - 1];
    if (prev && order.length > 1 && order[0] === prev[prev.length - 1]) [order[0], order[1]] = [order[1], order[0]];
    rounds.push(order);
  }
  g.rounds = rounds; g.clueRound = 0; g.turn = 0;
  H.phase = 'clues';
  armTurnTimer();
}
function currentSpeaker() { const g = H.game; return g?.rounds[g.clueRound]?.[g.turn] || null; }
function armTurnTimer(keepEnd) {
  clearTimeout(turnTimer);
  const g = H.game, t = H.settings.turnTime;
  if (!t) { g.turnEnds = null; return; }
  if (!keepEnd || !g.turnEnds) g.turnEnds = Date.now() + t * 1000;
  turnTimer = setTimeout(() => { if (H.phase === 'clues') { advanceTurn(); sync(); } }, Math.max(0, g.turnEnds - Date.now()) + 300);
}
function advanceTurn() {
  const g = H.game;
  g.turn++;
  if (g.turn >= g.rounds[g.clueRound].length) {
    g.clueRound++; g.turn = 0;
    if (g.clueRound >= g.rounds.length) { startVote(); return; }
  }
  armTurnTimer();
}
function startVote() { clearTimeout(turnTimer); H.game.turnEnds = null; H.phase = 'vote'; H.game.votes = {}; }

function tally() {
  const g = H.game, counts = {};
  Object.values(g.votes).forEach(t => { counts[t] = (counts[t] || 0) + 1; });
  const max = Math.max(...Object.values(counts));
  const leaders = Object.keys(counts).filter(k => counts[k] === max);
  g.tally = counts;
  g.votedOut = leaders.length === 1 ? leaders[0] : null;
  const caught = g.votedOut && g.imps.includes(g.votedOut);
  if (caught && H.settings.mode === 'classic') {
    const all = [];
    CATS[g.cat].words.forEach(w => { all.push([w[0], w[1]]); if (w[2]) all.push([w[2], w[3]]); });
    const others = shuffle(all.filter((w, i) => w[0] !== g.word[0] && all.findIndex(x => x[0] === w[0]) === i)).slice(0, 5);
    g.options = shuffle([g.word, ...others]);
    H.phase = 'guess';
  } else finish(caught ? 'crew' : 'imp');
}
function finish(outcome) {
  const g = H.game, d = {};
  g.outcome = outcome;
  if (outcome === 'crew') g.pids.forEach(p => { if (!g.imps.includes(p)) d[p] = 1; });
  else g.imps.forEach(p => { d[p] = 2; });
  H.players.forEach(p => { if (d[p.pid]) p.score += d[p.pid]; });
  g.deltas = d;
  H.phase = 'result';
}

/* what one player is allowed to see */
function viewFor(pid) {
  const g = H.game;
  const v = {
    code: H.code, phase: H.phase, host: me.pid, you: pid, settings: H.settings,
    players: H.players.map(p => ({ pid: p.pid, name: p.name, score: p.score, connected: p.connected }))
  };
  if (g && H.phase !== 'lobby') {
    const inGame = g.pids.includes(pid), imp = g.imps.includes(pid), classic = H.settings.mode === 'classic';
    v.game = {
      no: g.no, pids: g.pids, inGame,
      readyCount: g.pids.filter(x => g.ready[x]).length, ready: !!g.ready[pid],
      clueRound: g.clueRound, clueRounds: g.rounds.length || H.settings.clueRounds,
      order: g.rounds[g.clueRound] || [], turn: g.turn,
      turnLeft: g.turnEnds ? Math.max(0, g.turnEnds - Date.now()) : null, turnTime: H.settings.turnTime,
      votedCount: Object.keys(g.votes).length, myVote: g.votes[pid] || null,
      secret: !inGame ? null
        : (imp && classic) ? { imposter: true, clue: g.clue }
        : { word: imp ? g.decoy : g.word, category: CATS[g.cat].name }
    };
    if (H.phase === 'guess' || H.phase === 'result') { v.game.votedOut = g.votedOut; v.game.tally = g.tally; }
    if (H.phase === 'guess' && pid === g.votedOut) v.game.options = g.options;
    if (H.phase === 'result') Object.assign(v.game, {
      imps: g.imps, outcome: g.outcome, word: g.word, decoy: classic ? null : g.decoy, clue: classic ? g.clue : null, deltas: g.deltas,
      guessed: g.guess != null ? g.options[g.guess] : null, category: CATS[g.cat].name
    });
  }
  return v;
}

function sync() {
  if (role !== 'host' || !H) return;
  store.set('hostRoom', { ...H, savedAt: Date.now() });
  for (const p of H.players) {
    if (p.pid === me.pid) continue;
    const c = conns.get(p.pid);
    if (c && c.open) { try { c.send({ type: 'state', s: viewFor(p.pid) }); } catch {} }
  }
  setState(viewFor(me.pid));
}

/* =====================================================================
   GUEST
   ===================================================================== */
function guestJoin(code) {
  role = 'guest'; guestMode = 'p2p'; ui.code = code; ui.screen = 'connecting'; ui.msg = `Joining room ${code}…`; render();
  // Try a direct link first. If no room view arrives quickly, or the direct link errors, use the relay.
  clearTimeout(relayTimer);
  relayTimer = setTimeout(() => { if (role === 'guest' && !S) guestRelay(); }, 6000);
  const p = peer = new Peer();
  p.on('open', guestConnect);
  p.on('disconnected', () => { if (!p.destroyed && guestMode === 'p2p') setTimeout(() => { try { p.reconnect(); } catch {} }, 1500); });
  p.on('error', e => {
    if (guestMode !== 'p2p') return;
    if (e.type === 'browser-incompatible' && typeof mqtt === 'undefined') fail('This browser cannot join games. Use Chrome or Safari.');
    else if (!S) guestRelay();
    else if (['peer-unavailable', 'network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) { ui.offline = true; renderBanner(); scheduleReconnect(); }
  });
  clearTimeout(joinTimeout);
  joinTimeout = setTimeout(() => { if (role === 'guest' && !S) fail(`Could not connect to room ${code}. Check the code, and make sure the host has the app open on screen.`); }, 25000);
}
function guestConnect() {
  if (role !== 'guest' || guestMode !== 'p2p') return;
  const c = peer.connect(PREFIX + ui.code, { reliable: true });
  hostConn = c;
  c.on('open', () => { c.send({ type: 'join', pid: me.pid, name: me.name }); });
  c.on('data', onGuestData);
  c.on('close', () => { if (hostConn === c && role === 'guest') { ui.offline = true; renderBanner(); scheduleReconnect(); } });
  c.on('error', () => {});
}
function scheduleReconnect() {
  if (retryTimer || role !== 'guest' || guestMode !== 'p2p') return;
  // A direct link that keeps failing after the game began moves to the relay.
  if (++reconnectTries > 2) { guestRelay(); return; }
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (role !== 'guest' || !peer || peer.destroyed) return;
    if (peer.disconnected) { try { peer.reconnect(); } catch {} }
    guestConnect();
  }, 2500);
}
function onGuestData(d) {
  if (!d || typeof d !== 'object') return;
  if (d.type === 'state') {
    clearTimeout(joinTimeout); reconnectTries = 0;
    ui.offline = false; renderBanner();
    store.set('lastRoom', { code: ui.code, at: Date.now() });
    if (ui.screen !== 'room') { ui.screen = 'room'; keepAwake(); }
    setState(d.s);
  } else if (d.type === 'kicked') { store.del('lastRoom'); leave('The host removed you from the room.'); }
  else if (d.type === 'ended') { store.del('lastRoom'); leave('The host ended the room.'); }
  else if (d.type === 'error') fail(d.msg);
}

/* =====================================================================
   SHARED
   ===================================================================== */
function send(msg) {
  if (role === 'host') hostAct(me.pid, msg);
  else if (hostConn && hostConn.open) hostConn.send(msg);
  else toast('Not connected to the host yet. Trying again…');
}
function setState(v) {
  const key = v.phase + ':' + (v.game?.no || 0);
  if (key !== ui.lastKey) { ui.lastKey = key; ui.revealed = false; ui.peek = false; window.scrollTo(0, 0); }
  S = v; ui.recvAt = Date.now();
  render();
}
function teardown() {
  clearTimeout(turnTimer); clearTimeout(retryTimer); clearTimeout(joinTimeout); retryTimer = null;
  if (role === 'guest' && guestMode === 'relay' && hostConn) { try { hostConn.send({ type: 'gone' }); } catch {} }
  try { peer && peer.destroy(); } catch {}
  closeRelays(); clearTimeout(relayTimer); guestMode = 'p2p'; reconnectTries = 0;
  peer = null; hostConn = null; conns.clear(); role = null; S = null; H = null; ui.lastKey = ''; ui.offline = false;
  if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
}
function fail(msg) { teardown(); ui.screen = 'home'; ui.msg = msg; render(); }
function leave(msg) { teardown(); ui.screen = 'home'; ui.msg = msg || ''; renderBanner(); render(); }

async function keepAwake() {
  try { if ('wakeLock' in navigator && !wakeLock && document.visibilityState === 'visible') { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch {}
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && role) {
    keepAwake();
    if (role === 'guest' && (!hostConn || !hostConn.open)) scheduleReconnect();
  }
});

/* =====================================================================
   RENDER
   ===================================================================== */
function render() {
  $('#hdr').innerHTML = headerHTML();
  const [body, actions] = screenHTML();
  $('#main').innerHTML = body;
  const foot = $('#foot');
  foot.innerHTML = actions ? `<div class="foot-in">${actions}</div>` : '';
  foot.hidden = !actions;
  renderBanner();
  startTick();
}
function renderBanner() {
  const b = $('#banner');
  b.hidden = !(role === 'guest' && ui.offline && S);
  b.textContent = 'Lost connection to the host. Reconnecting…';
}

function headerHTML() {
  const inRoom = ui.screen === 'room' && S;
  return `
    <div class="brand">Imposter</div>
    ${inRoom ? `<span class="codechip" aria-label="Room code">${esc(S.code)}</span>` : ''}
    <button class="pill-btn" data-a="lang" aria-label="Change word language">Words: <b>${me.lang === 'kn' ? 'KN' : 'EN'}</b></button>
    ${role ? `<button class="pill-btn${ui.leaveArm ? ' armed' : ''}" data-a="leave">${ui.leaveArm ? (role === 'host' ? 'Tap to end room' : 'Tap to leave') : 'Leave'}</button>` : ''}`;
}

function screenHTML() {
  if (ui.screen === 'home') return homeHTML();
  if (ui.screen === 'connecting') return [`<div class="spin" aria-hidden="true"></div><p class="sub center">${esc(ui.msg)}</p>`, ''];
  if (!S) return ['', ''];
  const g = S.game;
  if (S.phase === 'lobby') return lobbyHTML();
  if (g && !g.inGame) return [`
    <div class="panel"><span class="label">Game ${g.no} in progress</span>
    <h2 class="h">You're in the next game</h2>
    <p class="sub">This game started before you joined. Stay here, and you'll get a word when the host starts the next one.</p></div>
    ${S.phase === 'result' ? resultBody() : ''}`, hostOnlyFooter()];
  return ({ reveal: revealHTML, clues: cluesHTML, vote: voteHTML, guess: guessHTML, result: resultHTML })[S.phase]();
}
function hostOnlyFooter() {
  if (S.host !== me.pid) return '<p class="note">Waiting for the host…</p>';
  if (S.phase === 'result') return `<button class="btn primary big" data-a="start">Next game</button><button class="btn ghost" data-a="lobby">Back to lobby</button>`;
  return '';
}

/* ----- home ----- */
function homeHTML() {
  const hostRoom = store.get('hostRoom', null), lastRoom = store.get('lastRoom', null);
  const canResume = hostRoom && hostRoom.savedAt && Date.now() - hostRoom.savedAt < ROOM_TTL;
  const canRejoin = !canResume && lastRoom && Date.now() - lastRoom.at < ROOM_TTL;
  return [`
    <div class="hero">
      <span class="label">Party word game</span>
      <h1 class="h">Find the <span class="hi">imposter</span>.</h1>
      <p class="sub">Everyone gets the secret word on their own phone, except the imposter. Give clues, then vote.</p>
    </div>
    ${ui.msg ? `<p class="err" role="alert">${esc(ui.msg)}</p>` : ''}
    <div class="panel">
      <div class="field"><label class="label" for="name">Your name</label>
        <input class="input" id="name" maxlength="18" autocomplete="nickname" placeholder="e.g. Sudeep" value="${esc(me.name)}"></div>
      <div class="field"><span class="label">Show my words in</span>
        <div class="seg" role="group" aria-label="Word language">
          <button data-a="setLang" data-v="en" aria-pressed="${me.lang === 'en'}">English</button>
          <button data-a="setLang" data-v="kn" aria-pressed="${me.lang === 'kn'}">Kannada</button>
        </div></div>
    </div>
    ${canResume ? `<div class="panel"><span class="label">Your room</span><div class="row"><span>Room <b>${esc(hostRoom.code)}</b> is still saved on this phone.</span>
      <button class="btn ghost" data-a="resume">Reopen</button></div></div>` : ''}
    ${canRejoin ? `<div class="panel"><span class="label">Last game</span><div class="row"><span>Go back to room <b>${esc(lastRoom.code)}</b>.</span>
      <button class="btn ghost" data-a="rejoin">Rejoin</button></div></div>` : ''}
    <div class="panel">
      <label class="label" for="code">Join a friend's game</label>
      <div class="join-row">
        <input class="input code" id="code" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="CODE" value="${esc(ui.joinCode)}" inputmode="text">
        <button class="btn primary" data-a="join">Join</button>
      </div>
      <div class="or">or</div>
      <button class="btn ghost" data-a="host">Host a new game</button>
    </div>
    ${installEvt ? `<button class="btn ghost" data-a="install">Install Imposter on this phone</button>` : ''}
    <details class="panel how"><summary>How to play</summary><ol>
      <li>One player hosts and shares the room code or invite link. Everyone joins on their own phone.</li>
      <li>Each phone shows its own secret word. The imposter gets only a clue about the word (Classic) or a slightly different word (Undercover).</li>
      <li>Up to ${MAX_PLAYERS} players can join one room. The host chooses how many imposters before starting.</li>
      <li>The app calls out players in a random order. When it's your turn, say one word that hints at your secret word.</li>
      <li>After the clue rounds, everyone votes on their phone for the player they think is the imposter.</li>
      <li>If the imposter is caught in Classic mode, they get one guess at the word to steal the win.</li>
      <li>Scoring: everyone else gets +1 when the imposter is caught. The imposter gets +2 for escaping or guessing the word.</li>
    </ol></details>
    <p class="sub center" style="font-size:.85rem">To install: in Chrome, open the menu and tap <b>Add to Home screen</b>. On iPhone, tap Share, then <b>Add to Home Screen</b>.</p>`, ''];
}

/* ----- lobby ----- */
function lobbyHTML() {
  const isHost = S.host === me.pid, st = S.settings, n = S.players.length;
  const connected = S.players.filter(p => p.connected).length;
  const tooMany = connected >= 3 && st.imposters > maxImp(connected);
  const dis = isHost ? '' : 'disabled';
  const body = `
    <div class="panel roomcode">
      <span class="label">Room code</span>
      <div class="big">${esc(S.code)}</div>
      <p class="sub">${isHost ? 'Friends open the app and enter this code, or tap your invite link.' : 'You are in. The host will start the game.'}</p>
      ${isHost ? `<div class="row"><button class="btn ghost" data-a="share">Share invite</button><button class="btn ghost" data-a="copy">Copy link</button></div>` : ''}
    </div>
    <div class="panel imp-card">
      <span class="label">Imposters${isHost ? '' : ' (set by the host)'}</span>
      <div class="row"><span class="imp-q">How many imposters this game?</span>${stepper('imposters', st.imposters, 1, MAX_IMP, isHost, true)}</div>
      <p class="sub" style="font-size:.88rem">${tooMany
        ? `Too many for ${connected} player${connected === 1 ? '' : 's'}. ${connected >= 3 ? `Lower it to ${maxImp(connected)} or wait for more players.` : 'Wait for more players.'}`
        : `Needs at least ${st.imposters + 2} players. ${connected} here now.`}</p>
    </div>
    <div class="panel">
      <span class="label">Players · ${n} of ${MAX_PLAYERS}</span>
      <ul class="plist">${S.players.map(p => `
        <li class="${p.connected ? '' : 'off'}"><span class="av">${initial(p.name)}</span><span class="nm">${esc(p.name)}</span>
          ${p.pid === S.host ? '<span class="tag">Host</span>' : ''}${p.pid === me.pid ? '<span class="tag dim">You</span>' : ''}
          ${!p.connected ? '<span class="tag dim">Offline</span>' : ''}
          ${isHost && p.pid !== me.pid ? `<button class="x" data-a="kick" data-pid="${esc(p.pid)}" aria-label="Remove ${esc(p.name)}">×</button>` : ''}</li>`).join('')}
      </ul>
    </div>
    <div class="panel">
      <span class="label">Game settings${isHost ? '' : ' (set by the host)'}</span>
      <div class="modes">
        ${[['classic', 'Classic', 'The imposter gets only a clue about the word.'], ['undercover', 'Undercover', "The imposter gets a similar word and doesn't know they're the imposter."]]
          .map(([v, t, d]) => `<button class="mode" data-a="set" data-k="mode" data-v="${v}" aria-pressed="${st.mode === v}" ${dis}><b>${t}</b><span>${d}</span></button>`).join('')}
      </div>
      <div class="row"><span>Clue rounds before voting</span>${stepper('clueRounds', st.clueRounds, 1, 5, isHost)}</div>
      <div class="field"><span>Time per clue</span>
        <div class="seg" role="group" aria-label="Time per clue">${[0, 15, 30, 45, 60].map(v => `<button data-a="set" data-k="turnTime" data-v="${v}" aria-pressed="${st.turnTime === v}" ${dis}>${v ? v + 's' : 'Off'}</button>`).join('')}</div></div>
      <div class="cat-head"><span class="label">Word categories · ${st.cats.length} of ${Object.keys(CATS).length}</span>
        ${isHost ? `<span><button class="linkbtn" data-a="catAll">All</button> <button class="linkbtn" data-a="catNone">Clear</button></span>` : ''}</div>
      <div class="chips">${Object.keys(CATS).map(k => `<button class="chip" data-a="cat" data-k="${k}" aria-pressed="${st.cats.includes(k)}" ${dis}>${esc(CATS[k].name)}</button>`).join('')}</div>
    </div>`;
  const foot = isHost
    ? `${connected < 3 ? `<p class="note">Waiting for players. You need at least 3 (${connected} here).</p>`
        : tooMany ? `<p class="note">Too many imposters for ${connected} players. Lower the number above.</p>` : ''}
       <button class="btn primary big" data-a="start" ${connected < 3 || tooMany ? 'disabled' : ''}>Start game · ${st.imposters} imposter${st.imposters > 1 ? 's' : ''}</button>`
    : `<p class="note">Waiting for the host to start the game…</p>`;
  return [body, foot];
}
function stepper(key, val, min, max, enabled, big) {
  return `<div class="stepper${big ? ' big' : ''}"><button data-a="step" data-k="${key}" data-d="-1" aria-label="Fewer" ${!enabled || val <= min ? 'disabled' : ''}>−</button>
    <output>${val}</output><button data-a="step" data-k="${key}" data-d="1" aria-label="More" ${!enabled || val >= max ? 'disabled' : ''}>+</button></div>`;
}

/* ----- secret word pieces ----- */
function secretFace() {
  const s = S.game.secret;
  if (s.imposter) return `<span class="imp-tag">You are the imposter!</span><span class="hint">Your clue<b lang="${me.lang}">${esc(wordOf(s.clue))}</b></span>`;
  return `<span class="lbl">Your word</span>${wordHTML(s.word)}<span class="lbl">${esc(s.category)}</span>`;
}
function peekHTML() {
  const s = S.game.secret;
  const inner = ui.peek
    ? (s.imposter ? `<span><b>Imposter</b> · clue: <span lang="${me.lang}">${esc(wordOf(s.clue))}</span></span>` : wordHTML(s.word))
    : '<span>Hold here to see your word</span>';
  return `<div class="peek${ui.peek ? ' on' : ''}" id="peek" role="button" aria-label="Hold to see your word">${inner}</div>`;
}

/* ----- reveal ----- */
function revealHTML() {
  const g = S.game, isHost = S.host === me.pid, s = g.secret;
  const body = `
    <span class="label">Game ${g.no} · Your secret</span>
    <h2 class="h">${ui.revealed ? (s.imposter ? 'Keep it quiet.' : 'Remember this word.') : 'Tap the disc to see your word.'}</h2>
    <p class="sub">${ui.revealed
      ? (s.imposter ? "You only get a clue. Use it and everyone's hints to work out the word and blend in." : 'Keep your screen hidden. Tap the disc again to hide it.')
      : 'Make sure nobody is looking at your screen.'}</p>
    <div class="disc-wrap"><button class="disc${ui.revealed ? ' open' : ''}${ui.revealed && s.imposter ? ' imp' : ''}" data-a="flip" aria-live="polite">
      <span class="face">${ui.revealed ? secretFace() : '<span class="tap">Tap to see your word</span>'}</span></button></div>
    <p class="sub center">${g.readyCount} of ${g.pids.length} players ready</p>`;
  const foot = (g.ready
      ? `<p class="note">Waiting for the others to see their words…</p>`
      : `<button class="btn primary big" data-a="seen" ${ui.revealed ? '' : 'disabled'}>I've got it</button>`)
    + (isHost ? `<button class="btn ghost" data-a="forceClues">Start clues now</button>` : '');
  return [body, foot];
}

/* ----- clues ----- */
function cluesHTML() {
  const g = S.game, isHost = S.host === me.pid;
  const speaker = g.order[g.turn], mine = speaker === me.pid;
  const body = `
    <span class="label">Clue round ${g.clueRound + 1} of ${g.clueRounds}</span>
    <div class="speaker${mine ? ' me' : ''}">
      <span class="av">${initial(nameOf(speaker))}</span>
      <h2 class="h">${mine ? 'Your turn!' : esc(nameOf(speaker))}</h2>
      <p class="sub">${mine ? 'Say one word out loud that hints at your secret word.' : 'is giving a clue. Listen carefully.'}</p>
      ${g.turnLeft != null ? `<div style="width:100%"><div class="tbar"><i id="tbar"></i></div><p class="sub" style="margin-top:6px"><span class="tnum" id="tleft"></span> left</p></div>` : ''}
    </div>
    ${peekHTML()}
    <div class="panel"><span class="label">Order this round</span>
      <ol class="order">${g.order.map((pid, i) => `<li class="${i < g.turn ? 'done' : i === g.turn ? 'now' : ''}"><span class="n">${i + 1}</span>${esc(nameOf(pid))}${pid === me.pid ? ' (you)' : ''}</li>`).join('')}</ol>
    </div>`;
  const foot = (mine ? `<button class="btn primary big" data-a="done">I gave my clue</button>` : '')
    + (isHost ? `<div class="row">${!mine ? `<button class="btn ghost" data-a="done" style="flex:1">Skip turn</button>` : ''}<button class="btn ghost" data-a="toVote" style="flex:1">Vote now</button></div>` : '');
  return [body, foot || `<p class="note">Wait for your turn.</p>`];
}

/* ----- vote ----- */
function voteHTML() {
  const g = S.game, isHost = S.host === me.pid;
  const body = `
    <span class="label">Game ${g.no} · Vote</span>
    <h2 class="h">Who is the imposter?</h2>
    <p class="sub">Tap a player. You can change your vote until everyone has voted.</p>
    ${peekHTML()}
    <div class="vgrid">${g.pids.filter(p => p !== me.pid).map(pid => `
      <button class="vbtn" data-a="vote" data-pid="${esc(pid)}" aria-pressed="${g.myVote === pid}"><span class="av">${initial(nameOf(pid))}</span>${esc(nameOf(pid))}</button>`).join('')}</div>`;
  const foot = `<p class="note">${g.votedCount} of ${g.pids.length} voted${g.myVote ? ` · you voted for ${esc(nameOf(g.myVote))}` : ''}</p>`
    + (isHost ? `<button class="btn ghost" data-a="tallyNow" ${g.votedCount ? '' : 'disabled'}>Count votes now</button>` : '');
  return [body, foot];
}

/* ----- imposter's last guess ----- */
function guessHTML() {
  const g = S.game;
  if (g.options) return [`
    <div class="verdict lose"><span class="label">You were caught</span><h2>One last chance</h2>
      <p>Guess the secret word correctly and you still win.</p></div>
    <div class="opts">${g.options.map((w, i) => `<button class="opt" data-a="guess" data-i="${i}">${wordHTML(w)}</button>`).join('')}</div>`, ''];
  return [`
    <div class="verdict wait"><span class="label">Game ${g.no}</span><h2>${esc(nameOf(g.votedOut))} was the imposter!</h2>
      <p>They get one guess at the secret word to steal the win…</p></div>
    ${tallyHTML()}`, `<p class="note">Waiting for ${esc(nameOf(g.votedOut))} to guess…</p>`];
}

/* ----- result ----- */
function resultHTML() { return [resultBody(), hostOnlyFooter()]; }
function resultBody() {
  const g = S.game, multi = g.imps.length > 1;
  const names = g.imps.map(p => esc(nameOf(p))).join(', ');
  const iAmImp = g.imps.includes(me.pid), played = g.pids.includes(me.pid);
  const crewWon = g.outcome === 'crew';
  const won = played && (crewWon !== iAmImp);
  const head = { crew: multi ? 'Imposter caught!' : 'Imposter caught!', stolen: 'Caught, but they guessed the word!',
    imp: g.votedOut ? 'Wrong player voted out' : 'Tie vote. The imposter got away' }[g.outcome];
  return `
    <div class="verdict ${crewWon ? 'win' : 'lose'}"><span class="label">Game ${g.no}${played ? (won ? ' · You won' : ' · You lost') : ''}</span>
      <h2>${head}</h2><p>${multi ? 'Imposters' : 'Imposter'}: <strong>${names}</strong></p></div>
    <div class="panel words">
      <div><span class="label">Secret word</span>${wordHTML(g.word)}<span class="sub">${esc(g.category)}</span></div>
      ${g.decoy ? `<div><span class="label">Imposter's word</span>${wordHTML(g.decoy)}</div>` : ''}
      ${g.clue ? `<div><span class="label">Imposter's clue</span>${wordHTML(g.clue)}</div>` : ''}
      ${g.guessed ? `<div><span class="label">Imposter guessed</span>${wordHTML(g.guessed)}</div>` : ''}
    </div>
    ${tallyHTML()}
    <div class="panel"><span class="label">Scores</span>
      <ul class="scores">${S.players.slice().sort((a, b) => b.score - a.score).map(p => `
        <li><span class="nm">${esc(p.name)}${p.pid === me.pid ? ' (you)' : ''}</span>
        ${g.imps.includes(p.pid) ? '<span class="tag red">Imposter</span>' : ''}
        ${g.deltas[p.pid] ? `<span class="delta">+${g.deltas[p.pid]}</span>` : ''}<span class="pt">${p.score}</span></li>`).join('')}</ul>
    </div>`;
}
function tallyHTML() {
  const g = S.game, t = g.tally || {};
  const rows = g.pids.slice().sort((a, b) => (t[b] || 0) - (t[a] || 0));
  return `<div class="panel"><span class="label">Votes</span><ul class="scores">${rows.map(pid => `
    <li><span class="nm">${esc(nameOf(pid))}</span>${pid === g.votedOut ? '<span class="tag">Voted out</span>' : ''}
    <span class="votes">${t[pid] || 0} vote${(t[pid] || 0) === 1 ? '' : 's'}</span></li>`).join('')}</ul></div>`;
}

/* ----- clue timer display ----- */
function startTick() {
  clearInterval(tickTimer);
  if (!(S && S.phase === 'clues' && S.game?.turnLeft != null)) return;
  const upd = () => {
    const left = Math.max(0, S.game.turnLeft - (Date.now() - ui.recvAt));
    const el = $('#tleft'), bar = $('#tbar');
    if (el) el.textContent = Math.ceil(left / 1000) + 's';
    if (bar) bar.style.width = (left / (S.game.turnTime * 1000) * 100) + '%';
  };
  upd(); tickTimer = setInterval(upd, 250);
}

/* =====================================================================
   EVENTS
   ===================================================================== */
const ACT = {
  lang() { me.lang = me.lang === 'en' ? 'kn' : 'en'; store.set('lang', me.lang); render(); },
  setLang(b) { me.lang = b.dataset.v; store.set('lang', me.lang); render(); },
  host() {
    if (!checkName()) return;
    store.del('hostRoom'); ui.msg = ''; hostStart(null);
  },
  resume() { if (!checkName()) return; ui.msg = ''; hostStart(store.get('hostRoom', null)); },
  join() {
    if (!checkName()) return;
    const code = ($('#code')?.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 5) { ui.msg = 'Enter the 5-character room code from the host.'; render(); return; }
    ui.msg = ''; guestJoin(code);
  },
  rejoin() { if (!checkName()) return; ui.msg = ''; guestJoin(store.get('lastRoom', {}).code); },
  async install() { if (!installEvt) return; installEvt.prompt(); try { await installEvt.userChoice; } catch {} installEvt = null; render(); },
  leave() {
    if (!ui.leaveArm) { ui.leaveArm = true; clearTimeout(leaveTimer); leaveTimer = setTimeout(() => { ui.leaveArm = false; render(); }, 3000); render(); return; }
    ui.leaveArm = false;
    if (role === 'host') { for (const c of conns.values()) { try { c.send({ type: 'ended' }); } catch {} } store.del('hostRoom'); setTimeout(() => leave(''), 200); }
    else { store.del('lastRoom'); leave(''); }
  },
  share() {
    const url = inviteUrl();
    if (navigator.share) navigator.share({ title: 'Imposter', text: `Join my Imposter game. Room code: ${S.code}`, url }).catch(() => {});
    else ACT.copy();
  },
  copy() {
    const url = inviteUrl();
    (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject())
      .then(() => toast('Invite link copied'))
      .catch(() => toast(`Share this link: ${url}`));
  },
  set(b) { const v = b.dataset.k === 'turnTime' ? +b.dataset.v : b.dataset.v; send({ type: 'settings', s: { [b.dataset.k]: v } }); },
  step(b) { const k = b.dataset.k; send({ type: 'settings', s: { [k]: S.settings[k] + (+b.dataset.d) } }); },
  cat(b) {
    const k = b.dataset.k, cur = S.settings.cats;
    const next = cur.includes(k) ? cur.filter(x => x !== k) : [...cur, k];
    if (!next.length) { toast('Keep at least one category.'); return; }
    send({ type: 'settings', s: { cats: next } });
  },
  catAll() { send({ type: 'settings', s: { cats: Object.keys(CATS) } }); },
  // Clear keeps one category, since a game needs at least one; the host then taps the ones they want.
  catNone() { send({ type: 'settings', s: { cats: [S.settings.cats[0] || Object.keys(CATS)[0]] } }); toast('Cleared. Tap the categories you want.'); },
  kick(b) { send({ type: 'kick', pid: b.dataset.pid }); },
  start() { send({ type: 'start' }); },
  lobby() { send({ type: 'lobby' }); },
  flip() { ui.revealed = !ui.revealed; render(); },
  seen() { send({ type: 'seen' }); },
  forceClues() { send({ type: 'forceClues' }); },
  done() { send({ type: 'done' }); },
  toVote() { send({ type: 'toVote' }); },
  vote(b) { send({ type: 'vote', target: b.dataset.pid }); },
  tallyNow() { send({ type: 'tallyNow' }); },
  guess(b) { send({ type: 'guess', i: +b.dataset.i }); }
};
function inviteUrl() { return location.origin + location.pathname + '?room=' + S.code; }
function checkName() {
  const v = cleanName($('#name')?.value || me.name);
  if (!($('#name')?.value || me.name).trim()) { ui.msg = 'Enter your name first.'; render(); $('#name')?.focus(); return false; }
  me.name = v; store.set('name', v); return true;
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]');
  if (!b || b.disabled) return;
  if (b.dataset.a !== 'leave' && ui.leaveArm) { ui.leaveArm = false; clearTimeout(leaveTimer); }
  ACT[b.dataset.a]?.(b);
});
document.addEventListener('input', e => {
  if (e.target.id === 'name') { me.name = e.target.value; store.set('name', e.target.value.trim()); }
  if (e.target.id === 'code') { const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5); e.target.value = v; ui.joinCode = v; }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'code') ACT.join();
});
document.addEventListener('change', e => { if (e.target.id === 'hint') send({ type: 'settings', s: { hint: e.target.checked } }); });

// hold-to-peek
const peekOn = e => { if (e.target.closest('#peek')) { e.preventDefault(); ui.peek = true; render(); } };
const peekOff = () => { if (ui.peek) { ui.peek = false; render(); } };
document.addEventListener('pointerdown', peekOn);
document.addEventListener('pointerup', peekOff);
document.addEventListener('pointercancel', peekOff);
document.addEventListener('contextmenu', e => { if (e.target.closest('#peek')) e.preventDefault(); });

window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (ui.screen === 'home') render(); });
window.addEventListener('appinstalled', () => { installEvt = null; toast('Imposter is installed'); });
window.addEventListener('beforeunload', () => { if (role === 'host' && H) store.set('hostRoom', { ...H, savedAt: Date.now() }); });

if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});

if (typeof Peer === 'undefined') ui.msg = 'Could not load the connection library. Check your internet connection and reload.';
render();
if (urlRoom && me.name.trim()) setTimeout(() => $('#code') && toast(`Tap Join to enter room ${urlRoom}`), 300);
