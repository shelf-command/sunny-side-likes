// The owner's numbers page, https://go.andnowgoodnews.com/stats
// Only daily totals are kept: "12 visits from Safari", never who. Each reader's own browser remembers whether it has
// been here before (site/count.js) and says "new" or "back"; no id, address or list of people reaches this database.
// For the "Right now" box, each arrival's time, state, device and way in are kept for an hour, then erased.
// Signing in: the page emails OWNER a six-digit code. The browser then stays signed in for 180 days.
import { OWNERS_HANDLE, claim } from "./ship.js";
import { pin } from "./map.js";
import { reportPage } from "./report.js";
import { esc, FROM, missing, page, placeOf, readers, resend, secret } from "./letter.js";
import { NOBODY, US, US_BOX, WORLD, WORLD_BOX } from "./shapes.js";
export const STATS_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS stats (day TEXT NOT NULL, k TEXT NOT NULL, v TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, k, v)) WITHOUT ROWID",
  // The last hour's arrivals: when, how many this row stands for, and how (JSON: page, from, device, place, new).
  "CREATE TABLE IF NOT EXISTS arrivals (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, n INTEGER NOT NULL, how TEXT NOT NULL)",
  // what: 'code' (waiting to be typed in) or 'in' (a signed-in browser). Only scrambled forms of both are stored.
  "CREATE TABLE IF NOT EXISTS door (id TEXT PRIMARY KEY, what TEXT NOT NULL, code TEXT NOT NULL DEFAULT '', tries INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL)",
];
const DAY = 864e5, STAY = 180 * DAY, CODE = 15 * 60e3;
export const day = (ms = Date.now()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);
export const shift = (d, n) => new Date(Date.parse(d + "T12:00Z") + n * DAY).toISOString().slice(0, 10);
export const monday = d => shift(d, -((new Date(d + "T12:00Z").getUTCDay() + 6) % 7));

// ---- Counting
export const PAGES = ["home", "about", "privacy", "send", "bbs", "ship", "blackjack", "tomb", "saturn", "chess", "map", "paper", "radio", "recognition", "sources", "village", "coffee", "seniors", "sundays"], ACTS = ["print", "cup", "deed", "book", "town", "radio", "cert", "dial", "nib", "booth", "ship", "jack", "tomb", "saturn", "chess", "card", "spread", ...["nib", "ship", "jack", "tomb", "chess", "saturn"].map(g => g + "end")], ON = ["iPhone", "iPad", "Android", "Computer"];
export const RADIO = { front: "Front Page", people: "People", animals: "Animals", science: "Science", health: "Health", arts: "Arts", sports: "Sports", smiles: "Smiles" };
const ROBOT = /[\w-]*(?:bot|crawler|spider)\b|slurp|headless|lighthouse|preview|facebookexternal|python|curl|wget/i;
// Visits from the big hosting companies are programs far more often than people.
const HOSTING = /amazon|aws|google|microsoft|digitalocean|ovh|hetzner|linode|oracle|alibaba|tencent|contabo|vultr|choopa|scaleway|leaseweb|facebook|meta platforms/i;
// How someone arrived, from the site that sent them.
const WAYS = [
  ["The printed paper", /^paper$/],
  ["A story someone shared", /^share$/],
  ["AI assistants", /(^|\.)(chatgpt\.com|openai\.com|claude\.ai|perplexity\.ai|gemini\.google\.com|copilot\.microsoft\.com|copilot\.com|grok\.com|deepseek\.com|meta\.ai|mistral\.ai|you\.com|poe\.com)$/],
  ["Email", /^newsletter$|^email$|(^|\.)(mail\.google\.com|mail\.yahoo\.com|outlook\.(live|office)\.com|com\.google\.android\.gm)$/],
  ["Google search", /(^|\.)google\.[a-z.]{2,6}$|^com\.google\.android\.googlequicksearchbox$/],
  ["Other search", /(^|\.)(bing\.com|duckduckgo\.com|search\.yahoo\.com|ecosia\.org|search\.brave\.com|startpage\.com|yandex\.[a-z]+|baidu\.com|kagi\.com|qwant\.com)$/],
  ["Social media", /(^|\.)(facebook\.com|instagram\.com|threads\.(net|com)|t\.co|x\.com|twitter\.com|reddit\.com|linkedin\.com|lnkd\.in|pinterest\.com|tiktok\.com|youtube\.com|bsky\.app|nextdoor\.com)$|^(facebook|instagram|reddit|linkedin|youtube|tiktok)$/],
  ["Links you named", /^[a-z0-9-]+$/],       // a real site always has a dot in its name
];
export const way = from => from === "direct" ? "Direct" : WAYS.find(w => w[1].test(from))?.[0] || "Links on other sites";
const BUSY = 6000;      // past this many a day, count one in ten and multiply, so a viral day cannot use up the database's free daily writes
let recent = new Map(), minute = 0, sofar = { day: "", n: 0 };
export async function hit(req, env, published) {
  const text = await req.text();
  let b; try { b = text.length < 400 && JSON.parse(text); } catch {}
  if (!b || typeof b !== "object") return [400, { error: "bad request" }];
  // One network cannot flood the count. This is held in memory for a minute and never stored.
  const now = Math.floor(Date.now() / 60e3), ip = req.headers.get("cf-connecting-ip") || "";
  if (now !== minute) { minute = now; recent = new Map(); }
  recent.set(ip, (recent.get(ip) || 0) + 1);
  if (recent.get(ip) > 60) return [200, {}];
  let came;
  // A browser signed in to the numbers page is the owner’s, so it is never counted.
  if (cookie(req) && await signedIn(req, env)) return [200, {}];
  const d = day(), rows = [], put = (k, v = "", n = 1) => rows.push([k, v, n]);
  const robot = ROBOT.exec(req.headers.get("user-agent") || "No name")?.[0] || (!req.headers.get("user-agent") && "No name") || HOSTING.exec(req.cf?.asOrganization || "")?.[0];
  if (robot) { if (b.p) put("bot", robot.toLowerCase()); }
  else if (PAGES.includes(b.p)) {
    put("page", b.p);
    if (b.d === 1) put("people"); if (b.n === 1) put("new"); if (b.w === 1) put("week"); if (b.m === 1) put("month");
    if (b.v === 1) {
      put("visit");
      const from = typeof b.r === "string" && /^[a-z0-9][a-z0-9.-]{0,59}$/.test(b.r) ? b.r : "direct";
      put("way", way(from)); if (from !== "direct") put("from", from);
      put("land", b.p);
      const on = ON.includes(b.on) ? b.on : "Computer";
      put("on", on);
      const place = placeOf(req.cf);
      put("place", place);
      came = JSON.stringify({ p: b.p, from, on, place, fresh: b.n === 1 });
    } else if (PAGES.includes(b.f) && b.f !== b.p) put("path", `${b.f}>${b.p}`);
  } else if (Number.isInteger(b.s) && b.s > 0 && b.s <= 1800) put("secs", "", b.s);
  else if (Number.isInteger(b.l) && b.l > 0 && b.l <= 900 && Object.hasOwn(RADIO, b.k)) put("listen", b.k, b.l);      // seconds of radio
  else if (ACTS.includes(b.a)) put("act", b.a);
  else if (typeof b.t === "string" && /^[a-z]{2,12}$/.test(b.t)) put("topic", b.t);
  else if (typeof b.o === "string" && /^[0-9a-f]{10}$/.test(b.o)) {
    const i = await published(env, b.o);
    if (i && ["share", "save", "no"].includes(b.x)) put(b.x, `${i.t} (${i.pub})`.slice(0, 240));
    else if (i && !b.x) { put("open"); for (const t of new Set([i.topic, i.a && "animals"])) if (t) put("read", t); if (b.f === 1) put("first", i.id); put("story", `${i.t} (${i.pub})`.slice(0, 240)); }
  } else return [400, { error: "bad request" }];
  if (!rows.length) return [200, {}];
  if (sofar.day !== d) sofar = { day: d, n: 0 };
  const times = sofar.n > BUSY ? 10 : 1;
  if (times > 1 && Math.random() >= .1) return [200, {}];
  const up = env.DB.prepare("INSERT INTO stats VALUES (?1, ?2, ?3, ?4) ON CONFLICT (day, k, v) DO UPDATE SET n = n + ?4 RETURNING n");
  const done = await env.DB.batch([["hits", "", 1], ...rows].map(([k, v, n]) => up.bind(d, k, v, n * times)));
  sofar.n = done[0].results[0].n;
  if (came) await env.DB.batch([forget(env), env.DB.prepare("INSERT INTO arrivals (at, n, how) VALUES (?, ?, ?)").bind(Date.now(), times, came)]);
  // A call to the BBS or a visit to one of the shared games puts a pin on the callers' map.
  if (rows.some(r => r[0] === "act" && ["dial", "ship", "jack", "tomb", "saturn", "chess"].includes(r[1]))) await pin(env.DB, req.cf, d)?.run();
  return [200, {}];
}
const HOUR = 3600e3;
export const forget = env => env.DB.prepare("DELETE FROM arrivals WHERE at < ?").bind(Date.now() - HOUR);
// The box itself, drawn here and fetched again every 15 seconds while the owner's page is open.
async function rightNow(env) {
  const now = Date.now(), { results } = await env.DB.prepare("SELECT at, n, how FROM arrivals WHERE at > ? ORDER BY at DESC, id DESC").bind(now - HOUR).all();
  const n = results.reduce((a, r) => a + (r.at > now - HOUR / 2 ? r.n : 0), 0), ago = t => { const m = Math.floor((now - t) / 60e3); return m < 1 ? "Just now" : `${m} min ago`; };
  const list = results.slice(0, 8).map(r => { const h = JSON.parse(r.how);
    return `<li><b>${ago(r.at)}</b> ${h.fresh ? "New reader" : "Coming back"}, ${esc(h.place === "Unknown" ? "place unknown" : h.place)}, ${esc(h.on)}. ${h.from === "direct" ? "Came straight here" : `Came from ${esc(h.from)}`}, to ${esc(NAMES[h.p] || h.p)}.</li>`; });
  return `<p class="n"><b>${N(n)}</b> ${n === 1 ? "visit" : "visits"} started in the last 30 minutes</p>${list.length ? `<ul>${list.join("")}</ul>` : `<p class="q">Nobody has arrived in the last hour.</p>`}<p class="q">Checked at ${new Date(now).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit", second: "2-digit" })}</p>`;
}
// Which topics people tap and read most, best first, for the buttons on the front page. Only the order leaves here, never
// the numbers. It counts the two weeks ending yesterday, so the buttons change at most once a day.
// Also a small lift for stories several readers liked or opened. A like counts once per reader and an open once per device.
// Three likes or eight openers start it. Opens weigh less, because stories near the top get opened more just for being there.
export const lift = (likes, opens) => likes < 3 && opens < 8 ? 0 : Math.round(Math.min(.3, .04 * likes + .01 * opens) * 50) / 50;
async function lifts(env, d) {
  const [liked, opened] = await env.DB.batch([env.DB.prepare("SELECT id, n FROM stories WHERE d >= ? AND n > 0").bind(shift(d, -7)), env.DB.prepare("SELECT v AS id, SUM(n) AS n FROM stats WHERE k = 'first' AND day >= ? GROUP BY v").bind(shift(d, -7))]);
  const likes = new Map(liked.results.map(r => [r.id, r.n])), opens = new Map(opened.results.map(r => [r.id, r.n])), out = {};
  for (const id of new Set([...likes.keys(), ...opens.keys()])) { const n = lift(likes.get(id) || 0, opens.get(id) || 0); if (n) out[id] = n; }
  return out;
}
export async function popular(env, d = day()) {
  const { results } = await env.DB.prepare("SELECT v, SUM(CASE k WHEN 'topic' THEN n * 2 ELSE n END) AS n FROM stats WHERE k IN ('topic', 'read') AND v <> 'other' AND day >= ? AND day < ? GROUP BY v ORDER BY n DESC, v").bind(shift(d, -14), d).all();
  return [200, { topics: results.reduce((a, r) => a + r.n, 0) < 40 ? [] : results.map(r => r.v), lift: await lifts(env, d) }];
}
// Once a day (and whenever the owner looks): how many people are on the newsletter list, and all likes so far.
export async function daily(env, force) {
  const d = day(), db = env.DB;
  await db.prepare("DELETE FROM door WHERE at < ?").bind(Date.now() - STAY).run();
  if (!force && await db.prepare("SELECT 1 FROM stats WHERE day = ? AND k = 'readers'").bind(d).first()) return;
  const set = (k, n) => db.prepare("INSERT INTO stats VALUES (?1, ?2, '', ?3) ON CONFLICT (day, k, v) DO UPDATE SET n = ?3").bind(d, k, n).run();
  await set("likes", await db.prepare("SELECT COUNT(*) n FROM likes").first("n"));
  if (missing(env).length) return;
  await set("readers", (await readers(env)).length);
}

// ---- The door
const hash = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, "0")).join("");
const cookie = req => /(?:^|;\s*)__Host-owner=([0-9a-f]{64})/.exec(req.headers.get("cookie") || "")?.[1];
export const signedIn = async (req, env) => { const c = cookie(req); return !!c && !!await env.DB.prepare("SELECT 1 FROM door WHERE id = ? AND what = 'in' AND at > ?").bind(await hash(c), Date.now() - STAY).first(); };
const go = (to, set) => new Response(null, { status: 303, headers: { location: to, "cache-control": "no-store", ...(set && { "set-cookie": set }) } });
const cookieIs = (v, age) => `__Host-owner=${v}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`;
const ask = said => page("Your numbers", `${said ? `<p class="said" role="status">${said}</p>` : ""}<p>This page is only for the owner of the site.</p><form method="post"><button class="b" name="do" value="send">Email me a sign-in code</button></form>`);
const type = (id, said) => page("Check your email", `${said ? `<p class="said" role="status">${said}</p>` : ""}<p>A six-digit code is on its way to the owner’s address. It works for 15 minutes.</p><form method="post"><input type="hidden" name="id" value="${esc(id)}"><label for="c"><b>Code</b></label><br><input id="c" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required style="font:600 28px/1 ui-monospace,Menlo,monospace;letter-spacing:.2em;width:9em;max-width:100%;box-sizing:border-box;padding:12px;margin:8px 0 14px;border:1.5px solid #8d8674;border-radius:12px"><br><button class="b" name="do" value="enter">Sign in</button></form>`);
export async function statsPage(req, env, url) {
  const db = env.DB, inside = await signedIn(req, env), now = Date.now();
  if (req.method === "POST") {
    // These pages send no referrer, so a browser says "origin: null" even for our own forms. This header still tells.
    if (!["same-origin", null].includes(req.headers.get("sec-fetch-site"))) return page("Not from here", "<p>Please open the page itself and try again.</p>", 403);
    const f = await req.formData(), what = f.get("do");
    if (what === "out") { if (inside) await db.prepare("DELETE FROM door WHERE id = ?").bind(await hash(cookie(req))).run(); return go("/stats", cookieIs("", 0)); }
    if (what === "handle" && inside) return await claim(env, f.get("ship"))
      ? page("That’s you", `<p>You are now <b>${OWNERS_HANDLE}</b> in all the shared games. Your next move will show it.</p><p><a class="b" href="/stats">Back to your numbers</a></p>`)
      : page("No match", `<p>Nobody aboard has that call-back code. In the game, tap MY CALL-BACK CODE and copy it here.</p><p><a class="b" href="/stats">Back</a></p>`, 400);
    if (what === "send") {
      if (missing(env).length) return ask("Email isn’t set up yet, so a code can’t be sent.");
      const id = secret(), code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, "0");
      // At most eight codes a day, so nobody can fill the owner's inbox or keep guessing.
      const made = await db.prepare("INSERT INTO door (id, what, code, at) SELECT ?1, 'code', ?2, ?3 WHERE (SELECT COUNT(*) FROM door WHERE what = 'code' AND at > ?4) < 8").bind(id, await hash(id + code), now, now - DAY).run();
      if (!made.meta.changes) return ask("Too many codes were asked for today. Please try again tomorrow.");
      await resend(env, "POST", "/emails", { from: FROM, to: [env.OWNER.trim()], subject: `${code} is your sign-in code`, text: `${code}\n\nType this on your numbers page. It works for 15 minutes.\n\nIf you didn't ask for it, you can ignore this email. Nobody can get in without the code.` });
      return type(id);
    }
    if (what === "enter") {
      const id = String(f.get("id") || ""), code = String(f.get("code") || "").replace(/\D/g, "");
      const row = await db.prepare("UPDATE door SET tries = tries + 1 WHERE id = ? AND what = 'code' AND tries < 5 AND at > ? RETURNING code").bind(id, now - CODE).first();
      if (!row) return ask("That code has run out. Please ask for a new one.");
      if (row.code !== await hash(id + code)) return type(id, "That code didn’t match. Please check it and try again.");
      const key = secret();
      // The used code keeps its place in today's count of eight but can never be used again.
      await db.batch([db.prepare("UPDATE door SET tries = 99 WHERE id = ?").bind(id), db.prepare("INSERT INTO door (id, what, at) VALUES (?, 'in', ?)").bind(await hash(key), now)]);
      return go("/stats", cookieIs(key, STAY / 1000));
    }
  }
  if (!inside && url.searchParams.has("now")) return new Response("", { status: 403 });
  if (!inside) return url.pathname === "/stats" ? ask() : go("/stats");
  if (url.pathname === "/stats.csv") {
    const { results } = await db.prepare("SELECT * FROM stats WHERE k <> 'hits' ORDER BY day, k, n DESC").all();
    const cell = s => `"${String(s).replace(/^[=+\-@\t]/, "'$&").replaceAll('"', '""')}"`;
    return new Response("day,what,which,count\n" + results.map(r => [r.day, cell(r.k), cell(r.v), r.n].join(",")).join("\n"), { headers: { "content-type": "text/csv;charset=utf-8", "content-disposition": 'attachment; filename="good-news-numbers.csv"', "cache-control": "no-store" } });
  }
  if (url.searchParams.has("now")) return new Response(await rightNow(env), { headers: { "content-type": "text/html;charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'" } });
  if (url.searchParams.has("readers")) return readersPage(env);
  if (url.searchParams.has("report")) return reportPage(env);
  if (url.searchParams.has("map")) return mapPage(env, url);
  return numbers(env, url);
}

// ---- Who gets the newsletter
async function readersPage(env) {
  const back = `<p><a class="b" href="/stats">Back to your numbers</a></p>`;
  if (missing(env).length) return page("Newsletter readers", `<p>The newsletter isn’t set up yet.</p>${back}`);
  const all = await readers(env);
  return page("Newsletter readers", `<style>table{border-collapse:collapse;width:100%;font-size:17px}td{padding:12px 0;border-bottom:1px solid #e6dfcd;overflow-wrap:anywhere}td span{display:block;color:#5d584d;font-size:16px}</style>
<p><b>${N(all.length)}</b> ${all.length === 1 ? "person gets" : "people get"} the Sunday email.</p>${all.length ? `<table>${all.slice(0, 1000).map(c => { const d = Date.parse(String(c.at).replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00")); return `<tr><td>${esc(c.email)}<span>${c.place === "Unknown" ? "State not known" : esc(c.place)}${d ? `, joined ${nice(day(d), { month: "long", day: "numeric", year: "numeric" })}` : ""}</span></td></tr>`; }).join("")}</table>` : ""}
<p><small>Newest first. The state is a best guess from their connection when they confirmed. It was not kept before December 27, 2026. Anyone who unsubscribes drops off this list. Please keep these addresses private.</small></p>${back}`);
}

// ---- The page
export const N = n => Math.round(n).toLocaleString("en-US"), nice = (d, o = { month: "short", day: "numeric" }) => new Date(d + "T12:00Z").toLocaleDateString("en-US", { timeZone: "UTC", ...o });
export const span = s => s < 3600 ? mins(s) : `${(s / 3600).toFixed(1)} hours`;
const mins = s => s < 60 ? `${Math.round(s)} sec` : `${Math.floor(Math.round(s) / 60)}m ${Math.round(s) % 60}s`;
export const NAMES = { home: "The news page", coffee: "The Coffee Shop", seniors: "For senior centers", sundays: "Past Sunday emails", cup: "Finished a cup at the Coffee Shop", deed: "Rang the Good Deed Bell", book: "Signed the guestbook", village: "The Village", town: "Walked into the Village", about: "Why I made this", sources: "Where our news comes from", privacy: "Privacy", send: "Send us your news", bbs: "BBS Games", ship: "Space Ship of Death", blackjack: "Blackjack", jack: "Opened Blackjack", tomb: "The Tomb of King Tut", saturn: "Two Jumps from Saturn", chess: "Chess by Phone Call", map: "Callers’ Map", dial: "Dialed in to the BBS", nib: "Played Nobody Saw Nib", booth: "Used the Photo Booth", card: "Mailed a postcard", spread: "Shared the whole page", paper: "The Good News Paper", radio: "Good News Radio", recognition: "Recognition", cert: "Printed a certificate", print: "Printed the Good News Paper" };
const TOPICS = { ai: "AI", planet: "Nature", culture: "Arts & Music", ufo: "UFOs and paranormal" };
const RANGES = [[1, "Today"], [-1, "Yesterday"], [7, "7 days"], [30, "30 days"], [90, "90 days"], [365, "A year"], [0, "All"]];
const rangeOf = url => { const q = +url.searchParams.get("days"); return url.searchParams.has("days") && RANGES.some(r => r[0] === q) ? q : 30; };
const PILLS = ".q{color:#5d584d;font-size:16px}.g{display:flex;flex-wrap:wrap;gap:6px;margin:14px 0}.g a{padding:9px 14px;min-height:24px;border:1.5px solid #d9d1bc;border-radius:99px;color:#1b1a17;text-decoration:none;font-size:16px}.g a[aria-current]{background:#1b1a17;color:#fff;border-color:#1b1a17}";
// The first and last day of a stretch, and of the one just before it.
function stretch(range, t = day()) {
  const until = range === -1 ? shift(t, -1) : t, len = Math.abs(range) || 1, since = range ? shift(until, 1 - len) : "";
  return { since, until, len, from: since && shift(since, -len), to: since && shift(since, -1) };
}
// "Title (Publisher)" ends with the publisher, whose own name may have brackets in it.
export function pubOf(v) {
  if (!v.endsWith(")")) return "";
  for (let i = v.length - 1, deep = 0; i > 0; i--) { if (v[i] === ")") deep++; else if (v[i] === "(" && !--deep) return v.slice(i + 1, -1); }
  return "";
}
export const BEGAN = "2026-12-31", LATER = ["share", "save", "no", "listen", "joined"];      // these were not counted before that day
export const GAMES = [["nib", "Nobody Saw Nib", "days solved"], ["ship", "Space Ship of Death", "targets caught"], ["jack", "Blackjack", "hands finished"], ["tomb", "The Tomb of King Tut", "times King Tut was found"], ["saturn", "Two Jumps from Saturn", "times the secret port was found"], ["chess", "Chess by Phone Call", "games finished"]];
async function numbers(env, url) {
  let late = "";
  await daily(env, true).catch(e => { console.error(e); late = " The newsletter count may be out of date."; });
  const range = rangeOf(url), t = day();
  const rows = (await env.DB.prepare("SELECT day, k, v, n FROM stats WHERE k IN ('people','new','week','month','visit','secs','open','readers','likes','page','joined','share','save','no','listen') ORDER BY day").all()).results;
  const first = rows[0]?.day || t, S = stretch(range, t), until = S.until, since = [[S.since, first].sort()[1], until].sort()[0];
  const at = new Map(); for (const r of rows) at.set(r.day + r.k, (at.get(r.day + r.k) || 0) + r.n);
  const get = (d, k) => at.get(d + k) || 0, sum = (k, a, b = until) => rows.reduce((s, r) => s + (r.k === k && r.day >= a && r.day <= b ? r.n : 0), 0);
  const days = []; for (let d = since; d <= until; d = shift(d, 1)) days.push({ d, all: get(d, "people"), fresh: Math.min(get(d, "new"), get(d, "people")) });
  const visits = sum("visit", since), people = sum("people", since), fresh = sum("new", since), month = t.slice(0, 7) + "-01", last = k => rows.findLast(r => r.k === k)?.n || 0;
  // Against the stretch just before, once there is a whole one to compare with. Small numbers swing too much for a percentage.
  const was = k => S.from && S.from >= first && !(LATER.includes(k) && S.from <= BEGAN) ? sum(k, S.from, S.to) : null;
  const versus = (n, b, say = N) => b === null ? "" : range === 1 ? `${say(b)} all day yesterday` : b < 20 ? `${say(b)} the ${S.len === 1 ? "day" : `${S.len} days`} before` : Math.round((n - b) / b * 100) === 0 ? "about the same as before" : `${n > b ? "▲ up" : "▼ down"} ${Math.abs(Math.round((n - b) / b * 100))}% from ${say(b)}`;
  const tile = (n, what, more = "") => `<div class="t"><b>${n}</b><span>${what}</span>${more && `<small>${more}</small>`}</div>`;
  const top = async (k, most = 10) => (await env.DB.prepare("SELECT v, SUM(n) n FROM stats WHERE k = ? AND day >= ? AND day <= ? GROUP BY v ORDER BY n DESC, v LIMIT ?").bind(k, since, until, most).all()).results;
  const [ways, sites, stories, on, place, pages, acts, land, path, topic, read, bot, shared, saved, no, listen] = await Promise.all([["way"], ["from", 1000], ["story", 5000], ["on"], ["place"], ["page", 30], ["act", 100], ["land"], ["path"], ["topic"], ["read"], ["bot"], ["share"], ["save"], ["no"], ["listen"]].map(q => top(...q)));
  const story = stories.slice(0, 10), known = v => v.includes(".") || way(v) !== "Links you named", from = sites.filter(r => known(r.v)).slice(0, 10), named = sites.filter(r => !known(r.v)).slice(0, 30);
  const pubs = [...stories.reduce((m, r) => { const p = pubOf(r.v); return p ? m.set(p, (m.get(p) || 0) + r.n) : m; }, new Map())].map(([v, n]) => ({ v, n })).sort((a, b) => b.n - a.n || (a.v < b.v ? -1 : 1)).slice(0, 10);
  const did = v => acts.find(r => r.v === v)?.n || 0, games = GAMES.map(([g, name, unit]) => [name, did(g), did(g + "end"), unit]).filter(g => g[1] || g[2]), act = acts.filter(r => !GAMES.some(([g]) => r.v === g || r.v === g + "end"));
  for (const r of listen) r.v = RADIO[r.v];
  for (const r of path) r.v = r.v.split(">").map(p => NAMES[p]).join(" → ");
  for (const r of [...topic, ...read]) r.v = TOPICS[r.v] || r.v[0].toUpperCase() + r.v.slice(1);
  const table = (title, list, none = "Nothing yet.", say = N) => `<h2>${title}</h2>` + (list.length ? `<table class="r">${list.map(r => `<tr><td>${esc(NAMES[r.v] || r.v)}<i style="width:${Math.max(1, r.n / list[0].n * 100).toFixed(1)}%"></i></td><td>${say(r.n)}</td></tr>`).join("")}</table>` : `<p class="q">${none}</p>`);
  const mail = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM cards WHERE up = 0) + (SELECT COUNT(*) FROM book WHERE up = 0) n").first("n");
  const months = [...new Set(rows.map(r => r.day.slice(0, 7)))].reverse().slice(0, 36), of = (m, k) => rows.reduce((s, r) => s + (r.k === k && r.day.startsWith(m) ? r.n : 0), 0), end = (m, k) => rows.findLast(r => r.k === k && r.day.startsWith(m))?.n ?? 0;
  const body = `<style>main{max-width:760px}.tt{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:14px 0}.t{background:#f8f5ec;border-radius:14px;padding:14px 16px}a.t{color:inherit;text-decoration:none;border:1.5px solid #8d8674}.t b{display:block;font:700 30px/1.15 Georgia,serif}.t span{display:block;font-size:16px;line-height:1.3}.t small{display:block;font-size:14px;line-height:1.3;margin-top:4px}
h2{margin:34px 0 8px;font-size:24px}${PILLS}.map{display:inline-block;vertical-align:3px;margin-left:12px;padding:9px 16px;min-height:26px;box-sizing:content-box;border:1.5px solid #1b1a17;border-radius:99px;color:#1b1a17;text-decoration:none;font:600 16px/1.6 -apple-system,"Segoe UI",Roboto,Arial,sans-serif}
table{border-collapse:collapse;width:100%;font-size:16px;font-variant-numeric:tabular-nums}td,th{padding:8px 6px;border-bottom:1px solid #e6dfcd;text-align:right;vertical-align:top}td:first-child,th:first-child{text-align:left;overflow-wrap:anywhere}th{font-size:14px;color:#5d584d;font-weight:600}.r i{display:block;height:4px;border-radius:0 4px 4px 0;background:#257de0;margin-top:5px}.w{overflow-x:auto}.w td:first-child,.w th:first-child{overflow-wrap:normal;white-space:nowrap}.w small{white-space:nowrap}
svg{display:block;width:100%;max-width:640px;height:auto;touch-action:pan-y}svg text{font:12px -apple-system,"Segoe UI",Roboto,Arial,sans-serif;fill:#5d584d}.k{display:flex;gap:18px;font-size:15px;color:#5d584d}.k span::before{content:"";display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:6px;background:#257de0}.k span+span::before{background:#f47230}.now{border:2px solid #1b1a17;border-radius:14px;padding:14px 16px;margin:14px 0}.now h2{margin:0;font-size:22px}.now p{margin:6px 0}.now .n b{font:700 30px/1.15 Georgia,serif}.now ul{list-style:none;margin:8px 0;padding:0;font-size:16px;line-height:1.4}.now li{padding:8px 0;border-top:1px solid #e6dfcd}.mk{background:#f8f5ec;border-radius:14px;padding:14px 16px;margin:14px 0}.mk label{display:block;font-size:16px}.mk input,.mk select{font:inherit;width:100%;box-sizing:border-box;min-height:48px;padding:10px 12px;margin:4px 0 10px;border:1.5px solid #8d8674;border-radius:12px;background:#fff;color:#1b1a17}#ml{margin:4px 0 8px;overflow-wrap:anywhere;font-weight:600}#say{min-height:1.5em;font-size:16px;margin:4px 0}</style>
<p class="q">Counting began ${nice(first, { month: "long", day: "numeric", year: "numeric" })}. Days are Ohio days.${late}</p>
<section class="now"><h2>Right now</h2><div id="now">${await rightNow(env)}</div></section>
<div class="tt">${tile(N(get(t, "people")), "readers today", `${N(get(shift(t, -1), "people"))} yesterday`)}${tile(N(sum("week", monday(t), t)), "different readers this week", `${N(sum("week", shift(monday(t), -7), shift(monday(t), -1)))} last week`)}${tile(N(sum("month", month, t)), `different readers in ${nice(t, { month: "long" })}`)}<a class="t" href="/stats?readers">${tile(N(last("readers")), "newsletter readers", "Tap to see who").slice(15, -6)}</a></div>
<nav class="g" aria-label="How far back">${RANGES.map(([n, s]) => `<a href="?days=${n}"${n === range ? ' aria-current="page"' : ""}>${s}</a>`).join("")}</nav>
<h2 style="margin-top:20px">Readers each day</h2>${chart(days)}
<div class="tt">${tile(N(visits), "visits", versus(visits, was("visit")))}${tile(N(fresh), "new readers", versus(fresh, was("new")))}${tile(people ? `${Math.round((people - Math.min(fresh, people)) / people * 100)}%` : "–", "were coming back", "share of each day’s readers, averaged")}${tile(visits ? mins(sum("secs", since) / visits) : "–", "average visit")}${tile(visits ? (sum("page", since) / visits).toFixed(1) : "–", "pages in a visit")}${[["open", "stories opened"], ["share", "stories shared"], ["save", "stories saved"], ["joined", "newsletter sign-ups"]].map(([k, s]) => tile(N(sum(k, since)), s, versus(sum(k, since), was(k)))).join("")}${tile(span(sum("listen", since)), "of radio played", was("listen") === null ? "" : range === 1 ? `${span(was("listen"))} all day yesterday` : `${span(was("listen"))} the ${S.len === 1 ? "day" : `${S.len} days`} before`)}${tile(N(last("likes")), "likes, all time")}</div>
${table("How they got here", ways)}<p class="q">“Direct” means they typed the address, used a bookmark or Home Screen icon, or their app didn’t say.</p>${table("Sites that sent them", from)}${table("Links you named", named, "None used yet. Make one below for each place you share the page, and its visits show up here.")}<div class="mk"><label for="mn"><b>Make a named link</b></label><input id="mn" maxlength="40" placeholder="Troy library" autocomplete="off"><label for="mp">Opens</label><select id="mp"><option value="">The news page</option>${["seniors", "paper", "radio", "village", "coffee", "bbs", "recognition"].map(p => `<option value="${p}">${esc(NAMES[p])}</option>`).join("")}</select><p id="ml" role="status"></p><button id="mc" hidden>Copy the link</button></div>${table(`Where they are <a class="map" href="/stats?map&amp;days=${range}">Map</a>`, place)}${table("Where they start", land)}${table("Where they go next", path)}${table("Pages opened", pages)}${table("Topics tapped", topic)}${table("Stories opened, by topic", read)}${table("Most opened stories", story)}${table("Most opened publishers", pubs)}${table("Most shared stories", shared)}${table("Most saved stories", saved)}${table("Marked “Not good news”", no)}<h2>Games</h2>${games.length ? `<div class="w"><table><tr><th>Game</th><th>Opened</th><th>Finished</th></tr>${games.map(([g, a, b, u]) => `<tr><td>${g}</td><td>${N(a)}</td><td>${N(b)}<br><small>${u}</small></td></tr>`).join("")}</table></div>` : `<p class="q">Nothing yet.</p>`}${table("Radio stations, by time played", listen, "Nothing yet.", span)}${table("Printing, radio and other things", act)}${table("What they read on", on)}${table("Bots, not counted above", bot, "None seen yet.")}
<h2>Month by month</h2><div class="w"><table><tr><th>Month</th><th>Readers</th><th>New</th><th>Visits</th><th>Avg. visit</th><th>Stories opened</th><th>Newsletter</th></tr>${months.map(m => { const v = of(m, "visit"); return `<tr><td>${nice(m + "-01", { month: "short", year: "numeric" })}</td><td>${N(of(m, "month"))}</td><td>${N(of(m, "new"))}</td><td>${N(v)}</td><td>${v ? mins(of(m, "secs") / v) : "–"}</td><td>${N(of(m, "open"))}</td><td>${N(end(m, "readers"))}</td></tr>`; }).join("")}</table></div>
<h2>Good to know</h2><p class="q">A “reader” is a browser, not a person, so someone who uses a phone and a computer counts twice. An iPhone can forget a reader who stays away for a week or more, and they then count as new. Any stretch that includes today runs a little low until the day is over. Sharing, saving, radio time, finished games and newsletter sign-ups have been counted since December 31, 2026. Bots are kept out of the reader numbers. The list of them is only the ones that run the page the way a browser does; simpler ones never show up here.</p>
<p><a class="b" href="${esc(env.SITE)}?dontcount">Don’t count my visits</a> <a class="b" style="background:#fff;color:#1b1a17" href="/stats.csv">Download it all</a> <a class="b" style="background:#fff;color:#1b1a17" href="/stats?report">See this week’s report</a></p><p class="q">This browser is signed in, so its visits are left out by themselves. For a browser or device you don’t sign in on, tap “Don’t count my visits” there.</p><h2>Guestbook and postcards</h2><p class="q">${mail ? `${N(mail)} waiting for your yes or no.` : "None waiting."} Nothing shows until you say yes.</p><p><a class="b" href="/desk">Open the approval desk</a></p><h2>Your name in the game</h2><p class="q">Come aboard <a href="${esc(env.SITE)}ship">Space Ship of Death</a> under any name, then paste your call-back code here to become ${OWNERS_HANDLE}. Only you can.</p><form method="post"><label for="ship">Call-back code</label><br><input id="ship" name="ship" autocomplete="off" placeholder="XXXX-XXXX-XXXX" maxlength="16" style="font:inherit;font-size:18px;padding:12px;margin:6px 0 10px;width:100%;max-width:320px;border:1px solid #8a8373;border-radius:8px"><br><button name="do" value="handle">Make this me</button></form><form method="post"><button name="do" value="out">Sign out</button></form>`;
  return page("Your numbers", body, 200, `for(const g of document.querySelectorAll('[data-t]')){const f=()=>{document.getElementById('say').textContent=g.dataset.t};g.onpointerenter=f;g.onclick=f;g.onfocus=f}
const box=document.getElementById('now'),look=async()=>{if(document.visibilityState!=='visible')return;try{const r=await fetch('/stats?now');if(r.ok&&!r.redirected)box.innerHTML=await r.text()}catch{}};setInterval(look,15000);document.addEventListener('visibilitychange',look);
const I=i=>document.getElementById(i),link=()=>{const n=I('mn').value.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');I('mc').hidden=!n;I('mc').textContent='Copy the link';return I('ml').textContent=n?'${esc(env.SITE)}'+I('mp').value+'?from='+n:''};I('mn').oninput=I('mp').onchange=link;I('mc').onclick=async()=>{const u=link();try{await navigator.clipboard.writeText(u);I('mc').textContent='Copied'}catch{I('mc').textContent='Press and hold the link to copy it'}}`);
}
// ---- The map: visits by state and by country, from the same daily totals. Nothing finer than that is ever kept.
const TINTS = ["#9dc8f7", "#6aabf1", "#338ced", "#1b64be", "#0e3d7e"], NONE = "#ebe6d8";
function steps(max) {                     // the lowest number that earns each shade
  if (max <= 5) return Array.from({ length: max }, (_, i) => i + 1);
  return [...new Set([0, 1, 2, 3, 4].map(i => Math.max(i + 1, Math.ceil(max ** (i / 5)))))];
}
function drawn(id, title, shapes, box, counts, extra = "") {
  const max = Math.max(0, ...counts.values()), at = steps(max), tint = n => TINTS[TINTS.length - at.length + at.findLastIndex(x => n >= x)];
  const said = (name, n) => `${name}: ${N(n)} visit${n === 1 ? "" : "s"}`;
  let land = `<path d="${extra}" fill="${NONE}"/>`, top = "";
  for (const [name, d] of shapes) {
    const n = counts.get(name) || 0, dot = Array.isArray(d);
    if (!n) { if (!dot) land += `<path d="${d}" fill="${NONE}" data-t="${esc(name)}: no visits"/>`; continue; }
    const look = `fill="${tint(n)}" class="on" data-t="${esc(said(name, n))}" tabindex="0" role="img" aria-label="${esc(said(name, n))}"`;
    top += dot ? `<circle cx="${d[0]}" cy="${d[1]}" r="75" ${look}/>` : `<path d="${d}" ${look}/>`;
  }
  const key = at.map((x, i) => { const to = i + 1 < at.length ? at[i + 1] - 1 : max; return `<span><i style="background:${tint(x)}"></i>${N(x)}${to > x ? `–${N(to)}` : ""}</span>`; }).join("");
  return `<h2 id="${id}">${title}</h2><p class="tell" data-for="${id}" role="status">${max ? "Tap a colored place for its number." : "No visits from here yet in this stretch."}</p><svg viewBox="0 0 ${box[0]} ${box[1]}" aria-labelledby="${id}"><g stroke="#fff" stroke-width="7" stroke-linejoin="round">${land}${top}</g></svg><div class="key"><span><i style="background:${NONE}"></i>None</span>${key}</div>`;
}
async function mapPage(env, url) {
  const range = rangeOf(url), { results } = await env.DB.prepare("SELECT v, SUM(n) n FROM stats WHERE k = 'place' AND day >= ? AND day <= ? GROUP BY v ORDER BY n DESC, v").bind(stretch(range).since, stretch(range).until).all();
  const names = new Intl.DisplayNames("en", { type: "region" }), abroad = Object.entries(WORLD).map(([k, d]) => [names.of(k), d]), home = names.of("US");
  const states = new Map(), lands = new Map(), known = new Set(abroad.map(x => x[0])); let lost = 0, all = 0, off = 0;
  for (const { v, n } of results) {
    all += n;
    if (US[v]) { states.set(v, n); lands.set(home, (lands.get(home) || 0) + n); }
    else if (v === "Unknown") lost += n;
    else { const c = v === "Georgia (country)" ? "Georgia" : v; lands.set(c, (lands.get(c) || 0) + n); if (!known.has(c)) off += n; }
  }
  const list = (title, m) => m.size ? `<h2>${title}</h2><table>${[...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([k, n]) => `<tr><td>${esc(k)}</td><td>${N(n)}</td></tr>`).join("")}</table>` : "";
  return page("Where readers are", `<style>main{max-width:760px}${PILLS}h2{margin:34px 0 4px;font-size:24px}.tell{margin:0 0 8px;min-height:1.5em}svg{display:block;width:100%;height:auto;touch-action:pan-x pan-y pinch-zoom}svg [data-t]{cursor:pointer;outline:0}svg .hit{fill:none;stroke:#1b1a17;stroke-width:26;stroke-linejoin:round;pointer-events:none}.key{display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:10px;font-size:15px;color:#5d584d}.key i{display:inline-block;width:14px;height:14px;border-radius:3px;margin-right:6px;vertical-align:-2px}table{border-collapse:collapse;width:100%;font-size:16px;font-variant-numeric:tabular-nums}td{padding:8px 6px;border-bottom:1px solid #e6dfcd}td+td{text-align:right}</style>
<nav class="g" aria-label="How far back">${RANGES.map(([n, s]) => `<a href="?map&amp;days=${n}"${n === range ? ' aria-current="page"' : ""}>${s}</a>`).join("")}</nav>
<p><b>${N(all)}</b> ${all === 1 ? "visit" : "visits"} to the site. The darker the color, the more visits.</p>
${drawn("us", "United States", Object.entries(US), US_BOX, states)}${drawn("world", "The world", abroad, WORLD_BOX, lands, NOBODY)}
${list("By state", states)}${list("By country", lands)}
<p class="q">${lost ? `${N(lost)} ${lost === 1 ? "visit" : "visits"} came from a place we couldn’t tell. ` : ""}${off ? `${N(off)} from very small places not on this map; see the list. ` : ""}This counts visits to every page, news and BBS together. Each place is a best guess from the reader’s internet connection, so it can be off by a state, mostly on cell phones. Only totals by state and country are kept, never a city or a person.</p>
<p><a class="b" href="/stats?days=${range}">Back to your numbers</a></p>`, 200, `for(const g of document.querySelectorAll('svg [data-t]')){const s=g.closest('svg'),p=s.previousElementSibling,f=()=>{p.textContent=g.dataset.t;s.querySelector('.hit')?.remove();const o=g.cloneNode();for(const k of ['tabindex','role','aria-label','data-t'])o.removeAttribute(k);o.setAttribute('class','hit');s.append(o)};g.onpointerenter=f;g.onclick=f;g.onfocus=f}`);
}
// Bars, one a day; long ranges are grouped by week or month (then a bar is the daily average).
function chart(days) {
  const by = days.length > 400 ? d => d.slice(0, 7) : days.length > 100 ? monday : null;
  let bars = days.map(x => ({ ...x, name: nice(x.d, { weekday: "short", month: "short", day: "numeric" }), short: nice(x.d) }));
  if (by) { const g = new Map(); for (const x of days) { const k = by(x.d), o = g.get(k) || g.set(k, { d: k, all: 0, fresh: 0, c: 0 }).get(k); o.all += x.all; o.fresh += x.fresh; o.c++; }
    bars = [...g.values()].map(o => ({ all: o.all / o.c, fresh: o.fresh / o.c, name: (days.length > 400 ? nice(o.d + "-01", { month: "long", year: "numeric" }) : "Week of " + nice(o.d)) + ", a day", short: days.length > 400 ? nice(o.d + "-01", { month: "short", year: "2-digit" }) : nice(o.d) })); }
  const W = 360, H = 200, L = 38, B = 26, T = 12, max = Math.max(4, ...bars.map(b => b.all)), p = 10 ** Math.floor(Math.log10(max)), tick = [.5, 1, 2, 2.5, 5].map(x => x * p).find(x => Number.isInteger(x) && max / x <= 4.5) || Math.ceil(max / 4), top = Math.ceil(max / tick) * tick;
  const y = v => T + (H - T - B) * (1 - v / top), step = (W - L) / bars.length, w = Math.min(40, Math.max(1.5, step - (step > 6 ? 2 : 1))), every = Math.ceil(bars.length / 4);
  const cap = (x, a, b, c) => { const h = a - b, r = Math.min(4, w / 2, h); return h <= 0 ? "" : `<path fill="${c}" d="M${x} ${a}V${b + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${a}z"/>`; };
  let s = ""; for (let v = 0; v <= top; v += tick) s += `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="#e6dfcd"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${N(v)}</text>`;
  bars.forEach((b, i) => {
    const x = +(L + i * step + (step - w) / 2).toFixed(2), back = b.all - b.fresh, mid = y(back), t = `${b.name}: ${N(b.all)} reader${Math.round(b.all) === 1 ? "" : "s"}, ${N(b.fresh)} new, ${N(back)} coming back`;
    s += `<g data-t="${esc(t)}" tabindex="0" role="img" aria-label="${esc(t)}"><rect x="${L + i * step}" y="${T}" width="${step}" height="${H - T - B}" fill="transparent"/>${b.fresh > 0 && back > 0 ? `<rect fill="#257de0" x="${x}" y="${mid}" width="${w}" height="${y(0) - mid}"/>` : cap(x, y(0), mid, "#257de0")}${cap(x, back > 0 ? mid - 2 : y(0), y(b.all), "#f47230")}</g>`;
    if ((bars.length - 1 - i) % every === 0) s += `<text x="${Math.min(W - 20, L + (i + .5) * step)}" y="${H - 8}" text-anchor="middle">${b.short}</text>`;
  });
  return `<div class="k"><span>Coming back</span><span>New</span></div><svg viewBox="0 0 ${W} ${H}">${s}</svg><p id="say" role="status">${bars.length > 1 ? "Tap a bar for its numbers." : esc(`${bars[0].name}: ${N(bars[0].all)} readers so far`)}</p>`;
}
