// Space Ship of Death for real callers. The whole ship is one row, and every move is checked here.
//   POST /ship {"key": the caller's secret code, "do": what, "a": detail, "name": handle, only to join}
// A caller is a made-up handle and a scrambled copy of their code. No email, no name, no address kept.
import { board, catchUp, goodName, openShip, serve, view } from "./ship/engine.js";
export const SHIP_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS ships (n INTEGER PRIMARY KEY, v INTEGER NOT NULL, body TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS callers (id INTEGER PRIMARY KEY, h TEXT NOT NULL UNIQUE, name TEXT NOT NULL UNIQUE, ship INTEGER, day INTEGER NOT NULL, net TEXT)",
];
const SHIPS = 5, NEW_PER_NETWORK = 4, NEW_PER_DAY = 300, rnd = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
const eastern = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });
export const dayOf = ms => Date.parse(eastern.format(ms)) / 864e5;
export const hash = async k => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("ship:" + k)))].map(b => b.toString(16).padStart(2, "0")).join("");
export const CODE = /^[A-HJ-NP-Z2-9]{12}$/;
const full = { error: "full", t: "Every bunk on every ship is taken today. Please call back tomorrow." };

// A new caller, for the ship or for blackjack. Answers with nothing if all went well, or with what to tell them.
export async function enroll(req, env, network, name, h, today) {
  const db = env.DB;
  if (!goodName(name)) return [400, { error: "name" }];
  const net = await network(req.headers.get("cf-connecting-ip") || "");
  // The scrambled network is only for this day's limit on new callers, then it is erased.
  const [, seen] = await db.batch([db.prepare("UPDATE callers SET net = NULL WHERE net IS NOT NULL AND day < ?").bind(today),
    db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(net = ?1), 0) AS same FROM callers WHERE day = ?2").bind(net, today)]);
  if (seen.results[0].same >= NEW_PER_NETWORK || seen.results[0].n >= NEW_PER_DAY) return [429, { error: "busy", t: "A lot of new callers today. Please try again tomorrow." }];
  const made = await db.prepare("INSERT OR IGNORE INTO callers (h, name, day, net) VALUES (?, ?, ?, ?)").bind(h, name, today, net).run();
  if (!made.meta.changes) return [409, { error: "taken", t: "Somebody already goes by that name. Try another." }];
  return null;
}

export async function ship(req, env, network, now = Date.now()) {
  const text = await req.text();
  let b; try { b = text.length < 300 && JSON.parse(text); } catch {}
  if (!b || typeof b.key !== "string" || !CODE.test(b.key) || !/^[a-z]{2,8}$/.test(b.do)) return [400, { error: "bad request" }];
  const db = env.DB, h = await hash(b.key), today = dayOf(now);
  const find = () => db.prepare("SELECT c.id, c.name, c.ship, s.v, s.body FROM callers c LEFT JOIN ships s ON s.n = c.ship WHERE c.h = ?").bind(h).first();
  let c = await find();
  if (!c && b.do === "join") {
    const no = await enroll(req, env, network, b.name, h, today); if (no) return no;
    c = await find();
  }
  if (!c) return [404, { error: "unknown", t: "Nobody here knows that code." }];
  const id = "p" + c.id, cmd = b.do === "join" ? "hello" : b.do;
  for (let tries = 0, n = c.ship || 1; tries < 14; tries++) {
    // Start from the ship this caller is on. If they have no bunk, look for one.
    const row = c.ship === n && c.body && !tries ? c : await db.prepare("SELECT v, body FROM ships WHERE n = ?").bind(n).first();
    let S = catchUp(row ? JSON.parse(row.body) : openShip(rnd), today, rnd), moved = false;
    if (!S.P[id]) { if (!board(S, id, c.name, rnd)) { if (++n > SHIPS) return [503, full]; continue; } moved = true; }
    S.P[id].name = c.name;   // the owner's handle may have changed
    const out = serve(S, id, moved ? "hello" : cmd, b.a, rnd); S = out.S;
    const saved = row
      ? await db.prepare("UPDATE ships SET v = v + 1, body = ? WHERE n = ? AND v = ?").bind(JSON.stringify(S), n, row.v).run()
      : await db.prepare("INSERT OR IGNORE INTO ships VALUES (?, 1, ?)").bind(n, JSON.stringify(S)).run();
    if (!saved.meta.changes) { await new Promise(r => setTimeout(r, 15 + rnd() * 60)); continue; }   // someone else moved first: look again
    if (c.ship !== n) await db.prepare("UPDATE callers SET ship = ? WHERE id = ?").bind(n, c.id).run();
    return [200, { S: view(S, id), msg: out.msg || null, rep: !!out.rep, heard: out.heard, moved: moved && (c.ship ? true : "new") }];
  }
  return [503, { error: "busy", t: "The line is busy. Try that again." }];
}
// Runs with the hourly update: yesterday's scrambled networks are erased.
export const tidy = env => env.DB.prepare("UPDATE callers SET net = NULL WHERE net IS NOT NULL AND day < ?").bind(dayOf(Date.now())).run();
// The owner claims a reserved handle from the private stats page. Nobody else can pick it: it isn't in the word lists.
export const OWNERS_HANDLE = "VIDEOVILLAIN";
export async function claim(env, code) {
  const key = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, ""), db = env.DB, h = await hash(key);
  if (!await db.prepare("SELECT 1 FROM callers WHERE h = ?").bind(h).first()) return false;
  await db.batch([db.prepare("UPDATE callers SET name = 'RETIRED ' || id WHERE name = ? AND h <> ?").bind(OWNERS_HANDLE, h),
    db.prepare("UPDATE callers SET name = ? WHERE h = ?").bind(OWNERS_HANDLE, h)]);
  return true;
}
