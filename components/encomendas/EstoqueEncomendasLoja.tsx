"use client";

import { css } from "@/lib/css";
import { LOCAIS_ESTOQUE, corDoLocal, qtdEm } from "@/lib/estoque";
import { isoDia, itensDoPedido, localDaUnidade, useEncomendas } from "@/lib/encomendas";
import { useApp } from "../store";

/**
 * Lojas → Encomendas → "Estoque × encomendas": por loja e produto, o estoque da loja, o que vai ser
 * retirado HOJE e o que sobra para vender no balcão (estoque − retirada de hoje). A ideia é a loja ter
 * sempre mais do que vai ser retirado. Ex.: 5 em estoque e 3 para retirar hoje → 2 livres para venda.
 * Produto de encomenda sem item ligado no Estoque aparece com "—" (sem como medir a sobra).
 */
type Linha = { estoqueId: string; nome: string; estoque: number | null; hoje: number; hojeAChegar: number };

export default function EstoqueEncomendasLoja({ loja }: { loja: string }) {
  const { produtos } = useApp();
  const { pedidos, produtoDe } = useEncomendas();
  const hoje = isoDia(new Date());

  const porLoja = new Map<string, Map<string, Linha>>();
  for (const p of pedidos) {
    if (p.tipo !== "Retirada" || p.status === "Entregue" || p.status === "Verificar pagamento" || p.data !== hoje) continue;
    const local = localDaUnidade(p.unidadeId, LOCAIS_ESTOQUE);
    if (!local || (loja && local !== loja)) continue;
    const m = porLoja.get(local) ?? new Map<string, Linha>();
    for (const i of itensDoPedido(p)) {
      // Produto da encomenda ligado a um item do Estoque; sem ligação, aparece sem estoque (—).
      const eid = produtoDe(i.produtoId)?.produtoEstoqueId ?? null;
      const prod = eid ? produtos.find((x) => x.id === eid) : undefined;
      const k = eid ?? `enc:${i.produtoId}`;
      const l = m.get(k) ?? { estoqueId: k, nome: prod?.nome ?? i.produtoNome, estoque: prod ? qtdEm(prod.quantidades, local) : null, hoje: 0, hojeAChegar: 0 };
      l.hoje += i.quantidade;
      if (p.status !== "Pronto para retirada") l.hojeAChegar += i.quantidade; // ainda não veio da produção
      m.set(k, l);
    }
    porLoja.set(local, m);
  }
  // Só o que sai HOJE: estoque na loja × retirada de hoje → o que sobra para vender no balcão.
  const grupos = LOCAIS_ESTOQUE.filter((l) => porLoja.has(l.id))
    .map((l) => ({ ...l, linhas: [...porLoja.get(l.id)!.values()].filter((x) => x.hoje > 0).sort((a, b) => b.hoje - a.hoje || a.nome.localeCompare(b.nome, "pt")) }))
    .filter((g) => g.linhas.length);

  if (!grupos.length) {
    return <div style={css("padding:40px 16px; text-align:center; color:#9398A6; font-size:13.5px;")}>Nenhuma encomenda para retirar hoje{loja ? " nesta loja" : ""}.</div>;
  }
  const GRID = "display:grid; grid-template-columns:minmax(150px,1.6fr) repeat(3, minmax(90px, 1fr)); gap:8px; align-items:center;";
  return (
    <div style={css("display:flex; flex-direction:column; gap:14px; margin-top:14px;")}>
      {grupos.map((g) => {
        const apertados = g.linhas.filter((l) => l.estoque != null && l.estoque - l.hoje <= 0).length;
        return (
          <div key={g.id} style={css(`border:1px solid #ECEDF1; border-left:3px solid ${corDoLocal(g.id)}; border-radius:12px; overflow-x:auto; background:#fff;`)}>
            <div style={css("min-width:460px;")}>
              <div style={css("display:flex; align-items:center; gap:10px; padding:11px 14px; border-bottom:1px solid #ECEDF1;")}>
                <span style={css("font-size:14.5px; font-weight:800;")}>{g.label}</span>
                {apertados > 0
                  ? <span style={css("font-size:12px; font-weight:800; color:#CC3338; background:#FDECEC; padding:2px 9px; border-radius:999px;")}>{apertados} produto{apertados === 1 ? "" : "s"} sem sobra para venda</span>
                  : <span style={css("font-size:12px; font-weight:800; color:#1B7F4D; background:#E7F6EE; padding:2px 9px; border-radius:999px;")}>Estoque cobre as retiradas de hoje</span>}
              </div>
              <div style={css(`${GRID} padding:8px 14px; background:#FAFAFB; border-bottom:1px solid #F0F1F4; font-size:10.5px; font-weight:700; letter-spacing:.4px; text-transform:uppercase; color:#9398A6;`)}>
                <span>Produto</span>
                <span style={css("text-align:right;")}>Estoque na loja</span>
                <span style={css("text-align:right;")}>Retirada hoje</span>
                <span style={css("text-align:right;")}>Livre p/ venda</span>
              </div>
              {g.linhas.map((l, i) => {
                const livre = l.estoque == null ? null : l.estoque - l.hoje;
                const cor = livre == null ? "#C9CCD4" : livre < 0 ? "#CC3338" : livre === 0 ? "#C25712" : "#1B7F4D";
                return (
                  <div key={l.estoqueId} style={css(`${GRID} padding:8px 14px; ${i ? "border-top:1px solid #F4F5F7;" : ""} font-size:13px; ${livre != null && livre <= 0 ? "background:#FFF8F8;" : ""}`)}>
                    <span style={css("font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;")}>{l.nome}</span>
                    <span style={css(`text-align:right; font-weight:700; font-variant-numeric:tabular-nums; color:${l.estoque == null ? "#C9CCD4" : "#1B1B28"};`)} title={l.estoque == null ? "Produto sem item ligado no Estoque (Encomendas → Produtos)" : undefined}>{l.estoque ?? "—"}</span>
                    <span style={css("text-align:right; font-weight:700; font-variant-numeric:tabular-nums; color:#1B1B28;")} title={l.hojeAChegar ? `${l.hojeAChegar} ainda não chegou da produção` : undefined}>
                      {l.hoje}{l.hojeAChegar > 0 && <span style={css("display:block; font-size:10.5px; font-weight:700; color:#C25712;")}>{l.hojeAChegar} a chegar</span>}
                    </span>
                    <span style={css(`text-align:right; font-weight:800; font-variant-numeric:tabular-nums; color:${cor};`)}>{livre ?? "—"}</span>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      <div style={css("font-size:11.5px; color:#9398A6; line-height:1.55;")}>
        <b>Livre p/ venda</b> = estoque na loja − retirada de hoje (vermelho: não sobra para vender no balcão). <b>A chegar</b>: encomenda de hoje que ainda não veio da produção.
      </div>
    </div>
  );
}
