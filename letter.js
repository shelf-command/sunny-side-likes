// The Sunday newsletter: five good things from the week, sent through Resend.
//   Saturday 9 am (Ohio time)  picks the stories and emails OWNER a link to approve them
//   Sunday 8 am                sends the issue if it was approved (or by itself, once AUTO is "yes")
// It stays off until three secrets are set in Cloudflare:
//   RESEND_KEY  a Resend API key with full access
//   ADDRESS     the postal address US law wants at the foot of every issue
//   OWNER       the email address that approves each issue
// Nobody is turned away on a busy day. Sign-ups past Resend's daily limit wait in line, go out by
// themselves as room opens, and the owner gets one email about it. Moving to a paid Resend plan lifts
// the limit without a change here: only the free plan's answers carry a daily count.
// Subscribers live in Resend. Here an address is kept until it is confirmed or its link runs out,
// two days after it was sent, or for two weeks at most while it waits in line.
const NAME = "And Now, Good News"; export const FROM = `${NAME} <hello@andnowgoodnews.com>`, LIST = "Sunday newsletter";
const NEEDS = ["RESEND_KEY", "ADDRESS", "OWNER"];
const A_DAY = { network: 20, address: 2 };      // sign-ups in 24 hours. Many phones can share one network.
const FREE = 80, PAID = 5000;                  // confirmation emails a day. Resend's free plan stops at 100; the rest is for the owner's own.
const DAY = 864e5, LINK = 2 * DAY, WAIT = 14 * DAY, NEAR = 900;   // NEAR: tell the owner before the free plan's 1,000 subscribers
export const LETTER_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS pending (token TEXT PRIMARY KEY, email TEXT NOT NULL, net TEXT NOT NULL, at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS pending_net ON pending (net, at)",
  "CREATE INDEX IF NOT EXISTS pending_email ON pending (email, at)",
  "CREATE INDEX IF NOT EXISTS pending_at ON pending (at)",
  // what: 'mail' still needs its confirmation email, 'add' said yes but Resend could not take it yet
  "CREATE TABLE IF NOT EXISTS waiting (token TEXT PRIMARY KEY, what TEXT NOT NULL, at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS waiting_at ON waiting (what, at)",
  "CREATE TABLE IF NOT EXISTS notes (k TEXT PRIMARY KEY, n INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS issues (week TEXT PRIMARY KEY, token TEXT NOT NULL, status TEXT NOT NULL, stories TEXT NOT NULL, picks TEXT NOT NULL, note TEXT NOT NULL DEFAULT '')",
  // Each confirmed reader's state or country, under a scrambled form of the address. Erased when they unsubscribe.
  "CREATE TABLE IF NOT EXISTS homes (id TEXT PRIMARY KEY, place TEXT NOT NULL, at INTEGER NOT NULL)",
];
export const missing = env => NEEDS.filter(k => !env[k]?.trim());

export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const safe = s => String(s ?? "").replace(/\{\{+|\}\}+/g, " ");      // Resend fills in {{{...}}}, so stories may not contain any
export const secret = () => (crypto.randomUUID() + crypto.randomUUID()).replaceAll("-", "");

import { day } from "./stats.js";
export async function resend(env, method, path, body, key) {
  for (let go = 1; ; go++) {
    const r = await fetch((env.RESEND_API || "https://api.resend.com") + path, {
      method, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15e3),
      headers: { authorization: `Bearer ${env.RESEND_KEY.trim()}`, "content-type": "application/json", "user-agent": "and-now-good-news", ...(key && { "idempotency-key": key }) },
    });
    const out = await r.json().catch(() => ({}));
    if (r.ok) {
      if (method === "POST" && path.startsWith("/emails")) await note(env, "paid", r.headers.has("x-resend-daily-quota") ? 0 : 1);
      return out;
    }
    if (r.status === 429 && out.name === "rate_limit_exceeded" && go < 4) { await new Promise(ok => setTimeout(ok, go * 400 + Math.random() * 400)); continue; }
    if (out.name === "daily_quota_exceeded") await note(env, "paid", 0);
    throw Object.assign(new Error(`Resend answered ${r.status} to ${method} ${path.split("/")[1]}: ${out.name || ""}`), { status: r.status, full: /quota/.test(out.name) });
  }
}
// ---- Small numbers to remember
const today = () => "sent " + new Date().toISOString().slice(0, 10);     // Resend's day is a UTC day
const noted = async (env, k) => (await env.DB.prepare("SELECT n FROM notes WHERE k = ?").bind(k).first())?.n || 0;
const note = (env, k, n) => env.DB.prepare("INSERT INTO notes VALUES (?1, ?2) ON CONFLICT (k) DO UPDATE SET n = ?2 WHERE n <> ?2").bind(k, n).run();
const add = (env, k, n) => env.DB.prepare("INSERT INTO notes VALUES (?1, ?2) ON CONFLICT (k) DO UPDATE SET n = n + ?2 RETURNING n").bind(k, n).first("n");
const room = async env => (await noted(env, "paid") ? PAID : FREE) - await noted(env, today());
// One email to the owner about each thing, never a stream of them.
async function tell(env, k, subject, text) {
  if (!(await env.DB.prepare("INSERT OR IGNORE INTO notes VALUES (?, 1)").bind("told " + k).run()).meta.changes) return;
  try { await resend(env, "POST", "/emails", { from: FROM, to: [env.OWNER.trim()], subject, text, html: shell(text.split("\n\n").map(p => `<p>${esc(p)}</p>`).join(""), "Only you get this email.") }); }
  catch (e) { console.error(e); await env.DB.prepare("DELETE FROM notes WHERE k = ?").bind("told " + k).run(); }
}
// A state for the US, a country elsewhere: Cloudflare's best guess from the connection.
export function placeOf(c = {}) {
  const name = c.country === "US" ? c.region : c.country && !["XX", "T1"].includes(c.country) ? new Intl.DisplayNames("en", { type: "region" }).of(c.country) : "";
  // The state and the country share a name.
  return c.country === "GE" ? "Georgia (country)" : String(name || "Unknown").slice(0, 60);
}
let salt;
const scramble = async (env, email) => {
  salt ??= await env.DB.prepare("SELECT v FROM salt").first("v");
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(salt + email.trim().toLowerCase())))].map(b => b.toString(16).padStart(2, "0")).join("");
};
// Everyone getting the newsletter, newest first, for the owner's page. Also forgets the state of anyone who has left.
export async function readers(env) {
  const id = await segment(env), all = [];
  let after = "", whole = false;
  for (let i = 0; i < 60; i++) {
    const r = await resend(env, "GET", `/segments/${id}/contacts?limit=100${after && "&after=" + after}`), rows = r.data || [];
    all.push(...rows);
    if (!r.has_more || !rows.length) { whole = true; break; }
    after = encodeURIComponent(rows.at(-1).id);
  }
  const homes = new Map((await env.DB.prepare("SELECT id, place FROM homes").all()).results.map(r => [r.id, r.place])), here = [], stay = [];
  for (const c of all) if (!c.unsubscribed) { const k = homes.size && await scramble(env, c.email); stay.push(k); here.push({ email: c.email, at: c.created_at, place: homes.get(k) || "Unknown" }); }
  // Someone who confirmed on a very busy day may still be waiting to be added, so an unmatched row gets two weeks.
  const gone = homes.size ? await Promise.all(all.filter(c => c.unsubscribed).map(c => scramble(env, c.email))) : [];
  if (homes.size && whole) await env.DB.prepare("DELETE FROM homes WHERE id IN (SELECT value FROM json_each(?1)) OR (at < ?2 AND id NOT IN (SELECT value FROM json_each(?3)))").bind(JSON.stringify(gone), Date.now() - WAIT - DAY, JSON.stringify(stay)).run();
  return here.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}
let list;
export async function segment(env) {
  if (list) return list;
  const have = (await resend(env, "GET", "/segments?limit=100")).data?.find(s => s.name === LIST);
  return list = (have || await resend(env, "POST", "/segments", { name: LIST })).id;
}

// ---- Signing up: ask, email a link, add the address only after the button behind that link is pressed.
const asking = (env, token, email) => {
  const link = `${env.HERE}/confirm?t=${token}`;
  return {
    from: FROM, to: [email], subject: "One tap to confirm: five good things, every Sunday",
    text: `Someone, hopefully you, asked for ${NAME} at this address: five good stories every Sunday morning and, now and then, a note from Greg about the page.\n\nTo confirm, open this link:\n${link}\n\nIf it wasn't you, do nothing and you won't hear from us.\n\n${env.ADDRESS.trim()}`,
    html: shell(`<p>Someone, hopefully you, asked for ${NAME} at this address: five good stories every Sunday morning and, now and then, a note from Greg about the page.</p>
<p style="margin:26px 0"><a href="${link}" style="background:#1b1a17;color:#fff;padding:14px 22px;border-radius:99px;text-decoration:none;font-weight:600">Yes, sign me up</a></p>
<p>If it wasn’t you, do nothing and you won’t hear from us.</p>`, esc(env.ADDRESS.trim())),
  };
};
const refused = e => e.status === 400 || e.status === 422;      // Resend will never take this address
export async function join(req, env, network) {
  if (missing(env).length) return [503, { error: "not open yet" }];
  const text = await req.text();
  let email; try { email = text.length < 400 && JSON.parse(text).email; } catch {}
  email = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@<>(),;:"\\]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(email)) return [400, { error: "bad address" }];
  const now = Date.now(), db = env.DB, net = await network(req.headers.get("cf-connecting-ip") || "");
  const n = await db.prepare("SELECT (SELECT COUNT(*) FROM pending WHERE net = ?1 AND at > ?3) network, (SELECT COUNT(*) FROM pending WHERE email = ?2 AND at > ?3) address, (SELECT COUNT(*) FROM pending JOIN waiting USING (token) WHERE email = ?2) line").bind(net, email, now - DAY).first();
  if (n.line) return [200, { ok: true, later: true }];
  if (n.address >= A_DAY.address) return [200, { ok: true }];          // already sent: check the inbox
  if (n.network >= A_DAY.network) return [429, { error: "too many today" }];
  const token = secret();
  await db.prepare("INSERT INTO pending VALUES (?, ?, ?, ?)").bind(token, email, net, now).run();
  let full = await room(env) <= 0;
  if (!full) try {
    await resend(env, "POST", "/emails", asking(env, token, email));
    await add(env, today(), 1);
    return [200, { ok: true }];
  } catch (e) {
    if (refused(e)) { await db.prepare("DELETE FROM pending WHERE token = ?").bind(token).run(); return [400, { error: "bad address" }]; }
    console.error(e); full = e.full;
  }
  await wait(env, token, "mail");
  if (full) await tell(env, "busy " + today(), "Your good news page is having a big day",
    `More people are signing up for the Sunday newsletter than Resend's free plan can email in one day.\n\nNobody is lost. Everyone past the limit is waiting in line and gets the confirmation email by itself, about ${FREE} a day.\n\nTo send them all today, open https://resend.com/settings/billing and move the transactional (not marketing) plan up to Pro. The page notices within about two hours and does the rest. You can move back down when it is quiet again.`);
  return [200, { ok: true, later: true }];
}
const wait = (env, token, what) => env.DB.prepare("INSERT OR REPLACE INTO waiting VALUES (?, ?, ?)").bind(token, what, Date.now()).run();
const served = (env, tokens) => env.DB.prepare("DELETE FROM waiting WHERE token IN (SELECT value FROM json_each(?))").bind(JSON.stringify(tokens)).run();
async function mail(env, rows) {
  try { await resend(env, "POST", "/emails/batch", rows.map(r => asking(env, r.token, r.email)), `line-${rows.length}-${rows[0].token}`); }
  catch (e) {
    if (!refused(e)) throw e;
    // One bad address spoils the whole batch: halve it until that one is alone, then drop it.
    if (rows.length > 1) { const half = rows.length >> 1; await mail(env, rows.slice(0, half)); return mail(env, rows.slice(half)); }
    await env.DB.prepare("DELETE FROM pending WHERE token = ?").bind(rows[0].token).run();
    return served(env, [rows[0].token]);
  }
  const tokens = JSON.stringify(rows.map(r => r.token));
  await env.DB.batch([
    env.DB.prepare("UPDATE pending SET at = ? WHERE token IN (SELECT value FROM json_each(?))").bind(Date.now(), tokens),     // the link's two days start now
    env.DB.prepare("DELETE FROM waiting WHERE token IN (SELECT value FROM json_each(?))").bind(tokens),
  ]);
  await add(env, today(), rows.length);
}
// Every hour: clear out old addresses, then serve the line, first come first served.
export async function line(env, hour) {
  if (missing(env).length) return;
  const db = env.DB, now = Date.now(), next = (what, n) => db.prepare("SELECT token, email FROM waiting JOIN pending USING (token) WHERE what = ? ORDER BY waiting.at LIMIT ?").bind(what, n).all().then(r => r.results);
  await db.batch([
    db.prepare("DELETE FROM waiting WHERE at < ?").bind(now - WAIT),
    db.prepare("DELETE FROM pending WHERE at < ? AND token NOT IN (SELECT token FROM waiting)").bind(now - LINK),
    db.prepare("DELETE FROM notes WHERE k LIKE 'sent %' AND k < ?").bind("sent " + new Date(now - WAIT).toISOString().slice(0, 10)),
  ]);
  for (const r of await next("add", 5)) { await enroll(env, r.email); await done(env, r.token); }
  for (let i = 0; i < 5; i++) {
    // With no room left, one email every other hour finds out whether the plan has changed.
    const n = await room(env), rows = await next("mail", n > 0 ? Math.min(n, 100) : i === 0 && hour % 2 === 0 ? 1 : 0);
    if (!rows.length) return;
    try { await mail(env, rows); } catch (e) { if (e.full) return console.log("Resend is full for today. The line waits."); throw e; }
  }
}
async function enroll(env, email) {
  const id = await segment(env), who = encodeURIComponent(email);
  try { await resend(env, "POST", "/contacts", { email, unsubscribed: false, segments: [{ id }] }); }
  catch (e) { if (!(e.status >= 400 && e.status < 500) || [401, 403, 429].includes(e.status)) throw e; }
  // Someone coming back is already in Resend, so make sure of both settings.
  await resend(env, "PATCH", `/contacts/${who}`, { unsubscribed: false });
  await resend(env, "POST", `/contacts/${who}/segments/${id}`).catch(e => { if (![400, 409, 422].includes(e.status)) throw e; });
}
async function done(env, token) {
  await env.DB.batch([env.DB.prepare("UPDATE pending SET email = '' WHERE token = ?").bind(token), env.DB.prepare("DELETE FROM waiting WHERE token = ?").bind(token)]);
  await env.DB.prepare("INSERT INTO stats VALUES (?, 'joined', '', 1) ON CONFLICT (day, k, v) DO UPDATE SET n = n + 1").bind(day()).run();      // a daily total for the owner's page
  if (await add(env, "members", 1) >= NEAR) await tell(env, "near", "Your newsletter is close to 1,000 readers",
    "About 900 people have signed up for the Sunday newsletter.\n\nResend's free plan stops sending the Sunday issue once the list passes 1,000. New people can still sign up, but the issue will not go out until the plan is moved up.\n\nTo stay ahead of it, open https://resend.com/settings/billing and move the marketing plan up one step.");
}
// Mail programs open links by themselves to check them, so fetching the link signs nobody up.
// In a real browser the page sends its own form at once. The button is there if scripts are off.
export async function confirm(req, env, url) {
  const token = url.searchParams.get("t") || "", row = await env.DB.prepare("SELECT email FROM pending WHERE token = ?1 AND (at > ?2 OR token IN (SELECT token FROM waiting))").bind(token, Date.now() - LINK).first();
  const home = `<p><a class="b" href="${esc(env.SITE)}">Read today’s good news</a></p>`;
  if (!row) return page("That link has run out", `<p>Links last two days. Please sign up again on the page.</p>${home}`, 404);
  if (!row.email) return page("You’re already signed up", `<p>Look for it on Sunday morning.</p>${home}`);
  if (req.method === "GET") return page("Signing you up…", `<form method="post"><p>If nothing happens, tap the button.</p><button class="b">Yes, sign me up</button></form>`, 200, "document.forms[0].submit()");
  // They said yes. If Resend is swamped, remember that and add them within the hour.
  await env.DB.prepare("INSERT OR REPLACE INTO homes VALUES (?, ?, ?)").bind(await scramble(env, row.email), placeOf(req.cf), Date.now()).run().catch(console.error);
  try { await enroll(env, row.email); await done(env, token); }
  catch (e) { console.error(e); await wait(env, token, "add"); }
  return page("You’re in!", `<p>Your first five good things arrive on Sunday morning.</p>${home}`);
}

// ---- Each week's issue
export function ohio(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(ms).map(x => [x.type, x.value]));
  const sunday = new Date(Date.parse(`${p.year}-${p.month}-${p.day}T12:00Z`) + (p.weekday === "Sat" ? 864e5 : 0)).toISOString().slice(0, 10);
  return { day: p.weekday, hour: +p.hour, sunday };
}
const long = week => new Date(week + "T12:00Z").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

export async function weekly(env, ms, top) {
  if (missing(env).length) return;
  const { day, hour, sunday } = ohio(ms), db = env.DB;
  const issue = await db.prepare("SELECT * FROM issues WHERE week = ?").bind(sunday).first();
  if (day === "Sat" && hour >= 9 && !issue) return draft(env, sunday, await top());
  if (day === "Sun" && hour >= 8 && hour < 20 && issue && (["approved", "sending"].includes(issue.status) || (issue.status === "draft" && env.AUTO === "yes"))) return send(env, issue).catch(async e => {
    if (e.status < 500 || hour >= 10) await tell(env, "stuck " + sunday, "This Sunday's issue has not gone out yet", `Resend would not take it. It said: ${e.message}\n\nThe usual reason is that the list has passed the free plan's 1,000 readers. If so, open https://resend.com/settings/billing and move the marketing plan up one step.\n\nThe page tries again every hour until 8 this evening, so once that is fixed it goes out by itself.`);
    throw e;
  });
}
// Headlines only: an email cannot be corrected once sent, so publishers' sentences stay out of it.
// Eight stories: the readers' favorite, the animal story of the week, then the strongest of the week, spread over the topics. The first five are ticked.
export function choose(items, liked, used, now) {
  const fresh = items.filter(i => i.v === "good" && !i.m && !i.w && i.topic !== "ufo" && !used.has(i.id) && /^https?:\/\//.test(i.u) && now - Date.parse(i.d) < 7.5 * 864e5);
  const fav = liked.find(i => i.n >= 3 && i.v === "good" && !i.w && i.topic !== "ufo" && !used.has(i.id) && /^https?:\/\//.test(i.u));
  const out = fav ? [{ ...fav, fav: true }] : [], topics = {}, papers = {};
  if (fav) topics[fav.topic] = papers[fav.pub] = 1;
  const left = fresh.filter(i => i.id !== fav?.id);
  const pets = items.some(i => i.id === fav?.id && i.a) ? [] : left.filter(i => i.a);
  if (pets.length) {
    const pet = pets.reduce((a, b) => b.r - (b.h ? .4 : 0) > a.r - (a.h ? .4 : 0) ? b : a);
    left.splice(left.indexOf(pet), 1); out.push({ ...pet, animal: true });
    topics[pet.topic] = (topics[pet.topic] || 0) + 1; papers[pet.pub] = (papers[pet.pub] || 0) + 1;
  }
  while (out.length < 8 && left.length) {
    const worth = i => i.r - (i.h ? .4 : 0) + (i.topic === "people" ? .5 : 0) - 1.2 * (topics[i.topic] || 0) - .8 * (papers[i.pub] || 0);
    const best = left.reduce((a, b) => worth(b) > worth(a) ? b : a);
    left.splice(left.indexOf(best), 1); out.push(best);
    topics[best.topic] = (topics[best.topic] || 0) + 1; papers[best.pub] = (papers[best.pub] || 0) + 1;
  }
  return out.map(({ id, t, u, pub, fav, animal }) => ({ id, t: safe(t), u, pub: safe(pub), fav, animal }));
}
async function draft(env, week, liked) {
  const id = await segment(env);
  if (!(await resend(env, "GET", `/segments/${id}/contacts?limit=1`)).data?.length) return console.log("No subscribers yet, so no issue this week.");
  const r = await fetch(new URL("news.json?" + Date.now(), env.SITE));
  if (!r.ok) throw new Error(`The page answered ${r.status}`);
  const past = await env.DB.prepare("SELECT stories, picks FROM issues ORDER BY week DESC LIMIT 4").all();
  const used = new Set(past.results.flatMap(p => { const s = JSON.parse(p.stories); return JSON.parse(p.picks).map(i => s[i]?.id); }));
  const stories = choose((await r.json()).items, liked, used, Date.now());
  if (stories.length < 5) throw new Error("Fewer than five stories for the newsletter");
  const token = secret(), link = `${env.HERE}/issue?t=${token}`;
  await env.DB.prepare("INSERT INTO issues (week, token, status, stories, picks) VALUES (?, ?, 'draft', ?, '[0,1,2,3,4]')").bind(week, token, JSON.stringify(stories)).run();
  const after = env.AUTO === "yes" ? "It goes out Sunday at about 8 am either way." : "Nothing is sent unless you approve it.";
  try {
    await resend(env, "POST", "/emails", {
      from: FROM, to: [env.OWNER.trim()], subject: `Your Sunday newsletter is ready to check (${long(week)})`,
      text: `Look it over, add a line if you like, and approve it:\n${link}\n\n${after}\n\n${stories.slice(0, 5).map(s => "- " + s.t).join("\n")}`,
      html: shell(`<p>Look it over, add a line if you like, and approve it. ${after}</p><p style="margin:26px 0"><a href="${link}" style="background:#1b1a17;color:#fff;padding:14px 22px;border-radius:99px;text-decoration:none;font-weight:600">Check this week’s issue</a></p><ul>${stories.slice(0, 5).map(s => `<li>${esc(s.t)}</li>`).join("")}</ul>`, "Only you get this email."),
    });
  } catch (e) { await env.DB.prepare("DELETE FROM issues WHERE week = ?").bind(week).run(); throw e; }   // try again next hour
  console.log("This week's issue is waiting for approval.");
}
// The owner's page: tick stories, add a line, approve. It can be changed until the issue goes out.
export async function issuePage(req, env, url) {
  const row = await env.DB.prepare("SELECT * FROM issues WHERE token = ?").bind(url.searchParams.get("t") || "").first();
  if (!row) return page("Nothing here", "<p>This link doesn’t match an issue.</p>", 404);
  const closed = () => page("This issue is closed", `<p>${row.status === "sent" || row.status === "sending" ? "It has gone out." : "Its Sunday has passed, so it was not sent."}</p>`);
  if (!["draft", "approved", "held"].includes(row.status) || Date.now() > Date.parse(row.week + "T12:00Z") + 12 * 36e5) return closed();
  const stories = JSON.parse(row.stories);
  let said = "";
  if (req.method === "POST") {
    const f = await req.formData(), picks = [...new Set(f.getAll("pick").map(Number))].filter(i => stories[i]).sort((a, b) => a - b);
    const note = safe(f.get("note")).trim().slice(0, 1500), hold = f.get("do") === "hold";
    if (!hold && !picks.length) said = "Tick at least one story.";
    else {
      const status = hold ? "held" : f.get("do") === "approve" ? "approved" : row.status;
      const done = await env.DB.prepare("UPDATE issues SET picks = ?, note = ?, status = ? WHERE week = ? AND status IN ('draft','approved','held')").bind(JSON.stringify(picks), note, status, row.week).run();
      if (!done.meta.changes) { row.status = "sent"; return closed(); }
      Object.assign(row, { picks: JSON.stringify(picks), note, status });
      said = { held: "OK, nothing will be sent this week.", approved: "Approved. It goes out Sunday at about 8 am. You can still change it here until then." }[status] || "Saved. It still needs your approval.";
    }
  }
  const picks = JSON.parse(row.picks);
  return page(`Sunday, ${long(row.week)}`, `${said ? `<p class="said" role="status">${said}</p>` : ""}<form method="post">
<label for="n"><b>A line or two from you</b> (optional)<br><small>After it goes out, the whole issue is also on the site’s page of past Sunday emails, for anyone to read.</small></label><textarea id="n" name="note" rows="4" maxlength="1500">${esc(row.note)}</textarea>
<p><b>Stories</b>, best with five</p>${stories.map((s, i) => `<label class="s"><input type="checkbox" name="pick" value="${i}"${picks.includes(i) ? " checked" : ""}><span>${esc(s.t)} <small>${esc(s.pub)}${s.fav ? ", readers’ favorite" : s.animal ? ", animal story of the week" : ""}</small></span></label>`).join("")}
<p><button class="b" name="do" value="approve">Approve for Sunday</button> <button name="do" value="save">Save and preview</button> <button name="do" value="hold">Skip this week</button></p></form>
<h2>Preview</h2><p><small>Links open in a new tab. Unsubscribe works only in the real email, where each reader gets their own link.</small></p><iframe title="Preview" sandbox="allow-popups allow-popups-to-escape-sandbox" srcdoc="${esc(preview(env, row))}"></iframe>`);
}
// The same email, except that its links leave the little box (which may not show other sites) and it has no one to unsubscribe.
const preview = (env, row) => letter(env, row).html.replace("<body", '<base target="_blank"><body').replaceAll("?from=newsletter", "").replace(/<a href="\{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}"[^>]*>Unsubscribe<\/a>/, "<u>Unsubscribe</u>");
const COUNT = ["", "One good thing", "Two good things", "Three good things", "Four good things", "Five good things", "Six good things", "Seven good things", "Eight good things"];
// In the first issue, then on the first Sunday of each month.
const TIP = "Reading tip for iPhone: when a story’s page is crowded with ads, tap the page menu button beside the web address in Safari, then Show Reader. On many stories, most of the clutter goes away.";
const tipWeek = week => week === "2026-12-27" || +week.slice(8) <= 7;
export function letter(env, row) {
  const all = JSON.parse(row.stories), stories = JSON.parse(row.picks).map(i => all[i]).filter(Boolean), note = row.note.trim(), address = env.ADDRESS.trim(), stop = "{{{RESEND_UNSUBSCRIBE_URL}}}";
  const title = COUNT[stories.length] || "Good things";
  return {
    subject: `${title}: ${stories[0]?.t || ""}`, preview: stories.slice(1, 3).map(s => s.t).join(" • "),
    text: `${title}\nSunday, ${long(row.week)}\n\n${note ? note + "\n- Greg\n\n" : ""}${stories.map(s => `${s.fav ? "Readers' favorite: " : s.animal ? "Animal story of the week: " : ""}${s.t}\n${s.pub}: ${s.u}`).join("\n\n")}\n\nMore good news: ${env.SITE}\n\n${tipWeek(row.week) ? TIP + "\n\n" : ""}Know someone who could use some good news? Forward this to them.\nDid a friend send you this? Get your own, free, at ${env.SITE}\n\nYou signed up for this at ${env.SITE}\nUnsubscribe: ${stop}\n${NAME}, ${address}`,
    html: shell(`<h1 style="font:700 28px/1.2 Georgia,serif;margin:0">${title}</h1><p style="margin:4px 0 24px;color:#5d584d">Sunday, ${long(row.week)}</p>
${note ? `<div style="background:#f5f1e6;border-radius:12px;padding:16px 18px;margin-bottom:26px">${esc(note).replace(/\r?\n/g, "<br>")}<br><b>Greg</b></div>` : ""}${stories.map(s => `<div style="margin:0 0 26px">${s.fav ? `<div style="font-size:14px;color:#5d584d">👍 Readers’ favorite this week</div>` : s.animal ? `<div style="font-size:14px;color:#5d584d">🐾 Animal story of the week</div>` : ""}<a href="${esc(s.u)}" style="font:700 21px/1.3 Georgia,serif;color:#1b1a17">${esc(s.t)}</a><p style="margin:4px 0 0;font-size:14px;color:#5d584d">${esc(s.pub)}</p></div>`).join("")}
<p style="margin:30px 0"><a href="${esc(env.SITE)}?from=newsletter" style="color:#0b57a4;font-weight:600">More good news, any time</a></p>${tipWeek(row.week) ? `
<p style="margin:0 0 30px">${TIP}</p>` : ""}
<p style="margin:0 0 30px">Know someone who could use some good news? Forward this to them.<br>Did a friend send you this? <a href="${esc(env.SITE)}?from=newsletter" style="color:#0b57a4">Get your own, free</a>.</p>`,
      `You signed up for this at ${esc(new URL(env.SITE).hostname)}. <a href="${stop}" style="color:#5d584d">Unsubscribe</a><br>${NAME}, ${esc(address)}`),
  };
}
// Issues that have gone out, for the page of past ones: the headlines, their links and Greg's note. Nothing about readers.
const LEFT_OUT = [];                          // publishers who asked us to stop, by the name shown under their stories
let past = { at: 0 };
export async function issues(env) {
  if (Date.now() - past.at > 6e5) {
    const { results } = await env.DB.prepare("SELECT week, stories, picks, note FROM issues WHERE status = 'sent' ORDER BY week DESC LIMIT 200").all();
    past = { at: Date.now(), data: { issues: results.map(r => { const s = JSON.parse(r.stories); return { week: r.week, note: r.note.trim(), stories: JSON.parse(r.picks).map(i => s[i]).filter(i => i && !LEFT_OUT.includes(i.pub)).map(i => [i.t, i.u, i.pub]) }; }) } };
  }
  return [200, past.data];
}
async function send(env, row) {
  const name = `Sunday ${row.week}`, db = env.DB, set = s => db.prepare("UPDATE issues SET status = ? WHERE week = ?").bind(s, row.week).run();
  // If an earlier try was cut off, Resend may already have it. Never send an issue twice.
  if ((await resend(env, "GET", "/broadcasts?limit=100")).data?.some(b => b.name === name && b.status !== "draft")) { await set("sent"); return console.log("Already with Resend."); }
  const mine = await db.prepare("UPDATE issues SET status = 'sending' WHERE week = ? AND status = ? RETURNING *").bind(row.week, row.status).first();
  if (!mine) return;
  const l = letter(env, mine);
  const out = await resend(env, "POST", "/broadcasts", { name, segment_id: await segment(env), from: FROM, subject: l.subject, preview_text: l.preview, html: l.html, text: l.text, send: true });
  await set("sent");
  console.log("Sent the Sunday issue.", out.id);
}

// ---- Looks
export const sorry = e => { console.error(e); return page("That did not work", "<p>Please go back and try again in a minute.</p>", 500); };
export const shell = (body, foot) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="margin:0;background:#fff;color:#1b1a17"><div style="max-width:560px;margin:0 auto;padding:28px 20px;font:18px/1.5 -apple-system,'Segoe UI',Roboto,Arial,sans-serif">${body}<p style="margin-top:34px;padding-top:16px;border-top:1px solid #e6dfcd;font-size:14px;color:#5d584d">${foot}</p></div></body></html>`;
export function page(title, body, status = 200, script = "") {
  const nonce = script && secret();
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title} · ${NAME}</title><style>
body{margin:0;background:#fff;color:#1b1a17;font:19px/1.5 -apple-system,"Segoe UI",Roboto,Arial,sans-serif}main{max-width:600px;margin:0 auto;padding:32px 20px 60px}h1,h2{font-family:Georgia,serif;line-height:1.2}
button,.b{display:inline-block;font:600 18px/1.2 inherit;font-size:18px;min-height:48px;padding:12px 20px;margin:4px 4px 4px 0;border:1.5px solid #d9d1bc;border-radius:99px;background:#fff;color:#1b1a17;cursor:pointer;box-sizing:border-box;text-decoration:none}.b{background:#1b1a17;border-color:#1b1a17;color:#fff}
textarea{width:100%;box-sizing:border-box;font:inherit;padding:12px;margin:8px 0;border:1.5px solid #8d8674;border-radius:12px}.s{display:flex;gap:12px;padding:12px 0;border-top:1px solid #e6dfcd}.s input{width:24px;height:24px;flex:none;margin:2px 0}small{color:#5d584d}.said{background:#f5f1e6;padding:14px 16px;border-radius:12px}iframe{width:100%;height:700px;border:1.5px solid #e6dfcd;border-radius:12px;box-sizing:border-box}
</style><main><h1>${title}</h1>${body}</main>${script && `<script nonce="${nonce}">${script}</script>`}</html>`, { status, headers: {
    "content-type": "text/html;charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" + (nonce && `; script-src 'nonce-${nonce}'; connect-src 'self'`) } });
}
