/* R-295 + R-296 (12/12, Felipe): Saiba sua medida e quem vê a tela nova. */
module.exports = { casos: [ { nome: 'R-295/R-296: medida com chave; app cliente x equipe; rewrites', bug: 'medida sempre aparecendo ou equipe desviada para a loja', rodar: async ({ t, ler }) => {
  const s = ler('site.html'), ad = ler('site-admin.ts'), pub = ler('online-public.ts'), j = ler('cli/home.js'), i = ler('index.html'), v = ler('vercel.json'), m = ler('manifest-cliente.json');
  t.ok(/id="eP_medida"/.test(s) && /"mostrarMedida"/.test(ad) && /medida:/.test(pub), 'chave no cadastro, salva e exposta');
  t.ok(/BcWYIMpu4-s/.test(j) && /youtube-nocookie/.test(j), 'vídeo abre embaixo');
  t.ok(/vilaca_equipe/.test(i) && /vilaca_sessao_v2/.test(i) && /app=cliente/.test(i) && /\/home\.html/.test(i), 'equipe nunca desviada; cliente vai à tela nova');
  t.ok(/"source": "\/cliente", "destination": "\/home\.html"/.test(v) && /"source": "\/links", "destination": "\/home\.html"/.test(v), '/cliente e /links');
  t.ok(/"\/loja"/.test(v) && /"\/gestao"/.test(v) && /"\/promo"/.test(v) && /"\/live"/.test(v) && /"\/conta"/.test(v), 'demais rotas intactas');
  t.ok(/app=cliente/.test(m), 'manifesto do cliente');
} } ] };
