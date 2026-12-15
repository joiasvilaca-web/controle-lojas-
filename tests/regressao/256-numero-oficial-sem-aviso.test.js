/* R-346 (15/12, Felipe): o número oficial da Vilaça (32 98830-7617) nunca recebe aviso automático (vias internas MC165P/MC249S). */
module.exports = { casos: [
 { nome: 'R-346: robô de acompanhamento ignora o número oficial 7617', bug: 'pós-venda enviado para o próprio número da loja', rodar: async ({ t, ler }) => {
   const s = ler('acompanhamento-auto.ts');
   const f = s.match(/function celular\([\s\S]*?\n}/)[0];
   t.ok(/d === "32988307617"\) return null/.test(f), 'celular() devolve null para o número oficial');
   t.ok(/return "55" \+ d/.test(f), 'demais celulares continuam válidos');
 } },
] };
