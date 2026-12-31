// The Village's guestbook ("one good thing that happened to me") and its Good Deed Bell.
//   GET  /book  what is in the book, newest first, and how often the bell has been rung
//   POST /book  {"do": "sign", "key": the device's secret for this page, "name": made-up name, "line", "p": show my state, "ok": true}
//   POST /book  {"do": "look" or "back", "key"}   is mine up yet, and take it back
//   POST /deed  ring the bell once
// Nothing written shows until the owner says yes at https://go.andnowgoodnews.com/desk (see cards.js).
import { esc, FROM, missing, placeOf, resend } from "./letter.js";
import { goodName } from "./ship/engine.js";
import { day } from "./stats.js";
export const BOOK_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS book (id INTEGER PRIMARY KEY AUTOINCREMENT, h TEXT NOT NULL UNIQUE, name TEXT NOT NULL, st TEXT NOT NULL, line TEXT NOT NULL, day TEXT NOT NULL, up INTEGER NOT NULL DEFAULT 0, told INTEGER NOT NULL DEFAULT 0, net TEXT)",
  "CREATE TABLE IF NOT EXISTS deeds (day TEXT PRIMARY KEY, n INTEGER NOT NULL)",
  // Only today's: how many rings came from one place. Scrambled, and erased the next day.
  "CREATE TABLE IF NOT EXISTS ringers (net TEXT PRIMARY KEY, day TEXT NOT NULL, n INTEGER NOT NULL)",
];
const SAME_NETWORK = 3, WAITING = 200, KEEP_WAITING = 60, RINGS = 25;
const hash = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("book:" + s)))].map(b => b.toString(16).padStart(2, "0")).join("");
export const tidyLine = s => typeof s === "string" ? s.normalize("NFC").replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim() : "";
// What is wrong with a line, or nothing.
export function wrong(s) {
  if (s.length < 3) return "Please write a few words first.";
  if (s.length > 140) return "Please keep it to 140 letters.";
  if (/https?:|www\.|@|\.(com|net|org|io|co|me)\b|(\d[ .()-]*){7}/i.test(s)) return "Please leave out phone numbers, email and web addresses.";
  if (!/^[\p{Script=Latin}\p{M}\p{Extended_Pictographic}\p{Emoji_Modifier}\u200d\ufe0f0-9 .,'"!?&():;\/%$#*+…–—-]+$/u.test(s) || !/\p{L}{2}/u.test(s) || s.split(" ").some(w => w.length > 30)) return "Please use plain words and letters.";
  return "";
}
let kept = { at: 0 };
const rings = async db => { const r = await db.prepare("SELECT COALESCE(SUM(n), 0) AS total, COALESCE(SUM(CASE WHEN day = ? THEN n END), 0) AS today FROM deeds").bind(day()).first(); return { all: r.total, today: r.today }; };
export async function readBook(env) {
  if (Date.now() - kept.at > 30e3) {
    const { results } = await env.DB.prepare("SELECT name, st, line, day FROM book WHERE up = 1 ORDER BY id DESC LIMIT 200").all();
    kept = { at: Date.now(), data: { book: results.map(r => [r.name, r.st, r.line, r.day]), rings: await rings(env.DB) } };
  }
  return [200, kept.data];
}
export async function signBook(req, env, network) {
  const text = await req.text();
  let b; try { b = text.length < 1500 && JSON.parse(text); } catch {}
  if (!b || typeof b.key !== "string" || !/^[0-9a-f]{32}$/.test(b.key)) return [400, { error: "bad request" }];
  const db = env.DB, h = await hash(b.key), d = day();
  if (b.do === "look") { const r = await db.prepare("SELECT up FROM book WHERE h = ?").bind(h).first(); return [200, { is: !r ? "gone" : r.up ? "shown" : "waiting" }]; }
  if (b.do === "back") { await db.prepare("DELETE FROM book WHERE h = ?").bind(h).run(); kept.at = 0; return [200, { is: "gone" }]; }
  if (b.do !== "sign" || b.ok !== true || typeof b.name !== "string" || !goodName(b.name)) return [400, { error: "bad request" }];
  const line = tidyLine(b.line), no = wrong(line), place = b.p ? placeOf(req.cf) : "";
  if (no) return [400, { error: "line", t: no }];
  const net = await network(req.headers.get("cf-connecting-ip") || "");
  // Sending the same page twice, on a shaky connection, keeps just one.
  const made = await db.prepare("INSERT OR IGNORE INTO book (h, name, st, line, day, net) SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE (SELECT COUNT(*) FROM book WHERE net = ?6 AND day = ?5) < ?7 AND (SELECT COUNT(*) FROM book WHERE up = 0) < ?8")
    .bind(h, b.name, place === "Unknown" ? "" : place, line, d, net, SAME_NETWORK, WAITING).run();
  if (!made.meta.changes && !await db.prepare("SELECT 1 FROM book WHERE h = ?").bind(h).first()) return [429, { error: "busy", t: "The book has had a lot of visitors today. Please try again tomorrow." }];
  return [200, { is: "waiting" }];
}
export async function ring(req, env, network) {
  const db = env.DB, d = day(), net = await network(req.headers.get("cf-connecting-ip") || "");
  const [r] = await db.batch([db.prepare("INSERT INTO ringers VALUES (?1, ?2, 1) ON CONFLICT (net) DO UPDATE SET n = CASE WHEN day = ?2 THEN n + 1 ELSE 1 END, day = ?2 RETURNING n").bind(net, d)]);
  if (r.results[0].n <= RINGS) { await db.prepare("INSERT INTO deeds VALUES (?, 1) ON CONFLICT (day) DO UPDATE SET n = n + 1").bind(d).run(); kept.at = 0; }
  return [200, await rings(db)];
}

// ---- Every hour: forget the scrambled networks and pages nobody got to, and tell the owner about new ones.
export async function tidyBook(env, now = Date.now()) {
  const d = day(now), db = env.DB;
  await db.batch([db.prepare("UPDATE book SET net = NULL WHERE net IS NOT NULL AND day < ?").bind(d), db.prepare("DELETE FROM ringers WHERE day < ?").bind(d),
    db.prepare("DELETE FROM book WHERE up = 0 AND day < date(?, ?)").bind(d, `-${KEEP_WAITING} days`)]);
  const hour = +new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(now);
  if (missing(env).length || hour < 8 || hour > 20) return;
  const { results } = await db.prepare("SELECT id, name, st, line FROM book WHERE up = 0 AND told = 0 ORDER BY id LIMIT 50").all();
  if (!results.length) return;
  const n = results.length, last = results.at(-1).id;
  await resend(env, "POST", "/emails", { from: FROM, to: [env.OWNER.trim()], subject: n > 1 ? `${n} people signed your guestbook` : "Somebody signed your guestbook",
    text: `${results.map(r => `${r.name}${r.st ? ", " + r.st : ""}: ${r.line}`).join("\n\n")}\n\nSay yes or no:\n${env.HERE}/desk\n\nNothing shows in the Village until you say yes.` }, `book-${last}-${n}`);
  await db.prepare("UPDATE book SET told = 1 WHERE up = 0 AND id <= ?").bind(last).run();
}

// ---- The owner's desk
export async function judge(db, id, what) {
  if (what === "yes") await db.prepare("UPDATE book SET up = 1 WHERE id = ?").bind(id).run();
  if (what === "no") await db.prepare("DELETE FROM book WHERE id = ?").bind(id).run();
  kept.at = 0;
}
export async function deskPages(db) {
  const { results } = await db.prepare("SELECT id, name, st, line, day, up FROM book ORDER BY up, CASE up WHEN 0 THEN id ELSE -id END LIMIT 100").all();
  const show = r => `<section><p style="font-size:20px">${esc(r.line)}</p><p><small>${esc(r.name)}${r.st ? ", " + esc(r.st) : ""}, ${r.day}</small></p><form method="post"><input type="hidden" name="book" value="1"><input type="hidden" name="id" value="${r.id}">${r.up ? "" : '<button class="b" name="do" value="yes">Put it in the book</button>'}<button name="do" value="no">${r.up ? "Take it out for good" : "No, throw it away"}</button></form></section>`;
  const wait = results.filter(r => !r.up), up = results.filter(r => r.up);
  return { n: wait.length, waiting: wait.map(show).join(""), shown: up.map(show).join("") };
}
