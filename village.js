// The Village: visitors see each other walk around a small drawn town, wave, and say friendly ready-made lines.
//   GET /village?a=animal&c=colour&f=first word&s=second word&p=1 to show a state   (a live connection, from the page only)
// Nobody can type anything here: a name is two numbers from the page's own word lists, and a line is the number of a
// ready-made one. Nothing is stored. Who is here lives only on the open connections, and is gone when they close.
//   visitor to town:  {m:[x,y]} walk there   {s:n} say line n   {e:n} a wave, a heart, a laugh, a dance or the bell
//   town to visitor:  {you:id, st:"Ohio", all:[...]}  {in:person}  {id,m}  {id,s}  {id,e}  {out:id}
import { DurableObject } from "cloudflare:workers";
import { placeOf } from "./letter.js";
export const TOWN = { w: 2800, top: 560, h: 1000, most: 60, network: 8, animals: 10, colours: 8, first: 66, second: 64, lines: 120, moves: 5 };
const whole = (v, n) => { const i = Number(v); return v !== null && v !== "" && Number.isInteger(i) && i >= 0 && i < n ? i : -1; };
// What a visitor asked for, or nothing if any of it is off the lists.
export function guest(q) {
  const g = { a: whole(q.get("a"), TOWN.animals), c: whole(q.get("c"), TOWN.colours), f: whole(q.get("f"), TOWN.first), s: whole(q.get("s"), TOWN.second) };
  return Object.values(g).includes(-1) ? null : g;
}
// One message from a visitor. Changes who they are (w) and answers with what the others should hear.
export function act(w, text, now) {
  // Twelve quick taps, then about one a second. Past that they are ignored.
  w.t = Math.min(12, w.t + (now - w.at) / 900); w.at = now;
  if (w.t < 1) return null;
  w.t--;
  let b; try { b = typeof text === "string" && text.length < 60 && JSON.parse(text); } catch {}
  if (!b || typeof b !== "object") return null;
  if (Array.isArray(b.m) && b.m.length === 2 && b.m.every(Number.isFinite)) {
    w.x = Math.round(Math.max(30, Math.min(TOWN.w - 30, b.m[0]))); w.y = Math.round(Math.max(TOWN.top, Math.min(TOWN.h - 40, b.m[1])));
    return { id: w.id, m: [w.x, w.y] };
  }
  if (Number.isInteger(b.s) && b.s >= 0 && b.s < TOWN.lines) return { id: w.id, s: b.s };
  if (Number.isInteger(b.e) && b.e >= 0 && b.e < TOWN.moves) return { id: w.id, e: b.e };
  return null;
}
const shown = w => ({ id: w.id, a: w.a, c: w.c, f: w.f, s: w.s, st: w.st, x: w.x, y: w.y });

export class Village extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // A quiet "still here" from each page, answered without waking the town.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("hi", "hi"));
  }
  // Everybody whose page has been heard from in the last two minutes. The rest are let go.
  here(now = Date.now()) {
    return this.ctx.getWebSockets().filter(s => {
      const w = s.deserializeAttachment(); if (!w || w.gone) return false;
      if (now - Math.max(w.at, +(this.ctx.getWebSocketAutoResponseTimestamp(s) || 0)) < 12e4) return true;
      this.leave(s); return false;
    });
  }
  tell(what, but) { const t = JSON.stringify(what); for (const s of this.ctx.getWebSockets()) if (s !== but && !s.deserializeAttachment()?.gone) try { s.send(t); } catch {} }
  leave(s) {
    const w = s.deserializeAttachment(); if (!w || w.gone) return;
    w.gone = 1; s.serializeAttachment(w);
    try { s.close(1000); } catch {}
    this.tell({ out: w.id }, s);
  }
  async fetch(req) {
    const q = new URL(req.url).searchParams, g = guest(q), now = Date.now(), net = req.headers.get("x-net") || "", all = this.here(now).map(s => s.deserializeAttachment());
    if (!g) return new Response("bad request", { status: 400 });
    const [mine, theirs] = Object.values(new WebSocketPair());
    if (all.length >= TOWN.most || all.filter(w => w.net === net).length >= TOWN.network) {
      theirs.accept(); theirs.send('{"full":1}'); theirs.close(1000);
      return new Response(null, { status: 101, webSocket: mine });
    }
    let id; do id = crypto.getRandomValues(new Uint32Array(1))[0]; while (all.some(w => w.id === id));
    const w = { ...g, id, st: q.get("p") === "1" ? req.headers.get("x-place") || "" : "", x: 1290 + id % 250, y: 760 + (id >>> 9) % 110, t: 12, at: now, net };
    this.ctx.acceptWebSocket(theirs); theirs.serializeAttachment(w);
    theirs.send(JSON.stringify({ you: id, st: w.st, all: [...all, w].map(shown) }));
    this.tell({ in: shown(w) }, theirs);
    return new Response(null, { status: 101, webSocket: mine });
  }
  async webSocketMessage(s, text) {
    const w = s.deserializeAttachment(); if (!w || w.gone) return;
    const news = act(w, text, Date.now());
    s.serializeAttachment(w);
    if (news) this.tell(news, s);
  }
  async webSocketClose(s) { this.leave(s); }
  async webSocketError(s) { this.leave(s); }
}
export async function village(req, env, network) {
  if (req.headers.get("upgrade") !== "websocket") return new Response("The Village is at andnowgoodnews.com/village", { status: 426 });
  if (!guest(new URL(req.url).searchParams)) return new Response("bad request", { status: 400 });
  const to = new Request(req), place = placeOf(req.cf);
  // The town itself never sees an internet address: only the state or country, and a scrambled form for the limit above.
  for (const k of ["cf-connecting-ip", "x-real-ip", "x-forwarded-for", "user-agent", "cookie"]) to.headers.delete(k);
  to.headers.set("x-place", place === "Unknown" ? "" : place); to.headers.set("x-net", await network(req.headers.get("cf-connecting-ip") || ""));
  return env.VILLAGE.get(env.VILLAGE.idFromName("town")).fetch(to);
}
