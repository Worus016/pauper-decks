(function () {
  "use strict";

  var DB = window.PAUPER;
  var COLOR_ORDER = "WUBRGCX";
  var COLOR_HEX = { W: "#f5e6a8", U: "#2a7fc1", B: "#2b272e", R: "#d3202a", G: "#1a7a4a", C: "#9a958e", X: "#8a6fbf" };
  var COLOR_NAME = { W: "Branco", U: "Azul", B: "Preto", R: "Vermelho", G: "Verde", C: "Incolor", X: "4C+" };
  var TIERS = {
    "1": { label: "Tier 1", cls: "t1", color: "var(--t1)", rank: 0, desc: "O topo da classificação — os decks de referência do formato." },
    "2": { label: "Tier 2", cls: "t2", color: "var(--t2)", rank: 1, desc: "Logo abaixo do topo: presença forte e resultados consistentes." },
    "C": { label: "Competitive", cls: "tc", color: "var(--tc)", rank: 2, desc: "A maior faixa — decks competitivos fora dos tiers 1 e 2." },
    "R": { label: "Rogue", cls: "tr", color: "var(--tr)", rank: 3, desc: "Apostas fora do radar: escolhas pessoais e nichos." }
  };
  var TIER_ORDER = ["1", "2", "C", "R"];
  var STYLES = [
    { key: "aggro", label: "Aggro" },
    { key: "tempo", label: "Aggro-Tempo" },
    { key: "controle", label: "Control" },
    { key: "combo", label: "Combo" },
    { key: "midrange", label: "Midrange" }
  ];

  /* ---------- helpers ---------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function norm(s) { return String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); }
  function plural(n, um, varios) { return n + " " + (n === 1 ? um : varios); }
  function sortColors(s) { return s.toUpperCase().split("").filter(function (c) { return COLOR_ORDER.indexOf(c) > -1; }).sort(function (a, b) { return COLOR_ORDER.indexOf(a) - COLOR_ORDER.indexOf(b); }); }
  function stylesOf(tag) {
    var t = norm(tag), out = [];
    if (t.indexOf("tempo") > -1) out.push("tempo");
    else if (t.indexOf("aggro") > -1) out.push("aggro");
    if (t.indexOf("control") > -1) out.push("controle");
    if (t.indexOf("combo") > -1) out.push("combo");
    if (t.indexOf("midrange") > -1) out.push("midrange");
    return out;
  }
  function highlight(text, term) {
    if (!term) return esc(text);
    var i = norm(text).indexOf(term);
    if (i < 0) return esc(text);
    return esc(text.slice(0, i)) + "<mark>" + esc(text.slice(i, i + term.length)) + "</mark>" + esc(text.slice(i + term.length));
  }
  function fmtDate(iso) {
    var p = String(iso).split("-");
    return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : iso;
  }
  function dotHTML(c) {
    var label = c === "C" ? "◇" : c === "X" ? "✦" : c;
    return '<span class="dot ' + c + '" title="' + COLOR_NAME[c] + '">' + label + "</span>";
  }
  function badgeHTML(t) { return '<span class="tbadge ' + TIERS[t].cls + '">' + TIERS[t].label + "</span>"; }

  /* ---------- normaliza os dados ---------- */
  var ARCH = DB.arquetipos.map(function (a, i) {
    var decks = a.decks.map(function (d) {
      return { nome: d.nome, cores: sortColors(d.cores || "C"), tier: String(d.tier).toUpperCase(), tag: d.tag, estilos: stylesOf(d.tag || ""), arq: a.nome };
    });
    // faixa colorida: cores mais frequentes do arquétipo
    var freq = {};
    decks.forEach(function (d) { d.cores.forEach(function (c) { freq[c] = (freq[c] || 0) + 1; }); });
    var top = Object.keys(freq).sort(function (x, y) { return freq[y] - freq[x] || COLOR_ORDER.indexOf(x) - COLOR_ORDER.indexOf(y); }).slice(0, 3);
    top.sort(function (x, y) { return COLOR_ORDER.indexOf(x) - COLOR_ORDER.indexOf(y); });
    var stripe = top.length > 1 ? "linear-gradient(90deg," + top.map(function (c) { return COLOR_HEX[c]; }).join(",") + ")" : COLOR_HEX[top[0] || "C"];
    var best = Math.min.apply(null, decks.map(function (d) { return TIERS[d.tier].rank; }));
    return { nome: a.nome, idx: i, decks: decks, stripe: stripe, best: best };
  });
  var ALL = [];
  ARCH.forEach(function (a) { ALL = ALL.concat(a.decks); });
  var TOTAL = ALL.length, N_ARCH = ARCH.length;
  var COUNT = { "1": 0, "2": 0, "C": 0, "R": 0 };
  ALL.forEach(function (d) { COUNT[d.tier]++; });

  /* ---------- estado (sincronizado com a URL) ---------- */
  var state = { q: "", estilo: "all", tier: "all", cores: [], ordem: "size", arq: "" };

  function readHash() {
    var h = new URLSearchParams(location.hash.replace(/^#/, ""));
    state.q = h.get("q") || "";
    state.estilo = h.get("estilo") || "all";
    state.tier = h.get("tier") || "all";
    state.cores = sortColors(h.get("cor") || "");
    state.ordem = h.get("ordem") || "size";
    state.arq = h.get("arq") || "";
  }
  function writeHash() {
    var h = new URLSearchParams();
    if (state.q) h.set("q", state.q);
    if (state.estilo !== "all") h.set("estilo", state.estilo);
    if (state.tier !== "all") h.set("tier", state.tier);
    if (state.cores.length) h.set("cor", state.cores.join(""));
    if (state.ordem !== "size") h.set("ordem", state.ordem);
    if (state.arq) h.set("arq", state.arq);
    var s = h.toString();
    history.replaceState(null, "", s ? "#" + s : location.pathname + location.search);
  }

  /* ---------- seções estáticas ---------- */
  function renderHero() {
    $("updated").innerHTML = "Atualizado em <strong>" + fmtDate(DB.atualizado) + "</strong>";
    $("lead").innerHTML = "<strong>" + TOTAL + " decks</strong> em <strong>" + N_ARCH + " arquétipos</strong>, cada um com tier — <strong>1</strong>, <strong>2</strong>, <strong>Competitive</strong> ou <strong>Rogue</strong> — e estilo de jogo. Filtre por estilo, tier e cor, ou busque pelo nome do deck.";
    $("stats").innerHTML =
      '<div class="stat highlight"><b>' + TOTAL + "</b><span>decks na lista</span></div>" +
      '<div class="stat" style="cursor:default"><b>' + N_ARCH + "</b><span>arquétipos</span></div>" +
      '<button class="stat" type="button" data-tier="1"><b>' + COUNT["1"] + "</b><span>decks<br>Tier 1</span></button>" +
      '<button class="stat" type="button" data-tier="R"><b>' + COUNT["R"] + "</b><span>decks<br>Rogue</span></button>";
    $("stats").querySelectorAll("button[data-tier]").forEach(function (b) {
      b.addEventListener("click", function () { setState({ tier: b.dataset.tier }); scrollToGrid(); });
    });
  }

  function renderChart() {
    var sorted = ARCH.slice().sort(function (a, b) { return b.decks.length - a.decks.length || a.nome.localeCompare(b.nome, "pt-BR"); });
    var max = sorted[0].decks.length;
    $("chart").innerHTML = sorted.map(function (a) {
      var segs = TIER_ORDER.map(function (t) {
        var n = a.decks.filter(function (d) { return d.tier === t; }).length;
        return n ? '<i style="width:' + (n / max * 100) + "%;background:" + TIERS[t].color + '" title="' + TIERS[t].label + ": " + n + '"></i>' : "";
      }).join("");
      return '<button type="button" class="bar-row" data-arq="' + esc(a.nome) + '"><span class="bar-label">' + esc(a.nome) + '</span><span class="bar-track">' + segs + '</span><span class="bar-num">' + a.decks.length + "</span></button>";
    }).join("");
    $("chart").querySelectorAll(".bar-row").forEach(function (b) {
      b.addEventListener("click", function () {
        var arq = b.dataset.arq;
        setState({ arq: state.arq === arq ? "" : arq, q: "" });
        if (state.arq) scrollToGrid();
      });
    });

    var tops = sorted.filter(function (a) { return a.decks.length === max; }).map(function (a) { return a.nome; });
    var singles = sorted.filter(function (a) { return a.decks.length === 1; }).length;
    var second = sorted.find(function (a) { return a.decks.length < max; });
    var note = "<strong>" + tops.join(" e ") + "</strong> " + (tops.length > 1 ? "lideram" : "lidera") + " com " + max + " decks";
    if (second) note += "; logo atrás vem " + esc(second.nome) + " (" + second.decks.length + ")";
    note += ". No outro extremo, <strong>" + plural(singles, "arquétipo tem", "arquétipos têm") + " uma única lista</strong> — os nichos e decks-assinatura do formato. As barras mostram a mistura de tiers em cada família.";
    $("chartNote").innerHTML = note;
  }

  function renderTiers() {
    $("tierbar").setAttribute("aria-label", "Distribuição por tier: " + TIER_ORDER.map(function (t) { return TIERS[t].label + " " + COUNT[t]; }).join(", "));
    $("tierbar").innerHTML = TIER_ORDER.map(function (t) {
      return '<div style="width:' + (COUNT[t] / TOTAL * 100) + "%;background:" + TIERS[t].color + '" title="' + TIERS[t].label + ": " + COUNT[t] + ' decks"></div>';
    }).join("");
    $("tierLegend").innerHTML = TIER_ORDER.map(function (t) {
      var pct = (COUNT[t] / TOTAL * 100).toFixed(1).replace(".", ",");
      return '<span><span class="sq" style="background:' + TIERS[t].color + '"></span> <b>' + TIERS[t].label + "</b> — " + COUNT[t] + " (" + pct + "%)</span>";
    }).join("");
    $("tierGrid").innerHTML = TIER_ORDER.map(function (t) {
      var decks = ALL.filter(function (d) { return d.tier === t; });
      var LIM = 14, shown = decks.slice(0, LIM);
      var chips = shown.map(function (d) { return '<button type="button" class="chip" data-deck="' + esc(d.nome) + '">' + esc(d.nome) + "</button>"; }).join("");
      if (decks.length > LIM) chips += '<button type="button" class="more" data-tier="' + t + '">+ ' + (decks.length - LIM) + " — ver todos</button>";
      return '<article class="tier-panel"><h3><span class="sq" style="background:' + TIERS[t].color + '"></span>' + TIERS[t].label + ' <span class="n">' + plural(decks.length, "deck", "decks") + "</span></h3><p>" + TIERS[t].desc + '</p><div class="chips">' + chips + "</div></article>";
    }).join("");
    $("tierGrid").addEventListener("click", function (e) {
      var chip = e.target.closest(".chip"), more = e.target.closest(".more");
      if (chip) { setState({ q: chip.dataset.deck, estilo: "all", tier: "all", cores: [], arq: "" }); scrollToGrid(); }
      if (more) { setState({ tier: more.dataset.tier, q: "", arq: "" }); scrollToGrid(); }
    });
  }

  function renderButtons() {
    $("styleBtns").innerHTML = [{ key: "all", label: "Todos" }].concat(STYLES).map(function (s) {
      return '<button type="button" class="fbtn" data-estilo="' + s.key + '">' + s.label + "</button>";
    }).join("");
    $("tierBtns").innerHTML = ["all"].concat(TIER_ORDER).map(function (t) {
      return '<button type="button" class="fbtn" data-tier="' + t + '">' + (t === "all" ? "Todos" : TIERS[t].label) + "</button>";
    }).join("");
    $("colorBtns").innerHTML = "WUBRGC".split("").map(function (c) {
      return '<button type="button" class="fbtn color" data-cor="' + c + '" aria-label="' + COLOR_NAME[c] + '" title="' + COLOR_NAME[c] + '">' + dotHTML(c) + "</button>";
    }).join("");

    $("styleBtns").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) setState({ estilo: b.dataset.estilo }); });
    $("tierBtns").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) setState({ tier: b.dataset.tier }); });
    $("colorBtns").addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      var c = b.dataset.cor, cores = state.cores.slice(), i = cores.indexOf(c);
      if (i > -1) cores.splice(i, 1); else cores.push(c);
      setState({ cores: sortColors(cores.join("")) });
    });
  }

  function renderChangelog() {
    var log = DB.changelog || [];
    $("changelog").innerHTML = log.length ? log.map(function (l) {
      return '<article class="log"><time datetime="' + esc(l.data) + '">' + fmtDate(l.data) + "</time><ul>" + l.itens.map(function (i) { return "<li>" + esc(i) + "</li>"; }).join("") + "</ul></article>";
    }).join("") : '<p class="chart-note">Sem mudanças registradas.</p>';
  }

  /* ---------- cartões (dinâmico) ---------- */
  function matches(d) {
    if (state.arq && d.arq !== state.arq) return false;
    if (state.estilo !== "all" && d.estilos.indexOf(state.estilo) === -1) return false;
    if (state.tier !== "all" && d.tier !== state.tier) return false;
    for (var i = 0; i < state.cores.length; i++) if (d.cores.indexOf(state.cores[i]) === -1) return false;
    return true;
  }

  function render() {
    var term = norm(state.q.trim());
    var list = ARCH.slice();
    if (state.ordem === "az") list.sort(function (a, b) { return a.nome.localeCompare(b.nome, "pt-BR"); });
    else if (state.ordem === "tier") list.sort(function (a, b) { return a.best - b.best || b.decks.length - a.decks.length; });
    else list.sort(function (a, b) { return b.decks.length - a.decks.length || a.idx - b.idx; });

    var nA = 0, nD = 0, html = "";
    list.forEach(function (a) {
      var archHit = term && norm(a.nome).indexOf(term) > -1;
      var decks = a.decks.filter(function (d) {
        if (!matches(d)) return false;
        return !term || archHit || norm(d.nome).indexOf(term) > -1;
      });
      if (!decks.length) return;
      if (state.ordem === "tier") decks.sort(function (x, y) { return TIERS[x.tier].rank - TIERS[y.tier].rank; });
      nA++; nD += decks.length;
      var tags = []; a.decks.forEach(function (d) { if (tags.indexOf(d.tag) === -1) tags.push(d.tag); });
      var lis = decks.map(function (d) {
        var hit = term && !archHit && norm(d.nome).indexOf(term) > -1;
        return '<li class="deck' + (hit ? " hit" : "") + '"><span class="deck-name">' + highlight(d.nome, hit ? term : "") + "<small>" + esc(d.tag) + '</small></span><span class="deck-side">' + badgeHTML(d.tier) + '<span class="pips">' + d.cores.map(dotHTML).join("") + "</span></span></li>";
      }).join("");
      var countTxt = decks.length === a.decks.length ? plural(a.decks.length, "deck", "decks") : decks.length + " de " + a.decks.length;
      html += '<article class="card"><div class="card-top" style="--stripe:' + a.stripe + '"><div class="card-meta"><span class="num">' + String(a.idx + 1).padStart(2, "0") + " / " + N_ARCH + '</span><span class="count">' + countTxt + "</span></div><h3>" + highlight(a.nome, archHit ? term : "") + '</h3><span class="tag">' + tags.map(esc).join(" • ") + '</span></div><ul class="decks">' + lis + "</ul></article>";
    });
    $("grid").innerHTML = html;
    $("empty").classList.toggle("show", nA === 0);
    $("resultCount").textContent = plural(nA, "arquétipo", "arquétipos") + " • " + plural(nD, "deck", "decks");
  }

  function syncControls() {
    if ($("q").value !== state.q) $("q").value = state.q;
    $("sort").value = state.ordem;
    document.querySelectorAll("#styleBtns button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.estilo === state.estilo)); });
    document.querySelectorAll("#tierBtns button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.tier === state.tier)); });
    document.querySelectorAll("#colorBtns button").forEach(function (b) { b.setAttribute("aria-pressed", String(state.cores.indexOf(b.dataset.cor) > -1)); });
    document.querySelectorAll(".bar-row").forEach(function (b) { b.classList.toggle("on", b.dataset.arq === state.arq); });
    var dirty = state.q || state.estilo !== "all" || state.tier !== "all" || state.cores.length || state.arq;
    $("clear").hidden = !dirty;
  }

  function setState(patch) {
    for (var k in patch) state[k] = patch[k];
    writeHash(); syncControls(); render();
  }
  function scrollToGrid() { $("explorar").scrollIntoView({ behavior: "smooth", block: "start" }); }

  function toast(msg) {
    var t = $("toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("show"); }, 1800);
  }

  /* ---------- eventos ---------- */
  var qTimer;
  $("q").addEventListener("input", function () {
    clearTimeout(qTimer);
    var v = this.value;
    qTimer = setTimeout(function () { setState({ q: v, arq: "" }); }, 120);
  });
  $("sort").addEventListener("change", function () { setState({ ordem: this.value }); });
  function clearAll() { setState({ q: "", estilo: "all", tier: "all", cores: [], arq: "" }); }
  $("clear").addEventListener("click", clearAll);
  document.querySelector("[data-clear]").addEventListener("click", clearAll);
  $("share").addEventListener("click", function () {
    var url = location.href;
    if (navigator.share && matchMedia("(pointer:coarse)").matches) {
      navigator.share({ title: document.title, url: url }).catch(function () {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(function () { toast("Link copiado!"); }, function () { prompt("Copie o link:", url); });
    } else { prompt("Copie o link:", url); }
  });
  window.addEventListener("hashchange", function () { readHash(); syncControls(); render(); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "/" && document.activeElement !== $("q")) { e.preventDefault(); $("q").focus(); }
  });

  /* ---------- início ---------- */
  readHash();
  renderHero();
  renderChart();
  renderTiers();
  renderButtons();
  renderChangelog();
  syncControls();
  render();
})();
