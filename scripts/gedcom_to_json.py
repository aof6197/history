#!/usr/bin/env python3
"""Convert an Ancestry GEDCOM export into family.json for the D3 site.

Usage:
  python3 scripts/gedcom_to_json.py "My Tree.ged" data/family.json \
      --context data/context.json --media data/media.json

--context  historical research (topics, eras, per-person context)
--media    your photos and stories (see README), keyed by person ID
--site     data/site.json; its "knownDeceased" list marks people who have died
           but have no death record yet, so they are not hidden as living

People who may still be living (no death record and born within the last
100 years, or no dates at all) are reduced to "Living <Surname>" with no
dates, places, notes, sources or media.
"""
import json, re, sys, datetime, html

LIVING_YEARS = 100

def parse(path):
    recs, cur, stack = {}, None, []
    with open(path, encoding="utf-8-sig") as f:
        for raw in f:
            line = raw.rstrip("\r\n")
            if not line.strip():
                continue
            m = re.match(r"^(\d+)\s+(@[^@]+@\s+)?(\S+)\s?(.*)$", line)
            if not m:
                continue
            lvl, xref, tag, val = int(m.group(1)), m.group(2), m.group(3), m.group(4)
            node = {"tag": tag, "val": val, "kids": []}
            if lvl == 0:
                cur = node
                if xref:
                    node["id"] = xref.strip()
                    recs[node["id"]] = node
                stack = [node]
                continue
            stack = stack[:lvl]
            if not stack:
                continue
            parent = stack[-1]
            if tag == "CONC":
                parent["val"] += val; continue
            if tag == "CONT":
                parent["val"] += "\n" + val; continue
            parent["kids"].append(node)
            stack.append(node)
    return recs

def kid(n, tag):
    for k in n["kids"]:
        if k["tag"] == tag:
            return k
    return None

def kids(n, tag):
    return [k for k in n["kids"] if k["tag"] == tag]

def clean(t):
    t = html.unescape(t or "")
    return re.sub(r"<[^>]+>", "", t).strip()

def year_of(d):
    if not d:
        return None
    m = re.findall(r"\b(\d{3,4})\b", d)
    return int(m[-1]) if m else None

EVENT_LABELS = {"BIRT": "Birth", "DEAT": "Death", "BURI": "Burial", "MARR": "Marriage",
                "RESI": "Residence", "CENS": "Census", "BAPM": "Baptism", "CHR": "Christening",
                "OCCU": "Occupation", "EMIG": "Emigration", "IMMI": "Immigration",
                "NATU": "Naturalization", "MILI": "Military", "_MILT": "Military",
                "EVEN": "Event", "DIV": "Divorce", "PROB": "Probate", "GRAD": "Graduation",
                "EDUC": "Education", "RELI": "Religion"}

def source_list(n, recs):
    out = []
    for s in kids(n, "SOUR"):
        sr = recs.get(s["val"].strip())
        title = (kid(sr, "TITL") or {}).get("val") if sr else None
        page = (kid(s, "PAGE") or {}).get("val")
        out.append({"title": title or "", "page": page or ""})
    return out

def events(n, recs):
    ev = []
    for k in n["kids"]:
        if k["tag"] in EVENT_LABELS:
            e = {"type": EVENT_LABELS[k["tag"]],
                 "date": (kid(k, "DATE") or {}).get("val", ""),
                 "place": (kid(k, "PLAC") or {}).get("val", ""),
                 "detail": k["val"] or (kid(k, "TYPE") or {}).get("val", "")}
            e["year"] = year_of(e["date"])
            e["notes"] = [clean(x["val"]) for x in kids(k, "NOTE")]
            e["sources"] = source_list(k, recs)
            ev.append(e)
    return ev

def media(n, recs):
    out = []
    for o in kids(n, "OBJE"):
        r = recs.get(o["val"].strip(), o)
        f = kid(r, "FILE")
        if f is None:
            continue
        title = (kid(f, "TITL") or kid(r, "TITL") or {}).get("val", "")
        out.append({"title": title, "url": f["val"]})
    return out

def main():
    args = sys.argv[1:]
    def opt(name):
        if name in args:
            i = args.index(name); v = args[i + 1]; del args[i:i + 2]; return v
        return None
    ctx_path, media_path, site_path = opt("--context"), opt("--media"), opt("--site")
    known_dead, corrections, fam_corr, show_living = set(), {}, {}, {}
    if site_path:
        with open(site_path, encoding="utf-8") as f:
            sitecfg = json.load(f)
        known_dead = {x.strip("@") for x in sitecfg.get("knownDeceased", [])}
        corrections = sitecfg.get("corrections", {})
        fam_corr = sitecfg.get("familyCorrections", {})
        show_living = sitecfg.get("showLiving", {})
    ged, out = args[0], args[1]
    recs = parse(ged)
    this_year = datetime.date.today().year
    people, fams = {}, []
    for rid, r in recs.items():
        if r["tag"] != "INDI":
            continue
        nm = kid(r, "NAME")
        name = re.sub(r"\s+", " ", (nm["val"] if nm else "Unknown").replace("/", "")).strip()
        surname = (kid(nm, "SURN") or {}).get("val", "") if nm else ""
        evs = events(r, recs)
        b = next((e for e in evs if e["type"] == "Birth"), None)
        d = next((e for e in evs if e["type"] in ("Death", "Burial")), None)
        by = b["year"] if b else None
        living = d is None and (by is None or this_year - by < LIVING_YEARS) and rid.strip("@") not in known_dead
        p = {"id": rid.strip("@"), "sex": (kid(r, "SEX") or {}).get("val", "U")}
        if living and p["id"] in show_living:
            # a living relative the family has agreed to name (data/site.json "showLiving")
            sl = show_living[p["id"]]
            p.update({"name": sl.get("name", name), "surname": surname, "living": True, "shown": True})
            if sl.get("showBirth") and b:
                p.update({"birthYear": by, "birth": {"date": str(by), "place": b["place"]}})
        elif living:
            p.update({"name": f"Living {surname}".strip(), "living": True})
        else:
            p.update({"name": name, "surname": surname, "living": False,
                      "birth": {"date": b["date"], "place": b["place"]} if b else None,
                      "death": {"date": d["date"], "place": d["place"]} if d else None,
                      "birthYear": by, "deathYear": d["year"] if d else None,
                      "events": evs,
                      "notes": [clean(x["val"]) for x in kids(r, "NOTE") if not x["val"].startswith("@")],
                      "occupation": next((m.group(1).strip() for e in evs for n in e["notes"]
                                          for m in [re.search(r"Occupation:\s*([^;]+)", n)] if m), ""),
                      "media": media(r, recs),
                      "sources": source_list(r, recs)})
        people[p["id"]] = p
    for rid, r in recs.items():
        if r["tag"] != "FAM":
            continue
        h, w = kid(r, "HUSB"), kid(r, "WIFE")
        m = kid(r, "MARR")
        fams.append({"id": rid.strip("@"),
                     "husband": h["val"].strip("@") if h else None,
                     "wife": w["val"].strip("@") if w else None,
                     "children": [c["val"].strip("@") for c in kids(r, "CHIL")],
                     "marriage": {"date": (kid(m, "DATE") or {}).get("val", ""),
                                  "place": (kid(m, "PLAC") or {}).get("val", "")} if m else None})
    # corrections from data/site.json (facts not yet entered on Ancestry)
    for pid, c in corrections.items():
        q = people.get(pid)
        if not q or q["living"]:
            continue
        src = [c["source"]] if c.get("source") else []
        if c.get("name"):
            q["name"] = c["name"]
        for key, label in (("birth", "Birth"), ("death", "Death")):
            if c.get(key):
                q[key] = c[key]
                q[key + "Year"] = year_of(c[key]["date"])
                q["events"] = [e for e in q["events"] if e["type"] != label]
                q["events"].insert(0 if key == "birth" else len(q["events"]),
                                   {"type": label, "date": c[key]["date"], "place": c[key].get("place", ""),
                                    "detail": "", "year": year_of(c[key]["date"]), "notes": [], "sources": src})
        q["events"].sort(key=lambda e: e.get("year") or 9999)
        if src:
            q["sources"] = q.get("sources", []) + [{"title": src[0]["title"], "page": src[0].get("url", "")}]
    for fid, c in fam_corr.items():
        for f in fams:
            if f["id"] == fid and c.get("marriage"):
                f["marriage"] = c["marriage"]
    # hide marriage details where either spouse is living
    for f in fams:
        if any(people.get(x, {}).get("living") for x in (f["husband"], f["wife"]) if x):
            f["marriage"] = None
    data = {"generated": datetime.date.today().isoformat(), "people": people, "families": fams}
    if ctx_path:
        with open(ctx_path, encoding="utf-8") as f:
            ctx = json.load(f)
        for pid, c in ctx.get("people", {}).items():
            if pid in people and not people[pid]["living"]:
                people[pid]["context"] = c
        data["eras"] = ctx.get("eras", [])
        data["topics"] = ctx.get("topics", {})
    if media_path:
        with open(media_path, encoding="utf-8") as f:
            med = json.load(f)
        for pid, items in med.get("people", {}).items():
            if pid in people and (not people[pid]["living"] or people[pid].get("shown")):
                people[pid]["stories"] = items
        data["archive"] = med.get("_archive", [])
    with open(out, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    n_living = sum(p["living"] for p in people.values())
    print(f"{len(people)} people ({n_living} shown as Living), {len(fams)} families -> {out}")

if __name__ == "__main__":
    main()
