// Postcards from callers. The photo never leaves the caller's device: only the letters it was turned into are sent, with
// a place and one line of good news. Nothing shows until the owner says yes at https://go.andnowgoodnews.com/desk
//   POST /card {"do": "mail", "key": the device's secret for this card, "place", "line", "pic": letters, "ok": true}
//   POST /card {"do": "look" or "back", "key"}   is mine up yet, and take it back
//   GET  /cards  the ones being shown, newest first      GET /card?id=5  one picture
import { CITIES, MIDDLE } from "./map/cities.js";
import { esc, FROM, missing, page, resend } from "./letter.js";
import { day, signedIn } from "./stats.js";
import { deskPages, judge } from "./book.js";
export const CARD_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS cards (id INTEGER PRIMARY KEY AUTOINCREMENT, h TEXT NOT NULL UNIQUE, place TEXT NOT NULL, line TEXT NOT NULL, spot TEXT, pic TEXT NOT NULL, day TEXT NOT NULL, up INTEGER NOT NULL DEFAULT 0, told INTEGER NOT NULL DEFAULT 0, net TEXT)",
];
const SAME_NETWORK = 3, WAITING = 100, KEEP_WAITING = 60;   // cards a day from one network, most waiting at once, days one may wait
const hash = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("card:" + s)))].map(b => b.toString(16).padStart(2, "0")).join("");

// ---- What may be sent
const tidyText = s => typeof s === "string" ? s.normalize("NFC").replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim() : "";
const words = (s, most) => s.length >= 2 && s.length <= most && /^[\p{Script=Latin}\p{M}0-9 .,'"!?&():;\/-]+$/u.test(s) && !s.split(" ").some(w => w.length > 26);
const contact = s => /https?:|www\.|\.(com|net|org|io|co|me)\b|(\d[ .()-]*){7}/i.test(s);
// Only the booth's own twelve marks, in its own shape, so nobody can write words in the picture.
export const isPicture = p => Array.isArray(p) && p.length >= 20 && p.length <= 55 && p.every(l => typeof l === "string" && l.length <= 80 && /^[ .':;+=oxO#@-]*$/.test(l)) && p.join("").replace(/ /g, "").length > 150;

// ---- Where it goes on the callers' map. It uses only what the sender typed.
const flat = s => s.normalize("NFD").replace(/[^\x20-\x7e]/g, "").toLowerCase().replace(/^the /, "").replace(/\bsaint\b/g, "st").replace(/\bmount\b/g, "mt").replace(/\bfort\b/g, "ft").replace(/ city$/, "").replace(/[^a-z]/g, "");
const STATES = "AL Alabama,AK Alaska,AZ Arizona,AR Arkansas,CA California,CO Colorado,CT Connecticut,DE Delaware,DC District of Columbia,FL Florida,GA Georgia,HI Hawaii,ID Idaho,IL Illinois,IN Indiana,IA Iowa,KS Kansas,KY Kentucky,LA Louisiana,ME Maine,MD Maryland,MA Massachusetts,MI Michigan,MN Minnesota,MS Mississippi,MO Missouri,MT Montana,NE Nebraska,NV Nevada,NH New Hampshire,NJ New Jersey,NM New Mexico,NY New York,NC North Carolina,ND North Dakota,OH Ohio,OK Oklahoma,OR Oregon,PA Pennsylvania,RI Rhode Island,SC South Carolina,SD South Dakota,TN Tennessee,TX Texas,UT Utah,VT Vermont,VA Virginia,WA Washington,WV West Virginia,WI Wisconsin,WY Wyoming";
let areas;
function area(s) {
  if (!areas) {
    areas = new Map(); const name = new Intl.DisplayNames("en", { type: "region" });
    for (const k of Object.keys(MIDDLE)) if (k.length === 2) areas.set(flat(name.of(k)), k);
    for (const [n, k] of [["England", "GB"], ["Scotland", "GB"], ["Wales", "GB"], ["UK", "GB"], ["Turkey", "TR"], ["Holland", "NL"], ["Czech Republic", "CZ"], ["Bahamas", "BS"]]) areas.set(flat(n), k);
    for (const r of STATES.split(",")) { areas.set(flat(r.slice(0, 2)), "US-" + r.slice(0, 2)); areas.set(flat(r.slice(3)), "US-" + r.slice(0, 2)); }
    areas.set("dc", "US-DC");
  }
  return areas.get(flat(s));
}
export function spotOf(text) {
  const p = text.split(",").map(s => s.trim()).filter(Boolean);
  if (p.length > 1 && /^(usa?|u\.s\.a?\.?|united states|america)$/i.test(p.at(-1))) p.pop();
  const key = area(p.at(-1) || "");
  if (!key) return null;
  const want = p.length > 1 && flat(p[0]), hit = want && (CITIES[key] || "").split(";").map(r => r.split("|")).find(r => flat(r[0]) === want);
  return hit ? hit.slice(1).map(Number) : MIDDLE[key] || null;
}

// ---- The caller's side
let kept = { at: 0 };
const RULES = { place: "Please check the place: letters and commas only, 40 at most.", line: "Please check your good news: plain letters only, 90 at most.", contact: "Please leave out phone numbers, email and web addresses.", pic: "That picture did not come through. Please make it again in the booth." };
export async function card(req, env, network) {
  const text = await req.text(), no = k => [400, { error: k, t: RULES[k] }];
  let b; try { b = text.length < 9000 && JSON.parse(text); } catch {}
  if (!b || typeof b.key !== "string" || !/^[0-9a-f]{32}$/.test(b.key)) return [400, { error: "bad request" }];
  const db = env.DB, h = await hash(b.key), d = day();
  if (b.do === "look") { const r = await db.prepare("SELECT id, up FROM cards WHERE h = ?").bind(h).first(); return [200, { is: !r ? "gone" : r.up ? "shown" : "waiting", id: r?.up ? r.id : 0 }]; }
  if (b.do === "back") { await db.prepare("DELETE FROM cards WHERE h = ?").bind(h).run(); kept.at = 0; return [200, { is: "gone" }]; }
  if (b.do !== "mail" || b.ok !== true) return [400, { error: "bad request" }];
  const place = tidyText(b.place), line = tidyText(b.line);
  if (!words(place, 40)) return no("place");
  if (!words(line, 90)) return no("line");
  if (contact(place + " " + line)) return no("contact");
  if (!isPicture(b.pic)) return no("pic");
  const net = await network(req.headers.get("cf-connecting-ip") || ""), spot = spotOf(place);
  // Sending the same card twice, on a shaky connection, keeps just one.
  const made = await db.prepare("INSERT OR IGNORE INTO cards (h, place, line, spot, pic, day, net) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7 WHERE (SELECT COUNT(*) FROM cards WHERE net = ?7 AND day = ?6) < ?8 AND (SELECT COUNT(*) FROM cards WHERE up = 0) < ?9")
    .bind(h, place, line, spot && JSON.stringify(spot), b.pic.map(l => l.trimEnd()).join("\n"), d, net, SAME_NETWORK, WAITING).run();
  if (!made.meta.changes && !await db.prepare("SELECT 1 FROM cards WHERE h = ?").bind(h).first()) return [429, { error: "busy", t: "The mailbag is full today. Please try again tomorrow." }];
  return [200, { is: "waiting" }];
}
export async function cards(env) {
  if (Date.now() - kept.at > 30e3) {
    const { results } = await env.DB.prepare("SELECT id, place, line, day, spot FROM cards WHERE up = 1 ORDER BY id DESC LIMIT 300").all();
    kept = { at: Date.now(), data: { cards: results.map(r => [r.id, r.place, r.line, r.day, ...(r.spot ? JSON.parse(r.spot) : [])]) } };
  }
  return [200, kept.data];
}
export async function oneCard(url, env) {
  const id = url.searchParams.get("id"), r = /^\d{1,9}$/.test(id || "") && await env.DB.prepare("SELECT id, place, line, day, pic FROM cards WHERE id = ? AND up = 1").bind(+id).first();
  return r ? [200, { ...r, pic: r.pic.split("\n") }] : [404, { error: "That postcard is no longer in the rack." }];
}

// ---- Every hour: forget yesterday's scrambled networks and cards nobody got to, and tell the owner about new ones.
export async function tidyCards(env, now = Date.now()) {
  const d = day(now), db = env.DB;
  await db.batch([db.prepare("UPDATE cards SET net = NULL WHERE net IS NOT NULL AND day < ?").bind(d),
    db.prepare("DELETE FROM cards WHERE up = 0 AND day < date(?, ?)").bind(d, `-${KEEP_WAITING} days`)]);
  const hour = +new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(now);
  if (missing(env).length || hour < 8 || hour > 20) return;
  const { results } = await db.prepare("SELECT id, place, line FROM cards WHERE up = 0 AND told = 0 ORDER BY id LIMIT 50").all();
  if (!results.length) return;
  const n = results.length, last = results.at(-1).id;
  await resend(env, "POST", "/emails", { from: FROM, to: [env.OWNER.trim()], subject: n > 1 ? `${n} postcards are waiting for you` : "A postcard is waiting for you",
    text: `${results.map(r => `${r.place}: ${r.line}`).join("\n")}\n\nSee ${n > 1 ? "them" : "it"} and say yes or no:\n${env.HERE}/desk\n\nNothing shows on the site until you say yes.` }, `cards-${last}-${n}`);
  await db.prepare("UPDATE cards SET told = 1 WHERE up = 0 AND id <= ?").bind(last).run();
}

// ---- The owner's desk
export async function desk(req, env) {
  const db = env.DB, back = to => new Response(null, { status: 303, headers: { location: to, "cache-control": "no-store" } });
  if (!await signedIn(req, env)) return back("/stats");
  if (req.method === "POST") {
    if (!["same-origin", null].includes(req.headers.get("sec-fetch-site"))) return page("Not from here", "<p>Please open the page itself and try again.</p>", 403);
    const f = await req.formData(), id = Number(f.get("id")), what = f.get("do");
    if (f.get("book")) { if (Number.isInteger(id)) await judge(db, id, what); return back("/desk"); }
    if (Number.isInteger(id) && what === "yes") await db.prepare("UPDATE cards SET up = 1 WHERE id = ?").bind(id).run();
    if (Number.isInteger(id) && what === "no") await db.prepare("DELETE FROM cards WHERE id = ?").bind(id).run();
    kept.at = 0;
    return back("/desk");
  }
  const { results } = await db.prepare("SELECT id, place, line, day, pic, up FROM cards ORDER BY up, CASE up WHEN 0 THEN id ELSE -id END LIMIT 60").all();
  const show = r => `<section><pre role="img" aria-label="A picture drawn in letters">${esc(r.pic)}</pre><p><b>${esc(r.place)}</b><br>${esc(r.line)}<br><small>Mailed ${r.day}</small></p><form method="post"><input type="hidden" name="id" value="${r.id}">${r.up ? "" : '<button class="b" name="do" value="yes">Show it</button>'}<button name="do" value="no">${r.up ? "Take it down for good" : "No, throw it away"}</button></form></section>`;
  const wait = results.filter(r => !r.up), up = results.filter(r => r.up), book = await deskPages(db);
  return page("Waiting for your yes", `<style>pre{background:#0b2b33;color:#e6fbf6;font:min(calc((100vw - 64px)/49),11px)/1.15 ui-monospace,Menlo,Consolas,"DejaVu Sans Mono",monospace;padding:12px;border-radius:12px;overflow:hidden;margin:0;min-height:20em}section{padding:18px 0;border-top:1px solid #e6dfcd}</style>
<p>Say yes only if you'd be glad to hang it on your own wall. If a face or a word gives you pause, throw it away. Nobody is told why.</p><h2>Guestbook: ${book.n ? `${book.n} waiting` : "nothing waiting"}</h2>${book.waiting}<h2>Postcards: ${wait.length ? `${wait.length} waiting` : "nothing waiting"}</h2>${wait.map(show).join("")}<h2>In the guestbook now</h2>${book.shown || "<p>Nothing yet.</p>"}<h2>In the postcard rack now</h2>${up.map(show).join("") || "<p>Nothing yet.</p>"}<p><a class="b" href="/stats">Your numbers</a></p>`);
}
