/* R-345 (14/12, Felipe): O.S. Terceirizada na Fábrica, cadastro por link, reversa fixa, status dos Correios. */
module.exports = { casos: [
 { nome: 'R-345: Fábrica abre o módulo terceirizado e cadastro por link só cria', bug: 'terceirizado sem acesso pela Fábrica ou link reutilizável', rodar: async ({ t, ler }) => {
   const ins = ler('insumos.html'), api = ler('terceirizada-api.ts'), os = ler('os-terceirizada.html'), cad = ler('terc-cadastro.html');
   t.ok(/id="btnTercirizada"/.test(ins) && /alvo:\s*'terc'/.test(ins), 'botão na Fábrica abre terc');
   t.ok(/sha256hex\("cad\|"/.test(api) && /\.eq\("usado", false\)/.test(api) && /tentativas/.test(api), 'link guardado em hash, uso único, limite de tentativas');
   t.ok(/op === "cadastroLinkCriar"/.test(api) && /podeValores/.test(api), 'só diretoria/oficina cria o link');
   t.ok(/id="tLinkCad"/.test(os) && /cadastroSalvar/.test(cad) && !/<script src="https?:/.test(cad), 'botão do link e página sem script de terceiros');
 } },
 { nome: 'R-345: padrão por cidade, reversa fixa, status dos Correios e cupom 80mm', bug: 'reversa para endereço velho ou "Etiqueta emitida" tratada como postagem', rodar: async ({ t, ler }) => {
   const api = ler('terceirizada-api.ts'), os = ler('os-terceirizada.html');
   t.ok(/padraoEntregaDe/.test(api) && /"maos"/.test(api), 'padrão em mãos para Juiz de Fora');
   t.ok(/numero:\s*"640"/.test(api) && /complemento:\s*"1º ANDAR"/.test(api) && /cep:\s*"36010002"/.test(api), 'reversa fixa Halfeld 640 – 1º andar');
   t.ok(/op === "loteRastreio"/.test(api) && /etiqueta emitida/i.test(api) && /pt-BR/.test(api), 'status dos Correios ignora etiqueta emitida');
   t.ok(/size:80mm/.test(os), 'cupom 80 mm');
 } },
] };
