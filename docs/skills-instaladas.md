# Skills e ferramentas instaladas (13/12/2026)

Branch: `skills/instalar-design-e-ferramentas` (a partir da `main`; **sem merge**). Nenhum código do app foi alterado; o `DESIGN.md` da raiz não foi tocado.

> **AVISO:** Impeccable, Taste Skill e Hallmark têm a mesma função (direção de design) e **não devem ser usados ao mesmo tempo no mesmo pedido** — usar um por vez.

## Como foi instalado
Comando base: `npx skills add <repo> --skill '*' -y -a claude-code` (escopo do **projeto**, sem `-g`).
- Sem `-g` de propósito: `-g` instala em `~/.claude` da máquina da sessão (efêmera, fora do repo, nunca chegaria ao commit).
- `-a claude-code` evita que a CLI espalhe cópias por outros agentes (`.agents/`, `agent/`).
- Arquivos ficam em `.claude/skills/<nome>/`; `skills-lock.json` (raiz) registra origem e hash de cada skill.
- O item I tentou sobrescrever 4 skills que já existiam no repo (`code-review-and-quality`, `debugging-and-error-recovery`, `performance-optimization`, `security-and-hardening`); essas foram **restauradas** para a versão anterior (git checkout). As outras 22 do addyosmani foram adicionadas.
- Nenhum login/autenticação foi tentado (Google, Apify).

## Itens
| Item | Origem | Skills / arquivo | Status |
|---|---|---|---|
| A Impeccable | pbakaus/impeccable | `.claude/skills/impeccable` | OK |
| B Taste Skill | Leonxlnx/taste-skill | `.claude/skills/design-taste-frontend` | OK |
| C Hallmark | Nutlope/hallmark | `.claude/skills/hallmark` | OK (instalou como repo de skills; não precisou de cópia manual) |
| D Awwwards + Jury | juliobsz/skills | `awwwards`, `jury` | OK |
| E Site Clone | cth9191/site-clone | `clone-site`, `dom-clone`, `remix-site`, `shader-extract` | OK |
| F Animate (Emil Kowalski) | emilkowalski/skills | 22 skills: `animate`, `emil-design-eng`, `gestures`, `choreograph`, `interrupt-ui`, `mobile-native`, `break-ui`, `fix-layout-shift`… | OK |
| G UI UX Pro Max | nextlevelbuilder/ui-ux-pro-max-skill | `ui-ux-pro-max` | OK (1ª tentativa falhou por erro de digitação meu no comando; refeita) |
| H Vercel | vercel-labs/agent-skills | 9: `web-design-guidelines`, `vercel-react-best-practices`, `vercel-composition-patterns`, `deploy-to-vercel`, `vercel-optimize`… | OK |
| I Agent Skills | addyosmani/agent-skills | 22 novas (ver nota acima) | OK parcial: 4 já existentes mantidas como estavam |
| J Humanizer | blader/humanizer | `humanizer` | OK |
| K Hyperframes | heygen-com/hyperframes | 9: `hyperframes`, `hyperframes-cli`, `hyperframes-registry`, `media-use`, `slideshow`… | OK |
| L Workspace CLI | googleworkspace/cli | 95 skills `gws-*`, `recipe-*`, `persona-*` | OK (só skills; CLI `gws` não instalada, **sem login**; autenticar depois) |
| M Apify MCP | — | `.mcp.json` (novo; não existia): servidor `apify` → `https://mcp.apify.com` | OK, **sem autenticação** — falta token/OAuth do Apify |
| N Awesome Design | VoltAgent/awesome-design-md | `docs/design-referencias/awesome-design-exemplo.md` (Nike) | OK. Não há joalheria/luxo na lista; escolhido varejo premium (Nike). Baixado de `raw.githubusercontent.com/.../design-md/nike/DESIGN.md` com cabeçalho de origem |
| O 3D | apekshik/anymachine; cth9191/blender-to-web; Nyxera0x/blueprint | `blender-to-web`, `blender-by-parts`, `blueprint` | `anymachine`: **falhou** — erro exato: `No skills found` (repo sem SKILL.md instalável). Os outros dois OK |
| P React Bits / Playwright CLI | — | só anotação abaixo | Não são skills |

## Observações de uso
- Skills são carregadas pelo Claude Code por nome (ex.: `/impeccable`, `/hallmark`, `/jury`). Reiniciar a sessão para listar todas.
- **Direção de design (um por vez):** impeccable OU design-taste-frontend (Taste) OU hallmark.
- `jury` avalia site pronto (não constrói); `awwwards` constrói site novo. `clone-site` copia sites de terceiros — usar só com permissão/referência.
- O app é HTML/CSS/JS puro, sem bundler (AGENTS.md): skills de React/Next (`vercel-react-*`, `vercel-composition-patterns`) servem só de referência.
- Skills `gws-*` precisam da CLI `gws` autenticada (fica para depois). Skills de Gmail/Calendar não devem ser usadas para disparar mensagens a clientes (regra fixa do WhatsApp/e-mail do AGENTS.md).
- `.claude/skills` pesa ~91 MB (muitas skills `gws`/`hyperframes`). O repo é público: nenhum segredo foi adicionado. Se o tamanho incomodar, remover pastas não usadas.
- Apify MCP: no Claude Code, `/mcp` → `apify` → autenticar quando for usar (não feito).
- `DESIGN.md` da raiz continua sendo a fonte de verdade do app. Impeccable pode propor editá-lo ao rodar `/impeccable document`; **não aceitar** sem revisão.

## P) Não são skills (só anotação)
- **React Bits** (`DavidHDev/react-bits`): componentes React animados; instalar um a um pelo shadcn CLI, ex.: `npx shadcn@latest add @react-bits/<Componente>-<variante>` (ver https://reactbits.dev). Exige projeto React/Tailwind — o Vilaça App é vanilla, então só como referência visual.
- **Playwright CLI** (`microsoft/playwright-cli`): instalar na máquina local com `npm install -g @playwright/cli@latest`. Não instalado na sessão.

## Adendo aprovado pelo Felipe (itens Q–T)
| Item | Origem | Skills / arquivo | Status |
|---|---|---|---|
| Q Skills oficiais Anthropic | anthropics/skills | 20 skills: `frontend-design` (mantida), `algorithmic-art`, `brand-guidelines`, `canvas-design`, `doc-coauthoring`, `internal-comms`, `mcp-builder`, `skill-creator`, `slack-gif-creator`, `theme-factory`, `web-artifacts-builder`, `webapp-testing`, `docx`, `pdf`, `pptx`, `xlsx`, `claude-api`, `academy-guide`, `discernment-nudge`, `template-skill` | OK (nenhuma removida) |
| R Supabase | supabase/agent-skills | `supabase`, `supabase-postgres-best-practices` | OK |
| S Agent Browser | vercel-labs/agent-browser | `agent-browser` | OK (alternativa não foi necessária) |
| T Context7 | — | `.mcp.json`, servidor `context7` -> `https://mcp.context7.com/mcp` (junto do `apify`, sem apagar nada) | Configurado, **sem autenticação**. A ativação completa pede login/chave de API do Felipe depois (não criada) |

Notas: `template-skill` é só modelo vazio (pode apagar). `frontend-design` (Anthropic) é mais uma opção de direção de design: não usar junto com Impeccable/Taste/Hallmark no mesmo pedido. As skills `supabase*` valem para o banco; no Vilaça App o banco real só muda com as regras do AGENTS.md (backup antes, teste primeiro).
