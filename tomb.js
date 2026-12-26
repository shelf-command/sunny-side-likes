// The Tomb of King Tut for real callers. Each tomb is one row, and every move is checked here.
//   POST /tomb {"key": the caller's secret code, "do": what, "a": detail, "name": handle, only to join}
// Callers are the same made-up handles as in the other shared games: see ship.js.
import { CODE, dayOf, enroll, hash } from "./ship.js";
import { keepState } from "./jack.js";
import { board, catchUp, newTomb, serve, view } from "./tomb/engine.js";
export const TOMB_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS tombs (n INTEGER PRIMARY KEY, v INTEGER NOT NULL, tok TEXT, body TEXT NOT NULL)",
  // best: the most gold carried out at one time. total: all of it.
  "CREATE TABLE IF NOT EXISTS diggers (id INTEGER PRIMARY KEY, tomb INTEGER, best INTEGER NOT NULL DEFAULT 0, bestday INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0, finds INTEGER NOT NULL DEFAULT 0)",
  "CREATE INDEX IF NOT EXISTS diggers_best ON diggers (best)",
  "CREATE TABLE IF NOT EXISTS kings (n INTEGER PRIMARY KEY, who INTEGER NOT NULL, mate TEXT, day INTEGER NOT NULL, days INTEGER NOT NULL)",
];
const TOMBS = 8, rnd = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
const DO = ["hello", "join", "enter", "go", "take", "leave", "cast", "offer", "answer", "split", "face", "riddle", "reply", "weigh", "out", "open", "seen", "board", "state"];
export async function tomb(req, env, network, now = Date.now()) {
  const text = await req.text();
  let b; try { b = text.length < 300 && JSON.parse(text); } catch {}
  if (!b || typeof b.key !== "string" || !CODE.test(b.key) || !DO.includes(b.do)) return [400, { error: "bad request" }];
  const db = env.DB, h = await hash(b.key), today = dayOf(now);
  const find = () => db.prepare("SELECT c.id, c.name, d.tomb, d.best, d.bestday, d.total, d.finds, t.v, t.body FROM callers c LEFT JOIN diggers d ON d.id = c.id LEFT JOIN tombs t ON t.n = d.tomb WHERE c.h = ?").bind(h).first();
  let c = await find();
  if (!c && b.do === "join") { const no = await enroll(req, env, network, b.name, h, today); if (no) return no; c = await find(); }
  if (!c) return [404, { error: "unknown", t: "Nobody here knows that code." }];
  await keepState(db, c.id, req.cf, b);
  if (b.do === "board" || b.do === "state") return [200, await boards(db, c, today)];
  const id = "p" + c.id;
  for (let tries = 0, n = c.tomb || 1; tries < 16; tries++) {
    const row = c.tomb === n && c.body && !tries ? c : await db.prepare("SELECT v, body FROM tombs WHERE n = ?").bind(n).first();
    const S = row ? catchUp(JSON.parse(row.body), today, rnd) : newTomb(rnd, 1, today); let moved = false;
    if (!S.P[id]) { if (!board(S, id, c.name)) { if (++n > TOMBS) return [503, { error: "full", t: "Every tomb is full today. Please call back tomorrow." }]; continue; } moved = true; }
    S.P[id].name = c.name;   // the owner's handle may have changed
    const { msg, E } = serve(S, id, moved ? "hello" : b.do, b.a, rnd), tok = crypto.randomUUID(), body = JSON.stringify(S), saved = "EXISTS (SELECT 1 FROM tombs WHERE n = ? AND tok = ?)";
    // The tomb and the record books change together or not at all.
    const done = await db.batch([row ? db.prepare("UPDATE tombs SET v = v + 1, tok = ?, body = ? WHERE n = ? AND v = ?").bind(tok, body, n, row.v) : db.prepare("INSERT OR IGNORE INTO tombs VALUES (?, 1, ?, ?)").bind(n, tok, body),
      ...(c.tomb === n ? [] : [db.prepare(`INSERT INTO diggers (id, tomb) SELECT ?, ? WHERE ${saved} ON CONFLICT (id) DO UPDATE SET tomb = excluded.tomb`).bind(c.id, n, n, tok)]),
      ...E.bank.map(x => db.prepare(`UPDATE diggers SET total = total + ?1, bestday = CASE WHEN ?1 > best THEN ?2 ELSE bestday END, best = MAX(best, ?1) WHERE id = ?3 AND EXISTS (SELECT 1 FROM tombs WHERE n = ?4 AND tok = ?5)`).bind(x.gold, today, +x.id.slice(1), n, tok)),
      ...(E.found ? [db.prepare(`INSERT INTO kings (who, mate, day, days) SELECT ?, ?, ?, ? WHERE ${saved}`).bind(c.id, E.found.mate, today, E.found.days, n, tok),
        db.prepare(`UPDATE diggers SET finds = finds + 1 WHERE id IN (?, ?) AND ${saved}`).bind(c.id, /^p\d+$/.test(E.found.mate || "") ? +E.found.mate.slice(1) : 0, n, tok)] : [])]);
    if (!done[0].meta.changes) { await new Promise(r => setTimeout(r, 15 + rnd() * 60)); continue; }   // someone else moved first: look again
    const mine = E.bank.filter(x => x.id === id).map(x => x.gold), best = Math.max(c.best || 0, ...mine);
    return [200, { S: view(S, id), msg, moved: moved && (c.tomb ? "again" : "new"), best, record: mine.some(x => x > (c.best || 0)), total: (c.total || 0) + mine.reduce((a, x) => a + x, 0), finds: (c.finds || 0) + (E.found ? 1 : 0) }];
  }
  return [503, { error: "busy", t: "The line is busy. Try that again." }];
}
async function boards(db, c, today) {
  const [top, kings, own, over] = await db.batch([
    db.prepare("SELECT d.id, c.name, s.st, d.best FROM diggers d JOIN callers c ON c.id = d.id LEFT JOIN jackstates s ON s.id = d.id WHERE d.best > 0 ORDER BY d.best DESC, d.bestday, d.id LIMIT 10"),
    db.prepare("SELECT k.who, c.name, s.st, k.day, k.days, COALESCE((SELECT name FROM callers WHERE 'p' || id = k.mate), k.mate) AS mate, k.mate = 'p' || ?1 AS withme FROM kings k JOIN callers c ON c.id = k.who LEFT JOIN jackstates s ON s.id = k.who ORDER BY k.n DESC LIMIT 10").bind(c.id),
    db.prepare("SELECT st, hide FROM jackstates WHERE id = ?").bind(c.id),
    db.prepare("SELECT COUNT(*) AS n FROM diggers WHERE best > ?").bind(c.best || 0)]);
  return { top: top.results.map(r => ({ name: r.name, st: r.st || "", best: r.best, me: r.id === c.id })), kings: kings.results.map(r => ({ name: r.name, st: r.st || "", mate: r.mate, ago: today - r.day, days: r.days, me: r.who === c.id || !!r.withme })), st: own.results[0]?.st || "", hide: !!own.results[0]?.hide, best: c.best || 0, place: c.best ? over.results[0].n + 1 : 0 };
}
