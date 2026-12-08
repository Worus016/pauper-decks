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

## Senha de administrador (para editar decks pelo site)
No Apps Script: **Configurações do projeto** (engrenagem) → **Propriedades do script** → **Adicionar propriedade**
- Propriedade: `ADMIN_SENHA`
- Valor: a senha que você quiser

No site, toque em **✏️ Editar**, digite a senha e, na primeira vez, clique em **Importar decks** para copiar a lista atual para a aba **Decks** da planilha. A partir daí os decks vêm da planilha e o `data/decks.js` vira só cópia de segurança.

## Abas da planilha
- **Decks** – classificação (editável pelo site no modo edição)
- **Listas** – listas enviadas pelos jogadores
- **Partidas** – registro de partidas
- **Historico** – registro automático das mudanças de tier, estilo etc.

## Resultados (aba Resultados – mtgtop8)
A aba **Resultados** lê o mtgtop8.com por meio deste script (o navegador não consegue acessá-lo direto).
Na primeira implantação depois desta versão, o Google vai pedir uma **autorização nova** ("conectar a um serviço externo") — aceite.

Para conferir se a leitura funciona: no editor do Apps Script, escolha a função **testarMtgtop8** e clique em **Executar**; o log mostra os eventos encontrados e o 1º colocado.
Se o mtgtop8 mudar o formato das páginas, o log mostra o erro — me mande o texto que eu ajusto.

## Se mudar o script depois
Use **Implantar → Gerenciar implantações → editar (lápis) → Versão: Nova versão**. Assim a URL continua a mesma.

## Segurança
- Qualquer pessoa com o link do site consegue registrar partidas (não há login).
- Só dá para apagar pelo site a partida registrada no mesmo aparelho/navegador (cada uma tem uma chave guardada nele). Você, como dono da planilha, pode apagar qualquer linha direto no Google Sheets.
