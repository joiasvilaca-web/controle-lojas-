/* 29/12 (Felipe, R-408; caso MC391S): "os disparos não estão acontecendo" — o sistema mostrava "enviado" (a Meta aceitou),
 * mas não recebia o retorno de entrega: não dava para saber se a mensagem chegou nem por que não chegou.
 * disparo-cloud guarda o id da mensagem (wamid); disparo-status recebe o retorno da Meta e grava enviada/entregue/lida/falhou + motivo. */
const ts = require('typescript');
module.exports = { casos: [
  { nome: 'retorno da Meta vira status e motivo em português', bug: 'falha de entrega ficava invisível', rodar: async ({ t, ler }) => {
    const f = ler('disparo-status.ts');
    const core = f.slice(f.indexOf('/* STATUS-CORE'), f.indexOf('/* FIM STATUS-CORE */'));
    const js = ts.transpileModule(core, { compilerOptions: { target: 'es2022' } }).outputText;
    const { resumoStatus, deveGravar } = new Function(js + '; return { resumoStatus, deveGravar };')();
    const ok = resumoStatus({ id: 'wamid.A', status: 'delivered', timestamp: '1798570000' });
    t.ok(ok && ok.status === 'entregue' && ok.wamid === 'wamid.A' && ok.erro === '', 'entregue');
    t.ok(resumoStatus({ id: 'w', status: 'read' }).status === 'lida' && resumoStatus({ id: 'w', status: 'sent' }).status === 'enviada', 'lida e enviada');
    const fa = resumoStatus({ id: 'w', status: 'failed', errors: [{ code: 131042, title: 'Business eligibility payment issue', error_data: { details: 'Payment method missing' } }] });
    t.ok(fa.status === 'falhou' && /pagamento/i.test(fa.erro) && /131042/.test(fa.erro) && /Payment method missing/.test(fa.erro), 'falha de pagamento explicada: ' + fa.erro);
    t.ok(/não tem WhatsApp/.test(resumoStatus({ id: 'w', status: 'failed', errors: [{ code: 131026 }] }).erro), 'número sem WhatsApp explicado');
    t.ok(/não entregou/.test(resumoStatus({ id: 'w', status: 'failed', errors: [{ code: 999 }] }).erro), 'código desconhecido tem texto padrão');
    t.ok(resumoStatus({ status: 'delivered' }) === null && resumoStatus({ id: 'w', status: 'deleted' }) === null, 'sem id ou status estranho: ignora');
    // ordem: a Meta pode mandar fora de ordem
    t.ok(deveGravar('aceita', 'enviada') && deveGravar(null, 'entregue') && deveGravar('entregue', 'lida'), 'avança');
    t.ok(!deveGravar('lida', 'entregue') && !deveGravar('entregue', 'enviada'), 'não volta atrás');
    t.ok(deveGravar('enviada', 'falhou') && !deveGravar('entregue', 'falhou') && !deveGravar('falhou', 'entregue'), 'falhou só antes de entregar, e é final');
  } },
  { nome: 'disparo-status só grava: assinatura obrigatória, nada enviado a cliente', bug: 'webhook aberto ou robô respondendo cliente', rodar: async ({ t, ler }) => {
    const f = ler('disparo-status.ts');
    t.ok(/if \(!secret\) \{[^\n]*return json\(\{ error: "assinatura não configurada" \}, 401\)/.test(f), 'sem segredo salvo: recusa');
    t.ok(/if \(!\(await assinaturaOk\(secret, raw, req\.headers\.get\("x-hub-signature-256"\)\)\)\)[^\n]*401/.test(f), 'assinatura inválida: recusa');
    t.ok(f.indexOf('assinaturaOk(secret, raw') < f.indexOf('JSON.parse(raw)'), 'confere a assinatura ANTES de ler o conteúdo');
    t.ok(/if \(tk && url\.searchParams\.get\("hub\.mode"\) === "subscribe" && igual\(/.test(f), 'verificação da Meta só com o token salvo');
    t.ok(!/fetch\(/.test(f), 'não chama nenhum serviço externo (não envia mensagem)');
    t.ok(!/atendimento_mensagens|atendimento-bot|marketing_fila/.test(f.replace(/^\/\/.*$/mg, '')), 'não grava no chat, não aciona o bot, não mexe na fila');
    t.ok(/Deno\.env\.get\(nome\)/.test(f) && !/VERIFY_TOKEN = "/.test(f), 'segredos fora do código');
    t.ok(/slice\(-4\)/.test(f) && !/console\.(log|error)\([^\n]*env\.telefone\s*[,)]/.test(f), 'telefone só com os 4 últimos dígitos no log');
  } },
  { nome: 'disparo-cloud guarda o id da mensagem e o banco tem as colunas', bug: 'sem o id não há como ligar o retorno ao envio', rodar: async ({ t, ler }) => {
    t.ok(/categoria: r\.categoria \|\| null, wamid: r\.id \|\| null, status: "aceita" \}/.test(ler('disparo-cloud.ts')), 'envio grava wamid e nasce "aceita"');
    const s = ler('sql/disparo-status.sql');
    for (const c of ['wamid text', 'status text', 'status_em timestamptz', 'erro text']) t.ok(s.includes('add column if not exists ' + c), 'coluna ' + c);
    t.ok(!/drop |delete |truncate /i.test(s), 'só acrescenta');
  } },
] };
