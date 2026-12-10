(function () {
  "use strict";

  var PD = window.PauperDados, DL = window.Decklist;
  var LIMIAR = 0.80; // % mínimo de cartas do main iguais a uma lista salva (igual ao SYNC.confirmacao da planilha)

  function $(id) { return document.getElementById(id); }
  var esc = DL.esc;
  function norm(s) { return String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim(); }
  function fmtDate(iso) { var p = String(iso || "").split("-"); return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : iso; }
  function plural(n, um, varios) { return n + " " + (n === 1 ? um : varios); }
  function toast(msg) { var t = $("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("show"); }, 2200); }
  function posTxt(p) { return /-/.test(p) ? p + "º" : p + "º"; }

  var D = null;            // dados do site (decks, listas)
  var REFS = [];           // listas salvas já lidas: {deck, deckId, p}
  var eventos = [], tipo = "all", EV = null, pagina = 0;
  var DECKS = []; // todos os decks da classificação

  function montarRefs() {
    var porNome = {};
    DECKS = [];
    D.arquetipos.forEach(function (a) { a.decks.forEach(function (d) { porNome[norm(d.nome)] = d; DECKS.push(d); }); });
    REFS = [];
    function addRef(l) {
      var d = porNome[norm(l.deck)]; if (!d || !l.lista) return;
      var p = DL.parse(l.lista); if (p.main.length) REFS.push({ deck: d.nome, deckId: d.id, p: p });
    }
    (D.listas || []).forEach(addRef);
    // listas de referência do mtgdecks (data/decklists.js)
    Object.keys(window.DECKLISTS || {}).forEach(function (k) { var r = window.DECKLISTS[k]; var d = porNome[norm(k)]; if (d) REFS.push({ deck: d.nome, deckId: d.id, p: DL.fromArrays(r.main, r.side) }); });
    return PD.temPlanilha ? PD.enviar({ action: "refsListas" }).then(function (r) { (r.refs || []).forEach(addRef); }).catch(function () {}) : Promise.resolve();
  }
  // palavras que não ajudam a identificar o deck
  var VAZIAS = { mono: 1, the: 1, deck: 1, pauper: 1, "": 1 };
  var CORES = { blue: "u", azul: "u", red: "r", black: "b", white: "w", green: "g" };
  function tokens(nome) {
    return norm(nome).replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(function (t) { return !VAZIAS[t]; }).map(function (t) { return CORES[t] || t; });
  }
  function porNomeTop8(nome) {
    var alvo = norm(nome), tk = tokens(nome), best = null;
    DECKS.forEach(function (d) {
      var nomes = [d.nome].concat(String(d.apelidos || "").split(",")).map(norm);
      if (nomes.indexOf(alvo) > -1) { best = { deck: d.nome, deckId: d.id, s: 1, via: "nome" }; return; }
      if (best && best.s === 1) return;
      var td = tokens(d.nome), comuns = tk.filter(function (t) { return td.indexOf(t) > -1; }).length;
      var j = comuns / (tk.length + td.length - comuns || 1);
      if (!best || j > best.s) best = { deck: d.nome, deckId: d.id, s: j, via: "nome" };
    });
    return best && best.s >= 0.6 ? best : null;
  }
  function sugerir(dk) {
    var exato = porNomeTop8(dk.nomeDeck);
    if (exato && exato.s === 1) return exato;
    var best = null;
    REFS.forEach(function (r) {
      var s = DL.similaridade(dk.p, r.p);
      if (!best || s > best.s) best = { deck: r.deck, deckId: r.deckId, s: s, via: "lista" };
    });
    if (best && best.s >= LIMIAR) return best;
    return exato;
  }
  function jaSalva(ev, dk) {
    if (dk.salva) return { deck: dk.salva };
    return (D.listas || []).find(function (l) { return l.link === dk.link; });
  }

  /* ---------- lista de eventos ---------- */
  function carregarEventos() {
    pagina++;
    $("maisBtn").disabled = true;
    if (pagina === 1) $("evList").innerHTML = '<li class="muted-box">Buscando eventos no mtgtop8…</li>';
    PD.consultar({ action: "torneios", cp: pagina }).then(function (j) {
      var ids = {}; eventos.forEach(function (e) { ids[e.id] = 1; });
      (j.torneios || []).forEach(function (e) { if (!ids[e.id]) eventos.push(e); });
      $("maisBtn").hidden = !(j.torneios || []).length;
      renderEventos();
    }).catch(function (err) {
      pagina--;
      $("evList").innerHTML = '<li class="muted-box">Não consegui buscar os eventos: ' + esc(err.message) + "</li>";
    }).then(function () { $("maisBtn").disabled = false; });
  }

  function passaTipo(e) {
    if (tipo === "all") return true;
    if (tipo === "br") return /brazil|brasil/i.test(e.local + " " + e.nome);
    return e.tipo === tipo;
  }
  function renderEventos() {
    var lista = eventos.filter(passaTipo);
    $("evSub").textContent = plural(lista.length, "evento", "eventos");
    $("evList").innerHTML = lista.length ? lista.map(function (e) {
      var on = EV && EV.id === e.id;
      var tag = e.tipo === "online" ? "MTGO" : e.tipo === "paper" ? "Presencial" : "Evento";
      return '<li><button type="button" class="evitem' + (on ? " on" : "") + '" data-id="' + esc(e.id) + '"><span class="evtag ' + (e.tipo || "") + '">' + tag + '</span><span class="evname">' + esc(e.nome) + (e.local ? '<small class="evloc">' + esc(e.local) + "</small>" : "") + '</span><span class="evdate">' + fmtDate(e.data) + "</span></button></li>";
    }).join("") : '<li class="muted-box">Nenhum evento com esse filtro — tente "Carregar eventos mais antigos".</li>';
  }

  /* ---------- um evento ---------- */
  function abrirEvento(id) {
    $("evSec").hidden = false;
    $("evNome").textContent = "Carregando…"; $("evInfo").textContent = "";
    $("metaBox").innerHTML = ""; $("evDecks").innerHTML = '<li class="muted-box">Lendo as listas no mtgo.com…</li>';
    history.replaceState(null, "", "#ev=" + encodeURIComponent(id));
    $("evSec").scrollIntoView({ behavior: "smooth", block: "start" });
    PD.consultar({ action: "torneio", id: id }).then(function (j) {
      EV = j.torneio;
      EV.decks.forEach(function (dk) { dk.p = DL.fromArrays(dk.main, dk.side); dk.sug = sugerir(dk); });
      renderEvento();
      renderEventos();
    }).catch(function (err) {
      $("evNome").textContent = "Erro";
      $("evDecks").innerHTML = '<li class="muted-box">' + esc(err.message) + "</li>";
    });
  }

  function renderMeta() {
    var cont = {}, semRef = 0;
    EV.decks.forEach(function (dk) {
      var nome = dk.nomeDeck || (dk.sug && dk.sug.deck);
      if (nome) cont[nome] = (cont[nome] || 0) + 1; else semRef++;
    });
    var rows = Object.keys(cont).map(function (k) { return [k, cont[k]]; }).sort(function (a, b) { return b[1] - a[1] || a[0].localeCompare(b[0]); });
    var max = rows.length ? rows[0][1] : 1, tot = EV.decks.length;
    $("metaBox").innerHTML = '<h3 class="mh">Metagame do evento</h3>' +
      (rows.length ? rows.map(function (r) {
        return '<div class="wr-row"><span class="wr-name">' + esc(r[0]) + '</span><span class="wr-track"><i style="width:' + (r[1] / max * 100) + '%;background:var(--bar)"></i></span><span class="wr-num"><b>' + r[1] + "</b><small>" + Math.round(r[1] / tot * 100) + "%</small></span></div>";
      }).join("") : "") +
      (semRef ? '<p class="chart-note">' + plural(semRef, "lista sem arquétipo", "listas sem arquétipo") + ".</p>" : "");
  }

  function opcoesDecks(sel) {
    return D.arquetipos.map(function (a) {
      return '<optgroup label="' + esc(a.nome) + '">' + a.decks.map(function (d) { return '<option value="' + esc(d.id) + '"' + (d.id === sel ? " selected" : "") + ">" + esc(d.nome) + "</option>"; }).join("") + "</optgroup>";
    }).join("");
  }

  function renderEvento() {
    $("evNome").textContent = EV.nome;
    $("evInfo").innerHTML = fmtDate(EV.data) + (EV.jogadores ? " • " + EV.jogadores + " jogadores" : "") + " • " + plural(EV.decks.length, "lista", "listas") + ' • <a href="' + esc(EV.url) + '" target="_blank" rel="noopener">mtgtop8 ↗</a>';
    renderMeta();
    filtrar();
  }

  function deckItemHTML(dk, i) {
    var salva = jaSalva(EV, dk);
    var pos = dk.pos ? posTxt(dk.pos) : "—";
    var tag = salva ? '<span class="sug ok" title="Salva no site">✓ ' + esc(salva.deck) + "</span>"
      : dk.sug ? '<span class="sug" title="Deck da sua classificação">→ ' + esc(dk.sug.deck) + (dk.sug.s < 1 ? " <small>" + Math.round(dk.sug.s * 100) + "%</small>" : "") + "</span>"
      : '<span class="sug none">não está na lista</span>';
    return '<li class="evdeck" data-i="' + i + '"><div class="evrow"><span class="pos">' + pos + '</span><span class="who"><b>' + esc(dk.nomeDeck || "Deck") + '</b><small class="vd">' + esc(dk.jogador) + "</small></span>" + tag + "</div>" +
      "<details><summary>Ver lista (" + dk.p.nMain + (dk.p.nSide ? " + " + dk.p.nSide : "") + ")</summary>" + DL.html(dk.p) +
      (salva ? "" : '<div class="savebox"><label class="lbl" for="sv' + i + '">Salvar no site como</label><div class="saverow"><select id="sv' + i + '">' + (dk.sug ? "" : '<option value="" selected disabled>Escolha o deck…</option>') + opcoesDecks(dk.sug ? dk.sug.deckId : "") + '</select><button type="button" class="btn sm" data-save="' + i + '">Salvar</button></div></div>') +
      '<div class="lact" style="margin-top:8px"><button type="button" class="del" data-copy="' + i + '">Copiar lista</button><a class="del" href="' + esc(dk.link) + '" target="_blank" rel="noopener">mtgtop8 ↗</a></div>' +
      "</details></li>";
  }

  function filtrar() {
    var t = norm($("evBusca").value);
    var html = EV.decks.map(function (dk, i) {
      if (t) {
        var alvo = norm(dk.jogador + " " + dk.nomeDeck + " " + (dk.sug ? dk.sug.deck : "") + " " + dk.main.concat(dk.side).map(function (c) { return c[1]; }).join(" "));
        if (alvo.indexOf(t) < 0) return "";
      }
      return deckItemHTML(dk, i);
    }).join("");
    $("evDecks").innerHTML = html || '<li class="muted-box">Nenhuma lista com esse filtro.</li>';
  }

  function salvar(i, btn) {
    var dk = EV.decks[i], id = $("sv" + i).value;
    var deck = null;
    D.arquetipos.forEach(function (a) { a.decks.forEach(function (d) { if (d.id === id) deck = d; }); });
    if (!deck) { toast("Escolha o deck"); return; }
    var pos = dk.pos ? posTxt(dk.pos) : "";
    var lista = { deck_id: deck.id, deck: deck.nome, jogador: dk.jogador, titulo: EV.nome + (pos ? " — " + pos : ""), data: EV.data, lista: DL.texto(dk.p), link: dk.link };
    var chave = PD.novaChave();
    Auth.exigir("Entre para salvar listas").then(function () {
      btn.disabled = true; btn.textContent = "Salvando…";
      return PD.enviar({ action: "addLista", lista: lista, chave: chave });
    }).then(function (r) {
      if (r && r.id) PD.guardarChave(r.id, chave);
      dk.salva = deck.nome;
      REFS.push({ deck: deck.nome, deckId: deck.id, p: dk.p });
      // novas referências melhoram a sugestão das outras listas
      EV.decks.forEach(function (x) { x.sug = sugerir(x); });
      toast("Lista salva em " + deck.nome + "!");
      renderEvento();
    }).catch(function (err) { if (err.message !== "cancelado") toast("Erro: " + err.message); btn.disabled = false; btn.textContent = "Salvar"; });
  }

  /* ---------- eventos ---------- */
  $("maisBtn").addEventListener("click", carregarEventos);
  $("tipoBtns").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    tipo = b.dataset.tipo;
    this.querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
    renderEventos();
  });
  $("evList").addEventListener("click", function (e) { var b = e.target.closest(".evitem"); if (b) abrirEvento(b.dataset.id); });
  var bt;
  $("evBusca").addEventListener("input", function () { clearTimeout(bt); bt = setTimeout(filtrar, 120); });
  $("evDecks").addEventListener("click", function (e) {
    var s = e.target.closest("[data-save]"), c = e.target.closest("[data-copy]");
    if (s) salvar(Number(s.dataset.save), s);
    if (c && navigator.clipboard) navigator.clipboard.writeText(DL.texto(EV.decks[Number(c.dataset.copy)].p)).then(function () { toast("Lista copiada!"); });
  });

  /* ---------- início ---------- */
  if (!PD.temPlanilha) {
    $("banner").innerHTML = '<div class="banner">Esta aba precisa da planilha configurada (o mtgtop8 só é lido através dela).</div>';
    $("evList").innerHTML = '<li class="muted-box">Indisponível sem a planilha.</li>';
    return;
  }
  PD.carregar().then(function (data) {
    D = data;
    carregarEventos();
    // as sugestões dependem das listas de referência: abre o evento depois delas
    montarRefs().then(function () {
      var h = new URLSearchParams(location.hash.replace(/^#/, "")).get("ev");
      if (h) abrirEvento(h);
      else if (EV) { EV.decks.forEach(function (dk) { dk.sug = sugerir(dk); }); renderEvento(); }
    });
  }).catch(function (err) {
    $("banner").innerHTML = '<div class="banner err">Não consegui ler a planilha: ' + esc(err.message) + "</div>";
  });
})();
