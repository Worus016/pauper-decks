/**
 * Backend do site Decks Pauper (GitHub Pages + Google Sheets).
 *
 * Abas criadas automaticamente nesta planilha:
 *   Decks      – classificação dos decks (editável pelo site com senha de admin)
 *   Listas     – listas de deck enviadas pelos jogadores
 *   Partidas   – registro de partidas
 *   Historico  – log automático das mudanças nos decks
 *   Eventos    – eventos do mtgtop8 já processados pela sincronização
 *   Pendentes  – listas do mtgtop8 cujo arquétipo ainda não tem deck associado
 *   Usuarios   – contas do site (senha guardada só como hash; a 1ª conta vira admin)
 *
 * SINCRONIZAÇÃO AUTOMÁTICA: rode uma vez a função instalarSincronizacao
 *
 * SENHA DE ADMIN: Configurações do projeto (engrenagem) > Propriedades do script >
 *   Adicionar propriedade:  ADMIN_SENHA  =  sua senha
 *
 * Implantar: Implantar > Gerenciar implantações > lápis > Versão: Nova versão
 *   (Executar como: Eu • Quem pode acessar: Qualquer pessoa)
 */

var ABAS = {
  Decks: ['id', 'arquetipo', 'deck', 'cores', 'tier', 'tag', 'ordem', 'atualizado_em', 'apelidos'],
  Listas: ['id', 'deck_id', 'deck', 'jogador', 'titulo', 'lista', 'link', 'data', 'registrado_em', 'chave', 'origem', 'usuario_id'],
  Pendentes: ['id', 'arquetipo_top8', 'jogador', 'titulo', 'lista', 'link', 'data'],
  Eventos: ['id', 'nome', 'data', 'listas', 'salvas', 'pendentes', 'processado_em'],
  Partidas: ['id', 'data', 'jogador', 'deck', 'oponente', 'resultado', 'placar', 'evento', 'registrado_em', 'chave', 'usuario_id'],
  Usuarios: ['id', 'nick', 'hash', 'sal', 'papel', 'status', 'criado_em', 'ultimo_login'],
  Historico: ['data', 'texto']
};
var OCULTAS = { chave: true, registrado_em: true, atualizado_em: true, hash: true, sal: true };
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
  } else if (!COLS_OK[nome]) {
    // versões novas do script podem acrescentar colunas no fim
    var cab = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0];
    ABAS[nome].forEach(function (c) {
      if (cab.indexOf(c) < 0) { sh.getRange(1, cab.length + 1).setValue(c).setFontWeight('bold'); cab.push(c); }
    });
  }
  COLS_OK[nome] = true;
  return sh;
}
var COLS_OK = {};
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
/** Exige administrador: usuário logado com papel admin (ou a senha antiga ADMIN_SENHA). */
function admin_(b) {
  b = b || {};
  if (b.token) {
    var u = usuarioDoToken_(b.token);
    if (u.papel !== 'admin') throw new Error('Só administradores podem fazer isso');
    return u;
  }
  var certa = PropertiesService.getScriptProperties().getProperty('ADMIN_SENHA');
  if (certa && b.senha && String(b.senha) === certa) return { id: 'admin', nick: 'admin', papel: 'admin' };
  throw new Error('Entre com uma conta de administrador');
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
    tag: seguro_(linha_(d.tag, 30)) || 'Midrange',
    apelidos: seguro_(linha_(d.apelidos, 300))
  };
  if (!o.arquetipo || !o.deck) throw new Error('Informe o nome do deck e o arquétipo');
  return o;
}

/* ---------------- GET ---------------- */
/** Leitura aberta foi desligada: tudo exige login (veja a ação "carregar"). */
function doGet(e) {
  return json_({ ok: false, erro: 'Entre na sua conta para ver o site', login: true });
}

function dadosDoSite_() {
  var props = PropertiesService.getScriptProperties();
  return {
    atualizado: props.getProperty('ATUALIZADO') || '',
    decks: ler_('Decks').map(publico_),
    listas: ler_('Listas').map(publico_),
    partidas: ler_('Partidas').map(publico_),
    historico: ler_('Historico').slice(-150),
    pendentes: resumoPendentes_(),
    sync: props.getProperty('ULTIMA_SYNC') || ''
  };
}

/* ---------------- POST ---------------- */
var SO_LEITURA = { carregar: 1, torneios: 1, torneio: 1, eu: 1, login: 1 };
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var b = JSON.parse(e.postData.contents);
    if (!SO_LEITURA[b.action]) lock.waitLock(15000);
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
  checkSenha: function (b) { admin_(b); },

  importDecks: function (b) {
    admin_(b);
    var sh = aba_('Decks');
    if (sh.getLastRow() > 1) throw new Error('A aba Decks já tem dados');
    var agora = new Date();
    var linhas = (b.decks || []).map(function (d, i) {
      var o = deckLimpo_(d);
      return [Utilities.getUuid().slice(0, 8), o.arquetipo, o.deck, o.cores, o.tier, o.tag, i + 1, agora, o.apelidos];
    });
    if (linhas.length) sh.getRange(2, 1, linhas.length, linhas[0].length).setValues(linhas);
    log_('Lista inicial importada: ' + linhas.length + ' decks.');
    marcaAtualizacao_();
    return { importados: linhas.length };
  },

  saveDeck: function (b) {
    admin_(b);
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
      sh.getRange(r, 8, 1, 2).setValues([[new Date(), o.apelidos]]);
      if (mud.length) log_(o.deck + ': ' + mud.join('; ') + '.');
    } else {
      id = Utilities.getUuid().slice(0, 8);
      sh.appendRow([id, o.arquetipo, o.deck, o.cores, o.tier, o.tag, sh.getLastRow(), new Date(), o.apelidos]);
      log_('Novo deck: ' + o.deck + ' (' + o.arquetipo + ', ' + TIERS[o.tier] + ').');
    }
    marcaAtualizacao_();
    return { id: id };
  },

  deleteDeck: function (b) {
    admin_(b);
    var sh = aba_('Decks');
    var r = linhaDoId_(sh, b.id);
    if (r < 0) throw new Error('Deck não encontrado');
    var nome = sh.getRange(r, 3).getValue();
    sh.deleteRow(r);
    log_('Deck removido: ' + nome + '.');
    marcaAtualizacao_();
  },

  /* ----- sincronização mtgtop8 ----- */
  sync: function (b) { admin_(b); return b.reprocessar ? reprocessar_() : sincronizar_(); },

  associar: function (b) {
    admin_(b);
    var nome = linha_(b.arquetipo_top8, 80);
    if (!nome) throw new Error('Informe o arquétipo do mtgtop8');
    var sh = aba_('Decks'), r = linhaDoId_(sh, b.deckId);
    if (r < 0) throw new Error('Deck não encontrado');
    var iAp = ABAS.Decks.indexOf('apelidos') + 1;
    var deckNome = sh.getRange(r, 3).getValue();
    // nome genérico (= arquétipo com vários decks, ex.: "Tron") não vira apelido fixo
    var generico = generico_(nome);
    if (!generico) {
      var aps = String(sh.getRange(r, iAp).getValue() || '').split(',').map(function (x) { return x.trim(); }).filter(String);
      if (aps.map(norm_).indexOf(norm_(nome)) < 0) aps.push(nome);
      sh.getRange(r, iAp).setValue(aps.join(', '));
    }
    var n = moverPendentes_(nome, String(b.deckId), deckNome, b.ids);
    log_('mtgtop8 "' + nome + '" → ' + deckNome + (generico ? ' (' + n + ' listas)' : ' (apelido criado, ' + n + ' listas)') + '.');
    return { movidas: n, apelido: !generico };
  },

  ignorar: function (b) {
    admin_(b);
    var nome = linha_(b.arquetipo_top8, 80);
    var props = PropertiesService.getScriptProperties();
    var ign = JSON.parse(props.getProperty('IGNORAR') || '[]');
    if (ign.indexOf(norm_(nome)) < 0) ign.push(norm_(nome));
    props.setProperty('IGNORAR', JSON.stringify(ign));
    return { removidas: moverPendentes_(nome, null, null) };
  },

  /* ----- listas ----- */
  addLista: function (b) {
    var u = usuarioDoToken_(b.token);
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
      chave: linha_(b.chave, 80),
      origem: 'site',
      usuario_id: u.id
    };
    if (!o.jogador) o.jogador = u.nick;
    if (!o.deck || !o.jogador) throw new Error('Informe o deck e o jogador');
    if (!o.lista && !o.link) throw new Error('Cole a lista ou um link');
    if (o.link && !/^https?:\/\//i.test(o.link)) throw new Error('O link precisa começar com http');
    aba_('Listas').appendRow(ABAS.Listas.map(function (c) { return o[c]; }));
    return { id: o.id };
  },

  deleteLista: function (b) { apagaComDono_('Listas', b); },

  /** admin: corrige o deck de uma lista (e confirma a classificação) */
  moverLista: function (b) {
    admin_(b);
    var shL = aba_('Listas'), r = linhaDoId_(shL, b.id);
    if (r < 0) throw new Error('Lista não encontrada');
    var shD = aba_('Decks'), rd = linhaDoId_(shD, b.deckId);
    if (rd < 0) throw new Error('Deck não encontrado');
    var nome = shD.getRange(rd, 3).getValue();
    shL.getRange(r, 2, 1, 2).setValues([[String(b.deckId), nome]]);
    var iOr = ABAS.Listas.indexOf('origem') + 1, or = String(shL.getRange(r, iOr).getValue() || '');
    if (/^mtgtop8/.test(or)) shL.getRange(r, iOr).setValue('mtgtop8');
    return { deck: nome };
  },

  /* ----- partidas ----- */
  add: function (b) {
    var u = usuarioDoToken_(b.token);
    var p = b.partida || {};
    var o = {
      id: linha_(p.id, 40) || Utilities.getUuid(),
      data: dataISO_(p.data),
      jogador: seguro_(u.nick), // a partida é sempre de quem está logado
      deck: seguro_(linha_(p.deck, 50)),
      oponente: seguro_(linha_(p.oponente, 50)),
      resultado: linha_(p.resultado, 1),
      placar: linha_(p.placar, 5),
      evento: seguro_(linha_(p.evento, 40)),
      registrado_em: new Date(),
      chave: linha_(b.chave, 80),
      usuario_id: u.id
    };
    if (!o.jogador || !o.deck || !o.oponente) throw new Error('Campos obrigatórios faltando');
    if (!{ W: 1, L: 1, D: 1 }[o.resultado]) throw new Error('Resultado inválido');
    aba_('Partidas').appendRow(ABAS.Partidas.map(function (c) { return o[c]; }));
    return { id: o.id };
  },

  'delete': function (b) { apagaComDono_('Partidas', b); },

  /* ----- leitura (só logado) ----- */
  carregar: function (b) { var u = usuarioDoToken_(b.token); var d = dadosDoSite_(); d.usuario = publicoUsuario_(u); return d; },
  torneios: function (b) { usuarioDoToken_(b.token); return { torneios: torneios_(b.cp) }; },
  torneio: function (b) { usuarioDoToken_(b.token); return { torneio: torneio_(b.id) }; },

  /* ----- contas ----- */
  cadastrar: function (b) {
    var nick = linha_(b.nick, 30), senha = String(b.senha || '');
    if (!/^[\wÀ-ÿ .\-]{3,30}$/.test(nick)) throw new Error('Nick: 3 a 30 letras, números, espaço, ponto, hífen ou _');
    if (senha.length < 6) throw new Error('A senha precisa ter pelo menos 6 caracteres');
    var sh = aba_('Usuarios'), us = ler_('Usuarios');
    if (us.some(function (x) { return norm_(x.nick) === norm_(nick); })) throw new Error('Esse nick já tem conta — use Entrar');
    var sal = Utilities.getUuid(), papel = us.length ? 'jogador' : 'admin'; // a 1ª conta é a do dono
    var u = { id: Utilities.getUuid().slice(0, 12), nick: seguro_(nick), hash: hashSenha_(senha, sal), sal: sal, papel: papel, status: 'ativo', criado_em: new Date(), ultimo_login: new Date() };
    sh.appendRow(ABAS.Usuarios.map(function (c) { return u[c]; }));
    if (papel === 'admin') log_('Primeira conta criada (' + nick + ') — administradora.');
    return sessao_(u);
  },

  login: function (b) {
    var nick = linha_(b.nick, 30), senha = String(b.senha || '');
    var sh = aba_('Usuarios'), vals = sh.getDataRange().getValues();
    for (var r = 1; r < vals.length; r++) {
      var u = linhaUsuario_(vals[r]);
      if (norm_(u.nick) !== norm_(nick)) continue;
      if (u.hash !== hashSenha_(senha, u.sal)) break;
      if (u.status !== 'ativo') throw new Error('Esta conta está bloqueada. Fale com o administrador.');
      sh.getRange(r + 1, ABAS.Usuarios.indexOf('ultimo_login') + 1).setValue(new Date());
      return sessao_(u);
    }
    Utilities.sleep(600); // dificulta tentativa e erro
    throw new Error('Nick ou senha incorretos');
  },

  eu: function (b) { var u = usuarioDoToken_(b.token); return { usuario: publicoUsuario_(u) }; },

  trocarSenha: function (b) {
    var u = usuarioDoToken_(b.token);
    if (u.hash !== hashSenha_(String(b.atual || ''), u.sal)) throw new Error('Senha atual incorreta');
    if (String(b.nova || '').length < 6) throw new Error('A nova senha precisa ter pelo menos 6 caracteres');
    var sal = Utilities.getUuid();
    var sh = aba_('Usuarios'), r = linhaDoId_(sh, u.id);
    sh.getRange(r, 3, 1, 2).setValues([[hashSenha_(String(b.nova), sal), sal]]);
  },

  usuarios: function (b) {
    admin_(b);
    return { usuarios: ler_('Usuarios').map(function (u) { return publicoUsuario_(u, true); }) };
  },

  setUsuario: function (b) {
    var eu = admin_(b);
    var sh = aba_('Usuarios'), r = linhaDoId_(sh, b.id);
    if (r < 0) throw new Error('Usuário não encontrado');
    if (String(b.id) === String(eu.id) && (b.papel === 'jogador' || b.status === 'bloqueado')) throw new Error('Você não pode tirar o próprio acesso de admin');
    if (b.papel) { if (!{ admin: 1, jogador: 1 }[b.papel]) throw new Error('Papel inválido'); sh.getRange(r, ABAS.Usuarios.indexOf('papel') + 1).setValue(b.papel); }
    if (b.status) { if (!{ ativo: 1, bloqueado: 1 }[b.status]) throw new Error('Status inválido'); sh.getRange(r, ABAS.Usuarios.indexOf('status') + 1).setValue(b.status); }
    if (b.novaSenha) {
      if (String(b.novaSenha).length < 6) throw new Error('A senha precisa ter pelo menos 6 caracteres');
      var sal = Utilities.getUuid();
      sh.getRange(r, 3, 1, 2).setValues([[hashSenha_(String(b.novaSenha), sal), sal]]);
    }
  }
};

/* =====================================================================
 * CONTAS: senha com hash (HMAC-SHA256 repetido) e token assinado
 * O token vale 30 dias e é conferido a cada pedido (conta bloqueada
 * ou rebaixada perde o acesso na hora).
 * ===================================================================== */
function segredo_() {
  var props = PropertiesService.getScriptProperties();
  var s = props.getProperty('SEGREDO_TOKEN');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('SEGREDO_TOKEN', s); }
  return s;
}
function b64_(bytes) { return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, ''); }
function hashSenha_(senha, sal) {
  var h = senha;
  for (var i = 0; i < 300; i++) h = b64_(Utilities.computeHmacSha256Signature(h, sal + segredoSenha_()));
  return h;
}
function segredoSenha_() { return 'pauper-decks'; } // fixo: trocar invalidaria todas as senhas
function linhaUsuario_(l) { var o = {}; ABAS.Usuarios.forEach(function (c, i) { o[c] = l[i]; }); o.id = String(o.id); o.nick = String(o.nick); return o; }
function publicoUsuario_(u, completo) {
  var o = { id: String(u.id), nick: String(u.nick), papel: u.papel };
  if (completo) { o.status = u.status; o.criado_em = dataISO_(u.criado_em); o.ultimo_login = u.ultimo_login ? Utilities.formatDate(new Date(u.ultimo_login), TZ, 'dd/MM/yyyy HH:mm') : ''; }
  return o;
}
function sessao_(u) {
  var corpo = b64_(Utilities.newBlob(JSON.stringify({ u: String(u.id), exp: Date.now() + 30 * 864e5 })).getBytes());
  var sig = b64_(Utilities.computeHmacSha256Signature(corpo, segredo_()));
  return { token: corpo + '.' + sig, usuario: publicoUsuario_(u) };
}
function usuarioDoToken_(token) {
  var partes = String(token || '').split('.');
  if (partes.length !== 2) throw new Error('Entre na sua conta para continuar');
  var sig = b64_(Utilities.computeHmacSha256Signature(partes[0], segredo_()));
  if (sig !== partes[1]) throw new Error('Sessão inválida — entre de novo');
  var dados = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0] + '==='.slice((partes[0].length + 3) % 4))).getDataAsString());
  if (dados.exp < Date.now()) throw new Error('Sua sessão expirou — entre de novo');
  var sh = aba_('Usuarios'), r = linhaDoId_(sh, dados.u);
  if (r < 0) throw new Error('Conta não encontrada');
  var u = linhaUsuario_(sh.getRange(r, 1, 1, ABAS.Usuarios.length).getValues()[0]);
  if (u.status !== 'ativo') throw new Error('Esta conta está bloqueada');
  return u;
}

/** Apaga se for de quem pediu (conta), se for admin, ou pela chave antiga do aparelho. */
function apagaComDono_(nome, b) {
  var sh = aba_(nome);
  var r = linhaDoId_(sh, b.id);
  if (r < 0) throw new Error('Registro não encontrado');
  var ok = false;
  if (b.token) {
    var u = usuarioDoToken_(b.token);
    var iU = ABAS[nome].indexOf('usuario_id') + 1;
    ok = u.papel === 'admin' || String(sh.getRange(r, iU).getValue()) === String(u.id);
  }
  if (!ok && b.chave) {
    var iChave = ABAS[nome].indexOf('chave') + 1;
    ok = String(sh.getRange(r, iChave).getValue()) === String(b.chave);
  }
  if (!ok && b.senha) { admin_(b); ok = true; }
  if (!ok) throw new Error('Você só pode apagar o que você mesmo enviou');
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

/** Lista eventos de Pauper (página cp do mtgtop8). meta 145 = "Last 2 Months". */
var META_PERIODO = 145;
function torneios_(cp) {
  cp = Math.max(1, Math.min(30, parseInt(cp, 10) || 1));
  var cache = CacheService.getScriptCache(), ck = 'top8idx_' + META_PERIODO + '_' + cp;
  var c = cache.get(ck);
  if (c) return JSON.parse(c);
  var html = baixar_(TOP8 + 'format?f=PAU&meta=' + META_PERIODO + '&cp=' + cp);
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
    var nomeJog = jog ? semTags_(jog[1]) : semTags_(depois.slice(0, 300)).split(/\s{2,}|\|/)[0].slice(0, 40);
    var ranks = antes.match(/>\s*(\d{1,3}(?:-\d{1,3})?)\s*</g);
    var pos = ranks ? ranks[ranks.length - 1].replace(/[<>\s]/g, '') : '';
    if (!pos) { var dep = depois.match(/>\s*(\d{1,3}(?:-\d{1,3})?)\s*</); if (dep) pos = dep[1]; }
    if (!pos) pos = String(decks.length + 1); // ordem em que aparecem na página
    vistos[a.d] = 1;
    decks.push({ d: a.d, nomeDeck: a.nome, jogador: nomeJog || '?', pos: pos });
  });
  if (!decks.length) throw new Error('Não encontrei as listas neste evento (o mtgtop8 pode ter mudado)');

  // baixa as listas no formato MTGO, todas de uma vez
  function arq(d) { return ('Pauper_' + d.nomeDeck + '_by_' + d.jogador).replace(/[^A-Za-z0-9_]+/g, '_'); }
  function req(tipo, d) { return { url: TOP8 + tipo + '?d=' + d.d + '&f=' + encodeURIComponent(arq(d)), muteHttpExceptions: true, headers: { 'User-Agent': 'Mozilla/5.0 (pauper-decks site)' } }; }
  var resps = UrlFetchApp.fetchAll(decks.map(function (d) { return req('mtgo', d); }));
  var falt = [];
  decks.forEach(function (d, i) {
    var txt = resps[i].getResponseCode() === 200 ? textoDe_(resps[i]) : '';
    var l = lerLista_(txt);
    d.main = l.main; d.side = l.side;
    d.link = TOP8 + 'event?e=' + id + '&d=' + d.d + '&f=PAU';
    if (!d.main.length) falt.push(d);
  });
  // plano B: formato .dec ("4 [SET] Carta" / "SB: ...")
  if (falt.length) {
    var r2 = UrlFetchApp.fetchAll(falt.map(function (d) { return req('dec', d); }));
    falt.forEach(function (d, i) {
      var l = lerLista_(r2[i].getResponseCode() === 200 ? textoDe_(r2[i]) : '');
      d.main = l.main; d.side = l.side;
    });
  }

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
    if (/^\/\//.test(l)) return;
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


/* =====================================================================
 * SINCRONIZAÇÃO AUTOMÁTICA: mtgtop8 -> aba Listas
 * Classifica cada lista pelo arquétipo informado no mtgtop8:
 *   1) nome igual ao de um deck, ou a um dos seus "apelidos"
 *   2) mesmo nome "normalizado" (ex.: Mono-Blue Terror = Blue Terror)
 *   3) nome igual a um arquétipo da classificação (ex.: "Affinity"):
 *      se o arquétipo tem 1 deck, vai para ele; se tem vários, compara a
 *      lista com as listas já salvas de cada deck
 *   4) senão, vai para a aba Pendentes (associe pelo site uma vez)
 * ===================================================================== */
var SYNC = {
  dias: 30,          // busca eventos dos últimos N dias
  maxPaginas: 15,    // limite de páginas do mtgtop8 (20 eventos cada)
  tempoMax: 270,     // segundos por execução (o Google corta em 360)
  topAte: 8,         // salva só até o 8º lugar
  // CONFIRMAÇÃO: % mínimo de cartas do main iguais a uma lista já salva do deck
  // para classificar pela comparação (ex.: 0.80 = 48 de 60 cartas iguais)
  confirmacao: 0.80,
  // true = toda lista entra em algum deck: abaixo do % de confirmação vai para o
  // deck mais parecido, marcada como estimativa (origem "mtgtop8~62" = 62%)
  classificarTudo: true
};

function norm_(s) {
  return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
}
var CORES_PAL = { blue: 'u', azul: 'u', red: 'r', black: 'b', white: 'w', green: 'g' };
function chaveNome_(s) {
  return norm_(s).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(function (t) { return t && t !== 'mono' && t !== 'the'; })
    .map(function (t) { return CORES_PAL[t] || t; }).sort().join(' ');
}
// posição desconhecida conta como dentro do Top 8 (o mtgtop8 já lista os melhores primeiro)
function posNum_(p) { var m = String(p || '').match(/\d+/); return m ? Number(m[0]) : 0; }

function lerTexto_(txt) { // "4 Carta" ... "Sideboard" ... -> vetor do main
  var v = {}, side = false;
  String(txt || '').split(/\r?\n/).forEach(function (l) {
    l = l.trim();
    if (/^sideboard:?$/i.test(l)) { side = true; return; }
    if (side) return;
    var m = l.match(/^(\d+)\s+(.+)$/);
    if (m) v[m[2].toLowerCase()] = (v[m[2].toLowerCase()] || 0) + Number(m[1]);
  });
  return v;
}
/** % de cartas do main em comum: soma de min(qtd) ÷ maior total (60 de 60 = 1) */
function coincidencia_(a, b) {
  var comum = 0, ta = 0, tb = 0, k;
  for (k in a) { ta += a[k]; if (b[k]) comum += Math.min(a[k], b[k]); }
  for (k in b) tb += b[k];
  var t = Math.max(ta, tb);
  return t ? comum / t : 0;
}
function textoLista_(main, side) {
  var t = main.map(function (c) { return c[0] + ' ' + c[1]; }).join('\n');
  if (side && side.length) t += '\n\nSideboard\n' + side.map(function (c) { return c[0] + ' ' + c[1]; }).join('\n');
  return t;
}

function mapaClassificacao_() {
  var decks = ler_('Decks');
  var porNome = {}, porChave = {}, porArq = {};
  decks.forEach(function (d) {
    var nomes = [d.deck].concat(String(d.apelidos || '').split(','));
    nomes.forEach(function (n) { if (norm_(n)) { porNome[norm_(n)] = d; porChave[chaveNome_(n)] = porChave[chaveNome_(n)] || d; } });
    var a = norm_(d.arquetipo); (porArq[a] = porArq[a] || []).push(d);
  });
  var refs = {};
  ler_('Listas').forEach(function (l) {
    if (!l.lista) return;
    var id = String(l.deck_id);
    (refs[id] = refs[id] || []).push(lerTexto_(l.lista));
  });
  return { porNome: porNome, porChave: porChave, porArq: porArq, refs: refs, todos: decks };
}

/** -> { deck, conf: true/false, pct } ou null */
function classificar_(nomeTop8, main, mapa) {
  var n = norm_(nomeTop8);
  if (mapa.porNome[n]) return { deck: mapa.porNome[n], conf: true, pct: 100 };
  if (mapa.porChave[chaveNome_(nomeTop8)]) return { deck: mapa.porChave[chaveNome_(nomeTop8)], conf: true, pct: 100 };
  var grupo = mapa.porArq[n];
  if (grupo && grupo.length === 1) return { deck: grupo[0], conf: true, pct: 100 };
  var v = {}; main.forEach(function (c) { v[c[1].toLowerCase()] = (v[c[1].toLowerCase()] || 0) + c[0]; });
  function melhor(cands) {
    var best = null, bestS = 0;
    cands.forEach(function (d) {
      (mapa.refs[String(d.id)] || []).forEach(function (ref) {
        var s = coincidencia_(v, ref);
        if (s > bestS) { bestS = s; best = d; }
      });
    });
    return { deck: best, s: bestS };
  }
  // nome genérico: primeiro dentro do arquétipo; depois em todos
  var m = grupo ? melhor(grupo) : { deck: null, s: 0 };
  if (!m.deck || m.s < SYNC.confirmacao) { var m2 = melhor(mapa.todos); if (m2.s > m.s) m = m2; }
  if (m.deck && m.s >= SYNC.confirmacao) return { deck: m.deck, conf: true, pct: Math.round(m.s * 100) };
  if (!SYNC.classificarTudo) return null;
  // estimativa: deck mais parecido; sem listas de referência, pelo nome
  if (grupo && (!m.deck || m.s < 0.3)) { var g = melhor(grupo); return { deck: g.deck || grupo[0], conf: false, pct: Math.round(g.s * 100) }; }
  if (m.deck) return { deck: m.deck, conf: false, pct: Math.round(m.s * 100) };
  var tk = chaveNome_(nomeTop8).split(' '), bestD = null, bestJ = 0;
  mapa.todos.forEach(function (d) {
    var td = chaveNome_(d.deck).split(' '), c = tk.filter(function (t) { return td.indexOf(t) > -1; }).length;
    var j = c / (tk.length + td.length - c || 1);
    if (j > bestJ) { bestJ = j; bestD = d; }
  });
  return bestD ? { deck: bestD, conf: false, pct: 0 } : null;
}
function origem_(cl) { return cl.conf ? 'mtgtop8' : 'mtgtop8~' + cl.pct; }

function sincronizar_() {
  if (aba_('Decks').getLastRow() < 2) importarDoGithub_();
  var props = PropertiesService.getScriptProperties();
  var ignorar = JSON.parse(props.getProperty('IGNORAR') || '[]');
  var feitos = {};
  ler_('Eventos').forEach(function (e) { feitos[String(e.id)] = 1; });
  var links = {};
  ler_('Listas').forEach(function (l) { if (l.link) links[l.link] = 1; });
  ler_('Pendentes').forEach(function (l) { if (l.link) links[l.link] = 1; });

  var inicio = Date.now();
  var limite = Utilities.formatDate(new Date(Date.now() - SYNC.dias * 864e5), TZ, 'yyyy-MM-dd');
  var eventos = [], vistos = {}, erroIndice = '';
  for (var cp = 1; cp <= SYNC.maxPaginas; cp++) {
    var pag;
    try { pag = torneios_(cp); } catch (e) { erroIndice = String(e.message || e); break; }
    if (!pag.length) break;
    var novosNaPag = 0;
    pag.forEach(function (e) { if (!vistos[e.id]) { vistos[e.id] = 1; novosNaPag++; if (e.data >= limite) eventos.push(e); } });
    if (!novosNaPag) break; // página repetida = acabou
    if (pag[pag.length - 1].data < limite) break; // já passou dos N dias
  }
  if (!eventos.length && erroIndice) throw new Error('Não consegui ler a lista de eventos do mtgtop8: ' + erroIndice);
  var pendentesEv = eventos.filter(function (e) { return !feitos[String(e.id)]; });
  var mapa = mapaClassificacao_();
  var shL = aba_('Listas'), shP = aba_('Pendentes'), shE = aba_('Eventos');
  var reclass = SYNC.classificarTudo ? reclassificarPendentes_(mapa, ignorar) : 0;
  var tot = { encontrados: eventos.length, eventos: 0, salvas: reclass, pendentes: 0, falhas: 0, restantes: 0, semLista: 0, erro: '' };

  pendentesEv.forEach(function (ev, i) {
    if ((Date.now() - inicio) / 1000 > SYNC.tempoMax) { tot.restantes++; return; }
    if (i) Utilities.sleep(700); // gentil com o mtgtop8
    var t;
    try { t = torneio_(ev.id); } catch (err) { tot.falhas++; tot.erro = ev.nome + ': ' + String(err.message || err); return; } // tenta de novo na próxima execução
    var salvas = 0, pend = 0;
    var linhasL = [], linhasP = [];
    t.decks.forEach(function (dk) {
      if (posNum_(dk.pos) > SYNC.topAte) return;
      if (!dk.main.length) { tot.semLista++; return; }
      if (links[dk.link]) return;
      links[dk.link] = 1;
      var titulo = seguro_(linha_(t.nome, 70) + (dk.pos ? ' — ' + dk.pos + 'º' : ''));
      var texto = seguro_(textoLista_(dk.main, dk.side));
      var jog = seguro_(linha_(dk.jogador, 40));
      var cl = classificar_(dk.nomeDeck, dk.main, mapa);
      if (cl && ignorar.indexOf(norm_(dk.nomeDeck)) < 0) {
        var deck = cl.deck;
        linhasL.push([Utilities.getUuid().slice(0, 10), deck.id, deck.deck, jog, titulo, texto, dk.link, t.data || ev.data, new Date(), '', origem_(cl)]);
        salvas++;
        // só listas confirmadas viram referência para as próximas
        if (cl.conf) (mapa.refs[String(deck.id)] = mapa.refs[String(deck.id)] || []).push(lerTexto_(texto));
      } else if (ignorar.indexOf(norm_(dk.nomeDeck)) < 0) {
        linhasP.push([Utilities.getUuid().slice(0, 10), seguro_(linha_(dk.nomeDeck, 80)), jog, titulo, texto, dk.link, t.data || ev.data]);
        pend++;
      }
    });
    if (linhasL.length) shL.getRange(shL.getLastRow() + 1, 1, linhasL.length, linhasL[0].length).setValues(linhasL);
    if (linhasP.length) shP.getRange(shP.getLastRow() + 1, 1, linhasP.length, linhasP[0].length).setValues(linhasP);
    shE.appendRow([ev.id, seguro_(linha_(t.nome, 100)), t.data || ev.data, t.decks.length, salvas, pend, new Date()]);
    tot.eventos++; tot.salvas += salvas; tot.pendentes += pend;
  });
  var resumo = Utilities.formatDate(new Date(), TZ, 'dd/MM HH:mm') + ' — ' + tot.encontrados + ' eventos nos últimos ' + SYNC.dias + ' dias, ' +
    tot.eventos + ' processados agora, ' + tot.salvas + ' listas salvas, ' + tot.pendentes + ' pendentes' +
    (tot.restantes ? ', ' + tot.restantes + ' ficam para a próxima' : '') + (tot.semLista ? ', ' + tot.semLista + ' sem lista para baixar' : '') + (tot.falhas ? ', ' + tot.falhas + ' com erro (' + tot.erro + ')' : '');
  props.setProperty('ULTIMA_SYNC', resumo);
  tot.resumo = resumo;
  if (tot.salvas) log_('mtgtop8: ' + tot.salvas + ' listas salvas automaticamente (' + tot.eventos + ' eventos).');
  return tot;
}

/** Tenta classificar o que ficou em Pendentes (usado com classificarTudo). */
function reclassificarPendentes_(mapa, ignorar) {
  var sh = aba_('Pendentes'), vals = sh.getDataRange().getValues(), mover = [], apagar = [];
  for (var r = vals.length - 1; r >= 1; r--) {
    if (ignorar.indexOf(norm_(vals[r][1])) > -1) continue;
    var main = [], side = false;
    String(vals[r][4]).split(/\r?\n/).forEach(function (l) {
      if (/^sideboard/i.test(l.trim())) side = true;
      var m = !side && l.trim().match(/^(\d+)\s+(.+)$/); if (m) main.push([Number(m[1]), m[2]]);
    });
    var cl = classificar_(vals[r][1], main, mapa);
    if (!cl) continue;
    mover.push([Utilities.getUuid().slice(0, 10), cl.deck.id, cl.deck.deck, vals[r][2], vals[r][3], vals[r][4], vals[r][5], dataISO_(vals[r][6]), new Date(), '', origem_(cl)]);
    apagar.push(r + 1);
  }
  if (mover.length) { var shL = aba_('Listas'); shL.getRange(shL.getLastRow() + 1, 1, mover.length, mover[0].length).setValues(mover); }
  apagar.forEach(function (row) { sh.deleteRow(row); });
  return mover.length;
}

/** Aba Decks vazia: copia a lista atual do site (data/decks.js no GitHub). */
var GITHUB_DECKS = 'https://raw.githubusercontent.com/Worus016/pauper-decks/main/data/decks.js';
function importarDoGithub_() {
  var r = UrlFetchApp.fetch(GITHUB_DECKS, { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('Não consegui ler data/decks.js do GitHub (' + r.getResponseCode() + '). Importe pelo site: Editar → Importar decks');
  var win = {};
  new Function('window', r.getContentText())(win);
  var decks = [];
  win.PAUPER.arquetipos.forEach(function (a) {
    a.decks.forEach(function (d) { decks.push({ arquetipo: a.nome, deck: d.nome, cores: d.cores, tier: d.tier, tag: d.tag }); });
  });
  var sh = aba_('Decks'), agora = new Date();
  var linhas = decks.map(function (d, i) {
    var o = deckLimpo_(d);
    return [Utilities.getUuid().slice(0, 8), o.arquetipo, o.deck, o.cores, o.tier, o.tag, i + 1, agora, ''];
  });
  sh.getRange(2, 1, linhas.length, linhas[0].length).setValues(linhas);
  log_('Lista inicial importada do GitHub: ' + linhas.length + ' decks.');
  marcaAtualizacao_();
  Logger.log('Aba Decks estava vazia: ' + linhas.length + ' decks importados do GitHub.');
}

/** Move as pendentes de um arquétipo do mtgtop8 para um deck (ou apaga, se deckId vazio). */
function moverPendentes_(nomeTop8, deckId, deckNome, ids) {
  var sh = aba_('Pendentes'), vals = sh.getDataRange().getValues(), alvo = norm_(nomeTop8);
  var soIds = ids && ids.length ? ids.map(String) : null;
  var mover = [], apagar = [];
  for (var r = vals.length - 1; r >= 1; r--) {
    if (norm_(vals[r][1]) !== alvo) continue;
    if (soIds && soIds.indexOf(String(vals[r][0])) < 0) continue;
    if (deckId) mover.push([Utilities.getUuid().slice(0, 10), deckId, deckNome, vals[r][2], vals[r][3], vals[r][4], vals[r][5], dataISO_(vals[r][6]), new Date(), '', 'mtgtop8']);
    apagar.push(r + 1);
  }
  if (mover.length) { var shL = aba_('Listas'); shL.getRange(shL.getLastRow() + 1, 1, mover.length, mover[0].length).setValues(mover); }
  apagar.forEach(function (row) { sh.deleteRow(row); }); // de baixo para cima
  return apagar.length;
}

/** true se o nome do mtgtop8 é o nome de um arquétipo com 2+ decks (ex.: "Tron") */
function generico_(nome) {
  var n = norm_(nome), c = 0;
  ler_('Decks').forEach(function (d) { if (norm_(d.arquetipo) === n) c++; });
  return c > 1;
}

function resumoPendentes_() {
  var m = {};
  ler_('Pendentes').forEach(function (p) {
    var k = norm_(p.arquetipo_top8);
    if (!m[k]) m[k] = { nome: p.arquetipo_top8, qtd: 0, generico: generico_(p.arquetipo_top8), listas: [] };
    m[k].qtd++;
    if (m[k].listas.length < 30) m[k].listas.push({ id: p.id, jogador: p.jogador, titulo: p.titulo, link: p.link, data: p.data, lista: p.lista });
  });
  return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.qtd - a.qtd; });
}

/** Rode pelo editor se algo não estiver funcionando: mostra no log o que o mtgtop8 devolve. */
function diagnosticar() {
  var html = baixar_(TOP8 + 'format?f=PAU&meta=' + META_PERIODO + '&cp=1');
  Logger.log('Página de eventos: ' + html.length + ' caracteres; links de evento: ' + (html.match(/event\?e=\d+/g) || []).length);
  var lista = torneios_(1);
  Logger.log('Eventos lidos na página 1: ' + lista.length + ' — ' + JSON.stringify(lista.slice(0, 3)));
  if (!lista.length) { Logger.log('Trecho do HTML: ' + html.slice(html.indexOf('event?e='), html.indexOf('event?e=') + 600)); return; }
  var ev = torneio_(lista[0].id);
  Logger.log('Evento ' + ev.nome + ': ' + ev.decks.length + ' listas. 1º: ' + JSON.stringify(ev.decks[0]).slice(0, 300));
  var cl = classificar_(ev.decks[0].nomeDeck, ev.decks[0].main, mapaClassificacao_());
  Logger.log('Classificação do 1º (' + ev.decks[0].nomeDeck + '): ' + (cl ? cl.deck.deck + (cl.conf ? ' (confirmada)' : ' (estimativa ' + cl.pct + '%)') : 'nenhuma'));
}

/** Esquece os eventos já lidos e lê de novo os últimos N dias (não duplica listas). */
function reprocessar_() {
  var sh = aba_('Eventos');
  if (sh.getLastRow() > 1) sh.deleteRows(2, sh.getLastRow() - 1);
  CacheService.getScriptCache().removeAll([]); // (cache expira sozinho)
  return sincronizar_();
}
/** Rode pelo editor para reler os últimos 30 dias com as regras atuais. */
function reprocessar() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return;
  try { Logger.log(JSON.stringify(reprocessar_())); } finally { lock.releaseLock(); }
}

/** Executada pelo gatilho de tempo. */
function sincronizar() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return;
  try { Logger.log(JSON.stringify(sincronizar_())); } finally { lock.releaseLock(); }
}

/** Rode UMA vez pelo editor: cria o gatilho que sincroniza a cada 3 horas. */
function instalarSincronizacao() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'sincronizar') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('sincronizar').timeBased().everyHours(3).create();
  Logger.log('Gatilho criado: sincronizar a cada 3 horas. Rodando a primeira vez agora…');
  sincronizar();
}
