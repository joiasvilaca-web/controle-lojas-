/* 07/12 (Felipe, REGRAS.md R-185): só o Ciente destrava pendência da Fábrica; encaixe sem resposta da Fábrica trava a vendedora da via. */
const fs = require('fs'), path = require('path');
const { RAIZ } = require('../lib/harness');
const ler = f => fs.readFileSync(path.join(RAIZ, f), 'utf8');
module.exports = { casos: [
  { nome: 'Pendência da Fábrica: recado ao cliente NÃO destrava (servidor, aviso e painel)', bug: 'vendedora destravava só mandando recado', rodar: async ({ t }) => {
    const api = ler('pendencias-api.ts'), ac = ler('avisos-core.js'), po = ler('painel-ordens.html');
    t.ok(/return ob\.ciente === true \? null : ob;/.test(api), 'servidor: só ciente encerra');
    t.ok(!/ob\.recado && ob\.recado\.enviadoEm/.test(api), 'servidor: sem recado na regra');
    t.ok(/pendenciaResolvida: function\(ob\)\{ return !!\(ob && ob\.ciente===true\); \}/.test(ac), 'popup: só ciente');
    t.ok(/return !\(ob && ob\.ciente===true\); \};/.test(po), 'painel: pendenciaAberta só ciente');
  } },
  { nome: 'Encaixe sem resposta da Fábrica de dia anterior trava a vendedora da via', bug: 'encaixe esquecido sem cobrança', rodar: async ({ t }) => {
    const api = ler('pendencias-api.ts'), pc = ler('pendencias-correcao.js');
    t.ok(/pendEncaixe/.test(api) && /autorizacao->>status", "pendente"/.test(api) && /payload->>vendedoraId", fid/.test(api), 'servidor busca encaixes pendentes da vendedora da via');
    t.ok(/sol\.status !== "pendente"/.test(api) && /dia < hoje/.test(api), 'só se a Fábrica ainda não respondeu e o pedido é de dia anterior');
    t.ok(/pendEncaixe: \[\]/.test(api), 'diretoria/Fábrica não são travadas');
    t.ok(/\(st\.pendEncaixe \|\| \[\]\)\.length/.test(pc) && /cardEncaixe/.test(pc), 'cliente soma no bloqueio e mostra o card');
  } },
] };
