// Counts thumbs up for And Now, Good News, and starts its hourly update. Likes keep no names or addresses.
//   POST /like  {"id": story, "on": true or false, "me": random id made on the device}
//   POST /join  {"email": address}   and /confirm, /issue, /issues: the Sunday newsletter, see letter.js
//   POST /hit   and /stats: anonymous daily totals and the owner's private page, see stats.js
//   The Monday report, emailed to the owner: see report.js
//   POST /ship  a move in Space Ship of Death, see ship.js
//   POST /jack  a move in blackjack, see jack.js
//   POST /tomb  a move in the Tomb of King Tut, see tomb.js
//   POST /saturn  a move in Two Jumps from Saturn, see saturn.js
//   POST /chess chess between callers, see chess.js
//   GET, POST /book  the Village's guestbook, and POST /deed its bell, see book.js
//   GET  /village  the live town, see village.js
//   POST /card  a postcard from a caller, and /cards, /desk: see cards.js
//   GET  /top?days=7   the most liked stories published in the last 1, 3, 7 or 30 days
import { LETTER_SCHEMA, confirm, issuePage, issues, join, line, missing, sorry, weekly } from "./letter.js";
import { SHIP_SCHEMA, ship, tidy } from "./ship.js";
import { JACK_SCHEMA, jack } from "./jack.js";
import { TOMB_SCHEMA, tomb } from "./tomb.js";
import { SATURN_SCHEMA, saturn } from "./saturn.js";
import { CHESS_SCHEMA, chess, tidyChess } from "./chess.js";
import { MAP_SCHEMA, pins, tidyPins } from "./map.js";
import { CARD_SCHEMA, card, cards, desk, oneCard, tidyCards } from "./cards.js";
import { BOOK_SCHEMA, readBook, ring, signBook, tidyBook } from "./book.js";
import { mondayReport, pulse } from "./report.js";
import { village } from "./village.js";
export { Village } from "./village.js";
import { STATS_SCHEMA, daily, day, forget, hit, statsPage, popular } from "./stats.js";
const DAYS = [1, 3, 7, 30], SAME_NETWORK = 20;   // most likes one network can give one story
const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS stories (id TEXT PRIMARY KEY, d TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, body TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS stories_d ON stories (d)",
  "CREATE TABLE IF NOT EXISTS likes (story TEXT NOT NULL, me TEXT NOT NULL, net TEXT NOT NULL, PRIMARY KEY (story, me)) WITHOUT ROWID",
  "CREATE TABLE IF NOT EXISTS salt (one INTEGER PRIMARY KEY CHECK (one = 1), v TEXT NOT NULL)",
  ...LETTER_SCHEMA, ...STATS_SCHEMA, ...SHIP_SCHEMA, ...JACK_SCHEMA, ...TOMB_SCHEMA, ...SATURN_SCHEMA, ...CHESS_SCHEMA, ...MAP_SCHEMA, ...CARD_SCHEMA, ...BOOK_SCHEMA,
];
let ready, salt, news = { at: 0, map: new Map() }, tops = new Map();

async function setup(db) {
  await db.batch([...SCHEMA.map(s => db.prepare(s)),
    db.prepare("INSERT OR IGNORE INTO salt VALUES (1, ?)").bind(crypto.randomUUID())]);
  salt = (await db.prepare("SELECT v FROM salt").first()).v;
}
// Titles and links come only from the published page, never from the person liking.
async function published(env, id) {
  if (!news.map.has(id) && Date.now() - news.at > 60e3) {
    news.at = Date.now();
    const r = await fetch(new URL("news.json", env.SITE));
    if (r.ok) news.map = new Map((await r.json()).items.map(i => [i.id, i]));
  }
  return news.map.get(id);
}
async function network(ip) {
  // An IPv6 home or phone gets a whole block of addresses, so use the block.
  const block = ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip;
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(salt + block));
  return [...new Uint8Array(h)].slice(0, 8).map(b => b.toString(16).padStart(2, "0")).join("");
}
async function like(req, env) {
  const text = await req.text();
  let b; try { b = text.length < 300 && JSON.parse(text); } catch {}
  if (!b || !/^[0-9a-f]{10}$/.test(b.id) || !/^[0-9a-f-]{36}$/.test(b.me) || typeof b.on !== "boolean") return [400, { error: "bad request" }];
  const db = env.DB, have = await db.prepare("SELECT 1 FROM stories WHERE id = ?").bind(b.id).first();
  const steps = [];
  if (!have) {
    const i = b.on && await published(env, b.id);
    if (!i) return [404, { error: "no such story" }];
    const body = JSON.stringify({ id: i.id, t: i.t, s: i.s, u: i.u, d: i.d, src: i.src, pub: i.pub, topic: i.topic, v: i.v, also: i.also || [], who: i.who || [], w: i.w });
    steps.push(db.prepare("INSERT OR IGNORE INTO stories (id, d, body) VALUES (?, ?, ?)").bind(i.id, i.d, body));
  }
  const net = await network(req.headers.get("cf-connecting-ip") || "");
  steps.push(b.on
    ? db.prepare("INSERT OR IGNORE INTO likes SELECT ?1, ?2, ?3 WHERE (SELECT COUNT(*) FROM likes WHERE story = ?1 AND net = ?3) < ?4").bind(b.id, b.me, net, SAME_NETWORK)
    : db.prepare("DELETE FROM likes WHERE story = ? AND me = ?").bind(b.id, b.me));
  steps.push(db.prepare("UPDATE stories SET n = (SELECT COUNT(*) FROM likes WHERE story = ?1) WHERE id = ?1 RETURNING n").bind(b.id));
  const done = await db.batch(steps);
  tops.clear();
  return [200, { n: done.at(-1).results[0].n }];
}
async function top(url, env) {
  const days = +url.searchParams.get("days");
  if (!DAYS.includes(days)) return [400, { error: "days must be 1, 3, 7 or 30" }];
  const kept = tops.get(days);
  if (kept && Date.now() - kept.at < 60e3) return [200, kept.data];
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const { results } = await env.DB.prepare("SELECT n, body FROM stories WHERE d >= ? AND n > 0 ORDER BY n DESC, d DESC LIMIT 100").bind(since).all();
  const data = { items: results.map(r => ({ ...JSON.parse(r.body), n: r.n })) };
  tops.set(days, { at: Date.now(), data });
  return [200, data];
}
// Every hour, ask GitHub to gather the news, unless it already did so by itself in the last 50 minutes.
async function gather(env) {
  if (!env.GITHUB_TOKEN) return console.log("No GITHUB_TOKEN yet, so the hourly update is off.");
  const r = await fetch(new URL("news.json?" + Date.now(), env.SITE)).catch(() => null);
  const sheet = r?.ok ? await r.json().catch(() => null) : null, built = Date.parse(sheet?.built) || 0;
  await (ready ??= setup(env.DB)).then(() => pulse(env, built, sheet?.sources)).catch(console.error);       // for the Monday report
  if (Date.now() - built < 50 * 60e3) return console.log("The news is fresh.");
  const go = await fetch(`${env.GITHUB_API || "https://api.github.com"}/repos/${env.REPO}/actions/workflows/update.yml/dispatches`, {
    method: "POST", body: JSON.stringify({ ref: "main" }),
    headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: "application/vnd.github+json", "user-agent": "sunny-side-likes" },
  });
  if (!go.ok) throw new Error(`GitHub answered ${go.status}`);
  console.log("Asked GitHub to gather the news.");
}
export default {
  async scheduled(event, env) {
    const letter = async () => {
      await (ready ??= setup(env.DB));
      await weekly(env, event.scheduledTime, async () => (await top(new URL("https://x/top?days=7"), env))[1].items);
    };
    const failed = (await Promise.allSettled([gather(env), letter().finally(() => line(env, new Date(event.scheduledTime).getUTCHours())), (ready ??= setup(env.DB)).then(() => Promise.all([daily(env), forget(env).run(), tidy(env), tidyPins(env.DB, day()), tidyCards(env), tidyBook(env), tidyChess(env)])), (ready ??= setup(env.DB)).then(() => mondayReport(env, event.scheduledTime))])).filter(r => r.status === "rejected");
    if (failed.length) { ready = undefined; throw new Error(failed.map(r => r.reason).join("; ")); }
  },
  async fetch(req, env) {
    const url = new URL(req.url), site = new URL(env.SITE).origin, from = req.headers.get("origin");
    if (url.hostname.startsWith("www.")) return Response.redirect(site + url.pathname + url.search, 301);
    const head = { "access-control-allow-origin": site, "vary": "origin", "cache-control": "no-store" };
    let out = [404, { error: "not found" }];
    try {
      await (ready ??= setup(env.DB));
      if (req.method === "GET" && url.pathname === "/village") return from === site ? await village(req, env, network) : Response.json({ error: "only from the page" }, { status: 403 });
      if (req.method === "GET" && url.pathname === "/top") out = await top(url, env);
      else if (req.method === "GET" && url.pathname === "/popular") out = await popular(env);
      else if (req.method === "GET" && url.pathname === "/pins") out = await pins(env, day());
      else if (req.method === "GET" && url.pathname === "/issues") out = await issues(env);
      else if (req.method === "GET" && url.pathname === "/book") out = await readBook(env);
      else if (req.method === "POST" && url.pathname === "/book") out = from === site ? await signBook(req, env, network) : [403, { error: "only from the page" }];
      else if (req.method === "POST" && url.pathname === "/deed") out = from === site ? await ring(req, env, network) : [403, { error: "only from the page" }];
      else if (req.method === "GET" && url.pathname === "/cards") out = await cards(env);
      else if (req.method === "GET" && url.pathname === "/card") out = await oneCard(url, env);
      else if (req.method === "POST" && url.pathname === "/card") out = from === site ? await card(req, env, network) : [403, { error: "only from the page" }];
      else if (["GET", "POST"].includes(req.method) && url.pathname === "/desk") return await desk(req, env).catch(sorry);
      else if (req.method === "POST" && url.pathname === "/like") out = from === site ? await like(req, env) : [403, { error: "only from the page" }];
      else if (req.method === "POST" && url.pathname === "/hit") out = from === site ? await hit(req, env, published) : [403, { error: "only from the page" }];
      else if (req.method === "POST" && url.pathname === "/ship") out = from === site ? await ship(req, env, network) : [403, { error: "only from the page" }];
      else if (req.method === "POST" && url.pathname === "/jack") out = from === site ? await jack(req, env, network) : [403, { error: "only from the page" }];
      else if (req.method === "POST" && url.pathname === "/tomb") out = from === site ? await tomb(req, env, network) : [403, { error: "only from the page" }];
      else if (req.method === "POST" && url.pathname === "/saturn") out = from === site ? await saturn(req, env, network) : [403, { error: "only from the page" }];
      else if (req.method === "POST" && url.pathname === "/chess") out = from === site ? await chess(req, env, network) : [403, { error: "only from the page" }];
      else if (["GET", "POST"].includes(req.method) && ["/stats", "/stats.csv"].includes(url.pathname)) return await statsPage(req, env, url).catch(sorry);
      else if (req.method === "POST" && url.pathname === "/join") out = from === site ? await join(req, env, network) : [403, { error: "only from the page" }];
      else if (["GET", "POST"].includes(req.method) && url.pathname === "/confirm") return await confirm(req, env, url).catch(sorry);
      else if (["GET", "POST"].includes(req.method) && url.pathname === "/issue") return await issuePage(req, env, url).catch(sorry);
      else if (req.method === "GET" && url.pathname === "/") out = [200, { ok: "The like counter is running.", newsletter: missing(env).length ? `off, still needs ${missing(env).join(", ")}` : "on" }];
    } catch (e) { ready = undefined; console.error(e); out = [500, { error: "try again" }]; }
    return Response.json(out[1], { status: out[0], headers: head });
  },
};
