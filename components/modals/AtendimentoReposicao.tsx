"use client";

import { css } from "@/lib/css";
import { LOCAIS_ESTOQUE, corDoLocal } from "@/lib/estoque";
import { itemQtd } from "@/lib/pedido";
import { qtdDoEstoque } from "@/lib/necessidade";
import type { Pedido, Produto } from "@/lib/types";

/**
 * Reposição aberta → "Produção × estoque": por loja e produto, quanto foi pedido, quanto saiu do
 * estoque da Fábrica (sem tarefa de produção) e quanto foi mandado para a Produção.
 */
export default function AtendimentoReposicao({ pedido, produtos }: { pedido: Pedido; produtos: Produto[] }) {
  const nome = (id: string) => produtos.find((p) => p.id === id)?.nome ?? "Produto removido";
  const grupos = LOCAIS_ESTOQUE.map((l) => {
    const linhas = Object.keys(pedido.itens)
      .map((pid) => {
        const q = itemQtd(pedido.itens, pid, l.id);
        const est = Math.min(q, qtdDoEstoque(pedido, pid, l.id));
        return { pid, nome: nome(pid), pedido: q, estoque: est, producao: q - est };
      })
      .filter((x) => x.pedido > 0)
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt"));
    return { ...l, linhas };
  }).filter((g) => g.linhas.length);
  const tot = grupos.flatMap((g) => g.linhas).reduce((s, x) => ({ est: s.est + x.estoque, prod: s.prod + x.producao }), { est: 0, prod: 0 });
  const semConferencia = !pedido.doEstoque; // reposições criadas antes da conferência do estoque

  if (!grupos.length) return null;
  const selo = (x: { estoque: number; producao: number }) =>
    x.producao === 0
      ? { t: "✓ Do estoque", bg: "#E7F6EE", fg: "#1B7F4D" }
      : x.estoque === 0
        ? { t: "Produção", bg: "#FFF1E6", fg: "#C2410C" }
        : { t: "Parte do estoque", bg: "#FFF7E0", fg: "#9C7414" };

  return (
    <div style={css("margin-top:18px; padding-top:18px; border-top:1px solid #F0F1F4; display:flex; flex-direction:column; gap:12px;")}>
      <div className="m-wrap" style={css("display:flex; align-items:center; gap:10px;")}>
        <span style={css("font-size:14px; font-weight:800;")}>O que foi para a produção</span>
        <span style={css("font-size:12px; font-weight:700; color:#1B7F4D; background:#E7F6EE; padding:3px 9px; border-radius:999px;")}>{tot.est} un. do estoque</span>
        <span style={css("font-size:12px; font-weight:700; color:#C2410C; background:#FFF1E6; padding:3px 9px; border-radius:999px;")}>{tot.prod} un. para a produção</span>
      </div>
      {semConferencia && <div style={css("font-size:12px; color:#9398A6;")}>Esta reposição não usou estoque da Fábrica: tudo foi enviado para a produção.</div>}
      {grupos.map((g) => (
        <div key={g.id} style={css(`border:1px solid #ECEDF1; border-left:3px solid ${corDoLocal(g.id)}; border-radius:11px; overflow-x:auto;`)}>
          <div style={css("min-width:520px;")}>
          <div style={css("display:grid; grid-template-columns:minmax(0,1fr) 64px 86px 86px 128px; gap:8px; align-items:center; padding:8px 12px; background:#FAFAFB; border-bottom:1px solid #ECEDF1; font-size:10.5px; font-weight:700; letter-spacing:.4px; text-transform:uppercase; color:#9398A6;")}>
            <span style={css("font-size:13px; letter-spacing:0; text-transform:none; color:#1B1B28; font-weight:800;")}>{g.label}{g.id === "fabrica" ? " (repor a Fábrica)" : ""}</span>
            <span style={css("text-align:right;")}>Pedido</span>
            <span style={css("text-align:right;")}>Do estoque</span>
            <span style={css("text-align:right;")}>Produção</span>
            <span />
          </div>
          {g.linhas.map((x, i) => {
            const s = selo(x);
            return (
              <div key={x.pid} style={css(`display:grid; grid-template-columns:minmax(0,1fr) 64px 86px 86px 128px; gap:8px; align-items:center; padding:7px 12px; ${i ? "border-top:1px solid #F4F5F7;" : ""} font-size:13px;`)}>
                <span style={css("font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;")}>{x.nome}</span>
                <span style={css("text-align:right; font-weight:700; color:#5B6472; font-variant-numeric:tabular-nums;")}>{x.pedido}</span>
                <span style={css(`text-align:right; font-weight:800; font-variant-numeric:tabular-nums; color:${x.estoque ? "#1B7F4D" : "#C9CCD4"};`)}>{x.estoque || "—"}</span>
                <span style={css(`text-align:right; font-weight:800; font-variant-numeric:tabular-nums; color:${x.producao ? "#C2410C" : "#C9CCD4"};`)}>{x.producao || "—"}</span>
                <span style={css("text-align:right;")}><span style={css(`font-size:11.5px; font-weight:800; padding:2px 8px; border-radius:999px; background:${s.bg}; color:${s.fg}; white-space:nowrap;`)}>{s.t}</span></span>
              </div>
            );
          })}
          </div>
        </div>
      ))}
      <div style={css("font-size:11.5px; color:#9398A6; line-height:1.5;")}>“Do estoque”: já estava pronto na Fábrica, não gerou tarefa de produção e vai direto para a expedição. “Produção”: virou tarefa para a Produção fazer. A parte da própria Fábrica é sempre produzida.</div>
    </div>
  );
}
