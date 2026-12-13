/* R-325 (13/12, Felipe): fotos do app — 3 tratamentos, girar livre, régua visível, capa e Experimentar escolhidos entre as fotos. */
module.exports = { casos: [
 { nome: 'R-325: editor gira livremente e oferece sem tratamento', bug: 'só dois tratamentos e sem giro', rodar: async ({ t, ler }) => {
   const s = ler('produtos-app.html');
   t.ok(/id="edAng" type="range" min="-180" max="180" step="0.5"/.test(s), 'giro livre (-180 a 180, 0,5)');
   t.ok(/value="original"/.test(s) && /Sem tratamento \(só dimensionar\)/.test(s), 'modo sem tratamento');
   t.ok(/function sobreRegua\(/.test(s) && /Marcar régua/.test(s), 'régua aparece sobre a foto');
   t.ok(/data-capa=/.test(s) && /data-uexp=/.test(s), 'botões Capa e Experimentar por foto');
 } },
 { nome: 'R-325: API guarda capa/Experimentar e a vitrine põe a capa primeiro', bug: 'capa ignorada', rodar: async ({ t, ler }) => {
   const a = ler('app-produtos-api.ts');
   t.ok(/op === "fotoUsos"/.test(a) && /p\.modo === "original"/.test(a), 'fotoUsos e modo original');
   t.ok(/ap\.experimentar\.fotoId === p\.fotoId\) cp\.experimentar/.test(a), 'régua acompanha a foto do Experimentar');
   t.ok(/Number\(!!b\.capa\) - Number\(!!a\.capa\)/.test(ler('online-public.ts')), 'capa primeiro na loja');
 } },
] };
