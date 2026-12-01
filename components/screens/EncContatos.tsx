"use client";

import { useMemo, useState } from "react";
import { css } from "@/lib/css";
import { brl, foneBR, normalizePhone } from "@/lib/format";
import {
  PEDIDO_STATUS, corPedido, dataBR, itensDoPedido, linkWhatsapp, numeroPedido, resumoItens, useEncomendas,
  type PedidoEncomenda, type PedidoStatus,
} from "@/lib/encomendas";
import { Svg } from "../ui/Svg";
import Hoverable from "../ui/Hoverable";
import LeadDetail from "../encomendas/LeadDetail";
import { LinkWhatsapp } from "../ui/BotaoWhatsapp";
import { useApp } from "../store";
import { useIsMobile } from "@/lib/useIsMobile";

/**
 * Encomendas → Vendas (página "encomendas-contatos"): uma linha por pedido, com o cliente, o que
 * comprou, quanto e quando entrega. Clicar abre o cliente (todos os pedidos dele) no pedido clicado.
 */
type Col = "data" | "status" | "nome" | "produtos" | "qtd" | "entrega" | "valor" | "pedidos";
const COLS: { id: Col; label: string; dir: 1 | -1 }[] = [
  { id: "data", label: "Data", dir: -1 }, { id: "status", label: "Status", dir: 1 }, { id: "nome", label: "Cliente", dir: 1 },
  { id: "produtos", label: "Produtos", dir: 1 }, { id: "qtd", label: "Qtd.", dir: -1 }, { id: "entrega", label: "Entrega", dir: 1 },
  { id: "valor", label: "Valor", dir: -1 }, { id: "pedidos", label: "Pedidos", dir: -1 },
];
// Data · Status · Cliente · Telefone · Produtos · Qtd · Entrega · Valor · Pedidos
const GRID = "92px 168px minmax(150px,1fr) 160px minmax(200px,1.4fr) 56px 150px 100px 72px";

type Periodo = "tudo" | "hoje" | "7" | "30" | "mes";
const PERIODOS: { v: Periodo; label: string }[] = [
  { v: "tudo", label: "Tudo" }, { v: "hoje", label: "Hoje" }, { v: "7", label: "7 dias" }, { v: "30", label: "30 dias" }, { v: "mes", label: "Este mês" },
];

const diaSP = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }); // AAAA-MM-DD
const horaBR = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const pago = (p: PedidoEncomenda) => p.status !== "Verificar pagamento";
const unidades = (p: PedidoEncomenda) => itensDoPedido(p).reduce((s, i) => s + i.quantidade, 0);

export default function EncContatos() {
  const { canEditPage, workspace } = useApp();
  const { leads, pedidos } = useEncomendas();
  const [busca, setBusca] = useState("");
  const [status, setStatus] = useState<PedidoStatus | "todos">("todos");
  const [periodo, setPeriodo] = useState<Periodo>("tudo");
  const [sort, setSort] = useState<{ col: Col; dir: 1 | -1 }>({ col: "data", dir: -1 });
  const [aberto, setAberto] = useState<{ lead: string; pedido: string } | null>(null);
  const mobile = useIsMobile();

  const leadDe = useMemo(() => new Map(leads.map((l) => [l.id, l])), [leads]);
  const pedidosDoCliente = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of pedidos) m.set(p.leadId, (m.get(p.leadId) ?? 0) + 1);
    return m;
  }, [pedidos]);

  // Período pela data em que o pedido foi feito (fuso de São Paulo).
  const hoje = diaSP(new Date());
  const desde = (dias: number) => { const d = new Date(); d.setDate(d.getDate() - (dias - 1)); return diaSP(d); };
  const noPeriodo = (p: PedidoEncomenda) => {
    const dia = diaSP(new Date(p.criadoEm));
    if (periodo === "hoje") return dia === hoje;
    if (periodo === "7") return dia >= desde(7);
    if (periodo === "30") return dia >= desde(30);
    if (periodo === "mes") return dia.slice(0, 7) === hoje.slice(0, 7);
    return true;
  };
  const q = busca.trim().toLowerCase(), dig = normalizePhone(busca);
  const doPeriodo = pedidos.filter(noPeriodo).filter((p) => {
    if (!q) return true;
    const l = leadDe.get(p.leadId);
    return (l?.nome ?? "").toLowerCase().includes(q) || (dig.length >= 3 && (l?.numero ?? "").includes(dig))
      || numeroPedido(p.id).toLowerCase().includes(q) || itensDoPedido(p).some((i) => i.produtoNome.toLowerCase().includes(q));
  });
  const linhas = doPeriodo
    .filter((p) => status === "todos" || p.status === status)
    .sort((a, b) => {
      const v = (p: PedidoEncomenda): string | number => ({
        data: p.criadoEm, status: String(PEDIDO_STATUS.findIndex((s) => s.key === p.status)), nome: leadDe.get(p.leadId)?.nome ?? "",
        produtos: resumoItens(itensDoPedido(p)), qtd: unidades(p), entrega: `${p.data} ${p.hora}`, valor: p.total, pedidos: pedidosDoCliente.get(p.leadId) ?? 0,
      })[sort.col];
      const x = v(a), y = v(b);
      return (typeof x === "number" ? x - (y as number) : String(x).localeCompare(String(y), "pt", { sensitivity: "base" })) * sort.dir;
    });
  const ordenar = (col: Col) => setSort((s) => (s.col === col ? { col, dir: s.dir === 1 ? -1 : 1 } : { col, dir: COLS.find((c) => c.id === col)!.dir }));

  // Números do período (e da busca): o status escolhido só filtra a tabela.
  const pagos = doPeriodo.filter(pago);
  const faturamento = pagos.reduce((s, p) => s + p.total, 0);
  const aguardando = doPeriodo.filter((p) => !pago(p));
  const aEntregar = pagos.filter((p) => p.status !== "Entregue");
  const kpis = [
    { t: "Faturamento", v: brl(faturamento), s: `${pagos.length} venda${pagos.length === 1 ? "" : "s"} com pagamento confirmado` },
    { t: "Ticket médio", v: brl(pagos.length ? faturamento / pagos.length : 0), s: "por venda confirmada" },
    { t: "Produtos vendidos", v: String(pagos.reduce((s, p) => s + unidades(p), 0)), s: `${new Set(pagos.map((p) => p.leadId)).size} cliente${new Set(pagos.map((p) => p.leadId)).size === 1 ? "" : "s"}` },
    { t: "A entregar", v: String(aEntregar.length), s: brl(aEntregar.reduce((s, p) => s + p.total, 0)) },
    { t: "Aguardando pagamento", v: String(aguardando.length), s: brl(aguardando.reduce((s, p) => s + p.total, 0)) },
  ];
  const contagem = (s: PedidoStatus | "todos") => (s === "todos" ? doPeriodo.length : doPeriodo.filter((p) => p.status === s).length);

  const wpp = (p: PedidoEncomenda) => {
    const l = leadDe.get(p.leadId);
    const nome = l?.nome?.trim().split(/\s+/)[0];
    const msg = `Oi${nome ? `, ${nome}` : ""}, tudo bem? Aqui é da ${workspace.nome || "Ju Budelon"}, sobre o seu pedido #${numeroPedido(p.id)}.`;
    return { href: l ? linkWhatsapp(l.numero, msg) : "", msg, para: l?.nome || foneBR(l?.numero ?? "") };
  };
  const Pilula = ({ s }: { s: string }) => (
    <span style={css(`display:inline-flex; align-items:center; gap:6px; font-size:11.5px; font-weight:700; padding:3px 9px; border-radius:999px; background:${corPedido(s)}1A; color:${corPedido(s)}; white-space:nowrap;`)}>
      <span style={css(`width:7px; height:7px; border-radius:50%; background:${corPedido(s)};`)} />{s}
    </span>
  );
  const chip = (ativo: boolean) => css(`flex:none; border:1px solid ${ativo ? "#955C6B" : "#E2E3E9"}; background:${ativo ? "#FDF1F4" : "#fff"}; color:${ativo ? "#955C6B" : "#5B6472"}; border-radius:999px; padding:6px 11px; font-size:12.5px; font-weight:700; cursor:pointer; white-space:nowrap;`);
  const vazio = <div style={css("padding:26px 16px; text-align:center; color:#B6BAC4; font-size:13px;")}>Nenhuma venda encontrada.</div>;

  return (
    <div style={css("height:100%; display:flex; flex-direction:column;")}>
      <div className="m-pad m-wrap" style={css("display:flex; align-items:center; gap:16px; padding:24px 30px 14px; flex:none;")}>
        <div style={{ flex: 1 }}>
          <h1 style={css("margin:0 0 3px; font-size:22px; font-weight:800; letter-spacing:-0.4px;")}>Vendas</h1>
          <p style={css("margin:0; color:#7A8090; font-size:13.5px;")}>{linhas.length} venda{linhas.length === 1 ? "" : "s"} · clique numa venda para ver o cliente e todos os pedidos dele</p>
        </div>
        <div style={css("position:relative; width:300px; max-width:100%;")}>
          <Svg size={15} stroke="#9398A6" style={css("position:absolute; left:11px; top:50%; transform:translateY(-50%);")}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></Svg>
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente, telefone, produto ou nº…" style={css("width:100%; box-sizing:border-box; border:1px solid #E2E3E9; border-radius:10px; padding:9px 12px 9px 33px; font-size:13px; outline:none; background:#fff;")} />
        </div>
      </div>

      <div className="m-pad" style={css("flex:1; min-height:0; overflow-y:auto; padding:0 30px 24px; display:flex; flex-direction:column; gap:14px;")}>
        <div style={css("display:flex; gap:6px; flex-wrap:wrap; align-items:center;")}>
          <span style={css("font-size:12px; font-weight:700; color:#9398A6; margin-right:2px;")}>Período</span>
          {PERIODOS.map((x) => <button key={x.v} onClick={() => setPeriodo(x.v)} style={chip(periodo === x.v)}>{x.label}</button>)}
        </div>

        <div className="m-grid-2" style={css("display:grid; grid-template-columns:repeat(5, minmax(0,1fr)); gap:12px; flex:none;")}>
          {kpis.map((k, i) => (
            <div key={k.t} style={css(`background:#fff; border:1px solid ${i === 0 ? "#E9CFD6" : "#ECEDF1"}; border-radius:12px; padding:14px 16px;`)}>
              <div style={css("font-size:12.5px; font-weight:700; color:#7A8090;")}>{k.t}</div>
              <div style={css(`font-size:22px; font-weight:800; margin-top:4px; font-variant-numeric:tabular-nums; color:${i === 0 ? "#955C6B" : "#1B1B28"};`)}>{k.v}</div>
              <div style={css("font-size:11.5px; color:#9398A6; margin-top:2px;")}>{k.s}</div>
            </div>
          ))}
        </div>

        <div style={css("display:flex; gap:6px; overflow-x:auto; scrollbar-width:none; flex:none;")}>
          {(["todos", ...PEDIDO_STATUS.map((s) => s.key)] as (PedidoStatus | "todos")[]).map((s) => (
            <button key={s} onClick={() => setStatus(s)} style={chip(status === s)}>
              {s === "todos" ? "Todas" : s} <span style={css("opacity:.6; margin-left:2px;")}>{contagem(s)}</span>
            </button>
          ))}
        </div>

        {/* Celular: cartões, com a ordenação num seletor. */}
        {mobile && (
          <div style={css("display:flex; flex-direction:column; gap:10px;")}>
            <div style={css("display:flex; gap:6px; overflow-x:auto; scrollbar-width:none;")}>
              {COLS.filter((c) => c.id !== "produtos").map((c) => (
                <button key={c.id} onClick={() => ordenar(c.id)} style={chip(sort.col === c.id)}>{c.label}{sort.col === c.id ? (sort.dir === 1 ? " ↑" : " ↓") : ""}</button>
              ))}
            </div>
            {linhas.map((p) => {
              const l = leadDe.get(p.leadId), w = wpp(p);
              return (
                <Hoverable key={p.id} onClick={() => setAberto({ lead: p.leadId, pedido: p.id })} s={css(`display:flex; gap:10px; background:#fff; border:1px solid #ECEDF1; border-left:4px solid ${corPedido(p.status)}; border-radius:12px; padding:12px 13px; cursor:pointer;`)}>
                  <div style={css("flex:1; min-width:0;")}>
                    <div style={css("display:flex; align-items:center; gap:8px; justify-content:space-between;")}>
                      <span style={css("font-size:14px; font-weight:800; color:#1B1B28;")}>{l?.nome || "Sem nome"}</span>
                      <span style={css("font-size:14px; font-weight:800;")}>{brl(p.total)}</span>
                    </div>
                    <div style={css("font-size:12.5px; color:#3A3F4C; margin-top:4px; font-weight:600;")}>{resumoItens(itensDoPedido(p))}</div>
                    <div style={css("display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin-top:6px;")}>
                      <Pilula s={p.status} />
                      <span style={css("font-size:11.5px; color:#7A8090;")}>{p.tipo} {dataBR(p.data)} às {p.hora} · {pedidosDoCliente.get(p.leadId) ?? 0} pedido{(pedidosDoCliente.get(p.leadId) ?? 0) === 1 ? "" : "s"}</span>
                    </div>
                    <div style={css("font-size:11.5px; color:#9398A6; margin-top:4px;")}>Pedido em {dataBR(p.criadoEm)} · {foneBR(l?.numero ?? "")}</div>
                  </div>
                  {w.href && <LinkWhatsapp href={w.href} mensagem={w.msg} para={w.para} size={38} />}
                </Hoverable>
              );
            })}
            {linhas.length === 0 && vazio}
          </div>
        )}

        {!mobile && <div style={css("border:1px solid #ECEDF1; border-radius:12px; background:#fff; overflow-x:auto; flex:none;")}>
          <div style={css("min-width:1180px;")}>
            <div style={css(`display:grid; grid-template-columns:${GRID}; gap:12px; padding:11px 16px; background:#F4F5F7; border-bottom:1px solid #ECEDF1; font-size:11px; font-weight:700; color:#9398A6; letter-spacing:.4px; text-transform:uppercase;`)}>
              {COLS.slice(0, 3).map((c) => <Cab key={c.id} c={c} sort={sort} ordenar={ordenar} />)}
              <span>Telefone</span>
              {COLS.slice(3).map((c) => <Cab key={c.id} c={c} sort={sort} ordenar={ordenar} dir={c.id === "valor" || c.id === "qtd" || c.id === "pedidos" ? "right" : undefined} />)}
            </div>
            {linhas.map((p) => {
              const l = leadDe.get(p.leadId), w = wpp(p), itens = itensDoPedido(p);
              return (
                <Hoverable key={p.id} onClick={() => setAberto({ lead: p.leadId, pedido: p.id })} s={css(`display:grid; grid-template-columns:${GRID}; gap:12px; padding:10px 16px; border-bottom:1px solid #F4F5F7; align-items:center; cursor:pointer; font-size:13px; color:#3A3F4C;`)} hover="background:#FAFAFB">
                  <span style={css("color:#7A8090; line-height:1.3;")}>{dataBR(p.criadoEm)}<span style={css("display:block; font-size:11px; color:#B0B4BF;")}>{horaBR(p.criadoEm)}</span></span>
                  <span><Pilula s={p.status} /></span>
                  <span style={css("min-width:0; line-height:1.3;")}>
                    <span style={css("display:block; font-weight:700; color:#1B1B28; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;")}>{l?.nome || "Sem nome"}</span>
                    <span style={css("font-size:11px; color:#B0B4BF;")}>#{numeroPedido(p.id)}</span>
                  </span>
                  <span style={css("display:flex; align-items:center; gap:7px; font-variant-numeric:tabular-nums; white-space:nowrap;")}>
                    {w.href && <LinkWhatsapp href={w.href} mensagem={w.msg} para={w.para} size={26} />}{foneBR(l?.numero ?? "")}
                  </span>
                  <span title={resumoItens(itens)} style={css("min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;")}>{resumoItens(itens)}</span>
                  <span style={css("text-align:right; font-weight:700; font-variant-numeric:tabular-nums;")}>{unidades(p)}</span>
                  <span style={css("line-height:1.3; white-space:nowrap; min-width:0;")}>{dataBR(p.data)} às {p.hora}<span style={css("display:block; font-size:11px; color:#9398A6; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;")}>{p.tipo === "Retirada" ? `Retirada · ${p.unidadeNome ?? "—"}` : "Entrega"}</span></span>
                  <span style={css("text-align:right; font-weight:800; color:#1B1B28; font-variant-numeric:tabular-nums;")}>{brl(p.total)}</span>
                  <span style={css("text-align:right; font-weight:700; font-variant-numeric:tabular-nums;")}>{pedidosDoCliente.get(p.leadId) ?? 0}</span>
                </Hoverable>
              );
            })}
            {linhas.length === 0 && vazio}
          </div>
        </div>}
      </div>

      {aberto && <LeadDetail leadId={aberto.lead} pedidoAberto={aberto.pedido} canEdit={canEditPage("encomendas-contatos")} onClose={() => setAberto(null)} />}
    </div>
  );
}

function Cab({ c, sort, ordenar, dir }: { c: { id: Col; label: string }; sort: { col: Col; dir: 1 | -1 }; ordenar: (c: Col) => void; dir?: "right" }) {
  return (
    <Hoverable onClick={() => ordenar(c.id)} s={css(`display:flex; align-items:center; gap:4px; cursor:pointer; user-select:none; ${dir === "right" ? "justify-content:flex-end;" : ""}`)} hover="color:#5B6472">
      {c.label}<span style={css("color:#955C6B; font-weight:800;")}>{sort.col === c.id ? (sort.dir === 1 ? "↑" : "↓") : ""}</span>
    </Hoverable>
  );
}
