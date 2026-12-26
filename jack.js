// Blackjack with one bank that every caller shares. Play credits only: they can't be bought, sold or cashed in.
//   POST /jack {"key": the caller's secret code, "do": hello, join, bet, hit, stand, double, board or state, "a": the bet, or whether to show the state, "name": only to join}
// The cards are dealt here, and the dealer's hidden card stays here until the hand is over.
// Callers are the same made-up handles as in Space Ship of Death: see ship.js.
import { CODE, dayOf, enroll, hash } from "./ship.js";
export const JACK_SCHEMA = [
  // bank and broke: what this caller last saw, so the next call can say what changed. tok marks the latest move.
  "CREATE TABLE IF NOT EXISTS jacks (id INTEGER PRIMARY KEY, v INTEGER NOT NULL DEFAULT 1, day INTEGER NOT NULL DEFAULT 0, credits INTEGER NOT NULL DEFAULT 0, hands INTEGER NOT NULL DEFAULT 0, best INTEGER NOT NULL DEFAULT 100, bestday INTEGER NOT NULL DEFAULT 0, hand TEXT, bank INTEGER, broke INTEGER NOT NULL DEFAULT 0, tok TEXT)",
  "CREATE INDEX IF NOT EXISTS jacks_best ON jacks (best)",
  "CREATE TABLE IF NOT EXISTS house (one INTEGER PRIMARY KEY CHECK (one = 1), n INTEGER NOT NULL, day INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS broke (n INTEGER PRIMARY KEY, who INTEGER NOT NULL, day INTEGER NOT NULL, had INTEGER NOT NULL, won INTEGER NOT NULL)",
  // The state each caller last called from, or the country. Never a city. Hidden and erased if they ask.
  "CREATE TABLE IF NOT EXISTS jackstates (id INTEGER PRIMARY KEY, st TEXT NOT NULL, hide INTEGER NOT NULL DEFAULT 0)",
];
export const stateOf = cf => {
  const c = cf?.country;
  if (c === "US") return /^[A-Z]{2}$/.test(cf.regionCode || "") ? cf.regionCode : "";
  // Two letters would look like a state (CA is both California and Canada), so other countries are spelled out.
  if (!/^[A-Z]{2}$/.test(c || "") || c === "XX") return "";
  const name = c === "GB" ? "UK" : new Intl.DisplayNames("en", { type: "region" }).of(c);
  return name.length < 12 ? name : "";
};
export const STAKE = 100, HANDS = 30, MOST = 100, BANK = 500;
// The house brings 250 more for each time it was broken in the last week, so a busy table stays a challenge.
const SIZE = `(SELECT ${BANK} + 250 * MIN(18, COUNT(*)) FROM broke WHERE day > ?1)`;
const rnd = n => { const top = 2 ** 32 - 2 ** 32 % n, one = new Uint32Array(1); do crypto.getRandomValues(one); while (one[0] >= top); return one[0] % n; };

// ---- The rules
export const total = cards => {
  let t = 0, soft = 0;
  for (const c of cards) { const r = c % 13; t += r === 0 ? 11 : Math.min(r + 1, 10); soft += r === 0; }
  while (t > 21 && soft) { t -= 10; soft--; }
  return t;
};
export const natural = cards => cards.length === 2 && total(cards) === 21;
export const shuffled = (pick = rnd) => { const d = Array.from({ length: 52 }, (_, i) => i); for (let i = 51; i; i--) { const j = pick(i + 1); [d[i], d[j]] = [d[j], d[i]]; } return d.slice(0, 26); };
export function deal(bet, deck = shuffled()) {
  const h = { p: [deck[0], deck[2]], d: [deck[1], deck[3]], k: deck.slice(4), bet };
  return natural(h.p) || natural(h.d) ? finish(h) : h;
}
function finish(h) {
  const mine = total(h.p), bj = natural(h.p) && !h.x, his = natural(h.d);
  if (mine <= 21 && !bj && !his) while (total(h.d) < 17) h.d.push(h.k.shift());
  const theirs = total(h.d);
  h.how = mine > 21 ? "bust" : bj && his ? "push" : bj ? "blackjack" : his ? "dealer" : theirs > 21 ? "over" : mine > theirs ? "win" : mine < theirs ? "lose" : "push";
  h.won = { bust: -h.bet, dealer: -h.bet, lose: -h.bet, push: 0, blackjack: Math.ceil(h.bet * 1.5), over: h.bet, win: h.bet }[h.how];
  h.done = true; delete h.k;
  return h;
}
export function act(h, what) {
  if (what === "double") { h.bet *= 2; h.x = true; }
  if (what !== "stand") h.p.push(h.k.shift());
  return what === "hit" && total(h.p) < 21 ? h : finish(h);
}

// The state shown beside a handle, here and in the tomb: refreshed when somebody calls, erased when they hide it.
export async function keepState(db, id, cf, b) {
  const st = stateOf(cf), hide = b.do === "state" && b.a === false;
  if (b.do === "state") await db.prepare("INSERT INTO jackstates VALUES (?1, ?2, ?3) ON CONFLICT (id) DO UPDATE SET st = ?2, hide = ?3").bind(id, hide ? "" : st, +hide).run();
  else if (st && ["hello", "join"].includes(b.do)) await db.prepare("INSERT INTO jackstates (id, st) VALUES (?1, ?2) ON CONFLICT (id) DO UPDATE SET st = ?2 WHERE hide = 0 AND st <> ?2").bind(id, st).run();
}

// ---- The table
const shown = h => h && { p: h.p, d: h.done ? h.d : [h.d[0]], bet: h.bet, x: !!h.x, mine: total(h.p), theirs: total(h.done ? h.d : [h.d[0]]), done: !!h.done, how: h.how, won: h.won };
export async function jack(req, env, network, now = Date.now()) {
  const text = await req.text();
  let b; try { b = text.length < 300 && JSON.parse(text); } catch {}
  if (!b || typeof b.key !== "string" || !CODE.test(b.key) || !["hello", "join", "bet", "hit", "stand", "double", "board", "state"].includes(b.do)) return [400, { error: "bad request" }];
  const db = env.DB, h = await hash(b.key), today = dayOf(now), week = today - 7;
  const find = () => db.prepare("SELECT id, name FROM callers WHERE h = ?").bind(h).first();
  let c = await find();
  if (!c && b.do === "join") { const no = await enroll(req, env, network, b.name, h, today); if (no) return no; c = await find(); }
  if (!c) return [404, { error: "unknown", t: "Nobody here knows that code." }];
  await keepState(db, c.id, req.cf, b);
  if (b.do === "board" || b.do === "state") return [200, await board(db, c.id, today)];
  // One read for the usual move. A new caller, or the first call of the day, sets the table first.
  const look = async () => (await db.batch([db.prepare("SELECT * FROM jacks WHERE id = ?").bind(c.id), db.prepare("SELECT n, day FROM house")])).map(r => r.results[0]);
  let [p, house] = await look();
  if (!p || !house || house.day < today) {
    await db.batch([db.prepare(`INSERT OR IGNORE INTO house VALUES (1, ${BANK}, ?)`).bind(today), db.prepare("INSERT OR IGNORE INTO jacks (id) VALUES (?)").bind(c.id),
      // Overnight the house takes away anything above its usual bank. A bank left nearly empty stays that way.
      db.prepare(`UPDATE house SET n = MIN(n, ${SIZE}), day = ?2 WHERE day < ?2`).bind(week, today)]);
    [p, house] = await look();
  }
  const v = p.v; let bank = house.n, hand = p.hand ? JSON.parse(p.hand) : null, news = null, msg = null, change = 0, moved = false, played = false;
  if (p.day < today) { p.day = today; p.credits = STAKE; p.hands = HANDS; hand = null; moved = true; }
  const open = hand && !hand.done;
  if (b.do === "hello" || b.do === "join") {
    const { results } = await db.prepare("SELECT b.n, b.who, b.day, b.had, c.name FROM broke b LEFT JOIN callers c ON c.id = b.who WHERE b.n > ? ORDER BY b.n DESC LIMIT 20").bind(p.broke).all();
    if (p.bank !== null) news = { was: p.bank, broke: results.filter(r => r.who !== c.id).slice(0, 3).map(r => ({ name: r.name || "SOMEBODY", ago: today - r.day, had: r.had })) };
    p.broke = results[0]?.n ?? p.broke; moved = true;
  } else if (b.do === "bet") {
    if (open) msg = "Finish this hand first.";
    else if (p.hands < 1) msg = "That was your last hand for today.";
    else if (!Number.isInteger(b.a) || b.a < 1 || b.a > Math.min(MOST, p.credits)) msg = "That bet will not work.";
    else { hand = deal(b.a); p.hands--; moved = played = true; }
  } else if (!open) msg = "That hand is over.";
  else if (b.do === "double" && (hand.p.length !== 2 || p.credits < hand.bet * 2)) msg = "You can't double now.";
  else { hand = act(hand, b.do); moved = played = true; }
  if (played && hand.done) change = hand.won;
  p.credits += change;
  const record = p.credits > p.best;
  if (record) { p.best = p.credits; p.bestday = today; }
  let broke = null;
  if (moved) {
    const tok = crypto.randomUUID(), mine = "EXISTS (SELECT 1 FROM jacks WHERE id = ?2 AND tok = ?3)";
    // All or nothing, in order. If another tap got there first, the first line does nothing and so do the rest.
    const done = await db.batch([
      db.prepare("UPDATE jacks SET v = v + 1, day = ?, credits = ?, hands = ?, best = ?, bestday = ?, hand = ?, broke = ?, tok = ? WHERE id = ? AND v = ?")
        .bind(p.day, p.credits, p.hands, p.best, p.bestday, hand && JSON.stringify(hand), p.broke, tok, c.id, v),
      db.prepare(`UPDATE house SET n = n - ?1 WHERE ${mine} RETURNING n`).bind(change, c.id, tok),
      db.prepare("INSERT INTO broke (who, day, had, won) SELECT ?1, ?2, n + ?3, ?3 FROM house WHERE n <= 0").bind(c.id, today, change),
      db.prepare(`UPDATE house SET n = ${SIZE} WHERE n <= 0`).bind(week),
      db.prepare("UPDATE jacks SET bank = (SELECT n FROM house) WHERE id = ? AND tok = ?").bind(c.id, tok),
      db.prepare("SELECT n FROM house"),
    ]);
    if (!done[0].meta.changes) return jack(new Request(req.url, { method: "POST", headers: req.headers, body: JSON.stringify({ key: b.key, do: "hello" }) }), env, network, now);
    const left = done[1].results[0].n; bank = done[5].results[0].n;
    if (left <= 0) broke = { had: left + change, now: bank };
  }
  const place = p.best > STAKE ? (await db.prepare("SELECT COUNT(*) AS n FROM jacks WHERE best > ?1 OR best = ?1 AND (bestday < ?2 OR bestday = ?2 AND id < ?3)").bind(p.best, p.bestday, c.id).first()).n + 1 : 0;
  return [200, { name: c.name, credits: p.credits, hands: p.hands, best: p.best, place, bank, hand: shown(hand), news, msg, broke, record: record && change > 0 }];
}
async function board(db, id, today) {
  const [top, wall, house, own] = await db.batch([
    db.prepare(`SELECT j.id, c.name, s.st, j.best FROM jacks j JOIN callers c ON c.id = j.id LEFT JOIN jackstates s ON s.id = j.id WHERE j.best > ${STAKE} ORDER BY j.best DESC, j.bestday, j.id LIMIT 10`),
    db.prepare("SELECT b.who, c.name, s.st, b.day, b.had FROM broke b JOIN callers c ON c.id = b.who LEFT JOIN jackstates s ON s.id = b.who ORDER BY b.n DESC LIMIT 10"), db.prepare("SELECT n FROM house"),
    db.prepare("SELECT st, hide FROM jackstates WHERE id = ?").bind(id)]);
  return { st: own.results[0]?.st || "", hide: !!own.results[0]?.hide, top: top.results.map(r => ({ name: r.name, st: r.st || "", best: r.best, me: r.id === id })), wall: wall.results.map(r => ({ name: r.name, st: r.st || "", ago: today - r.day, had: r.had, me: r.who === id })), bank: house.results[0]?.n ?? BANK };
}
