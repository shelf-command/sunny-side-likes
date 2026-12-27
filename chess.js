// Chess by phone call: callers play each other, a move at a time, over days if they like.
//   POST /chess {"key": the caller's secret code, "do": what, "a": detail, "name": handle, only to join}
// Every move is checked here. Games against the house stay on the caller's own phone and never reach this file.
// Callers are the same made-up handles as in the other shared games: see ship.js.
import { CODE, dayOf, enroll, hash } from "./ship.js";
import { keepState } from "./jack.js";
import { START, ending, keyOf, legal, loneKing, play } from "./chess/engine.js";
export const CHESS_SCHEMA = [
  // w, b: the two callers; the one who starts a game waits as Black, so whoever picks it up can move at once.
  // st: 0 waiting for a second player, 1 being played, 2 over. code: for a game with a friend. guest: a rematch offered to one caller.
  // at: when the clock last started. hist: a JSON list of moves. body: the position and the small stuff.
  "CREATE TABLE IF NOT EXISTS chess (id INTEGER PRIMARY KEY, v INTEGER NOT NULL DEFAULT 1, st INTEGER NOT NULL DEFAULT 0, w INTEGER, b INTEGER, code TEXT UNIQUE, guest INTEGER, at INTEGER NOT NULL, won TEXT, counted INTEGER NOT NULL DEFAULT 0, tok TEXT, body TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS chess_w ON chess (w, st)", "CREATE INDEX IF NOT EXISTS chess_b ON chess (b, st)", "CREATE INDEX IF NOT EXISTS chess_st ON chess (st, at)", "CREATE INDEX IF NOT EXISTS chess_guest ON chess (guest)",
  "CREATE TABLE IF NOT EXISTS chessers (id INTEGER PRIMARY KEY, w INTEGER NOT NULL DEFAULT 0, l INTEGER NOT NULL DEFAULT 0, d INTEGER NOT NULL DEFAULT 0, last INTEGER NOT NULL DEFAULT 0)",
];
const HOUR = 36e5, DAY = 24 * HOUR, MOVE = 3 * DAY, WAIT = 14 * DAY, KEEP = 30 * DAY, GAMES = 5, LINES = 8, EARLY = 10, PAIR = 3;
const DO = ["hello", "join", "list", "play", "friend", "code", "cancel", "game", "look", "move", "resign", "draw", "nodraw", "say", "again", "board", "state"];
const AZ = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", short = () => [...crypto.getRandomValues(new Uint8Array(6))].map(x => AZ[x % 32]).join("");
const fresh = () => JSON.stringify({ s: START, seen: [keyOf(START)], mv: [], say: {}, off: null, saw: {} });
const mate = (r, id) => r.w === id ? r.b : r.w;
// The statements that end a game and, if it counts, mark both callers' records. Everything after the first line waits on it.
function finish(db, r, G, how, won, now) {
  if (how === "late" && loneKing(G.s, won)) won = null;                       // nobody can win with only a king
  const tok = crypto.randomUUID(), n = G.mv.length;
  // A game given up in its first few moves is called off. So that two friends can't pile up wins, only so many count each week.
  const real = !((how === "late" || how === "quit") && n < EARLY); if (!real) won = null;
  G.how = real ? how : "off"; G.off = null; G.end = now; delete G.seen;
  const mine = "EXISTS (SELECT 1 FROM chess WHERE id = ?1 AND tok = ?2 AND counted = 1)", day = dayOf(now);
  const mark = (id, k) => db.prepare(`INSERT INTO chessers (id, ${k}, last) SELECT ?3, 1, ?4 WHERE ${mine} ON CONFLICT (id) DO UPDATE SET ${k} = ${k} + 1, last = ?4`).bind(r.id, tok, id, day);
  return [db.prepare("UPDATE chess SET v = v + 1, st = 2, at = ?1, won = ?2, tok = ?3, body = ?4, counted = ?5 AND (SELECT COUNT(*) FROM chess x WHERE x.st = 2 AND x.counted = 1 AND x.at > ?6 AND (x.w = ?7 AND x.b = ?8 OR x.w = ?8 AND x.b = ?7)) < ?9 WHERE id = ?10 AND v = ?11")
    .bind(now, won, tok, JSON.stringify(G), +real, now - 7 * DAY, r.w, r.b, PAIR, r.id, r.v), mark(r.w, won === "w" ? "w" : won ? "l" : "d"), mark(r.b, won === "b" ? "w" : won ? "l" : "d")];
}
// Games whose three days ran out, whoever is looking.
async function late(db, rows, now) {
  const L = rows.filter(r => r.st === 1 && now - r.at > MOVE); if (!L.length) return false;
  for (const r of L) { const G = JSON.parse(r.body); await db.batch(finish(db, r, G, "late", G.s.t === "w" ? "b" : "w", now)); }
  return true;
}
export async function tidyChess(env, now = Date.now()) {
  const db = env.DB;
  await late(db, (await db.prepare("SELECT * FROM chess WHERE st = 1 AND at < ? LIMIT 40").bind(now - MOVE).all()).results, now);
  await db.batch([db.prepare("DELETE FROM chess WHERE st = 0 AND at < ?").bind(now - WAIT), db.prepare("DELETE FROM chess WHERE st = 2 AND at < ?").bind(now - KEEP)]);
}

export async function chess(req, env, network, now = Date.now()) {
  const text = await req.text();
  let b; try { b = text.length < 300 && JSON.parse(text); } catch {}
  if (!b || typeof b.key !== "string" || !CODE.test(b.key) || !DO.includes(b.do)) return [400, { error: "bad request" }];
  const db = env.DB, h = await hash(b.key), today = dayOf(now), find = () => db.prepare("SELECT id, name FROM callers WHERE h = ?").bind(h).first();
  let c = await find();
  if (!c && b.do === "join") { const no = await enroll(req, env, network, b.name, h, today); if (no) return no; c = await find(); }
  if (!c) return [404, { error: "unknown", t: "Nobody here knows that code." }];
  if (b.do !== "look") await keepState(db, c.id, req.cf, b);
  if (b.do === "board" || b.do === "state") return [200, await board(db, c.id)];
  const id = c.id, a = Array.isArray(b.a) ? b.a : [b.a], one = n => db.prepare("SELECT * FROM chess WHERE id = ? AND (w = ? OR b = ?)").bind(Number.isInteger(n) ? n : 0, id, id).first();
  const home = async msg => [200, { ...await list(db, c, now), msg: msg || null }], show = async (r, msg) => [200, { ...await view(db, r, id, now), msg: msg || null }];
  const gone = "That game is not here any more.", most = `You can have ${GAMES} games going at once. Finish one first.`;
  const going = async () => (await db.prepare("SELECT COUNT(*) AS n FROM chess WHERE st < 2 AND (w = ?1 OR b = ?1)").bind(id).first()).n;
  if (["hello", "join", "list"].includes(b.do)) return home();

  // ---- Finding a game
  if (b.do === "play" || b.do === "code") {
    const code = b.do === "code" && String(b.a || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (code !== false && code.length !== 6) return home("A game code is 6 letters and numbers.");
    for (let i = 0; i < 12; i++) {
      const r = code !== false ? await db.prepare("SELECT * FROM chess WHERE code = ?").bind(code).first()
        // The longest wait first, but not somebody this caller is already playing.
        : await db.prepare(`SELECT * FROM chess WHERE st = 0 AND code IS NULL AND guest IS NULL AND b <> ?1 AND at > ?2 AND NOT EXISTS (SELECT 1 FROM chess x WHERE x.st = 1 AND (x.w = ?1 AND x.b = chess.b OR x.b = ?1 AND x.w = chess.b)) ORDER BY ${i ? "random()" : "at"} LIMIT 1`).bind(id, now - WAIT).first();
      if (code !== false) {
        if (r && (r.b === id || r.w === id)) return r.st ? show(r) : home("That is your own code. Send it to a friend.");
        if (!r || r.st || now - r.at > WAIT) return home("No game is waiting under that code.");
      }
      if (await going() >= GAMES) return home(most);
      if (!r) {
        const put = await db.prepare("INSERT INTO chess (b, at, body) SELECT ?1, ?2, ?3 WHERE NOT EXISTS (SELECT 1 FROM chess WHERE b = ?1 AND st = 0 AND code IS NULL AND guest IS NULL)").bind(id, now, fresh()).run();
        if (!put.meta.changes) return home("Your game is still on the board, waiting for the next caller.");
        // Two callers may have asked in the same instant. If somebody else was first, take this one down and join theirs.
        const own = i < 10 && await db.prepare("DELETE FROM chess WHERE st = 0 AND b = ?1 AND code IS NULL AND guest IS NULL AND EXISTS (SELECT 1 FROM chess o WHERE o.st = 0 AND o.code IS NULL AND o.guest IS NULL AND o.b <> ?1 AND o.id < chess.id AND o.at > ?2 AND NOT EXISTS (SELECT 1 FROM chess x WHERE x.st = 1 AND (x.w = ?1 AND x.b = o.b OR x.b = ?1 AND x.w = o.b)))").bind(id, now - WAIT).run();
        if (own && own.meta.changes) { await new Promise(r => setTimeout(r, Math.random() * 40 * (i + 1))); continue; }
        return home("Nobody is waiting right now, so your game is on the board. The next caller who wants one gets it.");
      }
      const did = await db.prepare("UPDATE chess SET st = 1, w = ?, at = ?, v = v + 1 WHERE id = ? AND st = 0").bind(id, now, r.id).run();
      if (did.meta.changes) return show(await one(r.id), "You have White, so you move first.");
    }
    return [503, { error: "busy", t: "The line is busy. Try that again." }];
  }
  if (b.do === "friend") {
    if (await going() >= GAMES) return home(most);
    const code = short(); await db.prepare("INSERT INTO chess (b, code, at, body) VALUES (?, ?, ?, ?)").bind(id, code, now, fresh()).run();
    return [200, { ...await list(db, c, now), code, msg: null }];
  }
  if (b.do === "cancel") {                      // your own game nobody took, or a rematch you don't want
    const did = await db.prepare("DELETE FROM chess WHERE id = ? AND st = 0 AND (b = ? OR w = ? OR guest = ?)").bind(Number.isInteger(a[0]) ? a[0] : 0, id, id, id).run();
    return home(did.meta.changes ? null : "Somebody just picked up that game.");
  }

  // ---- One game
  for (let i = 0; i < 6; i++) {
    let r = await one(a[0]);
    if (!r && b.do === "again") r = await db.prepare("SELECT * FROM chess WHERE id = ? AND guest = ?").bind(Number.isInteger(a[0]) ? a[0] : 0, id).first();
    if (!r) return home(gone);
    if (await late(db, [r], now)) continue;
    if (b.do === "look" && r.v === a[1]) return [200, { same: true }];
    const G = JSON.parse(r.body), me = r.w === id ? "w" : "b", you = me === "w" ? "b" : "w"; let steps = null, msg = null;
    if (b.do === "again") {
      if (r.st === 0) {                         // they offered: take it, if there is room
        if (r.guest !== id) return home(gone);
        if (await going() >= GAMES) return home(most);
        await db.prepare("UPDATE chess SET st = 1, w = COALESCE(w, ?1), b = COALESCE(b, ?1), guest = NULL, at = ?2, v = v + 1 WHERE id = ?3 AND st = 0 AND guest = ?1").bind(id, now, r.id).run();
        const g = await one(r.id); return g ? show(g) : home(gone);
      }
      if (r.st !== 2) return show(r);
      if (await going() >= GAMES) return home(most);
      const foe = mate(r, id), had = await db.prepare("SELECT id FROM chess WHERE st = 0 AND guest = ? AND (w = ? OR b = ?)").bind(id, foe, foe).first();
      if (had) { a[0] = had.id; continue; }     // they already asked for one
      // The sides trade places.
      await db.prepare(`INSERT INTO chess (${me === "w" ? "b" : "w"}, guest, at, body) SELECT ?1, ?2, ?3, ?4 WHERE NOT EXISTS (SELECT 1 FROM chess WHERE st = 0 AND guest = ?2 AND (w = ?1 OR b = ?1))`).bind(id, foe, now, fresh()).run();
      return home("Your rematch is offered. They will see it when they call.");
    }
    if (b.do === "game" || b.do === "look") {
      if (r.st === 2 && !G.saw[me]) { G.saw[me] = 1; await db.prepare("UPDATE chess SET body = ? WHERE id = ? AND v = ?").bind(JSON.stringify(G), r.id, r.v).run(); }
      return r.st ? show(r) : home(gone);
    }
    if (r.st !== 1) return r.st ? show(r, "That game is over.") : home(gone);
    if (b.do === "move") {
      const [, n, f, t, q] = a, m = legal(G.s).find(x => x[0] === f && x[1] === t && (x[2] || null) === (q || null));
      if (n !== G.mv.length || G.s.t !== me) return show(r, G.s.t === me ? "The board has changed. Look again." : "It is not your move.");
      if (!m) return show(r, "That move is not allowed.");
      G.s = play(G.s, m); if (!G.s.h) G.seen = []; G.seen.push(keyOf(G.s)); G.mv.push(m); delete G.say[me]; if (G.off === you) G.off = null;
      const e = ending(G.s, G.seen); if (e) { G.saw[me] = 1; steps = finish(db, r, G, e.how, e.won, now); }
    } else if (b.do === "resign") { G.saw[me] = 1; steps = finish(db, r, G, "quit", you, now); }
    else if (b.do === "draw") {
      if (G.off === you) { G.saw[me] = 1; steps = finish(db, r, G, "agree", null, now); }
      else if (G.off === me || G.asked?.[me] === G.mv.length) return show(r, "You have already offered.");
      else { G.off = me; G.asked = { ...G.asked, [me]: G.mv.length }; msg = "Your draw offer is sent. The game goes on until they answer."; }
    } else if (b.do === "nodraw") { if (G.off !== you) return show(r); G.off = null; }
    else if (b.do === "say") { if (!Number.isInteger(a[1]) || a[1] < 0 || a[1] >= LINES) return [400, { error: "bad request" }]; G.say[me] = a[1]; }
    // Only a move restarts the clock.
    steps ??= [db.prepare("UPDATE chess SET v = v + 1, at = ?, body = ? WHERE id = ? AND v = ?").bind(b.do === "move" ? now : r.at, JSON.stringify(G), r.id, r.v)];
    const did = await db.batch(steps);
    if (did[0].meta.changes) return show(await one(r.id), msg);
  }
  return [503, { error: "busy", t: "The line is busy. Try that again." }];
}
const NAMES = "SELECT c.id, c.name, s.st, COALESCE(k.w, 0) AS w, COALESCE(k.l, 0) AS l, COALESCE(k.d, 0) AS d FROM callers c LEFT JOIN jackstates s ON s.id = c.id LEFT JOIN chessers k ON k.id = c.id WHERE c.id IN (SELECT value FROM json_each(?))";
const face = r => ({ name: r?.name || "SOMEBODY", st: r?.st || "", w: r?.w || 0, l: r?.l || 0, d: r?.d || 0 });
async function view(db, r, id, now) {
  const G = JSON.parse(r.body), me = r.w === id ? "w" : "b", foe = (await db.prepare(NAMES).bind(JSON.stringify([mate(r, id)])).all()).results[0];
  return { game: { id: r.id, v: r.v, me, foe: face(foe), s: G.s, mv: G.mv, say: { me: G.say[me] ?? null, foe: G.say[me === "w" ? "b" : "w"] ?? null }, off: G.off ? G.off === me ? "me" : "foe" : null,
    over: r.st === 2, how: G.how || null, won: r.won, counted: !!r.counted, left: r.st === 1 ? Math.max(0, r.at + MOVE - now) : 0 } };
}
async function list(db, c, now) {
  const get = async () => (await db.prepare("SELECT * FROM chess WHERE (w = ?1 OR b = ?1 OR guest = ?1) AND (st < 2 OR at > ?2) ORDER BY at").bind(c.id, now - KEEP).all()).results;
  let rows = await get(); if (await late(db, rows, now)) rows = await get();
  const who = new Map((await db.prepare(NAMES).bind(JSON.stringify([c.id, ...rows.map(r => r.guest === c.id ? r.w ?? r.b : mate(r, c.id)).filter(Boolean)])).all()).results.map(r => [r.id, face(r)]));
  const games = [], waiting = [], asked = [], over = [];
  for (const r of rows) {
    const G = JSON.parse(r.body), me = r.w === c.id ? "w" : "b", foe = who.get(mate(r, c.id)) || face(), n = G.mv.length;
    if (r.st === 0) { if (r.guest === c.id) asked.push({ id: r.id, foe: who.get(r.w ?? r.b) || face() }); else if (now - r.at < WAIT) waiting.push({ id: r.id, code: r.code, again: !!r.guest }); }
    else if (r.st === 1) games.push({ id: r.id, foe, me, n, turn: G.s.t === me, off: !!G.off && G.off !== me, left: Math.max(0, r.at + MOVE - now) });
    else if (!G.saw[me]) over.push({ id: r.id, foe, me, won: r.won, how: G.how });
  }
  const mine = who.get(c.id) || face();
  return { name: c.name, w: mine.w, l: mine.l, d: mine.d, games: games.sort((x, y) => y.turn - x.turn || x.left - y.left), waiting, asked, over: over.slice(-5) };
}
async function board(db, id) {
  const [top, own, me] = await db.batch([
    db.prepare("SELECT k.id, c.name, s.st, k.w, k.l, k.d FROM chessers k JOIN callers c ON c.id = k.id LEFT JOIN jackstates s ON s.id = k.id WHERE k.w > 0 ORDER BY k.w DESC, k.l, k.d DESC, k.id LIMIT 10"),
    db.prepare("SELECT st, hide FROM jackstates WHERE id = ?").bind(id), db.prepare("SELECT w, l, d FROM chessers WHERE id = ?").bind(id)]);
  return { top: top.results.map(r => ({ name: r.name, st: r.st || "", w: r.w, l: r.l, d: r.d, me: r.id === id })), st: own.results[0]?.st || "", hide: !!own.results[0]?.hide, mine: me.results[0] || { w: 0, l: 0, d: 0 } };
}
