import type { SupabaseClient } from "@supabase/supabase-js";
import type { AnaliseIA, Anexo, CargoDef, Comentario, GrupoInterno, LinkBioConfig, NivelAcesso, Pedido, PedidoStatus, Prioridade, Produto, Talento, Task, TaskStatus, TeamMember, Unidade, Vaga, Workspace } from "./types";
import { DEFAULT_ESCOPO, isCargoFull } from "./acesso";
import { lerCargos } from "./cargos-server";
import { seedLinkBio } from "./seed";
import { parseQuantidades } from "./estoque";
import { parseConferencia } from "./conferencia";
import { PEDIDO_STATUS_ORDER, entregaParaBR, parseItens } from "./pedido";
import { parseDoEstoque } from "./necessidade";

/**
 * Leitura do banco (servidor) → o mesmo formato que o store usa no navegador (`AppData`,
 * igual ao `Db` da fase 1 sem senhas/seed). Roda só em /api/bootstrap.
 */
export type AppData = {
  team: TeamMember[];
  tasks: Task[];
  talentos: Talento[];
  produtos: Produto[];
  pedidos: Pedido[];
  unidades: Unidade[];
  vagas: Vaga[];
  linkbio: LinkBioConfig;
  gruposInternos: GrupoInterno[];
  workspace: Workspace;
  acessos: Record<string, Record<string, NivelAcesso>>;
  escopoProprio: Record<string, boolean>;
  /** Cargo restrito a lojas (ids): só vê as tarefas dessas lojas. Sem entrada = todas. */
  lojasDoCargo?: Record<string, string[]>;
  /** Cargos cadastrados (Configurações → Acessos → Cargos). */
  cargos: CargoDef[];
};

/** timestamptz ISO → { date: "dd/mm/yyyy", hora: "hh:mm" } no fuso de Brasília. */
export function fmtBR(iso?: string | null): { date?: string; hora?: string } {
  if (!iso) return {};
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { date: `${get("day")}/${get("month")}/${get("year")}`, hora: `${get("hour")}:${get("minute")}` };
}

/** "dd/mm/yyyy" (+ "hh:mm") → ISO timestamptz no fuso de Brasília (-03:00). */
export function toISO(dateBR?: string | null, hora?: string | null): string | null {
  if (!dateBR) return null;
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dateBR.trim());
  if (!m) return null;
  const [, d, mo, y] = m;
  const hm = hora && /^\d{1,2}:\d{2}$/.test(hora) ? hora.padStart(5, "0") : "00:00";
  return `${y}-${mo}-${d}T${hm}:00-03:00`;
}

/** jsonb (array) OU string JSON → Comentario[]. */
export function parseComentarios(raw?: unknown): Comentario[] {
  const arr = Array.isArray(raw) ? raw : (() => { try { const v = JSON.parse(String(raw ?? "")); return Array.isArray(v) ? v : []; } catch { return []; } })();
  return arr
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
    .map((x, i) => ({
      id: String(x.id ?? `c-${i}`), message: String(x.message ?? ""),
      html: x.html ? String(x.html) : undefined, author: String(x.author ?? ""),
      created_at: String(x.created_at ?? ""), tipo: x.tipo === "log" ? ("log" as const) : undefined,
    }));
}

export function parseAnexos(raw?: unknown): Anexo[] {
  const arr = Array.isArray(raw) ? raw : (() => { try { const v = JSON.parse(String(raw ?? "")); return Array.isArray(v) ? v : []; } catch { return []; } })();
  return arr
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && typeof x.url === "string")
    .map((x, i) => ({
      id: String(x.id ?? `a-${i}`), nome: String(x.nome ?? "arquivo"), url: String(x.url),
      mime: x.mime ? String(x.mime) : undefined, tamanho: typeof x.tamanho === "number" ? x.tamanho : undefined,
      criadoEm: x.criadoEm ? String(x.criadoEm) : undefined, autor: x.autor ? String(x.autor) : undefined,
    }));
}

const strArr = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);

// ───────────────────────── mapeadores linha → tipo do app ─────────────────────────

export type UsuarioRow = { id: string; nome: string; email: string | null; cargo: string; ini: string | null; cor: string | null; foto: string | null; whatsapp: string | null; whatsapp_interno: string | null; ativo: boolean | null };
export function teamDe(r: UsuarioRow): TeamMember {
  return {
    id: r.id, nome: r.nome, cargo: r.cargo, ini: r.ini ?? "", cor: r.cor ?? "#5B6472",
    email: r.email ?? undefined, whatsapp: r.whatsapp ?? undefined, whatsappInterno: r.whatsapp_interno ?? undefined,
    foto: r.foto ?? undefined, ativo: r.ativo !== false,
  };
}

export type TarefaRow = {
  id: string; nome: string; status: string; urgencia: string; responsavel: string | null; tipo: string | null; categoria: string | null;
  parent_id: string | null; pedido_id?: string | null; produto_id?: string | null; quantidade?: number | null; local?: string | null; conferencia?: unknown; descricao: string | null; ultimos_comentarios: unknown; criada_em: string | null; vence_em: string | null; atualizada_em: string | null;
};
export function taskDe(t: TarefaRow): Task {
  const cr = fmtBR(t.criada_em);
  const at = fmtBR(t.atualizada_em);
  const vn = fmtBR(t.vence_em);
  return {
    id: t.id, titulo: t.nome, gestor: t.responsavel ?? "",
    // "validada" não existe mais nas tarefas: as antigas valem como concluídas.
    status: (t.status === "validada" ? "concluida" : t.status) as TaskStatus, prio: t.urgencia as Prioridade,
    tipo: t.tipo ?? undefined, categoria: t.categoria ?? "operacional", parentId: t.parent_id ?? undefined, pedidoId: t.pedido_id ?? undefined, produtoId: t.produto_id ?? undefined, quantidade: t.quantidade ?? undefined, local: t.local ?? undefined, conferencia: parseConferencia(t.conferencia),
    criada: cr.date ?? "", criadaHora: cr.hora,
    atualizada: at.date, atualizadaHora: at.hora,
    venc: vn.date ?? "", vencHora: vn.hora && vn.hora !== "00:00" ? vn.hora : undefined,
    desc: t.descricao ?? undefined,
    comentarios: parseComentarios(t.ultimos_comentarios),
  };
}

export type TalentoRow = {
  id: string; nome: string; status: string | null; vaga: string | null; vaga_id: string | null; unidade_id: string | null; turno: string | null;
  origem: string | null; fone: string | null; qualidade: string | null; criada: string | null; ultimos_comentarios: unknown; anexos: unknown;
  resumo?: string | null; analise?: unknown; nota_ia?: number | null; qualidade_ia?: string | null; analisado_em?: string | null; analise_erro?: string | null;
};

/** jsonb `talento.analise` → AnaliseIA (tolerante a campos ausentes). */
export function parseAnalise(raw: unknown, fallback?: { resumo?: string | null; nota?: number | null; classificacao?: string | null; em?: string | null }): AnaliseIA | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const a = raw as Record<string, unknown>;
  const cls = String(a.classificacao ?? fallback?.classificacao ?? "");
  if (cls !== "Ótimo" && cls !== "Bom" && cls !== "Ruim") return undefined;
  const num = Number(a.nota ?? fallback?.nota);
  return {
    resumo: String(a.resumo ?? fallback?.resumo ?? ""),
    experiencia: strArr(a.experiencia), formacao: strArr(a.formacao), pontosFortes: strArr(a.pontosFortes), alertas: strArr(a.alertas), lacunas: strArr(a.lacunas),
    nota: Number.isFinite(num) ? Math.max(0, Math.min(100, Math.round(num))) : 0,
    classificacao: cls, justificativa: String(a.justificativa ?? ""),
    vagaId: a.vagaId ? String(a.vagaId) : undefined, vagaTitulo: a.vagaTitulo ? String(a.vagaTitulo) : undefined,
    modelo: a.modelo ? String(a.modelo) : undefined, em: a.em ? String(a.em) : fallback?.em ?? undefined,
  };
}

export function talentoDe(r: TalentoRow): Talento {
  return {
    id: r.id, nome: r.nome, status: r.status ?? "novo",
    vaga: r.vaga ?? undefined, vagaId: r.vaga_id ?? undefined, unidadeId: r.unidade_id ?? undefined,
    turno: r.turno === "Diurno" || r.turno === "Noturno" ? r.turno : undefined,
    origem: r.origem === "linkbio" ? "linkbio" : r.origem === "manual" ? "manual" : undefined,
    fone: r.fone ?? undefined, qualidade: r.qualidade || "Aguardando Análise", criada: r.criada ?? undefined,
    comentarios: parseComentarios(r.ultimos_comentarios), anexos: parseAnexos(r.anexos),
    analise: parseAnalise(r.analise, { resumo: r.resumo, nota: r.nota_ia, classificacao: r.qualidade_ia, em: r.analisado_em }),
    analiseErro: r.analise_erro ?? undefined,
  };
}

export type ProdutoRow = { id: string; nome: string; categoria: string | null; estoque: unknown; historico?: unknown; criada: string | null; updated_at: string | null };
export function produtoDe(r: ProdutoRow): Produto {
  return { id: r.id, nome: r.nome, categoria: r.categoria ?? "", quantidades: parseQuantidades(r.estoque), historico: parseComentarios(r.historico), criada: r.criada ?? undefined, atualizada: r.updated_at ?? undefined };
}

export type PedidoRow = { id: string; titulo: string; status: string | null; criado_por: string | null; entrega: string | null; itens: unknown; do_estoque?: unknown; historico: unknown; criada: string | null; updated_at: string | null };
export function pedidoDe(r: PedidoRow): Pedido {
  const st = (PEDIDO_STATUS_ORDER as string[]).includes(r.status ?? "") ? (r.status as PedidoStatus) : "aberta";
  return {
    id: r.id, titulo: r.titulo, status: st, criadoPor: r.criado_por ?? "", entrega: entregaParaBR(r.entrega),
    itens: parseItens(r.itens), doEstoque: parseDoEstoque(r.do_estoque), historico: parseComentarios(r.historico), criada: r.criada ?? undefined, atualizada: r.updated_at ?? undefined,
  };
}

export type UnidadeRow = {
  id: string; slug: string; cidade: string | null; nome: string; ativa: boolean | null; criada: string | null;
  codigo?: string | null; operacao?: boolean | null; retirada?: boolean | null; endereco?: string | null; horarios?: unknown; ordem?: number | null;
};
export function unidadeDe(r: UnidadeRow): Unidade {
  return {
    id: r.id, slug: r.slug, cidade: r.cidade ?? "", nome: r.nome, ativa: r.ativa !== false, criada: r.criada ?? undefined,
    codigo: r.codigo ?? null, operacao: r.operacao === true, retirada: r.retirada === true, endereco: r.endereco ?? "",
    horarios: r.horarios && typeof r.horarios === "object" ? (r.horarios as Unidade["horarios"]) : null, ordem: r.ordem ?? 0,
  };
}

export type VagaRow = { id: string; unidade_id: string; titulo: string; turno: string | null; descricao: string | null; requisitos?: string | null; diferenciais?: string | null; ativa: boolean | null; criada: string | null };
export function vagaDe(r: VagaRow): Vaga {
  const t = r.turno === "Diurno" || r.turno === "Noturno" ? r.turno : "";
  return {
    id: r.id, unidadeId: r.unidade_id, titulo: r.titulo, turno: t,
    descricao: r.descricao ?? undefined, requisitos: r.requisitos ?? undefined, diferenciais: r.diferenciais ?? undefined,
    ativa: r.ativa !== false, criada: r.criada ?? undefined,
  };
}

export type GrupoRow = { id: string; nome: string; descricao: string | null; setores: unknown; visivel_cargos: unknown; logo: string | null };
export function grupoDe(r: GrupoRow): GrupoInterno {
  return { id: r.id, nome: r.nome, descricao: r.descricao ?? undefined, setores: strArr(r.setores), visivelCargos: strArr(r.visivel_cargos), logo: r.logo ?? undefined };
}

/** jsonb `workspace.vagas_pagina` → LinkBioConfig completa (defaults nos campos ausentes). */
export function linkbioDe(raw: unknown): LinkBioConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<LinkBioConfig>;
  const s = (v: unknown, d: string) => (typeof v === "string" ? v : d);
  return {
    titulo: s(r.titulo, seedLinkBio.titulo), subtitulo: s(r.subtitulo, seedLinkBio.subtitulo), tagline: s(r.tagline, seedLinkBio.tagline),
    instagram: s(r.instagram, seedLinkBio.instagram).replace(/^@/, ""), pixelId: s(r.pixelId, "").replace(/\D/g, ""),
  };
}

// ───────────────────────── carga completa ─────────────────────────

export async function getData(sb: SupabaseClient): Promise<AppData> {
  const [us, tk, tl, un, vg, gr, ws, ca, cp, pr, pd, cargos] = await Promise.all([
    sb.from("usuarios").select("*").order("nome", { ascending: true }),
    sb.from("tarefas").select("*").order("criada_em", { ascending: false }).limit(5000),
    sb.from("talento").select("*").order("criada", { ascending: false }).limit(5000),
    sb.from("unidade").select("*").order("criada", { ascending: true }),
    sb.from("vaga").select("*").order("criada", { ascending: true }),
    sb.from("grupo_interno").select("*").order("created_at", { ascending: true }),
    sb.from("workspace").select("nome, logo, vagas_pagina").eq("id", 1).maybeSingle(),
    sb.from("cargo_acesso").select("cargo, page, permitido, pode_editar"),
    sb.from("cargo_permissao").select("*"), // inclui `lojas` quando a migração 0040 já rodou
    sb.from("produto").select("*").order("nome", { ascending: true }).limit(5000),
    sb.from("pedido").select("*").order("criada", { ascending: false }).limit(5000),
    lerCargos(sb),
  ]);
  // Tabela `produto` ainda não criada (migration 0010 pendente) → estoque vazio, sem derrubar o app.
  const semTabela = (r: { error: { code?: string } | null }) => !!r.error && (r.error.code === "42P01" || r.error.code === "PGRST205");
  const erro = [us, tk, tl, un, vg, gr, ws, ca, cp, ...[pr, pd].filter((r) => !semTabela(r))].find((r) => r.error)?.error;
  if (erro) throw new Error(erro.message);

  const acessos: Record<string, Record<string, NivelAcesso>> = {};
  for (const r of (ca.data ?? []) as { cargo: string; page: string; permitido: boolean; pode_editar: boolean }[]) {
    (acessos[r.cargo] ??= {})[r.page] = r.permitido === false ? "nenhum" : r.pode_editar === false ? "ver" : "editar";
  }
  const escopoProprio: Record<string, boolean> = {};
  const lojasDoCargo: Record<string, string[]> = {};
  for (const r of (cp.data ?? []) as { cargo: string; escopo_proprio: boolean; lojas?: string[] | null }[]) {
    escopoProprio[r.cargo] = !!r.escopo_proprio;
    if (Array.isArray(r.lojas) && r.lojas.length) lojasDoCargo[r.cargo] = r.lojas;
  }

  const w = ws.data as { nome?: string | null; logo?: string | null; vagas_pagina?: unknown } | null;
  return {
    team: ((us.data ?? []) as UsuarioRow[]).map(teamDe),
    tasks: ((tk.data ?? []) as TarefaRow[]).map(taskDe),
    talentos: ((tl.data ?? []) as TalentoRow[]).map(talentoDe),
    produtos: ((pr.data ?? []) as ProdutoRow[]).map(produtoDe),
    pedidos: ((pd.data ?? []) as PedidoRow[]).map(pedidoDe),
    unidades: ((un.data ?? []) as UnidadeRow[]).map(unidadeDe),
    vagas: ((vg.data ?? []) as VagaRow[]).map(vagaDe),
    linkbio: linkbioDe(w?.vagas_pagina),
    gruposInternos: ((gr.data ?? []) as GrupoRow[]).map(grupoDe),
    workspace: { nome: w?.nome || "Ju Budelon", logo: w?.logo ?? null },
    acessos, escopoProprio, lojasDoCargo, cargos,
  };
}

/**
 * Recorta a AppData ao que o cargo PODE ver — roda no servidor para não enviar ao
 * navegador o que o usuário não veria. Admin/Head recebem tudo.
 *  - escopo próprio (Operacional): só as tarefas sob sua responsabilidade;
 *  - grupos internos: só os visíveis ao cargo.
 */
export function scopeData(data: AppData, cargo: string, userId: string): AppData {
  if (isCargoFull(cargo, data.cargos)) return data;
  const own = data.escopoProprio[cargo] ?? DEFAULT_ESCOPO[cargo] ?? false;
  // Cargo de loja (ex.: "Loja Pagani"): só as tarefas daquelas lojas.
  const lojas = data.lojasDoCargo?.[cargo] ?? [];
  const daLoja = (t: { local?: string }) => !lojas.length || (!!t.local && lojas.includes(t.local));
  return {
    ...data,
    tasks: data.tasks.filter((t) => daLoja(t) && (!own || t.gestor === userId)),
    gruposInternos: data.gruposInternos.filter((g) => g.visivelCargos.includes(cargo)),
  };
}
