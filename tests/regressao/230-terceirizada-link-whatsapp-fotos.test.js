/* R-315 (13/12, Felipe): link do terceirizado por WhatsApp oficial (modelo de Utilidade curto) e fotos da via visíveis na página dele. */
module.exports = { casos: [
 { nome: 'R-315: envio direto só com modelo aprovado, mensagem curta de Utilidade', bug: 'envia sem modelo aprovado ou com texto de marketing', rodar: async ({ t, ler }) => {
   const api = ler('terceirizada-api.ts');
   const b = api.slice(api.indexOf('op === "modeloSolicitar" || op === "linkEnviar"'), api.indexOf('// ===== R-313: link do lote'));
   t.ok(/category: "UTILITY"/.test(b) && /terc\.html\?t=\{\{1\}\}/.test(b), 'modelo de Utilidade com botão de link variável');
   t.ok(/m\.status !== "APPROVED"/.test(b) && /ainda não foi aprovado/.test(b), 'só envia com o modelo aprovado');
   t.ok(/As peças da Vilaça Joias para você estão no link abaixo/.test(b) && !/oferta|desconto|promoção/i.test(b.slice(b.indexOf('const corpo'), b.indexOf('const extras'))), 'texto simples, sem cara de marketing');
   t.ok(/!podePagar\) return erro\("Só a diretoria solicita/.test(b), 'só a diretoria solicita a aprovação');
   t.ok(/\*\*\*\*\*/.test(b), 'resposta não devolve o telefone inteiro');
   t.ok(/meta_modelos/.test(b), 'aparece na tela Modelos de mensagem');
 } },
 { nome: 'R-315: página do terceirizado mostra as fotos da via e as nossas', bug: 'fotos da via escondidas', rodar: async ({ t, ler }) => {
   const p = ler('terc.html');
   t.ok(/Fotos da via/.test(p) && /fotosNossas/.test(p) && /via\.itens/.test(p), 'fotos da via (e dos itens) fora do "ver via completa", mais as fotos que tiramos');
   const ui = ler('os-terceirizada.html'); t.ok(/Enviar direto \(WhatsApp oficial\)/.test(ui) && /SOLICITAR MODELO WHATSAPP/.test(ui), 'botões no card');
 } },
] };
