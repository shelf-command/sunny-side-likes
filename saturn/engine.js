// The rules of Two Jumps from Saturn. No clock, no network and no database here, so it can be tested by itself.
// A galaxy is one object, S. Every function changes it and answers with what to tell the caller.
import { BEACONS, GOODS, PIRATES, PLANETS, PORT_A, PORT_B, SHIPS, WONDERS, WRECKS } from "./words.js";
export const RULE = { turns: 40, bank: 80, start: 400, people: 40, away: 30, days: 60, settle: 4000, green: 3, raid: 5, store: 5, tank: 4 };
export const SIZE = 144, HOME = 1, LOST = SIZE + 1;
const DIR = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] }, BACK = { N: "S", S: "N", E: "W", W: "E", G: "G", T: "B", B: "T" }, WAY = { N: "north", E: "east", S: "south", W: "west" };
const W = 13, MID = 6;
const pick = (L, r) => L[Math.floor(r() * L.length)], shuffle = (L, r) => { for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; } return L; };
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), sum = L => L.reduce((a, b) => a + b, 0), N = n => n.toLocaleString("en-US");
const no = t => ({ bad: true, t }), whole = n => Number.isInteger(n) && n > 0;

// ---- Building a galaxy. G[1] is Saturn Station; G[LOST] is on nobody's map.
export function build(r) {
  const cells = [[MID, MID], ...Object.values(DIR).map(([a, b]) => [MID + a, MID + b])], has = (x, y) => cells.some(c => c[0] === x && c[1] === y);
  while (cells.length < SIZE) { const [x, y] = pick(cells, r), [a, b] = pick(Object.values(DIR), r), u = x + a, v = y + b; if (u >= 0 && v >= 0 && u < W && v < W && !has(u, v)) cells.push([u, v]); }
  const G = [null, ...[cells[0], ...shuffle(cells.slice(1), r)].map(([x, y], i) => ({ id: i + 1, x, y, out: {} }))];
  const by = Object.fromEntries(G.slice(1).map(c => [c.x + "," + c.y, c])), near = (c, d) => by[(c.x + DIR[d][0]) + "," + (c.y + DIR[d][1])];
  // Saturn opens every way. Then every sector can be reached, then some shortcuts.
  const joined = new Set([HOME]); for (const d in DIR) { const o = near(G[HOME], d); link(G[HOME], d, o); joined.add(o.id); }
  while (joined.size < SIZE) { const c = G[pick([...joined], r)], d = pick(Object.keys(DIR), r), o = near(c, d); if (o && !joined.has(o.id)) { link(c, d, o); joined.add(o.id); } }
  for (const c of G.slice(1)) for (const d of ["E", "S"]) { const o = near(c, d); if (o && !c.out[d] && r() < .4) link(c, d, o); }
  let far = steps(G); const at = f => shuffle(G.slice(2).filter(c => !Object.keys(c).some(k => ["port", "land", "w", "wreck"].includes(k)) && f(c)), r);
  // Two pairs of star gates between far corners.
  for (let i = 0; i < 2; i++) { const a = at(c => far[c.id] > 3 && !c.out.G)[0], b = at(c => far[c.id] > 3 && !c.out.G && Math.abs(c.x - a.x) + Math.abs(c.y - a.y) > 7)[0]; if (b) link(a, "G", b); }
  far = steps(G); for (const c of G.slice(1)) c.d = far[c.id];
  const deep = [...at(c => c.d > 3)];
  // The three pieces of the chart are kept apart from each other and from Saturn.
  const spots = []; for (const c of deep) if (spots.length < 3 && spots.every(o => Math.abs(o.x - c.x) + Math.abs(o.y - c.y) > 5)) spots.push(c); for (const c of deep) if (spots.length < 3 && !spots.includes(c)) spots.push(c);
  spots.forEach((c, i) => { c.wreck = i; });
  at(c => c.d > 1).slice(0, WONDERS.length).forEach((c, i) => { c.w = i; });
  at(c => c.d > 1).slice(0, 26).forEach(c => { c.land = 1; });
  // Ports. The station and one neighbor always want what the other has, so the first trip pays.
  const names = shuffle(PORT_A.flatMap(a => PORT_B.map(b => a + " " + b)), r), port = (c, t, n) => { const m = [...t].map((x, i) => Math.round((480 - i * 110) * (1 + c.d * .06) * (.7 + r() * .6))); c.port = { n, t, m, q: m.map((x, i) => Math.round(t[i] === "S" ? x * (.6 + r() * .4) : x * r() * .4)) }; };
  port(G[HOME], "SBB", "SATURN STATION"); const pal = G[pick(Object.values(G[HOME].out), r)]; for (const k of ["w", "land"]) delete pal[k]; port(pal, "BSB", names.pop());
  for (const c of at(() => true).slice(0, 62)) port(c, pick(["SBB", "BSB", "BBS", "SSB", "SBS", "BSS"], r), names.pop());
  // The faint trail starts one jump from Saturn, so what it leads to is two.
  const gate = G[pick(Object.values(G[HOME].out).filter(i => i !== pal.id), r)]; G.push({ id: LOST, x: -1, y: -1, out: {}, d: 2 }); link(gate, "T", G[LOST]);
  G[LOST].port = { n: "THE PORT NOBODY MENTIONS", t: "BBB", m: [240, 200, 160], q: [0, 0, 0] };
  return G;
}
const link = (a, d, b) => { a.out[d] = b.id; b.out[BACK[d]] = a.id; };
export function steps(G, from = HOME, ok = () => true) { const far = { [from]: 0 }, q = [from]; while (q.length) { const c = q.shift(); for (const o of Object.values(G[c].out)) if (far[o] === undefined && ok(o)) { far[o] = far[c] + 1; q.push(o); } } return far; }
export const newGalaxy = (r, gen = 1, day = 0) => ({ gen, day, began: day, G: build(r), P: {}, news: [], trail: [] });
const say = (S, t) => { S.news.unshift({ day: S.day, t }); S.news.length = Math.min(S.news.length, 25); }, note = (p, t) => { p.notes.push(t); if (p.notes.length > 12) p.notes.shift(); };

// ---- Who is here
const fresh = (id, name, day) => ({ id, name, at: HOME, cr: RULE.start, ship: 0, hold: [0, 0, 0], sh: SHIPS[0][3], turns: RULE.turns, day, last: day, joined: day, seen: [HOME], bits: [], notes: [] });
export function board(S, id, name) {
  if (Object.keys(S.P).length >= RULE.people) { const gone = Object.values(S.P).filter(p => S.day - p.last > RULE.away).sort((a, b) => a.last - b.last)[0]; if (!gone) return false; leave(S, gone); }
  S.P[id] = fresh(id, name, S.day); say(S, `${name} left Saturn Station in a secondhand ship.`); return true;
}
function leave(S, p) { for (const c of S.G) if (c?.pl?.who === p.id) delete c.pl; delete S.P[p.id]; }
const land = (S, p) => S.G.find(c => c?.pl?.who === p.id);
const room = p => SHIPS[p.ship][2] - sum(p.hold);
export const worth = (S, p) => { const c = land(S, p); return p.cr + sum(p.hold.map((n, i) => n * GOODS[i][1])) + Math.round(SHIPS[p.ship][1] * .5) + (c ? 2000 + 2500 * (c.pl.lv - 1) * c.pl.lv / 2 : 0); };
export const rich = S => Object.values(S.P).map(p => ({ id: p.id, name: p.name, worth: worth(S, p) })).sort((a, b) => b.worth - a.worth);

// ---- Days go by
export function catchUp(S, day, r, ended = []) {
  if (day - S.day > 120) S.day = day - 120;
  while (S.day < day) {
    S.day++;
    if (S.day - S.began >= RULE.days) {
      // A fresh galaxy for everybody. The richest three go on the wall.
      const L = rich(S), old = S.P; ended.push(L.filter(x => x.worth > RULE.start).slice(0, 3)); const T = newGalaxy(r, S.gen + 1, S.day); for (const k in S) delete S[k]; Object.assign(S, T);
      for (const p of Object.values(old)) if (S.day - p.last <= RULE.away) { const q = S.P[p.id] = fresh(p.id, p.name, S.day); q.last = p.last; const i = L.findIndex(x => x.id === p.id); note(q, `The old galaxy has closed, and a brand new one is open. You finished #${i + 1} of ${L.length} with ${N(L[i].worth)} credits. Everybody starts even today, with a secondhand ship.`); }
      say(S, "A brand new galaxy opened. Nobody has charted any of it."); continue;
    }
    for (const c of S.G) if (c) {
      if (c.port) c.port.q = c.port.q.map((q, i) => { const m = c.port.m[i], to = c.port.t[i] === "S" ? m : 0; return Math.round(q + (to - q) * .5); });
      if (c.pl) { const L = c.pl.lv, g = [12 * L, L > 1 ? 5 * L : 0, L > 2 ? 3 * L : 0]; c.pl.g = c.pl.g.map((n, i) => Math.min(n + g[i], g[i] * RULE.store)); }
      if (c.b && S.day - c.b.day > 20) delete c.b;
    }
  }
  return S;
}
// First call of the day: turns are added, up to two days' worth, and the shields mend.
function wake(S, p) {
  if (p.day < S.day) { const n = S.day - p.day; p.turns = Math.min(RULE.bank, p.turns + RULE.turns * n); p.sh = Math.min(SHIPS[p.ship][3], p.sh + Math.ceil(SHIPS[p.ship][3] * .5 * n)); p.day = S.day; }
  p.last = S.day;
}

// ---- Prices. A full shelf is cheap and an empty one is dear; the reverse where they are buying.
export const price = (c, i) => { const P = c.port, f = P.q[i] / P.m[i], b = GOODS[i][1]; return Math.max(1, Math.round(P.t[i] === "S" ? b * (1.05 - .35 * f) : b * (1.25 - .4 * f) * (c.id === LOST ? 1.5 : 1 + .02 * Math.min(c.d, 12)))); };
function buy(S, p, i, n) {
  const c = S.G[p.at]; if (!c.port || !own(GOODS, i) || c.port.t[i] !== "S") return no("They don't sell that here."); if (!whole(n)) return no("How many?");
  const each = price(c, i), k = Math.min(n, room(p), c.port.q[i], Math.floor(p.cr / each)); if (k < 1) return no(room(p) < 1 ? "Your hold is full." : c.port.q[i] < 1 ? "The shelf is bare. It fills up overnight." : "You can't afford that yet.");
  c.port.q[i] -= k; p.cr -= k * each; p.hold[i] += k; p.paid ??= [0, 0, 0]; p.paid[i] = each; return { coin: 1, t: `You bought ${N(k)} ${GOODS[i][0]} at ${each} each. That's ${N(k * each)} credits.` };
}
function sell(S, p, i, n) {
  const c = S.G[p.at]; if (!c.port || !own(GOODS, i) || c.port.t[i] !== "B") return no("They don't buy that here."); if (!whole(n)) return no("How many?");
  const each = price(c, i), k = Math.min(n, p.hold[i], c.port.m[i] - c.port.q[i]); if (k < 1) return no(p.hold[i] < 1 ? "You don't have any." : "They have all they can use today. Try again tomorrow, or try another port.");
  c.port.q[i] += k; p.cr += k * each; p.hold[i] -= k; return { coin: 1, t: `You sold ${N(k)} ${GOODS[i][0]} at ${each} each. That's ${N(k * each)} credits.` };
}

// ---- Flying
const trail = p => p.bits.length > 2, exits = (S, p, c) => Object.entries(c.out).filter(([d]) => d !== "T" || trail(p));
function go(S, p, d, r, E) {
  const c = S.G[p.at]; if (typeof d !== "string" || !own(c.out, d) || (d === "T" && !trail(p))) return no("Nothing that way but dark."); if (p.turns < 1) return no("You are out of turns. Call back tomorrow.");
  p.turns--; p.from = p.at; p.at = c.out[d]; return arrive(S, p, r, E);
}
function arrive(S, p, r, E) {
  const c = S.G[p.at], isNew = !p.seen.includes(c.id), T = []; let find = "";
  if (isNew) { p.seen.push(c.id); if (c.w !== undefined || c.wreck !== undefined || c.id === LOST) find = "yes"; }
  if (isNew && c.w !== undefined) { const w = WONDERS[c.w]; if (!c.first) { c.first = { name: p.name, day: S.day }; p.cr += 500; T.push(`You are the first caller ever to see ${w[0]}! Your handle is on it from now on. The Star Society sends 500 credits.`); say(S, `${p.name} discovered ${w[0]} in Sector ${c.id}.`); } else T.push(`You found ${w[0]}. ${c.first.name} saw it first.`); }
  if (c.wreck !== undefined && !p.bits.includes(c.wreck)) { p.bits.push(c.wreck); T.push(p.bits.length > 2 ? "The last piece of the star chart! You lay all three side by side. There it is, plain as day: a faint trail, starting just one jump from Saturn." : `A torn piece of an old star chart, in the same handwriting as the note in your ship. That's ${p.bits.length} of 3.`); }
  if (c.id === LOST && isNew) { const first = !S.trail.length; p.cr += first ? 10000 : 5000; S.trail.push(p.name); E.found = { days: S.day - S.began + 1, first }; say(S, first ? `${p.name} followed a faint trail two jumps from Saturn and found the place everybody wondered about!` : `${p.name} found what's two jumps from Saturn.`); return { won: true, first, t: "" }; }
  if (c.d > 2 && c.id !== LOST && !find && r() < Math.min(.13, .03 + c.d * .01)) { const lv = clamp(Math.ceil(c.d / 3 + r() * 1.5) - 1, 1, 5); p.foe = { i: Math.floor(r() * PIRATES.length), lv }; }
  return { t: T.join(" "), find: !!T.length };
}
// Fly to any sector already on the chart, by the shortest way through sectors already seen.
export function route(S, p, to) { const seen = new Set(p.seen), prev = { [p.at]: 0 }, q = [p.at]; while (q.length && prev[to] === undefined) { const c = q.shift(); for (const [d, o] of exits(S, p, S.G[c])) if (seen.has(o) && prev[o] === undefined) { prev[o] = [c, d]; q.push(o); } } if (prev[to] === undefined) return null; const L = []; for (let c = to; prev[c]; c = prev[c][0]) L.unshift(prev[c][1]); return L; }
function fly(S, p, to, r, E) {
  if (!whole(to) || to > LOST || !p.seen.includes(to)) return no("That isn't on your chart yet."); const L = route(S, p, to); if (!L?.length) return no("You are already there."); if (p.turns < 1) return no("You are out of turns. Call back tomorrow.");
  let n = 0; for (const d of L) { if (p.turns < 1) return { t: `You flew ${n} jump${n === 1 ? "" : "s"} and ran out of turns.` }; go(S, p, d, r, E); n++; if (p.foe) return { t: "" }; }
  return { t: n > 1 ? `You flew ${n} jumps.` : "" };
}
// ---- Pirates. Nobody is ever wiped out: the worst day costs half a hold and a tow home.
const hurt = (S, p, n) => { p.sh -= n; if (p.sh > 0) return ""; const lost = p.hold.map(x => Math.ceil(x / 2)); p.hold = p.hold.map((x, i) => x - lost[i]); p.at = HOME; p.sh = Math.ceil(SHIPS[p.ship][3] / 3); return ` Your shields gave out. A kind tugboat pulled you home to Saturn Station${sum(lost) ? `, but ${sum(lost)} of your cargo drifted away` : ""}. Your credits are safe.`; };
const odds = (p, lv) => clamp(.62 + .14 * (SHIPS[p.ship][4] - lv), .2, .95);
function face(S, p, i, r) {
  const f = p.foe, who = PIRATES[f.i][0]; if (![0, 1, 2].includes(i)) return no("Pick one."); if (i === 2 && !sum(p.hold)) return no("You have no cargo to toss."); delete p.foe;
  if (i === 2) { let n = 0; p.hold = p.hold.map(x => { const k = Math.ceil(x / 4); n += k; return x - k; }); return { t: `You tossed out ${n} of your cargo. ${who} stopped to pick it all up, and you slipped away.` }; }
  if (i === 0) { if (r() < .72) return { t: `You cut your lights and coasted. ${who} went right past you.` }; const t = hurt(S, p, 8 * f.lv); return { boom: 1, t: `You got away, but not before a few good knocks. Shields down ${8 * f.lv}.${t}` }; }
  if (r() < odds(p, f.lv)) { const n = Math.round(f.lv * 150 * (1 + r())); p.cr += n; p.wins = (p.wins || 0) + 1; return { boom: 1, t: `You won! ${who} threw in the towel, and ${N(n)} credits with it.` }; }
  const t = hurt(S, p, 15 * f.lv); return { boom: 1, t: `${who} was the better shot today. Shields down ${15 * f.lv}.${t}` };
}
// ---- The yard at Saturn Station
const atHome = p => p.at === HOME, trade = p => Math.round(SHIPS[p.ship][1] * .5);
function ship(S, p, i) {
  if (!atHome(p)) return no("Ships are sold at Saturn Station."); if (!whole(i) || !own(SHIPS, i) || i <= p.ship) return no("That isn't a step up."); const cost = SHIPS[i][1] - trade(p); if (p.cr < cost) return no(`You need ${N(cost - p.cr)} more credits.`);
  p.cr -= cost; p.ship = i; p.sh = SHIPS[i][3]; say(S, `${p.name} bought a new ship, a ${SHIPS[i][0]}.`); return { fan: 1, go: "SHE'S ALL YOURS!", t: `A ${SHIPS[i][0]}. ${SHIPS[i][5]}` };
}
const mend = p => (SHIPS[p.ship][3] - p.sh) * 5;
function fix(S, p) { if (!atHome(p)) return no("Shields are mended at Saturn Station."); const k = Math.min(SHIPS[p.ship][3] - p.sh, Math.floor(p.cr / 5)); if (k < 1) return no("Nothing to mend."); p.cr -= k * 5; p.sh += k; return { t: `Shields up ${k}. That was ${N(k * 5)} credits.` }; }
function hint(S, p) {
  if (!atHome(p)) return no("The old-timer never leaves the station."); const L = S.G.filter(c => c && c.wreck !== undefined && !p.bits.includes(c.wreck)); if (!L.length) return { t: p.seen.includes(LOST) ? '"So you found it. I never told a soul. You shouldn\'t either."' : '"You\'ve got the whole chart? Then look for a faint trail, just one jump from here. Try every door."' };
  const c = L[S.day % L.length], h = S.G[HOME], v = c.y < h.y - 1 ? "north" : c.y > h.y + 1 ? "south" : "", u = c.x < h.x - 1 ? "west" : c.x > h.x + 1 ? "east" : "";
  return { t: `"Your ship's last owner? Nice fellow. Tore up a perfectly good chart. I'd look for a piece out ${[v, u].filter(Boolean).join(" and ") || "that way"}, about ${c.d} jumps from here. Something to do with ${["an old mail buoy", "a lighthouse", "a little wreck"][c.wreck]}."` };
}
// ---- Planets
function settle(S, p, i) {
  const c = S.G[p.at]; if (!c.land || c.pl) return no("There is no empty planet here."); if (land(S, p)) return no("You already have a planet. One is plenty to look after."); if (!Number.isInteger(i) || !own(PLANETS, i)) return no("Pick a name."); if (S.G.some(o => o?.pl?.n === i)) return no("Somebody already used that name. Pick another."); if (p.cr < RULE.settle) return no(`You need ${N(RULE.settle - p.cr)} more credits.`);
  p.cr -= RULE.settle; c.pl = { n: i, who: p.id, lv: 1, g: [12, 0, 0] }; say(S, `${p.name} settled a planet and named it ${PLANETS[i]}.`); return { fan: 1, go: "WELCOME HOME!", t: `The first lights are on at ${PLANETS[i]}. It grows star fruit every day, and your ship is safe when it sleeps here.` };
}
const mine = (S, p) => S.G[p.at].pl?.who === p.id && S.G[p.at].pl, NEED = lv => 5000 * lv;
function grow(S, p) { const c = mine(S, p); if (!c) return no("This isn't your planet."); if (c.lv > 4) return no("It couldn't be lovelier."); if (p.cr < NEED(c.lv)) return no(`You need ${N(NEED(c.lv) - p.cr)} more credits.`); p.cr -= NEED(c.lv); c.lv++; if (c.lv > 4) say(S, `${PLANETS[c.n]}, ${p.name}'s planet, is a real city now.`); return { fan: 1, t: ["", "", "A school and a workshop! Your people make robot parts now, too.", "They dug a mine, and it glitters. You have moon crystals now.", "There's a park, a library and a very good bakery.", "It's a real city, with its own marching band."][c.lv] }; }
function load(S, p) { const c = mine(S, p); if (!c) return no("This isn't your planet."); let n = 0; for (const i of [2, 1, 0]) { const k = Math.min(c.g[i], room(p)); c.g[i] -= k; p.hold[i] += k; n += k; } return n ? { coin: 1, t: `You loaded ${n} from your planet. It didn't cost a thing.` } : no(room(p) ? "Nothing is ready yet. More tomorrow." : "Your hold is full."); }
function wave(S, p) {
  const c = S.G[p.at].pl; if (!c || c.who === p.id) return no("Nobody to wave to."); if (p.fed === S.day) return no("You've had your pie for today."); p.fed = S.day; p.turns = Math.min(RULE.bank, p.turns + 3); const o = S.P[c.who]; if (o) { c.g[0] = Math.min(c.g[0] + 5, 12 * c.lv * RULE.store); note(o, `${p.name} stopped by ${PLANETS[c.n]}, waved, and left 5 star fruit.`); }
  return { t: `You wave. The people of ${PLANETS[c.n]} wave back and send up a slice of pie. You feel rested: 3 more turns.` };
}
// ---- Other callers
const here = (S, p) => Object.values(S.P).filter(q => q !== p && q.at === p.at);
const safe = (S, q) => q.at === HOME || q.at === LOST || S.G[q.at].pl?.who === q.id || S.day - q.joined < RULE.green || q.hit === S.day;
function raid(S, p, id, r) {
  const q = typeof id === "string" && own(S.P, id) ? S.P[id] : null; if (!q || q === p || q.at !== p.at) return no("They have already gone."); if (S.day - p.joined < RULE.green) return no("You are new out here. No raiding for your first three days, and nobody can raid you."); if (safe(S, q)) return no("That ship is safe today."); if (!sum(q.hold)) return no("There is nothing aboard."); if (p.turns < RULE.raid) return no(`That takes ${RULE.raid} turns.`);
  p.turns -= RULE.raid; q.hit = S.day; p.raider = S.day; const full = SHIPS[q.ship][3];
  if (r() < clamp(.6 + .1 * (SHIPS[p.ship][4] - SHIPS[q.ship][4]) - .25 * q.sh / full, .15, .85)) { let n = 0; for (const i of [2, 1, 0]) { const k = Math.min(Math.ceil(q.hold[i] / 4), room(p)); q.hold[i] -= k; p.hold[i] += k; n += k; } q.sh = Math.ceil(q.sh / 2); note(q, `While you slept in Sector ${q.at}, ${p.name} slipped aboard and took ${n} of your cargo. Ships are safe at Saturn Station and at your own planet.`); say(S, `${p.name} raided ${q.name}'s ship in Sector ${p.at}.`); return { boom: 1, t: `You tiptoed off with ${n} of ${q.name}'s cargo. Word will get around.` }; }
  note(q, `${p.name} tried to raid your ship while you slept, and your alarm chased them off.`); say(S, `${p.name} tried to raid ${q.name}'s ship and set off the alarm.`); const at = p.at, t = hurt(S, p, 20); return { boom: 1, t: `The alarm went off! ${q.name}'s ship lit up like a parade. Shields down 20.${t}`, at };
}
function beacon(S, p, i) { const c = S.G[p.at]; if (!Number.isInteger(i) || !own(BEACONS, i)) return no("Pick a message."); if (p.at === HOME) return no("There is no room for a beacon at the station."); if (p.lit?.[0] === S.day && p.lit[1] > 2) return no("You have left three beacons today. More tomorrow."); p.lit = [S.day, p.lit?.[0] === S.day ? p.lit[1] + 1 : 1]; c.b = { i, by: p.name, day: S.day }; return { t: "Your beacon is blinking. The next caller through here will see it." }; }

export function serve(S, id, cmd, a, r) {
  const p = S.P[id], E = { found: null }; wake(S, p); let m = {};
  const L = { go: () => go(S, p, a, r, E), fly: () => fly(S, p, a, r, E), buy: () => buy(S, p, a?.g, a?.n), sell: () => sell(S, p, a?.g, a?.n), ship: () => ship(S, p, a), fix: () => fix(S, p), hint: () => hint(S, p), settle: () => settle(S, p, a), grow: () => grow(S, p), load: () => load(S, p), wave: () => wave(S, p), raid: () => raid(S, p, a, r), beacon: () => beacon(S, p, a) };
  if (cmd === "seen") p.notes = []; else if (cmd === "face") m = p.foe ? face(S, p, a, r) : no("They are gone."); else if (own(L, cmd)) m = p.foe ? no("Pirates! Deal with them first.") : L[cmd]();
  return { msg: m, E };
}
// Only what this caller could know. Nothing here says where the pieces of the chart are, or that a trail exists.
export function view(S, id) {
  const p = S.P[id], c = S.G[p.at], K = SHIPS[p.ship], home = land(S, p), P = c.port, ok = trail(p), f = p.foe;
  const spot = o => ({ n: o.port?.n || (o.pl ? PLANETS[o.pl.n] : o.w !== undefined ? WONDERS[o.w][0] : o.wreck !== undefined ? WRECKS[o.wreck][0] : o.land ? "EMPTY PLANET" : ""), k: o.id === HOME ? "home" : o.id === LOST ? "lost" : o.port ? "port" : o.pl ? (o.pl.who === id ? "mine" : "world") : o.land ? "land" : o.w !== undefined ? "wonder" : o.wreck !== undefined ? "wreck" : "" });
  return { day: S.day - S.began + 1, left: RULE.days - (S.day - S.began), gen: S.gen, total: SIZE,
    me: { name: p.name, cr: p.cr, turns: p.turns, ship: p.ship, room: K[2], free: room(p), hold: p.hold, paid: p.paid || [0, 0, 0], sh: p.sh, max: K[3], worth: worth(S, p), place: rich(S).findIndex(x => x.id === id) + 1, of: Object.keys(S.P).length, bits: p.bits.length, found: p.seen.includes(LOST), notes: p.notes, green: S.day - p.joined < RULE.green, fed: p.fed === S.day, home: home ? home.id : 0, start: p.turns >= RULE.turns && p.seen.length < 2 },
    at: { id: c.id, ...spot(c), s: c.w !== undefined ? WONDERS[c.w][1] : c.wreck !== undefined ? WRECKS[c.wreck][1] : "", first: c.first?.name || "",
      out: exits(S, p, c).map(([d, o]) => ({ d, id: o, ...(p.seen.includes(o) ? { seen: true, ...spot(S.G[o]) } : { n: "", k: "" }) })),
      port: P && { t: P.t, g: GOODS.map((g, i) => ({ n: g[0], each: price(c, i), q: P.t[i] === "S" ? P.q[i] : P.m[i] - P.q[i] })) },
      land: c.land ? (c.pl ? { n: PLANETS[c.pl.n], lv: c.pl.lv, mine: c.pl.who === id, by: S.P[c.pl.who]?.name || "", ...(c.pl.who === id && { g: c.pl.g, need: c.pl.lv < 5 ? NEED(c.pl.lv) : 0 }) } : { free: true, cost: RULE.settle, names: home ? [] : PLANETS.map((n, i) => [i, n]).filter(([i]) => !S.G.some(o => o?.pl?.n === i)).slice(0, 60) }) : null,
      beacon: c.b ? { t: BEACONS[c.b.i], by: c.b.by, ago: S.day - c.b.day } : null,
      who: here(S, p).slice(0, 8).map(q => ({ id: q.id, name: q.name, ship: SHIPS[q.ship][0], raid: !safe(S, q) && sum(q.hold) > 0 && S.day - p.joined >= RULE.green, raider: q.raider !== undefined && S.day - q.raider < 4 })), more: Math.max(0, here(S, p).length - 8) },
    yard: p.at === HOME ? { mend: mend(p), ships: SHIPS.map((s, i) => ({ i, n: s[0], cost: s[1] - trade(p), room: s[2], sh: s[3], guns: s[4], s: s[5] })).filter(s => s.i > p.ship) } : null,
    foe: f ? { n: PIRATES[f.i][0], t: PIRATES[f.i][1], lv: f.lv, odds: odds(p, f.lv) > .75 ? "good" : odds(p, f.lv) > .5 ? "fair" : "poor", toss: sum(p.hold) > 0 } : null,
    map: p.seen.map(i => { const o = S.G[i], s = spot(o); return { id: i, x: o.x, y: o.y, n: s.n, k: s.k, ...(o.port && { t: o.port.t }), out: Object.fromEntries(exits(S, p, o)) }; }),
    beacons: BEACONS, trail: S.trail.slice(0, 10), news: S.news.slice(0, 15).map(n => ({ ago: S.day - n.day, t: n.t })) };
}
