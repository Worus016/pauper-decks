# Configurar a aba Partidas (planilha Google)

O GitHub Pages só exibe arquivos; quem **guarda** as partidas é uma planilha Google com este script.

1. Crie uma planilha nova no Google Drive (ex.: **Pauper – Partidas**).
2. Menu **Extensões → Apps Script**. Apague o conteúdo e cole o arquivo [`Code.gs`](Code.gs). Salve.
3. **Implantar → Nova implantação** → engrenagem → **App da Web**:
   - *Executar como:* **Eu**
   - *Quem pode acessar:* **Qualquer pessoa**
4. Autorize o acesso quando o Google pedir e copie a **URL do app da Web** (termina em `/exec`).
5. No GitHub, edite `assets/config.js` e cole a URL entre as aspas:
   ```js
   window.PARTIDAS_API = "https://script.google.com/macros/s/XXXX/exec";
   ```
6. Commit. Em ~1 minuto a aba Partidas passa a usar a planilha (o aviso "Modo local" some).

A aba **Partidas** é criada sozinha na primeira gravação. Você pode corrigir ou apagar linhas direto na planilha.

## Contas e administradores
O site tem login com **nick e senha** (botão **Entrar**, no topo). As contas ficam na aba **Usuarios** — a senha é guardada só como *hash* (ninguém, nem você, consegue lê-la).

- **A primeira conta criada vira administradora.** Crie a sua antes de divulgar o site.
- Admins veem o botão **✏️ Editar** (classificação dos decks, mtgtop8, pendentes) e podem apagar qualquer registro.
- Em **👤 seu nick → Gerenciar usuários**: tornar/tirar admin, bloquear/desbloquear e definir uma senha nova para quem esqueceu.
- Registrar partidas e enviar/salvar listas exige estar logado; a partida fica sempre no nick de quem está logado.
- **Sem login, nada aparece**: o site mostra só a tela de entrar e a planilha não entrega nenhum dado sem uma sessão válida.
- A sessão vale 30 dias. Contas bloqueadas perdem o acesso na hora.
- A antiga propriedade `ADMIN_SENHA` continua aceita pelo script, mas não é mais necessária.

## Abas da planilha
- **Decks** – classificação (editável pelo site no modo edição)
- **Listas** – listas enviadas pelos jogadores
- **Partidas** – registro de partidas
- **Historico** – registro automático das mudanças de tier, estilo etc.
- **Usuarios** – contas do site (não edite a coluna *hash* nem *sal*)
- **TorEventos / TorInscritos / TorMesas** – torneios organizados pelo site (inscrições, pareamentos e resultados; a coluna *lista* guarda a lista de cada inscrito)
- **Ligas** – ligas da aba Liga (nome, nº de etapas e o torneio de cada etapa)

## Resultados (aba Resultados – mtgtop8)
A aba **Resultados** lê o mtgtop8.com por meio deste script (o navegador não consegue acessá-lo direto).
Na primeira implantação depois desta versão, o Google vai pedir uma **autorização nova** ("conectar a um serviço externo") — aceite.

Para conferir se a leitura funciona: no editor do Apps Script, escolha a função **testarMtgtop8** e clique em **Executar**; o log mostra os eventos encontrados e o 1º colocado.
Se o mtgtop8 mudar o formato das páginas, o log mostra o erro — me mande o texto que eu ajusto.

## Sincronização automática (mtgtop8 → Listas)
No editor do Apps Script, escolha a função **instalarSincronizacao** e clique em **Executar** (uma vez só).
Ela cria um gatilho que, **a cada 3 horas**, lê os eventos de Pauper do mtgtop8 e salva **todas as listas de cada evento** no deck certo (para só o Top 8, use `topAte: 8` no bloco `SYNC`):

1. nome do arquétipo no mtgtop8 = nome do deck ou um dos seus **apelidos**;
2. mesmo nome "normalizado" (ex.: *Mono-Blue Terror* = *Blue Terror*);
3. nome genérico de arquétipo (ex.: *Affinity*, *Tron*) ou nome desconhecido: compara com as listas já salvas e só classifica se **≥ 80% das cartas do main** forem iguais (parâmetro `SYNC.confirmacao`);
4. abaixo de 80%: com `SYNC.classificarTudo = true` (padrão), entra no **deck mais parecido** marcada como estimativa (etiqueta laranja *mtgtop8 · 62%* no site). No modo edição, cada lista tem **Mover** e **✓ Está certo**. Com `classificarTudo = false`, vai para **Pendentes**.

Busca os eventos dos **últimos 365 dias** (`SYNC.dias`), percorrendo os anos no mtgtop8 (*All 2026 Decks*, *All 2025 Decks*…). Cada execução trabalha por até ~4,5 minutos e o que sobrar entra na próxima — a primeira carga de um ano inteiro leva alguns dias para completar (o botão **↻ Buscar no mtgtop8** adianta).
Se nada estiver sendo salvo, rode a função **diagnosticar** e veja o log. No site, o botão **↻ Buscar no mtgtop8** roda na hora.
Para ajustar (quantas posições salvar, quantos eventos por vez), edite o bloco `SYNC` no início da seção de sincronização do `Code.gs`.

## Se mudar o script depois
Use **Implantar → Gerenciar implantações → editar (lápis) → Versão: Nova versão**. Assim a URL continua a mesma.

## Segurança
- Qualquer pessoa com o link do site consegue registrar partidas (não há login).
- Só dá para apagar pelo site a partida registrada no mesmo aparelho/navegador (cada uma tem uma chave guardada nele). Você, como dono da planilha, pode apagar qualquer linha direto no Google Sheets.
