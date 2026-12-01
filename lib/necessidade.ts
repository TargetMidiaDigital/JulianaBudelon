import type { Pedido, Produto, Task } from "./types";
import { LOCAIS_ESTOQUE } from "./estoque";
import { itemQtd } from "./pedido";
import { ehProducao, ehUnidade } from "./tarefas";

/**
 * Necessidade real de produção de uma reposição, descontando o estoque da Fábrica.
 *
 * As lojas recebem da Fábrica (o recebimento concluído tira da Fábrica e põe na loja). Então,
 * para cada produto, o que a Fábrica já tem DISPONÍVEL atende as lojas e só o que faltar vira
 * tarefa de produção. A parte pedida para a própria Fábrica (repor o estoque dela) é sempre
 * produzida.
 *
 * Disponível = estoque da Fábrica − o que as outras reposições em aberto ainda vão tirar de lá
 * (entregas às lojas ainda não recebidas) + o que essas mesmas reposições ainda vão produzir
 * para essas entregas (a produção pendente delas cobre a própria saída).
 */

export type DoEstoque = Record<string, Record<string, number>>; // { produtoId: { local: qtd atendida pelo estoque } }

const concluida = (t: Task) => t.status === "concluida" || t.status === "validada";
const lojas = LOCAIS_ESTOQUE.filter((l) => l.id !== "fabrica");

/** Estoque da Fábrica livre para uma reposição nova (nunca negativo). */
export function disponivelNaFabrica(produtoId: string, x: { produtos: Produto[]; pedidos: Pedido[]; tasks: Task[]; ignorar?: string }) {
  const estoque = x.produtos.find((p) => p.id === produtoId)?.quantidades?.fabrica ?? 0;
  let reservado = 0;
  for (const r of x.pedidos) {
    if (r.id === x.ignorar || r.status === "concluida" || r.status === "validada") continue;
    const ts = x.tasks.filter((t) => t.pedidoId === r.id);
    for (const l of lojas) {
      const q = itemQtd(r.itens, produtoId, l.id);
      if (q <= 0) continue;
      // Já recebido na loja: saiu da Fábrica, não está mais lá.
      if (ts.some((t) => ehUnidade(t) && t.local === l.id && concluida(t))) continue;
      // A produção dessa entrega que ainda não foi feita vai chegar à Fábrica e sair de novo.
      const pendente = ts.filter((t) => ehProducao(t) && t.local === l.id && t.produtoId === produtoId && !concluida(t)).reduce((s, t) => s + (t.quantidade ?? 0), 0);
      reservado += Math.max(0, q - pendente);
    }
  }
  return { estoque, reservado, disponivel: Math.max(0, estoque - reservado) };
}

export type PlanoProduto = {
  produtoId: string; nome: string;
  lojas: number; // unidades pedidas para as lojas
  fabrica: number; // unidades pedidas para a própria Fábrica (sempre produzidas)
  estoque: number; reservado: number; disponivel: number;
  doEstoque: number; // das lojas, quanto o estoque atende
  produzir: number; // o que vira tarefa de produção (lojas sem estoque + Fábrica)
};

/** Plano da reposição: por produto, quanto sai do estoque e quanto produzir; e o rateio por loja. */
export function planoDeProducao(itens: Pedido["itens"], x: { produtos: Produto[]; pedidos: Pedido[]; tasks: Task[] }): { produtos: PlanoProduto[]; doEstoque: DoEstoque } {
  const out: PlanoProduto[] = [];
  const doEstoque: DoEstoque = {};
  for (const pid of Object.keys(itens)) {
    const d = disponivelNaFabrica(pid, x);
    const fabrica = itemQtd(itens, pid, "fabrica");
    let livre = d.disponivel, usado = 0, totalLojas = 0;
    // O estoque atende as lojas na ordem do cadastro.
    for (const l of lojas) {
      const q = itemQtd(itens, pid, l.id);
      if (q <= 0) continue;
      totalLojas += q;
      const usa = Math.min(q, livre);
      if (usa > 0) { (doEstoque[pid] ??= {})[l.id] = usa; livre -= usa; usado += usa; }
    }
    out.push({
      produtoId: pid, nome: x.produtos.find((p) => p.id === pid)?.nome ?? "Produto removido",
      lojas: totalLojas, fabrica, estoque: d.estoque, reservado: d.reservado, disponivel: d.disponivel,
      doEstoque: usado, produzir: totalLojas - usado + fabrica,
    });
  }
  return { produtos: out, doEstoque };
}

/** Quanto do (produto, loja) já sai do estoque nesta reposição. */
export const qtdDoEstoque = (p: Pick<Pedido, "doEstoque">, produtoId: string, local: string) => Math.max(0, p.doEstoque?.[produtoId]?.[local] ?? 0);

/** Valida o que veio do banco/da tela. */
export function parseDoEstoque(v: unknown): DoEstoque | undefined {
  if (!v || typeof v !== "object") return undefined;
  const out: DoEstoque = {};
  for (const [pid, locs] of Object.entries(v as Record<string, unknown>)) {
    if (!locs || typeof locs !== "object") continue;
    for (const [loc, n] of Object.entries(locs as Record<string, unknown>)) {
      const q = Math.floor(Number(n));
      if (q > 0) (out[pid] ??= {})[loc] = q;
    }
  }
  return Object.keys(out).length ? out : undefined;
}
