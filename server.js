// BIG SMOKE — hardened development WebSocket relay
// Still a relay prototype: production requires identity/auth, authoritative gameplay,
// persistent storage, moderation, TLS hosting, monitoring and load/security testing.
const WebSocket = require("ws");
const PORT = Number(process.env.PORT || 8080);
const MAX_PLAYERS = 64;
const MAX_COORD = 10000;
const MOVE_INTERVAL_MS = 80;
const MAX_SPEED_UNITS_PER_SEC = 95;
const CHAT_INTERVAL_MS = 900;
const MAX_CHAT_LENGTH = 120;
const MAX_MESSAGES_PER_SECOND = 30;
const allowedOrigins = (process.env.ALLOWED_ORIGINS || "")
  .split(",").map(s => s.trim()).filter(Boolean);
const wss = new WebSocket.Server({
  port: PORT,
  maxPayload: 2048,
  perMessageDeflate: false,
  verifyClient: ({ origin }, done) => {
    // If ALLOWED_ORIGINS is configured, reject browser origins not on the list.
    if (allowedOrigins.length && !allowedOrigins.includes(origin || "")) {
      done(false, 403, "Origin not allowed");
      return;
    }
    done(true);
  }
});
const players = new Map();
let nextId = 1;
function send(ws, data) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
}
function broadcast(data, exceptId = null) {
  for (const [id, p] of players) if (id !== exceptId) send(p.ws, data);
}
function validPosition(p) {
  return p && typeof p === "object" &&
    [p.x, p.y, p.z].every(v => typeof v === "number" && Number.isFinite(v)) &&
    Math.abs(p.x) <= MAX_COORD && Math.abs(p.z) <= MAX_COORD && Math.abs(p.y) <= 1000;
}
function cleanChat(value) {
  return String(value ?? "").replace(/[<>\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ").trim().slice(0, MAX_CHAT_LENGTH);
}
wss.on("connection", ws => {
  if (players.size >= MAX_PLAYERS) { ws.close(1013, "Server full"); return; }
  const id = `p${nextId++}`;
  const record = { ws, x: 0, y: 0, z: 0, lastMove: 0, lastChat: 0, messageWindow: Date.now(), messageCount: 0, alive: true };
  players.set(id, record);
  const snapshot = [...players.entries()].filter(([otherId]) => otherId !== id)
    .map(([otherId, p]) => ({ id: otherId, payload: { x: p.x, y: p.y, z: p.z } }));
  send(ws, { type: "welcome", id, serverVersion: "1.9-dev-relay", players: snapshot });
  broadcast({ type: "player_joined", id }, id);

  ws.on("message", raw => {
    let data;
    try { data = JSON.parse(raw.toString()); } catch { return; }
    if (!data || typeof data.type !== "string" || !["move", "chat"].includes(data.type)) return;
    const now = Date.now();
    if (now - record.messageWindow >= 1000) { record.messageWindow = now; record.messageCount = 0; }
    record.messageCount++;
    if (record.messageCount > MAX_MESSAGES_PER_SECOND) { ws.close(1008, "Message rate exceeded"); return; }
    if (data.type === "move") {
      const q = data.payload;
      if (!validPosition(q) || now - record.lastMove < MOVE_INTERVAL_MS) return;
      const elapsed = record.lastMove ? Math.max(0.08, (now - record.lastMove) / 1000) : 1;
      const distance = Math.hypot(q.x - record.x, q.y - record.y, q.z - record.z);
      // Prevent gross teleporting; this is a basic relay guard, not authoritative anti-cheat.
      if (record.lastMove && distance > MAX_SPEED_UNITS_PER_SEC * elapsed + 12) return;
      record.lastMove = now;
      record.x = q.x; record.y = q.y; record.z = q.z;
      broadcast({ type: "move", id, payload: { x: q.x, y: q.y, z: q.z } }, id);
    } else {
      if (now - record.lastChat < CHAT_INTERVAL_MS) return;
      record.lastChat = now;
      const rawText = data.payload && data.payload.text;
      if (typeof rawText !== "string") return;
      const text = cleanChat(rawText);
      if (text) broadcast({ type: "chat", id, payload: { text } });
    }
  });
  ws.on("pong", () => { record.alive = true; });
  const cleanup = () => {
    if (!players.has(id)) return;
    players.delete(id);
    broadcast({ type: "player_left", id });
  };
  ws.on("close", cleanup);
  ws.on("error", cleanup);
});
const heartbeat = setInterval(() => {
  for (const [id, p] of players) {
    if (!p.alive) {
      try { p.ws.terminate(); } catch {}
      players.delete(id);
      broadcast({ type: "player_left", id });
      continue;
    }
    p.alive = false;
    try { p.ws.ping(); } catch { p.ws.terminate(); }
  }
}, 30000);
wss.on("close", () => clearInterval(heartbeat));
process.on("SIGINT", () => { clearInterval(heartbeat); wss.close(() => process.exit(0)); });
process.on("SIGTERM", () => { clearInterval(heartbeat); wss.close(() => process.exit(0)); });
console.log(`BIG SMOKE relay listening on port ${PORT}`);
