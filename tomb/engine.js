// The rules of the Tomb of King Tut. No clock, no network and no database here, so it can be tested by itself.
// A tomb is one object, S. Every function changes it and answers with what to tell the caller.
import { LEVELS, LOOT, MASK, RIDDLES, ROBOTS, ROOMS, SPECIAL, SPIRITS, TOOLS } from "./words.js";
export const RULE = { moves: 40, bag: 4, torch: 60, dim: 25, people: 12, away: 14 };
const DIR = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }, BACK = { N: "S", S: "N", E: "W", W: "E", U: "D", D: "U" };
const pick = (L, r) => L[Math.floor(r() * L.length)], shuffle = (L, r) => { for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; } return L; };
const an = s => (/^[aeiou]/i.test(s) ? "an " : "a ") + s, own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
export const worth = L => L.reduce((a, g) => a + LOOT[g][1], 0);

// ---- Building a tomb
export function build(r) {
  const R = [];
  for (let l = 0; l < 3; l++) {
    const cells = [[Math.floor(r() * 5), Math.floor(r() * 5)]], has = (x, y) => cells.some(c => c[0] === x && c[1] === y);
    while (cells.length < (l === 2 ? 15 : 16)) { const [x, y] = pick(cells, r), [a, b] = pick(Object.values(DIR), r), u = x + a, v = y + b; if (u >= 0 && v >= 0 && u < 5 && v < 5 && !has(u, v)) cells.push([u, v]); }
    const names = shuffle([...ROOMS[l]], r), base = R.length;
    cells.forEach(([x, y], i) => R.push({ id: base + i, l, x, y, n: names[i][0], s: names[i][1], out: {} }));
    const L = R.slice(base), at = (x, y) => L.find(c => c.x === x && c.y === y), joined = new Set([L[0].id]);
    // First every room can be reached, then a few shortcuts.
    while (joined.size < L.length) { const c = pick(L.filter(c => joined.has(c.id)), r), d = pick(Object.keys(DIR), r), o = at(c.x + DIR[d][0], c.y + DIR[d][1]); if (o && !joined.has(o.id)) { link(c, d, o); joined.add(o.id); } }
    for (const c of L) for (const d of ["E", "S"]) { const o = at(c.x + DIR[d][0], c.y + DIR[d][1]); if (o && c.out[d] === undefined && r() < .3) link(c, d, o); }
  }
  const of = l => R.filter(c => c.l === l), special = (c, k) => { c.k = k; [c.n, c.s] = SPECIAL[k]; };
  special(pick(of(0), r), "door");
  // Two stairs down from each level. On the first level they are kept away from the door.
  let far = steps(R, R.find(c => c.k === "door").id);
  const down = of(0).sort((a, b) => far[b.id] - far[a.id]).slice(0, 6), land = shuffle(of(1), r), low = shuffle(of(2), r);
  shuffle(down, r).slice(0, 2).forEach((c, i) => link(c, "D", land[i]));
  land.slice(2, 4).forEach((c, i) => link(c, "D", low[i]));
  special(land[4], "sphinx"); special(land[5], "judge");
  // The king lies behind a wall that only the Eye of Horus can see through, well away from the stairs.
  far = steps(R, low[0].id); const two = steps(R, low[1].id), free = c => Object.keys(DIR).filter(d => { const x = c.x + DIR[d][0], y = c.y + DIR[d][1]; return x >= 0 && y >= 0 && x < 5 && y < 5 && !of(2).some(o => o.x === x && o.y === y); });
  const host = low.slice(2).filter(c => free(c).length).sort((a, b) => Math.min(far[b.id], two[b.id]) - Math.min(far[a.id], two[a.id]))[0], d = pick(free(host), r);
  const king = { id: R.length, l: 2, x: host.x + DIR[d][0], y: host.y + DIR[d][1], out: { [BACK[d]]: host.id } }; special(king, "king"); R.push(king); host.wall = d; host.king = king.id;
  return R;
}
const link = (a, d, b) => { a.out[d] = b.id; b.out[BACK[d]] = a.id; };
export function steps(R, from) { const far = { [from]: 0 }, q = [from]; while (q.length) { const c = q.shift(); for (const o of Object.values(R[c].out)) if (far[o] === undefined) { far[o] = far[c] + 1; q.push(o); } } return far; }
export function newTomb(r, gen = 1, day = 0) {
  const S = { gen, day, began: day, R: build(r), L: {}, P: {}, prints: {}, news: [] };
  stock(S, r); S.L[S.R.length - 1] = ["g12", "g13", "g14"]; robots(S, r); return S;
}
// Fills the rooms up again: treasure that was carried out, and things that were used.
const WANT = { sand: 4, scarab: 3, wrap: 2, feather: 3, lotus: 3, ankh: 3, oil: 6, cake: 5, eye: 2 };
function stock(S, r) {
  const all = [...Object.values(S.L).flat(), ...Object.values(S.P).flatMap(p => p.bag)], ok = l => S.R.filter(c => (l === undefined || c.l === l) && !["door", "king"].includes(c.k) && (S.L[c.id] || []).length < 3);
  for (let l = 0; l < 3; l++) for (let n = Object.entries(S.L).filter(([id]) => S.R[id].l === l && S.R[id].k !== "king").flatMap(e => e[1]).filter(t => t[0] === "g").length; n < 11; n++) put(S, pick(ok(l), r).id, "g" + LOOT.indexOf(pick(LOOT.filter(t => t[2] === l), r)));
  for (const [t, n] of Object.entries(WANT)) for (let i = all.filter(x => x === t).length; i < n; i++) put(S, pick(t === "eye" ? ok(1 + i % 2) : ok(), r).id, t);
}
const put = (S, room, t) => (S.L[room] ??= []).push(t), drop = (S, room, t) => { const L = S.L[room], i = L.indexOf(t); L.splice(i, 1); if (!L.length) delete S.L[room]; };
const say = (S, t) => { S.news.unshift({ day: S.day, t }); S.news.length = Math.min(S.news.length, 25); }, note = (p, t) => { if (!p.robot) { p.notes.push(t); if (p.notes.length > 12) p.notes.shift(); } };
export const people = S => Object.values(S.P).filter(p => !p.robot);

// ---- Who is here
const fresh = (id, name, day) => ({ id, name, in: false, room: null, moves: RULE.moves, day, torch: RULE.torch, gold: [], bag: [], seen: {}, offers: [], notes: [], clues: [], sins: 0, calm: 0, hit: {}, last: day });
export function board(S, id, name) {
  if (Object.keys(S.P).length >= RULE.people) { const out = Object.values(S.P).find(p => p.robot && !p.mate) || Object.values(S.P).find(p => p.robot); if (!out) return false; leave(S, out); }
  S.P[id] = fresh(id, name, S.day); say(S, `${name} pitched a tent outside the tomb.`); return true;
}
function leave(S, p) { part(S, p); if (p.in) for (const t of [...p.gold.map(g => "g" + g), ...p.bag]) put(S, p.room, t); for (const q of Object.values(S.P)) q.offers = q.offers.filter(x => x !== p.id); delete S.P[p.id]; }
function robots(S, r) {
  const want = Math.max(0, Math.min(5 - Math.floor(people(S).length / 2), RULE.people - people(S).length)), have = () => Object.values(S.P).filter(p => p.robot);
  while (have().length > want) { const p = have().find(p => !p.mate); if (!p) break; leave(S, p); }
  for (const n of ROBOTS) if (have().length < want && !S.P["r" + n]) S.P["r" + n] = { ...fresh("r" + n, n, S.day), robot: true, in: true, room: pick(S.R.filter(c => c.l < 2 && !c.k), r).id };
}
const part = (S, p) => { const q = p.mate && S.P[p.mate]; if (q) q.mate = null; p.mate = null; return q; };
const here = (S, p) => p.in ? Object.values(S.P).filter(q => q.in && q.room === p.room && q.id !== p.id) : [];

// ---- A new day
export function catchUp(S, day, r) {
  if (day - S.day > 40) S.day = day - 40;
  while (S.day < day) {
    S.day++;
    for (const p of people(S)) {
      if (S.day - p.last > RULE.away) { leave(S, p); continue; }
      // The Eye stays with nobody for more than three days, so everybody gets a chance. stock() puts it back somewhere.
      if (p.bag.includes("eye") && S.day - p.eyed >= 3) { p.bag.splice(p.bag.indexOf("eye"), 1); note(p, "The Eye of Horus stays with nobody for long. While you slept, it rolled out of your bag and back into the tomb."); }
    }
    robots(S, r);
    for (const p of Object.values(S.P)) if (p.robot) { for (let i = 0; i < 8; i++) wander(S, p, r); if (p.gold.length > 4) p.gold = []; for (const q of here(S, p)) if (!q.robot && !q.mate && q.last < S.day && r() < .3) robotCast(S, p, q, r); }
    stock(S, r);
  }
  return S;
}
function wander(S, p, r) { const c = S.R[p.room], d = pick(Object.keys(c.out).filter(d => S.R[c.out[d]].k !== "king"), r); if (!d) return; S.prints[p.room] = [d, p.id]; p.room = c.out[d]; const g = (S.L[p.room] || []).find(t => t[0] === "g"); if (g && r() < .15) { drop(S, p.room, g); p.gold.push(+g.slice(1)); } }
function robotCast(S, p, q, r) { const t = r() < .7 ? "sand" : "scarab"; return hex(S, p, q, t); }
function wake(S, p) {
  p.last = S.day;
  if (p.day >= S.day) return;
  p.day = S.day; p.moves = p.half ? RULE.moves / 2 : RULE.moves; if (p.half) note(p, "The scarab curse kept you up all night. You have half your moves today."); p.half = false; if (p.sand) p.moves = Math.max(8, p.moves - p.sand); p.sand = 0; p.hit = {};
  p.torch = Math.max(p.torch, 30);
}

// ---- What a caller can do. Each answers {t: words, art, go: a big line} or {bad: true, t}.
const hits = (S, q) => q.hits?.[0] === S.day ? q.hits[1] : 0;
const no = t => ({ bad: true, t });
export function enter(S, p) { if (p.in) return {}; if (p.out >= S.day) return no("The door will not open for you until tomorrow."); if (p.moves < 1) return no("You are out of moves for today."); p.in = true; p.room = S.R.find(c => c.k === "door").id; p.seen[p.room] = 1; p.torch = RULE.torch; return { t: "The stone door grinds shut behind you." }; }
export function go(S, p, d, r) {
  const c = S.R[p.room], hidden = c.wall === d && p.bag.includes("eye"), to = hidden ? c.king : own(c.out, String(d)) ? c.out[d] : undefined;
  if (to === undefined) return no("There is only stone that way."); if (p.moves < 1) return no("You are out of moves for today.");
  p.moves--; p.torch = Math.max(0, p.torch - 1); S.prints[p.room] = [d, p.id]; p.room = to; p.seen[to] = 1; p.calm = Math.max(0, p.calm - 1);
  for (const q of Object.values(S.P)) if (q.robot && r() < .25 && q.room !== to) wander(S, q, r);
  const room = S.R[to], bot = here(S, p).find(q => q.robot);
  if (hidden) return { t: "The Eye of Horus glows. The wall was never there at all." };
  if (bot && !p.mate && hits(S, p) < 1 && r() < .12) return robotCast(S, bot, p, r);
  const mate = p.mate ? .7 : 1, light = p.torch < 1 ? 2 : p.torch <= RULE.dim ? 1.35 : 1;
  if (!room.k && !p.calm && r() < (.12 + .03 * room.l) * mate * light) { const L = Object.keys(SPIRITS).filter(k => SPIRITS[k].lv <= room.l && SPIRITS[k].lv >= room.l - 1).flatMap(k => ["mummy", "guards"].includes(k) ? [k, k] : [k]); p.foe = pick(L, r); p.calm = 4; return { art: p.foe }; }
  return p.torch === RULE.dim ? { t: "Your torch is burning low. The spirits like that." } : p.torch === 0 && !p.dark ? (p.dark = true, { t: "Your torch sputters out. You feel your way along the wall." }) : {};
}
export function take(S, p, t) {
  if (!(S.L[p.room] || []).includes(t)) return no("It is gone.");
  if (p.torch < 1) return no("It is too dark to find anything.");
  if (t === "oil") { drop(S, p.room, t); p.torch = Math.min(99, p.torch + 30); p.dark = false; return { t: "Lamp oil! Your torch burns brighter." }; }
  if (t === "cake") { drop(S, p.room, t); p.moves += 8; return { t: "A honey cake, still good after three thousand years. Honey never spoils. You feel stronger: 8 more moves." }; }
  if (t[0] === "g") { drop(S, p.room, t); const g = +t.slice(1); p.gold.push(g); return { t: `You take the ${LOOT[g][0]}. Worth ${LOOT[g][1]} gold, if you get out.` }; }
  if (p.bag.length >= RULE.bag) return no(`Your bag holds only ${RULE.bag} magic things. Leave one first.`);
  if (t === "eye" && p.bag.includes("eye")) return no("You already have one. Leave this Eye for somebody else.");
  drop(S, p.room, t); p.bag.push(t); if (t === "eye") p.eyed = S.day; return { t: `You take the ${TOOLS[t].n}. ${TOOLS[t].s}` };
}
export function put_(S, p, t) { const i = p.bag.indexOf(t); if (i < 0) return no("You don't have that."); if ((S.L[p.room] || []).length > 5) return no("There is no more room here."); p.bag.splice(i, 1); put(S, p.room, t); return { t: `You leave the ${TOOLS[t].n} here.` }; }
// A curse, from a caller or a robot. The right charm stops it and is used up.
function hex(S, p, q, t) {
  const T = TOOLS[t], stop = q.bag.indexOf(T.stop), mine = !p.robot; q.hits = [S.day, hits(S, q) + 1];
  if (stop >= 0) { q.bag.splice(stop, 1); note(q, `${p.name} tried ${an(T.n)} on you. Your ${TOOLS[T.stop].n} stopped it, then crumbled to dust.`); return mine ? { t: `Your ${T.n} fizzles! ${q.name} was carrying ${an(TOOLS[T.stop].n)}. Now it is dust.` } : { t: `${p.name} casts ${an(T.n)} at you! Your ${TOOLS[T.stop].n} flares, stops it, and crumbles to dust.`, seen: 1 }; }
  if (t === "sand") { const n = Math.min(8, q.moves); q.moves -= n; const late = mine && (q.day < S.day || !n); if (late) q.sand = 8; note(q, `${p.name} buried you in a sandstorm. You ${late ? "lose 8 of today's moves" : `lost ${n} moves`} digging out.`); return mine ? { go: "WHOOOOSH!", t: `Sand howls through the room and buries ${q.name}. That will take a while to dig out.` } : { go: "WHOOOOSH!", t: `${p.name} throws a sandstorm at you and runs off laughing! You lose ${n} moves.` }; }
  if (t === "scarab") { q.half = true; note(q, `${p.name} put a scarab curse on you. Your next day is cut in half.`); return mine ? { go: "CLICK CLICK CLICK", t: `Scarabs pour out of the scroll and into ${q.name}'s blankets. Nobody will sleep well over there tonight.` } : { go: "CLICK CLICK CLICK", t: `${p.name} puts a scarab curse on you! Your next day will have half the moves.` }; }
  const L = shuffleKeep(q.gold); for (const g of L.gone) put(S, q.room, "g" + g); q.gold = L.kept; q.in = false; q.room = null; q.out = S.day; q.foe = null; q.torch = RULE.torch;
  if (q.robot) q.in = true, q.room = S.R.find(c => c.k === "door").id;
  note(q, `${p.name} wrapped you up like a mummy and rolled you out the front door! ${L.gone.length ? "You dropped half your treasure. " : ""}You can go back in tomorrow.`);
  say(S, `${p.name} wrapped up ${q.name} and rolled them out of the tomb.`); return { go: "WRAP WRAP WRAP!", art: "mummy", t: `${q.name} is wrapped from head to toe and rolled out of the tomb.${L.gone.length ? " Some treasure fell on the floor!" : ""}` };
}
const shuffleKeep = L => { const s = [...L].sort((a, b) => LOOT[b][1] - LOOT[a][1]), gone = s.filter((_, i) => i % 2 === 0 && L.length > 1 || L.length === 1); return { gone, kept: s.filter((_, i) => !(i % 2 === 0 && L.length > 1 || L.length === 1)) }; };
export function cast(S, p, who, t) {
  const q = here(S, p).find(q => q.id === who); if (!q) return no("They are not here anymore."); if (!["sand", "scarab", "wrap"].includes(t) || !p.bag.includes(t)) return no("You don't have that.");
  if (p.mate === q.id) return no("That is your partner!"); if (p.moves < 1) return no("You are out of moves for today.");
  if (p.hit[q.id] || !q.robot && hits(S, q) >= 2) return no(`${q.name} has had enough for one day. Try tomorrow.`);
  p.moves--; p.bag.splice(p.bag.indexOf(t), 1); p.hit[q.id] = 1; p.sins++; return hex(S, p, q, t);
}
export function offer(S, p, who, r) {
  const q = here(S, p).find(q => q.id === who); if (!q) return no("They are not here anymore."); if (p.mate) return no("You already have a partner."); if (q.mate) return no(`${q.name} already has a partner.`);
  if (q.robot) { if (p.hit["o" + q.id]) return no(`${q.name} already said no today.`); if (r() < .7) return pair(S, p, q); p.hit["o" + q.id] = 1; return { t: `${q.name} looks you over. "No, thank you. I work alone."` }; }
  if (p.offers.includes(q.id)) return pair(S, p, q); if (q.offers.includes(p.id)) return no(`You already asked. ${q.name} hasn't answered yet.`);
  q.offers.push(p.id); note(q, `${p.name} wants to team up with you.`); return { t: `You leave a note beside ${q.name}: "Team up? We split everything." You will hear back when they answer.` };
}
function pair(S, p, q) { p.mate = q.id; q.mate = p.id; p.offers = []; q.offers = []; note(q, `${p.name} is now your partner. Whatever either of you carries out is split in two.`); say(S, `${p.name} and ${q.name} shook hands and teamed up.`); return { t: `You and ${q.name} shake hands. Whatever either of you carries out is split in two.` }; }
export function answer(S, p, who, yes) { const q = own(S.P, String(who)) && S.P[who]; if (!p.offers.includes(who) || !q) return no("That offer is gone."); p.offers = p.offers.filter(x => x !== who); if (!yes) { note(q, `${p.name} said no thanks to teaming up.`); return { t: "You politely say no." }; } if (p.mate || q.mate) return no("One of you already has a partner."); return pair(S, p, q); }
export function split(S, p) { const q = part(S, p); if (!q) return no("You have no partner."); note(q, `${p.name} has gone their own way. You are on your own again.`); return { t: `You and ${q.name} go your separate ways.` }; }

// Spirits: the dice, the odds and what comes of it.
export function face(S, p, i, r) {
  const F = SPIRITS[p.foe], C = F?.c[i]; if (!C) return no("It is gone."); const [, odds, won, lost, what, cost] = C; let chance = odds + (p.mate ? .15 : 0), gift;
  if (what === "torch") chance = p.torch > RULE.dim ? chance : p.torch > 0 ? .5 : .15; if (what === "heart") chance = p.sins ? 0 : 1;
  if (what === "gift" || what === "toss") { if (!p.gold.length) return no("You have no treasure to give."); p.gold.sort((a, b) => LOOT[a][1] - LOOT[b][1]); gift = LOOT[p.gold.shift()][0]; }
  const art = p.foe; p.foe = null;
  if (r() < chance) { let t = won.replace("{gift}", gift); if (what === "gift") t += " " + clue(S, p, r); if (what === "find") { const g = LOOT.indexOf(pick(LOOT.filter(x => x[2] === S.R[p.room].l), r)); p.gold.push(g); t += ` It is ${an(LOOT[g][0])}, worth ${LOOT[g][1]} gold.`; } if (what === "dim") p.torch = Math.max(0, p.torch - 8); return { t }; }
  let t = lost;
  if (cost === "moves") { const n = Math.min(4, p.moves); p.moves -= n; t += ` You lose ${n} moves.`; } if (cost === "torch") { p.torch = Math.max(0, p.torch - 15); t += " Your torch burns lower."; }
  if (cost === "loot") { if (p.gold.length) { p.gold.sort((a, b) => LOOT[b][1] - LOOT[a][1]); const g = p.gold.shift(), at = pick(S.R.filter(c => c.l === S.R[p.room].l && !c.k && c.id !== p.room), r); put(S, at.id, "g" + g); t += ` You lost your ${LOOT[g][0]}. It is somewhere on this level.`; } else { const n = Math.min(4, p.moves); p.moves -= n; t += ` You have no treasure to lose, but you lose ${n} moves.`; } }
  if (cost === "lost") { p.room = pick(S.R.filter(c => c.l === S.R[p.room].l && !c.k && c.id !== p.room), r).id; p.seen[p.room] = 1; }
  return { t, art: cost === "lost" ? null : art };
}
// Clues come from the sphinx and from grateful spirits. The best one comes last.
function clue(S, p, r) {
  const eye = S.R.find(c => (S.L[c.id] || []).includes("eye")), host = S.R.find(c => c.wall), stair = l => S.R.filter(c => c.l === l && c.out.D !== undefined).map(c => c.n);
  const L = [["d0", `The way down from the Upper Halls is in the ${stair(0)[0]}.`], ["d1", `The way into the Deep is in the ${stair(1)[0]}.`], ["d2", `Another way into the Deep is in the ${stair(1)[1]}.`]].filter(([k]) => !p.clues.some(c => c[0] === k));
  const E = eye ? ["e", `The Eye of Horus lies in the ${eye.n}.`] : ["e", "Every Eye of Horus is in somebody's bag."], H = ["h", `The king sleeps behind a wall of the ${host.n}.`];
  const holds = p.bag.includes("eye"), c = p.clues.some(c => c[0] === "e") || holds ? p.clues.some(c => c[0] === "h") ? E : r() < .6 || !L.length ? H : L[0] : r() < .5 || !L.length ? E : L[0];
  p.clues = [...p.clues.filter(x => x[0] !== c[0]), c]; return `"${c[1]}"`;
}
export function riddle(S, p, r) { if (S.R[p.room].k !== "sphinx") return no("The sphinx is not here."); if (p.riddle === S.day) return no("One riddle a day. The sphinx has closed its eyes."); if (!p.q) { const i = pick(RIDDLES.map((_, i) => i).filter(i => i !== p.lastq), r); p.q = { i, o: shuffle([1, 2, 3], r) }; } return {}; }
export function reply(S, p, i, r) { if (!p.q || S.R[p.room].k !== "sphinx") return no("The sphinx has not asked you anything."); const q = p.q; if (![0, 1, 2].includes(i)) return no("The sphinx waits."); p.q = null; p.riddle = S.day; p.lastq = q.i; if (q.o[i] === 1) return { t: `The sphinx nods with a sound like grinding stone. ${clue(S, p, r)}`, art: "sphinx" }; const n = Math.min(5, p.moves); p.moves -= n; return { t: `"No." The answer was: ${RIDDLES[q.i][1].toLowerCase()}. The sphinx blows sand in your face. You lose ${n} moves.`, art: "sphinx" }; }
export function weigh(S, p) {
  if (S.R[p.room].k !== "judge") return no("The scale is not here."); if (p.weighed === S.day) return no("Once a day is plenty."); p.weighed = S.day;
  if (!p.sins) { p.moves += 6; return { art: "anubis", t: "Anubis sets your heart on the scale. The feather sinks. Your heart is light! He gives you 6 more moves." }; }
  const n = p.sins; p.sins = 0; const m = Math.min(4 * n, p.moves, 12); p.moves -= m; return { art: "anubis", t: `Your heart sinks with a clunk. ${n === 1 ? "That curse you cast" : `Those ${n} curses you cast`} weighed on it. You lose ${m} moves, but Anubis wipes your slate clean.` };
}
// Out of the tomb with the goods. E collects what the record books need.
function bank(S, p, more, E) {
  const v = worth(p.gold) + more, q = p.mate && S.P[p.mate]; p.gold = []; if (!v) return 0; const mine = q ? Math.ceil(v / 2) : v;
  if (!p.robot) E.bank.push({ id: p.id, gold: mine }); if (q) { if (!q.robot) E.bank.push({ id: q.id, gold: v - mine }); note(q, `${p.name} carried out ${v} gold. Your half is ${v - mine}.`); } return mine;
}
export function out(S, p, E) {
  if (S.R[p.room].k !== "door") return no("The way out is not here."); const v = worth(p.gold), mine = bank(S, p, 0, E);
  p.in = false; p.torch = RULE.torch; p.dark = false; let t = v ? `You step into the sunshine with ${v} gold in treasure!${p.mate ? ` Your half is ${mine}.` : ""}` : "You step into the sunshine with empty pockets.";
  if (v >= 150) say(S, `${p.name} walked out with ${v} gold in treasure!`); p.room = null; return { t, haul: mine };
}
// Somebody opens the sarcophagus: everybody gets out with what they carry, and the sands shift.
export function open(S, p, E, r) {
  if (S.R[p.room].k !== "king") return no("There is no sarcophagus here."); const q = p.mate && S.P[p.mate], days = S.day - S.began + 1, mine = bank(S, p, MASK, E);
  E.found = { who: p.id, mate: q ? q.robot ? q.name : q.id : null, gold: mine, days }; const N = newTomb(r, S.gen + 1, S.day), line = `${p.name}${q ? " and " + q.name : ""} found King Tut! The sands have shifted, and the tomb is all new.`;
  for (const o of people(S)) { if (o !== p) { const v = o.in ? worth(o.gold) : 0; bank(S, o, 0, E); note(o, `${line}${o.in ? ` You ran for daylight${v ? ` with ${v} gold in treasure` : ""}.` : ""}`); } }
  for (const o of people(S)) N.P[o.id] = { ...o, in: false, room: null, gold: [], bag: o.bag.filter(t => t !== "eye"), seen: {}, clues: [], foe: null, q: null, torch: RULE.torch, dark: false, mate: o.mate && !S.P[o.mate].robot ? o.mate : null };
  robots(N, r); N.news = S.news; say(N, line); for (const k of Object.keys(S)) delete S[k]; Object.assign(S, N);
  return { won: true, haul: mine, days, mate: q?.name || null };
}

// ---- One move from a caller, and what that caller may see
export function serve(S, id, cmd, a, r) {
  const p = S.P[id], E = { bank: [], found: null }; wake(S, p); let m = {};
  const inside = { go: () => go(S, p, a, r), take: () => take(S, p, String(a)), leave: () => put_(S, p, a), cast: () => cast(S, p, a?.who, a?.with), offer: () => offer(S, p, a, r), riddle: () => riddle(S, p, r), reply: () => reply(S, p, a, r), weigh: () => weigh(S, p), out: () => out(S, p, E), open: () => open(S, p, E, r) };
  if (cmd === "seen") p.notes = []; else if (cmd === "enter") m = enter(S, p); else if (cmd === "answer") m = answer(S, p, a?.who, a?.yes === true); else if (cmd === "split") m = split(S, p); else if (cmd === "face") m = p.in && p.foe ? face(S, p, a, r) : no("It is gone.");
  else if (own(inside, cmd)) m = !p.in ? no("You are outside the tomb.") : p.foe ? no("You have company. Deal with that first.") : inside[cmd]();
  if (p.moves < 0) p.moves = 0; robotsFor(S, r); return { msg: m, E };
}
const robotsFor = (S, r) => { if (Object.values(S.P).filter(p => p.robot).length < 2) robots(S, r); };
export function view(S, id) {
  const p = S.P[id], c = p.in ? S.R[p.room] : null, mate = p.mate && S.P[p.mate], eye = p.bag.includes("eye"), lit = p.torch > RULE.dim, F = p.foe && SPIRITS[p.foe];
  const known = { ...p.seen, ...(mate?.seen || {}) }, thing = t => ({ id: t, n: t === "oil" ? "jar of lamp oil" : t === "cake" ? "honey cake" : t[0] === "g" ? LOOT[t.slice(1)][0] : TOOLS[t].n, v: t[0] === "g" ? LOOT[t.slice(1)][1] : 0, ...(TOOLS[t] && { s: TOOLS[t].s }) });
  const print = c && S.prints[c.id];
  return { day: S.day - S.began + 1, me: { name: p.name, in: p.in, moves: p.moves, torch: p.torch, max: RULE.moves, gold: p.gold.map(g => ({ n: LOOT[g][0], v: LOOT[g][1] })), worth: worth(p.gold), bag: p.bag.map(thing), notes: p.notes, clues: p.clues.map(c => c[1]), half: !!p.half, barred: !p.in && p.out >= S.day, sins: p.sins, riddle: p.riddle === S.day, weighed: p.weighed === S.day, offers: p.offers.map(o => ({ id: o, name: S.P[o]?.name })).filter(o => o.name) },
    mate: mate && { name: mate.name, robot: !!mate.robot, room: mate.in ? mate.room : null, where: mate.in ? S.R[mate.room].n : "outside" },
    room: c && { id: c.id, n: c.n, s: c.s, l: c.l, k: c.k || "", level: LEVELS[c.l], out: [...Object.keys(c.out), ...(eye && c.wall ? [c.wall] : [])], wall: eye ? c.wall || "" : "", hollow: !!c.wall && !eye && lit, loot: p.torch > 0 ? (S.L[c.id] || []).map(thing) : [], dark: p.torch < 1 && !!(S.L[c.id] || []).length,
      who: here(S, p).map(q => ({ id: q.id, name: q.name, robot: !!q.robot, asleep: !q.robot, mate: q.id === p.mate, taken: !!q.mate })), print: lit && print && print[1] !== p.id && c.k !== "king" ? print[0] === c.wall ? "" : print[0] : "" },
    foe: F && { k: p.foe, n: F.n, t: F.t, c: F.c.map(x => ({ n: x[0], off: ["gift", "toss"].includes(x[4]) && !p.gold.length })) }, ask: p.q && c?.k === "sphinx" ? { q: RIDDLES[p.q.i][0], o: p.q.o.map(i => RIDDLES[p.q.i][i]) } : null,
    map: Object.keys(known).map(i => S.R[i]).map(c => ({ id: c.id, l: c.l, x: c.x, y: c.y, n: c.n, k: c.k || "", out: Object.keys(c.out) })), rooms: S.R.length,
    who: Object.values(S.P).map(q => ({ name: q.name, robot: !!q.robot, in: q.in, me: q.id === id, mate: q.id === p.mate })), news: S.news.slice(0, 15).map(n => ({ ago: S.day - n.day, t: n.t })) };
}
