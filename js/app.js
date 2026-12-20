/* Frisbie Family History — interactive tree + timeline (D3 v7). */
(async function () {
  const [data, site] = await Promise.all([
    d3.json("data/family.json", { cache: "no-cache" }),
    d3.json("data/site.json", { cache: "no-cache" }).catch(() => ({}))
  ]);
  const P = data.people, F = data.families, TOPICS = data.topics || {}, ERAS = data.eras || [];

  // ---------- indexes ----------
  const famOfChild = {}, famsOfSpouse = {};
  F.forEach(f => {
    f.children.forEach(c => (famOfChild[c] = f));
    [f.husband, f.wife].forEach(s => s && (famsOfSpouse[s] = famsOfSpouse[s] || []).push(f));
  });
  const parents = id => { const f = famOfChild[id]; return f ? [f.husband, f.wife].filter(Boolean) : []; };
  const spouseFams = id => famsOfSpouse[id] || [];
  const children = id => spouseFams(id).flatMap(f => f.children);
  const siblings = id => { const f = famOfChild[id]; return f ? f.children.filter(c => c !== id) : []; };
  const spouses = id => spouseFams(id).map(f => ({ id: f.husband === id ? f.wife : f.husband, fam: f })).filter(s => s.id);
  const years = p => p.living ? (p.shown && p.birthYear ? `b. ${p.birthYear} · Living` : "Living") : `${p.birthYear ?? "?"} – ${p.deathYear ?? "?"}`;
  const mins = sec => { const m = Math.round(sec / 60); return m >= 60 ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${m} min`; };
  const short = (s, n = 26) => s.length > n ? s.slice(0, n - 1) + "…" : s;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const safeUrl = u => /^(https?:)?\/\//.test(u) || /^[\w./ -]+$/.test(u) ? u : "#";

  if (site.title) { document.title = site.title; d3.select("#site-title").text(site.title); }
  if (site.ancestryUrl) d3.select("#ancestry-link").html(`<a href="${esc(safeUrl(site.ancestryUrl))}" target="_blank" rel="noopener">Full tree on Ancestry</a>`);
  d3.select("#generated").text(`Data updated ${data.generated}`);

  const firstDeceased = Object.values(P).filter(p => !p.living).sort((a, b) => (b.birthYear || 0) - (a.birthYear || 0))[0];
  let focus = (location.hash.match(/p=([\w]+)/) || [])[1];
  if (!P[focus]) focus = P[site.homePerson] ? site.homePerson : firstDeceased.id;
  let view = ["timeline", "archive"].includes((location.hash.match(/v=(\w+)/) || [])[1]) ? (location.hash.match(/v=(\w+)/) || [])[1] : "tree";
  let tab = "life";

  // ---------- svg setup ----------
  const svg = d3.select("#chart");
  const root = svg.append("g");
  const zoom = d3.zoom().scaleExtent([0.25, 2.5]).on("zoom", e => root.attr("transform", e.transform));
  svg.call(zoom).on("dblclick.zoom", null);
  const size = () => { const r = svg.node().getBoundingClientRect(); return [r.width, r.height]; };
  d3.select("#zoom-in").on("click", () => svg.transition().call(zoom.scaleBy, 1.25));
  d3.select("#zoom-out").on("click", () => svg.transition().call(zoom.scaleBy, 0.8));
  d3.select("#zoom-reset").on("click", () => recenter(true));
  const tip = d3.select("#tooltip");

  // ---------- tree ----------
  const W = 196, H = 50, COL = 250, ROW = 62;
  function hierarchy(id, next, depth) {
    const seen = new Set();
    const build = (pid, d) => {
      seen.add(pid);
      const node = { id: pid };
      if (d < depth) {
        const kids = next(pid).filter(k => P[k] && !seen.has(k));
        if (kids.length) node.children = kids.map(k => build(k, d + 1));
      }
      return node;
    };
    return d3.hierarchy(build(id, 0));
  }
  let centerPos = [0, 0], bbox = null;

  function drawTree() {
    root.selectAll("*").remove();
    const layout = d3.tree().nodeSize([ROW, COL]).separation((a, b) => (a.parent === b.parent ? 1 : 1.15));
    const anc = layout(hierarchy(focus, parents, 14));
    const des = layout(hierarchy(focus, children, 5));
    const nodes = [], links = [];
    anc.each(n => { if (n.depth) nodes.push({ id: n.data.id, x: -n.y, y: n.x, gen: -n.depth }); });
    anc.links().forEach(l => links.push({ s: [-l.source.y, l.source.x], t: [-l.target.y, l.target.x] }));
    des.each(n => { if (n.depth) nodes.push({ id: n.data.id, x: n.y, y: n.x, gen: n.depth }); });
    des.links().forEach(l => links.push({ s: [l.source.y, l.source.x], t: [l.target.y, l.target.x] }));
    nodes.push({ id: focus, x: 0, y: 0, gen: 0, focus: true });
    const sp = spouses(focus);
    // place spouses under the focus card, clear of descendants in column 0
    sp.forEach((s, i) => nodes.push({ id: s.id, x: 0, y: (i + 1) * ROW * 1.1, gen: 0, spouse: true }));
    const spLinks = sp.map((s, i) => ({ s: [0, H / 2], t: [0, (i + 1) * ROW * 1.1 - H / 2] }));

    const lh = d3.linkHorizontal().source(d => d.s).target(d => d.t);
    root.append("g").selectAll("path").data(links).join("path").attr("class", "link")
      .attr("d", d => lh({ s: [d.s[0] + Math.sign(d.t[0] - d.s[0]) * W / 2, d.s[1]], t: [d.t[0] - Math.sign(d.t[0] - d.s[0]) * W / 2, d.t[1]] }));
    root.append("g").selectAll("line").data(spLinks).join("line").attr("class", "link spouse")
      .attr("x1", d => d.s[0]).attr("y1", d => d.s[1]).attr("x2", d => d.t[0]).attr("y2", d => d.t[1]);

    // generation labels
    const gens = d3.rollup(nodes, v => d3.min(v, n => n.y), n => n.gen);
    root.append("g").selectAll("text").data([...gens].filter(([g]) => g !== 0)).join("text").attr("class", "gen-label")
      .attr("x", ([g]) => g * COL).attr("y", ([, y]) => y - H / 2 - 10).attr("text-anchor", "middle")
      .text(([g]) => g < 0 ? (g === -1 ? "Parents" : g === -2 ? "Grandparents" : g === -3 ? "Great-grandparents" : `${-g - 2}× great-grandparents`) : (g === 1 ? "Children" : g === 2 ? "Grandchildren" : `Generation +${g}`));

    const g = root.append("g").selectAll("g").data(nodes, d => d.id).join("g")
      .attr("class", d => `node${d.focus ? " focus" : ""}${P[d.id].living ? " living" : ""}`)
      .attr("transform", d => `translate(${d.x - W / 2},${d.y - H / 2})`)
      .attr("tabindex", 0).attr("role", "button")
      .attr("aria-label", d => `${P[d.id].name}, ${years(P[d.id])}`)
      .on("click", (e, d) => setFocus(d.id))
      .on("keydown", (e, d) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setFocus(d.id); } });
    g.append("rect").attr("width", W).attr("height", H);
    g.append("text").attr("class", "nm").attr("x", 12).attr("y", 21).text(d => short(P[d.id].name));
    g.append("text").attr("class", "yr").attr("x", 12).attr("y", 38)
      .text(d => (d.spouse ? "Spouse · " : "") + years(P[d.id]));
    g.filter(d => { const p = P[d.id]; return p.context || (p.stories && p.stories.length); })
      .append("circle").attr("class", "dot").attr("cx", W - 14).attr("cy", 14).attr("r", 4)
      .append("title").text("Has stories or historical context");
    g.append("title").text(d => P[d.id].living && !P[d.id].shown ? "Living relative" : `${P[d.id].name}\n${years(P[d.id])}`);
    const xs = nodes.map(n => n.x), ys = nodes.map(n => n.y);
    bbox = [d3.min(xs) - W / 2, d3.min(ys) - H / 2 - 24, d3.max(xs) + W / 2, d3.max(ys) + H / 2];
    centerPos = [0, 0];
  }

  // ---------- timeline ----------
  let tlX, tlRows, tlBox;
  function drawTimeline() {
    root.selectAll("*").remove();
    const ppl = Object.values(P).filter(p => !p.living && p.birthYear).sort((a, b) => a.birthYear - b.birthYear);
    const w = 1150, top = 140, rh = 30;
    tlX = d3.scaleLinear().domain([1615, 2000]).range([0, w]);
    const h = top + ppl.length * rh + 20;
    const eg = root.append("g").attr("class", "era");
    ERAS.forEach((e, i) => {
      const x0 = tlX(e.start), x1 = Math.max(tlX(e.end + 1), x0 + 4);
      const gg = eg.append("g").style("cursor", "pointer").on("mousemove", ev => showTip(ev, `<b>${esc(e.label)}</b><br>${e.start}${e.end !== e.start ? "–" + e.end : ""}<br><span class="muted">${esc(short(TOPICS[e.topic]?.text || "", 160))}</span>`)).on("mouseleave", hideTip);
      gg.append("rect").attr("x", x0).attr("y", 24).attr("width", x1 - x0).attr("height", h - 24);
    });
    eg.append("g").selectAll("text").data(ERAS).join("text").attr("x", e => tlX(e.start) + 3).attr("y", (e, i) => 40 + (i % 6) * 15).text(e => e.label).style("pointer-events", "none");
    root.append("g").attr("class", "axis").attr("transform", `translate(0,${16})`).call(d3.axisTop(tlX).ticks(16).tickFormat(d3.format("d")));
    tlRows = {};
    const lg = root.append("g").selectAll("g").data(ppl, d => d.id).join("g")
      .attr("class", d => `life${d.id === focus ? " focus" : ""}`)
      .attr("transform", (d, i) => { tlRows[d.id] = top + i * rh; return `translate(0,${top + i * rh})`; })
      .attr("tabindex", 0).attr("role", "button").attr("aria-label", d => `${d.name}, ${years(d)}`)
      .on("click", (e, d) => setFocus(d.id))
      .on("keydown", (e, d) => { if (e.key === "Enter") setFocus(d.id); })
      .on("mousemove", (e, d) => showTip(e, `<b>${esc(d.name)}</b><br>${years(d)}${d.birth?.place ? "<br>Born " + esc(d.birth.place) : ""}${d.death?.place ? "<br>Died " + esc(d.death.place) : ""}`))
      .on("mouseleave", hideTip);
    lg.append("rect").attr("x", d => tlX(d.birthYear)).attr("y", -7).attr("height", 14)
      .attr("width", d => Math.max(6, tlX(d.deathYear || d.birthYear + 1) - tlX(d.birthYear)))
      .attr("opacity", d => d.deathYear ? 1 : 0.45);
    lg.append("rect").attr("class", "hit").attr("x", d => tlX(d.birthYear) - 6).attr("y", -13).attr("height", 26)
      .attr("width", d => Math.max(18, tlX(d.deathYear || d.birthYear + 1) - tlX(d.birthYear)) + 12);
    lg.append("text").attr("x", d => tlX(d.deathYear || d.birthYear + 1) + 8).attr("dy", "0.35em").text(d => `${d.name} (${years(d)})`);
    tlBox = [-10, 0, w + 260, h];
    centerPos = [tlX((P[focus].birthYear || 1800) + 30), tlRows[focus] ?? top];
  }

  function showTip(e, html) {
    const r = d3.select("#stage").node().getBoundingClientRect();
    tip.html(html).attr("hidden", null).style("left", Math.min(e.clientX - r.left + 14, r.width - 290) + "px").style("top", (e.clientY - r.top + 14) + "px");
  }
  function hideTip() { tip.attr("hidden", true); }

  function recenter(animate) {
    const [w, h] = size();
    let k = view === "tree" ? (w < 700 ? 0.65 : 0.9) : (w < 700 ? 0.6 : 0.85), c = centerPos;
    if (view === "tree" && bbox) {
      const fit = Math.min(0.95, (w - 40) / (bbox[2] - bbox[0]), (h - 40) / (bbox[3] - bbox[1]));
      if (fit >= 0.45) { k = fit; c = [(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2]; }
      else {
        k = w < 700 ? 0.6 : 0.7;
        // more room on the side that has more generations
        const left = -bbox[0], right = bbox[2];
        c = [left > right ? -Math.min(left - W / 2, (w / 2 - W * 0.8) / k) : Math.min(right - W / 2, (w / 2 - W * 0.8) / k), 0];
      }
    }
    if (view === "timeline" && tlBox) {
      k = Math.max(0.4, Math.min(1, (w - 30) / (tlBox[2] - tlBox[0])));
      const t0 = d3.zoomIdentity.translate(15 - tlBox[0] * k, 8).scale(k);
      return (animate ? svg.transition().duration(600) : svg).call(zoom.transform, t0);
    }
    const t = d3.zoomIdentity.translate(w / 2 - c[0] * k, h / 2 - c[1] * k).scale(k);
    (animate ? svg.transition().duration(600) : svg).call(zoom.transform, t);
  }

  function draw(animate) {
    const arch = view === "archive";
    d3.select("#archive").attr("hidden", arch ? null : true);
    d3.selectAll("#chart, .zoom, #hint").style("display", arch ? "none" : null);
    if (arch) return drawArchive();
    view === "tree" ? drawTree() : drawTimeline();
    d3.select("#hint").text(view === "tree" ? "Click anyone to center the tree on them · drag to move · scroll to zoom" : "Each bar is a lifetime; shaded bands are historical events · click a bar to open that person");
    svg.attr("aria-label", view === "tree" ? `Family tree centered on ${P[focus].name}` : "Timeline of lifetimes and historical events");
    recenter(animate);
  }

  // ---------- archive ----------
  let archFilter = "all";
  function archiveItems() {
    const items = [];
    Object.values(P).forEach(p => (p.stories || []).forEach(st => { if (!st.alsoAbout) items.push({ ...st, pid: p.id }); }));
    (data.archive || []).forEach(st => items.push({ ...st, pid: st.person || null }));
    return items;
  }
  function drawArchive() {
    const items = archiveItems();
    const kinds = [["all", "Everything"], ["audio", "Audio"], ["photo", "Photos"], ["document", "Documents"], ["story", "Stories"], ["resource", "Research leads"]];
    const shown = items.filter(i => archFilter === "all" || i.type === archFilter)
      .sort((a, b) => ((a.type === "resource") - (b.type === "resource")) || (((P[a.pid]?.birthYear) || 9999) - ((P[b.pid]?.birthYear) || 9999)));
    const el = d3.select("#archive");
    el.html(`<h2>Family Archive</h2>
      <p class="intro">Every photo, document and family story on this site in one place. Click a person's name to see the item in the context of their life. Family stories are shared in the family's own words. Where they differ from the records, the person's “Their times” tab explains.</p>
      <div class="filters">${kinds.map(([k, l]) => `<button data-k="${k}" aria-pressed="${k === archFilter}">${l} (${k === "all" ? items.length : items.filter(i => i.type === k).length})</button>`).join("")}</div>
      <div class="arch-grid">${shown.map((it, n) => `<div class="arch-item">
        ${it.type === "photo" && it.file ? `<img src="${esc(safeUrl(it.file))}" alt="${esc(it.title)}" loading="lazy" data-n="${n}">` : ""}
        <span class="kind">${esc(it.type === "resource" ? "research lead" : it.type)}${it.duration ? " · " + mins(it.duration) : ""}${it.date ? " · " + esc(it.date) : ""}</span><h4>${esc(it.title)}</h4>
        ${it.type === "audio" && it.file ? `<audio controls preload="none" src="${esc(safeUrl(it.file))}"></audio>` : ""}
        ${it.caption ? `<p>${esc(it.caption)}</p>` : it.text ? `<p>${esc(short(it.text, 180))}</p>` : ""}
        ${it.type === "audio" && it.speakers ? `<p class="credit"><strong>Speakers:</strong> ${esc(it.speakers)}</p>` : ""}${it.type === "audio" && it.credit ? `<p class="credit">${esc(it.credit)}</p>` : ""}
        ${it.pid && P[it.pid] ? `<div class="who">About: <button class="plink" data-id="${esc(it.pid)}" data-open="stories">${esc(P[it.pid].name)}</button></div>` : ""}
        ${it.type === "resource" && it.url ? `<a href="${esc(safeUrl(it.url))}" target="_blank" rel="noopener">Open (${esc(it.publisher || "link")})</a>` : ""}
        ${it.file && !["photo", "audio"].includes(it.type) ? `<a href="${esc(safeUrl(it.file))}" target="_blank" rel="noopener">Open ${esc(it.file.split(".").pop().toUpperCase())}</a>` : ""}
      </div>`).join("")}</div>`);
    el.selectAll(".filters button").on("click", function () { archFilter = this.dataset.k; drawArchive(); });
    el.selectAll(".plink").on("click", function () { tab = "stories"; view = "tree"; d3.selectAll(".views button").attr("aria-selected", function () { return this.dataset.view === view; }); setFocus(this.dataset.id); });
    el.selectAll("img").on("click", function () {
      const lb = d3.select("body").append("div").attr("class", "lightbox").on("click", () => lb.remove());
      lb.append("img").attr("src", this.src).attr("alt", this.alt); lb.append("p").text(this.alt);
    });
  }

  // ---------- panel ----------
  const plink = id => P[id] ? `<button class="plink" data-id="${esc(id)}">${esc(P[id].name)}</button> <span class="muted">${esc(years(P[id]))}</span>` : "";
  const srcList = srcs => srcs && srcs.length ? `<ul class="src">${srcs.map(s => `<li>${s.url ? `<a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener">${esc(s.title)}</a>` : esc(s.title)}${s.publisher ? ` · ${esc(s.publisher)}` : ""}</li>`).join("")}</ul>` : "";

  function renderPanel() {
    const p = P[focus];
    const el = d3.select("#panel-body");
    if (p.living && p.shown) {
      el.html(`<h2 class="p-name">${esc(p.name)}</h2><p class="p-dates">Living relative${p.birth ? ` · born ${esc(p.birth.date)}${p.birth.place ? ", " + esc(p.birth.place) : ""}` : ""}</p>
        <p class="muted">For living family members this site shows only a name, birth year and any recordings they took part in.</p>
        ${familyHtml(p)}${(p.stories || []).length ? storiesHtml(p, p.stories) : ""}<p class="pid">Person ID ${esc(p.id)} (use this in data/media.json)</p>`);
      return bindLinks();
    }
    if (p.living) {
      el.html(`<h2 class="p-name">${esc(p.name)}</h2><p class="p-dates">Living relative</p>
        <p class="muted">Details for living family members aren't published on this site. Their place in the tree is shown so relationships stay clear.</p>
        ${familyHtml(p)}<p class="pid">ID ${esc(p.id)}</p>`);
      return bindLinks();
    }
    const ctx = p.context || {}, topics = (ctx.topics || []).map(k => ({ key: k, ...TOPICS[k] })).filter(t => t.title);
    const stories = p.stories || [];
    const gedSources = dedupeSources(p);
    const nTimes = (ctx.documented || []).length + topics.length;
    const tabs = [["life", "Life"], ["times", "Their times", nTimes], ["stories", "Stories", stories.length], ["sources", "Sources", gedSources.length + (data.archive || []).filter(l => l.type === "resource" && l.person === focus).length]];
    if (!tabs.find(t => t[0] === tab)) tab = "life";
    el.html(`<h2 class="p-name">${esc(p.name)}</h2><p class="p-dates">${esc(years(p))}${p.occupation ? " · " + esc(p.occupation) : ""}</p>
      <div class="tabs" role="tablist">${tabs.map(([k, l, n]) => `<button role="tab" data-tab="${k}" aria-selected="${k === tab}">${l}${n ? `<span class="count">${n}</span>` : ""}</button>`).join("")}</div>
      <div id="tab-body"></div><p class="pid">Person ID ${esc(p.id)} (use this in data/media.json)</p>`);
    el.selectAll(".tabs button").on("click", function () { tab = this.dataset.tab; renderPanel(); });
    const body = d3.select("#tab-body");
    if (tab === "life") body.html(lifeHtml(p, ctx));
    if (tab === "times") { body.html(timesHtml(p, ctx, topics)); miniTimeline(p, topics); }
    if (tab === "stories") body.html(storiesHtml(p, stories));
    if (tab === "sources") body.html(sourcesHtml(gedSources, ctx, topics));
    bindLinks();
    body.selectAll(".gallery img").on("click", function () {
      const lb = d3.select("body").append("div").attr("class", "lightbox").on("click", () => lb.remove());
      lb.append("img").attr("src", this.src).attr("alt", this.alt); lb.append("p").text(this.alt);
    });
  }

  function familyHtml(p) {
    const par = parents(p.id), sib = siblings(p.id), sp = spouses(p.id), ch = children(p.id);
    const block = (t, ids) => ids.length ? `<h3>${t}</h3><ul class="rel-list">${ids.map(i => `<li>${plink(i)}</li>`).join("")}</ul>` : "";
    return block("Parents", par) +
      (sp.length ? `<h3>Spouse${sp.length > 1 ? "s" : ""}</h3><ul class="rel-list">${sp.map(s => `<li>${plink(s.id)}${s.fam.marriage?.date ? `<br><span class="muted">Married ${esc(s.fam.marriage.date)}${s.fam.marriage.place ? ", " + esc(s.fam.marriage.place) : ""}</span>` : ""}</li>`).join("")}</ul>` : "") +
      block("Children", ch) + block("Siblings", sib);
  }

  function lineBack(p) {
    // every ancestor, grouped by generation
    const gens = []; let cur = [p.id];
    while (cur.length && gens.length < 15) {
      const next = cur.flatMap(parents).filter(id => P[id]);
      if (!next.length) break;
      gens.push(next); cur = next;
    }
    if (!gens.length) return "";
    const label = i => i === 0 ? "Parents" : i === 1 ? "Grandparents" : i === 2 ? "Great-grandparents" : `${i - 1}× great-grandparents`;
    return `<h3>Trace the line back</h3><ol class="events">${gens.map((g, i) => `<li><span class="meta">${label(i)}</span><br>${g.map(plink).join("<br>")}</li>`).join("")}</ol>`;
  }

  function lifeHtml(p, ctx) {
    const evs = (p.events || []).filter(e => e.type || e.date);
    return `${ctx.summary ? `<p class="lead">${esc(ctx.summary)}</p>` : ""}
      <dl class="facts">
        ${p.birth ? `<dt>Born</dt><dd>${esc(p.birth.date)}${p.birth.place ? `<br><span class="muted">${esc(p.birth.place)}</span>` : ""}</dd>` : ""}
        ${p.death ? `<dt>Died</dt><dd>${esc(p.death.date || "—")}${p.death.place ? `<br><span class="muted">${esc(p.death.place)}</span>` : ""}</dd>` : ""}
        ${p.occupation ? `<dt>Occupation</dt><dd>${esc(p.occupation)}</dd>` : ""}
      </dl>
      ${familyHtml(p)}
      ${evs.length ? `<h3>Records</h3><ul class="events">${evs.map(e => `<li><span class="ty">${esc(e.type)}</span> ${esc(e.date)}${e.place ? `<div class="meta">${esc(e.place)}</div>` : ""}${(e.notes || []).map(n => `<div class="meta">${esc(n)}</div>`).join("")}</li>`).join("")}</ul>` : ""}
      ${lineBack(p)}`;
  }

  function timesHtml(p, ctx, topics) {
    const docs = ctx.documented || [];
    if (!ctx.summary && !docs.length && !topics.length) return `<p class="muted">No historical context has been added for ${esc(p.name)} yet. Add it in data/context.json.</p>`;
    return `${ctx.summary ? `<p class="lead">${esc(ctx.summary)}</p>` : ""}
      <svg class="mini-tl" id="mini-tl" aria-label="Lifetime compared with historical events"></svg><p class="muted" style="font-size:12px;margin-top:-8px">Brown bar: this lifetime. Gray bars: the events described below (point at a bar for its name).</p>
      ${docs.length ? `<h3>What the records say about ${esc(p.name.split(" ")[0])}</h3>${docs.map(d => `<div class="card doc"><h4>${esc(d.title)}</h4><p>${esc(d.text)}</p>${srcList(d.sources)}</div>`).join("")}` : ""}
      ${topics.length ? `<h3>The world around them</h3>${topics.map(t => `<div class="card"><h4>${esc(t.title)}</h4><div class="yrs">${t.years ? t.years[0] + (t.years[1] !== t.years[0] ? "–" + t.years[1] : "") : ""}${t.place ? " · " + esc(t.place) : ""}</div><p>${esc(t.text)}</p>${srcList(t.sources)}</div>`).join("")}` : ""}`;
  }

  function miniTimeline(p, topics) {
    const s = d3.select("#mini-tl"); if (s.empty() || !p.birthYear) return;
    const w = s.node().getBoundingClientRect().width || 380;
    const b = p.birthYear, e = p.deathYear || b + 1;
    const pts = topics.flatMap(t => t.years || []);
    const x = d3.scaleLinear().domain([Math.min(b, ...pts) - 3, Math.max(e, ...pts) + 3]).range([6, w - 6]);
    topics.forEach((t, i) => {
      if (!t.years) return;
      const g = s.append("g").attr("class", "era");
      g.append("rect").attr("x", x(t.years[0])).attr("width", Math.max(3, x(t.years[1] + 1) - x(t.years[0]))).attr("y", 4 + (i % 3) * 7).attr("height", 5).attr("rx", 2).style("fill", "var(--line)");
      g.append("title").text(`${t.title} (${t.years.join("–")})`);
    });
    s.append("rect").attr("x", x(b)).attr("width", Math.max(4, x(e) - x(b))).attr("y", 30).attr("height", 12).attr("rx", 4).style("fill", "var(--accent)");
    const lab = (xx, t, anchor) => s.append("text").attr("x", xx).attr("y", 39).attr("text-anchor", anchor).style("font-size", "11px").style("fill", "var(--ink-2)").text(t);
    lab(x(b) - 4, b, "end"); if (p.deathYear) lab(x(e) + 4, p.deathYear, "start");
  }

  function storiesHtml(p, stories) {
    if (!stories.length) return `<p class="muted">No photos or stories yet. Add files to the media/ folder and list them in data/media.json under ID ${esc(p.id)}. The README explains how.</p>`;
    const photos = stories.filter(s => s.type === "photo" && s.file);
    const audio = stories.filter(s => s.type === "audio" && s.file);
    const other = stories.filter(s => !(s.type === "photo" && s.file) && !(s.type === "audio" && s.file));
    return (photos.length ? `<div class="gallery">${photos.map(s => `<figure><img src="${esc(safeUrl(s.file))}" alt="${esc(s.title || s.caption || p.name)}" loading="lazy"><figcaption>${esc(s.caption || s.title || "")}</figcaption></figure>`).join("")}</div>` : "") +
      (audio.length ? `<h3>Recordings</h3>` + audio.map(s => `<div class="card"><h4>${esc(s.title)}</h4><div class="yrs">${s.date ? esc(s.date) : ""}${s.duration ? " · " + mins(s.duration) : ""}</div>${s.caption ? `<p>${esc(s.caption)}</p>` : ""}<audio controls preload="none" src="${esc(safeUrl(s.file))}"></audio>${s.speakers ? `<p class="credit"><strong>Speakers:</strong> ${esc(s.speakers)}</p>` : ""}${s.credit ? `<p class="credit">${esc(s.credit)}</p>` : ""}${s.alsoAbout && P[s.alsoAbout] ? `<p class="credit">Main entry on <button class="plink" data-id="${esc(s.alsoAbout)}">${esc(P[s.alsoAbout].name)}</button>'s page</p>` : ""}</div>`).join("") + (other.length ? "<h3>Writings & documents</h3>" : "") : "") +
      other.map(s => `<div class="card"><h4>${esc(s.title || "Story")}</h4>
        ${s.caption ? `<p>${esc(s.caption)}</p>` : ""}
        ${s.text ? (s.text.length > 700 ? (() => { const cut = s.text.lastIndexOf(" ", 600); return `<div class="story-text">${esc(s.text.slice(0, cut))}</div><details class="story"><summary>Continue reading</summary><div class="story-text">${esc(s.text.slice(cut))}</div></details>`; })() : `<div class="story-text">${esc(s.text)}</div>`) : ""}
        ${s.file ? `<p><a href="${esc(safeUrl(s.file))}" target="_blank" rel="noopener">Open ${esc(s.file.split(".").pop().toUpperCase())}</a></p>` : ""}
        ${s.credit ? `<p class="credit">${esc(s.credit)}</p>` : ""}</div>`).join("");
  }

  function dedupeSources(p) {
    const all = [...(p.sources || []), ...(p.events || []).flatMap(e => e.sources || [])];
    const seen = new Map(); all.forEach(s => { const k = (s.title || "") + "|" + (s.page || ""); if (!seen.has(k)) seen.set(k, s); });
    return [...seen.values()];
  }

  function sourcesHtml(ged, ctx, topics) {
    const leads = (data.archive || []).filter(l => l.type === "resource" && l.person === focus);
    const research = new Map();
    [...(ctx.documented || []).flatMap(d => d.sources || []), ...topics.flatMap(t => t.sources || [])].forEach(s => research.set(s.url || s.title, s));
    return `<h3>Genealogical records (from the Ancestry tree)</h3>${ged.length ? `<ul class="src">${ged.map(s => `<li>${esc(s.title || "Source")}${s.page ? `<br><span class="muted">${esc(s.page)}</span>` : ""}</li>`).join("")}</ul>` : `<p class="muted">None attached yet.</p>`}
      <h3>Historical research</h3>${research.size ? srcList([...research.values()]) : `<p class="muted">None yet.</p>`}
      ${leads.length ? `<h3>Research leads</h3>${leads.map(l => `<div class="card"><h4>${esc(l.title)}</h4><p>${esc(l.caption)}</p><a href="${esc(safeUrl(l.url))}" target="_blank" rel="noopener">Open (${esc(l.publisher)})</a></div>`).join("")}` : ""}`;
  }

  function bindLinks() { d3.selectAll("#panel .plink").on("click", function () { setFocus(this.dataset.id); }); }

  // ---------- search ----------
  const input = d3.select("#search"), results = d3.select("#search-results");
  let hits = [], sel = 0;
  input.on("input", () => {
    const q = input.property("value").trim().toLowerCase();
    hits = q ? Object.values(P).filter(p => p.name.toLowerCase().includes(q)).slice(0, 12) : [];
    sel = 0; showHits();
  }).on("keydown", e => {
    if (!hits.length) return;
    if (e.key === "ArrowDown") { sel = (sel + 1) % hits.length; showHits(); e.preventDefault(); }
    if (e.key === "ArrowUp") { sel = (sel - 1 + hits.length) % hits.length; showHits(); e.preventDefault(); }
    if (e.key === "Enter") pick(hits[sel].id);
    if (e.key === "Escape") { hits = []; showHits(); }
  });
  function showHits() {
    results.attr("hidden", hits.length ? null : true).selectAll("li").data(hits).join("li")
      .attr("role", "option").attr("aria-selected", (d, i) => i === sel)
      .html(d => `${esc(d.name)}<small>${esc(years(d))}</small>`).on("mousedown", (e, d) => pick(d.id));
  }
  function pick(id) { hits = []; showHits(); input.property("value", ""); setFocus(id); }

  // ---------- view + routing ----------
  d3.selectAll(".views button").on("click", function () {
    view = this.dataset.view;
    d3.selectAll(".views button").attr("aria-selected", function () { return this.dataset.view === view; });
    updateHash(); draw(true);
  });
  d3.selectAll(".views button").attr("aria-selected", function () { return this.dataset.view === view; });

  function updateHash() { history.replaceState(null, "", `#p=${focus}${view !== "tree" ? "&v=" + view : ""}`); }
  function setFocus(id) {
    if (!P[id]) return;
    focus = id; updateHash();
    draw(true); renderPanel();
    document.getElementById("panel").scrollTop = 0;
  }
  window.addEventListener("resize", () => recenter(false));
  window.addEventListener("hashchange", () => {
    const id = (location.hash.match(/p=([\w]+)/) || [])[1];
    if (id && id !== focus && P[id]) setFocus(id);
  });

  draw(false); renderPanel(); updateHash();
})();
