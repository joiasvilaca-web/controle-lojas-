/* R-405 (29/12, Felipe): alerta de FRAUDE ao escolher o cliente na Venda, no Pedido e no Orçamento.
 * Janela vermelha uma vez por escolha + faixa fixa embaixo do nome. Só avisa: não bloqueia nem envia mensagem.
 *  - FraudeAviso.ligar(wrap, cliente|null, gatewayCall, config): chamado sempre que o campo de cliente é redesenhado.
 *  - FraudeAviso.chip(cliente, config): etiqueta FRAUDE na lista de resultados da busca. */
(function(){
  var ID = 'tag_fraude';
  function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function dig(s){ return String(s==null?'':s).replace(/\D/g,''); }
  function tem(c, config){
    var ids = (c && c.tags) || [], lista = (config && config.tagsClientes) || [];
    return ids.some(function(id){ return id===ID || lista.some(function(t){ return t && t.id===id && String(t.nome||'').trim().toUpperCase()==='FRAUDE'; }); });
  }
  function quando(em){ var d = new Date(em); return em && !isNaN(d) ? d.toLocaleDateString('pt-BR', { timeZone:'America/Sao_Paulo' }) : ''; }
  function infos(c){ return (Array.isArray(c && c.fraudeInfos) ? c.fraudeInfos : []).slice().reverse(); }
  function css(){
    if(document.getElementById('frCss')) return;
    var s = document.createElement('style'); s.id = 'frCss';
    s.textContent = '.fr-chip{display:inline-block;margin-left:6px;padding:1px 7px;border-radius:999px;background:#991B1B;color:#fff;font-size:11px;font-weight:700;vertical-align:middle;}'
      + '.fr-faixa{margin:8px 0 0;padding:10px 12px;border-radius:10px;background:#991B1B;color:#fff;font-size:13.5px;line-height:1.45;overflow-wrap:anywhere;}'
      + '.fr-faixa button{margin-left:8px;min-height:32px;padding:0 10px;border:1px solid #fff;border-radius:8px;background:transparent;color:#fff;font:inherit;font-weight:700;cursor:pointer;}'
      + '.fr-fundo{position:fixed;inset:0;z-index:100001;background:rgba(20,10,14,.6);display:flex;align-items:center;justify-content:center;padding:16px;}'
      + '.fr-caixa{width:100%;max-width:440px;max-height:90vh;overflow:auto;box-sizing:border-box;padding:20px;border-radius:14px;border-top:8px solid #991B1B;background:#fff;color:#1c1417;box-shadow:0 12px 40px rgba(0,0,0,.35);font-family:inherit;}'
      + '.fr-caixa h3{margin:0 0 8px;color:#991B1B;font-size:18px;} .fr-caixa p{margin:0 0 12px;font-size:14px;line-height:1.5;}'
      + '.fr-item{padding:8px 0;border-top:1px solid #ddd;font-size:13.5px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere;} .fr-item b{display:block;font-size:12px;}'
      + '.fr-caixa button{width:100%;min-height:46px;margin-top:14px;border:0;border-radius:10px;background:#991B1B;color:#fff;font:inherit;font-weight:700;cursor:pointer;}';
    document.head.appendChild(s);
  }
  function chip(c, config){ if(!tem(c, config)) return ''; css(); return '<span class="fr-chip">FRAUDE</span>'; }
  function janela(c){
    css(); var velha = document.getElementById('frJanela'); if(velha) velha.remove();
    var l = infos(c), f = document.createElement('div'); f.className = 'fr-fundo'; f.id = 'frJanela';
    f.innerHTML = '<div class="fr-caixa" role="alertdialog" aria-modal="true" aria-labelledby="frTit"><h3 id="frTit">Atenção: alerta de FRAUDE</h3>'
      + '<p><b>' + esc(c.nome||'Este cliente') + '</b> está com a tag FRAUDE no cadastro. Fale com a gerência antes de continuar.</p>'
      + (l.length ? l.map(function(x){ return '<div class="fr-item"><b>' + esc([quando(x.em), x.por].filter(Boolean).join(' · ')) + '</b>' + esc(x.texto) + '</div>'; }).join('') : '<p>Nenhuma informação registrada.</p>')
      + '<button type="button">Entendi</button></div>';
    var antes = document.activeElement;
    function fechar(){ f.remove(); if(antes && antes.isConnected && antes.focus) antes.focus(); }
    f.querySelector('button').onclick = fechar;
    f.addEventListener('keydown', function(e){ if(e.key==='Escape') fechar(); if(e.key==='Tab') e.preventDefault(); });
    document.body.appendChild(f); f.querySelector('button').focus();
  }
  /* Via que veio de orçamento/reserva traz só nome e telefone: acha o cadastro pelo CELULAR (nunca pelo nome, para não acusar homônimo). */
  async function completo(c, gateway){
    if(c.id || Array.isArray(c.tags)) return c;
    var d = dig(c.telefone).slice(-9); if(d.length < 9 || !gateway) return c;
    var alvo = dig(c.telefone).slice(-11);
    /* o cadastro guarda o celular só com números (maioria) ou como (32) 99999-1111: procura dos dois jeitos */
    try{
      for(var termo of [alvo, d.slice(0,5)+'-'+d.slice(5)]){
        var r = await gateway({ op:'searchClients', params:{ termo: termo } });
        var achado = ((r && r.data) || []).find(function(x){ return dig(x.telefone).slice(-11)===alvo; });
        if(achado) return achado;
      }
      return c;
    }catch(e){ return c; }
  }
  async function ligar(wrap, cli, gateway, config){
    if(!wrap) return;
    var vez = wrap.__frVez = (wrap.__frVez||0) + 1;
    if(!cli){ wrap.__frAvisado = ''; return; }
    var c = await completo(cli, gateway);
    if(vez !== wrap.__frVez || !wrap.isConnected || !tem(c, config)) return;
    var alvo = wrap.querySelector('.cli-ac-selecionado'); if(!alvo) return;
    css();
    var fx = document.createElement('div'); fx.className = 'fr-faixa'; fx.setAttribute('role','alert');
    fx.innerHTML = '<b>ALERTA DE FRAUDE.</b> Fale com a gerência antes de continuar.<button type="button">Ver informações</button>';
    fx.querySelector('button').onclick = function(){ janela(c); };
    alvo.insertAdjacentElement('afterend', fx);
    var chave = c.id || dig(c.telefone);
    if(wrap.__frAvisado !== chave){ wrap.__frAvisado = chave; janela(c); }
  }
  window.FraudeAviso = { ligar: ligar, chip: chip, tem: tem };
})();
