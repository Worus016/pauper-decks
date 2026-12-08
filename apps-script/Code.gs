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
    if (acao === 'torneios') return json_({ ok: true, torneios: torneios_(prm.mes) });
    if (acao === 'torneio') return json_({ ok: true, torneio: torneio_(prm.url) });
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
 * RESULTADOS DO MTGO (mtgo.com/decklists)
 * O site não pode ler o mtgo.com direto do navegador; o script busca
 * e devolve só o necessário. Respostas ficam em cache por algumas horas.
 * ===================================================================== */
var MTGO = 'https://www.mtgo.com';

function nomeEvento_(slug) {
  return slug.split('-').map(function (p) { return p.charAt(0).toUpperCase() + p.slice(1); }).join(' ');
}

/** Lista os eventos de Pauper de um mês ('AAAA-MM'). */
function torneios_(mes) {
  if (!/^\d{4}-\d{2}$/.test(String(mes || ''))) mes = Utilities.formatDate(new Date(), TZ, 'yyyy-MM');
  var cache = CacheService.getScriptCache(), ck = 'idx_' + mes;
  var c = cache.get(ck);
  if (c) return JSON.parse(c);
  var p = mes.split('-');
  var resp = UrlFetchApp.fetch(MTGO + '/decklists/' + p[0] + '/' + p[1], { muteHttpExceptions: true, followRedirects: true });
  if (resp.getResponseCode() !== 200) throw new Error('mtgo.com respondeu ' + resp.getResponseCode());
  var html = resp.getContentText();
  var re = /\/decklist\/(pauper-[a-z0-9-]*?)-(\d{4})-(\d{2})-(\d{2})(\d+)/g, m, vistos = {}, out = [];
  while ((m = re.exec(html))) {
    var path = m[0];
    if (vistos[path]) continue;
    vistos[path] = 1;
    out.push({ url: path, nome: nomeEvento_(m[1]), data: m[2] + '-' + m[3] + '-' + m[4], tipo: /challenge/.test(m[1]) ? 'challenge' : /league/.test(m[1]) ? 'league' : 'outro' });
  }
  out.sort(function (a, b) { return b.data.localeCompare(a.data) || a.nome.localeCompare(b.nome); });
  // mês atual: cache curto (novos eventos entram durante o dia)
  var atual = mes === Utilities.formatDate(new Date(), TZ, 'yyyy-MM');
  cache.put(ck, JSON.stringify(out), atual ? 1800 : 21600);
  return out;
}

/** Lê um evento: jogadores, colocação e listas. */
function torneio_(url) {
  url = String(url || '');
  if (!/^\/decklist\/pauper-[a-z0-9-]+$/.test(url)) throw new Error('Endereço de evento inválido');
  var cache = CacheService.getScriptCache(), ck = 'ev_' + url.slice(-60);
  var c = cache.get(ck);
  if (c) return JSON.parse(c);

  var resp = UrlFetchApp.fetch(MTGO + url, { muteHttpExceptions: true, followRedirects: true });
  if (resp.getResponseCode() !== 200) throw new Error('mtgo.com respondeu ' + resp.getResponseCode());
  var data = extraiJSON_(resp.getContentText(), 'window.MTGO.decklists.data');
  if (!data) throw new Error('Não encontrei as listas nesta página do MTGO (o site pode ter mudado)');

  var rank = {};
  (data.standings || []).forEach(function (s) { rank[String(s.login_name || '').toLowerCase()] = { pos: Number(s.rank) || 0, pontos: s.score }; });
  var placar = {};
  (data.winloss || []).forEach(function (w) { placar[String(w.loginid)] = w; });

  function cartas(lista) {
    var m = {}, ord = [];
    (lista || []).forEach(function (c) {
      var nome = (c.card_attributes && c.card_attributes.card_name) || c.card_name || '';
      var q = Number(c.qty) || 0;
      if (!nome || !q) return;
      if (!(nome in m)) { m[nome] = 0; ord.push(nome); }
      m[nome] += q;
    });
    return ord.map(function (n) { return [m[n], n]; });
  }

  var decks = (data.decklists || []).map(function (d) {
    var jog = d.player || d.login_name || '';
    var r = rank[jog.toLowerCase()] || {};
    var w = d.wins ? { v: Number(d.wins.wins) || 0, d: Number(d.wins.losses) || 0 } : (placar[String(d.loginid)] ? { v: Number(placar[String(d.loginid)].wins) || 0, d: Number(placar[String(d.loginid)].losses) || 0 } : null);
    return { jogador: jog, pos: r.pos || 0, vd: w, main: cartas(d.main_deck), side: cartas(d.sideboard_deck) };
  });
  decks.sort(function (a, b) { return (a.pos || 999) - (b.pos || 999) || a.jogador.localeCompare(b.jogador); });

  var m2 = url.match(/\/decklist\/(pauper-[a-z0-9-]*?)-(\d{4})-(\d{2})-(\d{2})\d+$/);
  var out = {
    url: url,
    nome: data.description || (m2 ? nomeEvento_(m2[1]) : 'Evento'),
    data: m2 ? m2[2] + '-' + m2[3] + '-' + m2[4] : '',
    tipo: /challenge/.test(url) ? 'challenge' : /league/.test(url) ? 'league' : 'outro',
    decks: decks
  };
  var txt = JSON.stringify(out);
  if (txt.length < 95000) cache.put(ck, txt, 21600);
  return out;
}

/** Acha "marcador = {...}" no HTML e devolve o objeto (contando chaves, respeitando strings). */
function extraiJSON_(html, marcador) {
  var i = html.indexOf(marcador);
  if (i < 0) return null;
  var ini = html.indexOf('{', i);
  if (ini < 0) return null;
  var nivel = 0, emStr = false, esc = false;
  for (var j = ini; j < html.length; j++) {
    var ch = html.charAt(j);
    if (emStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') emStr = false;
      continue;
    }
    if (ch === '"') emStr = true;
    else if (ch === '{') nivel++;
    else if (ch === '}') { nivel--; if (nivel === 0) return JSON.parse(html.slice(ini, j + 1)); }
  }
  return null;
}

/** Rode uma vez pelo editor para testar a leitura do MTGO (veja o log). */
function testarMTGO() {
  var lista = torneios_();
  Logger.log(lista.length + ' eventos: ' + JSON.stringify(lista.slice(0, 3)));
  if (lista.length) {
    var ev = torneio_(lista[0].url);
    Logger.log(ev.nome + ' — ' + ev.decks.length + ' listas. 1º: ' + JSON.stringify(ev.decks[0]).slice(0, 300));
  }
}
