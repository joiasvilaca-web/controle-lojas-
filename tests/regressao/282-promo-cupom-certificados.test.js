/* 16/12 (Felipe, R-365): pedidos da Promoção — botão "Ver cupom" (nota + certificado de garantia + certificado do ouro, em 80 mm)
   e, no card do cliente, "Ver nota fiscal" e "Ver certificado" só depois que a nota entra. */
const { stripTypeScriptTypes } = require('node:module'); const vm = require('vm');
const bloco = f => { const a = f.indexOf('// ---------- R-365'), b = f.indexOf('// ---------- gestão ----------'); return stripTypeScriptTypes(f.slice(a, b)); };
const mundo = (pedido, produto) => {
  const urls = []; const sb = {
    admin: { from: t => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: t === 'produtos_estoque' ? (produto ? { payload: produto } : null) : null }) }) }) }),
      storage: { from: () => ({ createSignedUrl: async (p) => { urls.push(p); return { data: { signedUrl: 'https://x/' + p }, error: null }; } }) } },
    so: v => String(v ?? '').replace(/\D/g, ''), num: v => { const n = Number(String(v ?? '').replace(',', '.')); return isFinite(n) ? n : 0; }, r2: v => Math.round(v * 100) / 100,
    qtdDe: it => Math.max(1, Number(it && it.qtd) || 1), notaDe: pg => String((pg && (pg.numeroNota || pg.notaFiscal)) || ''),
    gestaoConfig: async () => ({ lojas: [{ id: 'l1', nome: 'Ecommerce', razaoSocial: 'VILACA JOIAS LTDA', cnpj: '12345678000199', inscricaoEstadual: '123', uf: 'MG', endereco: 'Rua A', numero: '10', cidade: 'Juiz de Fora' }] }),
    promoConfig: async () => ({}), pedidoPorToken: async () => pedido, urls };
  vm.createContext(sb); return sb;
};
const rodar = (sb, f, cod) => { vm.runInContext(bloco(f) + '\nthis.__r = ' + cod, sb); return sb.__r; };
const pedido = (pg, extra) => Object.assign({ id: 'p1', numero: 42, created_at: '2026-12-10T12:00:00Z', loja_id: 'l1', status: 'conferido', itens: [{ nome: 'ANEL OURO 18K', produtoId: 'pr1', preco: 1000, qtd: 1 }], subtotal: 1000, frete: 30, total: 1030,
  cliente: { nome: 'Maria Souza', cpf: '12345678909', telefone: '32988887777', email: 'm@x.com' }, envio: { tipo: 'correios', servico: 'SEDEX', codigoRastreio: 'AB123', endereco: { logradouro: 'Rua B', numero: '5', cidade: 'JF', uf: 'MG', cep: '36000000' } },
  pagamento: Object.assign({ metodo: 'pix', totalCobrado: 1030 }, pg) }, extra || {});
module.exports = { casos: [
  { nome: 'Cupom: dados completos da nota + certificados com número fixo (garantia e ouro) e sem valor nos certificados', bug: 'não havia cupom com a nota e os certificados', rodar: async ({ t, ler }) => {
    const f = ler('promo-api.ts'); const ch = '31' + '2612' + '12345678000199' + '55' + '001' + '000000123' + '112345678' + '9';
    const p = pedido({ numeroNota: '123', chaveNFe: ch.padEnd(44, '0').slice(0, 44) }); const sb = mundo(p, { nome: 'ANEL OURO 18K', controleMetal: 'ouro', peso: 3.4, codigoInterno: 'PRD1' });
    const d = await rodar(sb, f, 'dadosCupom(' + JSON.stringify(p) + ')');
    t.igual(d.certificados.garantia, 'G-2026-000042', 'nº do certificado ÚNICO (fixo, derivado do pedido)'); t.ok(d.peca.ehOuro, 'peça de ouro marcada (17/12: garantia e ouro num certificado só)');
    t.igual(d.numero, 42, 'nº do pedido'); t.igual(d.emitente.cnpj, '12345678000199', 'CNPJ do emitente'); t.igual(d.emitente.ie, '123', 'IE'); t.igual(d.nota.numero, '123', 'nº da nota');
    t.igual(d.cliente.cpf, '12345678909', 'CPF do destinatário'); t.igual(d.total, 1030, 'total'); t.igual(d.frete, 30, 'frete'); t.igual(d.entrega.rastreio, 'AB123', 'rastreio');
    t.igual(d.peca.teor, '18K', 'teor tirado do nome'); t.igual(d.peca.pesoG, 3.4, 'peso da peça'); t.ok(d.garantia.secoes.map(x => x.titulo).join() === 'GARANTIA,CORTESIAS,ASSISTÊNCIA' && /90 dias contra defeitos/.test(JSON.stringify(d.garantia.secoes)), 'usa o texto do pós-venda enviado ao cliente (garantia, cortesias, assistência)');
    const sem = await rodar(mundo(pedido({ numeroNota: '9' }), { nome: 'BRINCO PRATA', controleMetal: 'prata' }), f, 'dadosCupom(' + JSON.stringify(pedido({ numeroNota: '9' })) + ')');
    t.ok(!sem.peca.ehOuro, 'peça que não é de ouro: certificado sem a parte do ouro');
  } },
  { nome: 'Cliente: só vê nota e certificado DEPOIS de a nota entrar (e com pedido pago, sem estorno)', bug: 'cliente poderia ver certificado antes da nota', rodar: async ({ t, ler }) => {
    const f = ler('promo-api.ts');
    const antes = pedido({}); let r = await rodar(mundo(antes, null), f, 'opCertificadoCliente({ token: "t" })'); t.ok(r.error && !r.certificado, 'sem nota: certificado não sai');
    r = await rodar(mundo(antes, null), f, 'opNotaCliente({ token: "t" })'); t.ok(r.error && !r.url, 'sem nota: nota não sai');
    const com = pedido({ numeroNota: '55', notaPdf: { path: 'promo/42.pdf', mime: 'application/pdf' } });
    r = await rodar(mundo(com, { nome: 'ANEL OURO 18K', controleMetal: 'ouro' }), f, 'opCertificadoCliente({ token: "t" })'); t.ok(r.ok && r.certificado.certificados.garantia === 'G-2026-000042' && r.certificado.peca.ehOuro, 'com nota: certificado de garantia e do ouro');
    t.ok(!JSON.stringify(r.certificado).match(/1030|1000|total|valor/i), 'certificado não leva valor');
    const sb = mundo(com, null); r = await rodar(sb, f, 'opNotaCliente({ token: "t" })'); t.ok(r.ok && /promo\/42\.pdf/.test(r.url), 'com nota: URL assinada do arquivo');
    r = await rodar(mundo(pedido({ numeroNota: '55', estorno: true }), null), f, 'opCertificadoCliente({ token: "t" })'); t.ok(r.error, 'estornado: nada sai');
    r = await rodar(mundo(pedido({ numeroNota: '55' }, { status: 'cancelado' }), null), f, 'opCertificadoCliente({ token: "t" })'); t.ok(r.error, 'cancelado: nada sai');
    t.ok(/if \(op === "notaCliente"\)/.test(f) && /if \(op === "certificadoCliente"\)/.test(f) && /op === "admCupom"/.test(f), 'ops registradas');
    t.ok(/notaIncluida: notaIncluida\(p\) && !pg\.estorno/.test(f), 'status informa se a nota já entrou');
  } },
  { nome: 'Telas: Ver cupom ao lado da etiqueta (admin) e Ver nota fiscal / Ver certificado no card do cliente', bug: 'sem botões', rodar: async ({ t, ler }) => {
    const a = ler('reforma-admin.html'), p = ler('promo.html');
    t.ok(/data-pmcupom="\$\{p\.id\}"[^>]*>🧾 Ver cupom/.test(a) && /pmApi\('admCupom'/.test(a) && /\[data-pmcupom\]/.test(a), 'admin: botão Ver cupom');
    t.ok(/CERTIFICADO DE GARANTIA/.test(a) && /E DO OURO/.test(a) && /c\.garantia\.secoes/.test(a) && /code128C/.test(a) && /size:80mm auto/.test(a), 'admin: cupom 80 mm com nota, garantia e ouro');
    t.ok(/s\.notaIncluida &&/.test(p) && /id="btVerNota"/.test(p) && /id="btVerCert"/.test(p) && /chamar\('notaCliente'/.test(p) && /chamar\('certificadoCliente'/.test(p), 'cliente: botões só com a nota incluída');
    t.ok(/s\.notaArquivo \? '<button type="button" class="bt" id="btVerNota"/.test(p), 'Ver nota fiscal só se houver o arquivo');
    t.ok(/linear-gradient\(160deg,#5A1633/.test(p) && /Certificado de Garantia/.test(p) && /window\.print\(\)/.test(p), '17/12: certificado do cliente é um cartão nas cores da loja (vinho/ouro/creme), não cupom');
    t.ok(/section\{page-break-after:always/.test(a), '17/12: no cupom 80 mm a nota e o certificado saem em páginas separadas (a impressora corta entre elas)');
  } },
  { nome: 'Cupons de todos: um arquivo só com o cupom de cada pedido pago com nota (R-366)', bug: 'não havia arquivo único de cupons', rodar: async ({ t, ler }) => {
    const a = ler('reforma-admin.html');
    t.ok(/id="pmCuponsTodos"/.test(a) && /pmVerTodosCupons/.test(a) && /function pmCupomSecoes\(c\)/.test(a) && /function pmCupomPagina\(corpo, titulo\)/.test(a), 'botão e funções');
    t.ok(/for\(let i=0;i<lista\.length;i\+\+\)[^}]*admCupom/.test(a) && /corpo \+= pmCupomSecoes\(c\)/.test(a), 'junta o cupom de cada pedido num só documento');
    t.ok(/\['pago','conferido','separado','enviado','entregue'\]\.includes\(p\.status\)[^;]*numeroNota/.test(a), 'só pedidos pagos com nota incluída');
  } },
] };
