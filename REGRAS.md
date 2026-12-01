# REGRAS.md — Livro de regras do Vilaça App

> **Fonte única das regras de negócio.** Toda conversa (Claude ou outra IA) lê este arquivo ANTES de mexer no app.
> Criado em 29/11/2026 a pedido do Felipe, reunindo AGENTS.md, docs/HISTORICO.md, memória e testes.

## Como funciona

1. **Vale sempre a última palavra do Felipe.** Regra nova substitui a antiga: a antiga muda para `SUBSTITUÍDA por R-xxx` (nunca é apagada).
2. **Antes de programar:** procurar aqui (`grep -n "palavra" REGRAS.md`) as regras que a mudança toca. Se a mudança contraria ou altera uma regra ativa → **avisar o Felipe antes** ("isso muda a R-xxx de DD/MM, confirma?").
3. **Depois de mudar uma regra:** atualizar a linha aqui (data nova, texto novo), ajustar/criar o teste ligado e rodar `node tests/run.js`. Vermelho = não publica.
4. **Partir sempre de cópia nova do GitHub** (clone na hora). Nunca de cópia antiga.
5. Formato: `R-NNN` · data da última palavra · regra · **Onde:** arquivos · **Teste:** nº em `tests/regressao/` (— = ainda sem teste).
6. `docs/HISTORICO.md` é só diário (o que foi feito). Regra vale o que está AQUI.

---

## Conflitos

Nenhum em aberto. (29/11: C-1 Fiado e C-2 WhatsApp do Pedido resolvidos pelo Felipe — ver R-020 e R-060.)

---

## 1. Geral, acesso e segurança

- **R-001** (11/11) Sistema em uso real: sem DROP/TRUNCATE/exclusão em massa sem ordem expressa; antes de alterar dado de produção, copiar para `bkp_AAAAMMDD_*`. **Onde:** banco. **Teste:** —
- **R-002** (11/11) Nada de serviço/plano pago novo sem o Felipe pedir. IA do app = Gemini (conta dele). **Teste:** 18
- **R-003** (11/09) Todo acesso ao banco passa pelo `db-gateway` (RLS ligado, zero GRANT para anon). **Onde:** db-gateway. **Teste:** 07
- **R-004** (02/11) Diretoria vê todas as lojas, sem loja fixa. Gerente e vendedora só as lojas delas. Larissa = Jardim Norte + Reforma; Camila = JV + Marechal. **Onde:** db-gateway, index.html. **Teste:** 20
- **R-005** (05/11) Vendedora/gerente entram na loja cadastrada e trocam livre no seletor (sem senha, com LOG e tarja vermelha). Quem tem 2+ lojas escolhe a loja a cada login. **Onde:** index.html. **Teste:** —
- **R-006** (03/11) Primeiro acesso: senha 123456 → troca obrigatória → Termo de Uso obrigatório. Se o termo mudar, todos aceitam de novo. **Onde:** index.html, db-gateway. **Teste:** —
- **R-007** (12/09) Login por usuário (apelido do DP), até 5 sessões por usuário; 6 senhas erradas bloqueiam (só diretoria desbloqueia). **Onde:** db-gateway, dp.html. **Teste:** —
- **R-008** (02/11) Senha de gerente/diretoria libera reabrir caixa e editar venda/pedido/orçamento mesmo com nota emitida, sempre com LOG. **Teste:** —
- **R-009** (21/11) App abre na AGENDA para todos que têm o módulo. **Onde:** index.html. **Teste:** 38
- **R-010** (12/11) Mudança que afeta dado gravado vale também para os registros ANTIGOS (com backup antes). **Teste:** —
- **R-011** (14/09 + 01/11) Listas e relatórios não carregam sozinhos ao abrir (só ao apertar o botão). **Exceção (01/11):** cards Pedido, Venda e Orçamento já abrem mostrando o que foi gerado no dia. **Teste:** —
- **R-012** (11/09) Texto livre salvo em MAIÚSCULAS; formas de pagamento e status sempre em MAIÚSCULAS. Telefone `(XX) XXXXX-XXXX`, DDD separado. **Teste:** —
- **R-014** (29/11) Somatórios "total com nota" e "total sem nota" (valores em R$) só aparecem para a DIRETORIA, em todos os módulos: Dashboard (cartões Total com nota / Total sem nota), Caixa › Sem nota/Com nota e Vendas › Sem nota/Com nota. As listas e a contagem continuam para quem já via. **Onde:** dashboard.html, caixa.html, vendas.html. **Teste:** 72

## 2. Venda, Pedido e pagamento

- **R-020** (29/11) À vista (dinheiro, PIX, ouro, crédito, cashback) = valor após desconto, 1x. Cartão, LINK ECO e **FIADO** = preço do cartão (+20%, mesmo em 1x), até 12x sem acréscimo. Fiado só existe como forma na Venda; Pedido e Orçamento não oferecem Fiado (o "pagar depois" do Pedido é saldo, não fiado: cada pagamento posterior segue a própria forma). Se o Fiado for incluído no Pedido/Orçamento, vale o preço do cartão. **Onde:** condicoes-pagamento.js, vendas.html. **Teste:** 25, 70
- **R-021** (02/11) Na hora da venda mostra só "à vista (valor)" e "ou 12x de (parcela) no cartão", sem %. Depois de concluída, o total = o que o cliente pagou (o que passou na maquininha), no impresso, na lista e nos relatórios. **Onde:** vendas.html, painel-ordens.html, condicoes-pagamento.js. **Teste:** 13
- **R-022** (31/10) Venda não permite "pagar depois". Pedido permite (não entra no caixa até pagar) e não pode ser ENTREGUE com saldo a pagar. **Onde:** vendas.html, painel-ordens.html. **Teste:** 13, 64
- **R-023** (27/11) Produto e serviço não ficam na mesma via; 1 produto por via; cada item de serviço ocupa 1 vaga na agenda. **Onde:** painel-ordens.html. **Teste:** —
- **R-024** (03/11) Status da via (MAIÚSCULAS): APROVADO, ENVIADO P/ FÁBRICA, EM PRODUÇÃO, PENDÊNCIA, PRODUZIDO, PRONTO, ENTREGUE, CANCELADO (+ ABANDONADA). Oficina: EM PRODUÇÃO/PENDÊNCIA/PRODUZIDO. Vendedora: APROVADO/ENVIADO/PRONTO/ENTREGUE/CANCELADO. Gerente/diretoria: todos. **Onde:** painel-ordens.html. **Teste:** 32, 65
- **R-025** (23/11) Via fora do prazo/vaga fica travada (código de liberação) até ser liberada; Oficina vê a data 1 dia antes. **Onde:** painel-ordens.html. **Teste:** —
- **R-026** (01/11) Pix PF = nota "Não" (pode trocar), o fechamento não cobra o nº. Pix loja = nota "Sim" fixa e o fechamento cobra o nº. "Pagar depois" = nota "Não". **Teste:** 67
- **R-027** (01/11) Preço de venda sem centavos; preço segue sempre o Fator (mudou o Fator, muda em todos os produtos). **Teste:** —
- **R-028** (01/11) Pedido: botões Cortesia e Garantia no item (valor zerado), contam nas estatísticas. **Teste:** —

## 3. Cancelamento, troca e crédito do cliente

- **R-040** (02/11) Cancelar via de dia/mês anterior = DEVOLUÇÃO no dia do cancelamento: sai do faturamento do dia e desconta da comissão do mês do cancelamento (mês já pago não estorna). Editar valor corrige o próprio dia da venda. **Onde:** caixa-calc.js, vendas.html. **Teste:** 26, 67
- **R-041** (24/11) Desfazer troca/cancelar venda: crédito do cliente = valor ORIGINAL pago pelo produto trocado. A diferença paga em dinheiro/pix na troca NÃO vira crédito (devolver por fora). **Onde:** vendas.html. **Teste:** 26, 67
- **R-042** (12/11) Ouro entregue a mais que a compra: a sobra vira crédito do cliente e só entra no caixa/comissão quando o crédito for USADO. (Substitui a de 06/11.) **Onde:** vendas.html, caixa-calc.js. **Teste:** 17, 27
- **R-043** (01/11) Cashback: 10% do pago em DINHEIRO; ativa no dia seguinte; vale 60 dias; abate até 50% de uma nova compra; vale em qualquer loja; cancelamento estorna. **Onde:** cashback.js. **Teste:** 25
- **R-044** (30/11) PDV › **Cancelar venda / Cancelar pedido** (botões, desde 01/12, R-074; antes era o card Cancelamento): cada via mostra já de início dois botões: **Cancelar via inteira** e **Cancelar item**. Item = devolução do item que já existe (Venda: Devolver item; Pedido: Devolver item do pedido) — o item volta ao estoque e o valor sai do caixa ou vira crédito, no dia da devolução (conta como devolução no caixa e na comissão, igual à R-040). A aba Devoluções mostra as vias inteiras e os itens devolvidos. Na devolução do item, a forma de devolver **não vem pré-escolhida** (30/11): a pessoa escolhe CRÉDITO DO CLIENTE (primeira opção) ou a forma em que o dinheiro sai. **Onde:** vendas.html, painel-ordens.html. **Teste:** 74, 75
- **R-045** (30/11) Via já **paga** e com o **caixa fechado** (do dia da via ou de algum pagamento): só a **DIRETORIA** edita ou cancela. Senha de vendedora ou de gerente não libera. No Pedido, quem não é diretoria abre só para ver (status pela lista/quadro e receber saldo continuam liberados). **Onde:** cancelamento-regras.js, vendas.html, painel-ordens.html. **Teste:** 76
- **R-046** (30/11) Cancelar uma via **paga** (inteira ou um item) só pelo botão **Cancelar venda** (Venda) ou **Cancelar pedido** (Pedido), no PDV; fora dele o app avisa e abre a tela certa. **Onde:** cancelamento-regras.js, vendas.html, painel-ordens.html. **Teste:** 76
- **R-047** (30/11) Ao cancelar (via inteira ou item), o valor pago vira **crédito do cliente**, qualquer que tenha sido a forma de pagamento (sem devolução em dinheiro/pix/cartão pelo app). Cliente precisa estar no cadastro. Como o dinheiro fica na loja, não há saída no caixa (o Caixa mostra só dinheiro). Na comissão vale a R-049. (Substitui a escolha "crédito ou devolver" de 02/11–27/11.) **Onde:** vendas.html, painel-ordens.html. **Teste:** 76
- **R-048** (30/11, substituída pela R-074 em 01/12) O card **CANCELAMENTO** ficava no **PDV**. **Onde:** index.html. **Teste:** 76

## 4. Caixa, Dashboard e comissão

- **R-050** (06/11) Caixa e Dashboard usam a MESMA conta (`CaixaCalc.movimentos`): todo pagamento conta no DIA EM QUE FOI PAGO. **Onde:** caixa-calc.js. **Teste:** 67
- **R-051** (29/11) Dashboard: mostra separado "Recebido (líquido, menos cancelamentos)" e "Lançado p/ pagamento futuro". O que vence hoje e não foi recebido não entra. O.S. conta pelo dia em que foi lançada. **A receber** (card do Dashboard) = o MESMO valor e o MESMO período do "Lançado p/ pagamento futuro" (30/11). **Onde:** dashboard.html. **Teste:** 69
- **R-052** (29/11) Fechamento do mês, comissão e "quanto vendeu" = só o recebido menos cancelamentos (líquido). **Onde:** dashboard.html, dp.html, lancamentos-api. **Teste:** —
- **R-057** (29/11) Dashboard › Visão geral › **Por loja** (a tabela virou pizza no R-059; a conta continua): por loja com recebido de VENDAS, recebido de PEDIDOS, − CANCELAMENTOS e LÍQUIDO, mais a linha TOTAL DAS LOJAS. Mesma conta do Caixa (`CaixaCalc.movimentos`, pela data do pagamento); o total bate com o KPI "Recebido no período (líquido)". **Onde:** dashboard.html. **Teste:** 71
- **R-059** (30/11, substitui o desenho do R-057) Dashboard › Visão geral ENXUTA: **Total líquido vendido** (= recebido − cancelamentos, pela data do pagamento; o a receber fica fora), **Total a receber** (= lançado p/ pagamento futuro, mesmo valor e período), **Total cancelamento**, **vias de vendas** e **vias de pedidos** com ticket médio de cada, **Total com nota** e **Total sem nota** (só diretoria, R-014; a nota é a da VIA, não a nota do ouro; com + sem = total líquido), pizza **Movimento vendas × O.S.** (com %) e pizza **Total líquido por loja** e pizza **Total por tipo de item** (Serviço, Relógio, Aliança, Fabricação = itens que começam com 8 sem aliança, Itens que começam com 9; cada movimento é repartido entre os itens da via pelo valor de cada um, então fecha com o líquido). Mais uma pizza **Dois conjuntos somados**: (Relógio + Itens 9 + Outros/sem item) × (Aliança + Serviço + Fabricação). Os demais dados saíram. Filtros por loja e dia/mês/ano permanecem. **Onde:** dashboard.html. **Teste:** 69, 71, 72, 79
- **R-063** (30/11) Dashboard › **Análises**: **Metas do mês** e **Orçamentos** continuam. **Produtos mais vendidos** por QUANTIDADE de vias (pedidos + vendas em que o produto aparece, não por valor), 5 por categoria (categoria pelo nome do item: ANEL, CORDÃO, ALIANCA…; serviço = SERVIÇO), com classe ABC pela quantidade. **Ranking de vendedoras** pelo líquido (recebido − cancelamentos) com % da loja e % do grupo (substitui a curva ABC de vendedoras). **Gastos**: pizza com os 9 maiores gastos por categoria + "Demais" (10 fatias). **Dados incompletos**: só via ATIVA (cancelada/abandonada/rascunho não); a nota só é cobrada depois que há pagamento; Pix PF não cobra número da nota (R-026); empresa de saída/pagamento vazia vale a loja da via (via regularizada no Caixa sai da lista). **Onde:** dashboard.html. **Teste:** 80
- **R-064** (30/11) Dashboard enxuto: **saíram** as abas Recebimentos, Vendas, Transferências e Farol do ouro; **Ordens de serviço** só existe como aba para a oficina (os demais veem na Visão geral). **Visão geral** ganhou: Farol do ouro no topo (só diretoria; apenas "Ouro agora R$/g" e a resposta de "Devo comprar ouro agora?"), pizza de **Formas de pagamento** (9 maiores + Demais, entradas do período) e pizza de **Ordens de serviço** (total cobrado × cortesias × garantia, valor cheio sem cobrança). **Custo e margem** (só diretoria) mostra dois formatos: **1** = total líquido vendido (recebido − cancelamentos) − TODOS os gastos do período; **2** = lucro das peças pelo custo/margem do cadastro − gastos do período exceto Insumos/industrialização, Fornecedores e Compra de ouro (já estão no custo do produto). **Onde:** dashboard.html. **Teste:** 81, 67
- **R-065** (30/11) Dashboard: **todas as pizzas ficam na aba Gráficos** (movimento vendas×O.S., líquido por loja, tipo de item, dois conjuntos, formas de pagamento, O.S. cobrado/cortesias/garantia, gastos por categoria 9+demais); a Visão geral fica só com os números (e o Farol no topo). A aba **Formas de pagamento** ganhou a sua própria pizza (período/loja dela). Ajusta R-059/R-063/R-064 (onde diziam que a pizza ficava na Visão geral/Análises). **Onde:** dashboard.html. **Teste:** 81, 80
- **R-066** (30/11) Dashboard só tem duas abas: **Visão geral** e **Gráficos** (a oficina vê só Ordens de serviço). Saíram **Análises**, **Formas de pagamento** e **Custo e margem**. **Gráficos**: todas as pizzas (inclusive formas de pagamento e gastos) em grade de 2 colunas de cards iguais. **Visão geral** (de cima para baixo): Farol, números, **Metas do mês**, **Produtos mais vendidos** (10 primeiros, por vias, decrescente), **Ranking de vendedoras** (10 melhores, do maior para o menor), **Orçamentos** (só total, aprovados, recusados, em aberto e taxa de conversão) e **Dados incompletos**. O card de Gastos por categoria deixou de existir (fica a pizza em Gráficos). Substitui R-063 (produtos por categoria/5 por categoria, pizza de gastos em Análises) e R-064 (Custo e margem e pizzas na Visão geral). **Onde:** dashboard.html. **Teste:** 81, 80
- **R-067** (30/11) **Dashboard sem abas**: tudo na Visão geral, nesta ordem — Farol, números, **Metas do mês** (só 3 cartões: Vilaça MC, JV e Shopping), Produtos mais vendidos e Ranking de vendedoras (lado a lado, com barra de rolagem), Orçamentos, **Gráficos** (todas as pizzas) e **Dados incompletos** (com rolagem). Substitui R-066 no que diz que Gráficos era aba. **Avisos**: o recado pelo Vilacinha saiu da aba Avisos e fica em **Configurações › Avisos aos usuários**, junto da mensagem em vermelho (só diretoria). **Uma inteligência só**: a aba IA do PAINEL saiu; o chat do **Vilacinha** responde também perguntas sobre os números do negócio (usa a base da ia-chat, já filtrada pelo perfil) e a **Ajuda** continua com o passo a passo do app. **A oficina nunca recebe faturamento nem valores de vendas** (o chat responde que não pode). **Onde:** dashboard.html, avisos.html, index.html, copiloto.js. **Teste:** 82, 81
- **R-068** (01/12) **Avisos abre direto em Pendências, sem sub aba**: como só existe essa tela, a barra de abas do módulo Avisos fica escondida. **Onde:** avisos.html (`abasDoModulo`). **Teste:** 83
- **R-069** (01/12) **Busca única**: no PDV há UM campo só (BUSCAR) que aceita código de via, cliente, telefone, peça, preço ou qualquer palavra, e leitor/câmera. Código de via abre direto; o resto abre a lista do **Buscador** (tudo: via, cliente, produto com preço e estoque, tarefa, vendedora), com campo e "onde procurar" dentro da janela; achou um só, abre a ficha. A lupa do topo e o atalho "/" abrem a mesma janela. **Oficina**: segue só com código de via (sem produtos/clientes). Substitui as caixas separadas BUSCAR VIA, BUSCAR PREÇO e BUSCADOR. **Onde:** index.html (`renderLeitorBar`, `abrirBuscaUnica`), buscador.js. **Teste:** 84
- **R-077** (01/12) **Dashboard de gerente e vendedora + Agenda**: (1) **só a diretoria edita meta**; (2) **ritmo da vendedora** = meta da loja ÷ nº de vendedoras da loja (as que venderam no mês + a própria), com a mesma linha de ritmo da loja — vendedora vê o cartão dela; gerente vê a tabela das vendedoras das lojas dela; (3) **Produtos mais vendidos só diretoria**; (4) **Ranking de vendedoras**: vendedora NÃO vê ranking, só "Minhas vendas" (líquido, % da loja, % do grupo = todas as lojas juntas); gerente vê o ranking das vendedoras das lojas dela; (5) **Orçamentos**: vendedora só os dela; gerente a soma das vendedoras das lojas dela; (6) **gráfico de Gastos por categoria só diretoria**; (7) **Dados incompletos** saiu do Dashboard e é a aba **Dados incompletos da AGENDA** (para todos; abre `dashboard.html?modo=dados`); (8) **Avisos** saiu do PAINEL: vive na **AGENDA** (painel Avisos do sistema, que já existia), a bolinha do menu fica na Agenda e atalhos antigos de Avisos abrem a Agenda. **Muda R-068** (aba Avisos do Painel deixou de existir) e R-067/R-082 (dados incompletos no Dashboard). **Onde:** dashboard.html, agenda.html, index.html. **Teste:** 89
- **R-078** (01/12) **Dashboard da vendedora (ajustes)**: (1) a vendedora é reconhecida pelo **cadastro (funcionarioId)** e não só pelo nome digitado; (2) na **Visão geral** da vendedora, abaixo dos dados de hoje, vêm **Totais da loja** e **Meus totais** (valores e vias); (3) **Minhas vendas** fica logo abaixo da Visão geral (líquido, % da loja, % do grupo); (4) **Meta do mês e Seu ritmo lado a lado**; ritmo individual = meta da loja dela ÷ **nº de vendedoras ativas da loja** (cadastro do DP); (5) a pizza **Total líquido por loja** mostra **todas as lojas** (para todos os perfis). **Muda R-077** (itens 2 e 4). **Onde:** dashboard.html. **Teste:** 89
- **R-079** (01/12) **Vendedora — acertos**: (1) saiu "Totais da loja"; "Meus totais" virou **Minhas vendas** dentro da Visão geral, com todos os campos da Visão geral (líquido, a receber, cancelamento, vias de vendas e de pedidos) só da vendedora + **% da loja** e **% do grupo** (líquido de todas as lojas); a seção Minhas vendas antiga saiu; (2) **ritmo** = meta da loja ÷ nº de vendedoras da loja (ex.: meta 600 mil, 3 vendedoras → ritmo sobre 200 mil); gerente/diretoria contam pelo DP, a vendedora (que não lê o DP dos colegas) conta quem vendeu na loja nos últimos 90 dias (só cargo vendedora) + ela; (3) **Orçamentos = soma de todos os tempos** (não zera com o período); (4) pizza **Total líquido por loja** com todas as lojas e a **loja da pessoa em destaque**. **Muda R-078** (itens 2 e 3) e R-077 (orçamentos por período). **Onde:** dashboard.html. **Teste:** 89
- **R-132** (01/12) **% do grupo da vendedora** = o que ela vendeu no MÊS ÷ soma das metas mensais de JV + JN + MC (ex.: 3 lojas de 100 mil = 300 mil; ela vendeu 30 mil → 10%). **Muda R-077/R-079** (antes era sobre o líquido de todas as lojas). **Onde:** dashboard.html. **Teste:** 89
- **R-133** (01/12) **Seu ritmo da vendedora** = meta da loja ÷ nº de vendedoras da loja: **Marechal 3, JV 3, Shopping 4** (fixo para a vendedora, que não lê o DP; gerente/diretoria usam o DP). Ex.: meta 300 mil e 3 vendedoras → ritmo sobre 100 mil. **Muda R-079** (contagem por vendas dos 90 dias virou reserva). **Onde:** dashboard.html. **Teste:** 89
- **R-134** (01/12) **Pizza "Total líquido por loja" com todas as lojas para gerente/vendedora**: elas só leem as vendas das lojas delas, então os totais líquidos por loja do grupo vêm do servidor (edge function `dashboard-grupo`, só totais, mesma regra do caixa-calc.js); a loja da pessoa fica em destaque. **Muda R-078** (item 5). **Onde:** dashboard.html, função dashboard-grupo. **Teste:** 89
- **R-135** (01/12) **Gráficos da vendedora**: Movimento vendas × O.S., Total por tipo de item, Dois conjuntos somados, Formas de pagamento e Ordens de serviço mostram **só as vias da própria vendedora**; "Total líquido por loja" segue com todas as lojas (R-134). Gerente/diretoria continuam por loja. **Onde:** dashboard.html. **Teste:** 89
- **R-136** (01/12) **Gráficos da diretoria em 3 telas**: Geral (inicial, como era) → ▶ **Por loja** (os 5 gráficos de cada loja separadamente) → ▶ **Por vendedora** (os 5 gráficos de cada vendedora); botões ◀ Anterior / Próximo ▶ e **Voltar ao início (geral)**. Só diretoria. **Onde:** dashboard.html. **Teste:** 89
- **R-137** (01/12) **Comparação lado a lado (diretoria)**: nas telas Por loja e Por vendedora, cada tipo de gráfico vira uma linha com uma pizza por loja (ou por vendedora) lado a lado, para comparar. Na tela Por vendedora **só vendedoras entram** (gerente, diretor, administrativo e oficina ficam de fora; quem tem cargo de gerente além de vendedora também sai). **Muda R-136.** **Onde:** dashboard.html. **Teste:** 89
- **R-076** (01/12, Felipe: "os valores do Dashboard têm que bater com os de Lançamentos/DP") **Dashboard = mesma conta de Lançamentos e DP** (regime de VENDA, `CaixaCalc.movimentosVenda`, espelho de `calcularAutoCompleto`): o líquido (Visão geral, por loja, ranking, metas, resultado) conta o que foi pago **inclusive crédito do cliente usado** (no dia do uso), **desconta o cancelamento/abandono/devolução pelo valor recebido mesmo que tenha virado crédito** (no dia do cancelamento) e **não conta recarga de crédito**; fiado, cashback e sem custo só entram quando recebidos. **Muda R-049/R-051/R-052/R-057/R-059** (que diziam "Dashboard só dinheiro"). **Caixa e Dashboard › Formas de pagamento continuam só dinheiro.** Diferença que pode sobrar: Lançamentos só soma vias com vendedora identificada. **Onde:** caixa-calc.js, dashboard.html. **Teste:** 88
- **R-075** (01/12) **Calcular fator** (Orçamento, botão ao lado de Novo orçamento): abre a calculadora do SERVIÇO ON LINE em modo fator (`reforma-admin.html?modo=fator`): metal (densidade só no cálculo), cotação do fator (R$ por fator, digitada), desconto do dia (%), foto/vídeo com pré-cálculo por IA, tipo e modelo. Resultado: fator (peso) aproximado + valor à vista (cotação × fator − desconto, sem centavos, R-027) e no cartão (à vista × 1,2, até 12x sem acréscimo, regra de condicoes-pagamento.js). Nome no formato `8 TIPO Fx,x METAL` (R-120). **Transformar em orçamento** abre o Novo orçamento com item avulso (valor à vista) + anotação interna com os dados. Exige a permissão `reforma` (oficina não tem). **Onde:** reforma-admin.html (`MODO_FATOR`), orcamentos.html (`abrirCalcFator`, `fatorParaOrcamento`, `__orcPre`), index.html, ajuda-conteudo.js. **Teste:** 87
- **R-074** (01/12) **Cancelamento dividido**: o card CANCELAMENTO saiu do PDV. Em **Venda** há o botão **Cancelar venda** (ao lado de Nova venda) e em **Pedido** o botão **Cancelar pedido** (ao lado de Novo pedido). Cada um abre a mesma tela de cancelamento (buscar por cliente, código ou data; cancelar via inteira ou item; aba Devoluções), mas só com vendas ou só com pedidos. Continua valendo: o produto volta ao estoque, o valor pago vira crédito do cliente (R-047), sai do total vendido do mês e da comissão da vendedora (R-040, R-049). **Onde:** index.html, vendas.html, painel-ordens.html, cancelamento-regras.js. **Teste:** 76, 86
- **R-073** (01/12; renomeado em 01/12 para **SERVIÇO ON LINE**, ver R-075) **Card SERVIÇO ON LINE (antes REFORMA) fica no PDV** (antes no ADM): mesma tela e mesma permissão (`reforma`); aparece junto de Venda, Pedido, Orçamento, Resumo, Reservar e Cancelamento. Atalhos antigos abrem no PDV. **Onde:** index.html (`PDV_SUBMODULOS`, `GRUPO_CARDS`, `subPdvPermitidos`, `MODULOS_ABSORVIDOS`), ajuda-conteudo.js. **Teste:** 85
- **R-058** (30/11) Lançamentos › Folha de PG › **Exportar em Word** (.doc) e **Exportar folha** (Excel) com os MESMOS dados: um bloco por loja cadastrada (a loja de cada pessoa vem do cadastro do DP › ficha › Loja — Marechal, João Beraldo, Jardim Norte, Ecommerce, Reforma, Oficina; sem loja no DP vale a loja da vendedora no fator; sem nenhuma, bloco "Sem loja no cadastro" no fim), colunas nesta ordem na mesma linha: nome, extra, salário, dia extra, comissão, DSR, assiduidade, H. extra, prêmio, vale-transporte, total bruto; **total bruto da exportação = soma dessas colunas**; total por loja e total geral. A tela da folha continua com o cálculo completo. **Onde:** lancamentos.html. **Teste:** 73
- **R-049** (30/11, opção B do Felipe) **Comissão e fechamento das lojas (Lançamentos e DP › Vendas e Comissões)**: cancelamento ou devolução/troca que vira **crédito do cliente DESCONTA no dia** (pelo valor recebido); quando o cliente **usa o crédito**, conta como **venda nova** no dia do uso (qualquer crédito; o de sobra de ouro já era assim). Recarga de crédito não conta (conta no uso). O Caixa e o Dashboard continuam mostrando só dinheiro. **Onde:** lancamentos-api.ts, dp.html. **Teste:** 17, 65, 77
- **R-053** (01/10) Comissão PROGRESSIVA por faixas (por loja e por mês), sobre o líquido da vendedora somando todas as lojas. **Onde:** dp.html, lancamentos-api. **Teste:** —
- **R-054** (27/11) Fechamento do caixa: saídas lançadas por adm/diretoria = gastos do escritório (fora do saldo da loja); as de vendedora/gerente ficam no caixa. **Onde:** caixa.html. **Teste:** 69
- **R-055** (01/11) Ao fechar o caixa, resumo do dia vai por WhatsApp para a diretoria. **Teste:** —
- **R-056** (27/11) Fechamento do caixa exige o nº da nota de entrada do ouro (a via pode fechar sem ele). **Teste:** —

## 5. WhatsApp

- **R-060** (16/11 + 22/11) **REGRA FIXA DO DISPARO.** Sai sozinho só: (1) Venda ao salvar; (2) Pedido ao salvar (salvar = APROVADO = dispara; RASCUNHO não dispara — confirmado 29/11); (3) Orçamento, todos os status; (4) Aniversário; (5) Pós-venda (venda: N dias; pedido: no dia em que fica ENTREGUE); (6) Pedido PRONTO com pagamento em aberto; (7) Prazo de retirada do PRONTO (sem pagamento 15/30 dias; com pagamento 30/60). Todo o resto só com clique humano. Mudar status NUNCA envia pela tela. **Onde:** acompanhamento-auto, disparo-cloud, enviar-via, painel-ordens.html. **Teste:** 14, 64, 65, 70
- **R-061** (11/11) Todo envio sai pela API oficial do +55 32 98830-7617; exceto Reforma Joias (instância `reformajoias`). Em teste NUNCA enviar a cliente real. **Teste:** 09, 10, 11
- **R-062** (22/11) Via abandonada: crédito = pago − 20%; prazo e desmanche aparecem só no cartão do link. **Teste:** 65

## 6. Orçamento

- **R-070** (10/11) Ações automáticas por passos (p0..p3) com dias configurados; envio manual reinicia o automático. **Onde:** orcamentos.html, acompanhamento-auto. **Teste:** 06, 35
- **R-071** (29/11) O ✓ de "já enviado" fica ao lado do ícone do WhatsApp e não pode ser apagado ao salvar (o robô e a tela mesclam). **Onde:** orcamentos.html. **Teste:** 69
- **R-072** (29/11) "Dias parado" conta desde a última mudança de status (manual ou do robô). **Onde:** avisos-core.js, avisos.html. **Teste:** 68

## 7. Agenda e avisos

- **R-080** (22/11) Avisos dos módulos aparecem na Agenda (avisos-core.js). Só vê quem participa da via (ou a gestão da loja); Oficina só os pedidos em poder dela. Regra única em `AvisosCore.regras` (Agenda e PAINEL › Avisos usam a mesma). **Onde:** avisos-core.js, avisos.html, agenda.html. **Teste:** 56, 68
- **R-081** (29/11) "Prontos sem retirada" NÃO aparece na Agenda para ninguém. (Substitui 22/11.) **Onde:** avisos-core.js. **Teste:** 56
- **R-082** (29/11) Pendência com "Ciente" some para diretoria, gerente, adm e vendedora; Oficina continua vendo. **Onde:** avisos-core.js, avisos.html. **Teste:** 56, 58, 68
- **R-083** (25/11) Todo aviso/dica do Vilacinha tem botão "Ciente" para parar de aparecer. **Onde:** copiloto.js. **Teste:** 59, 62

## 8. Vilacinha

- **R-090** (23/11) Vilacinha é MASCULINO ("o gerente"). **Teste:** 62
- **R-091** (23/11) O Vilacinha não envia mensagem a cliente (só mostra telefone e roteiro). **Teste:** 59
- **R-092** (29/11) "Reportar problema ou sugestão" (diretoria/gerência) → fila `problemas_reportados` + tarefa na Agenda só para Felipe e quem relatou (privada se foi o Felipe). Correção feita pelo Claude quando o Felipe pedir. **Onde:** copiloto.js, reportar-problema. **Teste:** 69

## 9. Ouro

- **R-100** (27/11) Valor Balcão 18k digitado à mão; 16k/14k/10k automáticos, sem centavos, final zero. Vendedora ajusta até 5%; acima, gerente. **Onde:** ouro-core.js. **Teste:** 69
- **R-101** (27/11) Via paga com ouro só salva com o código do cliente confirmado no termo. Conta inteira como venda; a compra do ouro entra como gasto. **Onde:** ouro-core.js, vendas.html, painel-ordens.html. **Teste:** —
- **R-102** (27/11) Liga: 18k = 75% ouro, 15% prata, 10% cobre; demais teores com liga 60% prata / 40% cobre. Compor/descompor só ADM e diretoria. **Onde:** ouro-core.js. **Teste:** —

## 10. Impressão

- **R-110** (27/11) Ao salvar venda/pedido: popup com VIA CLIENTE, VIA FÁBRICA, VIA CAIXA (Via Caixa só com pagamento). Só o X fecha. Corte exato da bobina (Argox OS-214 plus). Logo só na via do cliente. **Onde:** cupom.js. **Teste:** —

## 11. Cadastro de produtos

- **R-120** (01/11) Nome: número + " - " + nome (ex.: "1 - SERVIÇO OURO SOLDA ANEL"). 1 = serviço, 2–5 = pedras, 6 = insumo primário, 7 = insumo pronto, 8 = produto (só eles no item Produto do Pedido), 9 = relógio. **Teste:** —

## 12. Configurações (gestao_config)

- **R-130** (29/11) Chaves essenciais da configuração não podem sumir nem ficar vazias: lojas, users, funcionarios, formasPagamento, statusOrcamento, tiposServico, fator, viaSequences, impressao, orcamentoAcoes, posVendaAuto, mensagens. O `db-gateway` já recusa salvar config que zere users/lojas. Vigia diário no banco (`config_vigia()`, 06:27 UTC) abre um item em `problemas_reportados` se alguma faltar. **Onde:** sql/config-vigia.sql. **Teste:** —
- **R-131** (29/11) Foto diária da configuração (sem senhas) em `config_historico`, guardada 90 dias — para restaurar configuração que "mudou sozinha" e ver o que mudou de um dia para o outro. **Onde:** sql/config-vigia.sql. **Teste:** —
- Quem edita cada chave: lojas/formasPagamento/tiposServico/serviceTypes/fornecedores/tiposProduto → ADMINISTRAÇÃO › Cadastro; funcionarios/users/funcoesAcesso → DP; fator → Cadastro › Produto › Fator; statusOrcamento/orcamentoAcoes/orcamentoAutoMsgConfig → Orçamentos; posVendaAuto/pedidoAcoes/mensagens/mensagensWa → Modelos WhatsApp; metasMensais → Dashboard/Lançamentos; impressao/etiquetaJoia → Configurações de impressão; viaSequences → automático (numeração das vias, não editar à mão).

## 13. Publicação e trabalho (para a IA)

- **R-900** (29/11) Publicar sozinho na oficial (vilaca.app, branch `main`), sem perguntar. Branch `teste` só quando o Felipe pedir "enviar para teste". (Substitui AGENTS.md §11 itens 8 e 10.)
- **R-901** (10/11) Todo bug corrigido e toda regra nova ganham teste; teste nunca é apagado/enfraquecido; mudou a regra → ajustar o teste com comentário da data. `node tests/run.js` verde antes de publicar.
- **R-902** (29/11) Antes de publicar: `node tests/regras.js` (porteiro) lista as regras tocadas pelos arquivos alterados; se a mudança altera regra ativa, avisar o Felipe. `node tests/regras.js --checar` confere o livro. **Teste:** 68
- **R-904** (30/11) Leitura de tabela no servidor (Edge Function) é sempre **paginada** (`.range` de 1000 em 1000): o banco devolve no máximo 1000 linhas por consulta, e `.limit(5000)` não passa disso. (Lançamentos perdeu as vendas do dia quando passou de 1000 vendas.) **Onde:** lancamentos-api.ts. **Teste:** 78
- **R-903** (18/09) Modelo: Sonnet no dia a dia; Opus para arquitetura, migração de banco em produção, bug crítico. Avisar o Felipe para trocar.

---

## Substituídas (histórico)

- 22/11 "Prontos sem retirada na Agenda" → R-081 (29/11).
- 06/11 "Sobra do ouro entra no caixa no ato" → R-042 (12/11).
- 01/11 "Fiado = à vista" → R-020 (Fiado = cartão, confirmado 29/11).
- 21/11 "Vilacinha feminino" → R-090 (23/11).
- 08/11 "Publicar via branch teste e depois merge" → R-900 (29/11).
- 02/11–27/11 "Cancelamento: escolher crédito do cliente ou devolver o valor" → R-047 (30/11, sempre crédito).
- 30/11 card Cancelamento no ADM → R-048 (PDV).
- 18/09 "Cursor + Sonnet 4.6" → Cursor cancelado em 23/10; R-903.
