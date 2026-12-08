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
    var acao = (e && e.parameter && e.parameter.action) || 'all';
    if (acao === 'list') return json_({ ok: true, partidas: ler_('Partidas').map(publico_) });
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
