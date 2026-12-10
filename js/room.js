// PeerJS networking for Me Right, adapted from one-percent's room.js.
// A plain, game-agnostic transport: it knows nothing about game.js. The Host
// (the shared screen) hands incoming { event, payload } requests to an
// `onMessage` callback and sends back whatever it returns as the ack; the
// phones are full peers that send requests (join, answer, rename).
// js/main.js decides what to push, using broadcastEach() so every phone gets
// its own redacted snapshot.

// Diagnostics (the native app forwards these to its log): connection steps and ICE candidate kinds.
const dbg = (t) => { try { console.log("[room] " + t); window.__mrLog && window.__mrLog(t); } catch { /* logging only */ } };
function trace(conn, who) {
  const pc = conn && conn.peerConnection;
  if (!pc) { dbg(`${who}: no peerConnection to trace`); return; }
  pc.addEventListener("iceconnectionstatechange", () => dbg(`${who} ice=${pc.iceConnectionState}`));
  pc.addEventListener("connectionstatechange", () => dbg(`${who} pc=${pc.connectionState}`));
  pc.addEventListener("icegatheringstatechange", () => dbg(`${who} gathering=${pc.iceGatheringState}`));
  pc.addEventListener("icecandidate", (e) => { if (e.candidate) dbg(`${who} cand ${e.candidate.type || "?"} ${e.candidate.protocol || ""} ${(e.candidate.address || e.candidate.candidate.split(" ")[4] || "").slice(0, 40)}`); });
  pc.addEventListener("icecandidateerror", (e) => dbg(`${who} candidate error ${e.errorCode} ${e.url || ""} ${e.errorText || ""}`));
}

const ID_PREFIX = "meright-room-"; // distinct from the sibling games' prefixes
// No lookalikes (0/O, 1/I/L) so codes survive being read aloud.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const ACK_TIMEOUT_MS = 10000;

function randomCode(len = 4) {
  let code = "";
  for (let i = 0; i < len; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

export function normalizeCode(raw) {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function peerUnavailable() {
  return typeof window === "undefined" || typeof window.Peer !== "function";
}

// By default rooms use the free public PeerJS broker. `?broker=host:port`
// points at a self-hosted peerjs-server instead (also how we test offline).
function peerOptions() {
  const broker = new URLSearchParams(window.location.search).get("broker");
  if (!broker) return { debug: 0 };
  const [host, port] = broker.split(":");
  return {
    host,
    port: Number(port) || (window.location.protocol === "https:" ? 443 : 80),
    path: "/",
    secure: window.location.protocol === "https:",
    debug: 0,
  };
}

// Host a room. `onMessage(playerId, event, payload)` is called for every
// incoming request and its return value is sent back as that request's ack.
// `onPeerClose(playerId)` fires when a connection drops.
//
// Resolves to:
//   code
//   broadcast(event, payload)         — same unsolicited push to every peer
//   broadcastEach(event, payloadFor)  — a push computed per-recipient, via
//                                       payloadFor(playerId); use this for
//                                       anything that must differ by viewer
//                                       (a state snapshot that includes
//                                       that player's own pending answer but
//                                       omits everyone else's)
//   close()                    — tear down the room
export function hostRoom({ onMessage, onPeerClose, onError, onStatus = () => {} }, attempt = 0) {
  return new Promise((resolve, reject) => {
    if (peerUnavailable()) {
      reject(new Error("Room service failed to load. Check your connection and reload."));
      return;
    }
    const code = randomCode();
    const peer = new Peer(ID_PREFIX + code, peerOptions());
    const conns = new Map(); // playerId (conn.peer) -> conn
    let settled = false;

    peer.on("open", (id) => {
      dbg(`host peer open ${id}`);
      if (settled) { onStatus(true, "Room service reconnected."); return; } // re-registered after a drop
      settled = true;
      // Joiners use this to notice a host that has gone quiet.
      const pinger = setInterval(() => {
        if (peer.destroyed) { clearInterval(pinger); return; }
        const data = JSON.stringify({ event: "ping" });
        for (const conn of conns.values()) if (conn.open) { try { conn.send(data); } catch { /* dropped */ } }
      }, 5000);
      resolve({
        code,
        broadcast(event, payload) {
          const data = JSON.stringify({ event, payload });
          for (const conn of conns.values()) {
            if (conn.open) conn.send(data);
          }
        },
        broadcastEach(event, payloadFor) {
          for (const [playerId, conn] of conns.entries()) {
            if (conn.open) conn.send(JSON.stringify({ event, payload: payloadFor(playerId) }));
          }
        },
        close() {
          peer.destroy();
        },
      });
    });

    peer.on("connection", (conn) => {
      const playerId = conn.peer;
      dbg(`host: incoming connection from ${playerId}`);
      trace(conn, "host");
      conn.on("error", (e) => dbg(`host conn error ${e && e.type}`));
      conn.on("open", () => {
        conns.set(playerId, conn);
      });
      conn.on("data", (data) => {
        let msg;
        try {
          msg = JSON.parse(data);
        } catch {
          return; // ignore malformed input from strangers
        }
        if (!msg || typeof msg.event !== "string") return;
        if (msg.event === "bye") {
          drop();
          return;
        }
        const res = onMessage(playerId, msg.event, msg.payload);
        if (conn.open) conn.send(JSON.stringify({ reqId: msg.reqId, res }));
      });
      const drop = () => {
        if (!conns.has(playerId)) return;
        conns.delete(playerId);
        onPeerClose(playerId);
      };
      conn.on("close", drop);
      conn.on("error", drop);
    });

    // The broker connection can drop (Wi-Fi blip, app briefly in the background). While it is down the room
    // cannot be found, so keep re-attaching under the same id until it is back or the room is closed.
    const keepRegistered = () => {
      if (peer.destroyed || !peer.disconnected) return;
      try { peer.reconnect(); } catch { /* retried on the next tick */ }
    };
    peer.on("disconnected", () => { dbg("host peer disconnected from broker"); onStatus(false, "Lost the room service. Reconnecting. New players cannot join until it is back."); setTimeout(keepRegistered, 1000); });
    const watchdog = setInterval(() => { if (peer.destroyed) clearInterval(watchdog); else keepRegistered(); }, 4000);
    for (const ev of ["online", "focus", "pageshow"]) window.addEventListener(ev, keepRegistered);
    document.addEventListener("visibilitychange", keepRegistered);
    peer.on("close", () => clearInterval(watchdog));

    peer.on("error", (err) => {
      dbg(`host peer error ${err.type}: ${err.message}`);
      if (!settled && err.type === "unavailable-id" && attempt < 5) {
        // Code collision on the broker — roll a new one.
        peer.destroy();
        hostRoom({ onMessage, onPeerClose, onError, onStatus }, attempt + 1).then(resolve, reject);
      } else if (!settled) {
        peer.destroy();
        reject(new Error("Could not reach the room service. A working room is required to play — see README."));
      } else {
        onError("Room connection lost. Reload this screen to reconnect.");
      }
    });
  });
}

// Join a room as a non-host player. `onPush(event, payload)` fires for every
// unsolicited broadcast from the Host (state, roomClosed).
// `onClose(message)` fires when the connection ends.
//
// Resolves to:
//   id                                     this player's peer id
//   send(event, payload) -> Promise<res>   request/ack round trip to the Host
//   close()
export function joinRoom(code, { onPush, onClose }) {
  return new Promise((resolve, reject) => {
    if (peerUnavailable()) {
      reject(new Error("Room service failed to load. Check your connection and reload."));
      return;
    }
    const peer = new Peer(peerOptions());
    const pending = new Map(); // reqId -> { resolve, reject, timer }
    let settled = false;
    let reqSeq = 0;
    let lastSeen = Date.now(), pings = false, dead = false, watchdog = null;
    const lose = (msg) => { if (dead) return; dead = true; clearInterval(watchdog); onClose(msg); };

    peer.on("open", (myId) => {
      dbg(`join peer open ${myId}; connecting to ${normalizeCode(code)}`);
      const conn = peer.connect(ID_PREFIX + normalizeCode(code), { reliable: true });
      trace(conn, "join");
      conn.on("error", (e) => dbg(`join conn error ${e && e.type}`));
      // The room was found but the direct connection never opened (a network that blocks peer-to-peer, for example).
      const connectTimer = setTimeout(() => {
        if (settled) return;
        peer.destroy();
        reject(new Error("Found the room but could not connect to the host. Check both devices are online, or try another network."));
      }, 20000);
      conn.on("open", () => {
        clearTimeout(connectTimer);
        settled = true;
        // Newer hosts ping every 5 s. If they go quiet for 20 s the host is gone, even when the socket never reports it.
        watchdog = setInterval(() => { if (pings && Date.now() - lastSeen > 20000) lose("Lost contact with the host."); }, 5000);
        window.addEventListener("pagehide", () => {
          try { conn.send(JSON.stringify({ event: "bye" })); } catch { /* leaving anyway */ }
        });
        resolve({
          id: peer.id,
          send(event, payload) {
            return new Promise((res, rej) => {
              const reqId = ++reqSeq;
              const timer = setTimeout(() => {
                pending.delete(reqId);
                rej(new Error("The host didn't respond — check your connection and try again."));
              }, ACK_TIMEOUT_MS);
              pending.set(reqId, { resolve: res, reject: rej, timer });
              conn.send(JSON.stringify({ reqId, event, payload }));
            });
          },
          close() {
            peer.destroy();
          },
        });
      });
      conn.on("data", (data) => {
        lastSeen = Date.now();
        let msg;
        try {
          msg = JSON.parse(data);
        } catch {
          return;
        }
        if (msg && msg.event === "ping") { pings = true; return; }
        if (msg && msg.reqId !== undefined && pending.has(msg.reqId)) {
          const { resolve: res, timer } = pending.get(msg.reqId);
          clearTimeout(timer);
          pending.delete(msg.reqId);
          res(msg.res);
        } else if (msg && typeof msg.event === "string") {
          onPush(msg.event, msg.payload);
        }
      });
      conn.on("close", () => {
        if (settled) lose("The host closed the room.");
        peer.destroy();
      });
    });

    peer.on("error", (err) => {
      dbg(`join peer error ${err.type}: ${err.message}`);
      peer.destroy();
      if (settled) {
        lose("Room connection lost.");
      } else if (err.type === "peer-unavailable") {
        reject(new Error(`No room found with code ${normalizeCode(code)}. Double-check it with the host.`));
      } else {
        reject(new Error("Could not reach the room service. Try again in a moment."));
      }
    });
  });
}
