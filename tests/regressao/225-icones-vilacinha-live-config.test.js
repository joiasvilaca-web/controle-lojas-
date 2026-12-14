/* R-307 a R-310 (13/12, Felipe): ícones planos, Vilacinha do cliente, Live na configuração (peça paga some) e grupos em linhas. */
module.exports = { casos: [
 { nome: 'R-307: ícones planos e botão verde dos grupos', bug: 'ícones com aspecto de vidro', rodar: async ({ t, ler }) => {
   const css = ler('cli/cli.css'), js = ler('cli/home.js');
   const gl = (css.match(/\n\.gl\{[^\n]*/) || [''])[0];
   t.ok(gl && !/inset|radial-gradient/.test(gl), 'círculo do ícone sem brilho/vidro');
   t.ok(!/\.j-[a-z-]+\{background-image/.test(css) && !/webp\)\}\.j-/.test(css), 'sem as imagens de bolha');
   t.ok(/function bo\(n\)\{ return h\('span', \{ class:'gl bo'/.test(js) && !/translate\(-\.35 -\.45\)/.test(js), 'ícone desenhado, sem reflexo');
   t.ok(!/25D366|128C4B/.test(css) && !/seta ent/.test(js) && /function zap\(\)/.test(js) && /\.card:active,\.card\.press/.test(css), 'grupos: cartão normal; verde só ao tocar, inteiro (13/12)');
 } },
 { nome: 'R-308: Vilacinha do cliente nas telas novas', bug: 'cliente sem ajuda na tela nova', rodar: async ({ t, ler }) => {
   const js = ler('cli/vilacinha.js'), f = ler('vilacinha-cliente.ts');
   ['home.html', 'loja.html', 'live.html', 'conta.html'].forEach(a => t.ok(/cli\/vilacinha\.js/.test(ler(a)), a + ' carrega o Vilacinha'));
   t.ok(/O que há de novo\?/.test(js) && /functions\/v1\/vilacinha-cliente/.test(js) && !/functions\/v1\/(copiloto|ia-chat|gemini)/.test(js), 'novidades prontas; IA só pela função pública com limite');
   t.ok(/sou o Vilacinha/.test(js) && /sessionStorage\.setItem\('vlFechado', '1'\)/.test(js), 'masculino (R-090) e dá para fechar');
   t.ok(!/wa\.me|api\.whatsapp|send-email|enviar-via/.test(js), 'não envia mensagem');
   t.ok(/NOVIDADES DE DEZEMBRO\/2026/.test(f) && /Grupos de ofertas/.test(f) && /vilaca\.app\/live/.test(f) && /LIMITE_APARELHO = 25/.test(f), 'função conhece as atualizações e mantém o limite');
 } },
 { nome: 'R-309: Live na configuração; peça paga some; live do painel primeiro', bug: 'live só no módulo Site; peça vendida continuava na tela', rodar: async ({ t, ler }) => {
   const cl = ler('cli/config-live.js'), ck = ler('online-checkout.ts'), pub = ler('online-public.ts');
   t.ok(/config-live\.js/.test(ler('reforma-admin.html')) && /CfgLive\.montar/.test(ler('cli/config-site.js')), 'painel da live dentro da Configuração do site');
   ['lives_listar', 'live_salvar', 'live_item', 'live_liberar', 'live_item_remover', 'live_status'].forEach(o => t.ok(cl.includes("'" + o + "'"), 'usa ' + o));
   t.ok(/Disponibilizar/.test(cl) && /Cadastro rápido/.test(cl) && /Selecionar do estoque/.test(cl), 'cadastro rápido, estoque e Disponibilizar');
   t.ok(/itens\.filter\(\(i: any\) => i\.restam > 0 \|\| i\.pagando > 0 \|\| i\.fila > 0\)/.test(ck), 'peça toda paga sai da lista da cliente');
   t.ok(pub.indexOf('if (ao) live =') > 0 && pub.indexOf('if (ao) live =') < pub.indexOf('man.aoVivo === true'), 'live do painel vem antes da manual');
 } },
 { nome: 'R-310: grupos em linhas na configuração', bug: 'grupos num campo de texto difícil', rodar: async ({ t, ler }) => {
   const cs = ler('cli/config-site.js');
   t.ok(/id="gr-add"/.test(cs) && /gr-del/.test(cs) && /chat\.whatsapp\.com/.test(cs) && !/gr-lista/.test(cs), 'uma linha por grupo, com adicionar e tirar');
 } } ] };
