(function () {
  "use strict";

  var PD = window.PauperDados, DL = window.Decklist;
  var MTGO = "https://www.mtgo.com";
  var LIMIAR = 0.55; // semelhança mínima para sugerir um arquétipo

  function $(id) { return document.getElementById(id); }
  var esc = DL.esc;
  function norm(s) { return String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim(); }
  function fmtDate(iso) { var p = String(iso || "").split("-"); return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : iso; }
  function plural(n, um, varios) { return n + " " + (n === 1 ? um : varios); }
  function toast(msg) { var t = $("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("show"); }, 2200); }
  function ordinal(n) { return n ? n + "º" : ""; }

  var D = null;            // dados do site (decks, listas)
  var REFS = [];           // listas salvas já lidas: {deck, deckId, p}
  var eventos = [], tipo = "all", EV = null;

  function montarRefs() {
    var porNome = {};
    D.arquetipos.forEach(function (a) { a.decks.forEach(function (d) { porNome[norm(d.nome)] = d; }); });
    REFS = [];
    D.listas.forEach(function (l) {
      var d = porNome[norm(l.deck)]; if (!d || !l.lista) return;
      var p = DL.parse(l.lista); if (p.main.length) REFS.push({ deck: d.nome, deckId: d.id, p: p });
    });
  }
  function sugerir(p) {
    var best = null;
    REFS.forEach(function (r) {
      var s = DL.similaridade(p, r.p);
      if (!best || s > best.s) best = { deck: r.deck, deckId: r.deckId, s: s };
    });
    return best && best.s >= LIMIAR ? best : null;
  }
  function jaSalva(ev, dk) {
    var link = MTGO + ev.url;
    return D.listas.find(function (l) { return l.link === link && norm(l.jogador) === norm(dk.jogador); });
  }

  /* ---------- lista de eventos ---------- */
  function mesAtual() { var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); }

  function carregarEventos() {
    var mes = $("mes").value || mesAtual();
    $("evList").innerHTML = '<li class="muted-box">Buscando eventos de ' + esc(mes.split("-").reverse().join("/")) + "…</li>";
    PD.consultar({ action: "torneios", mes: mes }).then(function (j) {
      eventos = j.torneios || [];
      renderEventos();
    }).catch(function (err) {
      $("evList").innerHTML = '<li class="muted-box">Não consegui buscar os eventos: ' + esc(err.message) + "</li>";
    });
  }

  function renderEventos() {
    var lista = eventos.filter(function (e) { return tipo === "all" || e.tipo === tipo; });
    $("evSub").textContent = plural(lista.length, "evento", "eventos");
    $("evList").innerHTML = lista.length ? lista.map(function (e) {
      var on = EV && EV.url === e.url;
      return '<li><button type="button" class="evitem' + (on ? " on" : "") + '" data-url="' + esc(e.url) + '"><span class="evtag ' + e.tipo + '">' + (e.tipo === "challenge" ? "Challenge" : e.tipo === "league" ? "Liga" : "Evento") + '</span><span class="evname">' + esc(e.nome) + '</span><span class="evdate">' + fmtDate(e.data) + "</span></button></li>";
    }).join("") : '<li class="muted-box">Nenhum evento de Pauper nesse mês.</li>';
  }

  /* ---------- um evento ---------- */
  function abrirEvento(url) {
    $("evSec").hidden = false;
    $("evNome").textContent = "Carregando…"; $("evInfo").textContent = "";
    $("metaBox").innerHTML = ""; $("evDecks").innerHTML = '<li class="muted-box">Lendo as listas no mtgo.com…</li>';
    history.replaceState(null, "", "#ev=" + encodeURIComponent(url));
    $("evSec").scrollIntoView({ behavior: "smooth", block: "start" });
    PD.consultar({ action: "torneio", url: url }).then(function (j) {
      EV = j.torneio;
      EV.decks.forEach(function (dk) { dk.p = DL.fromArrays(dk.main, dk.side); dk.sug = sugerir(dk.p); });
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
      var s = jaSalva(EV, dk), nome = s ? s.deck : dk.sug ? dk.sug.deck : null;
      if (nome) cont[nome] = (cont[nome] || 0) + 1; else semRef++;
    });
    var rows = Object.keys(cont).map(function (k) { return [k, cont[k]]; }).sort(function (a, b) { return b[1] - a[1] || a[0].localeCompare(b[0]); });
    var max = rows.length ? rows[0][1] : 1, tot = EV.decks.length;
    $("metaBox").innerHTML = '<h3 class="mh">Metagame do evento</h3>' +
      (rows.length ? rows.map(function (r) {
        return '<div class="wr-row"><span class="wr-name">' + esc(r[0]) + '</span><span class="wr-track"><i style="width:' + (r[1] / max * 100) + '%;background:var(--accent)"></i></span><span class="wr-num"><b>' + r[1] + "</b><small>" + Math.round(r[1] / tot * 100) + "%</small></span></div>";
      }).join("") : "") +
      (semRef ? '<p class="chart-note">' + plural(semRef, "lista ainda sem arquétipo reconhecido", "listas ainda sem arquétipo reconhecido") + ". Quanto mais listas salvas no site, melhor a sugestão — salve algumas abaixo.</p>" : "");
  }

  function opcoesDecks(sel) {
    return D.arquetipos.map(function (a) {
      return '<optgroup label="' + esc(a.nome) + '">' + a.decks.map(function (d) { return '<option value="' + esc(d.id) + '"' + (d.id === sel ? " selected" : "") + ">" + esc(d.nome) + "</option>"; }).join("") + "</optgroup>";
    }).join("");
  }

  function renderEvento() {
    $("evNome").textContent = EV.nome;
    $("evInfo").innerHTML = fmtDate(EV.data) + " • " + plural(EV.decks.length, "lista", "listas") + ' • <a href="' + MTGO + esc(EV.url) + '" target="_blank" rel="noopener">mtgo.com ↗</a>';
    renderMeta();
    filtrar();
  }

  function deckItemHTML(dk, i) {
    var salva = jaSalva(EV, dk);
    var pos = EV.tipo === "league" ? (dk.vd ? dk.vd.v + "-" + dk.vd.d : "5-0") : ordinal(dk.pos) || "—";
    var tag = salva ? '<span class="sug ok">✓ ' + esc(salva.deck) + "</span>"
      : dk.sug ? '<span class="sug">' + esc(dk.sug.deck) + " <small>" + Math.round(dk.sug.s * 100) + "%</small></span>"
      : '<span class="sug none">sem sugestão</span>';
    var vd = EV.tipo !== "league" && dk.vd ? '<small class="vd">' + dk.vd.v + "-" + dk.vd.d + "</small>" : "";
    return '<li class="evdeck" data-i="' + i + '"><div class="evrow"><span class="pos">' + pos + '</span><span class="who"><b>' + esc(dk.jogador) + "</b>" + vd + "</span>" + tag + "</div>" +
      "<details><summary>Ver lista (" + dk.p.nMain + (dk.p.nSide ? " + " + dk.p.nSide : "") + ")</summary>" + DL.html(dk.p) +
      (salva ? "" : '<div class="savebox"><label class="lbl" for="sv' + i + '">Salvar no site como</label><div class="saverow"><select id="sv' + i + '">' + (dk.sug ? "" : '<option value="" selected disabled>Escolha o deck…</option>') + opcoesDecks(dk.sug ? dk.sug.deckId : "") + '</select><button type="button" class="btn sm" data-save="' + i + '">Salvar</button></div></div>') +
      '<div class="lact" style="margin-top:8px"><button type="button" class="del" data-copy="' + i + '">Copiar lista</button></div>' +
      "</details></li>";
  }

  function filtrar() {
    var t = norm($("evBusca").value);
    var html = EV.decks.map(function (dk, i) {
      if (t) {
        var alvo = norm(dk.jogador + " " + (dk.sug ? dk.sug.deck : "") + " " + dk.main.concat(dk.side).map(function (c) { return c[1]; }).join(" "));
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
    var pos = EV.tipo === "league" ? "5-0" : ordinal(dk.pos);
    var lista = { deck_id: deck.id, deck: deck.nome, jogador: dk.jogador, titulo: EV.nome + (pos ? " — " + pos : ""), data: EV.data, lista: DL.texto(dk.p), link: MTGO + EV.url };
    var chave = PD.novaChave();
    btn.disabled = true; btn.textContent = "Salvando…";
    PD.enviar({ action: "addLista", lista: lista, chave: chave }).then(function (r) {
      if (r && r.id) PD.guardarChave(r.id, chave);
      D.listas.push(Object.assign({ id: r && r.id }, lista));
      montarRefs();
      // novas referências melhoram a sugestão das outras listas
      EV.decks.forEach(function (x) { x.sug = sugerir(x.p); });
      toast("Lista salva em " + deck.nome + "!");
      renderEvento();
    }).catch(function (err) { toast("Erro: " + err.message); btn.disabled = false; btn.textContent = "Salvar"; });
  }

  /* ---------- eventos ---------- */
  $("mes").value = mesAtual();
  $("mes").max = mesAtual();
  $("mes").addEventListener("change", carregarEventos);
  $("tipoBtns").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    tipo = b.dataset.tipo;
    this.querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
    renderEventos();
  });
  $("evList").addEventListener("click", function (e) { var b = e.target.closest(".evitem"); if (b) abrirEvento(b.dataset.url); });
  var bt;
  $("evBusca").addEventListener("input", function () { clearTimeout(bt); bt = setTimeout(filtrar, 120); });
  $("evDecks").addEventListener("click", function (e) {
    var s = e.target.closest("[data-save]"), c = e.target.closest("[data-copy]");
    if (s) salvar(Number(s.dataset.save), s);
    if (c && navigator.clipboard) navigator.clipboard.writeText(DL.texto(EV.decks[Number(c.dataset.copy)].p)).then(function () { toast("Lista copiada!"); });
  });

  /* ---------- início ---------- */
  if (!PD.temPlanilha) {
    $("banner").innerHTML = '<div class="banner">Esta aba precisa da planilha configurada (o mtgo.com só é lido através dela).</div>';
    $("evList").innerHTML = '<li class="muted-box">Indisponível sem a planilha.</li>';
    return;
  }
  PD.carregar().then(function (data) {
    D = data; montarRefs();
    carregarEventos();
    var h = new URLSearchParams(location.hash.replace(/^#/, "")).get("ev");
    if (h) abrirEvento(h);
  }).catch(function (err) {
    $("banner").innerHTML = '<div class="banner err">Não consegui ler a planilha: ' + esc(err.message) + "</div>";
  });
})();
