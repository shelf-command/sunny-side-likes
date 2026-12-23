// The Sunday newsletter: five good things from the week, sent through Resend.
//   Saturday 9 am (Ohio time)  picks the stories and emails OWNER a link to approve them
//   Sunday 8 am                sends the issue if it was approved (or by itself, once AUTO is "yes")
// It stays off until three secrets are set in Cloudflare:
//   RESEND_KEY  a Resend API key with full access
//   ADDRESS     the postal address US law wants at the foot of every issue
//   OWNER       the email address that approves each issue
// Subscribers live in Resend. Here an address is kept only until it is confirmed, two days at most.
const NAME = "And Now, Good News", FROM = `${NAME} <hello@andnowgoodnews.com>`, LIST = "Sunday newsletter";
const NEEDS = ["RESEND_KEY", "ADDRESS", "OWNER"];
const A_DAY = { total: 80, network: 6, address: 2 };   // most confirmation emails in 24 hours (Resend's free plan allows 100)
export const LETTER_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS pending (token TEXT PRIMARY KEY, email TEXT NOT NULL, net TEXT NOT NULL, at INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS issues (week TEXT PRIMARY KEY, token TEXT NOT NULL, status TEXT NOT NULL, stories TEXT NOT NULL, picks TEXT NOT NULL, note TEXT NOT NULL DEFAULT '')",
];
export const missing = env => NEEDS.filter(k => !env[k]?.trim());

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const safe = s => String(s ?? "").replace(/\{\{+|\}\}+/g, " ");      // Resend fills in {{{...}}}, so stories may not contain any
const secret = () => (crypto.randomUUID() + crypto.randomUUID()).replaceAll("-", "");

async function resend(env, method, path, body) {
  const r = await fetch((env.RESEND_API || "https://api.resend.com") + path, {
    method, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15e3),
    headers: { authorization: `Bearer ${env.RESEND_KEY.trim()}`, "content-type": "application/json", "user-agent": "and-now-good-news" },
  });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`Resend answered ${r.status} to ${method} ${path.split("/")[1]}: ${out.name || ""}`), { status: r.status });
  return out;
}
let list;
async function segment(env) {
  if (list) return list;
  const have = (await resend(env, "GET", "/segments?limit=100")).data?.find(s => s.name === LIST);
  return list = (have || await resend(env, "POST", "/segments", { name: LIST })).id;
}

// ---- Signing up: ask, email a link, add the address only after the button behind that link is pressed.
export async function join(req, env, network) {
  if (missing(env).length) return [503, { error: "not open yet" }];
  const text = await req.text();
  let email; try { email = text.length < 400 && JSON.parse(text).email; } catch {}
  email = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@<>(),;:"\\]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(email)) return [400, { error: "bad address" }];
  const now = Date.now(), day = now - 864e5, net = await network(req.headers.get("cf-connecting-ip") || "");
  await env.DB.prepare("DELETE FROM pending WHERE at < ?").bind(now - 2 * 864e5).run();
  const n = await env.DB.prepare("SELECT COUNT(*) total, SUM(net = ?1) network, SUM(email = ?2) address FROM pending WHERE at > ?3").bind(net, email, day).first();
  if (n.address >= A_DAY.address) return [200, { ok: true }];          // already sent: check the inbox
  if (n.total >= A_DAY.total || n.network >= A_DAY.network) return [429, { error: "too many today" }];
  const token = secret(), link = new URL("/confirm?t=" + token, env.HERE || req.url).href;
  await env.DB.prepare("INSERT INTO pending VALUES (?, ?, ?, ?)").bind(token, email, net, now).run();
  try {
    await resend(env, "POST", "/emails", {
      from: FROM, to: [email], subject: "One tap to confirm: five good things, every Sunday",
      text: `Someone, hopefully you, asked for ${NAME} at this address: five good stories every Sunday morning.\n\nTo confirm, open this link:\n${link}\n\nIf it wasn't you, do nothing and you won't hear from us.\n\n${env.ADDRESS.trim()}`,
      html: shell(`<p>Someone, hopefully you, asked for ${NAME} at this address: five good stories every Sunday morning.</p>
<p style="margin:26px 0"><a href="${link}" style="background:#1b1a17;color:#fff;padding:14px 22px;border-radius:99px;text-decoration:none;font-weight:600">Yes, sign me up</a></p>
<p>If it wasn’t you, do nothing and you won’t hear from us.</p>`, esc(env.ADDRESS.trim())),
    });
  } catch (e) { await env.DB.prepare("DELETE FROM pending WHERE token = ?").bind(token).run(); throw e; }
  return [200, { ok: true }];
}
// Mail programs open links by themselves to check them, so fetching the link signs nobody up.
// In a real browser the page sends its own form at once. The button is there if scripts are off.
export async function confirm(req, env, url) {
  const token = url.searchParams.get("t") || "", row = await env.DB.prepare("SELECT email FROM pending WHERE token = ? AND at > ?").bind(token, Date.now() - 2 * 864e5).first();
  const home = `<p><a class="b" href="${esc(env.SITE)}">Read today’s good news</a></p>`;
  if (!row) return page("That link has run out", `<p>Links last two days. Please sign up again on the page.</p>${home}`, 404);
  if (!row.email) return page("You’re already signed up", `<p>Look for it on Sunday morning.</p>${home}`);
  if (req.method === "GET") return page("Signing you up…", `<form method="post"><p>If nothing happens, tap the button.</p><button class="b">Yes, sign me up</button></form>`, 200, "document.forms[0].submit()");
  const id = await segment(env), who = encodeURIComponent(row.email);
  try { await resend(env, "POST", "/contacts", { email: row.email, unsubscribed: false, segments: [{ id }] }); }
  catch (e) { if (!(e.status >= 400 && e.status < 500) || [401, 403, 429].includes(e.status)) throw e; }
  // Someone coming back is already in Resend, so make sure of both settings.
  await resend(env, "PATCH", `/contacts/${who}`, { unsubscribed: false });
  await resend(env, "POST", `/contacts/${who}/segments/${id}`).catch(e => { if (![400, 409, 422].includes(e.status)) throw e; });
  await env.DB.prepare("UPDATE pending SET email = '' WHERE token = ?").bind(token).run();
  return page("You’re in!", `<p>Your first five good things arrive on Sunday morning.</p>${home}`);
}

// ---- Each week's issue
function ohio(ms) {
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
  if (day === "Sun" && hour >= 8 && hour < 20 && issue && (["approved", "sending"].includes(issue.status) || (issue.status === "draft" && env.AUTO === "yes"))) return send(env, issue);
}
// Eight stories: the readers' favorite, then the strongest of the week, spread over the topics. The first five are ticked.
export function choose(items, liked, used, now) {
  const fresh = items.filter(i => i.v === "good" && !i.m && i.topic !== "ufo" && !used.has(i.id) && /^https?:\/\//.test(i.u) && now - Date.parse(i.d) < 7.5 * 864e5);
  const fav = liked.find(i => i.n >= 3 && i.v === "good" && i.topic !== "ufo" && !used.has(i.id) && /^https?:\/\//.test(i.u));
  const out = fav ? [{ ...fav, fav: true }] : [], topics = {}, papers = {};
  if (fav) topics[fav.topic] = papers[fav.pub] = 1;
  const left = fresh.filter(i => i.id !== fav?.id);
  while (out.length < 8 && left.length) {
    const worth = i => i.r + (i.topic === "people" ? .5 : 0) + (i.s ? .2 : 0) - 1.2 * (topics[i.topic] || 0) - .8 * (papers[i.pub] || 0);
    const best = left.reduce((a, b) => worth(b) > worth(a) ? b : a);
    left.splice(left.indexOf(best), 1); out.push(best);
    topics[best.topic] = (topics[best.topic] || 0) + 1; papers[best.pub] = (papers[best.pub] || 0) + 1;
  }
  return out.map(({ id, t, s, u, pub, fav }) => ({ id, t: safe(t), s: safe(s), u, pub: safe(pub), fav }));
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
<label for="n"><b>A line or two from you</b> (optional)</label><textarea id="n" name="note" rows="4" maxlength="1500">${esc(row.note)}</textarea>
<p><b>Stories</b>, best with five</p>${stories.map((s, i) => `<label class="s"><input type="checkbox" name="pick" value="${i}"${picks.includes(i) ? " checked" : ""}><span>${esc(s.t)} <small>${esc(s.pub)}${s.fav ? ", readers’ favorite" : ""}</small></span></label>`).join("")}
<p><button class="b" name="do" value="approve">Approve for Sunday</button> <button name="do" value="save">Save and preview</button> <button name="do" value="hold">Skip this week</button></p></form>
<h2>Preview</h2><iframe title="Preview" sandbox srcdoc="${esc(letter(env, row).html)}"></iframe>`);
}
const COUNT = ["", "One good thing", "Two good things", "Three good things", "Four good things", "Five good things", "Six good things", "Seven good things", "Eight good things"];
export function letter(env, row) {
  const all = JSON.parse(row.stories), stories = JSON.parse(row.picks).map(i => all[i]).filter(Boolean), note = row.note.trim(), address = env.ADDRESS.trim(), stop = "{{{RESEND_UNSUBSCRIBE_URL}}}";
  const title = COUNT[stories.length] || "Good things";
  return {
    subject: `${title}: ${stories[0]?.t || ""}`, preview: stories.slice(1, 3).map(s => s.t).join(" • "),
    text: `${title}\nSunday, ${long(row.week)}\n\n${note ? note + "\n- Greg\n\n" : ""}${stories.map(s => `${s.fav ? "Readers' favorite: " : ""}${s.t}\n${s.s ? s.s + "\n" : ""}${s.pub}: ${s.u}`).join("\n\n")}\n\nMore good news: ${env.SITE}\n\nYou signed up for this at ${env.SITE}\nUnsubscribe: ${stop}\n${NAME}, ${address}`,
    html: shell(`<h1 style="font:700 28px/1.2 Georgia,serif;margin:0">${title}</h1><p style="margin:4px 0 24px;color:#5d584d">Sunday, ${long(row.week)}</p>
${note ? `<div style="background:#f5f1e6;border-radius:12px;padding:16px 18px;margin-bottom:26px">${esc(note).replace(/\r?\n/g, "<br>")}<br><b>Greg</b></div>` : ""}${stories.map(s => `<div style="margin:0 0 26px">${s.fav ? `<div style="font-size:14px;color:#5d584d">👍 Readers’ favorite this week</div>` : ""}<a href="${esc(s.u)}" style="font:700 21px/1.3 Georgia,serif;color:#1b1a17">${esc(s.t)}</a>${s.s ? `<p style="margin:6px 0 0">${esc(s.s)}</p>` : ""}<p style="margin:4px 0 0;font-size:14px;color:#5d584d">${esc(s.pub)}</p></div>`).join("")}
<p style="margin:30px 0"><a href="${esc(env.SITE)}" style="color:#0b57a4;font-weight:600">More good news, any time</a></p>`,
      `You signed up for this at ${esc(new URL(env.SITE).hostname)}. <a href="${stop}" style="color:#5d584d">Unsubscribe</a><br>${NAME}, ${esc(address)}`),
  };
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
const shell = (body, foot) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="margin:0;background:#fff;color:#1b1a17"><div style="max-width:560px;margin:0 auto;padding:28px 20px;font:18px/1.5 -apple-system,'Segoe UI',Roboto,Arial,sans-serif">${body}<p style="margin-top:34px;padding-top:16px;border-top:1px solid #e6dfcd;font-size:14px;color:#5d584d">${foot}</p></div></body></html>`;
function page(title, body, status = 200, script = "") {
  const nonce = script && secret();
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title} · ${NAME}</title><style>
body{margin:0;background:#fff;color:#1b1a17;font:19px/1.5 -apple-system,"Segoe UI",Roboto,Arial,sans-serif}main{max-width:600px;margin:0 auto;padding:32px 20px 60px}h1,h2{font-family:Georgia,serif;line-height:1.2}
button,.b{display:inline-block;font:600 18px/1.2 inherit;font-size:18px;min-height:48px;padding:12px 20px;margin:4px 4px 4px 0;border:1.5px solid #d9d1bc;border-radius:99px;background:#fff;color:#1b1a17;cursor:pointer;box-sizing:border-box;text-decoration:none}.b{background:#1b1a17;border-color:#1b1a17;color:#fff}
textarea{width:100%;box-sizing:border-box;font:inherit;padding:12px;margin:8px 0;border:1.5px solid #8d8674;border-radius:12px}.s{display:flex;gap:12px;padding:12px 0;border-top:1px solid #e6dfcd}.s input{width:24px;height:24px;flex:none;margin:2px 0}small{color:#5d584d}.said{background:#f5f1e6;padding:14px 16px;border-radius:12px}iframe{width:100%;height:700px;border:1.5px solid #e6dfcd;border-radius:12px;box-sizing:border-box}
</style><main><h1>${title}</h1>${body}</main>${script && `<script nonce="${nonce}">${script}</script>`}</html>`, { status, headers: {
    "content-type": "text/html;charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" + (nonce && `; script-src 'nonce-${nonce}'`) } });
}
