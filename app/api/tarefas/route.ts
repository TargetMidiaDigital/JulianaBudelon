import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { toISO } from "@/lib/data";
import type { Task, TaskStatus } from "@/lib/types";
import { sincronizarStatusPedido } from "@/lib/pedido-server";
import { sincronizarEncomendaPelaLoja, sincronizarEncomendaPelaProducao } from "@/lib/encomendas-server";
import { aplicarEstoqueProducao, aplicarEstoqueRecebimento } from "@/lib/tarefas-server";
import { parseQuantidade } from "@/lib/estoque";
import { conferenciaCompleta, parseConferencia, rotuloRealizado } from "@/lib/conferencia";
import { pageDaTarefa, passouDaConferencia, semEtapaDoMeio } from "@/lib/tarefas";
import { requireSession, requireEditor, nivelNaTela } from "@/lib/auth-admin";

/**
 * Write-back das tarefas (tabela `tarefas`).
 *  - POST   { task }        → cria
 *  - PATCH  { id, patch }   → atualiza (só os campos enviados)
 *  - DELETE { id }          → exclui (subtarefas caem em cascata)
 * Autorização: nível "editar" na tela da tarefa — Produção ("listaview") ou Expedição
 * ("expedicao") ou Unidades ("unidades") ou Encomendas ("lojas-encomendas"), pela `categoria`. Cargos sem acesso total (Operacional) só mexem nas
 * PRÓPRIAS tarefas e não trocam o responsável.
 */
export const dynamic = "force-dynamic";

/** "Atrasada" só o sistema grava (lib/tarefas-server.ts); "Validada" só Administrador/Head. */
function validarStatusManual(status: unknown, acessoTotal: boolean): string | null {
  if (status === "atrasada") return 'O status "Atrasada" é definido automaticamente pelo vencimento.';
  if (status === "validada" && !acessoTotal) return "Só cargos com acesso total (ex.: Administrador ou Gerente) podem validar.";
  return null;
}

/** Campos do app → colunas da tabela (apenas os presentes no patch). */
function mapPatch(patch: Partial<Task>): Record<string, unknown> {
  const c: Record<string, unknown> = {};
  if ("titulo" in patch) c.nome = patch.titulo;
  if ("gestor" in patch) c.responsavel = patch.gestor || null;
  if ("status" in patch) c.status = patch.status;
  if ("prio" in patch) c.urgencia = patch.prio;
  if ("tipo" in patch) c.tipo = patch.tipo ?? null;
  if ("desc" in patch) c.descricao = patch.desc ?? null;
  if ("comentarios" in patch) c.ultimos_comentarios = patch.comentarios ?? [];
  if ("categoria" in patch) c.categoria = patch.categoria ?? "operacional";
  if ("parentId" in patch) c.parent_id = patch.parentId ?? null;
  if ("produtoId" in patch) c.produto_id = patch.produtoId || null;
  if ("local" in patch) c.local = patch.local || null;
  if ("conferencia" in patch) c.conferencia = parseConferencia(patch.conferencia);
  if ("quantidade" in patch) c.quantidade = patch.quantidade == null ? null : parseQuantidade(patch.quantidade);
  if ("pedidoId" in patch) c.pedido_id = patch.pedidoId ?? null;
  if ("venc" in patch || "vencHora" in patch) c.vence_em = toISO(patch.venc, patch.vencHora);
  if ("criada" in patch || "criadaHora" in patch) c.criada_em = toISO(patch.criada, patch.criadaHora);
  return c;
}

/** Sessão válida + nível "editar" na tela da tarefa (Produção ou Expedição). */
async function editorDaTarefa(req: Request, sb: NonNullable<ReturnType<typeof getSupabase>>, t: { categoria?: string | null }) {
  const s = await requireSession(req, sb);
  if (!s.ok) return s;
  if ((await nivelNaTela(sb, s.cargo, pageDaTarefa(t))) !== "editar") return { ok: false as const, status: 403, error: "Sem permissão para editar nesta tela." };
  return s;
}

/** Cargo com "escopo próprio" (Configurações → Acessos) só vê — e só mexe — nas tarefas sob sua responsabilidade. */
async function escopoProprio(sb: NonNullable<ReturnType<typeof getSupabase>>, cargo: string): Promise<boolean> {
  const { data } = await sb.from("cargo_permissao").select("escopo_proprio").eq("cargo", cargo).maybeSingle();
  return !!(data as { escopo_proprio?: boolean } | null)?.escopo_proprio;
}

/** Lojas a que o cargo está restrito (coluna `lojas`, migração 0040). [] = todas. */
async function lojasDoCargo(sb: NonNullable<ReturnType<typeof getSupabase>>, cargo: string): Promise<string[]> {
  const { data } = await sb.from("cargo_permissao").select("*").eq("cargo", cargo).maybeSingle();
  const ls = (data as { lojas?: string[] | null } | null)?.lojas;
  return Array.isArray(ls) ? ls : [];
}

/** Linha atual (responsável + categoria) — decide a tela da permissão e o escopo próprio. */
async function linhaAtual(sb: NonNullable<ReturnType<typeof getSupabase>>, id: string) {
  const { data } = await sb.from("tarefas").select("id, nome, status, responsavel, categoria, produto_id, quantidade, local, pedido_id, conferencia").eq("id", id).maybeSingle();
  return data as { id: string; nome?: string | null; status?: string | null; responsavel?: string | null; categoria?: string | null; produto_id?: string | null; quantidade?: number | null; local?: string | null; pedido_id?: string | null; conferencia?: unknown } | null;
}

export async function POST(req: Request) {
  const sb = getSupabase();
  if (!sb) return NextResponse.json({ persisted: false });
  const { task } = (await req.json().catch(() => ({}))) as { task?: Task };
  if (!task?.id || !task.titulo) return NextResponse.json({ error: "task.id e task.titulo são obrigatórios." }, { status: 400 });
  let sess = await editorDaTarefa(req, sb, task);
  // Tarefas geradas pela Lista de Reposição: quem cria a reposição gera as tarefas dela (Produção, Expedição,
  // Recebimento), mesmo sem poder editar essas telas — senão a reposição ficava gravada sem nenhuma tarefa.
  if (!sess.ok && sess.status === 403 && task.pedidoId) {
    const doPedido = await requireEditor(req, sb, "pedidos");
    if (doPedido.ok) {
      const { data: ped } = await sb.from("pedido").select("criado_por").eq("id", task.pedidoId).maybeSingle();
      if (ped && (ped as { criado_por?: string | null }).criado_por === doPedido.userId) sess = doPedido;
    }
  }
  if (!sess.ok) return NextResponse.json({ error: sess.error }, { status: sess.status });
  const recusaStatus = validarStatusManual(task.status, sess.acessoTotal) ?? (semEtapaDoMeio(task) && task.status === "em andamento" ? 'Expedição e Lojas não usam o status "Em produção".' : null);
  if (recusaStatus) return NextResponse.json({ error: recusaStatus }, { status: 403 });
  if (!sess.acessoTotal) {
    const lojas = await lojasDoCargo(sb, sess.cargo);
    if (lojas.length && (!task.local || !lojas.includes(task.local))) return NextResponse.json({ error: "Este cargo só cria tarefas da própria loja." }, { status: 403 });
  }
  if (!sess.acessoTotal && task.gestor && task.gestor !== sess.userId) {
    return NextResponse.json({ error: "Sem permissão para atribuir a outra pessoa." }, { status: 403 });
  }
  const row: Record<string, unknown> = {
    id: task.id, nome: task.titulo, status: task.status, urgencia: task.prio,
    responsavel: task.gestor || null, tipo: task.tipo ?? null, categoria: task.categoria ?? "operacional",
    parent_id: task.parentId ?? null, pedido_id: task.pedidoId ?? null, produto_id: task.produtoId || null, local: task.local || null, conferencia: parseConferencia(task.conferencia), quantidade: task.quantidade == null ? null : parseQuantidade(task.quantidade), descricao: task.desc ?? null, ultimos_comentarios: task.comentarios ?? [],
    criada_em: toISO(task.criada, task.criadaHora) ?? new Date().toISOString(), vence_em: toISO(task.venc, task.vencHora),
  };
  const { error } = await sb.from("tarefas").insert(row);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ persisted: true });
}

export async function PATCH(req: Request) {
  const sb = getSupabase();
  if (!sb) return NextResponse.json({ persisted: false });
  const { id, patch } = (await req.json().catch(() => ({}))) as { id?: string; patch?: Partial<Task> };
  if (!id) return NextResponse.json({ error: "id obrigatório." }, { status: 400 });
  const atual = await linhaAtual(sb, id);
  if (!atual) return NextResponse.json({ error: "Tarefa não encontrada." }, { status: 404 });
  const sess = await editorDaTarefa(req, sb, atual);
  if (!sess.ok) return NextResponse.json({ error: sess.error }, { status: sess.status });

  // Quem edita a tela (ex.: Expedição) atualiza qualquer tarefa dela — status e conferência —, mesmo
  // as que estão no nome de quem criou a reposição. Só o cargo com "escopo próprio" fica restrito às
  // suas, e sem acesso total ninguém passa a tarefa para outra pessoa.
  if (!sess.acessoTotal) {
    if (atual.responsavel !== sess.userId && (await escopoProprio(sb, sess.cargo))) return NextResponse.json({ error: "Sem permissão nesta tarefa." }, { status: 403 });
    const lojas = await lojasDoCargo(sb, sess.cargo);
    if (lojas.length && (!atual.local || !lojas.includes(atual.local) || (patch && "local" in patch && patch.local && !lojas.includes(patch.local)))) return NextResponse.json({ error: "Esta tarefa é de outra loja." }, { status: 403 });
    if (patch && "gestor" in patch && (patch.gestor || null) !== (atual.responsavel ?? null) && patch.gestor !== sess.userId) return NextResponse.json({ error: "Sem permissão para alterar o responsável." }, { status: 403 });
  }

  const cols = mapPatch(patch ?? {});
  if ("status" in cols) {
    const recusa = validarStatusManual(cols.status as string, sess.acessoTotal) ?? (semEtapaDoMeio(atual) && cols.status === "em andamento" ? 'Expedição e Lojas não usam o status "Em produção".' : null);
    if (recusa) return NextResponse.json({ error: recusa }, { status: 403 });
  }
  // Conferência: concluir (nas Encomendas da loja: marcar Recebido) exige todas as linhas preenchidas;
  // depois disso os números não mudam (reabra primeiro — o estoque já foi movido com esses valores).
  const jaFeita = passouDaConferencia(atual, atual.status);
  const vaiFeita = "status" in cols && passouDaConferencia(atual, cols.status as string);
  const linhasFinais = "conferencia" in cols ? (cols.conferencia as ReturnType<typeof parseConferencia>) : parseConferencia(atual.conferencia);
  if ("conferencia" in cols && jaFeita && (!("status" in cols) || vaiFeita)) return NextResponse.json({ error: "Reabra a tarefa para alterar as quantidades." }, { status: 409 });
  if (vaiFeita && !jaFeita && !conferenciaCompleta(linhasFinais)) return NextResponse.json({ error: `Preencha a quantidade ${rotuloRealizado(atual.categoria).toLowerCase()} de todos os produtos antes de concluir.` }, { status: 400 });
  if (Object.keys(cols).length === 0) return NextResponse.json({ persisted: true });
  const { data: salva, error } = await sb.from("tarefas").update(cols).eq("id", id).select("pedido_id").maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  // Tarefa de uma ordem de serviço mudou de status → a ordem acompanha (em produção / concluída).
  const pedidoId = (salva as { pedido_id?: string | null } | null)?.pedido_id;
  if (pedidoId && "status" in cols) await sincronizarStatusPedido(sb, pedidoId);
  // Tarefa da Produção de uma encomenda foi para "Em produção" → o pedido acompanha no CRM de Encomendas.
  if (cols.status === "em andamento") await sincronizarEncomendaPelaProducao(sb, id);
  // Tarefa da loja de uma encomenda: Recebido → "Pronto para retirada"; Entregue → "Entregue" (CRM).
  if ("status" in cols && atual.categoria === "encomenda") await sincronizarEncomendaPelaLoja(sb, id);
  // Produção concluída → soma a quantidade no estoque da Fábrica (reaberta → estorna).
  const comLinhas = { ...atual, conferencia: linhasFinais };
  if ("status" in cols) await aplicarEstoqueProducao(sb, comLinhas, cols.status as TaskStatus);
  // Recebimento na unidade concluído → sai da Fábrica, entra na unidade (reaberto → desfaz).
  if ("status" in cols) await aplicarEstoqueRecebimento(sb, comLinhas, cols.status as TaskStatus);
  return NextResponse.json({ persisted: true });
}

export async function DELETE(req: Request) {
  const sb = getSupabase();
  if (!sb) return NextResponse.json({ persisted: false });
  const { id } = (await req.json().catch(() => ({}))) as { id?: string };
  if (!id) return NextResponse.json({ error: "id obrigatório." }, { status: 400 });
  const atual = await linhaAtual(sb, id);
  if (!atual) return NextResponse.json({ persisted: true }); // já não existe
  const sess = await editorDaTarefa(req, sb, atual);
  if (!sess.ok) return NextResponse.json({ error: sess.error }, { status: sess.status });
  if (!sess.acessoTotal && atual.responsavel !== sess.userId) return NextResponse.json({ error: "Sem permissão nesta tarefa." }, { status: 403 });
  const { data: apagada, error } = await sb.from("tarefas").delete().eq("id", id).select("pedido_id").maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const pedidoId = (apagada as { pedido_id?: string | null } | null)?.pedido_id;
  if (pedidoId) await sincronizarStatusPedido(sb, pedidoId);
  return NextResponse.json({ persisted: true });
}
