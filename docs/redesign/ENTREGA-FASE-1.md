# Vilaça App — Entrega Fase 1 (UI/UX)

Base: arquivos originais fornecidos do commit `1b77386`, branch `redesign-ui`.

## Arquivos entregues

- `tema.css` — nova identidade bordô + champagne + porcelana nos temas claro e escuro; tokens, componentes base, estados, responsividade e ajustes de contraste.
- `icones.js` — refinamento do acabamento visual dos SVGs e dos botões de ícone.

## Alterações por arquivo

### `tema.css`

- Substituída a paleta azul-petróleo por bordô, champagne, porcelana e grafite nos tokens `--t-*`.
- Definidos tokens próprios para estados e fundos de botões (`--t-*-strong` e respectivos hovers), evitando texto branco sobre fundos claros no tema escuro.
- Incluída escala de espaçamento e altura de controles para uso progressivo nas próximas fases.
- Refinados raios, sombras, foco, bordas, campos, botões, abas, cabeçalhos de tabela, toasts, rolagem e realce de seção.
- Mantida a tipografia existente Archivo + Cormorant Garamond. O `@import` já existente foi mantido; nenhuma fonte, CDN ou dependência nova foi introduzida.
- Mantidas as regras de responsividade e conforto de toque já existentes.

### `icones.js`

- Refinado o alinhamento/apresentação dos SVGs e o estado normal, hover, active, focus-visible, danger e disabled dos botões `.btn-icone`.
- Os desenhos/path data dos ícones foram mantidos nesta fase: o conjunto recebido já usa traço Lucide coerente, e a entrega prioriza preservar reconhecimento visual e semântica dos símbolos.
- O objeto `P` no arquivo original contém **65 nomes** (a relação resumida no diálogo mencionava 64; a implementação real também contém `checkDuplo`). Todos os 65 nomes foram preservados.

## Contratos preservados

- `Icone(nome, opcoes)`, `Icone.nomes` e `window.Icone`.
- Opções `tam`, `titulo`, `classe` e `traco`; padrão de tamanho 16 e traço 2.
- `viewBox="0 0 24 24"`, `stroke="currentColor"`, `stroke-linecap="round"` e `stroke-linejoin="round"`.
- Classes geradas `ico ico-NOME` e classe adicional `o.classe`.
- Todos os 65 nomes originais do objeto `P`.
- Todos os seletores CSS originais: comparação do inventário de seletores encontrou 229 antes e 229 depois, sem seletores removidos ou renomeados.
- Aliases históricos: `--bg`, `--surface`, `--surface-2`, `--ink`, `--ink-soft`, `--ink-faint`, `--muted`, `--line`, `--line-strong`, `--accent`, `--accent-ink`, `--accent-soft`, `--ok`, `--ok-soft`, `--danger`, `--danger-soft`, `--wait`, `--wait-soft`, `--info`, `--font` e `--font-titulo`.
- O alias legado `--gold` continua apontando para `--t-primary` em `html[data-ds]:root`, como antes, para não mudar a semântica dos módulos existentes. O token novo `--t-gold` representa champagne nos componentes compartilhados.
- `html[data-ds]:root`, `html[data-theme=dark]`, `html.embedded`, seletores de tema e media queries continuam presentes.

## Arquivos e mecanismos não alterados

- `tema.js`, `index.html`, HTML de módulos e aplicativo cliente.
- IDs, classes, atributos `data-*`, textos, funções JavaScript, handlers, `postMessage`, `localStorage`, `VilacaTema` e chave `vilaca_tema`.
- Supabase, Edge Functions, manifests, service worker, `vercel.json`, rotas, CSP e integrações.
- Impressão: cupom 80 mm, via do cliente e via da fábrica.
- SHELL_ICONES em `index.html` e o sprite independente de `cartao.html`.

## Verificações executadas nesta entrega

- `tema.css`: parser CSS (`tinycss2`) sem erros, incluindo regras aninhadas; 229 seletores mantidos exatamente.
- `icones.js`: `node --check` sem erro; lista de 65 chaves igual à original; corpo da API e os dados dos desenhos iguais à versão original, exceto pelo bloco de CSS injetado para apresentação.
- Contraste calculado dos pares semânticos de texto/fundo e estados: os pares conferidos ficaram acima de 4,5:1. Bordas de campos ficaram acima de 3:1.

### Amostras de contraste calculadas

| Par | Claro | Escuro |
|---|---:|---:|
| Texto principal / fundo | 14,66:1 | 15,68:1 |
| Texto secundário / superfície | 10,59:1 | 10,46:1 |
| Texto discreto / superfície | 6,88:1 | 7,47:1 |
| Principal / superfície | 11,85:1 | 8,96:1 |
| Champagne / superfície | 7,06:1 | 8,83:1 |
| Branco / botão principal | 11,85:1 | 8,88:1 |
| Texto / badge de sucesso | 5,97:1 | 6,89:1 |
| Texto / badge de alerta | 6,08:1 | 6,88:1 |

## Testes de integração ainda necessários

Os 583 testes do repositório e `node tests/regras.js --checar` **não foram executados nesta entrega**, pois os arquivos foram editados fora do checkout Git do Claude. Devem ser executados na branch `redesign-ui` depois da aplicação.

- Nenhum HTML, texto de status, aviso, mensagem, ID, classe ou `data-*` foi alterado; portanto, não há mudança intencional em contratos de texto/HTML.
- Um teste que compare valores antigos de cor ou declarações literais específicas do CSS pode apontar diferenças legítimas. O resultado deve ser reportado ao proprietário, sem enfraquecer testes para obter um verde artificial.

## Observações de escopo

- O shell (`index.html`) tem CSS próprio; a reforma visual detalhada do menu, cabeçalho, cartões do PDV/ADM e `SHELL_ICONES` pertence à Fase 2.
- O CSS próprio do app do cliente e dos sites públicos será tratado na Fase 4; os tokens do app de gestão não redesenham automaticamente as telas públicas independentes.
- Valores fixos dentro dos CSS dos módulos ficam para a Fase 5, conforme a ordem aprovada.
