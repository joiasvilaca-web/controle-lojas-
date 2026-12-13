# Skills e ferramentas instaladas (atualizado em 13/12/2026)

Branch: `skills/instalar-design-e-ferramentas` (a partir da `main`; **sem merge**). Nenhum código do app foi alterado; o `DESIGN.md` da raiz não foi tocado.

> **AVISO:** Impeccable e frontend-design (Anthropic) têm a mesma função (direção de design) e **não devem ser usados ao mesmo tempo no mesmo pedido** — usar um por vez. (Taste Skill e Hallmark foram removidos.)

## Como foi instalado
Comando base: `npx skills add <repo> --skill '*' -y -a claude-code` (escopo do **projeto**, sem `-g`, para os arquivos entrarem no repo). Arquivos em `.claude/skills/<nome>/`; `skills-lock.json` registra origem e hash. Nenhum login/autenticação foi tentado.

## Instalados (essenciais)
| Origem | Skills | Observações |
|---|---|---|
| pbakaus/impeccable | `impeccable` | Pode propor editar o `DESIGN.md`; não aceitar sem revisão |
| nextlevelbuilder/ui-ux-pro-max-skill | `ui-ux-pro-max` | |
| anthropics/skills (20) | `frontend-design`, `algorithmic-art`, `brand-guidelines`, `canvas-design`, `doc-coauthoring`, `internal-comms`, `mcp-builder`, `skill-creator`, `slack-gif-creator`, `theme-factory`, `web-artifacts-builder`, `webapp-testing`, `docx`, `pdf`, `pptx`, `xlsx`, `claude-api`, `academy-guide`, `discernment-nudge`, `template-skill` | `template-skill` é modelo vazio |
| vercel-labs/agent-skills (9) | `web-design-guidelines`, `vercel-react-best-practices`, `vercel-composition-patterns`, `vercel-react-native-skills`, `vercel-react-view-transitions`, `vercel-cli-with-tokens`, `vercel-optimize`, `deploy-to-vercel`, `writing-guidelines` | Os de React são só referência (app é vanilla JS) |
| supabase/agent-skills | `supabase`, `supabase-postgres-best-practices` | Banco real só muda com as regras do AGENTS.md (backup antes, teste primeiro) |
| addyosmani/agent-skills | 22 novas + as 4 que o repo já tinha (`code-review-and-quality`, `debugging-and-error-recovery`, `performance-optimization`, `security-and-hardening`, mantidas na versão anterior) | |
| vercel-labs/agent-browser | `agent-browser` | |
| blader/humanizer | `humanizer` | |
| heygen-com/hyperframes (9) | `hyperframes`, `hyperframes-cli`, `hyperframes-registry`, `media-use`, `slideshow`, `style-sampling`, `reverse-any-video`, `remotion-to-hyperframes`, `figma` | |

**MCP** (`.mcp.json`): só o **Context7** → `https://mcp.context7.com/mcp`. Sem autenticação feita; a ativação completa pede login/chave de API do Felipe depois (não criada).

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
