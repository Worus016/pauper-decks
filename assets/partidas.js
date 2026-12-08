(function () {
  "use strict";

  var API = (window.PARTIDAS_API || "").trim();
  var LOCAL = !API;
  var K_LOCAL = "pauper_partidas_local", K_MINE = "pauper_minhas", K_NICK = "pauper_jogador";
  var OUTRO = "__outro";
  var RES_TXT = { W: "Vitória", L: "Derrota", D: "Empate" };

  /* ---------- helpers ---------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function key(s) { return String(s || "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); }
  function pct(n, d) { return d ? Math.round(n / d * 100) : 0; }
  function plural(n, um, varios) { return n + " " + (n === 1 ? um : varios); }
  function hoje() { var d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); }
  function fmtDate(iso) { var p = String(iso || "").slice(0, 10).split("-"); return p.length === 3 ? p[2] + "/" + p[1] : iso; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function store(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || "null"); localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } }
  function toast(msg) { var t = $("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("show"); }, 2200); }

  /* ---------- acesso aos dados ---------- */
  var mine = store(K_MINE) || {};
  var partidas = [];

  function apiList() {
    if (LOCAL) return Promise.resolve(store(K_LOCAL) || []);
    return fetch(API + "?action=list&t=" + Date.now()).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.ok) throw new Error(j.erro || "Falha ao carregar");
      return j.partidas || [];
    });
  }
  function apiPost(body) {
    if (LOCAL) {
      var all = store(K_LOCAL) || [];
      if (body.action === "add") { all.push(body.partida); store(K_LOCAL, all); return Promise.resolve({ ok: true }); }
      if (body.action === "delete") { store(K_LOCAL, all.filter(function (p) { return p.id !== body.id; })); return Promise.resolve({ ok: true }); }
    }
    // text/plain evita a checagem CORS (preflight) que o Apps Script não responde
    return fetch(API, { method: "POST", body: JSON.stringify(body) }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.ok) throw new Error(j.erro || "Falha ao salvar");
      return j;
    });
  }

  /* ---------- formulário ---------- */
  var DECK_GROUPS = window.PAUPER.arquetipos.map(function (a) { return { nome: a.nome, decks: a.decks.map(function (d) { return d.nome; }) }; });
  var DECK_SET = {};
  DECK_GROUPS.forEach(function (g) { g.decks.forEach(function (d) { DECK_SET[key(d)] = d; }); });

  function deckOptions(extra) {
    var html = '<option value="" disabled selected>Escolha…</option>';
    html += DECK_GROUPS.map(function (g) {
      return '<optgroup label="' + esc(g.nome) + '">' + g.decks.map(function (d) { return '<option>' + esc(d) + "</option>"; }).join("") + "</optgroup>";
    }).join("");
    if (extra.length) html += '<optgroup label="Outros já registrados">' + extra.map(function (d) { return "<option>" + esc(d) + "</option>"; }).join("") + "</optgroup>";
    html += '<option value="' + OUTRO + '">Outro deck…</option>';
    return html;
  }
  function fillDeckSelects() {
    var extra = {};
    partidas.forEach(function (p) { [p.deck, p.oponente].forEach(function (d) { if (d && !DECK_SET[key(d)]) extra[key(d)] = d; }); });
    var ex = Object.keys(extra).map(function (k) { return extra[k]; }).sort(function (a, b) { return a.localeCompare(b, "pt-BR"); });
    ["fDeck", "fOponente"].forEach(function (id) {
      var v = $(id).value;
      $(id).innerHTML = deckOptions(ex);
      if (v) $(id).value = v;
    });
  }
  function bindOutro(sel, inp) {
    $(sel).addEventListener("change", function () {
      var on = this.value === OUTRO;
      $(inp).hidden = !on; $(inp).required = on;
      if (on) $(inp).focus();
    });
  }
  bindOutro("fDeck", "fDeckOutro");
  bindOutro("fOponente", "fOponenteOutro");

  var resultado = null;
  $("fResultado").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    resultado = { res: b.dataset.res, placar: b.dataset.placar };
    this.querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
  });

  function deckValue(sel, inp) {
    var v = $(sel).value === OUTRO ? $(inp).value.trim() : $(sel).value;
    // reaproveita a grafia oficial se o nome digitado já existir
    return DECK_SET[key(v)] || v;
  }

  $("form").addEventListener("submit", function (e) {
    e.preventDefault();
    var msg = $("formMsg");
    var jogador = $("fJogador").value.trim().replace(/\s+/g, " ");
    var deck = deckValue("fDeck", "fDeckOutro");
    var oponente = deckValue("fOponente", "fOponenteOutro");
    if (!jogador || !deck || !oponente) { msg.textContent = "Preencha jogador, seu deck e o deck do oponente."; return; }
    if (!resultado) { msg.textContent = "Escolha o resultado."; return; }
    // mantém a mesma grafia de um jogador que já existe
    var known = partidas.find(function (p) { return key(p.jogador) === key(jogador); });
    if (known) jogador = known.jogador;

    var chave = uid() + uid();
    var partida = { id: uid(), data: $("fData").value || hoje(), jogador: jogador, deck: deck, oponente: oponente, resultado: resultado.res, placar: resultado.placar, evento: $("fEvento").value };
    $("fEnviar").disabled = true; msg.textContent = "Salvando…";
    apiPost({ action: "add", partida: partida, chave: chave }).then(function () {
      mine[partida.id] = chave; store(K_MINE, mine);
      store(K_NICK, jogador); $("fJogador").value = jogador;
      partidas.push(partida);
      // limpa só o que muda de uma partida para outra
      $("fOponente").value = ""; $("fOponenteOutro").value = ""; $("fOponenteOutro").hidden = true;
      resultado = null; $("fResultado").querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", "false"); });
      msg.textContent = "";
      toast("Partida registrada!");
      refreshAll();
    }).catch(function (err) {
      msg.textContent = "Não foi possível salvar: " + err.message + ". Tente de novo.";
    }).then(function () { $("fEnviar").disabled = false; });
  });

  /* ---------- análise ---------- */
  function players() {
    var m = {};
    partidas.forEach(function (p) { var k = key(p.jogador); if (!m[k]) m[k] = { nome: p.jogador, n: 0 }; m[k].n++; });
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.n - a.n || a.nome.localeCompare(b.nome, "pt-BR"); });
  }
  function filtered(ignoreDeck) {
    var j = key($("selJogador").value), d = key($("selDeck").value);
    return partidas.filter(function (p) {
      if (j && key(p.jogador) !== j) return false;
      if (!ignoreDeck && d && key(p.deck) !== d) return false;
      return true;
    });
  }
  function tally(list, field) {
    var m = {};
    list.forEach(function (p) {
      var k = key(p[field]);
      if (!m[k]) m[k] = { nome: p[field], W: 0, L: 0, D: 0, n: 0 };
      m[k][p.resultado]++; m[k].n++;
    });
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.n - a.n || pct(b.W, b.n) - pct(a.W, a.n) || a.nome.localeCompare(b.nome, "pt-BR"); });
  }
  function barRows(rows, clickAttr) {
    if (!rows.length) return '<div class="muted-box">Nenhuma partida para esse filtro ainda.</div>';
    return rows.map(function (r) {
      var seg = ["W", "D", "L"].map(function (k) {
        var col = k === "W" ? "var(--g)" : k === "L" ? "var(--accent)" : "var(--tc)";
        return r[k] ? '<i style="width:' + (r[k] / r.n * 100) + "%;background:" + col + '" title="' + RES_TXT[k] + ": " + r[k] + '"></i>' : "";
      }).join("");
      var tag = clickAttr ? "button" : "div";
      var attr = clickAttr ? ' type="button" ' + clickAttr + '="' + esc(r.nome) + '"' : "";
      return "<" + tag + ' class="wr-row"' + attr + '><span class="wr-name">' + esc(r.nome) + '</span><span class="wr-track">' + seg + '</span><span class="wr-num"><b>' + pct(r.W, r.n) + "%</b><small>" + r.W + "-" + r.L + "-" + r.D + "</small></span></" + tag + ">";
    }).join("");
  }

  function fillFilters() {
    var sj = $("selJogador"), sd = $("selDeck");
    var cj = sj.value, cd = sd.value;
    sj.innerHTML = '<option value="">Todos os jogadores</option>' + players().map(function (p) { return "<option>" + esc(p.nome) + "</option>"; }).join("");
    sj.value = players().some(function (p) { return p.nome === cj; }) ? cj : "";
    var decks = tally(filtered(true), "deck");
    sd.innerHTML = '<option value="">Todos os decks</option>' + decks.map(function (d) { return "<option>" + esc(d.nome) + "</option>"; }).join("");
    sd.value = decks.some(function (d) { return d.nome === cd; }) ? cd : "";
  }

  function heat(w, n) {
    if (!n) return "";
    var r = w / n;
    var mix = Math.round(Math.abs(r - 0.5) * 2 * 45 + 8);
    return "background:color-mix(in srgb," + (r >= 0.5 ? "var(--g)" : "var(--accent)") + " " + mix + "%,var(--surface))";
  }

  function renderMatrix(list) {
    var rows = tally(list, "deck").map(function (r) { return r.nome; });
    var cols = tally(list, "oponente").map(function (c) { return c.nome; });
    if (!rows.length) { $("matrix").innerHTML = '<div class="muted-box">Nenhuma partida para esse filtro ainda.</div>'; return; }
    var cell = {};
    list.forEach(function (p) {
      var k = key(p.deck) + "|" + key(p.oponente);
      if (!cell[k]) cell[k] = { W: 0, L: 0, D: 0, n: 0 };
      cell[k][p.resultado]++; cell[k].n++;
    });
    var tot = {};
    var html = '<table class="matrix"><thead><tr><th class="rowh">Deck \\ Oponente</th>' + cols.map(function (c) { return "<th>" + esc(c) + "</th>"; }).join("") + '<th class="tot">Total</th></tr></thead><tbody>';
    rows.forEach(function (r) {
      var t = { W: 0, L: 0, D: 0, n: 0 };
      html += '<tr><th class="rowh">' + esc(r) + "</th>";
      cols.forEach(function (c) {
        var x = cell[key(r) + "|" + key(c)];
        if (!x) { html += '<td class="empty-c">·</td>'; return; }
        ["W", "L", "D", "n"].forEach(function (k) { t[k] += x[k]; });
        html += '<td style="' + heat(x.W, x.n) + '" title="' + esc(r) + " x " + esc(c) + '">' + x.W + "-" + x.L + "-" + x.D + "<small>" + pct(x.W, x.n) + "%</small></td>";
      });
      html += '<td class="tot" style="' + heat(t.W, t.n) + '">' + t.W + "-" + t.L + "-" + t.D + "<small>" + pct(t.W, t.n) + "%</small></td></tr>";
    });
    $("matrix").innerHTML = html + "</tbody></table>";
  }

  function renderHist() {
    var list = filtered().slice().sort(function (a, b) { return String(b.data).localeCompare(String(a.data)); }).slice(0, 40);
    $("hist").innerHTML = list.length ? list.map(function (p) {
      var del = mine[p.id] ? '<button class="del" type="button" data-id="' + esc(p.id) + '">Apagar</button>' : "<span></span>";
      return '<li><span class="res ' + p.resultado + '">' + esc(p.placar || RES_TXT[p.resultado]) + "</span><span><b>" + esc(p.deck) + "</b> x " + esc(p.oponente) + '<span class="meta"><br>' + esc(p.jogador) + " • " + fmtDate(p.data) + " • " + esc(p.evento || "") + "</span></span>" + del + "</li>";
    }).join("") : '<li class="muted-box" style="display:block">Nenhuma partida ainda — registre a primeira acima.</li>';
  }

  function render() {
    var j = $("selJogador").value, d = $("selDeck").value;
    var list = filtered();
    var W = 0, L = 0, D = 0;
    list.forEach(function (p) { if (p.resultado === "W") W++; else if (p.resultado === "L") L++; else D++; });
    var topDeck = tally(list, "deck")[0];
    var topOpp = tally(list, "oponente")[0];
    $("anaSub").textContent = (j || "Todos os jogadores") + (d ? " • " + d : "");
    $("kpis").innerHTML =
      '<div class="kpi"><b>' + list.length + "</b><span>partidas</span></div>" +
      '<div class="kpi"><b>' + pct(W, list.length) + "%</b><span>de vitória</span></div>" +
      '<div class="kpi"><b>' + W + "-" + L + "-" + D + "</b><span>V-D-E</span></div>" +
      '<div class="kpi"><b style="font-size:20px;line-height:1.15">' + esc(d ? (topOpp ? topOpp.nome : "—") : (topDeck ? topDeck.nome : "—")) + "</b><span>" + (d ? "oponente mais enfrentado" : "deck mais jogado") + "</span></div>";

    $("secJogadores").hidden = !!j;
    if (!j) $("chartJogadores").innerHTML = barRows(tally(filtered(), "jogador"), "data-jog");
    $("chartDecks").innerHTML = barRows(tally(list, "deck"), d ? "" : "data-deck");
    $("oppSub").textContent = d ? "Como o " + d + " se sai contra cada deck" : "Resultado contra cada deck oponente";
    $("chartOponentes").innerHTML = barRows(tally(list, "oponente"));
    renderMatrix(list);
    renderHist();
  }

  function refreshAll() { fillDeckSelects(); fillFilters(); render(); renderNickList(); }
  function renderNickList() { $("listaJogadores").innerHTML = players().map(function (p) { return '<option value="' + esc(p.nome) + '">'; }).join(""); }

  $("selJogador").addEventListener("change", function () { $("selDeck").value = ""; fillFilters(); render(); });
  $("selDeck").addEventListener("change", render);
  $("chartJogadores").addEventListener("click", function (e) {
    var b = e.target.closest("[data-jog]"); if (!b) return;
    $("selJogador").value = b.getAttribute("data-jog"); $("selDeck").value = ""; fillFilters(); render();
    $("ana-title").scrollIntoView({ behavior: "smooth" });
  });
  $("chartDecks").addEventListener("click", function (e) {
    var b = e.target.closest("[data-deck]"); if (!b) return;
    $("selDeck").value = b.getAttribute("data-deck"); render();
    $("opp-title").scrollIntoView({ behavior: "smooth" });
  });
  $("hist").addEventListener("click", function (e) {
    var b = e.target.closest(".del"); if (!b) return;
    var id = b.dataset.id;
    if (!confirmDelete(b)) return;
    apiPost({ action: "delete", id: id, chave: mine[id] }).then(function () {
      partidas = partidas.filter(function (p) { return p.id !== id; });
      delete mine[id]; store(K_MINE, mine);
      toast("Partida apagada"); refreshAll();
    }).catch(function (err) { toast("Erro: " + err.message); });
  });
  // confirmação em dois toques (sem caixa de diálogo do navegador)
  function confirmDelete(b) {
    if (b.dataset.armed) return true;
    b.dataset.armed = "1"; b.textContent = "Confirmar?";
    setTimeout(function () { if (b.isConnected) { delete b.dataset.armed; b.textContent = "Apagar"; } }, 3000);
    return false;
  }

  /* ---------- início ---------- */
  $("fData").value = hoje();
  var nick = store(K_NICK); if (nick) $("fJogador").value = nick;
  if (LOCAL) {
    $("banner").innerHTML = '<div class="banner"><b>Modo local:</b> as partidas ficam salvas só neste navegador. Para todos os jogadores verem os mesmos dados, configure a planilha (veja <code>apps-script/LEIA-ME.md</code>).</div>';
  }
  refreshAll();
  $("kpis").innerHTML = '<div class="muted-box" style="grid-column:1/-1">Carregando partidas…</div>';
  apiList().then(function (list) {
    partidas = list.filter(function (p) { return p && p.jogador && p.deck && p.oponente && RES_TXT[p.resultado]; });
    refreshAll();
  }).catch(function (err) {
    $("banner").innerHTML = '<div class="banner err"><b>Não consegui carregar as partidas:</b> ' + esc(err.message) + ". Atualize a página em instantes.</div>";
    render();
  });
})();
