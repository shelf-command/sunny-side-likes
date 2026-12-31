// The Monday report: one short email to the owner about last week, sent from 7 am Ohio time. The numbers page can show it any day.
// It reads the same daily totals as the numbers page, so it holds nothing about any one reader.
import { esc, FROM, missing, ohio, page, resend, shell } from "./letter.js";
import { BEGAN, LATER, GAMES, N, NAMES, PAGES, day, monday, nice, pubOf, shift, span, way } from "./stats.js";
const REST = 28;        // days before the same suggestion may come again
const many = (n, one, more = one + "s") => `${N(n)} ${n === 1 ? one : more}`;
const say = d => nice(d, { weekday: "long", month: "long", day: "numeric" });
// Each hour: is the news on time, and which sources did not answer?
export async function pulse(env, built, sources = []) {
  const d = day(), up = (k, v = "") => env.DB.prepare("INSERT INTO stats VALUES (?, ?, ?, 1) ON CONFLICT (day, k, v) DO UPDATE SET n = n + 1").bind(d, k, v);
  await env.DB.batch([up("checks"), ...(Date.now() - built > 3 * 36e5 ? [up("late")] : []), ...[...new Set(sources.filter(s => ["remembered", "failed"].includes(s.how)).map(s => String(s.name).slice(0, 80)))].slice(0, 60).map(n => up("down", n))]);
}
async function broken(env, rows, since, until, issue, readers) {
  const get = async p => { for (let go = 0; go < 2; go++) { const r = await fetch(new URL(p, env.SITE), { signal: AbortSignal.timeout(8e3), headers: { "user-agent": "and-now-good-news" } }).catch(() => null); if (r?.ok) return r; await r?.body?.cancel(); } };
  const out = [];
  const [news, radio, ...pages] = await Promise.all([get("news.json").then(r => r?.json()).catch(() => null), get("radio.json").then(r => r?.json()).catch(() => null), ...PAGES.map(async p => { const r = await get(p === "home" ? "" : p); await r?.body?.cancel(); return !!r; })]);
  const shut = PAGES.filter((p, i) => !pages[i]);
  if (shut.length === PAGES.length) out.push("The whole site did not open when I checked.");
  else if (shut.length) out.push(`${shut.length === 1 ? "This page" : "These pages"} did not open when I checked: ${shut.map(p => NAMES[p] || p).join(", ")}.`);
  const age = news ? (Date.now() - Date.parse(news.built)) / 36e5 : 0, sum = k => rows.reduce((s, r) => s + (r.k === k && r.day >= since && r.day <= until ? r.n : 0), 0);
  if (!news) out.push("The list of stories did not open.");
  else if (age > 3) out.push(`The news has not updated in ${Math.round(age)} hours. It normally updates every hour.`);
  else if (sum("late") > 2) out.push(`The news ran late for about ${sum("late")} hours last week. It is on time now.`);
  if (!radio) out.push("The radio's list of stories did not open.");
  else if (!Object.values(radio.stories || {}).some(s => s.f)) out.push("The newsman has no recordings, so the radio is using each listener's own device voice.");
  // A source that missed most of the hourly checks in both of the last two days.
  const count = (k, v, d) => rows.find(r => r.k === k && r.v === v && r.day === d)?.n || 0, out4 = (v, d) => count("checks", "", d) > 5 && count("down", v, d) >= count("checks", "", d) * .8;
  const quiet = [...new Set(rows.filter(r => r.k === "down" && r.day === until).map(r => r.v))].filter(v => out4(v, until) && out4(v, shift(until, -1))).map(v => { let d = until; while (out4(v, shift(d, -1))) d = shift(d, -1); return { v, d }; });
  if (quiet.length) out.push(`${many(quiet.length, "news source has", "news sources have")} not answered for two days or more: ${quiet.slice(0, 8).map(q => `${q.v} (since ${nice(q.d)}${q.d <= since ? " or before" : ""})`).join(", ")}${quiet.length > 8 ? `, and ${quiet.length - 8} more` : ""}. Most come back by themselves.`);
  if (issue && issue.status !== "sent") out.push({ draft: "Sunday's newsletter was not approved, so it did not go out.", held: "Sunday's newsletter was on hold, so it did not go out." }[issue.status] || "Sunday's newsletter was approved but has not finished going out.");
  if (issue === null && readers) out.push("No Sunday newsletter was made last week.");
  return out;
}
export async function report(env, since, until) {
  const db = env.DB, from = shift(since, -7), to = shift(since, -1), week = since === monday(since) && until === shift(since, 6);
  const [{ results: rows }, first, waiting, issue] = await Promise.all([
    db.prepare("SELECT day, k, v, n FROM stats WHERE day >= ? AND day <= ? AND k IN ('visit','week','new','people','open','share','save','no','joined','listen','story','from','way','act','checks','down','late') ORDER BY day").bind(from, until).all(),
    db.prepare("SELECT MIN(day) d FROM stats WHERE k = 'visit'").first("d"),
    db.prepare("SELECT (SELECT COUNT(*) FROM cards WHERE up = 0) c, (SELECT COUNT(*) FROM book WHERE up = 0) b").first(),
    week && !missing(env).length ? db.prepare("SELECT status FROM issues WHERE week = ?").bind(until).first() : undefined]);
  const readers = await db.prepare("SELECT n FROM stats WHERE k = 'readers' ORDER BY day DESC LIMIT 1").first("n");
  const top = (k, a = since, b = until) => { const m = new Map(); for (const r of rows) if (r.k === k && r.day >= a && r.day <= b) m.set(r.v, (m.get(r.v) || 0) + r.n); return [...m].map(([v, n]) => ({ v, n })).sort((x, y) => y.n - x.n || (x.v < y.v ? -1 : 1)); };
  const sum = (k, a, b) => top(k, a, b).reduce((s, r) => s + r.n, 0), acts = top("act"), did = v => acts.find(r => r.v === v)?.n || 0;
  const was = k => first && from >= first && !(LATER.includes(k) && from <= BEGAN) ? `, ${k === "listen" ? span(sum(k, from, to)) : N(sum(k, from, to))} the week before` : "";
  const stories = top("story"), pubs = [...stories.reduce((m, r) => { const p = pubOf(r.v); return p ? m.set(p, (m.get(p) || 0) + r.n) : m; }, new Map())].sort((a, b) => b[1] - a[1]), named = top("from").filter(r => way(r.v) === "Links you named"), ways = top("way");
  const visits = sum("visit"), games = GAMES.map(([g, name, unit]) => ({ name, n: did(g), end: did(g + "end"), unit })).sort((a, b) => b.n - a.n), no = top("no"), shared = top("share");
  const facts = [
    ...(week ? [`${many(sum("week"), "different reader")}${was("week")}`] : []),
    `${many(visits, "visit")}${was("visit")}`, `${many(sum("new"), "new reader")}${was("new")}`, `${many(sum("open"), "story", "stories")} opened${was("open")}`,
    `${N(sum("share"))} shared and ${N(sum("save"))} saved`, `${span(sum("listen"))} of radio played${was("listen")}`, `${many(sum("joined"), "newsletter sign-up")}${Number.isFinite(readers) ? `. The list is now ${many(readers, "reader")}` : ""}`];
  const best = [stories[0] && ["Most opened story", `${stories[0].v}, ${many(stories[0].n, "time")}`], pubs[0] && ["Most opened publisher", `${pubs[0][0]}, ${many(pubs[0][1], "time")}`], ways[0] && ["Most common way in", `${ways[0].v}, ${many(ways[0].n, "visit")}`],
    games[0].n && ["Most opened game", `${games[0].name}, opened ${many(games[0].n, "time")}, ${N(games[0].end)} ${games[0].unit}`], named.length && ["Links you named", named.slice(0, 5).map(r => `${r.v} (${N(r.n)})`).join(", ")]].filter(Boolean);
  const wrong = await broken(env, rows, since, until, issue, readers);
  // One suggestion: the first that fits and has not been made lately. Those marked ! are things to do, so they may repeat.
  const back = sum("people") ? 1 - sum("new") / sum("people") : 0, wait = (waiting?.c || 0) + (waiting?.b || 0);
  const ideas = [
    ["desk!", wait, `Open your approval desk. ${many(wait, "guestbook line or postcard is", "guestbook lines or postcards are")} waiting for your yes or no.`],
    ["letter!", issue && ["draft", "held"].includes(issue.status), "Next Saturday, watch for the newsletter email and tap to approve it, so Sunday's issue goes out."],
    ["no", no[0]?.n >= 3, `Look at “${no[0]?.v}”. ${many(no[0]?.n || 0, "reader")} marked it “Not good news.” If stories like it keep coming from there, ask Claude to look at that source.`],
    ["named", named[0]?.n >= 3, `Your “${named[0]?.v}” link brought ${many(named[0]?.n || 0, "visit")}, the most of any link you named. Try one more place like it.`],
    ["shared", shared[0]?.n >= 2, `Readers shared “${shared[0]?.v}” the most. It would be a good one to post or send to a friend yourself.`],
    ["game", games[0].n >= 5, `${games[0].name} was the most opened game. Mention it the next time you tell someone about the page.`],
    ["join", visits >= 50 && !sum("joined"), `There were ${many(visits, "visit")} but no newsletter sign-ups. Ask one or two people you know to join the Sunday email and tell you if anything was confusing.`],
    ["back", visits >= 50 && back < .25, "Most readers were new and few came back. When you share the page, suggest adding it to the Home Screen."],
    ["link", !named.length, "The next time you share the page, make a named link on your numbers page first. Then you can see whether that place brought anyone."],
    ["friend", true, "Show the page to one person this week and watch where they get stuck."],
    ["thanks", true, "Send a short thank-you to one publisher whose stories readers opened. It keeps the door open."],
  ].filter(i => i[1]);
  const used = new Map((await db.prepare("SELECT k, n FROM notes WHERE k LIKE 'hint %'").all()).results.map(r => [r.k.slice(5), r.n])), now = Math.floor(Date.parse(until) / 864e5);
  const idea = ideas.find(([k]) => k.endsWith("!") || !(now - used.get(k) < REST)) || ideas.reduce((a, b) => (used.get(b[0]) || 0) < (used.get(a[0]) || 0) ? b : a);
  const h = t => `<h2 style="font:700 21px/1.3 Georgia,serif;margin:28px 0 8px">${t}</h2>`, ul = L => `<ul style="margin:0;padding-left:22px">${L.map(x => `<li style="margin:6px 0;overflow-wrap:anywhere">${x}</li>`).join("")}</ul>`, fine = "Everything I checked is working.";
  const dates = `${say(since)} to ${say(until)}`, link = `${env.HERE}/stats?days=7`;
  return {
    hint: idea[0], now, subject: `Your Monday report: ${week ? many(sum("week"), "reader") : many(visits, "visit")}, ${wrong.length ? `${many(wrong.length, "thing")} to look at` : "nothing broken"}`,
    text: [`${dates}`, `THE NUMBERS\n${facts.map(f => "- " + f).join("\n")}`, best.length && `WHAT STOOD OUT\n${best.map(b => `- ${b[0]}: ${b[1]}`).join("\n")}`, `ANYTHING BROKEN?\n${wrong.length ? wrong.map(w => "- " + w).join("\n") : fine}`, `ONE SUGGESTION\n${idea[2]}`, `See all your numbers:\n${link}`, "If a Monday goes by without this email, something is wrong. Please tell Claude."].filter(Boolean).join("\n\n"),
    body: `<p style="margin:0;color:#5d584d">${dates}</p>${h("The numbers")}${ul(facts.map(f => esc(f).replace(/^[\d.,]+( (?:hours|sec)|m \d+s)?/, "<b>$&</b>")))}${best.length ? h("What stood out") + ul(best.map(b => `${b[0]}: <b>${esc(b[1])}</b>`)) : ""}${h("Anything broken?")}${wrong.length ? ul(wrong.map(esc)) : `<p style="margin:0">${fine}</p>`}${h("One suggestion")}<p style="margin:0;overflow-wrap:anywhere">${esc(idea[2])}</p>`,
    link,
  };
}
// Any day: the last seven full days, on the page.
export async function reportPage(env) {
  const y = shift(day(), -1), r = await report(env, shift(y, -6), y);
  return page("Your report", `<p>This is how your Monday email looks, using the last seven full days. The real one covers Monday to Sunday.</p>${r.body}<p style="margin-top:28px"><a class="b" href="/stats">Back to your numbers</a></p>`);
}
export async function mondayReport(env, ms) {
  const { day: d, hour } = ohio(ms);
  if (d !== "Mon" || hour < 7 || hour >= 20 || missing(env).length) return;
  const today = day(ms), key = "told report " + today, db = env.DB;
  if (!(await db.prepare("INSERT OR IGNORE INTO notes VALUES (?, 1)").bind(key).run()).meta.changes) return;
  try {
    const r = await report(env, shift(today, -7), shift(today, -1));
    await resend(env, "POST", "/emails", { from: FROM, to: [env.OWNER.trim()], subject: r.subject, text: r.text,
      html: shell(`<h1 style="font:700 28px/1.2 Georgia,serif;margin:0 0 6px">Your Monday report</h1>${r.body}<p style="margin:28px 0 0"><a href="${esc(r.link)}" style="display:inline-block;background:#1b1a17;color:#fff;text-decoration:none;padding:13px 22px;border-radius:99px">See all your numbers</a></p>`, "Only you get this email. If a Monday goes by without it, something is wrong. Please tell Claude.") });
    await db.prepare("INSERT INTO notes VALUES (?1, ?2) ON CONFLICT (k) DO UPDATE SET n = ?2").bind("hint " + r.hint, r.now).run();
  } catch (e) { await db.prepare("DELETE FROM notes WHERE k = ?").bind(key).run(); throw e; }      // the next hour tries again
}
