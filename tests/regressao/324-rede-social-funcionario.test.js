/* 29/12 (Felipe, R-407): "coloque em cadastro de funcionários a opção rede social, deixa o @ já preenchido".
 * Ficha do funcionário (DP › aba Pessoais) e Meus dados ganham o campo Rede social; o @ já vem escrito;
 * só o "@" (não preenchido) grava vazio; o que a pessoa digitar sai sempre com um @ na frente. */
const H = require('../lib/harness');
module.exports = { casos: [
  { nome: 'DP: campo Rede social na ficha, com o @ já preenchido, e grava com @', bug: 'pedido do Felipe', rodar: async ({ t, browser }) => {
    const gravados = [];
    const p = await H.abrir(browser, 'dp.html', { servidor: b => { if (b.op === 'upsert' && b.table === 'dp_funcionarios') { gravados.push(b.params.row.payload); return { ok: true, data: [b.params.row] }; } if (b.op === 'editarFuncionarioBasico') return { ok: true }; } });
    await p.evaluate(() => abrirFuncionarioCompletoModal({ id: 'f_teste', nome: 'ANA TESTE', apelido: 'ANA', cargos: ['vendedora'] }, 'Pessoais'));
    await p.waitForTimeout(400);
    const campo = p.locator('#fc_redeSocial');
    t.ok((await campo.count()) === (1), 'campo Rede social existe na aba Pessoais');
    t.ok((await campo.inputValue()) === ('@'), 'o @ já vem preenchido');
    await campo.fill('@ana.joias');
    await p.locator('#btnSalvarFuncCompleto').click(); await p.waitForTimeout(900);
    t.ok(gravados.length >= 1, 'ficha gravada');
    t.ok((gravados.length && gravados[gravados.length - 1].redeSocial) === ('@ana.joias'), 'rede social gravada na ficha');
    t.ok(p.errosJs.length === 0, 'sem erro de JS: ' + p.errosJs.join(' | '));
  } },
  { nome: 'DP: só o @ grava vazio; sem @ ganha o @; @@ vira um só', bug: 'gravaria "@" solto como rede social', rodar: async ({ t, ler }) => {
    const d = ler('dp.html');
    const m = d.match(/function redeSocialLimpaDp\(v\)\{[^\n]+\}/);
    t.ok(!!m, 'função de limpeza existe');
    const f = new Function(m[0] + '; return redeSocialLimpaDp;')();
    t.ok((f('@')) === (''), 'só o @ = vazio'); t.ok((f('')) === (''), 'vazio = vazio');
    t.ok((f('ana.joias')) === ('@ana.joias'), 'sem @ ganha o @'); t.ok((f(' @@ana joias ')) === ('@anajoias'), 'limpa espaços e @ repetido');
    t.ok(/redeSocial: redeSocialLimpaDp\(d\.redeSocial\)/.test(d), 'a ficha grava o valor limpo');
  } },
  { nome: 'Meus dados: a própria pessoa vê e edita a rede social (o @ já vem)', bug: 'campo só no DP', rodar: async ({ t, ler }) => {
    const h = ler('meus-dados.html'), s = ler('meus-dados.ts');
    t.ok(/\['redeSocial','Rede social',1,'rede'\]/.test(h), 'campo no grupo Contato, editável');
    t.ok(/tipo==='rede'[\s\S]{0,200}value="\$\{esc\(val\|\|'@'\)\}"/.test(h), 'o @ já vem preenchido ao editar');
    t.ok(/EDITAVEIS = \[\.\.\.MAIUSC, \.\.\.SEM_MAIUSC, "redeSocial", "filhos"\]/.test(s), 'servidor aceita o campo');
    t.ok(/if \(d\.redeSocial !== undefined\) p\.redeSocial = redeSocial\(d\.redeSocial\);/.test(s), 'servidor grava limpo');
    const m = s.match(/const redeSocial = \(v: unknown\) => \{([^\n]+)\};/);
    const f = new Function('v', m[1].replace(/ \?\? /g, ' || '));
    t.ok((f('@')) === (''), 'servidor: só o @ = vazio'); t.ok((f('ana')) === ('@ana'), 'servidor: põe o @');
  } },
] };
