// The callers' map: one pin for each place somebody has called from, and the last day anyone there did.
// A pin is a place, never a person: no handle, no address, no time of day. Towns under 25,000 people show only as
// "Somewhere in Ohio". Pins nobody has renewed in a year are dropped.
import { CITIES, MIDDLE } from "./map/cities.js";
export const MAP_SCHEMA = ["CREATE TABLE IF NOT EXISTS pins (place TEXT PRIMARY KEY, spot TEXT NOT NULL, day TEXT NOT NULL, n INTEGER NOT NULL) WITHOUT ROWID"];
const flat = s => s.normalize("NFD").replace(/[^\x20-\x7e]/g, "").toLowerCase().replace(/\bsaint\b/g, "st").replace(/\bmount\b/g, "mt").replace(/\bfort\b/g, "ft").replace(/ city$|[ ,]+d\.? ?c\.?$/, "").replace(/[^a-z]/g, "");
const country = c => new Intl.DisplayNames("en", { type: "region" }).of(c);
export function placeOf(cf) {
  const c = cf?.country, us = c === "US";
  if (!/^[A-Z]{2}$/.test(c || "") || c === "XX") return null;
  const key = us ? `US-${cf.regionCode}` : c, where = us ? cf.region : country(c), mid = MIDDLE[key];
  if (!mid || !where) return null;
  const want = flat(cf.city || ""), near = r => Math.hypot(r[1] - cf.latitude, r[2] - cf.longitude) || 0;
  const hit = want && (CITIES[key] || "").split(";").map(r => r.split("|")).filter(r => flat(r[0]) === want).sort((a, b) => near(a) - near(b))[0];
  // The internet's guess and the city must agree, or only the state or country is shown.
  if (hit && near(hit) < 1.5) return { place: `${hit[0].replace(/^New York City$/, "New York")}, ${where}`.replace(/^Washington.*Columbia$/, "Washington, D.C."), spot: hit.slice(1).map(Number) };
  return { place: `Somewhere in ${/^(United|Netherlands|Philippines|Bahamas|Maldives|Dominican|Czech|Central|District)/.test(where) ? "the " : ""}${where}`, spot: mid };
}
export const pin = (db, cf, day) => {
  const p = placeOf(cf);
  return p && db.prepare("INSERT INTO pins VALUES (?1, ?2, ?3, 1) ON CONFLICT (place) DO UPDATE SET day = ?3, n = n + 1").bind(p.place, JSON.stringify(p.spot), day);
};
export const tidyPins = (db, day) => db.prepare("DELETE FROM pins WHERE day < date(?, '-1 year')").bind(day).run();
let kept = { at: 0 };
export async function pins(env, today) {
  if (Date.now() - kept.at > 30e3) {
    const { results } = await env.DB.prepare("SELECT place, spot, day FROM pins ORDER BY day DESC, place LIMIT 1500").all();
    kept = { at: Date.now(), data: { today, pins: results.map(r => [r.place, r.day, ...JSON.parse(r.spot)]) } };
  }
  return [200, kept.data];
}
