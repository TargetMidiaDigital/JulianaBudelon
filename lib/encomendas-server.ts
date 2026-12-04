import type { SupabaseClient } from "@supabase/supabase-js";
import { parseComentarios, toISO } from "./data";
import { LOCAIS_ESTOQUE, parseQuantidades } from "./estoque";
import { carregarLojasOperacao } from "./lojas-server";
import { parseConferencia } from "./conferencia";
import { fmtNowBR } from "./format";
import {
  CONFIG_PADRAO, CORES_DESTAQUE, DIAS, antesDasTarefas, LEAD_STATUS, PEDIDO_STATUS, ordemPedido, VITRINE_PADRAO, categoriaAtiva, confirmaPagamento, efeitoEstoque, itensDoPedido, localDaUnidade, montarPedidoNovo, quantidadesPorEstoque, tarefasDaEncomenda, validarConfig, validarNovoPedido, vitrineDe,
  idAcompanhamentoValido, montarAcompanhamento, aplicarEdicaoPedido, podeExcluirPedido, type EdicaoPedido, type LogPedido, MAX_ANTECEDENCIA_HORAS, limparHorarios, retiradaDasLojas, type LojaCadastro, type DiaKey, type JanelaDia,
  type Acompanhamento, type Categoria, type ItemPedido, type Compromisso, type ConfigEncomendas, type Lead, type NovoPedido, type PedidoEncomenda, type PedidoStatus, type ProdutoEncomenda, type Vitrine,
} from "./encomendas-base";
import type { Task } from "./types";

/**
 * Encomendas no banco (tabelas enc_*, migration 0025). Só o servidor (service role) mexe aqui;
 * as rotas /api/encomendas e /api/encomendas/publico fazem a autorização.
 */

type SB = SupabaseClient;

// ── Linhas do banco → tipos do app ──────────────────────────────────────────

type RowCategoria = { id: string; nome: string; ordem: number; descricao: string | null; foto: string | null; ativa: boolean; destaque: boolean };
type RowProduto = {
  id: string; nome: string; categoria_id: string | null; preco: number | string; porcoes: string; peso: string; descricao: string | null;
  camadas: unknown; foto: string | null; ativo: boolean; produto_estoque_id: string | null; ordem: number; preparo_dias?: number | null; antecedencia_horas?: number | null;
};
type RowContato = { id: string; numero: string; nome: string; status: string; responsavel: string; resumo: string | null; criado_em: string; ultimo_contato: string };
type RowPedido = {
  id: string; contato_id: string; produto_id: string | null; produto_nome: string | null; quantidade: number; mensagem: string | null; tipo: string;
  unidade_id: string | null; unidade_nome: string | null; endereco: unknown; data: string; hora: string; subtotal: number | string; taxa: number | string;
  total: number | string; status: string; origem: string; tarefas_criadas: boolean; estoque_baixado: boolean; criado_em: string; itens?: unknown;
};
type RowCompromisso = { id: string; titulo: string; data: string; hora: string; hora_fim: string; contato: string | null; notas: string | null };

const paraProduto = (r: RowProduto): ProdutoEncomenda => ({
  id: r.id, nome: r.nome, categoriaId: r.categoria_id, preco: Number(r.preco), porcoes: r.porcoes ?? "", peso: r.peso ?? "",
  descricao: r.descricao ?? undefined, camadas: Array.isArray(r.camadas) ? (r.camadas as unknown[]).map(String) : [], foto: r.foto, ativo: r.ativo,
  produtoEstoqueId: r.produto_estoque_id, preparoDias: Number(r.preparo_dias ?? 0) || 0,
  antecedenciaHoras: r.antecedencia_horas == null ? null : Number(r.antecedencia_horas),
});
const paraLead = (r: RowContato): Lead => ({
  id: r.id, numero: r.numero, nome: r.nome, status: r.status as Lead["status"], responsavel: r.responsavel as Lead["responsavel"],
  criadoEm: r.criado_em, ultimoContato: r.ultimo_contato, resumo: r.resumo ?? undefined,
});
/** Coluna itens (jsonb) → itens válidos; vazio/ausente = pedido antigo de um produto só. */
const parseItens = (v: unknown): ItemPedido[] | undefined => {
  if (!Array.isArray(v)) return undefined;
  const itens = v
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && typeof (x as Record<string, unknown>).produtoId === "string")
    .map((x) => ({ produtoId: String(x.produtoId), produtoNome: String(x.produtoNome ?? "Produto"), quantidade: Math.max(1, Math.floor(Number(x.quantidade) || 1)), preco: Number(x.preco) || 0, mensagem: typeof x.mensagem === "string" && x.mensagem ? x.mensagem : undefined }));
  return itens.length ? itens : undefined;
};
const paraPedido = (r: RowPedido): PedidoEncomenda => ({
  id: r.id, leadId: r.contato_id, itens: parseItens(r.itens), produtoId: r.produto_id ?? "", produtoNome: r.produto_nome ?? undefined, quantidade: r.quantidade,
  mensagem: r.mensagem ?? undefined, tipo: r.tipo as PedidoEncomenda["tipo"], unidadeId: r.unidade_id ?? undefined, unidadeNome: r.unidade_nome ?? undefined,
  endereco: (r.endereco as PedidoEncomenda["endereco"]) ?? undefined, data: r.data, hora: r.hora, subtotal: Number(r.subtotal), taxa: Number(r.taxa),
  total: Number(r.total), status: r.status as PedidoStatus, criadoEm: r.criado_em, origem: r.origem as PedidoEncomenda["origem"],
  tarefasCriadas: r.tarefas_criadas, estoqueBaixado: r.estoque_baixado,
});
const paraCompromisso = (r: RowCompromisso): Compromisso => ({
  id: r.id, titulo: r.titulo, data: r.data, hora: r.hora, horaFim: r.hora_fim, contato: r.contato ?? undefined, notas: r.notas ?? undefined,
});

/**
 * Lojas do cadastro único (tabela `unidade`). Lista vazia = cadastro ainda sem códigos (antes da
 * migração 0034): quem chama usa o que já estava salvo.
 */
export async function lerLojasCadastro(sb: SB): Promise<LojaCadastro[]> {
  const { data, error } = await sb.from("unidade").select("*");
  if (error) return [];
  return ((data ?? []) as LojaCadastro[]).filter((l) => !!l.codigo);
}

/** Configuração salva (com os padrões para campos que ainda não existiam). As lojas de retirada vêm do cadastro único. */
export async function lerConfig(sb: SB): Promise<ConfigEncomendas> {
  const [{ data }, lojas] = await Promise.all([sb.from("enc_config").select("dados").eq("id", "geral").maybeSingle(), lerLojasCadastro(sb)]);
  const dados = (data as { dados?: Partial<ConfigEncomendas> } | null)?.dados ?? {};
  const cfg: ConfigEncomendas = { ...CONFIG_PADRAO, ...dados, janelas: { ...CONFIG_PADRAO.janelas, ...(dados.janelas ?? {}) }, vitrine: vitrineDe(dados) };
  return lojas.length ? { ...cfg, unidades: retiradaDasLojas(lojas) } : cfg;
}

/** Catálogo (categorias na ordem + produtos). `soAtivos` = página pública. */
export async function lerCatalogo(sb: SB, soAtivos: boolean): Promise<{ categorias: Categoria[]; produtos: ProdutoEncomenda[] }> {
  let qp = sb.from("enc_produto").select("*").order("ordem").order("nome");
  if (soAtivos) qp = qp.eq("ativo", true);
  const [c, p] = await Promise.all([sb.from("enc_categoria").select("id, nome, ordem, descricao, foto, ativa, destaque").order("ordem").order("nome"), qp]);
  if (c.error) throw new Error(c.error.message);
  if (p.error) throw new Error(p.error.message);
  const categorias: Categoria[] = (c.data as RowCategoria[]).map((r) => ({ id: r.id, nome: r.nome, descricao: r.descricao ?? undefined, foto: r.foto, ativa: r.ativa, destaque: r.destaque }));
  const produtos = (p.data as RowProduto[]).map(paraProduto);
  if (!soAtivos) return { categorias, produtos };
  // Página pública: categoria oculta some com os produtos dela (e o pedido deles é recusado),
  // e o cliente não precisa saber qual item do estoque cada produto movimenta.
  const ocultas = new Set(categorias.filter((x) => !categoriaAtiva(x)).map((x) => x.id));
  return {
    categorias: categorias.filter(categoriaAtiva),
    produtos: produtos.filter((x) => !(x.categoriaId && ocultas.has(x.categoriaId))).map((x) => ({ ...x, produtoEstoqueId: undefined })),
  };
}

/** Lê todas as linhas (PostgREST devolve no máximo 1000 por chamada). */
async function todas<T>(sb: SB, tabela: string, ordem: string): Promise<T[]> {
  const out: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb.from(tabela).select("*").order(ordem).range(de, de + 999);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as T[]));
    if ((data?.length ?? 0) < 1000) break;
  }
  return out;
}

/** Tudo o que o painel usa (Autoatendimento, CRM, Contatos, Agenda). */
export async function lerTudo(sb: SB) {
  const [catalogo, config, contatos, pedidos, compromissos, logs] = await Promise.all([
    lerCatalogo(sb, false), lerConfig(sb),
    todas<RowContato>(sb, "enc_contato", "criado_em"), todas<RowPedido>(sb, "enc_pedido", "criado_em"), todas<RowCompromisso>(sb, "enc_compromisso", "data"),
    lerLogs(sb),
  ]);
  return { ...catalogo, config, leads: contatos.map(paraLead), pedidos: pedidos.map(paraPedido), compromissos: compromissos.map(paraCompromisso), logs };
}

// ── Validação das gravações do painel ───────────────────────────────────────

const txt = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const DATA = /^\d{4}-\d{2}-\d{2}$/, HORA = /^\d{2}:\d{2}$/;
const idValido = (v: unknown) => typeof v === "string" && /^[\w-]{1,80}$/.test(v);

export function colunasProduto(p: ProdutoEncomenda, ordem: number): Record<string, unknown> | string {
  if (!idValido(p?.id)) return "Produto inválido.";
  const nome = txt(p.nome, 120);
  if (nome.length < 2) return "Informe o nome do produto.";
  const preco = Number(p.preco);
  if (!(preco >= 0) || preco > 100000) return "Preço inválido.";
  return {
    id: p.id, nome, categoria_id: p.categoriaId && idValido(p.categoriaId) ? p.categoriaId : null, preco: Math.round(preco * 100) / 100,
    porcoes: txt(p.porcoes, 60), peso: txt(p.peso, 40), descricao: txt(p.descricao, 1000) || null,
    camadas: (Array.isArray(p.camadas) ? p.camadas : []).map((c) => txt(c, 120)).filter(Boolean).slice(0, 30),
    foto: typeof p.foto === "string" && p.foto ? p.foto.slice(0, 2000) : null, ativo: p.ativo !== false,
    produto_estoque_id: p.produtoEstoqueId && idValido(p.produtoEstoqueId) ? p.produtoEstoqueId : null, ordem,
    preparo_dias: Math.min(60, Math.max(0, Math.floor(Number(p.preparoDias) || 0))),
    antecedencia_horas: p.antecedenciaHoras == null || p.antecedenciaHoras === ("" as unknown) || !Number.isFinite(Number(p.antecedenciaHoras))
      ? null : Math.min(MAX_ANTECEDENCIA_HORAS, Math.max(0, Math.floor(Number(p.antecedenciaHoras)))),
  };
}

export function validarConfigServidor(c: ConfigEncomendas): ConfigEncomendas | string {
  if (!c || typeof c !== "object") return "Configuração inválida.";
  const limpa: ConfigEncomendas = {
    ...CONFIG_PADRAO, ...c,
    unidades: (Array.isArray(c.unidades) ? c.unidades : []).slice(0, 50).map((u) => ({ id: idValido(u.id) ? u.id : crypto.randomUUID(), nome: txt(u.nome, 80), endereco: txt(u.endereco, 200), ativo: u.ativo !== false, ...(limparHorarios(u.horarios) ? { horarios: limparHorarios(u.horarios) } : {}) })),
    vitrine: limparVitrine(c.vitrine),
    retiradaHorarios: limparRetiradaHorarios(c.retiradaHorarios),
    pixChave: txt(c.pixChave, 120), pixNome: txt(c.pixNome, 25), pixCidade: txt(c.pixCidade, 15), whatsappContato: String(c.whatsappContato ?? "").replace(/\D/g, "").slice(0, 15),
  };
  return validarConfig(limpa) ?? limpa;
}


/** Horário de retirada por unidade: só ids no formato das unidades ("u-centro") e dias válidos. */
function limparRetiradaHorarios(r: unknown): Record<string, Record<DiaKey, JanelaDia>> {
  const out: Record<string, Record<DiaKey, JanelaDia>> = {};
  if (!r || typeof r !== "object" || Array.isArray(r)) return out;
  for (const [id, h] of Object.entries(r).slice(0, 50)) {
    const limpo = /^[\w-]{1,60}$/.test(id) ? limparHorarios(h) : undefined;
    if (limpo) out[id] = limpo;
  }
  return out;
}

function limparVitrine(v: Partial<Vitrine> | undefined): Vitrine {
  const b = vitrineDe({ vitrine: v as Vitrine });
  return {
    titulo: txt(b.titulo, 80) || VITRINE_PADRAO.titulo, subtitulo: txt(b.subtitulo, 160),
    destaqueAtivo: b.destaqueAtivo !== false, destaqueTitulo: txt(b.destaqueTitulo, 60), destaqueTexto: txt(b.destaqueTexto, 200),
    destaqueCor: CORES_DESTAQUE.some((x) => x.key === b.destaqueCor) ? b.destaqueCor : VITRINE_PADRAO.destaqueCor,
    mostrarPreco: b.mostrarPreco !== false, mostrarQuantidade: b.mostrarQuantidade !== false,
  };
}

/** Categoria do painel → colunas (a foto em data URL é enviada à parte). */
export function colunasCategoria(c: Categoria, ordem: number): Record<string, unknown> | string {
  if (!idValido(c?.id)) return "Categoria inválida.";
  const nome = txt(c.nome, 80);
  if (!nome) return "Informe o nome da categoria.";
  return { id: c.id, nome, ordem, descricao: txt(c.descricao, 120) || null, foto: typeof c.foto === "string" && c.foto ? c.foto.slice(0, 2000) : null, ativa: c.ativa !== false, destaque: c.destaque === true };
}

export function colunasCompromisso(c: Compromisso): Record<string, unknown> | string {
  if (!idValido(c?.id)) return "Compromisso inválido.";
  const titulo = txt(c.titulo, 160);
  if (!titulo) return "Informe o título.";
  if (!DATA.test(c.data ?? "") || !HORA.test(c.hora ?? "") || !HORA.test(c.horaFim ?? "")) return "Data ou horário inválido.";
  return { id: c.id, titulo, data: c.data, hora: c.hora, hora_fim: c.horaFim, contato: txt(c.contato, 120) || null, notas: txt(c.notas, 1000) || null };
}

export const statusLeadValido = (s: unknown) => LEAD_STATUS.some((x) => x.key === s);
export const statusPedidoValido = (s: unknown): s is PedidoStatus => PEDIDO_STATUS.some((x) => x.key === s);

/** Foto nova enviada como data URL → bucket público `avatars` (encomendas/<id>.jpg); devolve a URL. */
export async function subirFotoSeNova(sb: SB, produtoId: string, foto: string | null): Promise<string | null> {
  if (!foto || !foto.startsWith("data:")) return foto;
  const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(foto);
  if (!m) throw new Error("Foto inválida.");
  const buf = Buffer.from(m[2], "base64");
  if (buf.length > 2 * 1024 * 1024) throw new Error("Foto acima de 2 MB.");
  const ext = m[1] === "image/png" ? "png" : m[1] === "image/webp" ? "webp" : "jpg";
  const path = `encomendas/${produtoId}.${ext}`;
  const up = await sb.storage.from("avatars").upload(path, buf, { contentType: m[1], upsert: true, cacheControl: "31536000" });
  if (up.error) throw new Error(up.error.message);
  return `${sb.storage.from("avatars").getPublicUrl(path).data.publicUrl}?v=${Date.now()}`;
}

// ── Acompanhamento público do pedido ────────────────────────────────────────

/** Página /pedido/[id]: só pelo id completo (UUID), sem telefone nem endereço completo. */
export async function lerAcompanhamento(sb: SB, id: string): Promise<Acompanhamento | null> {
  if (!idAcompanhamentoValido(id)) return null;
  const { data } = await sb.from("enc_pedido").select("*").eq("id", id).maybeSingle();
  if (!data) return null;
  const p = paraPedido(data as RowPedido);
  const ids = [...new Set(itensDoPedido(p).map((i) => i.produtoId).filter(Boolean))];
  const [contato, fotos, cfg] = await Promise.all([
    sb.from("enc_contato").select("nome").eq("id", p.leadId).maybeSingle(),
    ids.length ? sb.from("enc_produto").select("id, foto").in("id", ids) : Promise.resolve({ data: [] }),
    lerConfig(sb),
  ]);
  const fotoDe = new Map(((fotos.data ?? []) as { id: string; foto: string | null }[]).map((x) => [x.id, x.foto]));
  return montarAcompanhamento(p, { fotoDe: (id) => fotoDe.get(id), clienteNome: (contato.data as { nome?: string } | null)?.nome ?? "", cfg });
}

// ── Pedido da página pública ─────────────────────────────────────────────────

/** Valida no servidor (preço, loja, horário, antecedência), acha/cria o contato e grava o pedido. */
async function pedidoJaGravado(sb: SB, chave: string | undefined): Promise<PedidoEncomenda | null> {
  if (!chave || !idAcompanhamentoValido(chave)) return null;
  const { data } = await sb.from("enc_pedido").select("*").eq("id", chave.toLowerCase()).maybeSingle();
  return data ? paraPedido(data as RowPedido) : null;
}

export async function criarPedidoPublico(sb: SB, n: NovoPedido): Promise<{ pedido: PedidoEncomenda } | { erro: string }> {
  const [{ produtos }, cfg] = await Promise.all([lerCatalogo(sb, true), lerConfig(sb)]);
  // Reenvio do mesmo pedido (a resposta não chegou ao celular e a cliente tocou de novo): devolve o que já foi gravado.
  const jaGravado = await pedidoJaGravado(sb, n.chave);
  if (jaGravado) return { pedido: jaGravado };
  const v = validarNovoPedido(n, produtos, cfg);
  if ("erro" in v) return v;
  const agora = new Date().toISOString();
  const { data: existente } = await sb.from("enc_contato").select("id, nome").eq("numero", v.numero).maybeSingle();
  let contatoId = (existente as { id?: string } | null)?.id;
  if (contatoId) {
    await sb.from("enc_contato").update({ nome: v.nome, status: "Venda", ultimo_contato: agora, resumo: v.resumo }).eq("id", contatoId);
  } else {
    contatoId = crypto.randomUUID();
    const ins = await sb.from("enc_contato").insert({ id: contatoId, numero: v.numero, nome: v.nome, status: "Venda", responsavel: "I.A", resumo: v.resumo, criado_em: agora, ultimo_contato: agora });
    if (ins.error) {
      // Corrida: o mesmo WhatsApp criou o contato agora → usa o que ficou.
      const { data: d2 } = await sb.from("enc_contato").select("id").eq("numero", v.numero).maybeSingle();
      contatoId = (d2 as { id?: string } | null)?.id;
      if (!contatoId) return { erro: "Não foi possível registrar o pedido. Tente de novo." };
    }
  }
  const pedido = montarPedidoNovo(n, v, contatoId, agora);
  const { error } = await sb.from("enc_pedido").insert({
    id: pedido.id, contato_id: contatoId, itens: pedido.itens, produto_id: pedido.produtoId, produto_nome: pedido.produtoNome, quantidade: pedido.quantidade, mensagem: null,
    tipo: pedido.tipo, unidade_id: pedido.unidadeId ?? null, unidade_nome: pedido.unidadeNome ?? null, endereco: pedido.endereco ?? null, data: pedido.data, hora: pedido.hora,
    subtotal: pedido.subtotal, taxa: pedido.taxa, total: pedido.total, status: pedido.status, origem: pedido.origem, criado_em: agora,
  });
  if (error) {
    // Dois envios simultâneos com a mesma chave: o outro gravou primeiro.
    const outro = error.code === "23505" ? await pedidoJaGravado(sb, n.chave) : null;
    if (outro) return { pedido: outro };
    console.error("[encomendas] falha ao gravar o pedido:", error.message);
    return { erro: "Não foi possível registrar o pedido. Tente de novo." };
  }
  return { pedido };
}

// ── Status do pedido no CRM: tarefas e estoque ──────────────────────────────

async function logNoProduto(sb: SB, produtoId: string, estoque: Record<string, number>, historico: unknown, message: string) {
  const log = { id: crypto.randomUUID(), message, author: "sistema", created_at: new Date().toISOString(), tipo: "log" as const };
  await sb.from("produto").update({ estoque, historico: [...parseComentarios(historico), log].slice(-500) }).eq("id", produtoId);
}

/**
 * Tarefa da Produção de uma encomenda foi para "Em produção" (status "em andamento") → o pedido
 * no CRM de Encomendas sai de "Confirmado com o cliente" e vai para "Em produção". Só avança (nunca volta nem
 * pula "Verificar pagamento"/"Entregue"). O pedido vem do id da tarefa (`…-encp-<pedido>`) ou,
 * nas tarefas criadas antes disso, do "Encomenda #XXXXXXXX" da descrição. Nunca lança.
 */
export async function sincronizarEncomendaPelaProducao(sb: SB, tarefaId: string): Promise<void> {
  try {
    const { data } = await sb.from("tarefas").select("id, status, categoria, tipo, descricao").eq("id", tarefaId).maybeSingle();
    const t = data as { id: string; status: string; categoria: string | null; tipo: string | null; descricao: string | null } | null;
    if (!t || t.status !== "em andamento" || t.tipo !== "Encomenda" || (t.categoria ?? "operacional") !== "operacional") return;
    await avancarPedido(sb, await pedidoDaTarefa(sb, t, /-encp-(.+)$/), "Em produção");
  } catch (e) {
    console.error("[encomendas] falha ao sincronizar pela produção:", e);
  }
}

/**
 * Tarefa da loja (Lojas → Encomendas) mudou → o pedido acompanha no CRM:
 * Recebido ("em andamento") → "Pronto para retirada"; Entregue/Validado → "Entregue" (dá a baixa
 * no estoque da loja). Só avança. Nunca lança.
 */
export async function sincronizarEncomendaPelaLoja(sb: SB, tarefaId: string): Promise<void> {
  try {
    const { data } = await sb.from("tarefas").select("id, status, categoria, descricao").eq("id", tarefaId).maybeSingle();
    const t = data as { id: string; status: string; categoria: string | null; descricao: string | null } | null;
    if (!t || t.categoria !== "encomenda") return;
    const para: PedidoStatus | null = t.status === "em andamento" ? "Pronto para retirada" : t.status === "concluida" || t.status === "validada" ? "Entregue" : null;
    if (para) await avancarPedido(sb, await pedidoDaTarefa(sb, t, /-encl-(.+)$/), para);
  } catch (e) {
    console.error("[encomendas] falha ao sincronizar pela loja:", e);
  }
}

/** Pedido de uma tarefa de encomenda: pelo id (`…-encp-<pedido>` / `…-encl-<pedido>`) ou, nas antigas, pelo "Encomenda #XXXXXXXX" da descrição. */
async function pedidoDaTarefa(sb: SB, t: { id: string; descricao: string | null }, doId: RegExp): Promise<string | null> {
  const id = doId.exec(t.id)?.[1];
  if (id) return id;
  const num = /Encomenda #([0-9A-F]{8})\b/.exec(t.descricao ?? "")?.[1];
  if (!num) return null;
  const { data: achados } = await sb.from("enc_pedido").select("id").ilike("id", `${num.toLowerCase()}%`).limit(2);
  return achados?.length === 1 ? (achados[0] as { id: string }).id : null;
}

/** Leva o pedido para `para` só se for um passo à frente (nunca volta, nunca sai de "Verificar pagamento"). */
async function avancarPedido(sb: SB, pedidoId: string | null, para: PedidoStatus): Promise<void> {
  if (!pedidoId) return;
  const { data: ped } = await sb.from("enc_pedido").select("status").eq("id", pedidoId).maybeSingle();
  const st = (ped as { status: PedidoStatus } | null)?.status;
  if (!st || antesDasTarefas(st) || ordemPedido(st) >= ordemPedido(para)) return;
  const erro = await mudarStatusPedido(sb, pedidoId, para, "sistema");
  if (erro) console.error(`[encomendas] falha ao mover pedido para ${para}:`, erro);
}

/**
 * Muda o status do pedido e aplica os efeitos (uma vez só, mesmo com cliques repetidos):
 *  - pagamento confirmado (Verificar pagamento → Confirmado com o cliente/Em produção): cria a tarefa da Produção e a
 *    da loja (Lojas → Encomendas), com o produto do estoque quando a torta está ligada a um;
 *  - Entregue: dá baixa no estoque da loja de retirada; sair de Entregue devolve.
 */
export async function mudarStatusPedido(sb: SB, id: string, status: PedidoStatus, responsavel: string): Promise<string | null> {
  const { data } = await sb.from("enc_pedido").select("*").eq("id", id).maybeSingle();
  const row = data as RowPedido | null;
  if (!row) return "Pedido não encontrado.";
  const p = paraPedido(row);
  if (p.status === status) return null;

  const cols: Record<string, unknown> = { status };
  const precisaProduto = (confirmaPagamento(p.status, status) && !p.tarefasCriadas) || efeitoEstoque(p, status) !== 0;
  // Item do Estoque de cada produto do pedido (a encomenda movimenta o estoque desses itens).
  const ids = [...new Set(itensDoPedido(p).map((i) => i.produtoId).filter(Boolean))];
  const prods = precisaProduto && ids.length
    ? (((await sb.from("enc_produto").select("id, produto_estoque_id").in("id", ids)).data ?? []) as { id: string; produto_estoque_id: string | null }[])
    : [];
  const estoqueDe = (produtoId: string) => prods.find((x) => x.id === produtoId)?.produto_estoque_id ?? null;
  if (precisaProduto) await carregarLojasOperacao(sb); // loja nova do cadastro também movimenta o estoque
  const local = localDaUnidade(p.unidadeId, LOCAIS_ESTOQUE);

  // Tarefas: grava a marca ANTES (update condicional) — dois cliques ao mesmo tempo não criam em dobro.
  if (confirmaPagamento(p.status, status) && !p.tarefasCriadas) {
    const { data: marcou } = await sb.from("enc_pedido").update({ tarefas_criadas: true }).eq("id", id).eq("tarefas_criadas", false).select("id");
    if (marcou?.length) {
      const { data: ct } = await sb.from("enc_contato").select("nome, numero").eq("id", p.leadId).maybeSingle();
      const contato = ct as { nome: string; numero: string } | null;
      const tarefas: Task[] = tarefasDaEncomenda(p, {
        cliente: contato?.nome || "Cliente", numero: contato?.numero, estoqueDe, local, responsavel, agora: fmtNowBR(), base: Date.now(),
      });
      const rows = tarefas.map((t) => ({
        id: t.id, nome: t.titulo, status: t.status, urgencia: t.prio, responsavel: t.gestor || null, tipo: t.tipo ?? null, categoria: t.categoria ?? "operacional",
        produto_id: t.produtoId || null, quantidade: t.quantidade ?? null, local: t.local || null, conferencia: parseConferencia(t.conferencia),
        descricao: t.desc ?? null, ultimos_comentarios: t.comentarios ?? [], criada_em: toISO(t.criada, t.criadaHora) ?? new Date().toISOString(), vence_em: toISO(t.venc, t.vencHora),
      }));
      const { error } = await sb.from("tarefas").insert(rows);
      if (error) {
        await sb.from("enc_pedido").update({ tarefas_criadas: false }).eq("id", id);
        return `Não foi possível criar as tarefas: ${error.message}`;
      }
    }
  }

  // Estoque da loja: Entregue dá baixa; sair de Entregue devolve.
  const ef = efeitoEstoque(p, status);
  if (ef !== 0) {
    cols.estoque_baixado = ef === 1;
    for (const [estoqueId, q] of local ? quantidadesPorEstoque(p, estoqueDe) : []) {
      const { data: pr } = await sb.from("produto").select("nome, estoque, historico").eq("id", estoqueId).maybeSingle();
      const item = pr as { nome: string; estoque: unknown; historico: unknown } | null;
      if (item && local) {
        const est = parseQuantidades(item.estoque);
        const label = LOCAIS_ESTOQUE.find((l) => l.id === local)?.label ?? local;
        const antes = est[local] ?? 0;
        if (ef === 1) {
          est[local] = Math.max(0, antes - q);
          const falta = Math.max(0, q - antes);
          await logNoProduto(sb, estoqueId, est, item.historico, `Sistema deu baixa de ${q} un. em ${label} (${antes} → ${est[local]}) — encomenda entregue ao cliente${falta ? `. ⚠ ${label} tinha só ${antes}: faltaram ${falta} un. (recebimento não registrado?)` : ""}`);
        } else {
          est[local] = antes + q;
          await logNoProduto(sb, estoqueId, est, item.historico, `Sistema devolveu ${q} un. em ${label} (${antes} → ${est[local]}) — encomenda saiu de "Entregue"`);
        }
      }
    }
  }

  const { error } = await sb.from("enc_pedido").update(cols).eq("id", id);
  return error ? error.message : null;
}

// ── Histórico, edição e exclusão do pedido (CRM) ────────────────────────────

type RowLog = { id: number | string; pedido_id: string; contato_id: string | null; acao: string; detalhe: string; usuario_nome: string; dados: unknown; em: string };
const paraLog = (r: RowLog): LogPedido => ({
  id: String(r.id), pedidoId: r.pedido_id, contatoId: r.contato_id ?? undefined, acao: r.acao as LogPedido["acao"], detalhe: r.detalhe ?? "",
  usuario: r.usuario_nome || "—", em: r.em, dados: (r.dados as LogPedido["dados"]) ?? undefined,
});

/** Histórico (mais recente primeiro). Sem a tabela (migração 0037 não rodada) devolve vazio. */
export async function lerLogs(sb: SB): Promise<LogPedido[]> {
  const { data, error } = await sb.from("enc_pedido_log").select("*").order("em", { ascending: false }).limit(2000);
  if (error) return [];
  return ((data ?? []) as RowLog[]).map(paraLog);
}

async function nomeDoUsuario(sb: SB, usuarioId: string): Promise<string> {
  if (usuarioId === "sistema") return "Sistema";
  const { data } = await sb.from("usuarios").select("nome").eq("id", usuarioId).maybeSingle();
  return (data as { nome?: string } | null)?.nome || "—";
}

/** Grava uma linha no histórico. Devolve o erro (ex.: tabela ainda não criada) ou null. */
export async function registrarLogPedido(sb: SB, x: { pedidoId: string; contatoId?: string | null; acao: LogPedido["acao"]; detalhe: string; usuarioId: string; dados?: unknown }): Promise<string | null> {
  const { error } = await sb.from("enc_pedido_log").insert({
    pedido_id: x.pedidoId, contato_id: x.contatoId ?? null, acao: x.acao, detalhe: x.detalhe.slice(0, 4000), usuario_id: x.usuarioId,
    usuario_nome: await nomeDoUsuario(sb, x.usuarioId), dados: x.dados ?? null,
  });
  return error ? error.message : null;
}

/** Edita o pedido (antes do pagamento confirmado) e registra o que mudou. */
export async function editarPedido(sb: SB, id: string, e: EdicaoPedido, usuarioId: string): Promise<string | null> {
  const { data } = await sb.from("enc_pedido").select("*").eq("id", id).maybeSingle();
  if (!data) return "Pedido não encontrado.";
  const p = paraPedido(data as RowPedido);
  const cfg = await lerConfig(sb);
  const lojas = await lerLojasCadastro(sb);
  const r = aplicarEdicaoPedido(p, e, lojas.length ? retiradaDasLojas(lojas) : cfg.unidades, Math.max(cfg.maxPorPedido, 99));
  if ("erro" in r) return r.erro;
  if (!r.mudancas.length) return null;
  const n = r.pedido;
  const { error } = await sb.from("enc_pedido").update({
    itens: n.itens, produto_id: n.produtoId, produto_nome: n.produtoNome, quantidade: n.quantidade, mensagem: null,
    unidade_id: n.unidadeId ?? null, unidade_nome: n.unidadeNome ?? null, data: n.data, hora: n.hora, subtotal: n.subtotal, taxa: n.taxa, total: n.total,
  }).eq("id", id).in("status", ["Verificar pagamento", "Pagamento confirmado"]);
  if (error) return error.message;
  const falha = await registrarLogPedido(sb, { pedidoId: id, contatoId: p.leadId, acao: "editou", detalhe: r.mudancas.join("; "), usuarioId });
  if (falha) console.error("[encomendas] pedido editado, mas o histórico falhou:", falha);
  return null;
}

/**
 * Exclui o pedido: guarda o retrato no histórico (com o motivo), apaga as tarefas dele que ainda
 * não foram concluídas (Produção, Expedição e loja) e por fim o pedido. Entregue não se exclui.
 */
export async function excluirPedido(sb: SB, id: string, motivo: string, usuarioId: string): Promise<string | null> {
  if (!idValido(id)) return "Pedido inválido."; // o id entra no filtro das tarefas
  const { data } = await sb.from("enc_pedido").select("*").eq("id", id).maybeSingle();
  if (!data) return "Pedido não encontrado.";
  const p = paraPedido(data as RowPedido);
  if (!podeExcluirPedido(p)) return "Pedido entregue não pode ser excluído (a venda já foi concluída e o estoque da loja já deu baixa).";
  const { data: ct } = await sb.from("enc_contato").select("nome").eq("id", p.leadId).maybeSingle();
  const { data: ts } = await sb.from("tarefas").select("id, status").or(`id.like.*-encp-${id},id.like.*-ence-${id},id.like.*-encl-${id}`);
  const tarefas = (ts ?? []) as { id: string; status: string }[];
  const abertas = tarefas.filter((t) => t.status !== "concluida" && t.status !== "validada").map((t) => t.id);
  const feitas = tarefas.length - abertas.length;
  const detalhe = [
    `Motivo: ${motivo}`,
    `Pedido de ${resumoCurto(p)} · ${brlTxt(p.total)} · status "${p.status}"`,
    abertas.length ? `apagou ${abertas.length} ${abertas.length === 1 ? "tarefa aberta" : "tarefas abertas"}` : "",
    feitas ? `${feitas} ${feitas === 1 ? "tarefa já concluída ficou" : "tarefas já concluídas ficaram"} no histórico das tarefas` : "",
  ].filter(Boolean).join("; ");
  // Primeiro o histórico: se não gravar, não exclui (nunca some sem registro).
  const falha = await registrarLogPedido(sb, { pedidoId: id, contatoId: p.leadId, acao: "excluiu", detalhe, usuarioId, dados: { ...p, clienteNome: (ct as { nome?: string } | null)?.nome ?? "" } });
  if (falha) return `Não foi possível registrar o histórico (rode a migração 0037): ${falha}`;
  if (abertas.length) {
    const { error } = await sb.from("tarefas").delete().in("id", abertas);
    if (error) return `Não foi possível apagar as tarefas do pedido: ${error.message}`;
  }
  const { error } = await sb.from("enc_pedido").delete().eq("id", id);
  return error ? error.message : null;
}

const resumoCurto = (p: PedidoEncomenda) => itensDoPedido(p).map((i) => `${i.quantidade}× ${i.produtoNome}`).join(", ");
const brlTxt = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/**
 * Exclui o contato e TODOS os pedidos dele (inclusive entregues). Cada pedido vai para o histórico
 * com o retrato completo e o motivo; as tarefas abertas dos pedidos são apagadas. O histórico
 * é gravado antes de apagar: sem ele, nada é excluído.
 */
export async function excluirContato(sb: SB, id: string, motivo: string, usuarioId: string): Promise<string | null> {
  if (!idValido(id)) return "Contato inválido.";
  const { data: ct } = await sb.from("enc_contato").select("*").eq("id", id).maybeSingle();
  const contato = ct as RowContato | null;
  if (!contato) return "Contato não encontrado.";
  const { data: ps } = await sb.from("enc_pedido").select("*").eq("contato_id", id);
  const pedidos = ((ps ?? []) as RowPedido[]).map(paraPedido);
  const quem = `${contato.nome || "Sem nome"} (${contato.numero})`;
  for (const p of pedidos) {
    const falha = await registrarLogPedido(sb, {
      pedidoId: p.id, contatoId: id, acao: "excluiu", usuarioId,
      detalhe: `Contato ${quem} excluído. Motivo: ${motivo}; pedido de ${resumoCurto(p)} · ${brlTxt(p.total)} · status "${p.status}"`,
      dados: { ...p, clienteNome: contato.nome },
    });
    if (falha) return `Não foi possível registrar o histórico (rode a migração 0037): ${falha}`;
  }
  if (!pedidos.length) {
    const falha = await registrarLogPedido(sb, { pedidoId: `contato-${id}`, contatoId: id, acao: "excluiu", usuarioId, detalhe: `Contato ${quem} excluído (sem pedidos). Motivo: ${motivo}` });
    if (falha) return `Não foi possível registrar o histórico (rode a migração 0037): ${falha}`;
  }
  // Tarefas ainda abertas dos pedidos (Produção, Expedição e loja); as concluídas ficam no histórico das tarefas.
  for (const p of pedidos) {
    const { data: ts } = await sb.from("tarefas").select("id, status").or(`id.like.*-encp-${p.id},id.like.*-ence-${p.id},id.like.*-encl-${p.id}`);
    const abertas = ((ts ?? []) as { id: string; status: string }[]).filter((t) => t.status !== "concluida" && t.status !== "validada").map((t) => t.id);
    if (abertas.length) {
      const { error } = await sb.from("tarefas").delete().in("id", abertas);
      if (error) return `Não foi possível apagar as tarefas dos pedidos: ${error.message}`;
    }
  }
  const { error } = await sb.from("enc_contato").delete().eq("id", id); // pedidos caem junto (on delete cascade)
  return error ? error.message : null;
}
