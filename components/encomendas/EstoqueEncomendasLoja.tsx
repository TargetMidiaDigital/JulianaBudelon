"use client";

import { css } from "@/lib/css";
import { LOCAIS_ESTOQUE, corDoLocal, qtdEm } from "@/lib/estoque";
import { isoDia, itensDoPedido, localDaUnidade, useEncomendas } from "@/lib/encomendas";
import { useApp } from "../store";

/**
 * Lojas → Encomendas → "Estoque × encomendas": por loja e produto, o estoque da loja, o que já está
 * reservado para encomendas e quanto sobra para vender no balcão. A ideia é a loja ter sempre mais do
 * que vai ser retirado. Ex.: 5 em estoque e 3 encomendas prontas para retirar → 2 livres para venda.
 * Produto de encomenda sem item ligado no Estoque aparece com "—" (sem como medir a sobra).
 *
 * Encomenda "Pronto para retirada" já chegou da produção e ESTÁ no estoque da loja (reservada). As que
 * ainda não chegaram (confirmadas / em produção) entram no estoque quando a loja marca Recebido.
 */
type Linha = { estoqueId: string; nome: string; estoque: number | null; prontas: number; hoje: number; hojeAChegar: number; proximos: number };

export default function EstoqueEncomendasLoja({ loja }: { loja: string }) {
  const { produtos } = useApp();
  const { pedidos, produtoDe } = useEncomendas();
  const hoje = isoDia(new Date());
  const em7 = isoDia(new Date(Date.now() + 7 * 86400000));

  const porLoja = new Map<string, Map<string, Linha>>();
  for (const p of pedidos) {
    if (p.tipo !== "Retirada" || p.status === "Entregue" || p.status === "Verificar pagamento") continue;
    const local = localDaUnidade(p.unidadeId, LOCAIS_ESTOQUE);
    if (!local || (loja && local !== loja)) continue;
    const m = porLoja.get(local) ?? new Map<string, Linha>();
    for (const i of itensDoPedido(p)) {
      // Produto da encomenda ligado a um item do Estoque; sem ligação, aparece sem estoque (—).
      const eid = produtoDe(i.produtoId)?.produtoEstoqueId ?? null;
      const prod = eid ? produtos.find((x) => x.id === eid) : undefined;
      const k = eid ?? `enc:${i.produtoId}`;
      const l = m.get(k) ?? { estoqueId: k, nome: prod?.nome ?? i.produtoNome, estoque: prod ? qtdEm(prod.quantidades, local) : null, prontas: 0, hoje: 0, hojeAChegar: 0, proximos: 0 };
      const pronto = p.status === "Pronto para retirada";
      if (pronto) l.prontas += i.quantidade;
      if (p.data === hoje) { l.hoje += i.quantidade; if (!pronto) l.hojeAChegar += i.quantidade; }
      else if (p.data > hoje && p.data <= em7) l.proximos += i.quantidade;
      m.set(k, l);
    }
    porLoja.set(local, m);
  }
  const grupos = LOCAIS_ESTOQUE.filter((l) => porLoja.has(l.id)).map((l) => ({ ...l, linhas: [...porLoja.get(l.id)!.values()].sort((a, b) => b.hoje - a.hoje || a.nome.localeCompare(b.nome, "pt")) }));

  if (!grupos.length) {
    return <div style={css("padding:40px 16px; text-align:center; color:#9398A6; font-size:13.5px;")}>Nenhuma encomenda confirmada para retirada{loja ? " nesta loja" : ""}.</div>;
  }
  const GRID = "display:grid; grid-template-columns:minmax(150px,1.4fr) repeat(5, minmax(78px, 1fr)); gap:8px; align-items:center;";
  return (
    <div style={css("display:flex; flex-direction:column; gap:14px; margin-top:14px;")}>
      {grupos.map((g) => {
        const apertados = g.linhas.filter((l) => l.estoque != null && l.estoque - l.prontas <= 0).length;
        return (
          <div key={g.id} style={css(`border:1px solid #ECEDF1; border-left:3px solid ${corDoLocal(g.id)}; border-radius:12px; overflow-x:auto; background:#fff;`)}>
            <div style={css("min-width:640px;")}>
              <div style={css("display:flex; align-items:center; gap:10px; padding:11px 14px; border-bottom:1px solid #ECEDF1;")}>
                <span style={css("font-size:14.5px; font-weight:800;")}>{g.label}</span>
                {apertados > 0
                  ? <span style={css("font-size:12px; font-weight:800; color:#CC3338; background:#FDECEC; padding:2px 9px; border-radius:999px;")}>{apertados} produto{apertados === 1 ? "" : "s"} sem sobra para venda</span>
                  : <span style={css("font-size:12px; font-weight:800; color:#1B7F4D; background:#E7F6EE; padding:2px 9px; border-radius:999px;")}>Estoque cobre as encomendas</span>}
              </div>
              <div style={css(`${GRID} padding:8px 14px; background:#FAFAFB; border-bottom:1px solid #F0F1F4; font-size:10.5px; font-weight:700; letter-spacing:.4px; text-transform:uppercase; color:#9398A6;`)}>
                <span>Produto</span>
                <span style={css("text-align:right;")}>Estoque na loja</span>
                <span style={css("text-align:right;")} title="Já chegaram da produção e estão no estoque, esperando o cliente">Reservado (prontas)</span>
                <span style={css("text-align:right;")}>Livre p/ venda</span>
                <span style={css("text-align:right;")}>Retirar hoje</span>
                <span style={css("text-align:right;")}>Próx. 7 dias</span>
              </div>
              {g.linhas.map((l, i) => {
                const livre = l.estoque == null ? null : l.estoque - l.prontas;
                const cor = livre == null ? "#C9CCD4" : livre < 0 ? "#CC3338" : livre === 0 ? "#C25712" : "#1B7F4D";
                return (
                  <div key={l.estoqueId} style={css(`${GRID} padding:8px 14px; ${i ? "border-top:1px solid #F4F5F7;" : ""} font-size:13px; ${livre != null && livre <= 0 ? "background:#FFF8F8;" : ""}`)}>
                    <span style={css("font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;")}>{l.nome}</span>
                    <span style={css(`text-align:right; font-weight:700; font-variant-numeric:tabular-nums; color:${l.estoque == null ? "#C9CCD4" : "#1B1B28"};`)} title={l.estoque == null ? "Produto sem item ligado no Estoque (Encomendas → Produtos)" : undefined}>{l.estoque ?? "—"}</span>
                    <span style={css(`text-align:right; font-weight:700; font-variant-numeric:tabular-nums; color:${l.prontas ? "#7C3AED" : "#C9CCD4"};`)}>{l.prontas || "—"}</span>
                    <span style={css(`text-align:right; font-weight:800; font-variant-numeric:tabular-nums; color:${cor};`)}>{livre ?? "—"}</span>
                    <span style={css(`text-align:right; font-weight:700; font-variant-numeric:tabular-nums; color:${l.hoje ? "#1B1B28" : "#C9CCD4"};`)} title={l.hojeAChegar ? `${l.hojeAChegar} ainda não chegou da produção` : undefined}>
                      {l.hoje || "—"}{l.hojeAChegar > 0 && <span style={css("display:block; font-size:10.5px; font-weight:700; color:#C25712;")}>{l.hojeAChegar} a chegar</span>}
                    </span>
                    <span style={css(`text-align:right; font-weight:700; font-variant-numeric:tabular-nums; color:${l.proximos ? "#5B6472" : "#C9CCD4"};`)}>{l.proximos || "—"}</span>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      <div style={css("font-size:11.5px; color:#9398A6; line-height:1.55;")}>
        <b>Reservado</b>: encomendas que já chegaram da produção (Pronto para retirada); estão no estoque da loja e não podem ser vendidas no balcão.
        {" "}<b>Livre p/ venda</b> = estoque − reservado (vermelho: falta produto para as encomendas). <b>A chegar</b>: encomenda de hoje que ainda não foi recebida da produção (entra no estoque quando a loja marcar Recebido).
      </div>
    </div>
  );
}
