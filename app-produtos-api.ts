// app-produtos-api — R-314: cadastro dos produtos do aplicativo (APP VENDA / APP PROMOÇÃO), fotos tratadas, foto do Experimentar e régua.
// Sessão do Gestão (campo "senha"); só diretoria/gerência. Ops: lista, appSalvar (R-333), init, buscar, produto, flags, fotoAdd, fotoRemover, fotoUsos, fotoRegua, experimentarSet, experimentarRemover
import { createClient } from "npm:@supabase/supabase-js@2";
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const erro = (m: string, s = 400) => json({ error: m }, s);
const BUCKET = "site-produtos";
function sessaoValida(u: any, senha: string) {
  if (!u || !senha || typeof senha !== "string" || !senha.startsWith("sess_") || u.bloqueado) return false;
  if (u.senha === senha && (!u.sessaoExpiraEm || Number(u.sessaoExpiraEm) > Date.now())) return true;
  return (Array.isArray(u.sessoes) ? u.sessoes : []).some((s: any) => s && s.token === senha && (!s.exp || Number(s.exp) > Date.now()));
}
const txt = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
const rid = (p: string) => p + "_" + crypto.randomUUID().replace(/-/g, "").slice(0, 10);
const num01 = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : NaN; };

async function chavePhotoroom() {
  let apiKey = Deno.env.get("PHOTOROOM_API_KEY");
  if (!apiKey) { const { data } = await admin.from("site_segredos").select("valor").eq("chave", "PHOTOROOM_API_KEY").maybeSingle(); apiKey = data?.valor || ""; }
  if (!apiKey) throw new Error("Falta a chave da Photoroom (PHOTOROOM_API_KEY).");
  return apiKey;
}
async function baixar(url: string) {
  const img = await fetch(url); if (!img.ok) throw new Error("Não consegui baixar a foto original.");
  return { bytes: new Uint8Array(await img.arrayBuffer()), tipo: img.headers.get("content-type") || "image/jpeg" };
}
// R-326: recorte + fundo branco + luz que PRESERVA o tom e a saturação (o ouro não vira outra cor) + sombra suave. O acabamento de cor (ouro/prata/pedras) é feito antes, no navegador.
async function tratarFoto(url: string, padrao: any) {
  const apiKey = await chavePhotoroom(), { bytes, tipo } = await baixar(url);
  const montar = (comLuz: boolean) => {
    const form = new FormData();
    form.append("imageFile", new Blob([bytes], { type: tipo }), "foto.jpg");
    form.append("background.color", padrao?.fundo || "FFFFFF"); form.append("padding", String(padrao?.margem ?? 0.14)); form.append("outputSize", "1600x1600");
    if (comLuz) form.append("lighting.mode", "ai.preserve-hue-and-saturation");
    if ((padrao?.sombra ?? "ai.soft") !== "nenhuma") form.append("shadow.mode", padrao?.sombra || "ai.soft");
    form.append("export.format", "webp"); return form;
  };
  let r = await fetch("https://image-api.photoroom.com/v2/edit", { method: "POST", headers: { "x-api-key": apiKey }, body: montar(true) });
  if (!r.ok && (r.status === 400 || r.status === 402 || r.status === 403)) r = await fetch("https://image-api.photoroom.com/v2/edit", { method: "POST", headers: { "x-api-key": apiKey }, body: montar(false) });   // plano sem relight: segue sem a luz de IA
  if (!r.ok) throw new Error(`Photoroom respondeu ${r.status}: ${(await r.text()).slice(0, 160)}`);
  return new Uint8Array(await r.arrayBuffer());
}
// só a iluminação, mantendo o fundo (a correção de níveis já foi feita no navegador); se a IA de luz não estiver disponível, fica a foto como veio
async function tratarLuz(url: string) {
  try {
    const apiKey = await chavePhotoroom(), { bytes, tipo } = await baixar(url);
    const form = new FormData(); form.append("imageFile", new Blob([bytes], { type: tipo }), "foto.jpg");
    form.append("removeBackground", "false"); form.append("referenceBox", "originalImage"); form.append("maxWidth", "1600"); form.append("maxHeight", "1600");
    form.append("lighting.mode", "ai.preserve-hue-and-saturation"); form.append("export.format", "webp");
    const r = await fetch("https://image-api.photoroom.com/v2/edit", { method: "POST", headers: { "x-api-key": apiKey }, body: form });
    if (!r.ok) return null; return new Uint8Array(await r.arrayBuffer());
  } catch (_e) { return null; }
}
function bytesDe(dataUrl: string) {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ""));
  if (!m) throw Object.assign(new Error("Imagem inválida."), { status: 400 });
  const bin = atob(m[2]); if (bin.length > 6_000_000) throw Object.assign(new Error("Imagem muito grande (máx. 6 MB)."), { status: 400 });
  return { bytes: Uint8Array.from(bin, (c) => c.charCodeAt(0)), tipo: "image/" + m[1], ext: m[1] === "jpeg" ? "jpg" : m[1] };
}
async function subir(path: string, bytes: Uint8Array, tipo: string) {
  const { error } = await admin.storage.from(BUCKET).upload(path, bytes, { contentType: tipo, upsert: true }); if (error) throw error;
  return admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl as string;
}
const reguaOk = (r: any) => {
  if (!r) return null;
  const x1 = num01(r.x1), y1 = num01(r.y1), x2 = num01(r.x2), y2 = num01(r.y2), cm = Number(String(r.cm).replace(",", "."));
  if ([x1, y1, x2, y2].some((v) => Number.isNaN(v)) || !(cm > 0) || cm > 200) throw Object.assign(new Error("Régua inválida: marque início, fim e informe os centímetros."), { status: 400 });
  if (Math.hypot(x2 - x1, y2 - y1) < 0.02) throw Object.assign(new Error("Os pontos da régua estão muito juntos."), { status: 400 });
  return { x1, y1, x2, y2, cm: Math.round(cm * 100) / 100 };
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return erro("method not allowed", 405);
  let b: any; try { b = await req.json(); } catch { return erro("json inválido"); }
  try {
    const { data: cf } = await admin.from("gestao_config").select("payload").eq("id", "config").maybeSingle();
    const config = (cf && cf.payload) || {};
    const user = (config.users || []).find((u: any) => sessaoValida(u, String(b.senha || "")));
    if (!user) return erro("não autorizado", 401);
    if (!(user.nivel === "diretoria" || user.nivel === "gerente")) return erro("Só a diretoria e a gerência cadastram produtos do app.", 403);
    const quem = user.apelido || user.nome || "usuário";
    const op = String(b.op || ""), p = b.params || {};
    const carregar = async (id: string) => {
      const { data } = await admin.from("app_produtos").select("*").eq("produto_id", id).maybeSingle();
      return data;
    };
    const garantir = async (id: string) => {
      const ex = await carregar(id); if (ex) return ex;
      const { data: pr } = await admin.from("produtos_estoque").select("id,payload").eq("id", id).maybeSingle();
      if (!pr) throw Object.assign(new Error("Produto não encontrado."), { status: 404 });
      const nome = String((pr.payload && pr.payload.nome) || "");
      const { data, error } = await admin.from("app_produtos").insert({ produto_id: id, nome, atualizado_por: quem }).select("*").single();
      if (error) throw error; return data;
    };
    const salvar = async (id: string, campos: any) => { const { error } = await admin.from("app_produtos").update({ ...campos, atualizado_em: new Date().toISOString(), atualizado_por: quem }).eq("produto_id", id); if (error) throw error; return await carregar(id); };

    if (op === "init") {
      const { data: l } = await admin.from("app_produtos").select("produto_id,nome,app_venda,app_promocao,preco_promocao,fotos,experimentar").order("atualizado_em", { ascending: false }).limit(300);
      return json({ ok: true, lista: (l || []).map((x: any) => ({ ...x, qtdFotos: (x.fotos || []).length, temExperimentar: !!x.experimentar })) });
    }
    if (op === "buscar") {
      const q = txt(p.q, 60).replace(/[%,()]/g, " ").trim();
      if (q.length < 2) return json({ ok: true, produtos: [] });
      const { data } = await admin.from("produtos_estoque").select("id,payload").or(`payload->>nome.ilike.%${q}%,payload->>codigoInterno.ilike.%${q}%`).limit(25);
      return json({ ok: true, produtos: (data || []).map((r: any) => ({ id: r.id, nome: r.payload.nome, codigo: r.payload.codigoInterno || "", preco: r.payload.precoVenda ?? null })) });
    }
    // R-333: tudo do produto do app num lugar só — marcação (venda/promoção), valor, apelido, estoque do Ecommerce, variações, no ar/arquivado
    const dispDe = (r: any) => { const pl = (r && r.payload) || {}, a = pl.appDisp || {}; return { id: r.id, nome: pl.nome || "", codigo: pl.codigoInterno || "", precoVenda: pl.precoVenda ?? null, ec: Math.max(0, Math.floor(Number((pl.estoquePorLoja || {}).loja_ec) || 0)), variacoes: Array.isArray((pl.varLoja || {}).loja_ec) ? pl.varLoja.loja_ec : [], marcado: Number(a.valor) > 0, modo: a.modo === "promocao" ? "promocao" : "venda", valor: Number(a.valor) || null, nomeApp: a.nome || "", descricao: a.descricao || "", observacao: a.observacao || "", ativo: a.ativo === true, noAr: !!a.noAr, arquivado: !!a.arquivado, fotosCadastro: (pl.fotos || []).filter((f: any) => f && f.tipo !== "video").length }; };
    const dispProduto = async (id: string) => { const { data } = await admin.from("produtos_estoque").select("id,payload").eq("id", id).maybeSingle(); if (!data) throw Object.assign(new Error("Produto não encontrado."), { status: 404 }); return dispDe(data); };
    if (op === "lista") {
      const { data: l } = await admin.from("produtos_estoque").select("id,payload").not("payload->appDisp->>valor", "is", null).limit(800);
      const ids = (l || []).map((r: any) => r.id);
      const { data: af } = ids.length ? await admin.from("app_produtos").select("produto_id,fotos,experimentar").in("produto_id", ids) : { data: [] as any[] };
      const fm = new Map((af || []).map((x: any) => [x.produto_id, x]));
      const lista = (l || []).map(dispDe).filter((x: any) => x.marcado).map((x: any) => { const f: any = fm.get(x.id) || {}; const fs = f.fotos || []; const capa = fs.find((y: any) => y.capa) || fs[0]; return { ...x, qtdFotos: fs.length, capa: capa ? capa.url : null, temExperimentar: !!f.experimentar }; });
      lista.sort((a: any, b: any) => a.nome.localeCompare(b.nome));
      return json({ ok: true, lista });
    }
    if (op === "produto") { const id = txt(p.id, 80); return json({ ok: true, produto: await garantir(id), disp: await dispProduto(id) }); }
    if (op === "appSalvar") {
      const id = txt(p.id, 80);
      const { data: row } = await admin.from("produtos_estoque").select("payload").eq("id", id).maybeSingle();
      if (!row) return erro("Produto não encontrado.", 404);
      const pl = row.payload || {}, a: any = { ...(pl.appDisp || {}) };
      const soStatus = p.valor === undefined;
      if (!soStatus) {
        const v = Number(String(p.valor ?? "").replace(/\./g, "").replace(",", "."));
        if (!(v > 0)) return erro("Informe o valor no app (maior que zero).");
        const qtd = Math.floor(Number(p.qtd));
        if (!(qtd >= 0) || qtd > 100000) return erro("Informe a quantidade do Ecommerce (0 ou mais).");
        const vars = (Array.isArray(p.variacoes) ? p.variacoes : []).map((x: any) => ({ nome: String(x.nome || "").trim().slice(0, 60), qtd: Math.max(0, Math.floor(Number(x.qtd) || 0)) })).filter((x: any) => x.nome || x.qtd);
        if (vars.length) {
          if (vars.some((x: any) => !x.nome || x.nome.includes("@@"))) return erro("Toda variação precisa de um nome.");
          if (new Set(vars.map((x: any) => x.nome.toLowerCase())).size !== vars.length) return erro("Há variações com o mesmo nome.");
          if (vars.reduce((t: number, x: any) => t + x.qtd, 0) !== qtd) return erro("A soma das variações precisa ser igual à quantidade do Ecommerce.");
        }
        const antes = Math.floor(Number((pl.estoquePorLoja || {}).loja_ec) || 0), delta = qtd - antes;
        if (delta !== 0) {   // ajuste direto no Ecommerce, registrado no histórico de estoque (R-329)
          const { error: er } = await admin.rpc("registrar_movimento_estoque", { p_produto_id: id, p_loja_id: "loja_ec", p_tipo_movimento: "AJUSTE_INVENTARIO", p_quantidade: delta, p_usuario: quem, p_referencia_id: id, p_observacao: "Ajuste do estoque do app (Produtos do App)" });
          if (er) return erro("Não consegui ajustar o estoque: " + er.message);
        }
        a.modo = p.modo === "promocao" ? "promocao" : "venda"; a.valor = Math.round(v * 100) / 100; a.nome = String(p.nome || "").trim().toUpperCase().slice(0, 120);
        a.descricao = String(p.descricao || "").trim().slice(0, 1500); a.observacao = String(p.observacao || "").trim().slice(0, 600);   // 16/12: texto próprio do app; só aparece para a cliente se preenchido
        a.ativo = true; a.desde = a.desde || new Date().toISOString();
        if (a.arquivado) { a.arquivado = false; a.noAr = false; }
        p.__vars = vars;
      }
      if (typeof p.noAr === "boolean") a.noAr = p.noAr;
      if (typeof p.arquivado === "boolean") { a.arquivado = p.arquivado; a.noAr = p.arquivado ? true : false; }
      if (typeof p.ativo === "boolean") a.ativo = p.ativo;
      const { data: row2 } = await admin.from("produtos_estoque").select("payload").eq("id", id).single();
      const novo: any = { ...row2.payload, appDisp: a };
      if (!soStatus) { const vl = { ...(novo.varLoja || {}) }; if (p.__vars.length) vl.loja_ec = p.__vars; else delete vl.loja_ec; novo.varLoja = vl; }
      const { error: eu } = await admin.from("produtos_estoque").update({ payload: novo, updated_at: new Date().toISOString() }).eq("id", id);
      if (eu) throw eu;
      return json({ ok: true, disp: await dispProduto(id) });
    }
    if (op === "flags") {
      const id = txt(p.id, 80); await garantir(id);
      const campos: any = {};
      if (typeof p.appVenda === "boolean") campos.app_venda = p.appVenda;
      if (typeof p.appPromocao === "boolean") campos.app_promocao = p.appPromocao;
      if (p.precoPromocao !== undefined) {
        if (p.precoPromocao === "" || p.precoPromocao === null) campos.preco_promocao = null;
        else { const v = Number(String(p.precoPromocao).replace(/\./g, "").replace(",", ".")); if (!(v >= 0)) return erro("Preço da promoção inválido."); campos.preco_promocao = Math.round(v * 100) / 100; }
      }
      return json({ ok: true, produto: await salvar(id, campos) });
    }
    if (op === "fotoAdd") {
      const id = txt(p.id, 80), ap = await garantir(id);
      const modo = p.modo === "recortar" ? "recortada" : p.modo === "original" ? "original" : "mantida";   // original = sem tratamento (só dimensionada no aparelho)
      const { bytes, tipo, ext } = bytesDe(p.dataUrl);
      const fid = rid("f"), base = `app/${id}/${fid}`;
      const original = await subir(`${base}-orig.${ext}`, bytes, tipo);
      let url = original;
      if (modo === "mantida") { const luz = await tratarLuz(original); if (luz) url = await subir(`${base}-luz.webp`, luz, "image/webp"); }   // R-326
      if (modo === "recortada") {
        const { data: site } = await admin.from("site_config").select("payload").eq("id", "site").maybeSingle();
        const out = await tratarFoto(original, (site && site.payload && site.payload.fotoPadrao) || {});
        url = await subir(`${base}-fundo-branco.webp`, out, "image/webp");
      }
      if (p.capa === true || !(ap.fotos || []).length) p.__capa = true;   // R-333: a primeira foto já vira capa
      const regua = reguaOk(p.regua);
      const fotos = [...(ap.fotos || []).map((x: any) => p.__capa ? { ...x, capa: false } : x), { id: fid, url, original, modo, regua, capa: !!p.__capa, criadoEm: new Date().toISOString() }];
      return json({ ok: true, foto: fotos[fotos.length - 1], produto: await salvar(id, { fotos }) });
    }
    if (op === "fotoRemover") {
      const id = txt(p.id, 80), ap = await garantir(id);
      const campos: any = { fotos: (ap.fotos || []).filter((f: any) => f.id !== p.fotoId) };
      if (ap.experimentar && ap.experimentar.fotoId === p.fotoId) campos.experimentar = null;
      return json({ ok: true, produto: await salvar(id, campos) });
    }
    if (op === "fotoUsos") {   // R-325: qualquer foto pode ser a capa e/ou a foto do Experimentar (a mesma, ou fotos diferentes)
      const id = txt(p.id, 80), ap = await garantir(id), f = (ap.fotos || []).find((x: any) => x.id === p.fotoId);
      if (!f) return erro("Foto não encontrada.", 404);
      const campos: any = {};
      if (typeof p.capa === "boolean") campos.fotos = (ap.fotos || []).map((x: any) => ({ ...x, capa: x.id === f.id ? p.capa : (p.capa ? false : !!x.capa) }));
      if (typeof p.experimentar === "boolean") {
        if (p.experimentar) campos.experimentar = { url: f.url, original: f.original || f.url, regua: f.regua || null, fotoId: f.id, criadoEm: new Date().toISOString() };
        else if (ap.experimentar && ap.experimentar.fotoId === f.id) campos.experimentar = null;
      }
      return json({ ok: true, produto: await salvar(id, campos) });
    }
    if (op === "fotoRegua") {
      const id = txt(p.id, 80), ap = await garantir(id), regua = reguaOk(p.regua);
      if (p.alvo === "experimentar") { if (!ap.experimentar) return erro("Este produto não tem foto do Experimentar.", 404); return json({ ok: true, produto: await salvar(id, { experimentar: { ...ap.experimentar, regua } }) }); }
      if (!(ap.fotos || []).some((f: any) => f.id === p.fotoId)) return erro("Foto não encontrada.", 404);
      const cp: any = { fotos: ap.fotos.map((f: any) => f.id === p.fotoId ? { ...f, regua } : f) };
      if (ap.experimentar && ap.experimentar.fotoId === p.fotoId) cp.experimentar = { ...ap.experimentar, regua };   // a mesma foto: a régua acompanha
      return json({ ok: true, produto: await salvar(id, cp) });
    }
    if (op === "experimentarSet") {
      const id = txt(p.id, 80), ap = await garantir(id);
      const { bytes, tipo, ext } = bytesDe(p.dataUrl);
      const base = `app/${id}/experimentar-${Date.now()}`, original = await subir(`${base}-orig.${ext}`, bytes, tipo);
      let url = original, aviso = "";
      if (p.tratar !== false) {   // R-333: a foto do Experimentar é recortada, fundo branco e tratada (o espelho precisa só da peça)
        try { const { data: site } = await admin.from("site_config").select("payload").eq("id", "site").maybeSingle(); const pad = { ...((site && site.payload && site.payload.fotoPadrao) || {}), sombra: "nenhuma" }; url = await subir(`${base}-fundo-branco.webp`, await tratarFoto(original, pad), "image/webp"); }
        catch (e: any) { console.error("experimentar tratar", e); aviso = "Não consegui tirar o fundo agora (" + String(e && e.message || e).slice(0, 80) + "). A foto ficou como veio; use Refazer para tentar de novo."; }
      }
      return json({ ok: true, aviso, produto: await salvar(id, { experimentar: { url, original, tratada: url !== original, regua: reguaOk(p.regua), criadoEm: new Date().toISOString() } }) });
    }
    if (op === "experimentarRemover") { const id = txt(p.id, 80); await garantir(id); return json({ ok: true, produto: await salvar(id, { experimentar: null }) }); }
    return erro("operação desconhecida");
  } catch (e: any) {
    console.error(e); return json({ error: String((e && (e.message || e.error_description)) || JSON.stringify(e)) }, (e && e.status) || 500);
  }
});
