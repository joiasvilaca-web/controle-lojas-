/* 01/12 (Felipe, REGRAS.md R-149): popups de entrada (nota sem número / pendência) para a vendedora responsável. */
const vm = require('vm');
module.exports = { casos: [
  { nome: 'popupsEntrada: só as vias da vendedora; nota sem número e pendência sem ciente/recado', bug: 'popup de via pendente', rodar: async ({ t, ler }) => {
    const ctx = { window:{}, console, Date, Set, Promise }; vm.createContext(ctx); vm.runInContext(ler('avisos-core.js'), ctx);
    const AC = ctx.window.AvisosCore;
    const agora = Date.now(), pag = [{ valor:100, formaId:'f1', pessoa:'PJ' }];
    const dados = {
      vendas_pdv: [
        { id:'v1', codigoVia:'MC1V', vendedora:'Paty', lojaId:'loja_mc', criadoEm:agora, emissaoNota:'sim', pagamentos:pag },
        { id:'v2', codigoVia:'MC2V', vendedora:'Paty', lojaId:'loja_mc', criadoEm:agora, emissaoNota:'sim', numeroNota:'123', pagamentos:pag },
        { id:'v3', codigoVia:'MC3V', vendedora:'Tania', lojaId:'loja_mc', criadoEm:agora, emissaoNota:'sim', pagamentos:pag },
        { id:'v4', codigoVia:'MC4V', vendedora:'Paty', lojaId:'loja_mc', criadoEm:agora, emissaoNota:'sim', status:'cancelada', pagamentos:pag },
        { id:'v5', codigoVia:'MC5V', vendedora:'Paty', lojaId:'loja_mc', criadoEm:agora, emissaoNota:'sim', pagamentos:[{ valor:50, formaId:'pix', pessoa:'PF' }] },
      ],
      ordens_servico: [
        { id:'o1', codigoVia:'MC9P', vendedora:'Paty', status:'pendencia', observacoes:[{ id:'b1', origem:'oficina', descricao:'[OFICINA] falta foto', criadoEm:1 }] },
        { id:'o2', codigoVia:'MC8P', vendedora:'Paty', status:'pendencia', observacoes:[{ id:'b2', origem:'oficina', descricao:'x', ciente:true }] },
        { id:'o3', codigoVia:'MC7P', vendedora:'Paty', status:'pendencia', observacoes:[{ id:'b3', origem:'oficina', descricao:'x', recado:{ texto:'oi', enviadoEm:'2026-12-01' } }] },
        { id:'o4', codigoVia:'MC6P', vendedora:'Tania', status:'pendencia', observacoes:[{ id:'b4', origem:'oficina', descricao:'x' }] },
      ],
    };
    const gw = async b=> ({ data: (dados[b.table]||[]).map(payload=>({ payload })) });
    const config = { formasPagamento:[{ id:'f1', nome:'DINHEIRO' }, { id:'pix', nome:'PIX' }], funcionarios:[] };
    const r = await AC.popupsEntrada({ gatewayCall: gw, config, user:{ nivel:'vendedora', nome:'PATY', funcionarioId:null } });
    t.ok(r.notas.length === 2 && r.notas.map(n=>n.codigoVia).sort().join() === 'MC1V,MC5V', 'MC1V e MC5V (sem número, dela; Pix PF com nota Sim também cobra — R-157); com número, cancelada e de outra não');
    t.ok(r.pendencias.length === 2 && r.pendencias.map(x=>x.ordem.codigoVia).sort().join() === 'MC7P,MC9P', 'pendência dela sem Ciente (R-185: recado enviado NÃO encerra; só o Ciente)');
    const of = await AC.popupsEntrada({ gatewayCall: gw, config, user:{ nivel:'oficina', nome:'PATY' } });
    t.ok(of.notas.length === 0 && of.pendencias.length === 0, 'oficina não recebe');
  } },
  { nome: 'Index: popups com Lembrar na próxima / Abrir via e Ciente / Abrir pendência', bug: 'aviso de via ao abrir o sistema', rodar: async ({ t, ler }) => {
    const i = ler('index.html');
    t.ok(/rotulo:'Lembrar na próxima'/.test(i) && /rotulo:'Abrir via'/.test(i), 'botões da nota');
    t.ok(/rotulo:'Ciente'/.test(i) && /rotulo:'Abrir pendência'/.test(i), 'botões da pendência');
    t.ok(/mostrarPopupsDaVia\(\)/.test(i) && /<script src="recado-cliente\.js">/.test(i), 'chamado no login e na sessão restaurada');
  } },
] };
