/* R-369 (17/12, Felipe): auditoria de segurança — etapa 2. */
const crypto = require('crypto');
module.exports = { casos: [
{ nome: 'R-369: webhook da Meta confere a assinatura X-Hub-Signature-256', bug: 'qualquer um criava conversas falsas no Instagram/Messenger e acionava a IA', rodar: async ({ t, ler }) => {
  const w = ler('atendimento-webhook.ts');
  const ini = w.indexOf('if (body && body.object === "instagram") {'); const chk = w.indexOf('assinaturaMetaOk(req.headers.get("x-hub-signature-256")');
  t.ok(chk > 0 && chk < ini, 'a assinatura é conferida ANTES de processar Instagram/Messenger');
  t.ok(/await req\.text\(\); body = JSON\.parse\(bruto\)/.test(w), 'usa o corpo bruto (o HMAC é do texto exato)');
  t.ok(/"IG_APP_SECRET", "META_APP_SECRET"/.test(w), 'lê os segredos do app');
  // comportamento do HMAC
  const src = w.match(/function mesmoToken[\s\S]*?\n}\n/)[0] + w.match(/async function assinaturaMetaOk[\s\S]*?\n}\n/)[0];
  const ok = new Function('crypto', 'TextEncoder', src.replace(/: string \| null \| undefined|: string\[\]|: string \| null|: string|: boolean|: Promise<boolean>/g, '') + '; return assinaturaMetaOk;')(crypto.webcrypto, TextEncoder);
  const corpo = '{"object":"instagram","entry":[]}';
  const sig = 'sha256=' + crypto.createHmac('sha256', 'segredo1').update(corpo).digest('hex');
  t.ok(await ok(sig, corpo, ['segredo1']) === true, 'assinatura certa passa');
  t.ok(await ok(sig, corpo, ['outro', 'segredo1']) === true, 'aceita qualquer um dos segredos (Instagram ou Facebook)');
  t.ok(await ok(sig, corpo + ' ', ['segredo1']) === false, 'corpo alterado não passa');
  t.ok(await ok(null, corpo, ['segredo1']) === false, 'sem assinatura não passa');
  t.ok(await ok('sha256=xyz', corpo, ['segredo1']) === false, 'assinatura malformada não passa');
} },
{ nome: 'R-369: link de mídia do Atendimento só de arquivo de mensagem que a pessoa pode ver', bug: 'midiaUrl assinava QUALQUER arquivo do bucket quando não achava a mensagem', rodar: async ({ t, ler }) => {
  const a = ler('atendimento-api.ts'); const m = a.slice(a.indexOf('if (op === "midiaUrl")'), a.indexOf('if (op === "midiaUrl")') + 1200);
  t.ok(/path\.includes\("\.\."\)/.test(m), 'bloqueia ".." no caminho');
  t.ok(/if \(!mm\) return json\(\{ error: "sem acesso" \}, 403\);/.test(m), 'arquivo sem mensagem é recusado');
} },
{ nome: 'R-369: e-mail pela conta da loja só para endereço válido (sem injetar cabeçalho)', bug: 'campo "to" aceitava quebra de linha', rodar: async ({ t, ler }) => {
  const s = ler('send-email-gmail.ts');
  t.ok(/\/\[\\r\\n\]\/\.test\(toStr\)/.test(s), 'recusa quebra de linha no destinatário');
  t.ok(/buildRawMessage\(FROM_EMAIL, lista\.join\(", "\)/.test(s), 'monta a mensagem só com a lista validada');
  const re = new RegExp(s.match(/!\/(\^\[\^@[^\n]*?\$)\/\.test\(x\)/)[1]);
  t.ok(re.test('cliente@gmail.com'), 'e-mail normal passa');
  t.ok(!re.test('a@b.com\r\nBcc: x@y.com') && !re.test('sem-arroba') && !re.test('<a@b.com>'), 'lixo não passa');
} } ] };
