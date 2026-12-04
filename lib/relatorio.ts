import type { Pedido, Produto, Task } from "./types";
import { CATEGORIAS_ESTOQUE, LOCAIS_ESTOQUE } from "./estoque";
import { itemQtd } from "./pedido";
import { linhasDaTarefa } from "./conferencia";
import { ehEncomendaLoja, ehExpedicao, ehProducao, ehUnidade, origemProducao } from "./tarefas";
import { qtdDoEstoque } from "./necessidade";

/**
 * Relatório da ordem de serviço: para cada produto × unidade, o que foi PEDIDO e o que cada
 * etapa registrou — produzido (produção), separado (expedição) e recebido (unidade).
 * `undefined` = etapa ainda sem registro; `null` = etapa não se aplica (parte da Fábrica não
 * passa por expedição/recebimento).
 */
export type LinhaRelatorio = {
  produtoId: string; produto: string; categoria: string; local: string; unidade: string;
  pedido: number; produzido?: number | null; separado?: number | null; recebido?: number | null;
  /** Parte atendida pelo estoque da Fábrica (não foi para a produção). */
  doEstoque?: number;
};
/** O que a Produção tinha que fazer na linha (pedido menos o que saiu do estoque). */
export const aProduzir = (l: { pedido: number; doEstoque?: number }) => Math.max(0, l.pedido - (l.doEstoque ?? 0));

const realizado = (tarefas: Task[], produtoId: string): number | undefined => {
  let achou = false, soma = 0;
  for (const t of tarefas) for (const l of linhasDaTarefa(t)) if (l.produtoId === produtoId) {
    if (l.feito == null) return undefined; // alguma linha sem registro → etapa incompleta
    achou = true; soma += l.feito;
  }
  return achou ? soma : undefined;
};

export function relatorioDaOrdem(pedido: Pedido, tasks: Task[], produtos: Produto[]): LinhaRelatorio[] {
  const da = tasks.filter((t) => t.pedidoId === pedido.id);
  const ordemCat = (c: string) => { const i = CATEGORIAS_ESTOQUE.findIndex((x) => x.v === c); return i < 0 ? 999 : i; };
  const out: LinhaRelatorio[] = [];
  for (const pid of Object.keys(pedido.itens)) {
    const p = produtos.find((x) => x.id === pid);
    for (const l of LOCAIS_ESTOQUE) {
      const q = itemQtd(pedido.itens, pid, l.id);
      if (q <= 0) continue;
      const fab = l.id === "fabrica";
      const doEstoque = Math.min(q, qtdDoEstoque(pedido, pid, l.id));
      out.push({
        produtoId: pid, produto: p?.nome ?? "Produto removido", categoria: p?.categoria ?? "", local: l.id, unidade: l.label, pedido: q, doEstoque: doEstoque || undefined,
        // Tudo saiu do estoque: a Produção não tinha nada a fazer nessa linha.
        produzido: doEstoque >= q ? null : realizado(da.filter((t) => ehProducao(t) && t.local === l.id), pid),
        separado: fab ? null : realizado(da.filter((t) => ehExpedicao(t) && t.local === l.id), pid),
        recebido: fab ? null : realizado(da.filter((t) => ehUnidade(t) && t.local === l.id), pid),
      });
    }
  }
  const ordemLocal = (id: string) => LOCAIS_ESTOQUE.findIndex((l) => l.id === id);
  return out.sort((a, b) => ordemLocal(a.local) - ordemLocal(b.local) || ordemCat(a.categoria) - ordemCat(b.categoria) || a.produto.localeCompare(b.produto, "pt"));
}

/**
 * Divergência de cada etapa contra o que ELA deveria entregar:
 *  - Produção  × pedido   (produzir a mais fica de sobra na Fábrica; a menos falta);
 *  - Expedição × pedido   (a expedição separa o pedido da loja, não o que sobrou da produção);
 *  - Recebimento × separado (a loja deve receber o que foi enviado; sem separado, × pedido).
 * Ex.: pedido 8, produzido 10, separado 8, recebido 8 → só "Produção +2".
 */
export function divergencias(l: LinhaRelatorio): { etapa: string; delta: number }[] {
  const out: { etapa: string; delta: number }[] = [];
  if (l.produzido != null && l.produzido !== aProduzir(l)) out.push({ etapa: "Produção", delta: l.produzido - aProduzir(l) });
  if (l.separado != null && l.separado !== l.pedido) out.push({ etapa: "Expedição", delta: l.separado - l.pedido });
  const enviado = l.separado ?? l.pedido;
  if (l.recebido != null && l.recebido !== enviado) out.push({ etapa: "Recebimento", delta: l.recebido - enviado });
  return out;
}

export const textoDivergencias = (l: LinhaRelatorio): string =>
  divergencias(l).map((d) => `${d.etapa} ${d.delta > 0 ? "+" : "−"}${Math.abs(d.delta)}`).join(" · ");

// ── Relatório da Produção (período × lojas × produtos) ──────────────────────

/** Soma de uma etapa em várias reposições: o registrado e quantas linhas ainda estão sem registro. */
export type SomaEtapa = { v: number; pend: number; n: number } | null; // null = não se aplica (Fábrica); n = linhas somadas
export type LinhaProducao = {
  produtoId: string; produto: string; categoria: string; local: string; unidade: string;
  pedido: number; doEstoque: number; produzido: SomaEtapa; separado: SomaEtapa; recebido: SomaEtapa; reposicoes: number;
  /** De onde vem a linha: reposição (Lista de Reposição) ou encomenda de cliente (não passa por expedição). */
  origem: "reposicao" | "encomenda";
};

/** O que entra no relatório: só reposições (padrão), reposições + encomendas ou só encomendas. */
export type OrigemRelatorio = "reposicao" | "ambos" | "encomenda";

/** "dd/mm/aaaa" → "aaaa-mm-dd" (vazio se inválida). */
export const isoDeBR = (s?: string) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s ?? ""); return m ? `${m[3]}-${m[2]}-${m[1]}` : ""; };

/**
 * Junta as reposições com ENTREGA no período (de/até em aaaa-mm-dd, inclusive) e soma, por loja ×
 * produto, o pedido e o que cada etapa registrou. `locais`/`produtoId` vazios = todos.
 */
export function relatorioProducao(x: { pedidos: Pedido[]; tasks: Task[]; produtos: Produto[]; de: string; ate: string; locais: string[]; produtoId: string; origem?: OrigemRelatorio }): { linhas: LinhaProducao[]; reposicoes: Pedido[]; encomendas: number } {
  const origem = x.origem ?? "reposicao";
  const reposicoes = origem === "encomenda" ? [] : x.pedidos.filter((p) => { const d = isoDeBR(p.entrega); return !!d && d >= x.de && d <= x.ate; });
  const mapa = new Map<string, LinhaProducao>();
  const somar = (a: SomaEtapa, v: number | null | undefined): SomaEtapa => (v === null ? a : { v: (a?.v ?? 0) + (v ?? 0), pend: (a?.pend ?? 0) + (v === undefined ? 1 : 0), n: (a?.n ?? 0) + 1 });
  for (const rp of reposicoes) {
    for (const l of relatorioDaOrdem(rp, x.tasks, x.produtos)) {
      if (x.locais.length && !x.locais.includes(l.local)) continue;
      if (x.produtoId && l.produtoId !== x.produtoId) continue;
      const k = `rep|${l.local}|${l.produtoId}`;
      const a = mapa.get(k) ?? { produtoId: l.produtoId, produto: l.produto, categoria: l.categoria, local: l.local, unidade: l.unidade, pedido: 0, doEstoque: 0, produzido: null, separado: null, recebido: null, reposicoes: 0, origem: "reposicao" as const };
      mapa.set(k, { ...a, pedido: a.pedido + l.pedido, doEstoque: a.doEstoque + (l.doEstoque ?? 0), produzido: somar(a.produzido, l.produzido), separado: somar(a.separado, l.separado), recebido: somar(a.recebido, l.recebido), reposicoes: a.reposicoes + 1 });
    }
  }
  // Encomendas de clientes: tarefa de Produção com VENCIMENTO no período (pedido × produzido) e a
  // Expedição (separado, nas encomendas novas) e a tarefa da loja (recebido).
  let encomendas = 0;
  if (origem !== "reposicao") {
    const prods = x.tasks.filter((t) => ehProducao(t) && origemProducao(t) === "encomenda" && (() => { const d = isoDeBR(t.venc); return !!d && d >= x.de && d <= x.ate; })());
    for (const t of prods) {
      const local = t.local ?? "";
      if (x.locais.length && !x.locais.includes(local)) continue;
      const pedidoId = /-encp-(.+)$/.exec(t.id)?.[1];
      const loja = pedidoId ? x.tasks.find((y) => ehEncomendaLoja(y) && y.id.endsWith(`-encl-${pedidoId}`)) : undefined;
      const exp = pedidoId ? x.tasks.find((y) => ehExpedicao(y) && y.id.endsWith(`-ence-${pedidoId}`)) : undefined;
      let conta = false;
      for (const l of linhasDaTarefa(t)) {
        if (x.produtoId && l.produtoId !== x.produtoId) continue;
        conta = true;
        const p = x.produtos.find((y) => y.id === l.produtoId);
        const rec = loja ? linhasDaTarefa(loja).filter((y) => y.produtoId === l.produtoId) : [];
        const recebido = !rec.length ? undefined : rec.some((y) => y.feito == null) ? undefined : rec.reduce((s, y) => s + (y.feito ?? 0), 0);
        const sep = exp ? linhasDaTarefa(exp).filter((y) => y.produtoId === l.produtoId) : [];
        const separado = !exp ? null : !sep.length ? undefined : sep.some((y) => y.feito == null) ? undefined : sep.reduce((s, y) => s + (y.feito ?? 0), 0);
        const k = `enc|${local}|${l.produtoId}`;
        const a = mapa.get(k) ?? { produtoId: l.produtoId, produto: p?.nome ?? "Produto removido", categoria: p?.categoria ?? "", local, unidade: LOCAIS_ESTOQUE.find((y) => y.id === local)?.label ?? local, pedido: 0, doEstoque: 0, produzido: null, separado: null, recebido: null, reposicoes: 0, origem: "encomenda" as const };
        mapa.set(k, { ...a, pedido: a.pedido + l.pedido, produzido: somar(a.produzido, l.feito ?? undefined), separado: somar(a.separado, separado), recebido: somar(a.recebido, recebido), reposicoes: a.reposicoes + 1 });
      }
      if (conta) encomendas++;
    }
  }
  const ordemCat = (c: string) => { const i = CATEGORIAS_ESTOQUE.findIndex((y) => y.v === c); return i < 0 ? 999 : i; };
  const ordemLocal = (id: string) => LOCAIS_ESTOQUE.findIndex((l) => l.id === id);
  const linhas = [...mapa.values()].sort((a, b) => ordemLocal(a.local) - ordemLocal(b.local) || (a.origem === b.origem ? 0 : a.origem === "reposicao" ? -1 : 1) || ordemCat(a.categoria) - ordemCat(b.categoria) || a.produto.localeCompare(b.produto, "pt"));
  return { linhas, reposicoes, encomendas };
}

/** Divergências da linha somada — só nas etapas já registradas por inteiro (sem pendência). */
export function divergenciasProducao(l: LinhaProducao): { etapa: string; delta: number }[] {
  const ok = (s: SomaEtapa) => s != null && s.pend === 0;
  const out: { etapa: string; delta: number }[] = [];
  if (ok(l.produzido) && l.produzido!.v !== aProduzir(l)) out.push({ etapa: "Produção", delta: l.produzido!.v - aProduzir(l) });
  if (ok(l.separado) && l.separado!.v !== l.pedido) out.push({ etapa: "Expedição", delta: l.separado!.v - l.pedido });
  const enviado = ok(l.separado) ? l.separado!.v : l.pedido;
  if (ok(l.recebido) && l.recebido!.v !== enviado) out.push({ etapa: "Recebimento", delta: l.recebido!.v - enviado });
  return out;
}
export const textoDivergenciasProducao = (l: LinhaProducao): string =>
  divergenciasProducao(l).map((d) => `${d.etapa} ${d.delta > 0 ? "+" : "−"}${Math.abs(d.delta)}`).join(" · ");
