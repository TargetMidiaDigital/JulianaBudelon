"use client";

import { useMemo, useState } from "react";
import { css } from "@/lib/css";
import { LOCAIS_ESTOQUE } from "@/lib/estoque";
import { aProduzir, divergenciasProducao, relatorioProducao, textoDivergenciasProducao, type LinhaProducao, type OrigemRelatorio, type SomaEtapa } from "@/lib/relatorio";
import { abrirImpressao } from "@/lib/impressao";
import { useFecharComEsc } from "../ui/useFecharComEsc";
import { useIsMobile } from "@/lib/useIsMobile";
import { Svg } from "../ui/Svg";
import Hoverable from "../ui/Hoverable";
import { useApp } from "../store";

/**
 * Produção → Relatório: soma as reposições com entrega no período, por loja × produto —
 * pedido, produzido, separado e recebido, com as divergências (como o relatório de uma reposição).
 */

const diaSP = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const br = (iso: string) => (iso ? iso.split("-").reverse().join("/") : "—");
const menos = (dias: number) => { const d = new Date(); d.setDate(d.getDate() - dias); return diaSP(d); };
const fimDoMes = (iso: string) => { const [a, m] = iso.split("-").map(Number); return diaSP(new Date(a, m, 0, 12)); };
type Preset = "hoje" | "prox7" | "7" | "30" | "mes" | "custom";
const PRESETS: { v: Preset; label: string }[] = [
  { v: "hoje", label: "Hoje" }, { v: "prox7", label: "Próximos 7 dias" }, { v: "mes", label: "Este mês" }, { v: "7", label: "Últimos 7 dias" }, { v: "30", label: "Últimos 30 dias" }, { v: "custom", label: "Escolher datas" },
];
const ETAPAS = [["produzido", "Produzido"], ["separado", "Separado"], ["recebido", "Recebido"]] as const;

// "—" = nada registrado ainda; "12*" = parte registrada (soma só o que já foi registrado).
const txt = (s: SomaEtapa) => (s === null ? "n/a" : s.pend === s.n ? "—" : `${s.v}${s.pend ? "*" : ""}`);
const corEtapa = (s: SomaEtapa, ref: number) => (s === null || s.pend === s.n ? "#B6BAC4" : s.pend ? "#9C7414" : s.v === ref ? "#1B1B28" : s.v < ref ? "#CC3338" : "#C25712");
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const somaEtapa = (ls: LinhaProducao[], k: "produzido" | "separado" | "recebido"): SomaEtapa => {
  const vs = ls.map((l) => l[k]).filter((v): v is NonNullable<SomaEtapa> => v !== null);
  return vs.length ? { v: vs.reduce((s, x) => s + x.v, 0), pend: vs.reduce((s, x) => s + x.pend, 0), n: vs.reduce((s, x) => s + x.n, 0) } : null;
};

export default function RelatorioProducao({ onClose }: { onClose: () => void }) {
  useFecharComEsc(true, onClose);
  const mobile = useIsMobile();
  const { pedidos, tasks, produtos, workspace } = useApp();
  const hoje = diaSP(new Date());
  const [preset, setPreset] = useState<Preset>("mes");
  const [de, setDe] = useState(hoje.slice(0, 8) + "01");
  const [ate, setAte] = useState(fimDoMes(hoje));
  const [locais, setLocais] = useState<string[]>([]); // vazio = todas
  const [produtoId, setProdutoId] = useState("");
  const [origem, setOrigem] = useState<OrigemRelatorio>("reposicao");
  const usarPreset = (p: Preset) => {
    setPreset(p);
    if (p === "hoje") { setDe(hoje); setAte(hoje); }
    if (p === "7") { setDe(menos(6)); setAte(hoje); }
    if (p === "30") { setDe(menos(29)); setAte(hoje); }
    if (p === "prox7") { setDe(hoje); setAte(menos(-6)); }
    if (p === "mes") { setDe(hoje.slice(0, 8) + "01"); setAte(fimDoMes(hoje)); }
  };
  const alternaLocal = (id: string) => setLocais((ls) => (ls.includes(id) ? ls.filter((x) => x !== id) : [...ls, id]));

  const { linhas, reposicoes, encomendas } = useMemo(() => relatorioProducao({ pedidos, tasks, produtos, de, ate: ate || de, locais, produtoId, origem }), [pedidos, tasks, produtos, de, ate, locais, produtoId, origem]);
  const nomeOrigem = origem === "reposicao" ? "Reposições" : origem === "encomenda" ? "Encomendas" : "Reposições e encomendas";
  const resumoQtd = [origem !== "encomenda" ? `${reposicoes.length} reposiç${reposicoes.length === 1 ? "ão" : "ões"}` : "", origem !== "reposicao" ? `${encomendas} encomenda${encomendas === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ");
  const nomeLinha = (l: LinhaProducao) => (l.origem === "encomenda" && origem === "ambos" ? `${l.produto} (encomenda)` : l.produto);
  const grupos = LOCAIS_ESTOQUE.map((l) => ({ ...l, linhas: linhas.filter((x) => x.local === l.id) })).filter((g) => g.linhas.length);
  const comDiv = linhas.filter((l) => divergenciasProducao(l).length).length;
  const pendentes = linhas.filter((l) => [l.produzido, l.separado, l.recebido].some((s) => s && s.pend)).length;
  const totalPedido = linhas.reduce((s, l) => s + l.pedido, 0);
  const totalProd = somaEtapa(linhas, "produzido");
  const nomeLojas = locais.length ? LOCAIS_ESTOQUE.filter((l) => locais.includes(l.id)).map((l) => l.label).join(", ") : "todas as lojas";
  const nomeProduto = produtoId ? produtos.find((p) => p.id === produtoId)?.nome ?? "—" : "todos os produtos";
  const periodo = de === ate ? br(de) : `${br(de)} a ${br(ate)}`;

  const imprimir = () => {
    const geradoEm = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", "");
    const logo = workspace.logo ? (workspace.logo.startsWith("http") || workspace.logo.startsWith("data:") ? workspace.logo : `${window.location.origin}${workspace.logo}`) : `${window.location.origin}/logo.png`;
    const td = (s: SomaEtapa, ref: number) => `<td class="n" style="color:${corEtapa(s, ref)}">${txt(s)}</td>`;
    const linha = (l: LinhaProducao) => `<tr><td>${esc(nomeLinha(l))}</td><td class="n">${l.pedido}</td>${td(l.produzido, aProduzir(l))}${td(l.separado, l.pedido)}${td(l.recebido, l.separado && !l.separado.pend ? l.separado.v : l.pedido)}<td class="d">${esc(textoDivergenciasProducao(l))}</td></tr>`;
    const corpo = grupos.map((g) => `<h3>${esc(g.label)}</h3><table><thead><tr><th>Produto</th><th class="n">Pedido</th><th class="n">Produzido</th><th class="n">Separado</th><th class="n">Recebido</th><th>Divergências</th></tr></thead><tbody>${g.linhas.map(linha).join("")}<tr class="t"><td>Total</td><td class="n">${g.linhas.reduce((s, l) => s + l.pedido, 0)}</td>${ETAPAS.map(([k]) => `<td class="n">${txt(somaEtapa(g.linhas, k))}</td>`).join("")}<td></td></tr></tbody></table>`).join("");
    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório da produção — ${esc(periodo)}</title><style>
      *{box-sizing:border-box} body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#1B1B28;margin:0 auto;padding:14mm 12mm;max-width:210mm;font-size:11px;background:#fff}
      @media print{body{padding:0;max-width:none}}
      .top{display:flex;align-items:center;gap:12px;border-bottom:2px solid #1B1B28;padding-bottom:8px;margin-bottom:10px}
      .top img{height:42px;width:auto} h1{font-size:17px;margin:0} .meta{color:#5B6472;margin-top:2px} .top .em{margin-left:auto;text-align:right;font-size:9.5px;color:#5B6472}
      .res{display:flex;flex-wrap:wrap;gap:16px;margin:0 0 10px;padding:7px 10px;border:1.5px solid #1B1B28;border-radius:6px}
      .res span{display:block;font-size:8.5px;text-transform:uppercase;letter-spacing:.4px;color:#5B6472} .res b{font-size:13px}
      h3{font-size:12.5px;margin:14px 0 4px} table{width:100%;border-collapse:collapse} th,td{border-bottom:1px solid #E2E3E9;padding:4px 5px;text-align:left}
      th{font-size:8.5px;text-transform:uppercase;letter-spacing:.4px;color:#7A8090;border-bottom:1.5px solid #B6BAC4} .n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
      .d{color:#CC3338;font-weight:700} tr.t td{font-weight:700;background:#F4F5F7} tr{page-break-inside:avoid}
      .nota{margin-top:10px;color:#7A8090;font-size:9.5px} @page{size:A4;margin:12mm}</style></head><body>
      <div class="top"><img src="${esc(logo)}" alt=""><div><h1>Relatório da produção</h1><div class="meta">${esc(workspace.nome || "Ju Budelon")} · entrega ${esc(periodo)} · ${esc(nomeOrigem)} · ${esc(nomeLojas)} · ${esc(nomeProduto)}</div></div><div class="em">emitido em<br><b>${geradoEm}</b></div></div>
      <div class="res">${origem !== "encomenda" ? `<div><span>Reposições</span><b>${reposicoes.length}</b></div>` : ""}${origem !== "reposicao" ? `<div><span>Encomendas</span><b>${encomendas}</b></div>` : ""}<div><span>Pedido</span><b>${totalPedido} un.</b></div><div><span>Produzido</span><b>${txt(totalProd)}${totalProd ? " un." : ""}</b></div><div><span>Com divergência</span><b>${comDiv}</b></div><div><span>Etapas sem registro</span><b>${pendentes}</b></div></div>
      ${linhas.length ? corpo : "<p>Nada com entrega no período para esse filtro.</p>"}
      <div class="nota">“—” = etapa ainda sem registro · * = parte registrada (soma só o que já foi registrado) · “n/a”: a parte da Fábrica não passa por expedição/recebimento · reposições incluídas: ${esc(reposicoes.map((r) => `${r.titulo} (${r.entrega})`).join("; ") || "nenhuma")}</div>
      <script>window.onload=()=>{setTimeout(()=>window.print(),200)}</script></body></html>`;
    abrirImpressao(html);
  };

  const chip = (on: boolean) => css(`border:1px solid ${on ? "#955C6B" : "#E2E3E9"}; background:${on ? "#FDF1F4" : "#fff"}; color:${on ? "#955C6B" : "#5B6472"}; border-radius:999px; padding:6px 11px; font-size:12.5px; font-weight:700; cursor:pointer; white-space:nowrap;`);
  const rot = css("font-size:11.5px; font-weight:800; letter-spacing:.3px; text-transform:uppercase; color:#9398A6; margin-bottom:6px;");
  const inp = css("border:1px solid #E2E3E9; border-radius:9px; padding:8px 10px; font-size:13px; font-family:inherit; background:#fff; color:#1B1B28; outline:none;");
  const grid = "display:grid; grid-template-columns:minmax(0,1.6fr) repeat(4, 86px) minmax(0,1fr); gap:8px; align-items:center;";
  const prodOrdenados = [...produtos].sort((a, b) => a.nome.localeCompare(b.nome, "pt"));

  return (
    <>
      <div onClick={onClose} style={css("position:fixed; inset:0; z-index:70; background:rgba(20,24,40,.35);")} />
      <div role="dialog" aria-label="Relatório da produção" style={css(mobile
        ? "position:fixed; inset:0; z-index:71; display:flex; flex-direction:column; background:#fff; padding-top:env(safe-area-inset-top); padding-bottom:env(safe-area-inset-bottom);"
        : "position:fixed; top:4vh; left:50%; transform:translateX(-50%); z-index:71; width:1000px; max-width:96vw; max-height:92vh; display:flex; flex-direction:column; background:#fff; border-radius:16px; box-shadow:0 24px 70px rgba(20,24,40,.32); overflow:hidden;")}>
        <div style={css("flex:none; display:flex; align-items:center; gap:10px; padding:14px 18px; border-bottom:1px solid #ECEDF1;")}>
          <div style={css("flex:1; min-width:0;")}>
            <div style={css("font-size:17px; font-weight:800; letter-spacing:-0.3px;")}>Relatório da produção</div>
            <div style={css("font-size:12.5px; color:#7A8090; font-weight:600; margin-top:2px;")}>Reposições com entrega no período · pedido × produzido × separado × recebido</div>
          </div>
          <Hoverable as="button" onClick={onClose} title="Fechar" aria-label="Fechar" s={css("flex:none; width:36px; height:36px; border:1px solid #ECEDF1; background:#fff; border-radius:10px; cursor:pointer; display:flex; align-items:center; justify-content:center; color:#3A3F4C;")} hover="background:#F4F4F7"><Svg size={17} sw={2.2}><path d="M6 6l12 12M18 6 6 18" /></Svg></Hoverable>
        </div>

        <div style={css("flex:1; min-height:0; overflow-y:auto; padding:16px 18px 20px; display:flex; flex-direction:column; gap:16px;")}>
          {/* Filtros */}
          <div style={css("display:flex; flex-direction:column; gap:14px; background:#FAFAFB; border:1px solid #ECEDF1; border-radius:12px; padding:14px;")}>
            <div>
              <div style={rot}>Período (data de entrega)</div>
              <div style={css("display:flex; gap:6px; flex-wrap:wrap; align-items:center;")}>
                {PRESETS.map((p) => <button key={p.v} onClick={() => usarPreset(p.v)} style={chip(preset === p.v)}>{p.label}</button>)}
              </div>
              <div style={css("display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-top:8px;")}>
                <input type="date" aria-label="De" value={de} onChange={(e) => { setPreset("custom"); setDe(e.target.value); if (ate && e.target.value > ate) setAte(e.target.value); }} style={inp} />
                <span style={css("font-size:12.5px; color:#7A8090; font-weight:600;")}>até</span>
                <input type="date" aria-label="Até" value={ate} min={de} onChange={(e) => { setPreset("custom"); setAte(e.target.value); }} style={inp} />
              </div>
            </div>
            <div>
              <div style={rot}>Incluir</div>
              <div style={css("display:flex; gap:6px; flex-wrap:wrap;")}>
                {([["reposicao", "Só reposições"], ["ambos", "Reposições + encomendas"], ["encomenda", "Só encomendas"]] as const).map(([v, r]) => <button key={v} onClick={() => setOrigem(v)} style={chip(origem === v)}>{r}</button>)}
              </div>
              {origem !== "reposicao" && <div style={css("font-size:11.5px; color:#9398A6; margin-top:6px;")}>Encomendas entram pela data de retirada (vencimento da tarefa de produção) e não passam por expedição.</div>}
            </div>
            <div>
              <div style={rot}>Lojas</div>
              <div style={css("display:flex; gap:6px; flex-wrap:wrap;")}>
                <button onClick={() => setLocais([])} style={chip(!locais.length)}>Todas</button>
                {LOCAIS_ESTOQUE.map((l) => <button key={l.id} onClick={() => alternaLocal(l.id)} style={chip(locais.includes(l.id))}>{locais.includes(l.id) ? "✓ " : ""}{l.label}</button>)}
              </div>
            </div>
            <div>
              <div style={rot}>Produtos</div>
              <div style={css("display:flex; gap:6px; flex-wrap:wrap; align-items:center;")}>
                <button onClick={() => setProdutoId("")} style={chip(!produtoId)}>Todos os produtos</button>
                <select aria-label="Produto específico" value={produtoId} onChange={(e) => setProdutoId(e.target.value)} style={{ ...inp, ...(produtoId ? { borderColor: "#955C6B", color: "#955C6B", fontWeight: 700 } : {}), minWidth: 220, maxWidth: "100%" }}>
                  <option value="">Um produto específico…</option>
                  {prodOrdenados.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </select>
              </div>
            </div>
          </div>

          {/* Resumo */}
          <div style={css("display:flex; gap:8px; flex-wrap:wrap; align-items:center;")}>
            <span style={css("padding:5px 10px; border-radius:8px; background:#F4F4F7; color:#3A3F4C; font-size:12.5px; font-weight:700;")}>{resumoQtd} · {totalPedido} un. pedidas · {txt(totalProd)} produzidas</span>
            <span style={css(`padding:5px 10px; border-radius:8px; font-size:12.5px; font-weight:700; background:${comDiv ? "#FDECEC" : "#E7F6EE"}; color:${comDiv ? "#CC3338" : "#1B7F4D"};`)}>{comDiv ? `${comDiv} com divergência` : "Sem divergências"}</span>
            {pendentes > 0 && <span style={css("padding:5px 10px; border-radius:8px; background:#FFF7E0; color:#9C7414; font-size:12.5px; font-weight:700;")}>* {pendentes} com etapa sem registro</span>}
            <div style={{ flex: 1 }} />
            <Hoverable as="button" onClick={imprimir} s={css("display:inline-flex; align-items:center; gap:7px; border:none; background:#1B1B28; color:#fff; cursor:pointer; font-size:13px; font-weight:700; padding:9px 14px; border-radius:9px;")} hover="filter:brightness(1.15)">
              <Svg size={14} sw={2.2}><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><rect x="6" y="14" width="12" height="7" rx="1" /></Svg>Gerar PDF / Imprimir
            </Hoverable>
          </div>

          {!grupos.length && <div style={css("padding:30px 16px; text-align:center; color:#9398A6; font-size:13px; border:1px dashed #E2E3E9; border-radius:12px;")}>Nada com entrega em {periodo} para esse filtro ({nomeOrigem.toLowerCase()}).</div>}
          {grupos.map((g) => (
            <div key={g.id} style={css("border:1px solid #ECEDF1; border-radius:11px; overflow-x:auto; overflow-y:hidden; flex:none;")}>
              <div style={css("min-width:600px;")}>
                <div style={css(`${grid} padding:8px 12px; background:#FAFAFB; border-bottom:1px solid #ECEDF1; font-size:10.5px; font-weight:700; letter-spacing:0.4px; text-transform:uppercase; color:#9398A6;`)}>
                  <span style={css("font-size:12.5px; letter-spacing:0; text-transform:none; color:#1B1B28; font-weight:800;")}>{g.label}</span>
                  <span style={css("text-align:right;")}>Pedido</span>{ETAPAS.map(([, r]) => <span key={r} style={css("text-align:right;")}>{r}</span>)}<span>Divergências</span>
                </div>
                {g.linhas.map((l, i) => {
                  const onde = textoDivergenciasProducao(l) || null;
                  return (
                    <div key={`${l.origem}|${l.produtoId}`} style={css(`${grid} padding:7px 12px; ${i ? "border-top:1px solid #F4F5F7;" : ""} ${onde ? "background:#FFF8F8;" : ""}`)}>
                      <span style={css("font-size:13px; font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;")} title={`${l.reposicoes} ${l.origem === "encomenda" ? (l.reposicoes === 1 ? "encomenda" : "encomendas") : l.reposicoes === 1 ? "reposição" : "reposições"}`}>{l.produto}{l.origem === "encomenda" && origem === "ambos" && <span style={css("margin-left:6px; font-size:10.5px; font-weight:800; color:#C2410C; background:#FFF1E6; padding:1px 6px; border-radius:999px;")}>Encomenda</span>}</span>
                      <span style={css("text-align:right; font-size:13px; font-weight:700; color:#5B6472; font-variant-numeric:tabular-nums;")}>{l.pedido}</span>
                      {ETAPAS.map(([k]) => {
                        const ref = k === "recebido" && l.separado && !l.separado.pend ? l.separado.v : k === "produzido" ? aProduzir(l) : l.pedido;
                        return <span key={k} title={k === "produzido" && l.doEstoque ? `${l.doEstoque} un. saíram do estoque da Fábrica` : undefined} style={css(`text-align:right; font-size:13px; font-weight:800; font-variant-numeric:tabular-nums; color:${corEtapa(l[k], ref)};`)}>{k === "produzido" && l.doEstoque ? (l.produzido === null ? "estoque" : `${txt(l[k])} +${l.doEstoque}e`) : txt(l[k])}</span>;
                      })}
                      <span style={css(`font-size:12px; font-weight:700; color:${onde ? "#CC3338" : "#B6BAC4"};`)}>{onde ?? "—"}</span>
                    </div>
                  );
                })}
                <div style={css(`${grid} padding:7px 12px; background:#FAFAFB; border-top:1px solid #ECEDF1; font-size:12px; font-weight:800; color:#5B6472;`)}>
                  <span>Total</span>
                  <span style={css("text-align:right;")}>{g.linhas.reduce((s, l) => s + l.pedido, 0)}</span>
                  {ETAPAS.map(([k]) => <span key={k} style={css("text-align:right; font-variant-numeric:tabular-nums;")}>{txt(somaEtapa(g.linhas, k))}</span>)}<span />
                </div>
              </div>
            </div>
          ))}
          {grupos.length > 0 && <div style={css("font-size:11.5px; color:#9398A6;")}>“—”: etapa ainda sem registro. * parte registrada: o número soma só o que já foi registrado. “n/a”: a parte da Fábrica não passa por expedição e recebimento, nem as encomendas pela expedição.</div>}
        </div>
      </div>
    </>
  );
}
