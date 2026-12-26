// Playing together. Everything travels as "presence": each page tells its own present state about 15 times a second, nobody keeps history.
// The page that joined first runs the friends and the story (Game.snapshot), the others send their own body and actions (Game.mine).
import { IDS } from './game.js';
// inside claude.ai the `room` capability connects people; ?net=bc connects two tabs of one browser, for tests
async function open(code) {
  if (new URLSearchParams(location.search).get('net') === 'bc') return local(code);
  const room = await Promise.race([window.claude?.use?.('room') ?? null, new Promise((r) => setTimeout(r, 9000, null))]).catch(() => null);
  if (!room) return null;
  const j = await room.join('les-' + code);
  return {
    set: (p) => j.presence(p).catch(() => {}),
    peers: () =>
      j
        .peers()
        .filter((p) => p.kind === 'viewer')
        .map((p) => ({ id: p.peer, me: p.sameTab, d: p.presence })),
    leave: () => j.leave?.(),
  };
}
function local(code) {
  const c = new BroadcastChannel('fog4-' + code),
    id = Math.random().toString(36).slice(2, 10),
    all = {};
  let mine = {};
  c.onmessage = (e) => (all[e.data.id] = { id: e.data.id, d: e.data.d, t: e.data.bye ? 0 : Date.now() });
  addEventListener('pagehide', () => c.postMessage({ id, bye: 1, d: {} }));
  setInterval(() => c.postMessage({ id, d: mine }), 400);
  return {
    set: (p) => {
      mine = { ...mine, ...p };
      for (const k in mine) if (mine[k] === null) delete mine[k];
      c.postMessage({ id, d: mine });
    },
    peers: () => [{ id, me: true, d: mine }, ...Object.values(all).filter((p) => Date.now() - p.t < 4000)],
    leave: () => c.postMessage({ id, bye: 1, d: {} }),
  };
}
export async function canPlayTogether() {
  if (new URLSearchParams(location.search).get('net') === 'bc') return true;
  try {
    return !!(await window.claude?.use?.('room'));
  } catch {
    return false;
  }
}
export class Net {
  static async join(code, char) {
    const link = await open(code);
    if (!link) return null;
    const n = new Net();
    n.link = link;
    n.born = Date.now();
    n.char = char;
    n.live = false;
    n.next = 0;
    n.known = new Set();
    link.set({ j: n.born, c: char, on: 0 });
    return n;
  }
  // people here, the first to come leads; two who want the same friend: the earlier one gets it
  people() {
    const L = this.link
      .peers()
      .filter((p) => p.me || (p.d && typeof p.d.j === 'number' && isFinite(p.d.j)))
      .map((p) => ({ id: String(p.id), me: p.me, j: p.me ? this.born : p.d.j, c: IDS.includes(p.d.c) ? p.d.c : IDS[0], d: p.d }))
      .sort((a, b) => a.j - b.j || (a.id < b.id ? -1 : 1))
      .slice(0, 4);
    const used = new Set();
    for (const p of L) {
      if (used.has(p.c)) p.c = IDS.find((i) => !used.has(i));
      used.add(p.c);
    }
    return L;
  }
  pick(c) {
    this.char = c;
    this.link.set({ c });
  }
  // from here on everyone keeps the friend they play, whoever leaves
  start() {
    this.live = true;
    const me = this.people().find((p) => p.me);
    if (me) this.pick(me.c);
  }
  // keeps the game in step; returns 'full' if there is no place left
  sync(G, now) {
    const L = this.people(),
      my = L.find((p) => p.me);
    if (!my) return 'full';
    const lead = L.find((p) => p.d.on || p.me),
      host = lead?.me || !L.some((p) => !p.me && p.d.on);
    if (host && !G.host) {
      G.host = true;
      G.adopt();
    } else if (!host) G.host = false;
    if (my.c !== G.id) G.swap(my.c);
    const here = new Set();
    for (const p of L)
      if (!p.me && p.d.on) {
        here.add(p.c);
        if (p === lead) G.fromHost(p.d.s);
        G.fromPeer(p.c, p.d.m);
      }
    for (const c of this.known) if (!here.has(c)) G.release(c);
    this.known = here;
    if (now > this.next) {
      this.next = now + 66;
      this.link.set({ on: 1, m: G.mine(), s: G.host ? G.snapshot() : null });
    }
    return '';
  }
  leave() {
    this.link.leave();
  }
}
