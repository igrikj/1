// Rooms for up to four cats. Every client publishes only its own state; the longest-present one also
// publishes the match (level, seed, pigeon). Three carriers: the page host's rooms, a small WebSocket
// relay for self-hosting, and BroadcastChannel for several tabs on one machine.
const clean = (s, n = 16) => String(s ?? '').replace(/[^\p{L}\p{N} _.\-!]/gu, '').trim().slice(0, n);
export const cleanName = clean;
export const num = (v, a = -1e4, b = 1e4, d = 0) => typeof v === 'number' && isFinite(v) ? Math.min(b, Math.max(a, v)) : d;

class ClaudeRoom { // inside a published page: a named room of everyone who typed the same code
  static async open(code) {
    if (!window.claude?.use) return null;
    const room = await Promise.race([window.claude.use('room'), new Promise(r => setTimeout(() => r(null), 15000))]); if (!room) return null;
    return new ClaudeRoom(await room.join('cats-' + code.toLowerCase()));
  }
  constructor(h) { this.h = h; this.id = this.me()?.peer || 'me'; h.onPeers(() => { this.id = this.me()?.peer || this.id; }, () => { this.dead = true; }); }
  me() { return this.h.peers().find(p => p.sameTab); }
  send(o) { this.h.presence(o).catch(() => { }); }
  peers() { return this.h.peers().filter(p => !p.sameTab && p.kind === 'viewer' && p.presence?.v).map(p => ({ id: p.peer, s: p.presence })); }
  close() { this.h.leave().catch(() => { }); }
}
class Socket {
  static open(code) { return new Promise(ok => { const base = window.CATS_WS || (/^https?:$/.test(location.protocol) ? location.protocol.replace('http', 'ws') + '//' + location.host + '/ws' : ''); if (!base) return ok(null); let ws; try { ws = new WebSocket(base + '?room=' + encodeURIComponent(code)); } catch { return ok(null); } const t = setTimeout(() => { ok(null); ws.close(); }, 3500); ws.onerror = () => { clearTimeout(t); ok(null); }; ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.t === 'full') { clearTimeout(t); ok('full'); ws.close(); } if (m.t === 'hi') { clearTimeout(t); ok(new Socket(ws, String(m.id))); } }; }); }
  constructor(ws, id) { this.ws = ws; this.id = id; this.m = new Map(); ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.t === 's' && m.s && typeof m.s === 'object') this.m.set(String(m.id), { s: m.s, t: performance.now() }); if (m.t === 'bye') this.m.delete(String(m.id)); }; ws.onclose = () => { this.dead = true; }; }
  send(o) { if (this.ws.readyState === 1 && this.ws.bufferedAmount < 65536) this.ws.send(JSON.stringify(o)); }
  peers() { const n = performance.now(), a = []; for (const [id, p] of this.m) if (n - p.t < 8000) a.push({ id, s: p.s }); return a; }
  close() { this.ws.close(); }
}
class Tabs {
  static async open(code) { if (!window.BroadcastChannel) return null; let c; try { c = new BroadcastChannel('cats-' + code); } catch { return null; } return new Tabs(c); }
  constructor(c) { this.c = c; this.id = Math.random().toString(36).slice(2, 10); this.m = new Map(); c.onmessage = e => { const m = e.data; if (!m || m.id === this.id) return; if (m.bye) this.m.delete(m.id); else if (m.s) this.m.set(String(m.id), { s: m.s, t: performance.now() }); }; this.local = true; }
  send(o) { this.c.postMessage({ id: this.id, s: o }); } peers() { const n = performance.now(), a = []; for (const [id, p] of this.m) if (n - p.t < 5000) a.push({ id, s: p.s }); return a; } close() { this.c.postMessage({ id: this.id, bye: 1 }); this.c.close(); }
}
export async function connect(code) { for (const K of [ClaudeRoom, Socket, Tabs]) { let c = null; try { c = await K.open(code); } catch (e) { console.info('net:', K.name, e?.message || e); } if (c) return c; } return null; }
export const makeCode = () => { const A = 'ABCEHKMPTX3479'; let s = ''; for (let i = 0; i < 4; i++) s += A[Math.random() * A.length | 0]; return s; };
export const cleanCode = s => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
