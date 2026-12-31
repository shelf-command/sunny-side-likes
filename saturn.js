// Two Jumps from Saturn for real callers. Each galaxy is one row, and every move is checked here.
//   POST /saturn {"key": the caller's secret code, "do": what, "a": detail, "name": handle, only to join}
// Callers are the same made-up handles as in the other shared games: see ship.js.
import { CODE, dayOf, enroll, hash } from "./ship.js";
import { keepState } from "./jack.js";
import { board, catchUp, newGalaxy, rich, serve, view } from "./saturn/engine.js";
export const SATURN_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS galaxies (n INTEGER PRIMARY KEY, v INTEGER NOT NULL, tok TEXT, body TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS pilots (id INTEGER PRIMARY KEY, gal INTEGER)",
  // Who followed the trail, and who was richest when a galaxy closed.
  "CREATE TABLE IF NOT EXISTS trails (n INTEGER PRIMARY KEY, who INTEGER NOT NULL, day INTEGER NOT NULL, days INTEGER NOT NULL, first INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS richest (n INTEGER PRIMARY KEY, who INTEGER NOT NULL, day INTEGER NOT NULL, worth INTEGER NOT NULL)",
];
const GALAXIES = 5, rnd = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
const DO = ["hello", "join", "go", "fly", "buy", "sell", "ship", "fix", "hint", "settle", "grow", "load", "wave", "raid", "beacon", "face", "seen", "board", "state"];
export async function saturn(req, env, network, now = Date.now()) {
  const text = await req.text();
  let b; try { b = text.length < 300 && JSON.parse(text); } catch {}
  if (!b || typeof b.key !== "string" || !CODE.test(b.key) || !DO.includes(b.do)) return [400, { error: "bad request" }];
  const db = env.DB, h = await hash(b.key), today = dayOf(now);
  const find = () => db.prepare("SELECT c.id, c.name, p.gal, g.v, g.body FROM callers c LEFT JOIN pilots p ON p.id = c.id LEFT JOIN galaxies g ON g.n = p.gal WHERE c.h = ?").bind(h).first();
  let c = await find();
  if (!c && b.do === "join") { const no = await enroll(req, env, network, b.name, h, today); if (no) return no; c = await find(); }
  if (!c) return [404, { error: "unknown", t: "Nobody here knows that code." }];
  await keepState(db, c.id, req.cf, b);
  if (b.do === "board" || b.do === "state") return [200, await boards(db, c, today)];
  const id = "p" + c.id;
  for (let tries = 0, n = c.gal || 1; tries < 16; tries++) {
    const row = c.gal === n && c.body && !tries ? c : await db.prepare("SELECT v, body FROM galaxies WHERE n = ?").bind(n).first(), ended = [];
    const S = row ? catchUp(JSON.parse(row.body), today, rnd, ended) : newGalaxy(rnd, 1, today); let moved = false;
    if (!S.P[id]) { if (!board(S, id, c.name)) { if (++n > GALAXIES) return [503, { error: "full", t: "Every galaxy is full today. Please call back tomorrow." }]; continue; } moved = true; }
    S.P[id].name = c.name;   // the owner's handle may have changed
    // A move made on yesterday's galaxy means nothing in a brand new one.
    const { msg, E } = serve(S, id, moved || ended.length ? "hello" : b.do, b.a, rnd), tok = crypto.randomUUID(), body = JSON.stringify(S), saved = "EXISTS (SELECT 1 FROM galaxies WHERE n = ? AND tok = ?)";
    // The galaxy and the record books change together or not at all.
    const done = await db.batch([row ? db.prepare("UPDATE galaxies SET v = v + 1, tok = ?, body = ? WHERE n = ? AND v = ?").bind(tok, body, n, row.v) : db.prepare("INSERT OR IGNORE INTO galaxies VALUES (?, 1, ?, ?)").bind(n, tok, body),
      ...(c.gal === n ? [] : [db.prepare(`INSERT INTO pilots (id, gal) SELECT ?, ? WHERE ${saved} ON CONFLICT (id) DO UPDATE SET gal = excluded.gal`).bind(c.id, n, n, tok)]),
      ...ended.flat().map(x => db.prepare(`INSERT INTO richest (who, day, worth) SELECT ?, ?, ? WHERE ${saved}`).bind(+x.id.slice(1), today, x.worth, n, tok)),
      ...(E.found ? [db.prepare(`INSERT INTO trails (who, day, days, first) SELECT ?, ?, ?, ? WHERE ${saved}`).bind(c.id, today, E.found.days, +E.found.first, n, tok)] : [])]);
    if (!done[0].meta.changes) { await new Promise(r => setTimeout(r, 15 + rnd() * 60)); continue; }   // someone else moved first: look again
    return [200, { S: view(S, id), msg, moved: moved && (c.gal ? "again" : "new") }];
  }
  return [503, { error: "busy", t: "The line is busy. Try that again." }];
}
async function boards(db, c, today) {
  const g = await db.prepare("SELECT body FROM galaxies WHERE n = ?").bind(c.gal || 1).first(), L = g ? rich(JSON.parse(g.body)) : [], top = L.slice(0, 10), ids = top.map(x => +x.id.slice(1));
  const [states, trails, richest, own] = await db.batch([
    db.prepare(`SELECT id, st FROM jackstates WHERE id IN (${ids.map(() => "?").join() || "NULL"})`).bind(...ids),
    db.prepare("SELECT t.who, c.name, s.st, t.day, t.days, t.first FROM trails t JOIN callers c ON c.id = t.who LEFT JOIN jackstates s ON s.id = t.who ORDER BY t.n DESC LIMIT 10"),
    db.prepare("SELECT r.who, c.name, s.st, r.day, r.worth FROM richest r JOIN callers c ON c.id = r.who LEFT JOIN jackstates s ON s.id = r.who ORDER BY r.n DESC LIMIT 9"),
    db.prepare("SELECT st, hide FROM jackstates WHERE id = ?").bind(c.id)]);
  const st = Object.fromEntries(states.results.map(r => [r.id, r.st])), me = "p" + c.id, i = L.findIndex(x => x.id === me);
  return { top: top.map(x => ({ name: x.name, st: st[x.id.slice(1)] || "", best: x.worth, me: x.id === me })), place: i + 1, best: L[i]?.worth || 0, st: own.results[0]?.st || "", hide: !!own.results[0]?.hide,
    trails: trails.results.map(r => ({ name: r.name, st: r.st || "", ago: today - r.day, days: r.days, first: !!r.first, me: r.who === c.id })), richest: richest.results.map(r => ({ name: r.name, st: r.st || "", ago: today - r.day, best: r.worth, me: r.who === c.id })) };
}
