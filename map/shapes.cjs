// Draws the outlines for the owner's map page into ../shapes.js. Run once, somewhere with these installed:
//   npm i us-atlas world-atlas topojson-client topojson-server topojson-simplify d3-geo i18n-iso-countries && node shapes.cjs > ../shapes.js
// Outlines: us-atlas and world-atlas (ISC), from the U.S. Census Bureau and Natural Earth, both public domain.
const R = m => require(require.resolve(m, { paths: [process.cwd(), __dirname] }));
const T = { ...R("topojson-client"), ...R("topojson-simplify"), ...R("topojson-server") }, geo = R("d3-geo"), iso = R("i18n-iso-countries");
const draw = (feature, proj, min) => {
  // Whole tenths, each point written as the step from the last one, to keep the file small.
  const rings = []; let ring;
  const sink = { moveTo(x, y) { ring = [[x, y]]; }, lineTo(x, y) { ring.push([x, y]); }, closePath() { rings.push(ring); }, arc() {} };
  geo.geoPath(proj, sink)(feature);
  const area = r => Math.abs(r.reduce((a, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]; return a + x * v - u * y; }, 0)) / 2;
  const big = rings.sort((a, b) => area(b) - area(a)), keep = big.filter((r, i) => !i || area(r) > min);
  return { size: area(big[0] || [[0, 0]]), d: keep.map(r => { let px, py, s = ""; for (const [a, b] of r) { const x = Math.round(a * 10), y = Math.round(b * 10); if (px === undefined) s = `M${x} ${y}l`; else if (x !== px || y !== py) s += `${s.endsWith("l") || x - px < 0 ? "" : " "}${x - px}${y - py < 0 ? "" : " "}${y - py}`; px = x; py = y; } return s + "z"; }).join("") };
};
const slim = (topo, w) => T.simplify(T.presimplify(topo), w);
// The states, already laid out by us-atlas with Alaska and Hawaii below, 975 by 610.
const ust = slim(R("us-atlas/states-albers-10m.json"), 1.2), us = {};
for (const f of T.feature(ust, ust.objects.states).features) { const o = draw(f, null, 6); if (o.size && +f.id < 60) us[f.properties.name] = o.d; }
// The world, 975 wide, without Antarctica. A country too small to see is a dot.
const wt = R("world-atlas/countries-50m.json"), W = {}, all = { type: "FeatureCollection", features: T.feature(wt, wt.objects.countries).features.filter(f => f.id !== "010") };
const proj = geo.geoEqualEarth().rotate([-11, 0]).fitWidth(975, all), flat = T.topology({ c: { type: "FeatureCollection", features: all.features.map(f => ({ ...f, geometry: f.geometry })) } }, 1e5);
const small = slim(flat, .15), b = geo.geoPath(proj).bounds(all), parts = {};
for (const f of T.feature(small, small.objects.c).features) { const a2 = f.properties.name === "Kosovo" ? "XK" : f.id && iso.numericToAlpha2(f.id), o = draw(f, proj, 1.5), full = all.features.find(g => g.properties.name === f.properties.name), c = proj(geo.geoCentroid(full));
  const k = a2 || "-" + f.properties.name; if (parts[k] && parts[k].size > o.size) continue; parts[k] = { size: o.size, v: o.size < 12 ? c.map(x => Math.round(x * 10)) : o.d, rest: o.size < 12 && o.size > 1 ? o.d : 0 }; }
let other = ""; for (const [k, p] of Object.entries(parts)) if (k[0] === "-") other += typeof p.v === "string" ? p.v : ""; else W[k] = p.v;
process.stdout.write(`// Made by map/shapes.cjs; don't edit by hand. Coordinates are tenths. Outlines from us-atlas and world-atlas (U.S. Census Bureau and Natural Earth).\nexport const US_BOX = [9750, 6100], WORLD_BOX = [9750, ${Math.ceil(b[1][1] * 10)}];\nexport const US = ${JSON.stringify(us)};\n// By two-letter country code. Two numbers are the middle of a country too small to draw.\nexport const WORLD = ${JSON.stringify(W)};\nexport const NOBODY = ${JSON.stringify(other)};\n`);
