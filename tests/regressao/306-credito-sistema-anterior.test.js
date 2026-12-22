/* 22/12 (Felipe, REGRAS.md R-391): "Adicionar crédito" na ficha do cliente. A senha da gerência passa pela função autorizar-gestor
   (antes mandava o login só com senha e negava até a diretoria) e há a opção "Crédito do sistema anterior": entra só o crédito, NÃO movimenta o caixa. */
const fs = require('fs'), path = require('path');
const idx = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
module.exports = { casos: [
  { nome: 'Senha da gerência no crédito do cliente usa autorizar-gestor (não o login só com senha)', bug: 'diretoria recebia "Senha não autorizada" ao adicionar crédito', rodar: async ({ t }) => {
    const m = idx.match(/async function validarSenhaGerencia\([\s\S]*?\n\}\n/);
    t.ok(!!m, 'função validarSenhaGerencia existe');
    t.ok(/functions\/v1\/autorizar-gestor/.test(m[0]) && /senhaGestor/.test(m[0]), 'confere a senha pelo servidor (autorizar-gestor)');
    t.ok(!/op:'login'/.test(m[0]), 'não usa mais o login só com senha');
  } },
  { nome: 'Crédito do sistema anterior: entra no cadastro e NÃO lança recarga no caixa', rodar: async ({ t }) => {
    const m = idx.match(/function abrirCreditoModal\([\s\S]*?\nfunction abrirDebitosModal/);
    t.ok(!!m, 'modal de crédito existe');
    t.ok(/id="crAnterior"/.test(m[0]) && /Crédito do sistema anterior/.test(m[0]), 'opção "Crédito do sistema anterior" na tela');
    t.ok(/tipo: anterior \? 'saldo_anterior' : 'recarga'/.test(m[0]), 'movimento gravado como saldo_anterior');
    const iAnt = m[0].indexOf("if(anterior){ showToast('Crédito do sistema anterior adicionado");
    const iRec = m[0].indexOf("tipo:'recargaCredito'");
    t.ok(iAnt > 0 && iRec > 0 && iAnt < iRec, 'sai antes de lançar a recarga no caixa (vendas_pdv)');
    t.ok(/Só gerente ou diretoria|validarSenhaGerencia\(senha, \{/.test(m[0]), 'continua exigindo a senha de gerente/diretoria');
  } },
] };
