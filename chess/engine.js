// Chess: every rule, and the house players. Used by the server to check moves and, inside the page, to light up legal ones.
// A position is { b: 64 letters from a8 to h1 (capitals are White, dots are empty), t: "w" or "b" to move, c: castling left, e: en passant square or -1, h: half moves since a pawn or capture }.
// A move is [from, to] or [from, to, "q" | "r" | "b" | "n"]. This file must stay free of imports: chess/build.sh pastes it into the page.
export const START = { b: "rnbqkbnr" + "pppppppp" + ".".repeat(32) + "PPPPPPPP" + "RNBQKBNR", t: "w", c: "KQkq", e: -1, h: 0 };
const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]], ROOK = [[0, 1], [1, 0], [0, -1], [-1, 0]], BISHOP = [[1, 1], [1, -1], [-1, -1], [-1, 1]], ALL = [...ROOK, ...BISHOP];
const white = p => p < "a" && p !== ".", other = t => t === "w" ? "b" : "w", mine = (p, t) => p !== "." && white(p) === (t === "w");
// For each square, the squares each kind of step leads to, worked out once.
const reach = (dirs, far) => Array.from({ length: 64 }, (_, s) => dirs.map(([dx, dy]) => { const L = []; let x = s % 8 + dx, y = (s >> 3) + dy; while (x >= 0 && x < 8 && y >= 0 && y < 8) { L.push(y * 8 + x); if (!far) break; x += dx; y += dy; } return L; }).filter(L => L.length));
const N1 = reach(KNIGHT, false).map(L => L.flat()), K1 = reach(ALL, false).map(L => L.flat()), RR = reach(ROOK, true), BB = reach(BISHOP, true);
function hitBy(b, s, t) {      // is square s attacked by side t? b is an array
  const W = t === "w", P = c => W ? c.toUpperCase() : c, y = s >> 3, x = s % 8, py = W ? y + 1 : y - 1;
  if (py >= 0 && py < 8 && (x > 0 && b[py * 8 + x - 1] === P("p") || x < 7 && b[py * 8 + x + 1] === P("p"))) return true;
  for (const n of N1[s]) if (b[n] === P("n")) return true;
  for (const n of K1[s]) if (b[n] === P("k")) return true;
  for (const L of RR[s]) for (const n of L) if (b[n] !== ".") { if (b[n] === P("r") || b[n] === P("q")) return true; break; }
  for (const L of BB[s]) for (const n of L) if (b[n] !== ".") { if (b[n] === P("b") || b[n] === P("q")) return true; break; }
  return false;
}
const kingOf = (b, t) => b.indexOf(t === "w" ? "K" : "k");
export const inCheck = s => { const b = [...s.b]; return hitBy(b, kingOf(b, s.t), other(s.t)); };
// Moves that follow each piece's steps, before asking whether the king is safe. takes: captures and promotions only.
function rough(b, s, takes) {
  const out = [], W = s.t === "w", foe = p => p !== "." && white(p) !== W;
  for (let f = 0; f < 64; f++) {
    const p = b[f]; if (p === "." || white(p) !== W) continue;
    const k = p.toLowerCase(), x = f % 8;
    if (k === "p") {
      const d = W ? -8 : 8, last = W ? 0 : 7, put = t => { if (t >> 3 === last) for (const q of "qrbn") out.push([f, t, q]); else out.push([f, t]); };
      if (b[f + d] === "." && (!takes || (f + d) >> 3 === last)) { put(f + d); if (!takes && f >> 3 === (W ? 6 : 1) && b[f + 2 * d] === ".") out.push([f, f + 2 * d]); }
      if (x > 0 && (foe(b[f + d - 1]) || f + d - 1 === s.e)) put(f + d - 1);
      if (x < 7 && (foe(b[f + d + 1]) || f + d + 1 === s.e)) put(f + d + 1);
    } else if (k === "n" || k === "k") {
      for (const t of (k === "n" ? N1 : K1)[f]) if (foe(b[t]) || !takes && b[t] === ".") out.push([f, t]);
      if (k === "k" && !takes && f === (W ? 60 : 4)) {
        const them = other(s.t), free = (...q) => q.every(i => b[i] === "."), safe = (...q) => q.every(i => !hitBy(b, i, them));
        if (s.c.includes(W ? "K" : "k") && free(f + 1, f + 2) && safe(f, f + 1, f + 2)) out.push([f, f + 2]);
        if (s.c.includes(W ? "Q" : "q") && free(f - 1, f - 2, f - 3) && safe(f, f - 1, f - 2)) out.push([f, f - 2]);
      }
    } else for (const R of [k !== "b" && RR, k !== "r" && BB]) if (R) for (const L of R[f]) for (const t of L) { if (b[t] === "." ) { if (!takes) out.push([f, t]); continue; } if (foe(b[t])) out.push([f, t]); break; }
  }
  return out;
}
// Makes the move on the array and returns what is needed to take it back.
function push(b, s, m) {
  const [f, t, q] = m, p = b[f], W = s.t === "w", k = p.toLowerCase(), was = [[f, p], [t, b[t]]], set = (i, v) => { was.push([i, b[i]]); b[i] = v; };
  b[t] = q ? (W ? q.toUpperCase() : q) : p; b[f] = ".";
  if (k === "p" && t === s.e) set(t + (W ? 8 : -8), ".");
  if (k === "k" && Math.abs(t - f) === 2) { const side = t > f; set(side ? t - 1 : t + 1, W ? "R" : "r"); set(side ? f + 3 : f - 4, "."); }
  return was;
}
const pull = (b, was) => { for (let i = was.length; i--;) b[was[i][0]] = was[i][1]; };
const KEEP = { 60: "KQ", 63: "K", 56: "Q", 4: "kq", 7: "k", 0: "q" };
const after = (b, s, m, p, took) => {      // what comes with the new position, besides the board
  let c = s.c; for (const i of [m[0], m[1]]) if (KEEP[i]) for (const x of KEEP[i]) c = c.replace(x, "");
  const pawn = p === "p" || p === "P", two = pawn && Math.abs(m[0] - m[1]) === 16, foe = p === "P" ? "p" : "P", x = m[1] % 8;
  return { t: other(s.t), c, e: two && (x > 0 && b[m[1] - 1] === foe || x < 7 && b[m[1] + 1] === foe) ? (m[0] + m[1]) / 2 : -1, h: pawn || took ? 0 : s.h + 1 };
};
export function legal(s) {
  const b = [...s.b], k = kingOf(b, s.t), them = other(s.t);
  return rough(b, s).filter(m => { const was = push(b, s, m), ok = !hitBy(b, b[m[1]].toLowerCase() === "k" ? m[1] : k, them); pull(b, was); return ok; });
}
export function play(s, m) {
  const b = [...s.b], p = b[m[0]], took = b[m[1]] !== "." || p.toLowerCase() === "p" && m[1] === s.e;
  push(b, s, m);
  const n = { b: b.join(""), ...after(b, s, m, p, took) };
  // Only a capture that can really be made counts, so that a repeated position is seen as one.
  if (n.e >= 0 && !legal(n).some(x => x[1] === n.e && n.b[x[0]].toLowerCase() === "p")) n.e = -1;
  return n;
}
export const keyOf = s => s.b + s.t + s.c + s.e;
const bare = b => {                       // neither side could ever give checkmate
  const L = [...b].map((p, i) => [p, i]).filter(x => !".kK".includes(x[0]));
  return !L.length || L.length === 1 && "bnBN".includes(L[0][0]) || L.every(x => "bB".includes(x[0]) && (x[1] + (x[1] >> 3)) % 2 === (L[0][1] + (L[0][1] >> 3)) % 2);
};
// seen: the keys of the positions since the last pawn move or capture, this one included.
export function ending(s, seen = []) {
  if (!legal(s).length) return inCheck(s) ? { how: "mate", won: other(s.t) } : { how: "stale", won: null };
  if (bare(s.b)) return { how: "bare", won: null };
  const k = keyOf(s); if (seen.filter(x => x === k).length >= 3) return { how: "three", won: null };
  return s.h >= 100 ? { how: "fifty", won: null } : null;
}
export const loneKing = (s, t) => ![...s.b].some(p => mine(p, t) && p.toLowerCase() !== "k");
export const square = i => "abcdefgh"[i % 8] + (8 - (i >> 3));
export function san(s, m) {               // the usual short way to write a move, like Nf3 or exd5
  const p = s.b[m[0]], k = p.toUpperCase(), n = play(s, m), end = inCheck(n) ? legal(n).length ? "+" : "#" : "";
  if (k === "K" && Math.abs(m[0] - m[1]) === 2) return (m[1] > m[0] ? "O-O" : "O-O-O") + end;
  const took = s.b[m[1]] !== "." || k === "P" && m[1] === s.e;
  if (k === "P") return (took ? square(m[0])[0] + "x" : "") + square(m[1]) + (m[2] ? "=" + m[2].toUpperCase() : "") + end;
  const twins = legal(s).filter(x => x[1] === m[1] && x[0] !== m[0] && s.b[x[0]] === p), file = twins.some(x => x[0] % 8 === m[0] % 8), rank = twins.some(x => x[0] >> 3 === m[0] >> 3);
  return k + (twins.length ? !file ? square(m[0])[0] : !rank ? square(m[0])[1] : square(m[0]) : "") + (took ? "x" : "") + square(m[1]) + end;
}

// ---- The house players. They think on the caller's own phone, never on the server.
const WORTH = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const T = {                               // a little extra for good squares, seen from White's side, a8 first
  p: "0000000099999999334554331124422100033000120220212330033200000000", n: "0123321013455431245665422567765225677652245665421345543101233210", b: "2333333235555553356776533667766335777753377777733655556323333332", r: "5555555567777776455555544555555445555554455555544555555444566544", q: "2334433235555553356666534566665444666654356666533555555323344332", k: "2110011221100112211001122110011232211223433333347755557779644697" };
const EXTRA = {}; for (const k in T) { const scale = k === "p" ? 5 : k === "k" ? 7 : 6; EXTRA[k.toUpperCase()] = [...T[k]].map(n => WORTH[k] + (n - 4) * scale); EXTRA[k] = EXTRA[k.toUpperCase()].map((_, i, L) => L[i ^ 56]); }
const ENDK = Array.from({ length: 64 }, (_, i) => 36 - 9 * Math.round(Math.abs(i % 8 - 3.5) + Math.abs((i >> 3) - 3.5)));
function score(b, t) {
  let v = 0, men = 0, K = 0, k = 0;
  for (let i = 0; i < 64; i++) { const p = b[i]; if (p === ".") continue; if (p === "K") { K = i; continue; } if (p === "k") { k = i; continue; } const e = EXTRA[p][i]; if (white(p)) v += e; else v -= e; if (p !== "p" && p !== "P") men += WORTH[p.toLowerCase()]; }
  if (men < 2700) {
    v += ENDK[K] - ENDK[k];
    // With a won ending, drive the lone king to the edge and walk up to it.
    if (Math.abs(v) > 350) { const lose = v > 0 ? k : K, near = Math.max(Math.abs(K % 8 - k % 8), Math.abs((K >> 3) - (k >> 3))); v += (v > 0 ? 1 : -1) * (-2 * ENDK[lose] - 12 * near); }
  } else v += EXTRA.K[K] - EXTRA.k[k];
  return t === "w" ? v : -v;
}
const MATE = 1e5;
export function think(s, seen, { depth = 2, ms = 1500, noise = 0, slip = 0 }, rnd = Math.random) {
  const b = [...s.b], until = Date.now() + ms, root = legal(s); let n = 0;
  if (slip && rnd() < slip) return root[rnd() * root.length | 0];
  const gain = m => { const v = b[m[1]]; return (v === "." ? 0 : 10 * WORTH[v.toLowerCase()] - WORTH[b[m[0]].toLowerCase()] + 1000) + (m[2] === "q" ? 8000 : 0); };
  const tick = () => { if (!(++n & 1023) && Date.now() > until) throw 0; };
  const quiet = (s, a, z, left) => {
    tick(); const now = score(b, s.t); if (now >= z || !left) return now; if (now > a) a = now;
    for (const m of rough(b, s, true).sort((x, y) => gain(y) - gain(x))) {
      const p = b[m[0]], took = b[m[1]], w = push(b, s, m);
      if (hitBy(b, kingOf(b, s.t), other(s.t))) { pull(b, w); continue; }
      const v = -quiet({ t: other(s.t), c: s.c, e: -1, h: 0 }, -z, -a, left - 1); pull(b, w);
      if (v >= z) return v; if (v > a) a = v;
    }
    return a;
  };
  const look = (s, d, a, z, ply) => {
    tick(); if (s.h >= 100) return 0;
    const check = hitBy(b, kingOf(b, s.t), other(s.t)); if (check) d++;
    if (d <= 0) return quiet(s, a, z, 6);
    let any = false; const L = rough(b, s); for (const m of L) m.g = gain(m) + (killer[ply]?.[0] === m[0] && killer[ply][1] === m[1] ? 900 : 0);
    for (const m of L.sort((x, y) => y.g - x.g)) {
      const p = b[m[0]], took = b[m[1]] !== "." || p.toLowerCase() === "p" && m[1] === s.e, w = push(b, s, m);
      if (hitBy(b, kingOf(b, s.t), other(s.t))) { pull(b, w); continue; }
      any = true; const v = -look({ ...after(b, s, m, p, took) }, d - 1, -z, -a, ply + 1); pull(b, w);
      if (v >= z) { if (!took) killer[ply] = m; return v; } if (v > a) a = v;
    }
    return any ? a : check ? ply - MATE : 0;
  };
  const killer = []; let order = root.map(m => ({ m, g: gain(m), v: 0, x: noise * (rnd() - .5) })).sort((x, y) => y.g - x.g), best = order[0].m;
  try {
    for (let d = 1; d <= depth; d++) {
      let a = -MATE * 2; const done = [];
      for (const o of order) {
        const p = b[o.m[0]], took = b[o.m[1]] !== "." || p.toLowerCase() === "p" && o.m[1] === s.e, w = push(b, s, o.m), nx = after(b, s, o.m, p, took);
        // With noise every move is weighed in full; without it, only enough to tell whether it beats the best so far.
        let v; try { const k = b.join("") + nx.t + nx.c + nx.e; v = seen.filter(x => x === k).length >= 1 ? -20 : -look(nx, d - 1, -MATE * 2, noise ? MATE * 2 : -a, 1); } finally { pull(b, w); }
        v += o.x; done.push({ ...o, v }); if (v > a) { a = v; if (d === 1 || done.length > 1 || o.m === best) best = o.m; }
      }
      order = done.sort((x, y) => y.v - x.v); best = order[0].m; if (Math.abs(order[0].v) > MATE - 100) break;
    }
  } catch (e) { if (e !== 0) throw e; }
  return best;
}
export const HOUSE = [
  { name: "SLEEPY SAM", how: "easy", t: "Nods off between moves and makes plenty of mistakes.", o: { depth: 1, noise: 180, slip: .22 } },
  { name: "AUNT CLARA", how: "medium", t: "Plays a sensible game and misses a thing or two.", o: { depth: 2, noise: 70, slip: .04, ms: 2500 } },
  { name: "THE OLD MASTER", how: "hard", t: "Looks several moves ahead and rarely blunders.", o: { depth: 8, ms: 1800 } },
];
