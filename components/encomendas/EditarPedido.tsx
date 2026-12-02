"use client";

import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { css } from "@/lib/css";
import { brl } from "@/lib/format";
import { Svg } from "../ui/Svg";
import Hoverable from "../ui/Hoverable";
import { useFecharComEsc } from "../ui/useFecharComEsc";
import { antesDasTarefas, dataBR, itensDoPedido, numeroPedido, resumoItens, useEncomendas, type Lead, type LogPedido, type PedidoEncomenda } from "@/lib/encomendas";

/**
 * CRM de Encomendas: editar e excluir pedido, com histórico (quem fez o quê e quando).
 *  - Editar: só em "Verificar pagamento" (antes de gerar as tarefas da Produção e da loja).
 *  - Excluir: Administrador/Gerente, com motivo; o pedido excluído fica no histórico.
 */

export const dataHoraLog = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", " às");

const ACAO: Record<LogPedido["acao"], { label: string; cor: string }> = {
  editou: { label: "Editou", cor: "#0E8FB0" },
  excluiu: { label: "Excluiu", cor: "#CC3338" },
  status: { label: "Status", cor: "#955C6B" },
};

const inp = "width:100%; border:1px solid #E2E3E9; border-radius:9px; padding:9px 11px; font-size:13.5px; font-family:inherit; color:#1B1B28; background:#fff; outline:none;";
const rot = "display:block; font-size:12px; font-weight:700; color:#7A8090; margin-bottom:5px;";

function Janela({ titulo, children, rodape, onClose, largura = 520 }: { titulo: string; children: ReactNode; rodape: ReactNode; onClose: () => void; largura?: number }) {
  useFecharComEsc(true, onClose);
  return createPortal(
    <>
      <div onClick={onClose} style={css("position:fixed; inset:0; z-index:320; background:rgba(20,24,40,.32);")} />
      <div role="dialog" aria-label={titulo} style={css(`position:fixed; top:50%; left:50%; transform:translate(-50%,-50%); z-index:321; background:#fff; border:1px solid #E2E3E9; border-radius:16px; box-shadow:0 24px 70px rgba(20,24,40,.32); width:${largura}px; max-width:94vw; max-height:90vh; display:flex; flex-direction:column; overflow:hidden;`)}>
        <div style={css("flex:none; display:flex; align-items:center; gap:10px; padding:16px 20px; border-bottom:1px solid #ECEDF1;")}>
          <div style={css("flex:1; min-width:0; font-size:15.5px; font-weight:800; letter-spacing:-0.3px;")}>{titulo}</div>
          <Hoverable as="button" onClick={onClose} title="Fechar" s={css("width:30px; height:30px; flex:none; border:1px solid #ECEDF1; background:#fff; border-radius:9px; cursor:pointer; display:flex; align-items:center; justify-content:center; color:#7A8090;")} hover="background:#F4F4F7"><Svg size={15} sw={2.2}><path d="M6 6l12 12M18 6 6 18" /></Svg></Hoverable>
        </div>
        <div style={css("flex:1; min-height:0; overflow-y:auto; padding:16px 20px;")}>{children}</div>
        <div style={css("flex:none; display:flex; gap:10px; justify-content:flex-end; align-items:center; padding:14px 20px; border-top:1px solid #ECEDF1;")}>{rodape}</div>
      </div>
    </>,
    document.body,
  );
}

const Botao = ({ children, onClick, cor, disabled }: { children: ReactNode; onClick: () => void; cor?: string; disabled?: boolean }) => (
  <Hoverable as="button" onClick={disabled ? undefined : onClick}
    s={css(cor ? `border:none; background:${cor}; color:#fff; cursor:${disabled ? "default" : "pointer"}; opacity:${disabled ? 0.6 : 1}; font-size:13.5px; font-weight:700; padding:10px 18px; border-radius:10px;` : "border:1px solid #E2E3E9; background:#fff; color:#3A3F4C; cursor:pointer; font-size:13.5px; font-weight:700; padding:10px 18px; border-radius:10px;")}
    hover={cor ? "filter:brightness(1.1)" : "background:#F4F4F7"}>{children}</Hoverable>
);

export function EditarPedidoModal({ pedido, usuario, onClose }: { pedido: PedidoEncomenda; usuario: string; onClose: () => void }) {
  const { config, editarPedido } = useEncomendas();
  const [data, setData] = useState(pedido.data);
  const [hora, setHora] = useState(pedido.hora);
  const [unidadeId, setUnidadeId] = useState(pedido.unidadeId ?? "");
  const [taxa, setTaxa] = useState(String(pedido.taxa).replace(".", ","));
  const [itens, setItens] = useState(itensDoPedido(pedido).map((i) => ({ ...i, qtd: String(i.quantidade), mensagem: i.mensagem ?? "" })));
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const lojas = config.unidades.filter((u) => (u.ativo && u.nome.trim()) || u.id === pedido.unidadeId);
  const subtotal = itens.reduce((s, i) => s + i.preco * (Math.floor(Number(i.qtd)) || 0), 0);
  const taxaNum = pedido.tipo === "Entrega" ? Number(taxa.replace(",", ".")) || 0 : 0;

  const salvar = async () => {
    setErro(null); setSalvando(true);
    const r = await editarPedido(pedido.id, {
      data, hora, unidadeId: pedido.tipo === "Retirada" ? unidadeId : undefined, taxa: pedido.tipo === "Entrega" ? taxaNum : undefined,
      itens: itens.map((i) => ({ produtoId: i.produtoId, quantidade: Math.floor(Number(i.qtd)), mensagem: i.mensagem })),
    }, usuario);
    setSalvando(false);
    if (r) setErro(r); else onClose();
  };

  return (
    <Janela titulo={`Editar pedido #${numeroPedido(pedido.id)}`} onClose={onClose} rodape={<>
      {erro && <span style={css("flex:1; font-size:12.5px; color:#CC3338; font-weight:600;")}>{erro}</span>}
      <Botao onClick={onClose}>Cancelar</Botao>
      <Botao onClick={salvar} cor="#955C6B" disabled={salvando}>{salvando ? "Salvando…" : "Salvar alterações"}</Botao>
    </>}>
      <div style={css("display:flex; flex-direction:column; gap:14px;")}>
        <div style={css("display:grid; grid-template-columns:1fr 1fr; gap:12px;")}>
          <label><span style={css(rot)}>{pedido.tipo === "Entrega" ? "Data da entrega" : "Data da retirada"}</span><input type="date" value={data} onChange={(e) => setData(e.target.value)} style={css(inp)} /></label>
          <label><span style={css(rot)}>Horário</span><input type="time" value={hora} onChange={(e) => setHora(e.target.value)} style={css(inp)} /></label>
        </div>
        {pedido.tipo === "Retirada" && (
          <label><span style={css(rot)}>Loja de retirada</span>
            <select value={unidadeId} onChange={(e) => setUnidadeId(e.target.value)} style={css(inp)}>
              {!lojas.some((u) => u.id === unidadeId) && <option value={unidadeId}>{pedido.unidadeNome ?? "—"}</option>}
              {lojas.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
            </select>
          </label>
        )}
        <div>
          <span style={css(rot)}>Produtos</span>
          <div style={css("display:flex; flex-direction:column; gap:8px;")}>
            {itens.map((i, k) => (
              <div key={i.produtoId} style={css("border:1px solid #ECEDF1; border-radius:11px; padding:10px 12px; display:flex; flex-direction:column; gap:8px;")}>
                <div style={css("display:flex; align-items:center; gap:10px;")}>
                  <div style={css("flex:1; min-width:0; font-size:13.5px; font-weight:700;")}>{i.produtoNome} <span style={css("color:#7A8090; font-weight:600;")}>({brl(i.preco)} cada)</span></div>
                  <input aria-label={`Quantidade de ${i.produtoNome}`} type="number" min={1} max={99} value={i.qtd} onChange={(e) => setItens((l) => l.map((x, j) => (j === k ? { ...x, qtd: e.target.value } : x)))} style={css(inp + " width:74px; text-align:center;")} />
                  <Hoverable as="button" title="Tirar do pedido" onClick={() => setItens((l) => l.filter((_, j) => j !== k))} s={css("flex:none; width:34px; height:34px; border:1px solid #F3D3D5; background:#fff; border-radius:9px; cursor:pointer; display:flex; align-items:center; justify-content:center; color:#CC3338;")} hover="background:#FDECEC">
                    <Svg size={15} sw={2.2}><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></Svg>
                  </Hoverable>
                </div>
                <input placeholder="Observação (opcional)" value={i.mensagem} maxLength={300} onChange={(e) => setItens((l) => l.map((x, j) => (j === k ? { ...x, mensagem: e.target.value } : x)))} style={css(inp + " font-size:12.5px;")} />
              </div>
            ))}
            {!itens.length && <div style={css("font-size:12.5px; color:#CC3338; font-weight:600;")}>O pedido precisa de pelo menos um produto. Para cancelar tudo, exclua o pedido.</div>}
          </div>
        </div>
        {pedido.tipo === "Entrega" && (
          <label><span style={css(rot)}>Taxa de entrega (R$)</span><input inputMode="decimal" value={taxa} onChange={(e) => setTaxa(e.target.value)} style={css(inp + " width:140px;")} /></label>
        )}
        <div style={css("display:flex; justify-content:space-between; font-size:14px; font-weight:800; background:#FAFAFB; border-radius:10px; padding:10px 12px;")}>
          <span>Novo total</span><span>{brl(Math.round((subtotal + taxaNum) * 100) / 100)}</span>
        </div>
        <div style={css("font-size:12px; color:#7A8090;")}>A alteração fica registrada no histórico do pedido, com o seu nome e o horário. Se o valor mudar, combine com o cliente antes de confirmar o pagamento.</div>
      </div>
    </Janela>
  );
}

export function ExcluirPedidoModal({ pedido, usuario, onClose, onExcluido }: { pedido: PedidoEncomenda; usuario: string; onClose: () => void; onExcluido?: () => void }) {
  const { excluirPedido } = useEncomendas();
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const confirmado = !antesDasTarefas(pedido.status);
  const excluir = async () => {
    if (motivo.trim().length < 3) { setErro("Informe o motivo da exclusão."); return; }
    setErro(null); setSalvando(true);
    const r = await excluirPedido(pedido.id, motivo, usuario);
    setSalvando(false);
    if (r) setErro(r); else { onExcluido?.(); onClose(); }
  };
  return (
    <Janela titulo={`Excluir pedido #${numeroPedido(pedido.id)}`} largura={460} onClose={onClose} rodape={<>
      {erro && <span style={css("flex:1; font-size:12.5px; color:#CC3338; font-weight:600;")}>{erro}</span>}
      <Botao onClick={onClose}>Cancelar</Botao>
      <Botao onClick={excluir} cor="#CC3338" disabled={salvando}>{salvando ? "Excluindo…" : "Excluir pedido"}</Botao>
    </>}>
      <div style={css("display:flex; flex-direction:column; gap:12px; font-size:13.5px; color:#5B6472; line-height:1.55;")}>
        <div><b style={css("color:#1B1B28;")}>{resumoItens(itensDoPedido(pedido))}</b> · {brl(pedido.total)} · {pedido.tipo} em {dataBR(pedido.data)} às {pedido.hora}</div>
        {confirmado && <div style={css("background:#FFF4DB; color:#7A5512; border-radius:10px; padding:9px 12px; font-size:12.5px;")}>Este pedido já está em <b>{pedido.status}</b>. As tarefas dele na Produção e na loja que ainda não foram concluídas também serão apagadas.</div>}
        <label><span style={css(rot)}>Motivo da exclusão *</span>
          <textarea autoFocus value={motivo} maxLength={500} rows={3} placeholder="Ex.: cliente fez o pedido duas vezes por engano" onChange={(e) => setMotivo(e.target.value)} style={css(inp + " resize:vertical;")} />
        </label>
        <div style={css("font-size:12px; color:#7A8090;")}>O pedido sai de Encomendas, da Agenda e da loja, mas fica guardado no histórico do contato com o motivo, o seu nome e o horário.</div>
      </div>
    </Janela>
  );
}

/** Linhas do histórico (de um pedido ou dos excluídos de um contato). */
export function HistoricoPedido({ logs }: { logs: LogPedido[] }) {
  if (!logs.length) return null;
  return (
    <div style={css("display:flex; flex-direction:column; gap:6px;")}>
      {logs.map((l) => (
        <div key={l.id} style={css("display:flex; gap:8px; align-items:flex-start; font-size:12px; line-height:1.45;")}>
          <span style={css(`flex:none; font-size:10.5px; font-weight:800; padding:2px 7px; border-radius:999px; background:${ACAO[l.acao].cor}1A; color:${ACAO[l.acao].cor}; margin-top:1px;`)}>{ACAO[l.acao].label}</span>
          <span style={css("flex:1; min-width:0; color:#3A3F4C;")}>
            <b>{l.usuario}</b> <span style={css("color:#9398A6;")}>· {dataHoraLog(l.em)}</span>
            <span style={css("display:block; color:#5B6472;")}>{l.detalhe}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

/** Pedidos excluídos de um contato: o retrato do pedido + quem excluiu, quando e o motivo. */
export function PedidosExcluidos({ logs }: { logs: LogPedido[] }) {
  const [aberto, setAberto] = useState(false);
  if (!logs.length) return null;
  return (
    <div>
      <Hoverable as="button" onClick={() => setAberto((a) => !a)} s={css("display:flex; align-items:center; gap:6px; border:none; background:none; padding:0; cursor:pointer; font-size:12px; font-weight:800; letter-spacing:.3px; text-transform:uppercase; color:#9398A6; margin:4px 0 8px;")} hover="color:#5B6472">
        <Svg size={12} sw={2.6} style={css(`transform:rotate(${aberto ? 90 : 0}deg); transition:transform .15s;`)}><path d="m9 6 6 6-6 6" /></Svg>
        Pedidos excluídos ({logs.length})
      </Hoverable>
      {aberto && (
        <div style={css("display:flex; flex-direction:column; gap:8px;")}>
          {logs.map((l) => (
            <div key={l.id} style={css("background:#fff; border:1px dashed #E2C4C7; border-radius:12px; padding:10px 12px;")}>
              {l.dados && (
                <div style={css("font-size:13px; font-weight:700; color:#5B6472; text-decoration:line-through; margin-bottom:6px;")}>
                  #{numeroPedido(l.pedidoId)} · {resumoItens(itensDoPedido(l.dados))} · {brl(l.dados.total)} · {l.dados.tipo} {dataBR(l.dados.data)} às {l.dados.hora}
                </div>
              )}
              <HistoricoPedido logs={[l]} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Exclui o contato e todos os pedidos dele (Administrador/Gerente), com motivo; tudo vai para o histórico. */
export function ExcluirContatoModal({ lead, pedidos, usuario, onClose, onExcluido }: { lead: Lead; pedidos: PedidoEncomenda[]; usuario: string; onClose: () => void; onExcluido?: () => void }) {
  const { excluirContato } = useEncomendas();
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const entregues = pedidos.filter((p) => p.status === "Entregue").length;
  const emAndamento = pedidos.filter((p) => p.status !== "Entregue" && p.status !== "Verificar pagamento").length;
  const excluir = async () => {
    if (motivo.trim().length < 3) { setErro("Informe o motivo da exclusão."); return; }
    setErro(null); setSalvando(true);
    const r = await excluirContato(lead.id, motivo, usuario);
    setSalvando(false);
    if (r) setErro(r); else { onClose(); onExcluido?.(); }
  };
  return (
    <Janela titulo={`Excluir contato ${lead.nome || ""}`.trim()} largura={480} onClose={onClose} rodape={<>
      {erro && <span style={css("flex:1; font-size:12.5px; color:#CC3338; font-weight:600;")}>{erro}</span>}
      <Botao onClick={onClose}>Cancelar</Botao>
      <Botao onClick={excluir} cor="#CC3338" disabled={salvando}>{salvando ? "Excluindo…" : "Excluir contato"}</Botao>
    </>}>
      <div style={css("display:flex; flex-direction:column; gap:12px; font-size:13.5px; color:#5B6472; line-height:1.55;")}>
        <div>O contato <b style={css("color:#1B1B28;")}>{lead.nome || "sem nome"}</b> sai de Encomendas, de Vendas e da Agenda{pedidos.length ? <>, junto com <b style={css("color:#1B1B28;")}>{pedidos.length} pedido{pedidos.length === 1 ? "" : "s"}</b> ({brl(pedidos.reduce((s, p) => s + p.total, 0))})</> : ""}.</div>
        {(emAndamento > 0 || entregues > 0) && (
          <div style={css("background:#FFF4DB; color:#7A5512; border-radius:10px; padding:9px 12px; font-size:12.5px;")}>
            {emAndamento > 0 && <>{emAndamento} pedido{emAndamento === 1 ? " já confirmado" : "s já confirmados"}: as tarefas ainda abertas na Produção e na loja serão apagadas. </>}
            {entregues > 0 && <>{entregues} pedido{entregues === 1 ? " entregue sai" : "s entregues saem"} do faturamento.</>}
          </div>
        )}
        <label><span style={css(rot)}>Motivo da exclusão *</span>
          <textarea autoFocus value={motivo} maxLength={500} rows={3} placeholder="Ex.: contato de teste / cadastro duplicado" onChange={(e) => setMotivo(e.target.value)} style={css(inp + " resize:vertical;")} />
        </label>
        <div style={css("font-size:12px; color:#7A8090;")}>Cada pedido fica guardado no histórico com o motivo, o seu nome e o horário.</div>
      </div>
    </Janela>
  );
}
