# PLANO R-387 — Pacote CRM de recompra (19/12, Felipe)

Plano fechado na sessão de planejamento. A execução segue este documento sem novas perguntas.

## Regras da execução (valem integralmente)
- **Só teste.** Branch `teste` (teste.vilaca.app usa o banco de TESTE `mpgkvstzigeaimuynpxc`).
  - Banco e funções do servidor: só no projeto de teste.
  - Produção (`vilaca.app`, banco `wxiokmqnjtgbejgoepch`, branch `main`) **só depois das 22h** e só com o "Aprovo, publicar" do Felipe por escrito (R-905).
- **Pacote isolado.** Branch própria `crm-natal`, feita a partir de `origin/teste`.
  - Não mistura com nenhuma outra alteração do dia. O R-386 (Cancelados/Expirados) está noutra branch e **não entra**.
- **Preservar o que existe.**
  - NÃO TIRE NADA.
  - Nunca tocar em DESIGN.md.
  - Ler REGRAS.md antes de mexer e avisar se mexer em regra ativa.
  - Todo item tem teste em `tests/regressao/` e linha em REGRAS.md e em docs/HISTORICO.md.
- **Nunca travar a venda.** Todo campo novo é opcional e o pop-up sempre tem "Pular".
- **Nenhum teste dispara WhatsApp para cliente real.**
- **Dinheiro:** nada deste pacote move crédito, cashback ou fiado.

## Decisões já tomadas (respostas e padrões assumidos)

| Tema | Decisão |
|---|---|
| Lembrete de data | Automático no WhatsApp, só para quem disse "Sim, quero ser lembrado". Nova exceção da R-060 (registrar em REGRAS e AGENTS.md). Modelo `presente_lembrete` na Meta (UTILITY ou MARKETING, conforme a Meta classificar). Sem modelo aprovado, não envia: a data fica só na lista da equipe. |
| Antecedência | **Fixo: 14 dias antes.** Sem escolha na venda. |
| Pop-up | Já abre **com os campos que faltam na própria tela**: a vendedora preenche e salva sem sair do PDV, ou fecha o pop-up e volta ao PDV. Fechar não trava nada; na **próxima** venda ou pedido ele aparece de novo, até completar. |
| E-mail e rede social | Sempre aparecem enquanto faltarem. Cada um tem o botão **"Não quer informar"**: marca e esse campo para de aparecer. Rede social = só o @ do Instagram. |
| Cadastro mínimo | Telefone, e-mail, rede social (@), endereço (rua, nº, bairro, cidade) e data de nascimento. **O CPF continua sendo conferido como hoje.** |
| Cliente editar dados | **Nunca.** Nada na área do cliente. |
| LGPD | Sem textos nem aceite. Mantém a tag MARKETING OFF e o Log de exportação. |
| Ajuste de aro (cortesia) | Sem limite de dias. O pedido de serviço sai ligado à venda original. |
| Feminino/Masculino | Campo novo no produto, preenchido por categoria e corrigível. Só **sugere** "para quem"; nunca grava sozinho. |
| Leitura da observação | Sem IA paga: leitura por palavras ("presente", "esposa", "aro 13", "nº 13", "tam 13", "numeração 13"…) que **sugere** os campos para a vendedora confirmar. |
| Benefícios em dinheiro (cashback de ocasião, níveis, indicação) | **Fora deste pacote**: mexem na R-043 e em dinheiro. Ficam para uma decisão futura. |
| Lojas | MC, JB, JN, EC e RJ entram. |

## Autorizações do Felipe (19/12, por seleção)
- **No teste:** autorizado tudo no ambiente de TESTE.
  - Banco `mpgkvstzigeaimuynpxc`: campos e funções.
  - Funções do servidor no projeto de teste.
  - Branch `teste`.
  - Nenhuma mensagem sai para cliente.
- **Às 22h, depois do "Aprovo, publicar":**
  - publicar telas e funções;
  - mandar o modelo do lembrete à Meta;
  - ligar o robô diário (só envia depois da Meta aprovar e só para quem disse Sim);
  - preencher Feminino/Masculino por categoria nos produtos reais, com `bkp_` antes.
- **Texto do lembrete:** mostra o aro da pessoa presenteada só quando estiver cadastrado.

## O que entra, em ordem de execução

### 1. Pop-up único ao escolher a cliente (Venda e Pedido)
- Reaproveita `cadastro-incompleto.js`. A função `faltando()` ganha e-mail e Instagram. **O aviso depois de salvar continua** e passa a valer só quando o pop-up foi pulado.
- O pop-up abre ao escolher a cliente na busca, em `vendas.html` (venda nova) e `painel-ordens.html` (pedido novo).
- Mostra o que falta e os campos só desses dados, com **"Não quer informar"** para e-mail e Instagram. Botões **Salvar e continuar** e **Fechar** (volta ao PDV).
- Grava no cadastro (`clientes_cadastro.payload`): `instagram`, `emailRecusado`, `instagramRecusado` (com data e quem marcou).
  - O campo `redesSociais` que já existe é lido como valor inicial.
  - O cache local (R-339) é atualizado como o resto do cadastro já faz.
- Na mesma janela, abaixo, vem o bloco **"É presente?"** (item 2), para ser um pop-up só.

### 2. "É presente?" na venda e no pedido
- Três botões: **Para a própria cliente** · **Presente** · **Não informou** (padrão).
- **Presente** abre:
  - **Para quem:** Esposa, Marido, Namorada(o), Mãe, Pai, Filha(o), Outro.
  - **Nome** (opcional).
  - **Ocasião:** Aniversário, Natal, Dia das Mães, Dia dos Namorados, Dia dos Pais, Casamento, Bodas, Outra (com data).
  - **"Quer ser lembrado no ano que vem?"** Sim ou Não. No Sim, o lembrete sai **14 dias antes** (fixo).
- Sugestão de "para quem": produto feminino com comprador homem sugere Esposa/Namorada, e o inverso sugere Marido/Namorado. Só pré-seleciona.
- Grava na venda e no pedido: `payload.presente = { tipo, paraQuem, nome, ocasiao, data, lembrar, antecedenciaDias, consentidoEm, consentidoPor }`.
- Grava também na ficha da cliente: `payload.presenteados[]` (abaixo).

### 3. Aro por item (anel e aliança)
- O item cujo produto ou categoria é anel ou aliança ganha a linha **Aro · Quem vai usar · Nome** e o botão "+ adicionar pessoa" (aliança = 2).
- Grava em `item.medidas = [{ aro, quem, nome }]`.
- A leitura da observação sugere esses campos.

### 4. Ficha: "Pessoas que ela presenteia" (dentro do cadastro, sem tabela nova)
- `clientes_cadastro.payload.presenteados[] = { id, paraQuem, nome, aro, preferencias, datas:[{ ocasiao, data, lembrar, antecedenciaDias, origemVia }], atualizadoEm }`.
- Também guarda a medida da própria cliente em `payload.medidas = { aro, ... }`.
- **Junção:** mesmo `paraQuem` com o mesmo nome (ou sem nome) atualiza a pessoa que já existe. O aro antigo vai para `historicoAro[]`.
- Tela Clientes (`index.html`, modal do cliente): bloco "Pessoas que presenteia" e "Medidas", com editar pela equipe.
- No PDV, ao escolher a cliente, aparece uma linha curta com as pessoas e os aros conhecidos ("Maria (esposa) — aro 13").

### 5. Botão "Ajustar medida (cortesia)"
- Em venda e pedido que tenham anel ou aliança, o botão cria um **Pedido de serviço** já preenchido:
  - cliente e telefone;
  - a peça (com o nome do item);
  - descrição "Ajuste de aro — da venda V-xxxx";
  - item marcado CORTESIA (`semCobranca='cortesia'`, regra R-167 que já existe).
- Pede só o **aro novo** e para quem é. Grava `origemVendaId`/`origemOrdemId` no pedido novo.
- Ao salvar, o aro novo atualiza a ficha (item 4).

### 6. Produto Feminino/Masculino/Unissex
- Campo `genero` no cadastro do produto, com preenchimento por categoria (configurável) e correção manual.
- Antes de codar, conferir onde fica o cadastro de produto e de categoria.

### 7. Lembrete de data (envio automático com consentimento)
- O cron diário (padrão das funções `fiado-cobranca` e `cashback-aviso`) varre `presenteados[].datas` com `lembrar=true` e envia quando faltam **14 dias**.
- Repetição ao ano: datas fixas como Natal e Dia das Mães usam a regra do calendário. Aniversário e casamento usam dia e mês.
- Sem duplicar: `disparo_envios` tipo `presente_lembrete`, registro `clienteId:pessoaId:ocasiao:ano`.
- Respeita a tag MARKETING OFF.
- Texto: "Oi, {nome}! Ano passado você presenteou {pessoa} no {ocasião}. Faltam {n} dias — passa na Vilaça que separamos sugestões{ no aro dela, aro X}." Botão para falar com a loja.
- Modelo novo na Meta, enviado à aprovação só na publicação oficial (22h). No teste, o envio é simulado e nunca vai para cliente real.

### 8. Lista "Contatos do dia" (equipe) e registro de contato
- Tela simples:
  - datas dos próximos 30 dias (inclusive de quem não pediu lembrete);
  - cadastros incompletos de quem comprou nos últimos 30 dias;
  - cashback vencendo em 15 dias, com "já avisada em dd/mm".
- Botão **Chamar** abre o WhatsApp oficial (wa.me) e registra o contato: quem, quando, canal e resultado em um toque.
- **Trava de 24 h**: outra atendente vê "Ana chamou hoje às 14h".
- Grava em `payload.contatos[]` da cliente, limitado aos últimos 50.

## Fora deste pacote (ficam no plano CRM, fases seguintes)
- Fase 0 de segurança (funções sem código no repositório, crm-api).
- Ficha 360 pelo servidor.
- Junção de duplicadas.
- Importação do Clipp e do ZWeb.
- Etapa da cliente (RFM).
- Lista de desejos, jornada do casal, níveis, indicação, carteira da vendedora e medição de retorno.

## Como validar (antes de subir)
- `node tests/run.js` completo, `node tests/regras.js --checar` ("Livro OK") e `python3 -I docs/redesign/verificar-contrato.py`.
- Sintaxe de todo HTML e JS alterado.
- Teste manual no teste.vilaca.app (Playwright):
  - venda com cliente incompleta, pop-up, editar, salvar;
  - venda com Pular;
  - presente com lembrar;
  - anel com aro;
  - ajuste de cortesia gerando o pedido;
  - ficha mostrando a pessoa e o aro.
- O cron do lembrete roda no banco de teste com `status` (simulação), sem enviar.

## Publicação oficial (22h, só com "Aprovo, publicar")
1. Merge `crm-natal` → `main`, sem force-push.
2. Vercel READY no sha.
3. Funções do servidor no projeto de produção.
4. Enviar o modelo `presente_lembrete` à Meta.
5. Cron em produção. Só passa a enviar quando a Meta aprovar o modelo.
6. Smoke test.
