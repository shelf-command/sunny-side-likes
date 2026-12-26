"""Look over outlets somebody suggested:  python3 terms/vet.py site.org other.com ...
Opens each one's robots.txt, feed and rules pages once, under our usual name, and prints what they say about robots,
links, feeds and republishing. It decides nothing: a person or Claude reads the full page before anything is added."""
import json, re, sys, xml.etree.ElementTree as E
from concurrent.futures import ThreadPoolExecutor, as_completed
from urllib.parse import urljoin, urlparse
from urllib.robotparser import RobotFileParser
A = sys.argv[1:]; sys.path.insert(0, str(__import__("pathlib").Path(__file__).parent))
from check import get, words
HOT = re.compile(r"\brss\b|hyperlink|link(s|ing)? to (this|our|the|any)|deep.?link|\brobots?\b|spider|scrap(e|ing)|crawl|automated (means|device|system|access|process|script|tool)|aggregat(e|or|ing)|republish|republication|data.?mining|creative commons|artificial intell|machine learning|personal,? (and )?non-?commercial|noncommercial", re.I)
RULES = re.compile(r"terms|legal|republish|repost|copyright|use-our|user-agreement|syndicat|permissions", re.I)
def look(h):
    base = f"https://{h}/"; o = [f"\n#### {h}"]
    home, he = get(base); robots, re_ = get(base + "robots.txt")
    rp = RobotFileParser(); rp.parse(robots.splitlines() if "<html" not in robots[:500].lower() else [])
    alt = [urljoin(base, m) for t in re.findall(r"<link\b[^>]*>", home) if re.search(r"rss|atom", t, re.I) for m in re.findall(r'href=["\']([^"\']+)', t) if "comments" not in m and "oembed" not in m]
    items, feed, why = [], "", ""
    for f in list(dict.fromkeys(alt[:3] + [base + "feed/", base + "search/?f=rss&t=article&l=50&s=start_time&sd=desc", base + "rss.xml", base + "index.rss"])):
        if robots and not rp.can_fetch("feed-reader", f): why += f" [robots.txt bars {f}]"; continue
        x, e = get(f)
        try: items = [i for i in E.fromstring(x.strip().encode()).iter() if i.tag.split("}")[-1] in ("item", "entry")]
        except Exception: why += f" {e or 'not a feed'}"; continue
        if items: feed = f; break
    o.append(f"home {he or 'ok'} | robots {re_ or 'ok'} | feed {feed or 'NONE:' + why} | {len(items)} items")
    o += ["  AI SIGNAL " + l for l in robots.splitlines() if re.match(r"content-(signal|usage)", l, re.I)]
    val = lambda i, *n: next(((c.text or "").strip() for c in i if c.tag.split("}")[-1] in n and c.text), "")
    o += [f"  - {val(i, 'pubDate', 'published', 'updated')[:16]} | {val(i, 'title')[:105]}" for i in items[:14]]
    own = ".".join(h.split(".")[-2:]); seen = {}
    for u, t in re.findall(r'<a\b[^>]*href=["\']([^"\'#]+)["\'][^>]*>(.*?)</a>', home, re.S):
        t = re.sub(r"<[^>]+>|\s+", " ", t).strip()
        if RULES.search(u.split("?")[0].rsplit("/", 2)[-2 if u.endswith("/") else -1] + " " + t) and len(t) < 45: seen[urljoin(base, u)] = t
    pages = list(seen)[:5] + [base + p for p in ("terms-of-use/", "terms-of-service/", "terms/", "republish/", "site/terms.html") if not seen]
    texts, any_ = set(), 0
    for u in pages:
        q, e = get(u)
        if e: o.append(f"  page {u} {e}") if u in seen else None; continue
        w = words(q); key = "".join(w)[:3000]
        if key in texts or not w: continue
        texts.add(key); any_ += 1; hot = [s for s in w if HOT.search(s)]
        o.append(f"  RULES {u} ({len(w)} sentences, {len(hot)} that matter)"); o += ["     > " + s[:360] for s in hot[:7]]
    if not any_: o.append("  NO RULES PAGE FOUND")
    return "\n".join(o)
T = ThreadPoolExecutor(12)
for f in as_completed([T.submit(look, s) for s in A]): print(f.result() if not f.exception() else f"\n#### ? {f.exception()}", flush=True)
