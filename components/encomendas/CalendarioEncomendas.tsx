"use client";

import { useMemo, useState } from "react";
import { css } from "@/lib/css";
import { PEDIDO_STATUS, corPedido, itensDoPedido, resumoItensCurto, type Lead, type PedidoEncomenda } from "@/lib/encomendas";
import { brl } from "@/lib/format";
import { useIsMobile } from "@/lib/useIsMobile";
import Hoverable from "../ui/Hoverable";

/**
 * Encomendas → Calendário (como a agenda de postagens do sistema da Target): mês ou semana,
 * cada encomenda no dia/horário da retirada (ou entrega), com a cor do status. Clicar abre o pedido.
 */

type Vista = "mes" | "semana";
const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const DIAS_LONGO = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const pad = (n: number) => String(n).padStart(2, "0");
const chave = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dataBr = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
const inicioDia = (d: Date) => { const n = new Date(d); n.setHours(0, 0, 0, 0); return n; };
const somaDias = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

export default function CalendarioEncomendas({ pedidos, leadDe, onAbrir }: { pedidos: PedidoEncomenda[]; leadDe: (id: string) => Lead | undefined; onAbrir: (p: PedidoEncomenda) => void }) {
  const mobile = useIsMobile();
  const [vista, setVista] = useState<Vista>(() => (typeof window !== "undefined" && window.innerWidth < 760 ? "semana" : "mes"));
  const [ref, setRef] = useState(() => inicioDia(new Date()));
  const [loja, setLoja] = useState("");
  const [verEntregues, setVerEntregues] = useState(true);
  const [diaAberto, setDiaAberto] = useState<string | null>(null);
  const hoje = inicioDia(new Date());

  const lojas = useMemo(() => [...new Set(pedidos.filter((p) => p.tipo === "Retirada" && p.unidadeNome).map((p) => p.unidadeNome!))].sort((a, b) => a.localeCompare(b, "pt")), [pedidos]);
  const filtrados = pedidos.filter((p) => (!loja || p.unidadeNome === loja) && (verEntregues || p.status !== "Entregue"));

  const porDia = useMemo(() => {
    const m = new Map<string, PedidoEncomenda[]>();
    for (const p of filtrados) {
      if (!p.data) continue;
      const arr = m.get(p.data) ?? [];
      arr.push(p);
      m.set(p.data, arr);
    }
    m.forEach((arr) => arr.sort((a, b) => (a.hora ?? "").localeCompare(b.hora ?? "")));
    return m;
  }, [filtrados]);

  const dias = useMemo(() => {
    if (vista === "semana") { const ini = somaDias(ref, -ref.getDay()); return Array.from({ length: 7 }, (_, i) => somaDias(ini, i)); }
    const primeiro = new Date(ref.getFullYear(), ref.getMonth(), 1);
    const ultimo = new Date(ref.getFullYear(), ref.getMonth() + 1, 0);
    const ini = somaDias(primeiro, -primeiro.getDay());
    const total = Math.ceil((primeiro.getDay() + ultimo.getDate()) / 7) * 7;
    return Array.from({ length: total }, (_, i) => somaDias(ini, i));
  }, [vista, ref]);

  const navegar = (n: number) => setRef((r) => (vista === "mes" ? new Date(r.getFullYear(), r.getMonth() + n, 1) : somaDias(r, 7 * n)));
  const titulo = vista === "mes" ? `${MESES[ref.getMonth()]} de ${ref.getFullYear()}` : `${dataBr(dias[0])} – ${dataBr(dias[6])} de ${dias[6].getFullYear()}`;
  const doPeriodo = dias.reduce((s, d) => s + (porDia.get(chave(d))?.length ?? 0), 0);

  const nome = (p: PedidoEncomenda) => leadDe(p.leadId)?.nome || "Cliente";
  const evento = (p: PedidoEncomenda, compacto: boolean) => {
    const cor = corPedido(p.status);
    const entregue = p.status === "Entregue";
    return (
      <Hoverable key={p.id} onClick={() => onAbrir(p)} title={`${p.hora} · ${nome(p)} · ${resumoItensCurto(itensDoPedido(p))} · ${p.status}`}
        s={css(`display:flex; align-items:center; gap:5px; min-width:0; cursor:pointer; border-radius:6px; padding:${compacto ? "2px 5px" : "3px 6px"}; background:${cor}1F; border-left:3px solid ${cor}; opacity:${entregue ? 0.55 : 1};`)}
        hover={`background:${cor}33`}>
        <span style={css("font-size:11px; font-weight:800; color:#1B1B28; font-variant-numeric:tabular-nums; flex:none;")}>{p.hora}</span>
        <span style={css(`font-size:11.5px; font-weight:600; color:#3A3F4C; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; ${entregue ? "text-decoration:line-through;" : ""}`)}>{nome(p)}</span>
      </Hoverable>
    );
  };
  const cartao = (p: PedidoEncomenda) => {
    const cor = corPedido(p.status);
    return (
      <Hoverable key={p.id} onClick={() => onAbrir(p)} s={css(`display:flex; flex-direction:column; gap:3px; cursor:pointer; background:#fff; border:1px solid #ECEDF1; border-left:3px solid ${cor}; border-radius:9px; padding:7px 9px; opacity:${p.status === "Entregue" ? 0.6 : 1};`)} hover="box-shadow:0 2px 8px rgba(16,24,40,.08)">
        <div style={css("display:flex; align-items:center; gap:6px;")}>
          <span style={css("font-size:12px; font-weight:800; font-variant-numeric:tabular-nums;")}>{p.hora}</span>
          <span style={css("font-size:12.5px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1;")}>{nome(p)}</span>
        </div>
        <span style={css("font-size:11.5px; color:#5B6472; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;")}>{resumoItensCurto(itensDoPedido(p))}</span>
        <span style={css("display:flex; align-items:center; gap:5px; font-size:11px; color:#7A8090; font-weight:600;")}>
          <span style={css(`width:7px; height:7px; border-radius:50%; background:${cor};`)} />{p.status}{p.tipo === "Retirada" && p.unidadeNome ? ` · ${p.unidadeNome}` : p.tipo === "Entrega" ? " · Entrega" : ""}
        </span>
      </Hoverable>
    );
  };

  const navBtn = "width:32px; height:32px; border:1px solid #E2E3E9; background:#fff; border-radius:9px; cursor:pointer; color:#3A3F4C; display:flex; align-items:center; justify-content:center; font-size:17px; font-weight:700;";
  const tabBtn = (on: boolean) => `border:none; cursor:pointer; font-size:12.5px; font-weight:700; padding:6px 13px; border-radius:7px; background:${on ? "#fff" : "transparent"}; color:${on ? "#1B1B28" : "#5B6472"}; box-shadow:${on ? "0 1px 2px rgba(16,24,40,.10)" : "none"};`;
  const doDiaAberto = diaAberto ? porDia.get(diaAberto) ?? [] : [];

  return (
    <div style={css("flex:1; min-height:0; display:flex; flex-direction:column; gap:10px;")}>
      <div style={css("display:flex; align-items:center; gap:8px; flex-wrap:wrap; flex:none;")}>
        <button onClick={() => navegar(-1)} title="Anterior" aria-label="Anterior" style={css(navBtn)}>‹</button>
        <button onClick={() => navegar(1)} title="Próximo" aria-label="Próximo" style={css(navBtn)}>›</button>
        <button onClick={() => setRef(inicioDia(new Date()))} style={css("height:32px; border:1px solid #E2E3E9; background:#fff; border-radius:9px; cursor:pointer; color:#3A3F4C; font-size:12.5px; font-weight:700; padding:0 12px;")}>Hoje</button>
        <span style={css("font-size:16px; font-weight:800; text-transform:capitalize; margin-left:4px;")}>{titulo}</span>
        <span style={css("font-size:12.5px; color:#7A8090; font-weight:600;")}>· {doPeriodo} encomenda{doPeriodo === 1 ? "" : "s"}</span>
        <span style={{ flex: 1 }} />
        {lojas.length > 1 && (
          <select value={loja} onChange={(e) => setLoja(e.target.value)} aria-label="Loja" style={css("height:32px; border:1px solid #E2E3E9; border-radius:9px; background:#fff; font-size:12.5px; font-weight:700; color:#3A3F4C; padding:0 8px;")}>
            <option value="">Todas as lojas</option>
            {lojas.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        )}
        <div style={css("display:inline-flex; gap:3px; background:#EDEEF2; border-radius:10px; padding:3px;")}>
          <button onClick={() => setVista("mes")} style={css(tabBtn(vista === "mes"))}>Mês</button>
          <button onClick={() => setVista("semana")} style={css(tabBtn(vista === "semana"))}>Semana</button>
        </div>
      </div>

      <div style={css("display:flex; align-items:center; gap:12px; flex-wrap:wrap; flex:none; font-size:11.5px; color:#5B6472; font-weight:600;")}>
        {PEDIDO_STATUS.map((s) => <span key={s.key} style={css("display:inline-flex; align-items:center; gap:5px;")}><span style={css(`width:9px; height:9px; border-radius:3px; background:${s.cor};`)} />{s.key}</span>)}
        <label style={css("display:inline-flex; align-items:center; gap:5px; cursor:pointer; margin-left:4px;")}><input type="checkbox" checked={verEntregues} onChange={(e) => setVerEntregues(e.target.checked)} />Mostrar entregues</label>
      </div>

      <div style={css("flex:1; min-height:0; background:#fff; border:1px solid #ECEDF1; border-radius:12px; overflow:auto;")}>
        {vista === "mes" ? (
          <>
            <div style={css("display:grid; grid-template-columns:repeat(7, minmax(0,1fr)); border-bottom:1px solid #ECEDF1; position:sticky; top:0; background:#fff; z-index:1;")}>
              {DIAS.map((d) => <div key={d} style={css("padding:8px 10px; font-size:11px; font-weight:800; color:#7A8090; text-transform:uppercase; letter-spacing:.4px;")}>{d}</div>)}
            </div>
            <div style={css(`display:grid; grid-template-columns:repeat(7, minmax(0,1fr)); grid-auto-rows:minmax(${mobile ? 78 : 116}px, 1fr); min-height:calc(100% - 33px);`)}>
              {dias.map((d, i) => {
                const k = chave(d);
                const evs = porDia.get(k) ?? [];
                const fora = d.getMonth() !== ref.getMonth();
                const ehHoje = d.getTime() === hoje.getTime();
                const max = mobile ? 2 : 3;
                return (
                  <div key={k} style={css(`min-width:0; padding:6px; border-right:${i % 7 === 6 ? "none" : "1px solid #F0F1F4"}; border-bottom:1px solid #F0F1F4; background:${fora ? "#FAFAFB" : "#fff"}; display:flex; flex-direction:column; gap:4px;`)}>
                    <div style={css("display:flex; align-items:center; gap:4px;")}>
                      <button onClick={() => evs.length && setDiaAberto(k)} style={css(`width:24px; height:24px; border:none; display:inline-flex; align-items:center; justify-content:center; border-radius:50%; font-size:12px; font-weight:800; cursor:${evs.length ? "pointer" : "default"}; background:${ehHoje ? "#955C6B" : "transparent"}; color:${ehHoje ? "#fff" : fora ? "#B5B9C4" : "#3A3F4C"};`)}>{d.getDate()}</button>
                      {evs.length > 0 && !mobile && <span style={css("margin-left:auto; font-size:10.5px; font-weight:800; color:#9398A6;")}>{evs.length}</span>}
                    </div>
                    {evs.slice(0, max).map((p) => evento(p, mobile))}
                    {evs.length > max && <button onClick={() => setDiaAberto(k)} style={css("border:none; background:none; color:#955C6B; font-size:11.5px; font-weight:800; cursor:pointer; text-align:left; padding:1px 4px;")}>+{evs.length - max} mais</button>}
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <div style={css(`display:grid; grid-template-columns:${mobile ? "1fr" : "repeat(7, minmax(0,1fr))"}; min-height:100%;`)}>
            {dias.map((d, i) => {
              const k = chave(d);
              const evs = porDia.get(k) ?? [];
              const ehHoje = d.getTime() === hoje.getTime();
              return (
                <div key={k} style={css(`min-width:0; padding:8px; border-right:${!mobile && i % 7 !== 6 ? "1px solid #F0F1F4" : "none"}; border-bottom:${mobile ? "1px solid #F0F1F4" : "none"}; background:${ehHoje ? "#FBF6F7" : "#fff"}; display:flex; flex-direction:column; gap:7px;`)}>
                  <div style={css("display:flex; align-items:center; gap:6px;")}>
                    <span style={css("font-size:11px; font-weight:800; color:#7A8090; text-transform:uppercase;")}>{DIAS[d.getDay()]}</span>
                    <span style={css(`min-width:26px; height:26px; display:inline-flex; align-items:center; justify-content:center; border-radius:50%; font-size:13px; font-weight:800; background:${ehHoje ? "#955C6B" : "transparent"}; color:${ehHoje ? "#fff" : "#3A3F4C"};`)}>{d.getDate()}</span>
                    {evs.length > 0 && <span style={css("margin-left:auto; font-size:11px; font-weight:800; color:#9398A6;")}>{evs.length}</span>}
                  </div>
                  {evs.map(cartao)}
                  {evs.length === 0 && !mobile && <div style={css("font-size:11.5px; color:#C2C6D0; text-align:center; padding-top:10px;")}>—</div>}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {diaAberto && (
        <>
          <div onClick={() => setDiaAberto(null)} style={css("position:fixed; inset:0; z-index:70; background:rgba(20,24,40,.35);")} />
          <div role="dialog" aria-label="Encomendas do dia" style={css("position:fixed; top:50%; left:50%; transform:translate(-50%,-50%); z-index:71; width:420px; max-width:94vw; max-height:80vh; display:flex; flex-direction:column; background:#fff; border-radius:16px; box-shadow:0 24px 70px rgba(20,24,40,.32); overflow:hidden;")}>
            <div style={css("display:flex; align-items:center; gap:10px; padding:14px 16px; border-bottom:1px solid #ECEDF1;")}>
              <span style={css("flex:1; font-size:15px; font-weight:800;")}>{(() => { const [y, m, dd] = diaAberto.split("-").map(Number); const d = new Date(y, m - 1, dd); return `${DIAS_LONGO[d.getDay()]}, ${pad(dd)}/${pad(m)}`; })()}</span>
              <span style={css("font-size:12px; color:#7A8090; font-weight:700;")}>{doDiaAberto.length} · {brl(doDiaAberto.reduce((s, p) => s + p.total, 0))}</span>
              <button onClick={() => setDiaAberto(null)} aria-label="Fechar" style={css("width:30px; height:30px; border:1px solid #ECEDF1; background:#fff; border-radius:8px; cursor:pointer; color:#7A8090;")}>×</button>
            </div>
            <div style={css("flex:1; min-height:0; overflow-y:auto; padding:12px; display:flex; flex-direction:column; gap:8px;")}>
              {doDiaAberto.map((p) => <div key={p.id} onClick={() => setDiaAberto(null)}>{cartao(p)}</div>)}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
