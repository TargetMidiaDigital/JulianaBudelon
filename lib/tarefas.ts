import type { ScreenPage, Task } from "./types";

/**
 * Produção, Expedição, Unidades e Encomendas (lojas) são a MESMA tabela de tarefas, separadas pela `categoria`:
 * "expedicao" = Operacional → Expedição (uma tarefa por unidade: separar o que vai para a loja);
 * "unidade"   = Lojas → Unidades (uma tarefa por unidade: a loja confere o que recebeu);
 * "encomenda" = Lojas → Encomendas (a loja entrega a encomenda do cliente na data de retirada);
 * o resto (default "operacional") = Operacional → Produção (id de tela "listaview").
 */
export const CATEGORIA_EXPEDICAO = "expedicao";
export const CATEGORIA_UNIDADE = "unidade";
export const CATEGORIA_ENCOMENDA = "encomenda";
export const CATEGORIA_PRODUCAO = "operacional";

type ComCategoria = { categoria?: string | null };
export const ehExpedicao = (t: ComCategoria): boolean => t.categoria === CATEGORIA_EXPEDICAO;
export const ehUnidade = (t: ComCategoria): boolean => t.categoria === CATEGORIA_UNIDADE;
export const ehEncomendaLoja = (t: ComCategoria): boolean => t.categoria === CATEGORIA_ENCOMENDA;
export const ehProducao = (t: ComCategoria): boolean => !ehExpedicao(t) && !ehUnidade(t) && !ehEncomendaLoja(t);
/** Expedição, Unidades e Encomendas não têm "Em produção" nem produto/quantidade na tarefa. */
export const semEtapaProducao = (t: ComCategoria): boolean => !ehProducao(t);

export type PageTarefas = "listaview" | "expedicao" | "unidades" | "lojas-encomendas";

/** Tela onde a tarefa aparece (e cuja permissão vale para editá-la). */
export const pageDaTarefa = (t: ComCategoria): PageTarefas =>
  ehExpedicao(t) ? "expedicao" : ehUnidade(t) ? "unidades" : ehEncomendaLoja(t) ? "lojas-encomendas" : "listaview";

/** Categoria gravada numa tarefa criada a partir de uma tela. */
export const categoriaDaPage = (page: ScreenPage): string =>
  page === "expedicao" ? CATEGORIA_EXPEDICAO : page === "unidades" ? CATEGORIA_UNIDADE : page === "lojas-encomendas" ? CATEGORIA_ENCOMENDA : CATEGORIA_PRODUCAO;

/** Tela de lista de tarefas sem a etapa "Em produção"? */
export const pageSemProducao = (page: ScreenPage): boolean => page === "expedicao" || page === "unidades" || page === "lojas-encomendas";

/** Tarefas de uma tela (Produção, Expedição, Unidades ou Encomendas). */
export const tarefasDaPage = <T extends Pick<Task, "categoria">>(tasks: T[], page: ScreenPage): T[] => tasks.filter((t) => pageDaTarefa(t) === page);

// ── Encomendas da loja: Aguardando → Disponível na loja → Entregue → Validado ───────────────────────
// Usam os mesmos status do banco (verificar / em andamento / concluida / validada); só o nome muda.

/** Expedição e Unidades não têm a etapa do meio ("em andamento"); nas Encomendas da loja ela é o "Disponível na loja". */
export const semEtapaDoMeio = (t: ComCategoria): boolean => ehExpedicao(t) || ehUnidade(t);
export const pageSemEtapaDoMeio = (page: ScreenPage): boolean => page === "expedicao" || page === "unidades";

/** Nome do status nas Encomendas da loja. */
/** Status da encomenda na loja: Aguardando → Disponível na loja → Entregue. */
export const ROTULO_ENCOMENDA: Partial<Record<string, string>> = { verificar: "Aguardando", "em andamento": "Disponível na loja", concluida: "Entregue", validada: "Validado" };
export const rotuloEncomenda = (status: string, t: ComCategoria): string | undefined => (ehEncomendaLoja(t) ? ROTULO_ENCOMENDA[status] : undefined);

/**
 * Passou do momento da conferência (quando o realizado é registrado e o estoque entra na loja)?
 * Encomendas da loja: ao marcar Recebido (ou depois). Demais tarefas: ao concluir.
 */
export const passouDaConferencia = (t: ComCategoria, status?: string | null): boolean =>
  ehEncomendaLoja(t) ? status === "em andamento" || status === "concluida" || status === "validada" : status === "concluida" || status === "validada";

/** De onde veio a tarefa de Produção: Encomenda (CRM), Ordem de Serviço ou criada à mão. */
export type OrigemProducao = "encomenda" | "os" | "avulsa";
export const origemProducao = (t: { id: string; tipo?: string; pedidoId?: string }): OrigemProducao =>
  t.tipo === "Encomenda" || t.id.includes("-encp-") ? "encomenda" : t.pedidoId ? "os" : "avulsa";

// ── Filtros das listas (Produção, Expedição, Lojas) ──────────────────────────

/** Filtro de vencimento. "hoje" = vence hoje + atrasadas ainda não concluídas (abre assim). */
export type FiltroData = "hoje" | "amanha" | "semana" | "atrasadas" | "todas" | "dia";
export const FILTRO_DATA: { key: FiltroData; label: string }[] = [
  { key: "hoje", label: "Hoje + atrasadas" },
  { key: "amanha", label: "Amanhã" },
  { key: "semana", label: "Próximos 7 dias" },
  { key: "atrasadas", label: "Só atrasadas" },
  { key: "todas", label: "Todas as datas" },
  { key: "dia", label: "Escolher data" },
];

const diasAte = (venc: string, ref: Date): number | null => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(venc ?? "");
  if (!m) return null;
  const a = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])).getTime();
  const b = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate()).getTime();
  return Math.round((a - b) / 86400000);
};
const terminada = (t: Pick<Task, "status">) => t.status === "concluida" || t.status === "validada";

/** A tarefa passa no filtro de vencimento? `dia` = "dd/mm/aaaa" (filtro "dia"). */
export function passaFiltroData(t: Pick<Task, "venc" | "status">, f: FiltroData, dia?: string, agora = new Date()): boolean {
  if (f === "todas") return true;
  if (f === "dia") return !dia || t.venc === dia;
  const d = diasAte(t.venc, agora);
  if (d == null) return false;
  if (f === "hoje") return d === 0 || (d < 0 && !terminada(t));
  if (f === "amanha") return d === 1;
  if (f === "semana") return d >= 0 && d <= 6;
  return d < 0 && !terminada(t); // atrasadas
}

/**
 * Quem criou a tarefa: "sistema" (reposição, encomenda ou log automático) ou o id da pessoa.
 * As novas trazem o log "criou a tarefa"; nas antigas vale o autor do primeiro registro.
 */
export function criadorDaTarefa(t: Pick<Task, "id" | "pedidoId" | "comentarios" | "gestor">): string {
  if (t.pedidoId || /-enc[pl]-/.test(t.id)) return "sistema";
  const primeiro = (t.comentarios ?? [])[0];
  if (primeiro?.author === "sistema") return "sistema";
  return primeiro?.author || t.gestor || "";
}

/** Busca por nome da tarefa (sem acento e sem diferença de maiúsculas). */
export const normalizaBusca = (s: string) => (s || "").toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").trim();
