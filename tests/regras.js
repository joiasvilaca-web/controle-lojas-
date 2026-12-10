#!/usr/bin/env node
/* PORTEIRO DAS REGRAS (29/11, ordem do Felipe — REGRAS.md R-902)
 * Uso:
 *   node tests/regras.js                 → lista as regras tocadas pelos arquivos alterados (git diff + novos)
 *   node tests/regras.js a.html b.js     → lista as regras tocadas por esses arquivos
 *   node tests/regras.js --checar        → confere o livro (IDs únicos, testes e arquivos citados existem)
 * Se aparecer regra tocada: AVISAR O FELIPE antes de publicar ("isso mexe na R-xxx de DD/MM, confirma?"). */
const fs = require('fs'), path = require('path'), cp = require('child_process');
const RAIZ = path.join(__dirname, '..');

function lerRegras(){
  const txt = fs.readFileSync(path.join(RAIZ, 'REGRAS.md'), 'utf8');
  const out = [];
  txt.split('\n').forEach((l, i) => {
    const m = l.match(/^- \*\*(R-\d{3})\*\* \(([^)]*)\) (.*)$/);
    if(!m) return;
    const corpo = m[3];
    const onde = (corpo.match(/\*\*Onde:\*\*([^*]*)/) || [,''])[1];
    const teste = (corpo.match(/\*\*Teste:\*\*\s*([^*]*)$/) || [,''])[1];
    const arquivos = [];
    onde.split(/[,;]/).map(s => s.trim().replace(/\.$/, '').replace(/\s*\(.*\)$/, '')).filter(Boolean).forEach(a => {
      const nome = a.split(/\s+/)[0].replace(/[:.]+$/, '');
      if(/\.(html|js|ts|css)$/.test(nome)) arquivos.push(nome);
      else if(fs.existsSync(path.join(RAIZ, nome + '.ts'))) arquivos.push(nome + '.ts');   // edge function (cópia no repo)
    });
    const testes = (teste.match(/\b\d{2}\b/g) || []);
    out.push({ id: m[1], data: m[2], texto: corpo.replace(/\s*\*\*Onde:.*$/, '').replace(/\s*\*\*Teste:.*$/, ''), arquivos, testes, linha: i + 1 });
  });
  return out;
}

function checar(){
  const regras = lerRegras(), erros = [];
  const ids = new Set();
  regras.forEach(r => { if(ids.has(r.id)) erros.push(r.id + ' repetida'); ids.add(r.id); });
  const testesExist = fs.readdirSync(path.join(RAIZ, 'tests', 'regressao')).map(f => f.slice(0, 2));
  regras.forEach(r => {
    r.testes.forEach(t => { if(!testesExist.includes(t)) erros.push(r.id + ': teste ' + t + ' não existe'); });
    r.arquivos.forEach(a => { if(!fs.existsSync(path.join(RAIZ, a))) erros.push(r.id + ': arquivo ' + a + ' não existe'); });
  });
  const semTeste = regras.filter(r => !r.testes.length).map(r => r.id);
  return { regras, erros, semTeste };
}

function alterados(){
  try{
    const a = cp.execSync('git diff --name-only origin/main', { cwd: RAIZ }).toString();
    const b = cp.execSync('git ls-files --others --exclude-standard', { cwd: RAIZ }).toString();
    return (a + b).split('\n').map(s => s.trim()).filter(Boolean);
  }catch(e){ return []; }
}

function tocadas(arqs){
  const base = arqs.map(a => path.basename(a));
  return lerRegras().filter(r => r.arquivos.some(a => base.includes(a)));
}

module.exports = { lerRegras, checar, tocadas };

if(require.main === module){
  const args = process.argv.slice(2);
  if(args[0] === '--checar'){
    const c = checar();
    console.log(c.regras.length + ' regras; ' + c.semTeste.length + ' ainda sem teste' + (c.semTeste.length ? ' (' + c.semTeste.join(', ') + ')' : ''));
    if(c.erros.length){ console.log('ERROS:\n- ' + c.erros.join('\n- ')); process.exit(1); }
    console.log('Livro OK.');
  } else {
    const arqs = args.length ? args : alterados();
    if(!arqs.length){ console.log('Nenhum arquivo alterado.'); process.exit(0); }
    const t = tocadas(arqs);
    console.log('Arquivos: ' + arqs.join(', '));
    if(!t.length){ console.log('Nenhuma regra do REGRAS.md tocada.'); process.exit(0); }
    console.log('\n⚠️  REGRAS TOCADAS — avisar o Felipe antes de publicar se a mudança altera alguma delas:');
    t.forEach(r => console.log('  ' + r.id + ' (' + r.data + ') ' + r.texto.slice(0, 140) + (r.testes.length ? '  [teste ' + r.testes.join(', ') + ']' : '  [SEM TESTE]')));
    process.exit(2);
  }
}
