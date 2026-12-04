"use client";

import { useState } from "react";
import { css } from "@/lib/css";
import { brl, foneBR, normalizePhone, parseBR } from "@/lib/format";
import { ACCENT, BRAND, statusInfo } from "@/lib/theme";
import type { Task, TaskStatus } from "@/lib/types";
import { LOCAIS_ESTOQUE, corDoLocal, nomeDoLocal } from "@/lib/estoque";
import { FILTRO_DATA, normalizaBusca, passaFiltroData, rotuloEncomenda, tarefasDaPage, type FiltroData } from "@/lib/tarefas";
import { PEDIDO_STATUS, isoDia, itensDoPedido, numeroPedido, resumoItens, useEncomendas, type ItemPedido, type Lead, type PedidoEncomenda } from "@/lib/encomendas";
import { useApp } from "../store";
import { Foto } from "../encomendas/FunilEncomenda";
import AgendaEncomendas, { min as minutos } from "../encomendas/AgendaEncomendas";
import { Svg } from "../ui/Svg";
import Hoverable from "../ui/Hoverable";
import Menu, { MenuItem } from "../ui/Menu";
import { useIsMobile } from "@/lib/useIsMobile";
import { LinkWhatsapp } from "../ui/BotaoWhatsapp";
import { contatoDaTarefaEncomenda, linkWhatsappEncomenda, mensagemEncomendaPronta } from "@/lib/whatsapp-encomenda";

/**
 * Lojas → Encomendas: as retiradas da loja com a mesma experiência da tela de tarefas da loja —
 * Quadro (kanban) ou Lista, busca e filtro de data de retirada (abre em "Próximos 7 dias"), e o
 * Calendário Semana/Mês. Colunas: Atrasada, Aguardando, Disponível na loja e Entregue. Em cada
 * encomenda o primeiro dado é o cliente (nome e telefone); depois a foto, os produtos, a retirada,
 * o status e UM botão com o próximo passo ("Chegou na loja", "Entregar ao cliente").
 * As tarefas são as de categoria "encomenda" (criadas quando o pagamento é confirmado); o pedido vem
 * do id da tarefa (`…-encl-<pedido>`) ou, nas antigas, do "Encomenda #XXXXXXXX" da descrição.
 * Status da tarefa: verificar/atrasada = Aguardando; "em andamento" = Disponível na loja; concluida/validada = Entregue.
 */

const feita = (t: Task) => t.status === "concluida" || t.status === "validada";
const SEM_LONGO = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const somaDias = (iso: string, n: number) => { const [y, m, d] = iso.split("-").map(Number); return isoDia(new Date(y, m - 1, d + n)); };
const dataDe = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };
const ddmm = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");
const br = (iso: string) => (iso ? iso.split("-").reverse().join("/") : "");

/** Situação do pedido na produção, do ponto de vista da loja. */
const NA_PRODUCAO: Record<string, { texto: string; cor: string }> = {
  "Verificar pagamento": { texto: "Aguardando pagamento", cor: "#A16207" },
  "Pagamento confirmado": { texto: "Pago, falta confirmar com o cliente", cor: "#15803D" },
  "Confirmado com o cliente": { texto: "Na fila da produção", cor: "#0369A1" },
  "Em produção": { texto: "Sendo feita agora", cor: "#C2410C" },
  "Pronto para retirada": { texto: "Pronta, saindo para a loja", cor: "#7C3AED" },
  Entregue: { texto: "Entregue ao cliente", cor: "#15803D" },
};

/** Status da encomenda na loja (o da tarefa) e o próximo passo. */
type Etapa = "aguardando" | "loja" | "entregue";
const ETAPAS: Record<Etapa, { titulo: string; dica: string; cor: string; bg: string; acao?: string; para?: TaskStatus }> = {
  aguardando: { titulo: "Aguardando", dica: "Ainda não chegou na loja", cor: "#C25712", bg: "#FFF1E8", acao: "Chegou na loja", para: "em andamento" },
  loja: { titulo: "Disponível na loja", dica: "Pronta para o cliente retirar", cor: "#7C3AED", bg: "#F3EEFE", acao: "Entregar ao cliente", para: "concluida" },
  entregue: { titulo: "Entregue", dica: "Retirada pelo cliente", cor: "#1B7F4D", bg: "#E7F6EE" },
};
const etapaDe = (t: Task): Etapa => (feita(t) ? "entregue" : t.status === "em andamento" ? "loja" : "aguardando");

/** Colunas do quadro (e grupos da lista): a atrasada ganha coluna própria, como nas tarefas da loja. */
type Coluna = "atrasada" | Etapa;
const COLUNAS: { k: Coluna; titulo: string; cor: string }[] = [
  { k: "atrasada", titulo: "Atrasada", cor: "#E5484D" },
  { k: "aguardando", titulo: "Aguardando", cor: ETAPAS.aguardando.cor },
  { k: "loja", titulo: "Disponível na loja", cor: ETAPAS.loja.cor },
  { k: "entregue", titulo: "Entregue", cor: ETAPAS.entregue.cor },
];

type Item = { t: Task; p?: PedidoEncomenda; lead?: Lead; iso: string; hora: string; qtd?: number; produto: string; itens?: ItemPedido[]; foto: string | null; cliente: string; numero?: string };

export default function LojaEncomendas() {
  const { tasks, updateTask, setTaskDetailOpen, canEditPage, lojasRestritas, workspace } = useApp();
  const { pedidos, leads, produtos, produtoDe, unidadeDe, carregado, erroCarga } = useEncomendas();
  const mobile = useIsMobile();
  const editavel = canEditPage("lojas-encomendas");
  const hoje = isoDia(new Date());
  const [vista, setVista] = useState<"quadro" | "lista" | "calendario">("quadro");
  const [filtroData, setFiltroData] = useState<FiltroData>("semana");
  const [diaFiltro, setDiaFiltro] = useState(""); // aaaa-mm-dd (filtro "Escolher data")
  const [lojaEscolhida, setLoja] = useState<string>("");
  // Usuário de uma loja só (ex.: Loja Pagani): a tela fica fixa nela.
  const lojaFixa = lojasRestritas.length === 1 ? lojasRestritas[0] : "";
  const loja = lojaFixa || lojaEscolhida;
  const [busca, setBusca] = useState("");

  const pedidoDe = (t: Task): PedidoEncomenda | undefined => {
    const id = /-encl-(.+)$/.exec(t.id)?.[1];
    if (id) return pedidos.find((p) => p.id === id);
    const num = /Encomenda #([0-9A-Z]{8})\b/.exec(t.desc ?? "")?.[1];
    return num ? pedidos.find((p) => numeroPedido(p.id) === num) : undefined;
  };

  const itens: Item[] = tarefasDaPage(tasks, "lojas-encomendas").map((t) => {
    const p = pedidoDe(t);
    const lead = p ? leads.find((l) => l.id === p.leadId) : undefined;
    const lista = p ? itensDoPedido(p) : undefined;
    const prod = lista ? produtoDe(lista[0].produtoId) : undefined;
    const d = parseBR(t.venc);
    const iso = p?.data ?? (d ? isoDia(d) : "");
    // Sem pedido (tarefa manual ou pedido apagado): os dados saem da descrição gerada pelo sistema
    // ("<li>2× Torta de Morango</li>", "Cliente: Nome · (48) 9…") e do título "Encomenda - Cliente - Loja - data".
    const desc = (t.desc ?? "").replace(/&amp;/g, "&");
    const item = /<li>(\d+)× ([^<]+)<\/li>/.exec(desc);
    const doCliente = /Cliente:<\/strong> ([^<·]+?)(?: · ([^<]+))?<\/p>/.exec(desc);
    const nomeProd = prod?.nome ?? p?.produtoNome ?? item?.[2]?.trim();
    const prodPorNome = !prod && nomeProd ? produtos.find((x) => x.nome === nomeProd) : undefined;
    const foneDesc = doCliente?.[2] ? normalizePhone(doCliente[2]) : "";
    const cliente = lead?.nome || doCliente?.[1]?.trim() || (/^Encomenda [-–] (.+?) [-–] /.exec(t.titulo)?.[1] ?? "");
    return {
      t, p, lead, iso, hora: p?.hora ?? t.vencHora ?? "",
      qtd: lista ? (lista.length === 1 ? lista[0].quantidade : undefined) : item ? Number(item[1]) : undefined,
      produto: lista && lista.length > 1 ? resumoItens(lista) : nomeProd ?? t.titulo,
      itens: lista,
      foto: (prod ?? prodPorNome)?.foto ?? null,
      cliente, numero: lead?.numero ?? (foneDesc.length >= 10 ? foneDesc.replace(/^(?!55)/, "55") : undefined),
    };
  });

  // Todas as unidades (lojas) no filtro — a Fábrica não recebe encomenda de cliente; local fora da lista também aparece.
  const unidades = [
    ...LOCAIS_ESTOQUE.filter((l) => l.id !== "fabrica"),
    ...[...new Set(itens.map((i) => i.t.local).filter((l): l is string => !!l && !LOCAIS_ESTOQUE.some((x) => x.id === l)))].map((id) => ({ id, label: nomeDoLocal(id) })),
  ];
  const daLoja = itens.filter((i) => !loja || i.t.local === loja);

  // Filtros: busca (cliente, telefone, produto ou nº) e data de retirada (mesmas opções das tarefas da loja).
  const termo = normalizaBusca(busca), dig = normalizePhone(busca);
  const casaBusca = (i: Item) => !termo
    || normalizaBusca(i.cliente).includes(termo) || normalizaBusca(i.produto).includes(termo)
    || (!!i.p && numeroPedido(i.p.id).toLowerCase().includes(termo)) || (dig.length >= 3 && !!i.numero?.includes(dig));
  const diaBR = br(diaFiltro);
  const visiveis = daLoja
    // "Próximos 7 dias" aqui também traz as atrasadas ainda não entregues (não podem sumir da tela).
    .filter((i) => casaBusca(i) && (passaFiltroData({ venc: br(i.iso), status: i.t.status }, filtroData, diaBR)
      || (filtroData === "semana" && passaFiltroData({ venc: br(i.iso), status: i.t.status }, "atrasadas"))))
    .sort((a, b) => `${a.iso} ${a.hora}`.localeCompare(`${b.iso} ${b.hora}`));
  const colunaDe = (i: Item): Coluna => (feita(i.t) ? "entregue" : i.iso && i.iso < hoje ? "atrasada" : etapaDe(i.t));
  const grupos = COLUNAS.map((c) => ({ ...c, itens: visiveis.filter((i) => colunaDe(i) === c.k) }))
    .filter((g) => g.k !== "atrasada" || g.itens.length > 0); // "Atrasada" só aparece quando tem
  const filtroAtivo = filtroData !== "semana" || !!busca;

  const nomeDia = (iso: string) => !iso ? "Sem data" : iso === hoje ? "Hoje" : iso === somaDias(hoje, 1) ? "Amanhã" : iso === somaDias(hoje, -1) ? "Ontem" : `${SEM_LONGO[dataDe(iso).getDay()].slice(0, 3)}, ${ddmm(iso)}`;

  // ── Partes de uma encomenda (usadas no quadro e na lista) ─────────────────────
  const dados = (i: Item) => {
    const { t, p } = i;
    const etapa = ETAPAS[etapaDe(t)];
    return {
      etapa,
      atrasada: !feita(t) && !!i.iso && i.iso < hoje,
      lojaNome: p?.unidadeNome ?? unidadeDe(p?.unidadeId)?.nome ?? LOCAIS_ESTOQUE.find((l) => l.id === t.local)?.label ?? "",
      prod: p && etapaDe(t) === "aguardando" ? NA_PRODUCAO[p.status] : undefined,
      linhas: i.itens?.length ? i.itens.map((x) => ({ q: x.quantidade, nome: x.produtoNome })) : [{ q: i.qtd ?? 1, nome: i.produto }],
    };
  };

  const clienteEl = (i: Item, grande = false) => (
    <div onClick={() => setTaskDetailOpen(i.t.id)} style={css("min-width:0; line-height:1.3; cursor:pointer;")}>
      <div style={css(`font-size:${grande ? 15 : 14}px; font-weight:800; color:#1B1B28; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;`)}>{i.cliente || "Cliente"}</div>
      <div style={css("display:flex; align-items:center; gap:7px; font-size:12.5px; color:#7A8090; font-weight:600; white-space:nowrap;")}>
        {i.numero ? foneBR(i.numero) : "Sem telefone"}
        {(() => {
          // Aviso "disponível para retirada" pronto no WhatsApp (a loja revisa e envia).
          const c = contatoDaTarefaEncomenda(i.t, pedidos, leads, dados(i).lojaNome || undefined);
          const href = linkWhatsappEncomenda(c, workspace.nome);
          return href ? <LinkWhatsapp href={href} mensagem={mensagemEncomendaPronta(c, workspace.nome)} para={c.cliente || foneBR(c.fone!)} size={24} /> : null;
        })()}
      </div>
    </div>
  );

  const produtosEl = (i: Item, foto = 46) => {
    const d = dados(i);
    return (
      <div onClick={() => setTaskDetailOpen(i.t.id)} style={css("display:flex; gap:10px; align-items:center; min-width:0; cursor:pointer;")}>
        <div className="loja-enc-foto" style={css(`flex:none; width:${foto}px; height:${foto}px; border-radius:9px; overflow:hidden; background:#FDF1F4;`)}>
          <Foto src={i.foto} alt={i.produto} proporcao="1/1" cortar miniatura />
        </div>
        <div style={css("flex:1; min-width:0;")}>
          {d.linhas.map((x, k) => (
            <div key={k} title={x.nome} style={css("font-size:13px; font-weight:700; color:#3A3F4C; line-height:1.35; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;")}>{x.q}× {x.nome}</div>
          ))}
          {i.p && <div style={css("font-size:11.5px; color:#9398A6; font-weight:600; margin-top:1px;")}>#{numeroPedido(i.p.id)}{i.p.total > 0 ? ` · ${brl(i.p.total)}` : ""}</div>}
        </div>
      </div>
    );
  };

  const retiradaEl = (i: Item) => {
    const d = dados(i);
    return (
      <div style={css("min-width:0; line-height:1.35;")}>
        <div style={css(`display:inline-flex; align-items:center; gap:5px; font-size:12.5px; font-weight:800; color:${d.atrasada ? "#CC3338" : "#1B1B28"}; white-space:nowrap;`)}>
          <Svg size={13} sw={2.2}><rect x="3" y="4.5" width="18" height="16" rx="2.2" /><path d="M3 9h18M8 3v3M16 3v3" /></Svg>
          {nomeDia(i.iso)}{i.hora ? ` · ${i.hora}` : ""}
        </div>
        {d.lojaNome && <div style={css(`display:flex; align-items:center; gap:5px; font-size:12px; font-weight:700; color:${corDoLocal(i.t.local)}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;`)}><span style={css(`width:6px; height:6px; border-radius:50%; flex:none; background:${corDoLocal(i.t.local)};`)} />{d.lojaNome}</div>}
      </div>
    );
  };

  const statusEl = (i: Item) => {
    const d = dados(i);
    return (
      <div style={css("min-width:0; line-height:1.3;")}>
        <span style={css(`display:inline-flex; align-items:center; gap:5px; font-size:11.5px; font-weight:800; padding:3px 9px; border-radius:999px; background:${d.etapa.bg}; color:${d.etapa.cor}; white-space:nowrap;`)}>
          <span style={css(`width:6px; height:6px; border-radius:50%; background:${d.etapa.cor};`)} />{d.etapa.titulo}
        </span>
        <div style={css(`font-size:11.5px; font-weight:700; margin-top:4px; color:${d.prod?.cor ?? "#9398A6"}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;`)}>{d.prod?.texto ?? d.etapa.dica}</div>
      </div>
    );
  };

  const acaoEl = (i: Item) => {
    const { etapa } = dados(i);
    if (!editavel || !etapa.acao || !etapa.para) return null;
    const para = etapa.para;
    return (
      <Hoverable as="button" onClick={() => updateTask(i.t.id, { status: para })} title={`Passar para "${rotuloEncomenda(para, i.t) ?? statusInfo[para].label}"`}
        s={css(`border:none; background:${para === "em andamento" ? "#7C3AED" : "#1B7F4D"}; color:#fff; cursor:pointer; font-size:12.5px; font-weight:800; padding:9px 12px; border-radius:9px; display:flex; align-items:center; justify-content:center; gap:6px; white-space:nowrap; width:100%;`)} hover="filter:brightness(1.08)">
        {para === "em andamento"
          ? <Svg size={14} sw={2.4}><path d="M3 9.5 4.5 4h15L21 9.5M3 9.5h18M3 9.5V20h18V9.5M9 20v-5h6v5" /></Svg>
          : <Svg size={14} sw={2.8}><path d="M20 6 9 17l-5-5" /></Svg>}
        {etapa.acao}
      </Hoverable>
    );
  };

  const obsEl = (i: Item) => i.itens?.filter((x) => x.mensagem).map((x, k) => (
    <div key={k} title={x.mensagem} style={css("background:#FFF8E6; border:1px solid #F5DFA6; border-radius:8px; padding:4px 8px; font-size:12px; font-weight:700; color:#5B4300; line-height:1.4;")}>
      <span style={css("color:#A16207;")}>Obs.{i.itens!.length > 1 ? ` (${x.produtoNome})` : ""}: </span>{x.mensagem}
    </div>
  ));

  // ── Quadro (kanban), no mesmo visual das tarefas da loja ─────────────────────
  const cartao = (i: Item) => {
    const d = dados(i);
    return (
      <div key={i.t.id} style={css(`background:#fff; border:1px solid ${d.atrasada ? "#F3B4BC" : "#ECEDF1"}; border-radius:12px; padding:12px 13px 12px 15px; position:relative; display:flex; flex-direction:column; gap:10px; ${d.etapa === ETAPAS.entregue ? "opacity:.8;" : ""}`)}>
        <div style={css(`position:absolute; left:0; top:12px; bottom:12px; width:3px; border-radius:0 3px 3px 0; background:${d.atrasada ? "#E5484D" : d.etapa.cor};`)} />
        {clienteEl(i, true)}
        {produtosEl(i)}
        {obsEl(i)}
        <div style={css("display:flex; align-items:flex-end; gap:8px; padding-top:9px; border-top:1px solid #F0F1F4;")}>
          <div style={css("flex:1; min-width:0;")}>{retiradaEl(i)}</div>
          {d.etapa === ETAPAS.aguardando && d.prod && <span style={css(`flex:none; font-size:11px; font-weight:700; color:${d.prod.cor}; text-align:right; max-width:50%;`)}>{d.prod.texto}</span>}
        </div>
        {acaoEl(i)}
      </div>
    );
  };

  const quadro = (
    <div style={css(`display:grid; grid-auto-flow:column; grid-auto-columns:${mobile ? "86vw" : "minmax(280px, 1fr)"}; gap:14px; align-items:start; overflow-x:auto; padding-bottom:8px;`)}>
      {grupos.map((g) => (
        <div key={g.k} style={css("display:flex; flex-direction:column; background:#F2F3F6; border-radius:13px; min-width:0;")}>
          <div style={css("display:flex; align-items:center; gap:8px; padding:13px 14px 11px;")}>
            <span style={css(`width:9px; height:9px; border-radius:50%; background:${g.cor};`)} />
            <span style={css("font-weight:700; font-size:13.5px; color:#3A3F4C;")}>{g.titulo}</span>
            <span style={css("font-size:12px; font-weight:700; color:#9398A6;")}>{g.itens.length}</span>
          </div>
          <div style={css("padding:0 10px 12px; display:flex; flex-direction:column; gap:9px;")}>
            {g.itens.map(cartao)}
            {g.itens.length === 0 && <div style={css("border:1.5px dashed #DCDEE4; border-radius:12px; padding:18px 10px; text-align:center; font-size:12.5px; color:#B0B4BF;")}>Nenhuma</div>}
          </div>
        </div>
      ))}
    </div>
  );

  // ── Lista: cliente na primeira coluna, agrupada pelos mesmos status do quadro ─────
  const GRID = "grid-template-columns:minmax(170px,1.1fr) minmax(220px,1.8fr) minmax(140px,.9fr) minmax(160px,1fr) 170px; gap:16px; align-items:center;";
  const lista = (
    <div style={css("display:flex; flex-direction:column; gap:16px;")}>
      {!mobile && (
        <div style={css(`display:grid; ${GRID} padding:0 16px; font-size:11px; font-weight:700; color:#9398A6; letter-spacing:.4px; text-transform:uppercase;`)}>
          <span>Cliente</span><span>Encomenda</span><span>Retirada</span><span>Status</span><span />
        </div>
      )}
      {grupos.filter((g) => g.itens.length).map((g) => (
        <section key={g.k}>
          <div style={css("display:flex; align-items:center; gap:8px; margin-bottom:8px;")}>
            <span style={css(`width:9px; height:9px; border-radius:50%; background:${g.cor};`)} />
            <h2 style={css("margin:0; font-size:14px; font-weight:800; color:#1B1B28;")}>{g.titulo}</h2>
            <span style={css("font-size:12.5px; font-weight:700; color:#9398A6;")}>{g.itens.length}</span>
          </div>
          <div style={css("background:#fff; border:1px solid #ECEDF1; border-radius:12px; overflow:hidden;")}>
            {g.itens.map((i, k) => (mobile ? (
              <div key={i.t.id} style={css(`padding:12px 14px; display:flex; flex-direction:column; gap:9px; ${k ? "border-top:1px solid #F0F1F4;" : ""}`)}>
                <div style={css("display:flex; align-items:flex-start; gap:10px;")}><div style={css("flex:1; min-width:0;")}>{clienteEl(i, true)}</div>{retiradaEl(i)}</div>
                {produtosEl(i)}
                {obsEl(i)}
                <div style={css("display:flex; align-items:center; gap:10px;")}><div style={css("flex:1; min-width:0;")}>{statusEl(i)}</div><div style={css("flex:none; width:170px;")}>{acaoEl(i)}</div></div>
              </div>
            ) : (
              <div key={i.t.id} style={css(`padding:11px 16px; ${k ? "border-top:1px solid #F0F1F4;" : ""} ${feita(i.t) ? "opacity:.8;" : ""}`)}>
                <div style={css(`display:grid; ${GRID}`)}>
                  {clienteEl(i)}{produtosEl(i, 44)}{retiradaEl(i)}{statusEl(i)}<div>{acaoEl(i)}</div>
                </div>
                {i.itens?.some((x) => x.mensagem) && <div style={css("display:flex; flex-direction:column; gap:4px; margin-top:8px;")}>{obsEl(i)}</div>}
              </div>
            )))}
          </div>
        </section>
      ))}
    </div>
  );

  const icone = (v: "quadro" | "lista" | "calendario") => v === "lista"
    ? <Svg size={14}><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></Svg>
    : v === "quadro"
      ? <Svg size={14}><rect x="3" y="4" width="5" height="16" rx="1.4" /><rect x="10" y="4" width="5" height="11" rx="1.4" /><rect x="17" y="4" width="4" height="14" rx="1.4" /></Svg>
      : <Svg size={14}><rect x="3" y="4.5" width="18" height="16" rx="2.2" /><path d="M3 9h18M8 3v3M16 3v3" /></Svg>;

  return (
    <div className="m-pad" style={css("padding:24px 30px 40px;")}>
      <style>{".loja-enc-foto img{width:100% !important; height:100% !important; aspect-ratio:auto !important; object-fit:cover !important;} .loja-enc-foto > div, .loja-enc-foto > div > div{height:100%; aspect-ratio:auto !important;}"}</style>

      {/* Título e, logo abaixo, Quadro / Lista / Calendário e a loja */}
      <h1 style={css("margin:0 0 12px; font-size:22px; font-weight:800; letter-spacing:-0.4px;")}>Encomendas</h1>
      <div className="m-wrap" style={css("display:flex; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:12px;")}>
        <div style={css("display:flex; gap:3px; background:#EDEEF2; border-radius:10px; padding:3px;")}>
          {([["quadro", "Quadro"], ["lista", "Lista"], ["calendario", "Calendário"]] as const).map(([v, r]) => (
            <button key={v} onClick={() => setVista(v)} style={css(`display:flex; align-items:center; gap:6px; border:none; cursor:pointer; font-size:13px; font-weight:600; padding:7px 13px; border-radius:8px; background:${vista === v ? "#fff" : "transparent"}; color:${vista === v ? "#1B1B28" : "#5B6472"}; box-shadow:${vista === v ? "0 1px 2px rgba(16,24,40,.10)" : "none"};`)}>
              {icone(v)}{r}
            </button>
          ))}
        </div>
        <span style={{ flex: 1 }} />
        {!lojaFixa && <Menu align="right" width={230} trigger={(toggle) => (
          <Hoverable as="button" onClick={toggle} s={css(`display:inline-flex; align-items:center; gap:8px; background:${loja ? "#FDF1F4" : "#fff"}; border:1px solid ${loja ? ACCENT : "#E2E3E9"}; color:${loja ? ACCENT : "#3A3F4C"}; cursor:pointer; font-size:13px; font-weight:700; padding:8px 14px; border-radius:10px;`)} hover={loja ? undefined : "background:#FAFAFB"}>
            {loja
              ? <span style={css(`width:9px; height:9px; border-radius:50%; background:${corDoLocal(loja)};`)} />
              : <Svg size={15} sw={2.2}><path d="M3 9.5 4.5 4h15L21 9.5M3 9.5h18M3 9.5V20h18V9.5M9 20v-5h6v5" /></Svg>}
            {loja ? LOCAIS_ESTOQUE.find((x) => x.id === loja)?.label ?? loja : "Todas as lojas"}
            <Svg size={13} sw={2.4} stroke="#9398A6"><path d="m6 9 6 6 6-6" /></Svg>
          </Hoverable>
        )}>
          {(close) => (
            <>
              <MenuItem checked={!loja} accent={ACCENT} onClick={() => { setLoja(""); close(); }}><span style={{ flex: 1 }}>Todas as lojas</span><span style={css("font-size:12px; color:#9398A6;")}>{itens.filter((i) => !feita(i.t)).length}</span></MenuItem>
              {unidades.map((u) => (
                <MenuItem key={u.id} checked={loja === u.id} accent={ACCENT} onClick={() => { setLoja(u.id); close(); }}>
                  <span style={css(`width:9px; height:9px; border-radius:50%; background:${corDoLocal(u.id)};`)} /><span style={{ flex: 1 }}>{u.label}</span>
                  <span style={css("font-size:12px; color:#9398A6;")}>{itens.filter((i) => i.t.local === u.id && !feita(i.t)).length}</span>
                </MenuItem>
              ))}
            </>
          )}
        </Menu>}
      </div>

      {/* Busca e data de retirada (abre em "Próximos 7 dias", com as atrasadas) */}
      {vista !== "calendario" && (
        <div className="m-wrap" style={css("display:flex; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:16px;")}>
          <div style={css("position:relative; flex:1; min-width:200px; max-width:340px;")}>
            <Svg size={15} stroke="#9398A6" style={css("position:absolute; left:11px; top:50%; transform:translateY(-50%);")}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></Svg>
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente, telefone, produto ou nº" aria-label="Buscar encomenda"
              style={css("width:100%; box-sizing:border-box; border:1px solid #E2E3E9; border-radius:10px; font-size:13px; padding:9px 30px 9px 33px; outline:none; background:#fff;")} />
            {busca && <button onClick={() => setBusca("")} aria-label="Limpar busca" style={css("position:absolute; right:7px; top:50%; transform:translateY(-50%); border:none; background:transparent; cursor:pointer; color:#9398A6; font-size:15px;")}>×</button>}
          </div>
          <Menu width={230} trigger={(toggle) => (
            <Hoverable as="button" onClick={toggle} aria-label="Retirada"
              s={css(`display:inline-flex; align-items:center; gap:8px; background:${filtroData === "todas" ? "#fff" : "#F4EEF0"}; border:1px solid ${filtroData === "todas" ? "#E2E3E9" : BRAND}; color:#3A3F4C; cursor:pointer; font-size:13px; font-weight:700; padding:8px 13px; border-radius:10px;`)} hover="filter:brightness(0.98)">
              <Svg size={15} stroke={BRAND}><rect x="3" y="4.5" width="18" height="16" rx="2.2" /><path d="M3 9h18M8 3v3M16 3v3" /></Svg>
              <span style={css("color:#9398A6; font-weight:600;")}>Retirada:</span>
              {filtroData === "dia" && diaBR ? diaBR : FILTRO_DATA.find((f) => f.key === filtroData)?.label}
              <Svg size={13} sw={2.4} stroke="#9398A6"><path d="m6 9 6 6 6-6" /></Svg>
            </Hoverable>
          )}>
            {(close) => (
              <>
                {FILTRO_DATA.filter((f) => f.key !== "dia").map((f) => (
                  <MenuItem key={f.key} checked={filtroData === f.key} accent={ACCENT} onClick={() => { setFiltroData(f.key); close(); }}><span style={{ flex: 1 }}>{f.key === "semana" ? "Próximos 7 dias + atrasadas" : f.label}</span></MenuItem>
                ))}
                <div style={css("border-top:1px solid #F0F1F4; margin-top:4px; padding:8px 10px 6px;")}>
                  <div style={css("font-size:11px; font-weight:700; color:#9398A6; letter-spacing:0.5px; text-transform:uppercase; margin-bottom:5px;")}>Escolher data</div>
                  <input type="date" value={diaFiltro} aria-label="Data de retirada"
                    onChange={(e) => { setDiaFiltro(e.target.value); if (e.target.value) setFiltroData("dia"); }}
                    style={css("width:100%; box-sizing:border-box; border:1px solid #E2E3E9; border-radius:8px; font-size:13px; padding:7px 9px;")} />
                </div>
              </>
            )}
          </Menu>
          {filtroAtivo && (
            <button onClick={() => { setFiltroData("semana"); setDiaFiltro(""); setBusca(""); }}
              style={css("border:none; background:transparent; cursor:pointer; color:#7A8090; font-size:12.5px; font-weight:700; text-decoration:underline;")}>Limpar filtros</button>
          )}
        </div>
      )}

      {erroCarga && <div style={css("margin:8px 0; padding:10px 14px; border-radius:10px; background:#FDECEC; color:#CC3338; font-size:13px; font-weight:600;")}>Não foi possível carregar as fotos e os dados dos pedidos: {erroCarga}</div>}
      {!carregado && !erroCarga && <div style={css("margin:8px 0; font-size:13px; color:#9398A6;")}>Carregando os pedidos…</div>}

      {vista === "calendario" ? (
        <AgendaEncomendas
          embutido
          legenda={PEDIDO_STATUS.filter((s) => s.key !== "Verificar pagamento" && s.key !== "Pagamento confirmado").map((s) => ({ cor: s.agenda, rotulo: s.key }))}
          eventos={daLoja.filter((i) => i.iso).map((i) => {
            const st = i.p ? PEDIDO_STATUS.find((s) => s.key === i.p!.status) : undefined;
            const produtosTxt = i.itens?.length ? i.itens.map((x) => `${x.quantidade}× ${x.produtoNome}`).join(", ") : `${i.qtd ? `${i.qtd}× ` : ""}${i.produto}`;
            const titulo = `${i.cliente || "Cliente"} · ${produtosTxt}`;
            return { id: i.t.id, data: i.iso, ini: minutos(i.hora || "09:00"), fim: minutos(i.hora || "09:00") + 60, cor: st?.agenda ?? statusInfo[i.t.status].dot, foto: i.foto, titulo, sub: `${produtosTxt} · ${rotuloEncomenda(i.t.status, i.t) ?? statusInfo[i.t.status].label}` };
          })}
          onAbrir={(e) => setTaskDetailOpen(e.id)}
        />
      ) : visiveis.length === 0 ? (
        <div style={css("padding:56px 16px; text-align:center; color:#9398A6;")}>
          <div style={css("width:56px; height:56px; margin:0 auto 12px; border-radius:16px; background:#F2F3F6; color:#B4B8C4; display:flex; align-items:center; justify-content:center;")}><Svg size={26} sw={1.8}><path d="M4 11h16v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" /><path d="M3 7h18v4H3zM12 7v14" /></Svg></div>
          <div style={css("font-size:15px; font-weight:800; color:#3A3F4C;")}>{filtroAtivo ? "Nenhuma encomenda com esses filtros" : "Nenhuma encomenda nos próximos 7 dias"}</div>
          <div style={css("font-size:13px; margin-top:4px;")}>{filtroAtivo ? "Ajuste a busca ou a data de retirada." : "Mude a retirada para “Todas as datas” para ver as mais distantes."}</div>
        </div>
      ) : vista === "quadro" ? quadro : lista}
    </div>
  );
}
