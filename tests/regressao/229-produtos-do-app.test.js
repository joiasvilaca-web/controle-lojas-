/* R-314 (13/12, Felipe): card "Produtos do App" — APP VENDA / APP PROMOÇÃO, fotos tratadas (pergunta), foto do Experimentar e régua. */
module.exports = { casos: [
 { nome: 'R-314: função — só diretoria/gerência, tratamento por pergunta, régua e Experimentar à parte', bug: 'foto tratada sem perguntar, régua inválida aceita, Experimentar misturado às fotos', rodar: async ({ t, ler }) => {
   const api = ler('app-produtos-api.ts');
   t.ok(/sessaoValida/.test(api) && /diretoria" \|\| user\.nivel === "gerente"/.test(api), 'sessão e nível diretoria/gerência');
   t.ok(/p\.modo === "recortar" \? "recortada" : p\.modo === "original" \? "original" : "mantida"/.test(api) && /tratarFoto\(original/.test(api), 'recortar (Photoroom, fundo branco) ou manter o fundo');
   t.ok(/Régua inválida/.test(api) && /cm > 200/.test(api) && /muito juntos/.test(api), 'régua validada (pontos, centímetros)');
   t.ok(/experimentar: \{ url/.test(api) && /fundo branco e tratada/.test(api), 'foto do Experimentar separada (R-333: recortada, fundo branco e tratada)');
   const sql = ler('sql/app-produtos.sql'); t.ok(/enable row level security/.test(sql) && /revoke all on public\.app_produtos from anon, authenticated/.test(sql), 'tabela fechada');
 } },
 { nome: 'R-314: card no ADM e perguntas na tela', bug: 'card não aparece ou tela não pergunta tratamento/régua', rodar: async ({ t, ler }) => {
   const idx = ler('index.html'), ui = ler('produtos-app.html');
   t.ok(/appprod:\{ label:'Produtos do App'/.test(idx) && /out\.push\('appprod'\)/.test(idx) && /caixa_appprod/.test(idx), 'card registrado só para diretoria/gerência');
   t.ok(/Recortar, fundo branco e tratar/.test(ui) && /Só tratar a imagem, mantendo o fundo/.test(ui) && /Colocar régua de marcação/.test(ui), 'pergunta de tratamento e de régua');
   t.ok(/Quantos centímetros/.test(ui) && /Foto do Experimentar/.test(ui), 'marcações, régua em cm e foto do Experimentar');
 } },
] };
