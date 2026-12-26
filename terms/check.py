"""Has any publisher changed its rules since we last read them?

    python3 terms/check.py            compare with the saved copies and list what changed
    python3 terms/check.py --save     the same, then keep today's copies as the new "last read"

It opens each publisher's rules page and robots.txt once, under our usual name. A site that refuses is listed to be read
by hand; it is never worked around. Saved copies stay in this private repository. A person or Claude reads every change:
the script only says where to look. sources.json comes from the public repository next to this one."""
import datetime, difflib, gzip, html, json, re, ssl, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urljoin, urlparse
from urllib.robotparser import RobotFileParser
HERE = Path(__file__).parent; SAVED = HERE / "saved"; NEWS = HERE.parent.parent / "sunny-side-news"
AGENT = "Mozilla/5.0 (compatible; feed-reader)"
PAGES = json.loads((HERE / "pages.json").read_text())
KEY = re.compile(r"\brss\b|\bfeeds?\b|hyperlink|\blink(s|ing)?\b|robot|spider|scrap|crawl|automat|artificial|machine learning|\bAI\b|aggregat|headline|commercial|permission|republish|syndicat|data mining|licen[cs]e|content-signal", re.I)

def get(url):
    try:
        r = urllib.request.Request(url, headers={"User-Agent": AGENT, "Accept": "text/html,text/plain,*/*"})
        with urllib.request.urlopen(r, timeout=14) as f:
            raw = f.read(4_000_000)
        return (gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw).decode("utf-8", "replace"), ""
    except Exception as e:
        return "", str(getattr(e, "code", "") or type(e).__name__)

def words(page):
    page = re.sub(r"(?is)<(script|style|noscript|nav|header|footer|svg|form|aside)\b.*?</\1>", " ", page)
    page = re.sub(r"(?i)</(p|li|h\d|div|td|section)>|<br\s*/?>", "\n", page)
    out = []
    for line in html.unescape(re.sub(r"<[^>]+>", " ", page)).split("\n"):
        out += [s for s in re.split(r"(?<=[.;?!])\s+", re.sub(r"\s+", " ", line).strip()) if len(s) > 25]
    return list(dict.fromkeys(out))

def feeds():
    by = {}
    for s in json.loads((NEWS / "sources.json").read_text())["sources"]:
        for f in [s["url"]] if s.get("url") else s.get("feeds", []):
            u = f if isinstance(f, str) else f.get("url") if isinstance(f, dict) else next((x for x in f if str(x).startswith("http")), "")
            if u and u.startswith("http"): by.setdefault(urlparse(u).netloc, set()).add(u)
    return by

def compare(name, new, robots=False):
    f = SAVED / (re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") + ".txt")
    old = f.read_text().split("\n") if f.exists() else None
    plain = lambda L: {re.sub(r"[\W_]+", "", x).lower(): x for x in L}
    diff = []
    if old is not None:
        a, b = plain(old), plain(new)
        diff = [("-", a[k]) for k in a if k not in b] + [("+", b[k]) for k in b if k not in a]
    return f, old is None, diff

def main():
    save, today = "--save" in sys.argv, datetime.date.today().isoformat()
    F = feeds(); hosts = sorted(F); jobs = [("page", n, u) for n, u in PAGES.items() if u] + [("robots", h, f"https://{h}/robots.txt") for h in hosts]
    with ThreadPoolExecutor(12) as pool: got = list(pool.map(lambda j: get(j[2]), jobs))
    changed, first, hand, same, barred = [], [], [], 0, []
    for (kind, name, url), (text, err) in zip(jobs, got):
        if kind == "robots":
            if err == "404": text, err = "# none", ""
            lines = [l.split("#")[0].strip() for l in text.splitlines()]; lines = [l for l in lines if l] or ["(no rules)"]
            if err or "<html" in text[:600].lower(): hand.append(f"{name} robots.txt ({err or 'sent a web page instead'})"); continue
            rp = RobotFileParser(); rp.parse(text.splitlines()); no = [u for u in F[name] if not rp.can_fetch("feed-reader", u)]
            if no: barred.append(f"{name}: {', '.join(sorted(no)[:3])}")
            # Only the part that speaks to everyone, or to a feed reader, matters to us.
            mine, on, head = [], False, False
            for l in lines:
                if l.lower().startswith("user-agent"): on = (on and head) or l.split(":", 1)[1].strip() == "*"; head = True
                else: head = False
                if on: mine.append(l)
            lines = mine or ["(nothing for everyone)"]
        else:
            lines = words(text)
            if err or sum(map(len, lines)) < 400: hand.append(f"{name}: {url} ({err or 'almost no text'})"); continue
        f, new, diff = compare(("robots " if kind == "robots" else "") + name, lines)
        if new: first.append(name if kind == "page" else name + " robots")
        elif diff: changed.append((kind, name, url, diff))
        else: same += 1
        if save: f.write_text("\n".join(lines))
    print(f"RULES CHECK {today}: {same} unchanged, {len(changed)} changed, {len(first)} read for the first time, {len(hand)} to read by hand")
    for kind, name, url, diff in changed:
        hot = [d for d in diff if kind == "robots" or KEY.search(d[1])]
        print(f"\n{'** ' if hot else ''}{name} ({kind}) {url}\n   {len(diff)} lines differ, {len(hot)} about links, feeds, robots or permission")
        for sign, line in hot[:14]: print(f"   {sign} {line[:420]}")
    if barred: print("\nROBOTS.TXT ASKS FEED READERS TO STAY OUT OF A FEED WE READ:\n  " + "\n  ".join(barred))
    if hand: print("\nREAD BY HAND:\n  " + "\n  ".join(hand))
    if first: print("\nFIRST COPY" + ("" if save else " (not saved)") + ": " + ", ".join(first))
    gone = [n for n, u in PAGES.items() if not u]
    if gone: print("\nNO RULES PAGE FOUND YET: " + ", ".join(gone))
if __name__ == "__main__": main()
