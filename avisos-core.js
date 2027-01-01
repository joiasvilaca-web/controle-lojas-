/* avisos-core.js (22/11/2026) — os AVISOS dos módulos num formato único, para a AGENDA (quadro "Avisos do sistema" e calendário).
 * As regras ficam em AvisosCore.regras (29/11): avisos.html usa as mesmas funções. Mudou a regra? Mude SÓ aqui e no REGRAS.md.
 * Uso: const lista = await AvisosCore.calcular({ gatewayCall, config, user });
 * Cada aviso: { id, modulo, area, icone, grupo, nivel:'danger'|'wait'|'info', titulo, sub, tag,
 *               data:'AAAA-MM-DD'|null (dia no calendário), rotuloData, abrir:{ alvo, registroId?, tab? }, classe:'urgente'|'importante'|'normal' }
 * QUEM VÊ (22/11, ordem do Felipe): só quem PARTICIPA da via (vendedora, funcionário, quem criou ou recebeu) ou a GESTÃO da loja
 * (gerente: todas as vias das lojas dela — o db-gateway já entrega só as lojas dela; diretoria: todas). Fábrica: só os pedidos em poder dela.
 * DP: gestão vê tudo; os demais só a própria ficha.
 * Não grava nada: só lê (pelo db-gateway, com as permissões de quem está logado). Tabela sem permissão = seção some. */
(function(){
  'use strict';
  if(window.AvisosCore) return;
  var DIAS_ORCAMENTO_ABERTO = 5, DIAS_PRONTO_SEM_RETIRADA = 7, STATUS_ORC_FECHADOS = ['aprovado', 'recusado'];
  var CAMPOS_FICHA = [['cpf','CPF'],['rg','RG'],['dataNascimento','Data de nascimento'],['celularParticular','Celular'],['endereco','Endereço'],['numero','Número'],['bairro','Bairro'],['cidade','Cidade'],['estado','Estado'],['cep','CEP'],['dataAdmissao','Data de admissão'],['contatoEmergenciaNome','Contato de emergência'],['contatoEmergenciaTelefone','Telefone de emergência']];
  function hoje(){ var d = new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
  /* 29/11: "sem mudar de status" conta desde a ÚLTIMA mudança (manual ou do robô de envio), não desde a criação do orçamento. */
  function diaUltimaMudancaOrc(o){
    var ds = [];
    if(o.statusAtualizadoEm) ds.push(String(o.statusAtualizadoEm));
    (o.acoesLog || []).forEach(function(a){ if(a && a.em) ds.push(String(a.em)); });
    (o.historico || []).forEach(function(h){ if(h && h.em && /^Status/i.test(String(h.acao || ''))) ds.push(String(h.em)); });
    var ult = ds.sort().pop();
    if(ult){ var d = new Date(ult); if(!isNaN(d)) return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
    return o.data || o.autoBaseData;
  }
  function diasDesde(iso){ if(!iso) return null; var a = new Date(String(iso).slice(0,10)+'T00:00:00'), h = new Date(hoje()+'T00:00:00'); return Math.round((h-a)/86400000); }
  function somaDias(iso, n){ var d = new Date(String(iso).slice(0,10)+'T12:00:00'); d.setDate(d.getDate()+n); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
  function fmt(s){ if(!s) return '—'; var p = String(s).slice(0,10).split('-'); return p.length===3 ? p[2]+'/'+p[1]+'/'+p[0] : s; }
  function plural(n, s, p){ return n+' '+(n===1?s:p); }
  function nomeFunc(f){ var ap = (f && f.apelido || '').trim(); return ap || (f && f.nome) || ''; }
  function via(o){ return (o.codigoVia ? o.codigoVia+' — ' : '') + (o.cliente || 'Sem cliente'); }
  var CLASSE = { danger:'urgente', wait:'importante', info:'normal' };

  /* 29/11 — REGRAS ÚNICAS dos avisos (REGRAS.md R-072, R-081, R-082). A Agenda (calcular) e a tela PAINEL › Avisos (avisos.html)
   * usam ESTAS funções; não copiar a regra para outro arquivo. */
  function obsOficina(o){ return (o.observacoes||[]).filter(function(x){ return x && x.origem==='oficina'; }).sort(function(a,b){ return (b.criadoEm||0)-(a.criadoEm||0); })[0]; }
  var R = {
    DIAS_ORCAMENTO_ABERTO: DIAS_ORCAMENTO_ABERTO, DIAS_PRONTO_SEM_RETIRADA: DIAS_PRONTO_SEM_RETIRADA, STATUS_ORC_FECHADOS: STATUS_ORC_FECHADOS,
    hoje: hoje, diasDesde: diasDesde, diaUltimaMudancaOrc: diaUltimaMudancaOrc, obsOficina: obsOficina,
    /* R-418: o que a gerência precisa saber — devolução de item e cancelamento de via paga dos últimos 7 dias. */
    cancelamentosRecentes: function(vendas, ordens, agora){
      var lim = (agora || Date.now()) - 7*86400000, out = [];
      var brl = function(v){ return 'R$ ' + (Math.round((Number(v)||0)*100)/100).toLocaleString('pt-BR', { minimumFractionDigits:2, maximumFractionDigits:2 }); };
      var ver = function(r, tipo){
        var v = (r.codigoVia || 'sem via') + ' — ' + (r.cliente || 'Sem cliente');
        (r.trocas||[]).forEach(function(t){
          if(!t || t.tipoMov!=='devolucao' || t.desfeita || !(Number(t.criadoEm) >= lim)) return;
          out.push({ id:t.id, em:Number(t.criadoEm), lojaId:r.lojaId, titulo:v, oque:(t.formaDiferenca==='__credito' ? 'Devolução com crédito' : 'Devolução em dinheiro/estorno') + ': ' + (t.itemAntigoDescricao||'item'), valor:brl(t.itemAntigoValor), por:t.feitoPor||'', saiDinheiro:t.formaDiferenca!=='__credito' });
        });
        var d = r.cancelamentoDestino, em = Number(r.canceladoEm)||0;
        if(d && em >= lim && (r.status==='cancelada' || r.status==='cancelado')){
          var rot = d.tipo==='credito' ? 'virou crédito' : d.tipo==='devolvido' ? 'dinheiro devolvido' : d.tipo==='duplicidade' ? 'lançada em duplicidade' : d.tipo==='nao_valeu' ? 'a venda não valeu' : 'devolvido';
          out.push({ id:r.id, em:em, lojaId:r.lojaId, titulo:v, oque:tipo + ' cancelad' + (tipo==='Venda'?'a':'o') + ': ' + rot, valor:brl(d.valor), por:r.canceladoPor||'', saiDinheiro:d.tipo!=='credito' });
        }
      };
      (vendas||[]).forEach(function(r){ if(r) ver(r, 'Venda'); });
      (ordens||[]).forEach(function(r){ if(r) ver(r, 'Pedido'); });
      return out.sort(function(a,b){ return b.em - a.em; });
    },
    /* R-421: vendas no FIADO dos últimos 7 dias. Pedido: só da Nova venda e só o fiado escolhido (o "restante a pagar depois" não é fiado de venda). */
    fiadosRecentes: function(vendas, ordens, agora){
      var lim = (agora || Date.now()) - 7*86400000, out = [];
      var ver = function(r, tipo){
        var av = r && r.fiadoAviso;   // R-423: carimbo do servidor
        if(!r || !(Number(av ? av.em : r.criadoEm) >= lim) || ['cancelada','cancelado','rascunho','abandonada'].indexOf(String(r.status||''))>=0 || r.tipo==='recebimentoFiado' || r.tipo==='recargaCredito') return;
        var v = (r.pagamentos||[]).reduce(function(a,p){ return a + (p && p.formaId==='__fiado' && !p.resto ? (Number(p.valor)||0) : 0); }, 0);
        if(av) v = Number(av.valor)||0;
        if(v > 0.009) out.push({ id:'fiado:'+r.id, em:Number(av ? av.em : r.criadoEm), lojaId:r.lojaId, titulo:(r.codigoVia||'sem via') + ' — ' + (r.cliente||'Sem cliente'), oque:tipo + ' no fiado', por:r.vendedora||'',
          valor:'R$ ' + (Math.round(v*100)/100).toLocaleString('pt-BR', { minimumFractionDigits:2, maximumFractionDigits:2 }) });
      };
      (vendas||[]).forEach(function(r){ ver(r, 'Venda'); });
      (ordens||[]).forEach(function(r){ if(r && (r.telaUnica || r.fiadoAviso)) ver(r, 'Pedido'); });
      return out.sort(function(a,b){ return b.em - a.em; });
    },
    /* R-082: pendência com Ciente some para todos, menos a Fábrica */
    pendenciaResolvida: function(ob){ return !!(ob && ob.ciente===true); },   // 07/12 (R-185): SÓ o Ciente encerra (recado ao cliente não destrava mais; antes R-149 aceitava o recado)
    pendenciaVisivel: function(o, user){ if(o.status!=='pendencia') return false; var ob = obsOficina(o); return (user && user.nivel==='oficina') || !R.pendenciaResolvida(ob); },
    /* R-349 (16/12): via APROVADA que não foi para a fábrica. Devolve o motivo ('' = não está parada). ult = ultimoEnvioPorLoja(ordens). */
    ultimoEnvioPorLoja: function(ordens){ var m = {}; (ordens||[]).forEach(function(o){ var t = Number(o && o.enviadoFabricaEm)||0; if(t && o.lojaId && t > (m[o.lojaId]||0)) m[o.lojaId] = t; }); return m; },
    viaParadaNaLoja: function(o, ult, agora){
      if(!o || o.status!=='aguardando' || (o.autorizacao && o.autorizacao.status==='pendente')) return '';
      var c = Number(o.criadoEm)||0, n = new Date(agora || Date.now());
      if(c && ult && ult[o.lojaId] && c < ult[o.lojaId]) return 'Ficou para trás no último envio para a fábrica';
      if(c){ var d = new Date(c); if(new Date(d.getFullYear(), d.getMonth(), d.getDate()) < new Date(n.getFullYear(), n.getMonth(), n.getDate())) return 'Lançada em ' + d.toLocaleDateString('pt-BR') + ' e ainda não enviada'; }
      if(o.viaFabricaFalhou && !o.viaFabricaImpressaEm) return 'A via da fábrica não foi impressa';
      return '';
    },
    osVencida: function(o, hj){ return o.status==='aguardando' && !!o.data && o.data < (hj||hoje()); },
    orcAberto: function(o){ return STATUS_ORC_FECHADOS.indexOf(o.status) < 0 && !o.rascunho && !o.convertidoEm; },
    orcVencido: function(o, hj){ return !!o.validade && o.validade < (hj||hoje()); },
    /* R-072: parado = dias desde a última mudança de status */
    orcParado: function(o, hj){ return !R.orcVencido(o, hj) && (diasDesde(diaUltimaMudancaOrc(o))||0) >= DIAS_ORCAMENTO_ABERTO; },
  };

  /* 23/11: função ADMINISTRATIVO (marca em user.permissoes._perfil, gravada pelo DP › Funções). */
  function ehAdm(user){ return !!(user && user.permissoes && user.permissoes._perfil==='administrativo'); }
  /* CONTROLES DO ADMINISTRATIVO — o que a administração confere todo dia (não é métrica de venda):
   * Fiscal (nota marcada sem número, nota de devolução pendente), Caixa (dia sem fechar, recebimento com falha na conciliação)
   * e Vias (sem pagamento lançado, abandonadas da semana). Devolve a mesma forma de aviso do calcular(). Só lê. */
  var DIAS_FISCAL = 30, DIAS_CAIXA = 3, DIAS_ABANDONO = 7;
  async function controlesAdm(ctx, ordensLidas){
    var gw = ctx.gatewayCall, config = ctx.config || {}, hj = hoje(), out = [];
    async function ler(table){ try{ var r = await gw({ op:'selectAll', table:table }); if(!r || r.error) return null; return (r.data||[]).map(function(x){ return x.payload; }).filter(Boolean); }catch(e){ return null; } }
    function add(a){ a.classe = CLASSE[a.nivel] || 'normal'; out.push(a); }
    function dia(v){ return String(v||'').slice(0,10); }
    function nomeLoja(id){ var l = (config.lojas||[]).find(function(x){ return x.id===id; }); return l ? (l.nomeFantasia || l.nome || '') : ''; }
    var rr = await Promise.all([ ordensLidas ? Promise.resolve(ordensLidas) : ler('ordens_servico'), ler('vendas_pdv') ]);
    var ordens = rr[0] || [], vendas = (rr[1] || []).filter(function(v){ return v && v.tipo!=='recargaCredito' && v.tipo!=='recebimentoFiado'; });
    var vivaV = function(v){ return v.status!=='cancelada'; }, vivaO = function(o){ return ['cancelado','rascunho'].indexOf(String(o.status||''))<0; };
    var recente = function(d, n){ var x = diasDesde(dia(d)); return x !== null && x >= 0 && x <= n; };
    function registros(){ return vendas.filter(vivaV).map(function(v){ return { r:v, alvo:'vendas', tipo:'Venda' }; }).concat(ordens.filter(vivaO).map(function(o){ return { r:o, alvo:'os', tipo:'Pedido' }; })); }
    // ---------- FISCAL ----------
    registros().forEach(function(x){
      var r = x.r, base = { modulo:'CONTROLES', area:'Fiscal', icone:'documento', abrir:{ alvo:x.alvo, registroId:r.id } };
      var sub = x.tipo + (nomeLoja(r.lojaId)?' · '+nomeLoja(r.lojaId):(r.loja?' · '+r.loja:'')) + (r.vendedora?' · '+r.vendedora:'');
      (r.trocas||[]).forEach(function(t){
        if(t && t.fiscal && t.fiscal.precisa && !String(t.fiscal.notaDevolucao||'').trim())
          add(Object.assign({}, base, { id:'adm-notadev-'+r.id+'-'+t.id, grupo:'Nota de devolução pendente', nivel:'danger', titulo:via(r), sub:sub+' · '+(t.tipoMov==='devolucao'?'devolução':'troca')+' em '+fmt(dia(t.data))+(t.fiscal.notaOriginal?' · nota original '+t.fiscal.notaOriginal:''), tag:'emitir nota', data:dia(t.data)||null, rotuloData:'Nota de devolução' }));
      });
      if(r.emissaoNota==='sim' && !String(r.numeroNota||'').trim() && recente(r.data, DIAS_FISCAL) && dia(r.data) < hj)
        add(Object.assign({}, base, { id:'adm-semnum-'+r.id, grupo:'Nota fiscal marcada, sem número', nivel:'wait', titulo:via(r), sub:sub+' · '+fmt(dia(r.data)), tag:'sem número', data:dia(r.data), rotuloData:'Nota sem número' }));
    });
    // ---------- CAIXA ----------
    var dias = []; for(var i=1;i<=DIAS_CAIXA;i++) dias.push(somaDias(hj, -i));
    var pares = [];
    (config.lojas||[]).forEach(function(l){ dias.forEach(function(d){ if(vendas.some(function(v){ return vivaV(v) && v.lojaId===l.id && dia(v.data)===d; })) pares.push({ l:l, d:d }); }); });
    var fechs = await Promise.all(pares.map(function(p){ return gw({ op:'kvGet', table:'painel_ordens_kv', params:{ key:'caixa_fech:'+p.l.id+':'+p.d } }).then(function(r){ return r && !r.error ? { ok:true, v:r.value } : { ok:false }; }).catch(function(){ return { ok:false }; }); }));
    pares.forEach(function(p, k){
      var f = fechs[k]; if(!f.ok || (f.v && f.v.fechado)) return;   // sem permissão de leitura = não acusa
      add({ modulo:'CONTROLES', area:'Caixa', icone:'dinheiro', abrir:{ alvo:'caixa' }, id:'adm-caixa-'+p.l.id+'-'+p.d, grupo:'Caixa do dia sem fechar', nivel:'danger', titulo:(p.l.nomeFantasia||p.l.nome||'Loja')+' — '+fmt(p.d), sub:'Houve venda neste dia e o caixa não foi fechado', tag:plural(diasDesde(p.d),'dia','dias'), data:p.d, rotuloData:'Caixa aberto' });
    });
    vendas.filter(function(v){ return vivaV(v) && v.conciliacao && v.conciliacao.status==='falha'; }).forEach(function(v){
      add({ modulo:'CONTROLES', area:'Caixa', icone:'dinheiro', abrir:{ alvo:'conciliacao' }, id:'adm-conc-'+v.id, grupo:'Conciliação: recebimento com falha', nivel:'danger', titulo:via(v), sub:'Venda de '+fmt(dia(v.data))+(nomeLoja(v.lojaId)?' · '+nomeLoja(v.lojaId):'')+' · o valor esperado não entrou', tag:'conferir', data:dia(v.data)||null, rotuloData:'Conciliação' });
    });
    // ---------- VIAS ----------
    ordens.forEach(function(o){
      var base = { modulo:'CONTROLES', area:'Vias', icone:'recibo', abrir:{ alvo:'os', registroId:o.id } };
      var sub = (o.serviceTypeName||o.descricao||'Serviço') + (o.loja?' · '+o.loja:'') + (o.vendedora?' · '+o.vendedora:'');
      var semCobranca = (o.itens||[]).length && o.itens.every(function(it){ return it.semCobranca; });
      if(['cancelado','rascunho','abandonada'].indexOf(String(o.status||''))<0 && !semCobranca && !o.valorTotal && (!o.pagamentos || !o.pagamentos.length))
        add(Object.assign({}, base, { id:'adm-sempag-'+o.id, grupo:'Pedido sem pagamento lançado', nivel:'wait', titulo:via(o), sub:sub, tag:'sem pagamento', data:o.data||null, rotuloData:'Sem pagamento' }));
      var em = Number((o.abandono && o.abandono.em) || o.statusEm) || 0;
      if(o.status==='abandonada' && em && (Date.now()-em) <= DIAS_ABANDONO*86400000)
        add(Object.assign({}, base, { id:'adm-aband-'+o.id, grupo:'Vias que entraram como abandonada', nivel:'danger', titulo:via(o), sub:sub+(o.abandono&&o.abandono.por?' · por '+o.abandono.por:''), tag:'abandonada', data:dia(new Date(em).toISOString()), rotuloData:'Abandonada' }));
    });
    return out;
  }

  async function calcular(ctx){
    var gw = ctx.gatewayCall, config = ctx.config || {}, user = ctx.user || {};
    var gestao = user.nivel==='diretoria' || user.nivel==='gerente', oficina = user.nivel==='oficina', adm = ehAdm(user);
    var fu = (config.funcionarios||[]).find(function(x){ return x.id===user.funcionarioId; }) || {};
    var meus = [user.nome, user.apelido, fu.nome, fu.apelido].map(function(n){ return String(n||'').trim().toLowerCase(); }).filter(Boolean);
    function participo(o){ return ['vendedora','funcionario','criadoPor','recebidoPor'].some(function(k){ var v = String(o[k]||'').trim().toLowerCase(); return v && meus.indexOf(v) >= 0; }); }
    var ST_OFICINA = ['enviado_fabrica','em_producao','pendencia','oficina_pronto'];
    function vejoVia(o, pedido){ if(gestao) return true; if(oficina) return pedido && ST_OFICINA.indexOf(String(o.status||'')) >= 0; return participo(o); }
    function minhaFicha(f){ return f.funcionarioId===user.funcionarioId || meus.indexOf(String(f.nome||'').trim().toLowerCase()) >= 0 || meus.indexOf(String(f.apelido||'').trim().toLowerCase()) >= 0; }
    var hj = hoje(), out = [];
    async function ler(table){ try{ var r = await gw({ op:'selectAll', table:table }); if(!r || r.error) return null; return (r.data||[]).map(function(x){ return x.payload; }).filter(Boolean); }catch(e){ return null; } }
    function add(a){ a.classe = CLASSE[a.nivel] || 'normal'; out.push(a); }
    var nomeSt = function(id){ var s = (config.statusOrcamento||[]).find(function(x){ return x.id===id; }); return s ? (s.nome || s.label || id) : (id || '—'); };

    var r = await Promise.all([ ler('ordens_servico'), ler('orcamentos'), ler('dp_funcionarios') ]);
    var ordens = r[0], orcs = r[1], fichas = r[2];

    var ultEnvio = R.ultimoEnvioPorLoja(ordens);   // R-349
    // ---------- CAIXA › Pedido ----------
    (ordens||[]).filter(function(o){ return vejoVia(o, true); }).forEach(function(o){
      var base = { modulo:'CAIXA', area:'Pedido', icone:'recibo', abrir:{ alvo:'os', registroId:o.id } };
      var sub = (o.serviceTypeName||o.descricao||'Serviço') + (o.loja?' · '+o.loja:'') + (o.vendedora?' · '+o.vendedora:'');
      if(o.status==='pendencia'){
        if(!R.pendenciaVisivel(o, user)) return;   // 29/11 (R-082): com CIENTE dado, some para todos menos a Fábrica
        var ob = R.obsOficina(o);
        var motivo = ob ? String(ob.descricao||'').replace(/^\[OFICINA\]\s*/,'').trim() : '';
        add(Object.assign({}, base, { id:'os-pend-'+o.id, grupo:'Vias em pendência', nivel:'danger', titulo:via(o), sub: motivo ? 'Fábrica: '+motivo : sub, tag:'pendência', data:o.data||null, rotuloData:'Pendência', ordem:o, obsId: ob ? ob.id : null }));   // 22/11: ordem/obsId → Ciente e recado ao cliente
      } else if(!oficina && R.viaParadaNaLoja(o, ultEnvio)){   // R-349: nunca para a Fábrica; nada vai para o cliente
        add(Object.assign({}, base, { id:'os-parada-'+o.id, grupo:'Vias que não foram para a fábrica', nivel: (Date.now() - (Number(o.criadoEm)||Date.now())) > 86400000 ? 'danger' : 'wait', titulo:via(o), sub:R.viaParadaNaLoja(o, ultEnvio)+' · '+sub, tag:'na loja', data:o.data||null, rotuloData:'Na loja' }));
      } else if(R.osVencida(o, hj)){
        add(Object.assign({}, base, { id:'os-venc-'+o.id, grupo:'Vencidos ainda na fábrica', nivel:'danger', titulo:via(o), sub:sub+' · entrega prevista '+fmt(o.data), tag:plural(diasDesde(o.data),'dia','dias')+' de atraso', data:o.data, rotuloData:'Atrasado' }));
      }   // 29/11: "Prontos sem retirada" não aparece mais na Agenda para ninguém
    });

    // ---------- CAIXA › Orçamento ----------
    (adm ? [] : (orcs||[])).filter(function(o){ return R.orcAberto(o) && vejoVia(o, false); }).forEach(function(o){
      var base = { modulo:'CAIXA', area:'Orçamento', icone:'documento', abrir:{ alvo:'orcamentos', registroId:o.id } };
      var sub = 'Status: '+nomeSt(o.status)+(o.vendedora?' · '+o.vendedora:'');
      if(R.orcVencido(o, hj)){
        add(Object.assign({}, base, { id:'orc-venc-'+o.id, grupo:'Validade vencida, ainda em aberto', nivel:'danger', titulo:via(o), sub:sub+' · validade '+fmt(o.validade), tag:'expirado', data:o.validade, rotuloData:'Venceu' }));
      } else if(R.orcParado(o, hj)){
        add(Object.assign({}, base, { id:'orc-parado-'+o.id, grupo:'Abertos sem mudar de status', nivel:'wait', titulo:via(o), sub:sub+' · criado '+fmt(o.data)+(o.validade?' · vale até '+fmt(o.validade):''), tag:plural(diasDesde(diaUltimaMudancaOrc(o))||0,'dia','dias')+' parado', data:null }));
      }
    });

    // ---------- CONFIGURAÇÕES › Departamento pessoal ----------
    if(fichas){
      var base = { modulo:'DP', area:'Departamento pessoal', icone:'usuarios', abrir:{ alvo:'dp', tab:'funcionarios' } };
      fichas.filter(function(f){ return (f.status||'ativo')!=='desligado' && (gestao || minhaFicha(f)); }).forEach(function(f){
        var faltam = CAMPOS_FICHA.filter(function(c){ return !String(f[c[0]]||'').trim(); }).map(function(c){ return c[1]; });
        var pix = !!String(f.chavePix||'').trim(), conta = !!(String(f.banco||'').trim() && String(f.agencia||'').trim() && String(f.conta||'').trim());
        if(!pix && !conta) faltam.push('Dados bancários ou chave Pix');
        if(faltam.length) add(Object.assign({}, base, { id:'dp-ficha-'+(f.id||f.nome), grupo:'Fichas incompletas', nivel:'wait', titulo:nomeFunc(f)||f.nome||'Sem nome', sub:'Faltam: '+faltam.join(', '), tag:plural(faltam.length,'campo','campos'), data:null }));
        if(gestao && f.dataAdmissao){
          var d = diasDesde(f.dataAdmissao);
          if(d !== null && d >= 0 && d < 90){
            var restam = 90 - d;
            add(Object.assign({}, base, { id:'dp-exp-'+(f.id||f.nome), grupo:'Período de experiência', nivel: restam<=10 ? 'danger' : 'info', titulo:f.nome||nomeFunc(f), sub:'Admissão '+fmt(f.dataAdmissao)+' · Loja: '+(f.loja||'—'), tag:plural(restam,'dia restante','dias restantes'), data:somaDias(f.dataAdmissao, 90), rotuloData:'Fim da experiência' }));
          }
        }
      });
      if(gestao) (config.funcionarios||[]).filter(function(fc){ return !fichas.some(function(f){ return f.funcionarioId===fc.id || (f.nome||'').trim().toLowerCase()===(fc.nome||'').trim().toLowerCase(); }); }).forEach(function(fc){
        add(Object.assign({}, base, { id:'dp-semficha-'+fc.id, grupo:'Sem ficha de RH', nivel:'danger', titulo:nomeFunc(fc)||fc.nome, sub:'Cadastrado no sistema, mas sem a ficha de RH preenchida', tag:'sem ficha', data:null }));
      });
    }
    if(adm){ try{ (await controlesAdm(ctx, ordens)).forEach(function(a){ out.push(a); }); }catch(e){ console.error('controles adm', e); } }   // 23/11
    var ordem = { danger:0, wait:1, info:2 };
    out.sort(function(a,b){ return (ordem[a.nivel]-ordem[b.nivel]) || String(a.data||'9').localeCompare(String(b.data||'9')); });
    return out;
  }

  /* 01/12 (Felipe, R-149): POPUPS DE ENTRADA para a vendedora RESPONSÁVEL pela via: (1) via com nota fiscal sem número; (2) via em PENDÊNCIA da Fábrica sem Ciente/recado.
   * Devolve { notas:[{id,alvo,tipo,codigoVia,cliente,data,vendedora}], pendencias:[{ordem, ob}] }. Só lê. A regra da nota é a mesma do Dados incompletos (dashboard.html). */
  var RJ_CORTE = 1796170904003;
  async function popupsEntrada(ctx){
    var gw = ctx.gatewayCall, config = ctx.config || {}, user = ctx.user || {}, out = { notas:[], pendencias:[] };
    if(!user || user.nivel==='oficina') return out;
    var fu = (config.funcionarios||[]).find(function(x){ return x.id===user.funcionarioId; }) || {};
    var meus = [user.nome, user.apelido, fu.nome, fu.apelido].map(function(n){ return String(n||'').trim().toLowerCase(); }).filter(Boolean);
    function minha(r){ var v = String(r.vendedora||'').trim().toLowerCase(); return (!!v && meus.indexOf(v) >= 0) || (!!user.funcionarioId && r.vendedoraId===user.funcionarioId); }
    async function ler(table){ try{ var r = await gw({ op:'selectAll', table:table }); if(!r || r.error) return []; return (r.data||[]).map(function(x){ return x.payload; }).filter(Boolean); }catch(e){ return []; } }
    var rr = await Promise.all([ ler('vendas_pdv'), ler('ordens_servico') ]);
    var vendas = rr[0].filter(function(v){ return v.tipo!=='recargaCredito' && v.tipo!=='recebimentoFiado'; }), ordens = rr[1];
    var formaNome = function(id){ var f = (config.formasPagamento||[]).find(function(x){ return x.id===id; }); return String((f && f.nome) || id || ''); };
    var viva = function(r){ return ['cancelada','cancelado','abandonada','rascunho'].indexOf(String(r.status||'')) < 0 && !(r.lojaId==='loja_rj' && !(Number(r.criadoEm) > RJ_CORTE)); };
    function dia(r){ var d = r.criadoEm ? new Date(Number(r.criadoEm)) : null; return d && !isNaN(d) ? d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0') : String(r.data||'').slice(0,10); }
    function semNum(r){ return r.emissaoNota==='sim' && (r.pagamentos||[]).some(function(p){ return Number(p.valor) > 0; }) && !String(r.numeroNota||'').trim(); }   /* 02/12: Pix PF com nota Sim também cobra o número */
    vendas.concat(ordens.map(function(o){ o.__os = true; return o; })).forEach(function(r){
      if(!viva(r) || !minha(r) || !semNum(r)) return;
      out.notas.push({ id:r.id, alvo:r.__os ? 'pedido' : 'venda', tipo:r.__os ? 'Pedido' : 'Venda', codigoVia:r.codigoVia||'', cliente:r.cliente||'', data:dia(r), vendedora:r.vendedora||'' });
    });
    out.notas.sort(function(a,b){ return String(a.data).localeCompare(String(b.data)); });
    ordens.forEach(function(o){
      if(o.status!=='pendencia' || !minha(o) || !R.pendenciaVisivel(o, user)) return;
      var ob = obsOficina(o); if(ob) out.pendencias.push({ ordem:o, ob:ob });
    });
    return out;
  }
  window.AvisosCore = { popupsEntrada: popupsEntrada, calcular: calcular, controlesAdm: controlesAdm, ehAdm: ehAdm, regras: R };
})();
