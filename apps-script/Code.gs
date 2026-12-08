/**
 * Backend da aba "Partidas" do site Decks Pauper.
 * Guarda as partidas na aba "Partidas" desta planilha.
 *
 * Implantar: Implantar > Nova implantação > Tipo: App da Web
 *   Executar como: Eu  •  Quem pode acessar: Qualquer pessoa
 * Copie a URL que termina em /exec para assets/config.js no GitHub.
 */

var ABA = 'Partidas';
var COLUNAS = ['id', 'data', 'jogador', 'deck', 'oponente', 'resultado', 'placar', 'evento', 'registrado_em', 'chave'];
var RESULTADOS = { W: true, L: true, D: true };

function aba_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(ABA);
  if (!sh) {
    sh = ss.insertSheet(ABA);
    sh.appendRow(COLUNAS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, COLUNAS.length).setFontWeight('bold');
    sh.hideColumns(COLUNAS.indexOf('chave') + 1); // a chave só serve para apagar
  }
  return sh;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function texto_(v, max) {
  return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
}

function dataISO_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'America/Sao_Paulo', 'yyyy-MM-dd');
  var s = String(v || '');
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd');
}

/** GET ?action=list  → todas as partidas (sem a coluna chave) */
function doGet(e) {
  try {
    var valores = aba_().getDataRange().getValues();
    var cab = valores.shift();
    var partidas = valores.filter(function (l) { return l[0]; }).map(function (l) {
      var o = {};
      cab.forEach(function (c, i) { if (c !== 'chave' && c !== 'registrado_em') o[c] = c === 'data' ? dataISO_(l[i]) : l[i]; });
      o.id = String(o.id);
      return o;
    });
    return json_({ ok: true, partidas: partidas });
  } catch (err) {
    return json_({ ok: false, erro: String(err.message || err) });
  }
}

/** POST {action:'add', partida, chave} ou {action:'delete', id, chave} */
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var body = JSON.parse(e.postData.contents);
    var sh = aba_();

    if (body.action === 'add') {
      var p = body.partida || {};
      var linha = {
        id: texto_(p.id, 40) || Utilities.getUuid(),
        data: dataISO_(p.data),
        jogador: texto_(p.jogador, 40),
        deck: texto_(p.deck, 50),
        oponente: texto_(p.oponente, 50),
        resultado: texto_(p.resultado, 1),
        placar: texto_(p.placar, 5),
        evento: texto_(p.evento, 40),
        registrado_em: new Date(),
        chave: texto_(body.chave, 80)
      };
      if (!linha.jogador || !linha.deck || !linha.oponente) return json_({ ok: false, erro: 'Campos obrigatórios faltando' });
      if (!RESULTADOS[linha.resultado]) return json_({ ok: false, erro: 'Resultado inválido' });
      // evita fórmulas injetadas na planilha
      ['jogador', 'deck', 'oponente', 'evento'].forEach(function (k) { if (/^[=+\-@]/.test(linha[k])) linha[k] = "'" + linha[k]; });
      sh.appendRow(COLUNAS.map(function (c) { return linha[c]; }));
      return json_({ ok: true, id: linha.id });
    }

    if (body.action === 'delete') {
      var valores = sh.getDataRange().getValues();
      var iId = COLUNAS.indexOf('id'), iChave = COLUNAS.indexOf('chave');
      for (var r = valores.length - 1; r >= 1; r--) {
        if (String(valores[r][iId]) === String(body.id)) {
          if (!body.chave || String(valores[r][iChave]) !== String(body.chave)) return json_({ ok: false, erro: 'Sem permissão para apagar esta partida' });
          sh.deleteRow(r + 1);
          return json_({ ok: true });
        }
      }
      return json_({ ok: false, erro: 'Partida não encontrada' });
    }

    return json_({ ok: false, erro: 'Ação desconhecida' });
  } catch (err) {
    return json_({ ok: false, erro: String(err.message || err) });
  } finally {
    lock.releaseLock();
  }
}
