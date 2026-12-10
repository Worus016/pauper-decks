# Decks Pauper por Arquétipo

Infográfico interativo dos decks de **Magic: The Gathering – Pauper**, organizados por arquétipo, tier e estilo.

## Página inicial

Tema escuro em todo o site. No topo, indicadores e quatro gráficos: **Metagame dos últimos 30 dias** (participação nas listas salvas), **Desempenho** (% de vitória por deck nas partidas, a partir de 3 partidas), **Tiers e cores** e **Decks por arquétipo** — tudo clicável para filtrar. Embaixo, a **tabela de decks** ordenável (deck, arquétipo, tier, cores, estilo, listas, meta 30d, % de vitória); toque numa linha para abrir as listas.

## Contas

**O site inteiro exige login**: sem conta, aparece só a tela de entrar (e a planilha não entrega dados sem sessão válida). Cada jogador cria conta com nick e senha. Logado, registra partidas (no próprio nick) e envia listas, e pode apagar o que enviou de qualquer aparelho. A **primeira conta criada é a administradora**; admins gerenciam usuários e editam a classificação.

## Editar pelo site (recomendado)

Entre com uma conta de administrador e toque em **✏️ Editar** no topo da página de Decks. Toque em qualquer deck para mudar tier, estilo, cores, arquétipo ou nome; use **+ Novo deck** para incluir. Cada mudança entra sozinha no *Histórico de mudanças*.

Qualquer jogador pode tocar num deck e **enviar a lista usada** (texto e/ou link).

## Como atualizar a lista pelo arquivo (alternativa)

Todos os dados ficam em **`data/decks.js`**. Contagens, gráfico, tiers e filtros são recalculados sozinhos.

1. No GitHub, abra `data/decks.js` e clique no lápis (✏️ *Edit*).
2. Para adicionar um deck, copie uma linha e troque os valores:
   ```js
   { nome: "Dimir Faeries", cores: "UB", tier: "1", tag: "Aggro-Tempo" },
   ```
   - **cores**: `W` Branco, `U` Azul, `B` Preto, `R` Vermelho, `G` Verde, `C` Incolor, `X` 4C+
   - **tier**: `"1"`, `"2"`, `"C"` (Competitive) ou `"R"` (Rogue)
   - **tag**: `Aggro`, `Aggro-Tempo`, `Control`, `Combo`, `Midrange` (ou combinações, como `Control Combo`)
3. Atualize `atualizado:` com a data de hoje e, se quiser, registre a mudança em `changelog`.
4. Clique em **Commit changes**. O site se atualiza em cerca de 1 minuto.

> Atenção às vírgulas: toda linha `{ ... }` termina com vírgula, menos a última de cada lista.

## Publicar com GitHub Pages

**Settings → Pages → Build and deployment → Source: *Deploy from a branch* → Branch: `main` / `(root)` → Save.**
O endereço fica `https://<seu-usuario>.github.io/<nome-do-repositorio>/`.

## Recursos

- Busca por deck ou arquétipo (atalho: tecla `/`)
- Filtros por estilo, tier e cor (cores combinadas: ex. U + B = decks Dimir)
- Clique numa barra do gráfico para ver só aquele arquétipo
- Ordenação: mais decks, melhor tier ou A–Z
- **Copiar link** guarda os filtros na URL (ex.: `#tier=1&cor=UB`), para compartilhar uma visão específica
- Tema claro/escuro automático e layout para celular

## Aba Partidas

`partidas.html` — cada jogador registra o deck que jogou, o deck do oponente e o resultado (2-0, 2-1, 1-2, 0-2 ou empate). A página mostra:

- % de vitória e V-D-E por jogador
- desempenho por deck jogado e contra cada deck oponente
- matriz deck x deck (linhas = seu deck, colunas = oponente)
- últimas partidas (quem registrou pode apagar pelo mesmo aparelho)

As partidas ficam numa planilha Google. Configuração em [`apps-script/LEIA-ME.md`](apps-script/LEIA-ME.md). Sem configurar, a aba funciona em **modo local** (dados só no navegador).

## Aba Torneios (estilo Companion)

`organizador.html` — qualquer jogador logado cria um torneio (nome, **local/loja**, data, tempo, rodadas e top) e vira o organizador (admins também gerenciam qualquer torneio).

- **Inscrição** com o deck que vai jogar (o deck só aparece para os outros depois do fim); o organizador pode adicionar quem não tem conta.
- **Pareamento suíço** automático: mesma pontuação, sem revanche, bye (vitória 2-0) para o pior colocado que ainda não teve bye. Rodadas automáticas pelo nº de jogadores (ou definidas na criação).
- **Cronômetro** da rodada para todos (organizador ajusta ±5 min ou reinicia).
- **Ajustar pareamento** (organizador, em *Pareamentos*): coloque o jogador X contra o Y na rodada atual; os antigos oponentes deles passam a se enfrentar (ou um fica com o bye). *Limpar resultado* desfaz um resultado lançado errado.
- **Minha mesa**: cada jogador vê o oponente e reporta o resultado (2-0, 2-1, empate, 1-2, 0-2); o organizador corrige qualquer mesa em *Pareamentos*.
- **Classificação** com desempates oficiais: OMW%, GW% e OGW% (mínimo 33%). Drop a qualquer momento.
- **Top 2/4/8** em eliminatória (1x8, 4x5, 2x7, 3x6), sem empate, até o campeão.
- **📊 Resumo**: ao encerrar (inclusive antes do previsto, ex.: depois de 3 rodadas), mostra vencedor, pontuação final, metagame do torneio e desempenho por deck. O organizador vê o resumo durante o torneio.
- Ao encerrar, todas as partidas entram na aba **Partidas** com o deck de cada jogador.

## Aba Liga

`liga.html` — ligas com várias **etapas** (padrão 6, ex.: *Liga Pauper do Contestado*). Cada etapa é um torneio da aba **Torneios** (inscrição com deck, suíço, cada jogador reporta a mesa); a liga junta tudo:

- **Ranking geral**: soma dos pontos do suíço de todas as etapas (vitória 3, empate 1, bye 3; top cut não soma), pontos por etapa (E1…E6), etapas vencidas e desempates OMW%, GW% e OGW% sobre todas as partidas da liga. Jogadores ligados pela conta (ou pelo nick, se o organizador inscreveu alguém sem conta).
- **Etapas**: data, local, situação, campeão e top 4 de cada uma, com link para o torneio.
- **Decks e listas**: deck de cada jogador em cada etapa e a lista com as cartas do **Scryfall**, mais o metagame da liga. O deck fica oculto para os outros até a etapa terminar. O jogador envia a lista na inscrição do torneio (campo novo) ou depois, pela liga; o organizador também pode lançar.
- **Organizar** (quem criou a liga e admins): criar o torneio de cada etapa direto da liga, vincular um torneio que já existe, desvincular, renomear, mudar o nº de etapas e apagar a liga (os torneios ficam).

## Aba Resultados

`torneios.html` — eventos de Pauper do **mtgtop8.com** (presenciais e MTGO, com filtro Brasil), lidos pela planilha. Para cada lista: colocação, jogador, arquétipo do mtgtop8, lista completa, **associação com um deck da sua classificação** (pelo nome ou comparando com listas salvas) e botão para **salvar no deck**. Mostra também o metagame do evento.

## Listas automáticas do mtgtop8

A planilha busca sozinha (a cada 3 horas) os eventos de Pauper dos **últimos 365 dias** no mtgtop8 e **salva todas as listas de cada evento no deck certo**, usando o nome do arquétipo do mtgtop8, os **apelidos** de cada deck e a comparação com listas já salvas. O que não reconhecer fica em **listas pendentes** (modo edição) para você associar uma vez. Configuração em `apps-script/LEIA-ME.md`.

## Cartas (Scryfall)

Todas as listas usam a API do **Scryfall**: cartas agrupadas por tipo (Criaturas, Mágicas, Terrenos…), custo de mana e imagem da carta ao tocar no nome.

## Estrutura

```
index.html        página
assets/style.css  visual
assets/app.js     lógica (não precisa mexer para atualizar decks)
assets/partidas.js lógica da aba Partidas
assets/config.js  ← URL da planilha (Apps Script)
data/decks.js     ← os dados
apps-script/      script da planilha + instruções
partidas.html     aba Partidas
organizador.html  aba Torneios (suíço + top cut)
liga.html         aba Liga (etapas + ranking geral)
assets/liga.js    lógica da aba Liga
assets/organizador.js lógica dos torneios
torneios.html     aba Resultados (mtgtop8)
assets/decklist.js leitura de listas + Scryfall
assets/auth.js     login, cadastro e usuários
```

> Ao mudar CSS/JS ou `data/decks.js`, atualize o número `?v=...` nos links de todas as páginas `.html` para que os navegadores baixem a versão nova (evita layout quebrado por cache).
