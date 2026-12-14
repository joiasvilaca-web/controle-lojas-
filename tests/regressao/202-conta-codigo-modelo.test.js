/* R-276 (12/12, Felipe): o modelo conta_codigo vai à Meta no formato de AUTENTICAÇÃO; o envio só usa modelo APROVADO. */
module.exports = { casos: [
{ nome: 'R-276: conta_codigo — formato Autenticação (sem texto livre, validade 10 min, botão copiar) e código só por e-mail enquanto não aprovado', bug: 'modelo do código rejeitado por ser enviado como Utilidade', rodar: async ({ t, ler }) => {
  const a = ler('modelos-api.ts');
  t.ok(/auth = String\(m\.categoria\) === "AUTHENTICATION"/.test(a), 'detecta o modelo de autenticação');
  t.ok(/add_security_recommendation: true/.test(a) && /code_expiration_minutes: 10/.test(a) && /otp_type: "COPY_CODE"/.test(a), 'componentes da Meta: recomendação, validade 10 min, botão copiar código');
  t.ok(/auth \? "AUTHENTICATION"/.test(a) && /if \(auth\) botaoDinamico = true/.test(a), 'categoria Autenticação e botão com o código');
  t.ok(/if \(!auth\) \{\s*const erro = validaCorpo/.test(a), 'sem validação de texto livre para autenticação');
  const h = ler('modelos-whatsapp.html');
  t.ok(/m\.categoria==='AUTHENTICATION'\?'readonly/.test(h), 'texto não editável na tela');
  const c = ler('online-conta.ts');
  t.ok(/eq\("chave", "conta_codigo"\)/.test(c) && /=== "APPROVED"/.test(c) && /sub_type: "url"/.test(c), 'WhatsApp só com o modelo aprovado, código no corpo e no botão');
} }
] };
