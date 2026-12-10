(function () {
  "use strict";

  var PD = window.PauperDados;
  var COLOR_ORDER = "WUBRGCX";
  var COLOR_HEX = { W: "#f3e2a6", U: "#4aa3f0", B: "#8e7fa0", R: "#f0553f", G: "#2fae63", C: "#b9b3a8", X: "#c08cf0" };
  var COLOR_NAME = { W: "Branco", U: "Azul", B: "Preto", R: "Vermelho", G: "Verde", C: "Incolor", X: "4C+" };
  var TIERS = {
    "1": { label: "Tier 1", cls: "t1", color: "var(--t1)", rank: 0, desc: "O topo da classificação — os decks de referência do formato." },
    "2": { label: "Tier 2", cls: "t2", color: "var(--t2)", rank: 1, desc: "Logo abaixo do topo: presença forte e resultados consistentes." },
    "C": { label: "Competitive", cls: "tc", color: "var(--tc)", rank: 2, desc: "A maior faixa — decks competitivos fora dos tiers 1 e 2." },
    "R": { label: "Rogue", cls: "tr", color: "var(--tr)", rank: 3, desc: "Apostas fora do radar: escolhas pessoais e nichos." }
  };
  var TIER_ORDER = ["1", "2", "C", "R"];
  var STYLES = [
    { key: "aggro", label: "Aggro" }, { key: "tempo", label: "Aggro-Tempo" }, { key: "controle", label: "Control" },
    { key: "combo", label: "Combo" }, { key: "midrange", label: "Midrange" }
  ];
  var TAGS_PADRAO = ["Aggro", "Aggro-Tempo", "Control", "Combo", "Midrange", "Combo Grave", "Control Combo", "Aggro Combo"];

  /* ---------- helpers ---------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function norm(s) { return String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim(); }
  function plural(n, um, varios) { return n + " " + (n === 1 ? um : varios); }
  function sortColors(s) { return String(s || "").toUpperCase().split("").filter(function (c, i, a) { return COLOR_ORDER.indexOf(c) > -1 && a.indexOf(c) === i; }).sort(function (a, b) { return COLOR_ORDER.indexOf(a) - COLOR_ORDER.indexOf(b); }); }
  function stylesOf(tag) {
    var t = norm(tag), out = [];
    if (t.indexOf("tempo") > -1) out.push("tempo"); else if (t.indexOf("aggro") > -1) out.push("aggro");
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
  function fmtDate(iso) { var p = String(iso || "").slice(0, 10).split("-"); return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : (iso || "—"); }
  function hoje() { var d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); }
  function dotHTML(c) { return '<span class="dot ' + c + '" title="' + COLOR_NAME[c] + '">' + (c === "C" ? "◇" : c === "X" ? "✦" : c) + "</span>"; }
  function badgeHTML(t) { return '<span class="tbadge ' + TIERS[t].cls + '">' + TIERS[t].label + "</span>"; }
  function toast(msg) { var t = $("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("show"); }, 2200); }
  function armar(btn, txt) { // confirmação em dois toques
    if (btn.dataset.armed) return true;
    var orig = btn.textContent; btn.dataset.armed = "1"; btn.textContent = txt || "Confirmar?";
    setTimeout(function () { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = orig; } }, 3000);
    return false;
  }

  /* ---------- listas (assets/decklist.js) ---------- */
  var parseDeck = Decklist.parse, deckTexto = Decklist.texto, decklistHTML = Decklist.html;

  /* ---------- dados ---------- */
  var D = null, ARCH = [], ALL = [], BY_ID = {}, TOTAL = 0, N_ARCH = 0, COUNT = {}, LISTAS30 = 0, LISTAS_TOTAL = 0;
  var CACHE_LISTAS = {}; // deck id -> listas completas (baixadas ao abrir o deck)

  function build(data) {
    D = data;
    ARCH = data.arquetipos.map(function (a, i) {
      var decks = a.decks.map(function (d) {
        var tier = TIERS[d.tier] ? d.tier : "C";
        return { id: d.id, nome: d.nome, cores: sortColors(d.cores).length ? sortColors(d.cores) : ["C"], tier: tier, tag: d.tag, apelidos: d.apelidos || "", estilos: stylesOf(d.tag), arq: a.nome, arqIdx: i };
      });
      var freq = {};
      decks.forEach(function (d) { d.cores.forEach(function (c) { freq[c] = (freq[c] || 0) + 1; }); });
      var top = Object.keys(freq).sort(function (x, y) { return freq[y] - freq[x] || COLOR_ORDER.indexOf(x) - COLOR_ORDER.indexOf(y); }).slice(0, 3);
      top.sort(function (x, y) { return COLOR_ORDER.indexOf(x) - COLOR_ORDER.indexOf(y); });
      var stripe = top.length > 1 ? "linear-gradient(90deg," + top.map(function (c) { return COLOR_HEX[c]; }).join(",") + ")" : COLOR_HEX[top[0] || "C"];
      var best = Math.min.apply(null, decks.map(function (d) { return TIERS[d.tier].rank; }));
      return { nome: a.nome, idx: i, decks: decks, stripe: stripe, best: best };
    });
    ALL = []; BY_ID = {};
    ARCH.forEach(function (a) { a.decks.forEach(function (d) { ALL.push(d); BY_ID[d.id] = d; }); });
    TOTAL = ALL.length; N_ARCH = ARCH.length;
    // estatísticas por deck: listas (total e últimos 30 dias) e partidas
    var lim = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    var porNome = {}; ALL.forEach(function (d) { porNome[norm(d.nome)] = d; d.nListas = 0; d.n30 = 0; d.w = 0; d.np = 0; });
    // contagens de listas vêm prontas da planilha (o texto só é baixado ao abrir o deck)
    var LR = data.listasResumo || { porDeck: [], total: 0, d30: 0 };
    LISTAS30 = LR.d30; LISTAS_TOTAL = LR.total;
    LR.porDeck.forEach(function (r) {
      var d = BY_ID[String(r.deck_id)] || porNome[norm(r.deck)]; if (!d) return;
      d.nListas += r.total; d.n30 += r.d30;
    });
    data.partidas.forEach(function (p) { var d = porNome[norm(p.deck)]; if (!d) return; d.np++; if (p.resultado === "W") d.w++; });
    ALL.forEach(function (d) { d.meta = LISTAS30 ? d.n30 / LISTAS30 : 0; d.win = d.np ? d.w / d.np : -1; });
    COUNT = { "1": 0, "2": 0, "C": 0, "R": 0 };
    ALL.forEach(function (d) { COUNT[d.tier]++; });
  }
  function listasDe(d) {
    if (PD.temPlanilha) return CACHE_LISTAS[d.id] || null; // null = ainda não baixou
    return D.listas.filter(function (l) { return String(l.deck_id) === d.id || norm(l.deck) === norm(d.nome); }).sort(function (a, b) { return String(b.data).localeCompare(String(a.data)); });
  }
  function buscarListas(d) {
    PD.enviar({ action: "listasDeck", id: d.id, nome: d.nome }).then(function (r) {
      CACHE_LISTAS[d.id] = r.listas || [];
      if (state.deck === d.nome && !$("deckView").hidden) abrirDeck(d.id, true);
    }).catch(function (err) { var el = $("listas"); if (el) el.innerHTML = '<li class="hint">Não consegui carregar as listas: ' + esc(err.message) + "</li>"; });
  }
  function partidasDe(d) { return D.partidas.filter(function (p) { return norm(p.deck) === norm(d.nome); }); }
  function deckPorNome(nome) { var k = norm(nome); return ALL.find(function (d) { return norm(d.nome) === k; }); }

  /* ---------- estado (na URL) ---------- */
  var ORDEM_PADRAO = "tier-asc";
  var state = { q: "", estilo: "all", tier: "all", cores: [], ordem: ORDEM_PADRAO, arq: "", deck: "" };
  function readHash() {
    var h = new URLSearchParams(location.hash.replace(/^#/, ""));
    state.q = h.get("q") || ""; state.estilo = h.get("estilo") || "all"; state.tier = h.get("tier") || "all";
    state.cores = sortColors(h.get("cor") || ""); state.ordem = h.get("ordem") || ORDEM_PADRAO; state.arq = h.get("arq") || ""; state.deck = h.get("deck") || "";
  }
  function writeHash() {
    var h = new URLSearchParams();
    if (state.q) h.set("q", state.q);
    if (state.estilo !== "all") h.set("estilo", state.estilo);
    if (state.tier !== "all") h.set("tier", state.tier);
    if (state.cores.length) h.set("cor", state.cores.join(""));
    if (state.ordem !== ORDEM_PADRAO) h.set("ordem", state.ordem);
    if (state.arq) h.set("arq", state.arq);
    if (state.deck) h.set("deck", state.deck);
    var s = h.toString();
    history.replaceState(null, "", s ? "#" + s : location.pathname + location.search);
  }

  /* ---------- admin ---------- */
  var admin = false;
  function setAdmin(on) {
    admin = on;
    document.body.classList.toggle("admin", on);
    $("editBtn").textContent = on ? "✓ Sair da edição" : "✏️ Editar";
    renderAdminBar();
  }
  function renderAdminBar() {
    var bar = $("adminBar");
    if (!admin) { bar.hidden = true; return; }
    bar.hidden = false;
    if (!D.decksNaPlanilha) {
      bar.innerHTML = '<b>Modo edição.</b> A planilha ainda não tem os decks. Importe a lista atual (' + TOTAL + ' decks) para começar a editar pelo site. <button class="fbtn" type="button" id="importBtn">Importar decks</button>';
    } else {
      var np = (D.pendentes || []).reduce(function (a, p) { return a + p.qtd; }, 0);
      var dif = difListaRevisada();
      bar.innerHTML = '<b>Modo edição.</b> Toque em um deck para mudar tier, estilo, cores, arquétipo ou apelidos. <button class="fbtn" type="button" id="newDeckBtn">+ Novo deck</button>' +
        (dif.total ? '<button class="fbtn pend" type="button" id="revBtn" title="' + esc(dif.resumo) + '">📋 Aplicar lista revisada (' + dif.total + " mudanças)</button>" : "") +
        '<button class="fbtn" type="button" id="syncBtn">↻ Buscar no mtgtop8</button>' +
        '<button class="fbtn" type="button" id="reprocBtn">⟲ Reprocessar 30 dias</button>' +
        (np ? '<button class="fbtn pend" type="button" id="pendBtn">⚠ ' + plural(np, "lista pendente", "listas pendentes") + "</button>" : "") +
        '<span class="hint synclog">' + (D.sync ? "Última busca: " + esc(D.sync) : "Busca automática ainda não rodou") + "</span>";
    }
  }

  /* ---------- seções ---------- */
  function pct(x) { return Math.round(x * 100) + "%"; }

  function renderHero() {
    $("updated").innerHTML = "Atualizado em <strong>" + fmtDate(D.atualizado) + "</strong>";
    $("lead").innerHTML = "<strong>" + TOTAL + " decks</strong> em <strong>" + N_ARCH + " arquétipos</strong>, com o metagame dos últimos 30 dias e o desempenho nas partidas do grupo. Toque em um deck para ver as listas.";
    var wTot = 0, nTot = D.partidas.length;
    D.partidas.forEach(function (p) { if (p.resultado === "W") wTot++; });
    var kpis = [
      [TOTAL, "decks", ""], [N_ARCH, "arquétipos", ""], [COUNT["1"], "no Tier 1", "1"],
      [LISTAS30, "listas em 30 dias", ""], [LISTAS_TOTAL, "listas no total", ""], [nTot, "partidas registradas", ""]
    ];
    $("kpiRow").innerHTML = kpis.map(function (k) {
      return k[2] ? '<button type="button" class="kpi2" data-tier="' + k[2] + '"><b>' + k[0] + "</b><span>" + k[1] + "</span></button>" : '<div class="kpi2"><b>' + k[0] + "</b><span>" + k[1] + "</span></div>";
    }).join("");
  }

  // barra horizontal: rótulo | trilha | valor (texto sempre na cor de texto)
  function barra(o) {
    return '<button type="button" class="hbar" ' + (o.attr || "") + ' data-tip="' + esc(o.tip) + '"><span class="hl">' + o.label + '</span><span class="ht">' + o.trilha + '</span><span class="hv">' + o.valor + "</span></button>";
  }

  function renderMeta() {
    var rows = ALL.filter(function (d) { return d.n30; }).sort(function (a, b) { return b.n30 - a.n30 || a.nome.localeCompare(b.nome); });
    if (!rows.length) { $("chMeta").innerHTML = '<p class="vazio">Ainda não há listas dos últimos 30 dias. Elas chegam pela busca automática do mtgtop8.</p>'; return; }
    var max = rows[0].n30, top = rows.slice(0, 10), resto = rows.slice(10).reduce(function (s, d) { return s + d.n30; }, 0);
    var html = top.map(function (d) {
      return barra({ attr: 'data-id="' + esc(d.id) + '"', label: esc(d.nome), tip: d.nome + ": " + d.n30 + " de " + LISTAS30 + " listas (" + pct(d.meta) + ")",
        trilha: '<i style="width:' + (d.n30 / max * 100) + '%"></i>', valor: "<b>" + pct(d.meta) + "</b><small>" + d.n30 + "</small>" });
    }).join("");
    if (resto) html += barra({ attr: 'disabled', label: "Outros (" + (rows.length - 10) + ")", tip: "Outros decks: " + resto + " listas", trilha: '<i class="outros" style="width:' + Math.min(100, resto / max * 100) + '%"></i>', valor: "<b>" + pct(resto / LISTAS30) + "</b><small>" + resto + "</small>" });
    $("chMeta").innerHTML = html;
  }

  function renderWin() {
    var rows = ALL.filter(function (d) { return d.np >= 3; }).sort(function (a, b) { return b.win - a.win || b.np - a.np; });
    if (!rows.length) { $("chWin").innerHTML = '<p class="vazio">Registre partidas (ou encerre um torneio) para ver o desempenho — cada deck aparece a partir de 3 partidas.</p>'; return; }
    $("chWin").innerHTML = '<div class="ref50" aria-hidden="true"></div>' + rows.slice(0, 12).map(function (d) {
      return barra({ attr: 'data-id="' + esc(d.id) + '"', label: esc(d.nome), tip: d.nome + ": " + d.w + " vitórias em " + d.np + " partidas (" + pct(d.win) + ")",
        trilha: '<i class="' + (d.win >= 0.5 ? "acima" : "abaixo") + '" style="width:' + (d.win * 100) + '%"></i><em class="meio"></em>', valor: "<b>" + pct(d.win) + "</b><small>" + d.np + " p.</small>" });
    }).join("");
  }

  function renderTiers() {
    var seg = TIER_ORDER.map(function (t) {
      return COUNT[t] ? '<button type="button" class="tseg t' + t + '" data-tier="' + t + '" style="flex:' + COUNT[t] + '" data-tip="' + TIERS[t].label + ": " + COUNT[t] + ' decks"><b>' + COUNT[t] + "</b></button>" : "";
    }).join("");
    $("chTier").innerHTML = '<div class="tstack" role="img" aria-label="' + TIER_ORDER.map(function (t) { return TIERS[t].label + " " + COUNT[t]; }).join(", ") + '">' + seg + "</div>" +
      '<div class="tleg">' + TIER_ORDER.map(function (t) { return '<span><i class="sw t' + t + '"></i>' + TIERS[t].label + "</span>"; }).join("") + "</div>";
    var cores = {}; "WUBRGCX".split("").forEach(function (c) { cores[c] = 0; });
    ALL.forEach(function (d) { d.cores.forEach(function (c) { cores[c]++; }); });
    var max = Math.max.apply(null, Object.keys(cores).map(function (k) { return cores[k]; })) || 1;
    $("chCor").innerHTML = "WUBRGC".split("").map(function (c) {
      return '<button type="button" class="mbar" data-cor="' + c + '" data-tip="' + COLOR_NAME[c] + ": " + cores[c] + ' decks usam essa cor"><span class="mt"><i style="height:' + (cores[c] / max * 100) + "%;background:" + COLOR_HEX[c] + '"></i></span><b>' + cores[c] + "</b>" + dotHTML(c) + "</button>";
    }).join("");
  }

  var arqTodos = false;
  function renderChart() {
    var sorted = ARCH.slice().sort(function (a, b) { return b.decks.length - a.decks.length || a.nome.localeCompare(b.nome, "pt-BR"); });
    var max = sorted.length ? sorted[0].decks.length : 1;
    var lista = arqTodos ? sorted : sorted.slice(0, 10);
    $("chart").innerHTML = lista.map(function (a) {
      return barra({ attr: 'data-arq="' + esc(a.nome) + '"' + (state.arq === a.nome ? ' aria-pressed="true"' : ""), label: esc(a.nome), tip: a.nome + ": " + plural(a.decks.length, "deck", "decks"),
        trilha: '<i class="arq" style="width:' + (a.decks.length / max * 100) + '%"></i>', valor: "<b>" + a.decks.length + "</b>" });
    }).join("");
    $("arqMais").hidden = sorted.length <= 10;
    $("arqMais").textContent = arqTodos ? "Mostrar só os 10 maiores" : "Ver todos os " + sorted.length + " arquétipos";
  }

  function renderButtons() {
    $("styleBtns").innerHTML = [{ key: "all", label: "Todos" }].concat(STYLES).map(function (s) { return '<button type="button" class="fbtn" data-estilo="' + s.key + '">' + s.label + "</button>"; }).join("");
    $("tierBtns").innerHTML = ["all"].concat(TIER_ORDER).map(function (t) { return '<button type="button" class="fbtn" data-tier="' + t + '">' + (t === "all" ? "Todos" : TIERS[t].label) + "</button>"; }).join("");
    $("colorBtns").innerHTML = "WUBRGCX".split("").map(function (c) { return '<button type="button" class="fbtn color" data-cor="' + c + '" aria-label="' + COLOR_NAME[c] + '" title="' + COLOR_NAME[c] + '">' + dotHTML(c) + "</button>"; }).join("");
  }

  function renderChangelog() {
    var porData = {};
    D.historico.forEach(function (h) { (porData[h.data] = porData[h.data] || []).push(h.texto); });
    var datas = Object.keys(porData).sort().reverse().slice(0, 8);
    $("changelog").innerHTML = datas.length ? datas.map(function (d) {
      return '<article class="log"><time datetime="' + esc(d) + '">' + fmtDate(d) + "</time><ul>" + porData[d].slice().reverse().map(function (i) { return "<li>" + esc(i) + "</li>"; }).join("") + "</ul></article>";
    }).join("") : '<p class="chart-note">Sem mudanças registradas.</p>';
  }

  function matches(d) {
    if (state.arq && d.arq !== state.arq) return false;
    if (state.estilo !== "all" && d.estilos.indexOf(state.estilo) === -1) return false;
    if (state.tier !== "all" && d.tier !== state.tier) return false;
    for (var i = 0; i < state.cores.length; i++) if (d.cores.indexOf(state.cores[i]) === -1) return false;
    return true;
  }

  var CHAVES = {
    nome: function (d) { return d.nome.toLowerCase(); },
    arq: function (d) { return d.arq.toLowerCase(); },
    tier: function (d) { return TIERS[d.tier].rank; },
    estilo: function (d) { return String(d.tag).toLowerCase(); },
    listas: function (d) { return d.nListas; },
    meta: function (d) { return d.meta; },
    win: function (d) { return d.win; }
  };

  function render() {
    var term = norm(state.q);
    var p = state.ordem.split("-"), chave = CHAVES[p[0]] ? p[0] : "tier", dir = p[1] === "desc" ? -1 : 1;
    var rows = ALL.filter(function (d) { return matches(d) && (!term || norm(d.nome).indexOf(term) > -1 || norm(d.arq).indexOf(term) > -1); });
    rows.sort(function (a, b) {
      var x = CHAVES[chave](a), y = CHAVES[chave](b);
      if (x < y) return -dir; if (x > y) return dir;
      return TIERS[a.tier].rank - TIERS[b.tier].rank || b.meta - a.meta || a.nome.localeCompare(b.nome);
    });
    $("tbody").innerHTML = rows.map(function (d) {
      var winTxt = d.np ? '<b class="' + (d.win >= 0.5 ? "wpos" : "wneg") + '">' + pct(d.win) + "</b><small>" + d.np + "</small>" : '<span class="nd">—</span>';
      return '<tr data-id="' + esc(d.id) + '" tabindex="0"><td class="c-deck"><b>' + highlight(d.nome, term && norm(d.nome).indexOf(term) > -1 ? term : "") + '</b><small class="m-arq">' + esc(d.arq) + " • " + esc(d.tag) + "</small></td>" +
        '<td class="c-arq">' + highlight(d.arq, term && norm(d.arq).indexOf(term) > -1 ? term : "") + "</td><td>" + badgeHTML(d.tier) + '</td><td class="c-cor"><span class="pips">' + d.cores.map(dotHTML).join("") + '</span></td><td class="c-est">' + esc(d.tag) + "</td>" +
        '<td class="num">' + (d.nListas || '<span class="nd">0</span>') + '</td><td class="num">' + (d.n30 ? "<b>" + pct(d.meta) + "</b>" : '<span class="nd">—</span>') + '</td><td class="num">' + winTxt + "</td></tr>";
    }).join("");
    $("empty").classList.toggle("show", rows.length === 0);
    $("resultCount").textContent = plural(rows.length, "deck", "decks");
    document.querySelectorAll("#dtable th[data-sort]").forEach(function (th) {
      var on = th.dataset.sort === chave;
      th.setAttribute("aria-sort", on ? (dir === 1 ? "ascending" : "descending") : "none");
    });
  }

  function renderArqSel() {
    var nomes = ARCH.map(function (a) { return a; }).sort(function (a, b) { return a.nome.localeCompare(b.nome, "pt-BR"); });
    $("arqSel").innerHTML = '<option value="">Todos os arquétipos (' + ARCH.length + ")</option>" + nomes.map(function (a) { return '<option value="' + esc(a.nome) + '">' + esc(a.nome) + " (" + a.decks.length + ")</option>"; }).join("");
  }
  function syncControls() {
    if ($("q").value !== state.q) $("q").value = state.q;
    if ($("arqSel").value !== state.arq) $("arqSel").value = state.arq;
    document.querySelectorAll("#styleBtns button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.estilo === state.estilo)); });
    document.querySelectorAll("#tierBtns button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.tier === state.tier)); });
    document.querySelectorAll("#colorBtns button").forEach(function (b) { b.setAttribute("aria-pressed", String(state.cores.indexOf(b.dataset.cor) > -1)); });
    document.querySelectorAll("#chart [data-arq]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.arq === state.arq)); });
    $("clear").hidden = !(state.q || state.estilo !== "all" || state.tier !== "all" || state.cores.length || state.arq);
  }

  function renderAll() { renderArqSel(); renderHero(); renderMeta(); renderWin(); renderTiers(); renderChart(); renderChangelog(); renderAdminBar(); syncControls(); render(); }
  function setState(patch) { for (var k in patch) state[k] = patch[k]; writeHash(); syncControls(); render(); }
  function scrollToGrid() { $("explorar").scrollIntoView({ behavior: "smooth", block: "start" }); }

  function recarregar() {
    CACHE_LISTAS = {};
    var naPagina = state.deck && !$("deckView").hidden;
    return PD.carregar().then(function (data) {
      build(data); renderAll();
      if (naPagina) { var dd = deckPorNome(state.deck); if (dd) abrirDeck(dd.id, true); }
    });
  }

  /* ---------- janela (modal) ---------- */
  var lastFocus = null;
  function abrirModal(html, label) {
    lastFocus = document.activeElement;
    $("modalBox").onclick = null;
    $("modalBox").innerHTML = html;
    $("modalBox").setAttribute("aria-label", label || "");
    $("overlay").hidden = false;
    document.body.style.overflow = "hidden";
    var f = $("modalBox").querySelector(".mclose"); if (f) f.focus();
  }
  function fecharModal() {
    if ($("overlay").hidden) return;
    $("overlay").hidden = true;
    document.body.style.overflow = "";
    if (lastFocus && lastFocus.isConnected) lastFocus.focus();
  }

  function formDeckHTML(d) {
    var arqs = ARCH.map(function (a) { return a.nome; });
    var tags = TAGS_PADRAO.slice(); ALL.forEach(function (x) { if (x.tag && tags.indexOf(x.tag) === -1) tags.push(x.tag); });
    var cores = d ? d.cores : [];
    var tier = d ? d.tier : "C";
    return '<form class="mform" id="deckForm">' +
      '<div class="field"><label for="dNome">Nome do deck</label><input id="dNome" required maxlength="50" value="' + esc(d ? d.nome : "") + '"></div>' +
      '<div class="field"><label for="dArq">Arquétipo</label><input id="dArq" required maxlength="50" list="arqList" value="' + esc(d ? d.arq : "") + '"><datalist id="arqList">' + arqs.map(function (a) { return '<option value="' + esc(a) + '">'; }).join("") + "</datalist></div>" +
      '<div class="field"><span class="lbl">Tier</span><div class="seg seg4" id="dTier">' + TIER_ORDER.map(function (t) { return '<button type="button" data-t="' + t + '" aria-pressed="' + (t === tier) + '">' + TIERS[t].label + "</button>"; }).join("") + "</div></div>" +
      '<div class="field"><label for="dTag">Estilo (TAG)</label><select id="dTag">' + tags.map(function (t) { return "<option" + (d && d.tag === t ? " selected" : "") + ">" + esc(t) + "</option>"; }).join("") + "</select></div>" +
      '<div class="field"><span class="lbl">Cores</span><div class="colorpick" id="dCores">' + "WUBRGCX".split("").map(function (c) { return '<button type="button" class="fbtn color" data-c="' + c + '" aria-pressed="' + (cores.indexOf(c) > -1) + '" title="' + COLOR_NAME[c] + '">' + dotHTML(c) + "</button>"; }).join("") + "</div></div>" +
      '<div class="field wide"><label for="dApel">Nomes no mtgtop8 (apelidos, separados por vírgula)</label><input id="dApel" maxlength="300" value="' + esc(d ? d.apelidos : "") + '" placeholder="Ex.: Mono-Blue Terror, Blue Terror"></div>' +
      '<div class="actions"><button class="btn" type="submit">' + (d ? "Salvar alterações" : "Criar deck") + "</button>" + (d ? '<button class="fbtn ghost danger" type="button" id="dDel">Excluir deck</button>' : "") + '<span class="hint" id="dMsg" role="status"></span></div>' +
      "</form>";
  }

  function listaHTML(l) {
    var u = window.Auth && Auth.usuario();
    var podeApagar = (Auth.admin && Auth.admin()) || (u && String(l.usuario_id || "") === u.id) || PD.chaveDe(l.id);
    var meta = [esc(l.jogador), fmtDate(l.data)].join(" • ") + (/^mtgtop8~/.test(l.origem || "") ? ' • <span class="orig est" title="Classificação estimada: ' + l.origem.split("~")[1] + '% das cartas iguais à lista mais parecida">mtgtop8 · ' + l.origem.split("~")[1] + "%</span>" : l.origem === "mtgtop8" ? ' • <span class="orig">mtgtop8</span>' : "");
    return '<li class="lista"><div class="lhead"><div><b>' + esc(l.titulo || "Lista") + '</b><span class="meta">' + meta + '</span></div><div class="lact">' +
      (l.lista ? '<button type="button" class="del ver" data-ver="' + esc(l.id) + '">Ver</button><button type="button" class="del" data-copy="' + esc(l.id) + '">Copiar</button>' : "") +
      (l.link ? '<a class="del" href="' + esc(l.link) + '" target="_blank" rel="noopener">Link ↗</a>' : "") +
      (podeApagar ? '<button type="button" class="del" data-dellista="' + esc(l.id) + '">Apagar</button>' : "") +
      "</div></div>" + (l.lista ? listaCorpo(l.lista) : "") +
      (admin ? '<div class="saverow mv"><select data-mvsel="' + esc(l.id) + '"><option value="" selected disabled>Mover para outro deck…</option>' + ARCH.map(function (a) { return '<optgroup label="' + esc(a.nome) + '">' + a.decks.map(function (d) { return '<option value="' + esc(d.id) + '">' + esc(d.nome) + "</option>"; }).join("") + "</optgroup>"; }).join("") + '</select><button type="button" class="fbtn" data-mv="' + esc(l.id) + '">Mover</button>' + (/^mtgtop8~/.test(l.origem || "") ? '<button type="button" class="fbtn" data-ok="' + esc(l.id) + '">✓ Está certo</button>' : "") + "</div>" : "") + "</li>";
  }

  function listaCorpo(txt) {
    var p = parseDeck(txt);
    if (!p.main.length && !p.side.length) return "<details><summary>Ver lista</summary><pre>" + esc(txt) + "</pre></details>";
    var resumo = p.nMain + " cartas" + (p.nSide ? " + " + p.nSide + " no sideboard" : "");
    return "<details><summary>Ver lista (" + resumo + ")</summary>" + decklistHTML(p) + "</details>";
  }

  /* ---------- página do deck ---------- */
  var VISTA = null; // lista em exibição na página: { tipo: "ref" | "lista", id, p (parse), meta }
  function refDe(d) { return (window.DECKLISTS || {})[d.nome] || null; }

  function boardHTML(titulo, cards) {
    var total = cards.reduce(function (a, c) { return a + c[0]; }, 0);
    return '<section class="board"><h3>' + titulo + ' <span class="n">' + total + " cartas</span></h3><ul class=\"clist\">" + cards.map(function (c) {
      return '<li><button type="button" class="crow" data-card="' + esc(c[1]) + '"><span class="cqty">' + c[0] + '×</span><span class="cname">' + esc(c[1]) + "</span></button></li>";
    }).join("") + "</ul></section>";
  }

  function vistaHTML(d) {
    if (!VISTA) {
      return '<div class="dv-warn">Ainda não há lista para mostrar deste deck. Envie uma abaixo ou aguarde a busca do mtgtop8.</div>';
    }
    var m = VISTA.meta, fonte;
    if (VISTA.tipo === "ref") fonte = 'Lista de referência do <a href="' + esc(m.url) + '" target="_blank" rel="noopener">mtgdecks</a> — ' + fmtDate(m.data) + (m.origem ? " • " + esc(m.origem) : "") + ".";
    else fonte = "<b>" + esc(m.titulo || "Lista") + "</b> — " + esc(m.jogador) + " • " + fmtDate(m.data) + (m.link ? ' • <a href="' + esc(m.link) + '" target="_blank" rel="noopener">fonte ↗</a>' : "");
    return '<p class="dv-source">' + fonte + "</p>" +
      '<div class="dv-actions"><button type="button" class="copybtn" id="copyBtn">Copiar decklist em texto</button>' +
      (VISTA.tipo !== "ref" && refDe(d) ? '<button type="button" class="fbtn ghost" id="verRef">Ver a lista de referência</button>' : "") + "</div>" +
      '<div class="dv-layout"><div class="dv-cols">' + boardHTML("Mainboard", VISTA.p.main) + (VISTA.p.side.length ? boardHTML("Sideboard", VISTA.p.side) : "") + "</div>" +
      '<aside class="preview" id="preview" aria-live="polite"><p class="pv-empty">Passe o mouse ou toque em uma carta para ver aqui a imagem, o custo de mana, o tipo e o texto dela (Scryfall).</p></aside></div>';
  }

  function abrirDeck(id, atualizar) {
    var d = BY_ID[id];
    if (!d) return;
    if (state.deck !== d.nome) { state.deck = d.nome; writeHash(); }
    if (!atualizar) {
      var r = refDe(d);
      VISTA = r ? { tipo: "ref", p: Decklist.fromArrays(r.main, r.side), meta: r } : null;
    }
    var listas = listasDe(d);
    if (listas === null) buscarListas(d);
    var carregando = listas === null;
    listas = listas || [];
    if (!VISTA && listas.length) { var l0 = listas.find(function (l) { return l.lista; }); if (l0) VISTA = { tipo: "lista", id: l0.id, p: parseDeck(l0.lista), meta: l0 }; }
    var parts = partidasDe(d);
    var W = 0, L = 0, E = 0; parts.forEach(function (p) { if (p.resultado === "W") W++; else if (p.resultado === "L") L++; else E++; });
    var stats = parts.length
      ? '<b>' + Math.round(W / parts.length * 100) + "%</b> de vitória em " + plural(parts.length, "partida registrada", "partidas registradas") + " (" + W + "-" + L + "-" + E + ') • <a href="partidas.html">matchups →</a>'
      : 'Nenhuma partida registrada com este deck • <a href="partidas.html">registrar →</a>';
    var aviso = (window.DECK_AVISOS || {})[d.nome];
    var html = '<button type="button" class="backbtn" id="backBtn">← Voltar aos decks</button>' +
      '<div class="dv-head"><span class="num">' + esc(d.arq) + "</span><h2>" + esc(d.nome) + "</h2>" +
      '<div class="dv-meta">' + badgeHTML(d.tier) + "<span><strong>Estilo:</strong> " + esc(d.tag) + '</span><span class="pips">' + d.cores.map(dotHTML).join("") + "</span>" +
      "<span>" + (d.nListas ? plural(d.nListas, "lista salva", "listas salvas") : "sem listas salvas") + (d.n30 ? " • " + pct(d.meta) + " do meta em 30 dias" : "") + "</span></div>" +
      '<p class="dv-stats">' + stats + "</p></div>" +
      (aviso && VISTA && VISTA.tipo === "ref" ? '<div class="dv-warn" role="note">' + aviso + "</div>" : "") +
      '<div id="vista">' + vistaHTML(d) + "</div>" +
      '<section class="panel" style="margin-top:16px"><header><h2>Listas usadas <span>' + (carregando ? d.nListas : listas.length) + '</span></h2><p>Toque em "Ver" para abrir a lista acima, com a prévia das cartas</p></header>' +
      '<ul class="listas" id="listas">' + (carregando ? '<li class="hint">Carregando listas…</li>' : listas.length ? listas.slice(0, 10).map(listaHTML).join("") + (listas.length > 10 ? '<li><button type="button" class="fbtn ghost" id="maisListas">Ver todas as ' + listas.length + " listas</button></li>" : "") : '<li class="hint">Ninguém salvou lista deste deck ainda.</li>') + "</ul>" +
      '<details class="addl" style="margin-top:14px"><summary><h3>+ Enviar uma lista</h3></summary>' +
      '<form class="mform" id="listaForm">' +
      '<div class="field"><label for="lJog">Jogador</label><input id="lJog" required maxlength="40" value="' + esc((Auth.usuario() && Auth.usuario().nick) || PD.nick() || "") + '" placeholder="Quem jogou a lista"></div>' +
      '<div class="field"><label for="lTit">Título / evento</label><input id="lTit" maxlength="80" placeholder="Ex.: Liga 5-0, Challenge Top 8"></div>' +
      '<div class="field"><label for="lData">Data</label><input id="lData" type="date" value="' + hoje() + '"></div>' +
      '<div class="field wide"><label for="lTxt">Lista — cole o arquivo do mtgtop8 ou do MTGO</label><textarea id="lTxt" rows="9" maxlength="12000" placeholder="// NAME : Grixis Affinity&#10;// CREATOR : SeuNick&#10;4 [MR] Thoughtcast&#10;…&#10;SB:  4 [IA] Hydroblast"></textarea>' +
      '<div class="lfile"><label class="fbtn ghost" for="lArq">📄 Abrir arquivo</label><input id="lArq" type="file" accept=".txt,.dek,.mwDeck,.dec,text/plain" hidden><span class="hint" id="lPrev"></span></div></div>' +
      '<div class="field wide"><label for="lLink">Link (opcional)</label><input id="lLink" type="url" maxlength="300" placeholder="https://moxfield.com/decks/…"></div>' +
      '<div class="actions"><button class="btn" type="submit">Enviar lista</button><span class="hint" id="lMsg" role="status"></span></div>' +
      "</form></details></section>" +
      (admin ? '<section class="panel" style="margin-top:16px"><header><h2>Classificação <span>modo edição</span></h2></header>' + (D.decksNaPlanilha ? formDeckHTML(d) : '<p class="hint">Importe os decks para a planilha (barra de edição) antes de editar.</p>') + "</section>" : "");
    var y = scrollY;
    $("deckView").innerHTML = html;
    mostrarPagina(true);
    if (!atualizar) scrollTo(0, 0); else scrollTo(0, y);
    $("backBtn").addEventListener("click", function () { setState({ deck: "" }); mostrarPagina(false); });
    ligarVista(d);
    ligarDeckForm(d);
    ligarListas(d);
  }

  function ligarVista(d) {
    var box = $("vista");
    var cb = $("copyBtn");
    if (cb) cb.addEventListener("click", function () {
      var txt = Decklist.texto(VISTA.p);
      (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(function () { toast("Decklist copiada!"); }, function () { toast("Não consegui copiar"); });
    });
    var vr = $("verRef");
    if (vr) vr.addEventListener("click", function () { var r = refDe(d); VISTA = { tipo: "ref", p: Decklist.fromArrays(r.main, r.side), meta: r }; box.innerHTML = vistaHTML(d); ligarVista(d); });
    box.querySelectorAll(".crow").forEach(function (b) {
      b.addEventListener("click", function () { mostrarCarta(b.dataset.card, b, true); });
    });
    if (matchMedia("(hover:hover) and (pointer:fine)").matches) {
      var t = null;
      box.querySelectorAll(".crow").forEach(function (b) {
        b.addEventListener("mouseenter", function () { clearTimeout(t); t = setTimeout(function () { mostrarCarta(b.dataset.card, b, false); }, 200); });
        b.addEventListener("mouseleave", function () { clearTimeout(t); });
      });
    }
  }

  /* prévia da carta (Scryfall: imagem, custo, tipo, texto, P/T) */
  var SF = {}, sfFila = [], sfOcupado = false, cartaAtual = null;
  function scryfall(nome, cb) {
    if (Object.prototype.hasOwnProperty.call(SF, nome)) { cb(SF[nome]); return; }
    sfFila.push({ n: nome, cb: cb }); bombear();
  }
  function bombear() {
    if (sfOcupado || !sfFila.length) return;
    sfOcupado = true;
    var j = sfFila.shift();
    fetch("https://api.scryfall.com/cards/named?exact=" + encodeURIComponent(j.n.split(" // ")[0]))
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (c) {
        if (!c || c.object !== "card") return null;
        return Decklist.arteAntiga(j.n).then(function (a) { if (a) c.arte = a; return c; });
      })
      .then(function (c) { SF[j.n] = c || null; j.cb(SF[j.n]); })
      .catch(function () { SF[j.n] = null; j.cb(null); })
      .then(function () { setTimeout(function () { sfOcupado = false; bombear(); }, 120); });
  }
  function mostrarCarta(nome, el, rolar) {
    cartaAtual = nome;
    document.querySelectorAll(".crow.sel").forEach(function (b) { b.classList.remove("sel"); });
    if (el) el.classList.add("sel");
    var pv = $("preview"); if (!pv) return;
    pv.innerHTML = '<p class="pv-status">Buscando “' + esc(nome) + "” no Scryfall…</p>";
    if (rolar && innerWidth < 900) pv.scrollIntoView({ behavior: "smooth", block: "nearest" });
    scryfall(nome, function (c) {
      if (cartaAtual !== nome) return;
      if (!c) { pv.innerHTML = '<h3 class="pv-name">' + esc(nome) + '</h3><p class="pv-status">Carta não encontrada no Scryfall (ou a rede falhou).</p>'; return; }
      var f = c.card_faces || null, img = c.arte ? c.arte.img : ((c.image_uris && c.image_uris.normal) || (f && f[0].image_uris && f[0].image_uris.normal) || "");
      var txt = c.oracle_text || (f ? f.map(function (x) { return x.oracle_text || ""; }).filter(Boolean).join("\n—\n") : "");
      var custo = c.mana_cost || (f ? f[0].mana_cost : "");
      pv.innerHTML = (img ? '<img class="pv-img" src="' + esc(img) + '" alt="Carta ' + esc(c.name) + '" loading="lazy">' : "") +
        '<h3 class="pv-name">' + esc(c.name) + "</h3>" + (custo ? "<div>" + Decklist.manaHTML(custo) + "</div>" : "") +
        (c.type_line ? '<div class="pv-type">' + esc(c.type_line) + "</div>" : "") + (txt ? '<div class="pv-text">' + esc(txt) + "</div>" : "") +
        (c.power !== undefined && c.toughness !== undefined ? '<div class="pv-pt">' + esc(c.power) + "/" + esc(c.toughness) + "</div>" : "") +
        (c.arte && c.arte.set ? '<div class="pv-set">Arte original: ' + esc(c.arte.set) + (c.arte.ano ? " (" + esc(c.arte.ano) + ")" : "") + "</div>" : "") +
        (c.scryfall_uri ? '<a class="pv-link" href="' + esc((c.arte && c.arte.u) || c.scryfall_uri) + '" target="_blank" rel="noopener">Ver no Scryfall ↗</a>' : "");
    });
  }

  var scrollHome = 0;
  function mostrarPagina(deck) {
    var noDeck = !$("deckView").hidden;
    if (deck && !noDeck) scrollHome = scrollY;
    document.body.classList.toggle("deckpage", deck);
    $("homeMain").hidden = deck;
    $("deckView").hidden = !deck;
    if (!deck && noDeck) { $("deckView").innerHTML = ""; scrollTo(0, scrollHome); }
  }

  function abrirNovoDeck() {
    var html = '<div class="mtop" style="--stripe:var(--accent)"><button type="button" class="mclose" aria-label="Fechar">✕</button><span class="num">Modo edição</span><h2>Novo deck</h2></div><div class="mbody"><section class="msec">' + formDeckHTML(null) + "</section></div>";
    abrirModal(html, "Novo deck");
    ligarDeckForm(null);
  }

  function ligarDeckForm(d) {
    var f = $("deckForm"); if (!f) return;
    $("dTier").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; this.querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); }); });
    $("dCores").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true")); });
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var tierBtn = $("dTier").querySelector('[aria-pressed="true"]');
      var cores = Array.prototype.map.call($("dCores").querySelectorAll('[aria-pressed="true"]'), function (b) { return b.dataset.c; }).join("");
      var deck = { id: d ? d.id : "", deck: $("dNome").value.trim(), arquetipo: $("dArq").value.trim(), tier: tierBtn ? tierBtn.dataset.t : "C", tag: $("dTag").value, cores: cores || "C", apelidos: $("dApel").value.trim() };
      if (!d && deckPorNome(deck.deck)) { $("dMsg").textContent = "Já existe um deck com esse nome."; return; }
      var btn = f.querySelector(".btn"); btn.disabled = true; $("dMsg").textContent = "Salvando…";
      PD.enviar({ action: "saveDeck", senha: PD.senha(), deck: deck }).then(function () {
        toast(d ? "Deck atualizado!" : "Deck criado!");
        fecharModal();
        return recarregar();
      }).catch(function (err) { $("dMsg").textContent = err.message; btn.disabled = false; });
    });
    var del = $("dDel");
    if (del) del.addEventListener("click", function () {
      if (!armar(del, "Toque de novo para excluir")) return;
      del.disabled = true;
      PD.enviar({ action: "deleteDeck", senha: PD.senha(), id: d.id }).then(function () {
        toast("Deck excluído"); fecharModal(); state.deck = ""; writeHash(); mostrarPagina(false); return recarregar();
      }).catch(function (err) { $("dMsg").textContent = err.message; del.disabled = false; });
    });
  }

  function ligarListas(d) {
    $("listas").addEventListener("click", function (e) {
      if (e.target.id === "maisListas") { $("listas").innerHTML = listasDe(d).map(listaHTML).join(""); return; }
      var ver = e.target.closest("[data-ver]");
      if (ver) {
        var lv = (listasDe(d) || []).find(function (i) { return String(i.id) === ver.dataset.ver; });
        if (lv) { VISTA = { tipo: "lista", id: lv.id, p: parseDeck(lv.lista), meta: lv }; $("vista").innerHTML = vistaHTML(d); ligarVista(d); $("vista").scrollIntoView({ behavior: "smooth", block: "start" }); }
        return;
      }
      var mv = e.target.closest("[data-mv]"), ok = e.target.closest("[data-ok]");
      if (mv || ok) {
        var lid = (mv || ok).dataset.mv || ok.dataset.ok;
        var destino = mv ? $("listas").querySelector('[data-mvsel="' + lid + '"]').value : d.id;
        if (!destino) { toast("Escolha o deck"); return; }
        (mv || ok).disabled = true;
        PD.enviar({ action: "moverLista", senha: PD.senha(), id: lid, deckId: destino }).then(function (r) {
          toast(mv ? "Lista movida para " + r.deck : "Classificação confirmada");
          return recarregar().then(function () { abrirDeck(d.id, true); });
        }).catch(function (err) { toast("Erro: " + err.message); (mv || ok).disabled = false; });
        return;
      }
      var c = e.target.closest("[data-copy]"), x = e.target.closest("[data-dellista]");
      if (c) {
        var l = (listasDe(d) || []).find(function (i) { return String(i.id) === c.dataset.copy; });
        if (l && navigator.clipboard) navigator.clipboard.writeText((function () { var p = parseDeck(l.lista); return p.main.length ? deckTexto(p) : l.lista; })()).then(function () { toast("Lista copiada!"); }, function () { toast("Não consegui copiar"); });
      }
      if (x) {
        if (!armar(x)) return;
        var id = x.dataset.dellista;
        PD.enviar({ action: "deleteLista", id: id, chave: PD.chaveDe(id) }).then(function () {
          PD.esquecer(id); toast("Lista apagada");
          return recarregar().then(function () { abrirDeck(d.id, true); });
        }).catch(function (err) { toast("Erro: " + err.message); });
      }
    });
    function preview() {
      var txt = $("lTxt").value, p = parseDeck(txt);
      if (!txt.trim()) { $("lPrev").textContent = ""; return p; }
      $("lPrev").textContent = p.main.length
        ? "✓ Reconhecido: " + p.nMain + " no main" + (p.nSide ? " + " + p.nSide + " no sideboard" : "") + (p.nMain !== 60 ? " (atenção: main com " + p.nMain + ")" : "")
        : "Não reconheci cartas — use uma carta por linha, ex.: 4 Counterspell";
      if (!$("lTit").value.trim() && (p.nome || p.criador)) $("lTit").value = [p.nome, p.criador ? "por " + p.criador : ""].filter(Boolean).join(" ");
      return p;
    }
    $("lTxt").addEventListener("input", preview);
    $("lArq").addEventListener("change", function () {
      var f = this.files && this.files[0]; if (!f) return;
      var r = new FileReader();
      r.onload = function () { $("lTxt").value = String(r.result); preview(); };
      r.readAsText(f);
    });
    $("listaForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var p = preview();
      var texto = p.main.length ? deckTexto(p) : $("lTxt").value.trim();
      var lista = { deck_id: d.id, deck: d.nome, jogador: $("lJog").value.trim(), titulo: $("lTit").value.trim(), data: $("lData").value || hoje(), lista: texto, link: $("lLink").value.trim() };
      if (!lista.lista && !lista.link) { $("lMsg").textContent = "Cole a lista ou um link."; return; }
      var btn = this.querySelector(".btn");
      var chave = PD.novaChave();
      (PD.temPlanilha ? Auth.exigir("Entre para enviar listas") : Promise.resolve()).then(function () {
        btn.disabled = true; $("lMsg").textContent = "Enviando…";
        return PD.enviar({ action: "addLista", lista: lista, chave: chave });
      }).then(function (r) {
        if (r && r.id) PD.guardarChave(r.id, chave);
        PD.nick(lista.jogador);
        toast("Lista enviada!");
        return recarregar().then(function () { abrirDeck(d.id, true); });
      }).catch(function (err) { if (err.message !== "cancelado") $("lMsg").textContent = err.message; btn.disabled = false; });
    });
  }

  function importar() {
    var btn = $("importBtn"); btn.disabled = true; btn.textContent = "Importando…";
    var decks = PD.decksDoArquivo().map(function (d) { return { arquetipo: d.arquetipo, deck: d.deck, cores: d.cores, tier: d.tier, tag: d.tag }; });
    PD.enviar({ action: "importDecks", senha: PD.senha(), decks: decks }).then(function (r) {
      toast(r.importados + " decks importados!"); return recarregar();
    }).catch(function (err) { toast("Erro: " + err.message); btn.disabled = false; btn.textContent = "Importar decks"; });
  }

  /* ---------- lista revisada (data/decks.js) x planilha ---------- */
  function difListaRevisada() {
    var ren = (window.PAUPER && window.PAUPER.renomear) || {}, atual = {}, mud = 0, novos = 0, nomes = [];
    ALL.forEach(function (d) { atual[norm(d.nome)] = d; });
    PD.decksDoArquivo().forEach(function (f) {
      var antigo = Object.keys(ren).filter(function (k) { return norm(ren[k]) === norm(f.deck); })[0];
      var d = atual[norm(f.deck)] || (antigo && atual[norm(antigo)]);
      if (!d) { novos++; nomes.push("+ " + f.deck); return; }
      if (d.nome !== f.deck || d.tier !== String(f.tier).toUpperCase() || d.tag !== f.tag || d.arq !== f.arquetipo || d.cores.join("") !== sortColors(f.cores).join("")) { mud++; nomes.push(f.deck); }
    });
    return { total: D.decksNaPlanilha ? mud + novos : 0, resumo: mud + " alterados, " + novos + " novos: " + nomes.slice(0, 12).join(", ") + (nomes.length > 12 ? "…" : "") };
  }
  function aplicarRevisada(btn) {
    if (!armar(btn, "Toque de novo para aplicar na planilha")) return;
    btn.disabled = true; btn.textContent = "Aplicando…";
    var decks = PD.decksDoArquivo().map(function (d) { return { arquetipo: d.arquetipo, deck: d.deck, cores: d.cores, tier: d.tier, tag: d.tag }; });
    PD.enviar({ action: "atualizarDecks", decks: decks, renomear: (window.PAUPER && window.PAUPER.renomear) || {} }).then(function (r) {
      toast(r.atualizados + " decks atualizados, " + r.novos + " novos" + (r.fora.length ? " • " + r.fora.length + " só na planilha" : ""));
      return recarregar();
    }).catch(function (err) { toast("Erro: " + err.message); btn.disabled = false; });
  }

  /* ---------- mtgtop8: sincronizar e pendentes ---------- */
  function sincronizar(btn, reprocessar) {
    btn.disabled = true; btn.textContent = "Buscando… (até 5 min)";
    PD.enviar({ action: "sync", senha: PD.senha(), reprocessar: !!reprocessar }).then(function (r) {
      toast(r.eventos ? r.salvas + " listas salvas de " + plural(r.eventos, "evento", "eventos") + (r.pendentes ? ", " + r.pendentes + " pendentes" : "") : r.encontrados ? "Nenhum evento novo" : "Nenhum evento encontrado no mtgtop8");
      return recarregar();
    }).catch(function (err) { toast("Erro: " + err.message); btn.disabled = false; btn.textContent = "↻ Buscar no mtgtop8"; });
  }

  function selDecksHTML(id) {
    return '<select id="' + id + '"><option value="" selected disabled>Escolha o deck…</option>' + ARCH.map(function (a) {
      return '<optgroup label="' + esc(a.nome) + '">' + a.decks.map(function (d) { return '<option value="' + esc(d.id) + '">' + esc(d.nome) + "</option>"; }).join("") + "</optgroup>";
    }).join("") + "</select>";
  }

  function abrirPendentes() {
    var P = D.pendentes || [];
    var html = '<div class="mtop" style="--stripe:var(--t2)"><button type="button" class="mclose" aria-label="Fechar">✕</button><span class="num">mtgtop8</span><h2>Listas pendentes</h2>' +
      '<p class="hint" style="margin:0">Arquétipos do mtgtop8 que ainda não têm deck na sua classificação. Ao associar, as listas vão para o deck — e, se o nome for específico, ele vira apelido e as próximas entram sozinhas.</p></div><div class="mbody">' +
      (P.length ? P.map(function (g, gi) {
        return '<section class="msec pgrp" data-g="' + gi + '"><h3>' + esc(g.nome) + ' <span class="n">' + plural(g.qtd, "lista", "listas") + "</span>" + (g.generico ? '<span class="evtag">genérico</span>' : "") + "</h3>" +
          (g.generico ? '<p class="hint">"' + esc(g.nome) + '" é um arquétipo com vários decks — associe lista por lista. Cada lista associada ajuda a classificar as próximas automaticamente.</p>'
            : '<div class="saverow">' + selDecksHTML("pg" + gi) + '<button type="button" class="btn sm" data-assoc="' + gi + '">Associar todas</button></div>') +
          '<details' + (g.generico ? " open" : "") + '><summary>Ver listas</summary><ul class="listas" style="margin-top:8px">' + g.listas.map(function (l, li) {
            return '<li class="lista"><div class="lhead"><div><b>' + esc(l.titulo) + '</b><span class="meta">' + esc(l.jogador) + " • " + fmtDate(l.data) + ' • <a href="' + esc(l.link) + '" target="_blank" rel="noopener">mtgtop8 ↗</a></span></div></div>' +
              (l.lista ? "<details><summary>Ver lista</summary>" + decklistHTML(parseDeck(l.lista)) + "</details>" : "") +
              '<div class="saverow" style="margin-top:8px">' + selDecksHTML("pl" + gi + "_" + li) + '<button type="button" class="btn sm" data-assoc1="' + gi + "_" + li + '">Associar</button></div></li>';
          }).join("") + "</ul></details>" +
          '<div class="actions" style="margin-top:10px"><button type="button" class="fbtn ghost danger" data-ign="' + gi + '">Ignorar este arquétipo</button></div></section>';
      }).join("") : '<section class="msec"><p class="hint">Nenhuma lista pendente. 🎉</p></section>') + "</div>";
    abrirModal(html, "Listas pendentes");
    $("modalBox").onclick = function (e) {
      var a = e.target.closest("[data-assoc]"), a1 = e.target.closest("[data-assoc1]"), ig = e.target.closest("[data-ign]");
      var g, body;
      if (a) { g = P[+a.dataset.assoc]; var v = $("pg" + a.dataset.assoc).value; if (!v) return toast("Escolha o deck"); body = { action: "associar", senha: PD.senha(), arquetipo_top8: g.nome, deckId: v }; acao(a, body); }
      if (a1) { var k = a1.dataset.assoc1.split("_"); g = P[+k[0]]; var v1 = $("pl" + a1.dataset.assoc1).value; if (!v1) return toast("Escolha o deck"); body = { action: "associar", senha: PD.senha(), arquetipo_top8: g.nome, deckId: v1, ids: [g.listas[+k[1]].id] }; acao(a1, body); }
      if (ig) { if (!armar(ig, "Toque de novo: apagar e ignorar sempre")) return; g = P[+ig.dataset.ign]; acao(ig, { action: "ignorar", senha: PD.senha(), arquetipo_top8: g.nome }); }
    };
    function acao(btn, body) {
      btn.disabled = true;
      PD.enviar(body).then(function (r) {
        toast(body.action === "ignorar" ? "Arquétipo ignorado" : plural(r.movidas, "lista associada", "listas associadas") + (r.apelido ? " • apelido criado" : ""));
        return recarregar().then(function () { if ((D.pendentes || []).length) abrirPendentes(); else fecharModal(); });
      }).catch(function (err) { toast("Erro: " + err.message); btn.disabled = false; });
    }
  }

  /* ---------- eventos (uma vez só) ---------- */
  function bind() {
    $("kpiRow").addEventListener("click", function (e) { var b = e.target.closest("[data-tier]"); if (b) { setState({ tier: b.dataset.tier }); scrollToGrid(); } });
    ["chMeta", "chWin"].forEach(function (id) { $(id).addEventListener("click", function (e) { var b = e.target.closest("[data-id]"); if (b) abrirDeck(b.dataset.id); }); });
    $("chTier").addEventListener("click", function (e) { var b = e.target.closest("[data-tier]"); if (b) { setState({ tier: state.tier === b.dataset.tier ? "all" : b.dataset.tier }); scrollToGrid(); } });
    $("chCor").addEventListener("click", function (e) { var b = e.target.closest("[data-cor]"); if (b) { setState({ cores: [b.dataset.cor] }); scrollToGrid(); } });
    $("chart").addEventListener("click", function (e) {
      var b = e.target.closest("[data-arq]"); if (!b) return;
      setState({ arq: state.arq === b.dataset.arq ? "" : b.dataset.arq, q: "" });
      if (state.arq) scrollToGrid();
    });
    $("arqMais").addEventListener("click", function () { arqTodos = !arqTodos; renderChart(); syncControls(); });
    $("tbody").addEventListener("click", function (e) { var tr = e.target.closest("tr[data-id]"); if (tr) abrirDeck(tr.dataset.id); });
    $("tbody").addEventListener("keydown", function (e) { if (e.key === "Enter") { var tr = e.target.closest("tr[data-id]"); if (tr) abrirDeck(tr.dataset.id); } });
    document.querySelector("#dtable thead").addEventListener("click", function (e) {
      var th = e.target.closest("th[data-sort]"); if (!th) return;
      var k = th.dataset.sort, atual = state.ordem.split("-");
      // números começam do maior; textos e tier do menor
      var inicio = { listas: "desc", meta: "desc", win: "desc" }[k] || "asc";
      var dir = atual[0] === k ? (atual[1] === "asc" ? "desc" : "asc") : inicio;
      setState({ ordem: k + "-" + dir });
    });
    // dica ao passar o mouse/tocar nos gráficos
    var tip = $("tip");
    document.querySelector(".dash").addEventListener("pointerover", function (e) {
      var el = e.target.closest("[data-tip]"); if (!el) { tip.hidden = true; return; }
      tip.textContent = el.dataset.tip; tip.hidden = false;
      var r = el.getBoundingClientRect(), w = tip.offsetWidth;
      tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + "px";
      tip.style.top = (r.top + scrollY - tip.offsetHeight - 8) + "px";
    });
    document.querySelector(".dash").addEventListener("pointerleave", function () { tip.hidden = true; });
    $("arqSel").addEventListener("change", function () { setState({ arq: this.value }); });
    $("styleBtns").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) setState({ estilo: b.dataset.estilo }); });
    $("tierBtns").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) setState({ tier: b.dataset.tier }); });
    $("colorBtns").addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      var cores = state.cores.slice(), i = cores.indexOf(b.dataset.cor);
      if (i > -1) cores.splice(i, 1); else cores.push(b.dataset.cor);
      setState({ cores: sortColors(cores.join("")) });
    });
    var qTimer;
    $("q").addEventListener("input", function () { clearTimeout(qTimer); var v = this.value; qTimer = setTimeout(function () { setState({ q: v, arq: "" }); }, 120); });
    function clearAll() { setState({ q: "", estilo: "all", tier: "all", cores: [], arq: "" }); }
    $("clear").addEventListener("click", clearAll);
    document.querySelector("[data-clear]").addEventListener("click", clearAll);
    $("share").addEventListener("click", function () {
      var url = location.href;
      if (navigator.share && matchMedia("(pointer:coarse)").matches) navigator.share({ title: document.title, url: url }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { toast("Link copiado!"); });
    });
    $("editBtn").addEventListener("click", function () {
      if (admin) { setAdmin(false); toast("Modo edição desativado"); return; }
      if (!Auth.admin()) { toast("Só administradores editam a classificação"); return; }
      setAdmin(true); toast("Modo edição ativado");
    });
    Auth.aoMudar(function () {
      $("editBtn").hidden = !Auth.admin();
      if (admin && !Auth.admin()) setAdmin(false);
      if (D) render();
    });
    $("adminBar").addEventListener("click", function (e) {
      if (e.target.id === "importBtn") importar();
      if (e.target.id === "newDeckBtn") abrirNovoDeck();
      if (e.target.id === "revBtn") aplicarRevisada(e.target);
      if (e.target.id === "syncBtn") sincronizar(e.target);
      if (e.target.id === "reprocBtn") { if (armar(e.target, "Toque de novo para reler tudo")) sincronizar(e.target, true); }
      if (e.target.id === "pendBtn") abrirPendentes();
    });
    $("overlay").addEventListener("click", function (e) { if (e.target === this || e.target.closest(".mclose")) fecharModal(); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") fecharModal();
      if (e.key === "/" && $("overlay").hidden && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); $("q").focus(); }
    });
    window.addEventListener("hashchange", function () {
      readHash(); syncControls(); renderChart(); render();
      var dd = state.deck && deckPorNome(state.deck);
      if (dd) { if ($("deckView").hidden || $("deckView").querySelector("h2").textContent !== dd.nome) abrirDeck(dd.id); }
      else mostrarPagina(false);
    });
  }

  /* ---------- início ---------- */
  readHash();
  renderButtons();
  bind();
  $("lead").textContent = "Carregando…";
  PD.carregar().catch(function (err) {
    $("banner").innerHTML = '<div class="banner err"><b>Não consegui ler a planilha:</b> ' + esc(err.message) + ". Mostrando a lista do arquivo.</div>";
    return { modo: "erro", decksNaPlanilha: false, atualizado: window.PAUPER.atualizado, arquetipos: window.PAUPER.arquetipos.map(function (a, i) { return { nome: a.nome, decks: a.decks.map(function (d, j) { return { id: "f" + i + "-" + j, nome: d.nome, cores: d.cores, tier: d.tier, tag: d.tag }; }) }; }), listas: [], partidas: [], historico: [] };
  }).then(function (data) {
    build(data);
    $("editBtn").hidden = !Auth.admin();
    renderAll();
    if (state.deck) { var d = deckPorNome(state.deck); if (d) abrirDeck(d.id); }
  });
})();
