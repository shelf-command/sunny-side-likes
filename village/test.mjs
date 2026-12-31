// Run beside `wrangler dev --local --port 8799 --var SITE:http://localhost:8141/`: node village/test.mjs
import assert from "node:assert";
import { createRequire } from "node:module";
const WS = createRequire(process.env.WS || import.meta.url)("ws"), nap = ms => new Promise(r => setTimeout(r, ms));
const U = "ws://localhost:8799/village?", O = { origin: "http://localhost:8141" };
const visit = q => new Promise((ok, no) => { const w = new WS(U + q, O); w.got = []; w.on("message", m => { w.got.push(String(m)); if (w.got.length === 1) ok(w); }); w.on("error", no); });
const last = w => JSON.parse(w.got.at(-1));
const a = await visit("a=1&c=2&f=3&s=4&p=1"), b = await visit("a=2&c=2&f=5&s=6&p=0");
const A = JSON.parse(a.got[0]), B = JSON.parse(b.got[0]); await nap(100);
assert.equal(B.all.length, 2); assert.equal(B.st, ""); assert.equal(last(a).in.id, B.you); assert(!("net" in last(a).in));
a.send('{"m":[99999,-5]}'); await nap(100); assert.deepEqual(last(b), { id: A.you, m: [2770, 560] });
b.send('{"s":3}'); await nap(100); assert.deepEqual(last(a), { id: B.you, s: 3 });
const n = a.got.length; for (const x of ['{"s":"<b>hi"}', "hello", '{"s":999}', '{"m":["a",2]}', "null", '{"e":9}']) b.send(x); await nap(150); assert.equal(a.got.length, n, "nothing typed gets through");
await nap(4000); const k = b.got.length; for (let i = 0; i < 60; i++) a.send('{"e":0}'); await nap(300); assert(b.got.length - k <= 13, "a flood is cut off");
a.send("hi"); await nap(100); assert.equal(a.got.at(-1), "hi");
const crowd = []; for (let i = 0; i < 7; i++) crowd.push(await visit("a=0&c=0&f=0&s=0")); assert.deepEqual(last(crowd[6]), { full: 1 });
b.close(); await nap(200); assert.deepEqual(last(a), { out: B.you });
for (const [q, o] of [["a=1&c=2&f=3&s=4", { origin: "https://evil.example" }], ["a=99&c=2&f=3&s=4", O], ["a=1&c=2&f=3", O]]) assert(await new Promise(r => { const w = new WS(U + q, o); w.on("open", () => r(false)); w.on("error", () => r(true)); }), q);
for (const w of [a, ...crowd]) w.close(); console.log("village ok"); process.exit();
