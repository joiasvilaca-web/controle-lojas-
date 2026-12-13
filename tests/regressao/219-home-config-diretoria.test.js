/* R-294 (12/12, Felipe): configuração única da tela do cliente, só diretoria, chave nunca sai. */
module.exports = { casos: [ { nome: 'R-294: config só diretoria; chave não volta', bug: 'chave do Google exposta ou config por qualquer um', rodar: async ({ t, ler }) => {
  const api = ler('online-api.ts'), pub = ler('online-public.ts'), adm = ler('reforma-admin.html'), cfg = ler('cli/config-site.js');
  t.ok(/home_salvar/.test(api) && /diretoria/.test(api) && /site_segredos/.test(api), 'home_* só diretoria, chave em site_segredos');
  t.ok(!/GOOGLE_PLACES_KEY|YOUTUBE_API_KEY/.test(pub.replace(/\/\/.*$/gm, '')), 'a API pública nunca lê a chave');
  t.ok(/id="tab-site"/.test(adm) && /nivel==='diretoria'/.test(adm) && /cli\/config-site\.js/.test(adm), 'aba só para diretoria');
  t.ok(/cadastrada: sim/.test(cfg) && /type="password"/.test(cfg), 'tela mostra só sim/não e campo de colar');
} } ] };
