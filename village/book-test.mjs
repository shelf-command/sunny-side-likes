// Run beside `wrangler dev --local --port 8799 --var SITE:http://localhost:8141/` with an empty database: node village/book-test.mjs
import assert from "node:assert";
const U = "http://localhost:8799", H = { origin: "http://localhost:8141" }, post = async (p, b, h = H) => { const r = await fetch(U + p, { method: "POST", headers: h, body: JSON.stringify(b) }); return [r.status, await r.json()]; };
const key = n => String(n).padStart(32, "0"), sign = (n, line, more) => post("/book", { do: "sign", key: key(n), name: "SUNNY OTTER", line, p: 1, ok: true, ...more }), book = async () => (await fetch(U + "/book")).json();
const before = (await book()).rings.all;
assert.deepEqual((await post("/deed", {}))[1], { all: before + 1, today: before + 1 }); assert.equal((await book()).rings.all, before + 1);
assert.equal((await post("/deed", {}, { origin: "https://evil.example" }))[0], 403);
for (const bad of ["", "hi", "Call me 937 555 0100", "see www.x.com", "me@x.org", "<b>hello</b>", "x".repeat(141), "a".repeat(40), "Привет всем"]) assert.equal((await sign(1, bad))[0], 400, bad);
assert.equal((await sign(1, "Nice day", { name: "RUDE WORD" }))[0], 400); assert.equal((await sign(1, "Nice day", { ok: false }))[0], 400);
assert.deepEqual(await sign(1, "My neighbor shoveled my walk — before I woke up! ❤️👍🏽"), [200, { is: "waiting" }]);
assert.deepEqual(await sign(1, "The same page again"), [200, { is: "waiting" }]); assert.equal((await book()).book.length, 0, "nothing shows before a yes");
assert.equal((await sign(2, "Two"))[0], 200, "three letters is enough"); assert.equal((await sign(3, "Three good things"))[0], 200); assert.equal((await sign(4, "A fourth"))[0], 429);
assert.equal((await post("/book", { do: "look", key: key(1) }))[1].is, "waiting");
const C = { cookie: "__Host-owner=" + "a".repeat(64) };
assert.equal((await fetch(U + "/desk", { redirect: "manual" })).status, 303);
let d = await fetch(U + "/desk", { headers: C, redirect: "manual" });
if (d.status === 200) {
  const t = await d.text(); assert(t.includes("My neighbor shoveled")); assert(t.includes("3 waiting"));
  const id = n => t.match(/name="book" value="1"><input type="hidden" name="id" value="(\d+)"/g)[n].match(/value="(\d+)"$/)[1];
  const say = (i, w) => fetch(U + "/desk", { method: "POST", headers: C, redirect: "manual", body: new URLSearchParams({ book: 1, id: i, do: w }) });
  await say(id(0), "yes"); await say(id(1), "no"); const b = (await book()).book; assert.equal(b.length, 1); assert.equal(b[0][0], "SUNNY OTTER"); assert(b[0][2].startsWith("My neighbor"));
  assert.equal((await post("/book", { do: "look", key: key(1) }))[1].is, "shown"); assert.equal((await post("/book", { do: "look", key: key(2) }))[1].is, "gone"); console.log("desk ok");
} else console.log("desk not signed in, skipped");
await post("/book", { do: "back", key: key(1) }); assert.equal((await book()).book.length, 0); await post("/book", { do: "back", key: key(3) });
console.log("book ok");
