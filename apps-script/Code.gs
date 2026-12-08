/**
 * Backend do site Decks Pauper (GitHub Pages + Google Sheets).
 *
 * Abas criadas automaticamente nesta planilha:
 *   Decks      – classificação dos decks (editável pelo site com senha de admin)
 *   Listas     – listas de deck enviadas pelos jogadores
 *   Partidas   – registro de partidas
 *   Historico  – log automático das mudanças nos decks
 *
 * SENHA DE ADMIN: Configurações do projeto (engrenagem) > Propriedades do script >
 *   Adicionar propriedade:  ADMIN_SENHA  =  sua senha
 *
 * Implantar: Implantar > Gerenciar implantações > lápis > Versão: Nova versão
 *   (Executar como: Eu • Quem pode acessar: Qualquer pessoa)
 */

var ABAS = {
  Decks: ['id', 'arquetipo', 'deck', 'cores', 'tier', 'tag', 'ordem', 'atualizado_em'],
  Listas: ['id', 'deck_id', 'deck', 'jogador', 'titulo', 'lista', 'link', 'data', 'registrado_em', 'chave'],
  Partidas: ['id', 'data', 'jogador', 'deck', 'oponente', 'resultado', 'placar', 'evento', 'registrado_em', 'chave'],
  Historico: ['data', 'texto']
};
var OCULTAS = { chave: true, registrado_em: true, atualizado_em: true };
var TIERS = { '1': 'Tier 1', '2': 'Tier 2', 'C': 'Competitive', 'R': 'Rogue' };
var TZ = 'America/Sao_Paulo';

/* ---------------- utilidades ---------------- */
function aba_(nome) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(nome);
  if (!sh) {
    sh = ss.insertSheet(nome);
    sh.appendRow(ABAS[nome]);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, ABAS[nome].length).setFontWeight('bold');
    var iChave = ABAS[nome].indexOf('chave');
    if (iChave > -1) sh.hideColumns(iChave + 1);
  }
  return sh;
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function txt_(v, max) { return String(v == null ? '' : v).replace(/\r\n/g, '\n').trim().slice(0, max); }
function linha_(v, max) { return txt_(v, max).replace(/\s+/g, ' '); }
function seguro_(s) { return /^[=+\-@]/.test(s) ? "'" + s : s; } // evita fórmulas injetadas
function hojeISO_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function dataISO_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  var s = String(v || '');
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : hojeISO_();
}
function ler_(nome) {
  var vals = aba_(nome).getDataRange().getValues();
  var cab = vals.shift();
  return vals.filter(function (l) { return l.join('') !== ''; }).map(function (l) {
    var o = {};
    cab.forEach(function (c, i) { o[c] = c === 'data' ? dataISO_(l[i]) : l[i]; });
    if (o.id !== undefined) o.id = String(o.id);
    return o;
  });
}
function publico_(o) { var r = {}; for (var k in o) if (!OCULTAS[k]) r[k] = o[k]; return r; }
function linhaDoId_(sh, id) {
  var ids = sh.getRange(1, 1, sh.getLastRow(), 1).getValues();
  for (var r = ids.length - 1; r >= 1; r--) if (String(ids[r][0]) === String(id)) return r + 1;
  return -1;
}
function admin_(senha) {
  var certa = PropertiesService.getScriptProperties().getProperty('ADMIN_SENHA');
  if (!certa) throw new Error('Senha de admin não configurada na planilha (propriedade ADMIN_SENHA)');
  if (String(senha || '') !== certa) throw new Error('Senha incorreta');
}
function log_(texto) { aba_('Historico').appendRow([hojeISO_(), texto]); }
function marcaAtualizacao_() { PropertiesService.getScriptProperties().setProperty('ATUALIZADO', hojeISO_()); }
function cores_(v) { return String(v || '').toUpperCase().replace(/[^WUBRGCX]/g, '').split('').filter(function (c, i, a) { return a.indexOf(c) === i; }).join('') || 'C'; }
function deckLimpo_(d) {
  var tier = String(d.tier || 'C').toUpperCase();
  if (!TIERS[tier]) throw new Error('Tier inválido');
  var o = {
    arquetipo: seguro_(linha_(d.arquetipo, 50)),
    deck: seguro_(linha_(d.deck, 50)),
    cores: cores_(d.cores),
    tier: tier,
    tag: seguro_(linha_(d.tag, 30)) || 'Midrange'
  };
  if (!o.arquetipo || !o.deck) throw new Error('Informe o nome do deck e o arquétipo');
  return o;
}

/* ---------------- GET ---------------- */
function doGet(e) {
  try {
    var prm = (e && e.parameter) || {};
    var acao = prm.action || 'all';
    if (acao === 'list') return json_({ ok: true, partidas: ler_('Partidas').map(publico_) });
    if (acao === 'torneios') return json_({ ok: true, torneios: torneios_(prm.cp) });
    if (acao === 'torneio') return json_({ ok: true, torneio: torneio_(prm.id) });
    var hist = ler_('Historico');
    return json_({
      ok: true,
      atualizado: PropertiesService.getScriptProperties().getProperty('ATUALIZADO') || '',
      decks: ler_('Decks').map(publico_),
      listas: ler_('Listas').map(publico_),
      partidas: ler_('Partidas').map(publico_),
      historico: hist.slice(-150)
    });
  } catch (err) {
    return json_({ ok: false, erro: String(err.message || err) });
  }
}

/* ---------------- POST ---------------- */
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    var b = JSON.parse(e.postData.contents);
    var f = ACOES[b.action];
    if (!f) return json_({ ok: false, erro: 'Ação desconhecida' });
    var r = f(b) || {};
    r.ok = true;
    return json_(r);
  } catch (err) {
    return json_({ ok: false, erro: String(err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

var ACOES = {
  /* ----- admin ----- */
  checkSenha: function (b) { admin_(b.senha); },

  importDecks: function (b) {
    admin_(b.senha);
    var sh = aba_('Decks');
    if (sh.getLastRow() > 1) throw new Error('A aba Decks já tem dados');
    var agora = new Date();
    var linhas = (b.decks || []).map(function (d, i) {
      var o = deckLimpo_(d);
      return [Utilities.getUuid().slice(0, 8), o.arquetipo, o.deck, o.cores, o.tier, o.tag, i + 1, agora];
    });
    if (linhas.length) sh.getRange(2, 1, linhas.length, linhas[0].length).setValues(linhas);
    log_('Lista inicial importada: ' + linhas.length + ' decks.');
    marcaAtualizacao_();
    return { importados: linhas.length };
  },

  saveDeck: function (b) {
    admin_(b.senha);
    var sh = aba_('Decks');
    var o = deckLimpo_(b.deck || {});
    var id = String((b.deck && b.deck.id) || '');
    var r = id ? linhaDoId_(sh, id) : -1;
    if (r > 0) {
      var antes = sh.getRange(r, 1, 1, ABAS.Decks.length).getValues()[0];
      var mud = [];
      if (antes[2] !== o.deck) mud.push('renomeado de ' + antes[2]);
      if (String(antes[4]) !== o.tier) mud.push((TIERS[antes[4]] || antes[4]) + ' → ' + TIERS[o.tier]);
      if (antes[1] !== o.arquetipo) mud.push('arquétipo ' + antes[1] + ' → ' + o.arquetipo);
      if (antes[5] !== o.tag) mud.push('estilo ' + antes[5] + ' → ' + o.tag);
      if (antes[3] !== o.cores) mud.push('cores ' + antes[3] + ' → ' + o.cores);
      sh.getRange(r, 2, 1, 5).setValues([[o.arquetipo, o.deck, o.cores, o.tier, o.tag]]);
      sh.getRange(r, 8).setValue(new Date());
      if (mud.length) log_(o.deck + ': ' + mud.join('; ') + '.');
    } else {
      id = Utilities.getUuid().slice(0, 8);
      sh.appendRow([id, o.arquetipo, o.deck, o.cores, o.tier, o.tag, sh.getLastRow(), new Date()]);
      log_('Novo deck: ' + o.deck + ' (' + o.arquetipo + ', ' + TIERS[o.tier] + ').');
    }
    marcaAtualizacao_();
    return { id: id };
  },

  deleteDeck: function (b) {
    admin_(b.senha);
    var sh = aba_('Decks');
    var r = linhaDoId_(sh, b.id);
    if (r < 0) throw new Error('Deck não encontrado');
    var nome = sh.getRange(r, 3).getValue();
    sh.deleteRow(r);
    log_('Deck removido: ' + nome + '.');
    marcaAtualizacao_();
  },

  /* ----- listas ----- */
  addLista: function (b) {
    var l = b.lista || {};
    var o = {
      id: Utilities.getUuid().slice(0, 10),
      deck_id: linha_(l.deck_id, 20),
      deck: seguro_(linha_(l.deck, 50)),
      jogador: seguro_(linha_(l.jogador, 40)),
      titulo: seguro_(linha_(l.titulo, 80)),
      lista: seguro_(txt_(l.lista, 8000)),
      link: linha_(l.link, 300),
      data: dataISO_(l.data),
      registrado_em: new Date(),
      chave: linha_(b.chave, 80)
    };
    if (!o.deck || !o.jogador) throw new Error('Informe o deck e o jogador');
    if (!o.lista && !o.link) throw new Error('Cole a lista ou um link');
    if (o.link && !/^https?:\/\//i.test(o.link)) throw new Error('O link precisa começar com http');
    aba_('Listas').appendRow(ABAS.Listas.map(function (c) { return o[c]; }));
    return { id: o.id };
  },

  deleteLista: function (b) { apagaComChave_('Listas', b); },

  /* ----- partidas ----- */
  add: function (b) {
    var p = b.partida || {};
    var o = {
      id: linha_(p.id, 40) || Utilities.getUuid(),
      data: dataISO_(p.data),
      jogador: seguro_(linha_(p.jogador, 40)),
      deck: seguro_(linha_(p.deck, 50)),
      oponente: seguro_(linha_(p.oponente, 50)),
      resultado: linha_(p.resultado, 1),
      placar: linha_(p.placar, 5),
      evento: seguro_(linha_(p.evento, 40)),
      registrado_em: new Date(),
      chave: linha_(b.chave, 80)
    };
    if (!o.jogador || !o.deck || !o.oponente) throw new Error('Campos obrigatórios faltando');
    if (!{ W: 1, L: 1, D: 1 }[o.resultado]) throw new Error('Resultado inválido');
    aba_('Partidas').appendRow(ABAS.Partidas.map(function (c) { return o[c]; }));
    return { id: o.id };
  },

  'delete': function (b) { apagaComChave_('Partidas', b); }
};

/** Apaga uma linha se a chave do aparelho bater — ou se vier a senha de admin. */
function apagaComChave_(nome, b) {
  var sh = aba_(nome);
  var r = linhaDoId_(sh, b.id);
  if (r < 0) throw new Error('Registro não encontrado');
  if (b.senha) admin_(b.senha);
  else {
    var iChave = ABAS[nome].indexOf('chave') + 1;
    if (!b.chave || String(sh.getRange(r, iChave).getValue()) !== String(b.chave)) throw new Error('Sem permissão para apagar');
  }
  sh.deleteRow(r);
}

/* =====================================================================
 * RESULTADOS DO MTGTOP8 (mtgtop8.com/format?f=PAU)
 * O site não pode ler o mtgtop8 direto do navegador; o script busca
 * e devolve só o necessário. Respostas ficam em cache por algumas horas.
 * ===================================================================== */
var TOP8 = 'https://mtgtop8.com/';

function semTags_(h) {
  return String(h || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#039;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
}
function dataTop8_(d) { // 06/12/26 -> 2026-12-06
  var m = String(d || '').match(/(\d{2})\/(\d{2})\/(\d{2})/);
  return m ? '20' + m[3] + '-' + m[2] + '-' + m[1] : '';
}
function baixar_(url) {
  var r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (pauper-decks site)' } });
  if (r.getResponseCode() !== 200) throw new Error('mtgtop8 respondeu ' + r.getResponseCode());
  return textoDe_(r);
}

function textoDe_(resp) {
  var ct = String((resp.getHeaders() || {})['Content-Type'] || '');
  var cs = (ct.match(/charset=([\w-]+)/i) || [])[1];
  if (!cs) { var head = resp.getContentText('ISO-8859-1').slice(0, 2000); cs = (head.match(/charset=["']?([\w-]+)/i) || [])[1] || 'UTF-8'; }
  return resp.getContentText(cs);
}

/** Lista eventos de Pauper (página cp do mtgtop8). */
function torneios_(cp) {
  cp = Math.max(1, Math.min(20, parseInt(cp, 10) || 1));
  var cache = CacheService.getScriptCache(), ck = 'top8idx_' + cp;
  var c = cache.get(ck);
  if (c) return JSON.parse(c);
  var html = baixar_(TOP8 + 'format?f=PAU&cp=' + cp);
  var linhas = html.split(/<tr/i), vistos = {}, out = [];
  linhas.forEach(function (tr) {
    var re = /<a[^>]*href=["']?[^"'>]*event\?e=(\d+)&(?:amp;)?f=PAU[^>]*>([\s\S]*?)<\/a>/gi, m, id = null, textos = [];
    while ((m = re.exec(tr))) { id = id || m[1]; var t = semTags_(m[2]); if (t) textos.push(t); }
    if (!id || vistos[id]) return;
    var data = dataTop8_(semTags_(tr).match(/\d{2}\/\d{2}\/\d{2}/) ? semTags_(tr).match(/\d{2}\/\d{2}\/\d{2}/)[0] : '');
    if (!data) return;
    vistos[id] = 1;
    var low = tr.toLowerCase();
    out.push({
      id: id,
      nome: textos[0] || 'Evento',
      local: (textos[1] || '').replace(/^@\s*/, ''),
      data: data,
      tipo: /mtgo/.test(low) ? 'online' : /paper/.test(low) ? 'paper' : '',
      estrelas: (tr.match(/star/gi) || []).length
    });
  });
  out.sort(function (a, b) { return b.data.localeCompare(a.data) || Number(b.id) - Number(a.id); });
  if (out.length) cache.put(ck, JSON.stringify(out), 1800);
  return out;
}

/** Lê um evento: colocação, jogador, arquétipo (nome do mtgtop8) e listas. */
function torneio_(id) {
  id = String(id || '').replace(/\D/g, '');
  if (!id) throw new Error('Evento inválido');
  var cache = CacheService.getScriptCache(), ck = 'top8ev_' + id;
  var c = cache.get(ck);
  if (c) return JSON.parse(c);

  var html = baixar_(TOP8 + 'event?e=' + id + '&f=PAU');
  var info = semTags_(html).match(/(\d+)\s+players?\s*-\s*(\d{2}\/\d{2}\/\d{2})/i);
  var tit = html.match(/class=["']?event_title["']?[^>]*>([\s\S]*?)<\/div>/i);
  var titulo = tit ? semTags_(tit[1]) : semTags_((html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1]).replace(/\s*@\s*mtgtop8\.com.*$/i, '');

  // cada link de deck: ...?e=ID&d=DECK&f=PAU  >Nome do arquétipo<
  var re = /<a[^>]*href=["']?[^"'>]*\?e=\d+&(?:amp;)?d=(\d+)&(?:amp;)?f=PAU[^>]*>([\s\S]*?)<\/a>/gi, m, achados = [];
  while ((m = re.exec(html))) achados.push({ d: m[1], nome: semTags_(m[2]), ini: m.index, fim: re.lastIndex });
  var decks = [], vistos = {};
  achados.forEach(function (a, i) {
    if (vistos[a.d] || !a.nome) return;
    var antes = html.slice(i ? achados[i - 1].fim : Math.max(0, a.ini - 800), a.ini);
    var depois = html.slice(a.fim, i + 1 < achados.length ? achados[i + 1].ini : a.fim + 1500);
    var jog = depois.match(/<a[^>]*player=[^>]*>([\s\S]*?)<\/a>/i);
    if (!jog) return;
    var ranks = antes.match(/>\s*(\d{1,3}(?:-\d{1,3})?)\s*</g);
    var pos = ranks ? ranks[ranks.length - 1].replace(/[<>\s]/g, '') : '';
    vistos[a.d] = 1;
    decks.push({ d: a.d, nomeDeck: a.nome, jogador: semTags_(jog[1]), pos: pos });
  });
  if (!decks.length) throw new Error('Não encontrei as listas neste evento (o mtgtop8 pode ter mudado)');

  // baixa as listas no formato MTGO, todas de uma vez
  var reqs = decks.map(function (d) { return { url: TOP8 + 'mtgo?d=' + d.d, muteHttpExceptions: true, headers: { 'User-Agent': 'Mozilla/5.0 (pauper-decks site)' } }; });
  var resps = UrlFetchApp.fetchAll(reqs);
  decks.forEach(function (d, i) {
    var txt = resps[i].getResponseCode() === 200 ? textoDe_(resps[i]) : '';
    var l = lerLista_(txt);
    d.main = l.main; d.side = l.side;
    d.link = TOP8 + 'event?e=' + id + '&d=' + d.d + '&f=PAU';
  });

  var out = {
    id: id,
    url: TOP8 + 'event?e=' + id + '&f=PAU',
    nome: titulo || 'Evento',
    data: info ? dataTop8_(info[2]) : '',
    jogadores: info ? Number(info[1]) : null,
    decks: decks
  };
  var txt = JSON.stringify(out);
  if (txt.length < 95000) cache.put(ck, txt, 21600);
  return out;
}

/** Texto MTGO ("4 Carta", linha em branco ou "Sideboard", sideboard) -> {main, side} */
function lerLista_(txt) {
  var main = [], side = [], alvo = main, n = 0;
  String(txt || '').split(/\r?\n/).forEach(function (l) {
    l = l.trim();
    if (!l) { if (alvo === main && n >= 40) alvo = side; return; }
    if (/^sideboard:?$/i.test(l)) { alvo = side; return; }
    var s = l.match(/^SB:\s*(.*)$/i), dest = alvo;
    if (s) { dest = side; l = s[1]; }
    var m = l.match(/^(\d+)\s+(?:\[[^\]]*\]\s*)?(.+)$/);
    if (!m) return;
    dest.push([Number(m[1]), m[2].trim()]);
    if (dest === main) n += Number(m[1]);
  });
  return { main: main, side: side };
}

/** Rode uma vez pelo editor para testar a leitura do mtgtop8 (veja o log). */
function testarMtgtop8() {
  var lista = torneios_(1);
  Logger.log(lista.length + ' eventos. Primeiros: ' + JSON.stringify(lista.slice(0, 3)));
  if (lista.length) {
    var ev = torneio_(lista[0].id);
    Logger.log(ev.nome + ' — ' + ev.jogadores + ' jogadores, ' + ev.decks.length + ' listas. 1º: ' + JSON.stringify(ev.decks[0]).slice(0, 400));
  }
}
