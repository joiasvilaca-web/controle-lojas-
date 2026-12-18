/* R-373 (18/12, Felipe): links de troca de senha fora do getConfig e protegidos; funcionarioId só pela diretoria. */
module.exports = { casos: [
{ nome: 'R-373: getConfig não entrega os links de troca de senha (tokenConvite/tokenCadastro)', bug: 'qualquer usuário logado lia o link de convite de outra pessoa e definia a senha dela', rodar: async ({ t, ler }) => {
  const g = ler('db-gateway.ts'); const i = g.indexOf('if (op==="getConfig")'); const m = g.slice(i, i + 700);
  const linha = m.match(/out\.users=out\.users\.map\(\(u: any\)=>\{const\{([^}]*)\}=u;return resto;\}\)/);
  t.ok(!!linha, 'achou a limpeza dos usuários');
  for (const c of ['senha', 'senhaHash', 'sessoes', 'tokenConvite', 'tokenCadastro']) t.ok(new RegExp('\\b' + c + ':').test(linha[1]), 'getConfig tira ' + c);
} },
{ nome: 'R-373: saveConfig não deixa gravar link de senha nem trocar o vínculo do usuário', bug: 'quem tinha Configurações gravava um tokenConvite no usuário da diretoria e trocava a senha dela', rodar: async ({ t, ler }) => {
  const g = ler('db-gateway.ts');
  const prot = g.match(/^const CAMPOS_PROTEGIDOS_USER = \[([^\]]*)\]/m)[1];
  for (const c of ['tokenConvite', 'tokenExpiraEm', 'tokenCadastro', 'tokenCadastroExpiraEm', 'pausaAte', 'senhaHash']) t.ok(prot.includes('"' + c + '"'), c + ' é protegido (vale o que está no banco)');
  // roda o mesmo map do saveConfig com um gerente que tem Configurações
  const linha = g.split('\n').find(l => l.includes('if (novoUsers.length>0) payload.users=novoUsers.map('));
  const corpo = linha.trim().replace(/^if \(novoUsers\.length>0\) payload\.users=/, 'return ').replace(/: any/g, '');
  const CAMPOS_PROTEGIDOS_USER = JSON.parse('[' + prot + ']');
  const CAMPOS_ACESSO_USER = JSON.parse('[' + g.match(/^const CAMPOS_ACESSO_USER = \[([^\]]*)\]/m)[1] + ']');
  const f = new Function('novoUsers', 'atualUsers', 'ehDiretoria', 'CAMPOS_PROTEGIDOS_USER', 'CAMPOS_ACESSO_USER', 'SENHA_MIN', 'bcrypt', corpo);
  const atual = [{ id: 'd', nome: 'FELIPE', nivel: 'diretoria', funcionarioId: 'f_d' }, { id: 'v', nome: 'ANA', nivel: 'vendedora', funcionarioId: 'f_v' }];
  const novo = [{ id: 'd', nome: 'FELIPE', nivel: 'diretoria', funcionarioId: 'f_d', tokenConvite: 'meu-token', tokenExpiraEm: 9e15 },
                { id: 'v', nome: 'ANA', nivel: 'vendedora', funcionarioId: 'f_d' },
                { id: 'n', nome: 'NOVA', funcionarioId: 'f_v' }, { id: 'n2', nome: 'OUTRA', funcionarioId: 'f_novo' }];
  const r = f(novo, atual, false, CAMPOS_PROTEGIDOS_USER, CAMPOS_ACESSO_USER, 6, { hashSync: () => 'h' });
  t.ok(!('tokenConvite' in r[0]) && !('tokenExpiraEm' in r[0]), 'gerente não grava link de senha no usuário da diretoria');
  t.ok(r[1].funcionarioId === 'f_v', 'gerente não troca o funcionário ligado a um usuário (antes dava acesso ao RH de outra pessoa)');
  t.ok(!r[2].funcionarioId, 'usuário novo não pega o funcionário de outro usuário');
  t.ok(r[3].funcionarioId === 'f_novo', 'usuário novo com funcionário livre continua funcionando');
  const rd = f(novo, atual, true, CAMPOS_PROTEGIDOS_USER, CAMPOS_ACESSO_USER, 6, { hashSync: () => 'h' });
  t.ok(rd[1].funcionarioId === 'f_d' && !('tokenConvite' in rd[0]), 'diretoria troca o vínculo; link de senha nem a diretoria grava por aqui (só a função de convite)');
} } ] };
