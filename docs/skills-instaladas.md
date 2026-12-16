# Skills e ferramentas instaladas (atualizado em 16/12/2026, 2ª rodada)

Branch: `skills/instalar-design-e-ferramentas` (a partir da `main`; **sem merge**). Nenhum código do app foi alterado; o `DESIGN.md` da raiz não foi tocado.

> **AVISO:** Impeccable e frontend-design (Anthropic) têm a mesma função (direção de design) e **não devem ser usados ao mesmo tempo no mesmo pedido** — usar um por vez. (Taste Skill e Hallmark foram removidos.)

## Como foi instalado
Comando base: `npx skills add <repo> --skill '*' -y -a claude-code` (escopo do **projeto**, sem `-g`, para os arquivos entrarem no repo). Arquivos em `.claude/skills/<nome>/`; `skills-lock.json` registra origem e hash. Nenhum login/autenticação foi tentado.

## Divisão de uso: Impeccable × make-interfaces-feel-better (16/12/2026)
- **Impeccable** = crítica de design e direção visual geral (layout, hierarquia, identidade).
- **make-interfaces-feel-better** = polimento fino de componentes **já prontos**: raio de borda concêntrico, alinhamento óptico, sombras em camadas no lugar de bordas, animações interrompíveis, micro-interações, suavização de fonte, números tabulares e área mínima de toque.
- Usar **uma de cada vez**, sem sobrepor na mesma tarefa. Ordem natural: direção com Impeccable → acabamento com make-interfaces-feel-better. Nenhuma das duas altera o `DESIGN.md` sem revisão do Felipe.

## Instalados (essenciais)
| Origem | Skills | Observações |
|---|---|---|
| pbakaus/impeccable | `impeccable` | Pode propor editar o `DESIGN.md`; não aceitar sem revisão |
| jakubkrehel/make-interfaces-feel-better (Jakub Krehel, MIT; adicionada em 16/12) | `make-interfaces-feel-better` | Polimento fino de interface (tira a sensação de "app duro/cara de IA"). Para que serve: ver a divisão de uso acima. Modos: `quick` (revisão, tabela Antes/Depois) e completo. **Instalar/reinstalar:** `npx skills add jakubkrehel/make-interfaces-feel-better --skill '*' -y -a claude-code`. **Quando usar:** depois que a tela já funciona e já tem direção visual, para ajustar raio, sombra, tipografia, animação e toque. Primeiro só revisar e listar; aplicar só com aprovação do Felipe |
| nextlevelbuilder/ui-ux-pro-max-skill | `ui-ux-pro-max` | |
| anthropics/skills (20) | `frontend-design`, `algorithmic-art`, `brand-guidelines`, `canvas-design`, `doc-coauthoring`, `internal-comms`, `mcp-builder`, `skill-creator`, `slack-gif-creator`, `theme-factory`, `web-artifacts-builder`, `webapp-testing`, `docx`, `pdf`, `pptx`, `xlsx`, `claude-api`, `academy-guide`, `discernment-nudge`, `template-skill` | `template-skill` é modelo vazio |
| vercel-labs/agent-skills (9) | `web-design-guidelines`, `vercel-react-best-practices`, `vercel-composition-patterns`, `vercel-react-native-skills`, `vercel-react-view-transitions`, `vercel-cli-with-tokens`, `vercel-optimize`, `deploy-to-vercel`, `writing-guidelines` | Os de React são só referência (app é vanilla JS) |
| supabase/agent-skills | `supabase`, `supabase-postgres-best-practices` | Banco real só muda com as regras do AGENTS.md (backup antes, teste primeiro) |
| addyosmani/agent-skills | 22 novas + as 4 que o repo já tinha (`code-review-and-quality`, `debugging-and-error-recovery`, `performance-optimization`, `security-and-hardening`, mantidas na versão anterior) | |
| vercel-labs/agent-browser | `agent-browser` | |
| blader/humanizer | `humanizer` | |
| heygen-com/hyperframes (9) | `hyperframes`, `hyperframes-cli`, `hyperframes-registry`, `media-use`, `slideshow`, `style-sampling`, `reverse-any-video`, `remotion-to-hyperframes`, `figma` | |

**MCP** (`.mcp.json`): **Context7** → `https://mcp.context7.com/mcp` (sem autenticação feita; a ativação completa pede login/chave de API do Felipe depois), **Playwright** e **Figma** (abaixo).

## Segunda rodada (16/12/2026) — PR desta data
| Item | Situação | O que é / como instalar / quando usar |
|---|---|---|
| **Stop Slop** (hardikpandya/stop-slop, MIT) | Instalada em `.claude/skills/stop-slop/` | Tira padrões de texto com cara de IA (frases prontas, jargão, estruturas clichês). Instalar/reinstalar: `npx skills add hardikpandya/stop-slop --skill '*' -y -a claude-code`. Usar ao escrever ou revisar textos que o app e o conteúdo mostram (mensagens, avisos, descrições). Convive com `humanizer`: uma por vez na mesma tarefa |
| **Playwright** (MCP) | Registrado em `.mcp.json` (`npx @playwright/mcp@latest --headless`) | Abrir o app num navegador de verdade, tirar prints e conferir o visual renderizado. Escolhido o MCP (e não o plugin `playwright@claude-plugins-official`) porque o plugin se instala por comando do Claude Code na máquina de cada pessoa e não fica gravado no repositório; o `.mcp.json` vale para qualquer sessão, como o Context7. Precisa de Node e de um Chromium; as sessões na nuvem já têm. Alternativa pelo plugin, se preferir: `/plugin install playwright@claude-plugins-official` |
| **Figma MCP** (oficial) | Registrado em `.mcp.json` (`https://mcp.figma.com/mcp`); **PENDENTE do login do Felipe** | Ler designs do Figma e levá-los para código. A ativação pede entrar com a conta do Figma (OAuth) na primeira vez que for usado; não foi feita nenhuma autenticação. O repositório já tem a skill `figma` (do pacote hyperframes), que é outra coisa |
| **shadcn MCP** | **NÃO APLICÁVEL — não instalado** | O shadcn gera componentes React com Tailwind e exige `components.json`. O front do app é HTML, CSS e JavaScript puro (`cli.css`, `home.js`), sem React nem Tailwind nem bundler, e o AGENTS.md proíbe esses itens. Registrar o MCP só traria código que não roda aqui. Decisão do Felipe depois |
| frontend-design, UI UX Pro Max, make-interfaces-feel-better | **Já existiam** (PR #5 e #6) | Não reinstalados |

## Anotação (não é skill)
- **Playwright CLI** (`microsoft/playwright-cli`): `npm install -g @playwright/cli@latest` na máquina local. Não instalado na sessão.

## Removidos a pedido do Felipe (13/12/2026)
Para voltar atrás, rodar o comando (no projeto, de preferência com `-y -a claude-code --skill '*'`):
| Item | Como reinstalar |
|---|---|
| Taste Skill | `npx skills add Leonxlnx/taste-skill` |
| Hallmark | `npx skills add Nutlope/hallmark` |
| Awwwards + Jury | `npx skills add juliobsz/skills` |
| Site Clone | `npx skills add cth9191/site-clone` |
| Animate (22 skills do Emil Kowalski) | `npx skills add emilkowalski/skills` |
| Workspace CLI (95 skills gws-*, recipe-*, persona-*) | `npx skills add googleworkspace/cli` |
| Awesome Design (exemplo Nike) | baixar um DESIGN.md de VoltAgent/awesome-design-md e salvar em `docs/design-referencias/awesome-design-exemplo.md` |
| AnyMachine (nunca instalou: erro "No skills found") | `npx skills add apekshik/anymachine` |
| Blender to Web (+ blender-by-parts) | `npx skills add cth9191/blender-to-web` |
| Blueprint | `npx skills add Nyxera0x/blueprint` |
| Apify MCP | reconfigurar servidor `apify`, endpoint `https://mcp.apify.com`, no `.mcp.json` |
| React Bits (era só documentação) | componentes via shadcn CLI (`DavidHDev/react-bits`, ex.: `npx shadcn@latest add @react-bits/<Componente>`); exige React/Tailwind, o app é vanilla |
