"use client";

import { useState } from "react";
import { useMensagemConfirmacao, useMudarStatusPedido } from "./useStatusPedido";
import { css } from "@/lib/css";
import { brl, foneBR } from "@/lib/format";
import { Svg } from "../ui/Svg";
import Hoverable from "../ui/Hoverable";
import Menu, { MenuItem } from "../ui/Menu";
import { useFecharComEsc } from "../ui/useFecharComEsc";
import { LinkWhatsapp } from "../ui/BotaoWhatsapp";
import { LinkPedidoCliente } from "./LinkAcompanhamento";
import { EditarPedidoModal, ExcluirContatoModal, ExcluirPedidoModal, HistoricoPedido, PedidosExcluidos } from "./EditarPedido";
import { useApp } from "../store";
import {
  LEAD_STATUS, podeEditarPedido, podeExcluirPedido, corLead, corPedido, dataBR, enderecoLinha, itensDoPedido, linkWhatsapp, numeroPedido, useEncomendas,
  type LeadStatus, type PedidoStatus,
} from "@/lib/encomendas";

const dataHora = (iso?: string) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", " às") : "—");

/** Drawer do contato (CRM, Contatos e Agenda): dados, funil e os pedidos dele. */
export default function LeadDetail({ leadId, pedidoAberto, canEdit, onClose }: {
  leadId: string;
  pedidoAberto?: string;
  canEdit: boolean;
  onClose: () => void;
}) {
  useFecharComEsc(true, onClose);
  const { leads, pedidos, logs, config, produtoDe, unidadeDe, setLeadStatus } = useEncomendas();
  const { mudar: setPedidoStatus, popup: popupStatus } = useMudarStatusPedido();
  const mensagemDe = useMensagemConfirmacao();
  const { workspace, currentUser, canEditPage, canSeeAll } = useApp();
  // Editar/excluir pedido: quem edita o CRM; excluir, só Administrador/Gerente (acesso total).
  const editaCrm = canEditPage("encomendas-crm");
  const [editando, setEditando] = useState<string | null>(null);
  const [excluindo, setExcluindo] = useState<string | null>(null);
  const [excluindoContato, setExcluindoContato] = useState(false);
  const excluidos = (logs ?? []).filter((l) => l.acao === "excluiu" && l.contatoId === leadId);
  const logsDe = (pedidoId: string) => (logs ?? []).filter((l) => l.pedidoId === pedidoId);
  const lead = leads.find((l) => l.id === leadId);
  const meus = pedidos.filter((p) => p.leadId === leadId).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
  const [aberto, setAberto] = useState<string | null>(pedidoAberto ?? (meus.length === 1 ? meus[0].id : null));
  if (!lead) return null;
  // Números de venda do cliente: faturamento = pedidos com pagamento confirmado.
  const pagos = meus.filter((p) => p.status !== "Verificar pagamento");
  const faturamento = pagos.reduce((s, p) => s + p.total, 0);
  const produtosComprados = pagos.reduce((s, p) => s + itensDoPedido(p).reduce((n, i) => n + i.quantidade, 0), 0);
  const proxima = meus.filter((p) => p.status !== "Entregue").sort((a, b) => `${a.data} ${a.hora}`.localeCompare(`${b.data} ${b.hora}`))[0];
  // Mensagem de confirmação: do pedido aberto; senão do mais recente ainda não entregue.
  const alvo = meus.find((p) => p.id === aberto) ?? meus.find((p) => p.status !== "Entregue") ?? meus[0];
  const msgWpp = alvo
    ? mensagemDe(alvo)
    : `Oi${lead.nome ? `, ${lead.nome.trim().split(/\s+/)[0]}` : ""}, tudo bem? Aqui é da ${workspace.nome || "Ju Budelon"}.`;
  const hrefWpp = linkWhatsapp(lead.numero, msgWpp);

  return (
    <>
      {popupStatus}
      {editando && meus.some((p) => p.id === editando) && <EditarPedidoModal pedido={meus.find((p) => p.id === editando)!} usuario={currentUser.nome} onClose={() => setEditando(null)} />}
      {excluindo && meus.some((p) => p.id === excluindo) && <ExcluirPedidoModal pedido={meus.find((p) => p.id === excluindo)!} usuario={currentUser.nome} onClose={() => setExcluindo(null)} onExcluido={() => setAberto(null)} />}
      {excluindoContato && <ExcluirContatoModal lead={lead} pedidos={meus} usuario={currentUser.nome} onClose={() => setExcluindoContato(false)} onExcluido={onClose} />}
      <div onClick={onClose} style={css("position:fixed; inset:0; z-index:62; background:rgba(20,24,40,.32);")} />
      <div className="m-drawer" style={css("position:fixed; top:0; right:0; bottom:0; z-index:63; background:#FAFAFB; box-shadow:-10px 0 44px rgba(20,24,40,.18); width:640px; max-width:96vw; display:flex; flex-direction:column;")}>
        <div style={css("flex:none; display:flex; align-items:center; gap:12px; padding:18px 22px; background:#fff; border-bottom:1px solid #ECEDF1;")}>
          <div style={css("flex:1; min-width:0;")}>
            <div style={css("display:flex; align-items:center; gap:8px; flex-wrap:wrap;")}>
              <h2 style={css("margin:0; font-size:20px; font-weight:800; letter-spacing:-.3px;")}>{lead.nome || foneBR(lead.numero)}</h2>
            </div>
            <div style={css("font-size:12.5px; color:#9398A6; font-weight:600; margin-top:2px;")}>Detalhes do contato</div>
          </div>
          <Hoverable as="button" onClick={onClose} title="Fechar" s={css("flex:none; width:34px; height:34px; border:1px solid #ECEDF1; background:#fff; border-radius:9px; cursor:pointer; display:flex; align-items:center; justify-content:center; color:#7A8090;")} hover="background:#F4F4F7"><Svg size={16} sw={2.2}><path d="M6 6l12 12M18 6 6 18" /></Svg></Hoverable>
        </div>

        <div style={css("flex:1; min-height:0; overflow-y:auto; padding:18px 22px 28px; display:flex; flex-direction:column; gap:14px;")}>
          <div style={css("display:grid; grid-template-columns:1fr 1fr; gap:12px;")}>
            <Stat titulo="Quantidade de pedidos" valor={String(meus.length)} sub={meus.length !== pagos.length ? `${meus.length - pagos.length} aguardando pagamento` : undefined} />
            <Stat titulo="Faturamento" valor={brl(faturamento)} sub={pagos.length ? `ticket médio ${brl(faturamento / pagos.length)}` : "nenhum pagamento confirmado"} />
            <Stat titulo="Produtos comprados" valor={String(produtosComprados)} sub="em pedidos pagos" />
            <Stat titulo="Próxima entrega" valor={proxima ? `${dataBR(proxima.data)} às ${proxima.hora}` : "—"} sub={proxima ? `${proxima.tipo}${proxima.tipo === "Retirada" && proxima.unidadeNome ? ` · ${proxima.unidadeNome}` : ""} · ${proxima.status}` : "nada pendente"} />
          </div>

          <div>
            <div style={css("font-size:12px; font-weight:800; letter-spacing:.3px; text-transform:uppercase; color:#9398A6; margin:4px 0 8px;")}>Pedidos do cliente</div>
            {meus.length === 0 && <div style={css("font-size:13px; color:#B6BAC4; background:#fff; border:1px solid #ECEDF1; border-radius:12px; padding:14px;")}>Nenhum pedido ainda.</div>}
            <div style={css("display:flex; flex-direction:column; gap:8px;")}>
              {meus.map((p) => {
                const itens = itensDoPedido(p);
                const ab = aberto === p.id;
                return (
                  <div key={p.id} style={css(`background:#fff; border:1px solid #ECEDF1; border-left:4px solid ${corPedido(p.status)}; border-radius:12px; overflow:hidden;`)}>
                    <Hoverable onClick={() => setAberto(ab ? null : p.id)} s={css("display:flex; align-items:flex-start; gap:12px; padding:12px 14px 8px; cursor:pointer;")} hover="background:#FAFAFB">
                      <div style={css("flex:1; min-width:0;")}>
                        <div style={css("display:flex; align-items:center; gap:8px; flex-wrap:wrap;")}>
                          <span style={css("font-size:14px; font-weight:800;")}>Pedido #{numeroPedido(p.id)}</span>
                          <span style={css(`font-size:11px; font-weight:700; padding:2px 8px; border-radius:999px; background:${corPedido(p.status)}1F; color:${corPedido(p.status)};`)}>{p.status}</span>
                        </div>
                        <div style={css("font-size:13px; color:#3A3F4C; font-weight:600; margin-top:4px; line-height:1.4;")}>{itens.map((i) => `${i.quantidade}× ${produtoDe(i.produtoId)?.nome ?? i.produtoNome}`).join(" · ")}</div>
                        <div style={css("font-size:12px; color:#7A8090; margin-top:3px;")}>{p.tipo}{p.tipo === "Retirada" && (p.unidadeNome ?? unidadeDe(p.unidadeId)?.nome) ? ` · ${p.unidadeNome ?? unidadeDe(p.unidadeId)?.nome}` : ""} · {dataBR(p.data)} às {p.hora}</div>
                      </div>
                      <div style={css("text-align:right; flex:none; display:flex; flex-direction:column; align-items:flex-end; gap:4px;")}>
                        <div style={css("font-size:15px; font-weight:800;")}>{brl(p.total)}</div>
                        <span style={css("font-size:11.5px; font-weight:700; color:#955C6B;")}>{ab ? "Fechar ▴" : "Detalhes ▾"}</span>
                      </div>
                    </Hoverable>
                    <div style={css("display:flex; align-items:center; gap:8px; padding:0 14px 12px; flex-wrap:wrap;")}>
                      <span style={css("font-size:12px; font-weight:700; color:#7A8090;")}>Link do pedido:</span>
                      <LinkPedidoCliente pedidoId={p.id} />
                    </div>
                    {ab && (
                      <div style={css("border-top:1px solid #F0F1F4; padding:10px 14px 12px; display:flex; flex-direction:column; gap:2px;")}>
                        <Linha k="Status do pedido" v={
                          <span style={css("display:inline-flex; align-items:center; gap:8px; flex-wrap:wrap;")}>
                            <Seletor disabled={!canEdit || p.status !== "Verificar pagamento"} valor={p.status} cor={corPedido(p.status)} opcoes={[{ v: "Verificar pagamento", cor: corPedido("Verificar pagamento") }, { v: "Confirmado com o cliente", cor: corPedido("Confirmado com o cliente") }]} onChange={(v) => setPedidoStatus(p.id, v as PedidoStatus)} />
                            {p.status !== "Verificar pagamento" && <span style={css("font-size:11.5px; color:#9398A6; font-weight:600;")}>muda sozinho pela Produção e pela loja</span>}
                          </span>
                        } />
                        <Linha k={itens.length > 1 ? `Itens (${itens.length})` : "Itens"} v={
                          <span style={css("display:flex; flex-direction:column; gap:6px;")}>
                            {itens.map((i, k) => (
                              <span key={k}>
                                {i.quantidade}× {produtoDe(i.produtoId)?.nome ?? i.produtoNome} <span style={css("color:#7A8090; font-weight:600;")}>({brl(i.preco)} cada)</span>
                                {i.mensagem && <span style={css("display:block; margin-top:2px; font-size:12px; color:#7A5512; background:#FFF8E6; border-radius:6px; padding:3px 7px;")}>Obs.: {i.mensagem}</span>}
                              </span>
                            ))}
                          </span>
                        } />
                        <Linha k="Subtotal" v={brl(p.subtotal)} />
                        {p.taxa > 0 && <Linha k="Taxa de entrega" v={brl(p.taxa)} />}
                        <Linha k="Total" v={brl(p.total)} />
                        <Linha k="Pagamento" v="PIX" />
                        <Linha k="Modalidade" v={p.tipo} />
                        {p.tipo === "Retirada" && <Linha k="Loja" v={p.unidadeNome ?? unidadeDe(p.unidadeId)?.nome ?? "—"} />}
                        {p.tipo === "Entrega" && <Linha k="Endereço" v={enderecoLinha(p.endereco)} />}
                        <Linha k={p.tipo === "Entrega" ? "Entrega em" : "Retirada em"} v={`${dataBR(p.data)} às ${p.hora}`} />
                        <Linha k="Registrado em" v={`${dataHora(p.criadoEm)}${p.origem === "autoatendimento" ? " · autoatendimento" : ""}`} />
                        {logsDe(p.id).length > 0 && (
                          <div style={css("margin-top:8px; padding-top:10px; border-top:1px dashed #ECEDF1;")}>
                            <div style={css("font-size:11.5px; font-weight:800; letter-spacing:.3px; text-transform:uppercase; color:#9398A6; margin-bottom:6px;")}>Histórico</div>
                            <HistoricoPedido logs={logsDe(p.id)} />
                          </div>
                        )}
                        {editaCrm && (podeEditarPedido(p) || (canSeeAll && podeExcluirPedido(p))) && (
                          <div style={css("display:flex; gap:8px; flex-wrap:wrap; margin-top:10px;")}>
                            {podeEditarPedido(p) && <Hoverable as="button" onClick={() => setEditando(p.id)} s={css("display:inline-flex; align-items:center; gap:6px; border:1px solid #E2E3E9; background:#fff; color:#3A3F4C; cursor:pointer; font-size:12.5px; font-weight:700; padding:7px 12px; border-radius:9px;")} hover="background:#F4F4F7"><Svg size={14} sw={2.2}><path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" /></Svg>Editar pedido</Hoverable>}
                            {canSeeAll && podeExcluirPedido(p) && <Hoverable as="button" onClick={() => setExcluindo(p.id)} s={css("display:inline-flex; align-items:center; gap:6px; border:1px solid #F3D3D5; background:#fff; color:#CC3338; cursor:pointer; font-size:12.5px; font-weight:700; padding:7px 12px; border-radius:9px;")} hover="background:#FDECEC"><Svg size={14} sw={2.2}><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></Svg>Excluir pedido</Hoverable>}
                          </div>
                        )}
                        {editaCrm && !podeEditarPedido(p) && podeExcluirPedido(p) && (
                          <div style={css("font-size:11.5px; color:#9398A6; margin-top:6px;")}>Depois do pagamento confirmado o pedido não é mais editado (já gerou as tarefas). {canSeeAll ? "Se estiver errado, exclua e registre de novo." : "Se estiver errado, peça a um Administrador para excluir."}</div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {excluidos.length > 0 && <div style={css("margin-top:12px;")}><PedidosExcluidos logs={excluidos} /></div>}
            {!config.pixChave && meus.some((p) => p.status === "Verificar pagamento") && (
              <div style={css("margin-top:10px; font-size:12px; color:#7A8090;")}>Confirmou o PIX? Mude o pedido para <b>Confirmado com o cliente</b>: o WhatsApp abre com a mensagem de confirmação pronta e o pedido entra na fila de produção. Depois o status anda sozinho: <b>Em produção</b> (Produção começou), <b>Pronto para retirada</b> (loja recebeu) e <b>Entregue</b> (loja entregou).</div>
            )}
          </div>

          <Card titulo="Contato">
            <Linha k="Nome" v={lead.nome || "—"} />
            <Linha k="Telefone" v={
              <span style={css("display:inline-flex; align-items:center; gap:8px;")}>
                {foneBR(lead.numero)}
                {hrefWpp && <LinkWhatsapp href={hrefWpp} mensagem={msgWpp} para={lead.nome || foneBR(lead.numero)} size={26} />}
              </span>
            } />
          </Card>

          <Card titulo="Atividade">
            <Linha k="Status" v={
              <Seletor disabled={!canEdit} valor={lead.status} cor={corLead(lead.status)} opcoes={LEAD_STATUS.map((s) => ({ v: s.key, cor: s.cor }))} onChange={(v) => setLeadStatus(lead.id, v as LeadStatus)} />
            } />
            <Linha k="Último contato" v={dataHora(lead.ultimoContato)} />
            <Linha k="Criado em" v={dataHora(lead.criadoEm)} />
          </Card>

          {canSeeAll && canEdit && (
            <div style={css("display:flex; align-items:center; gap:10px; flex-wrap:wrap; border:1px dashed #F3D3D5; border-radius:12px; padding:12px 14px; background:#fff;")}>
              <div style={css("flex:1; min-width:200px; font-size:12.5px; color:#7A8090;")}><b style={css("color:#3A3F4C;")}>Excluir contato</b> — apaga o cliente e todos os pedidos dele. Tudo fica registrado no histórico, com o motivo.</div>
              <Hoverable as="button" onClick={() => setExcluindoContato(true)} s={css("display:inline-flex; align-items:center; gap:6px; border:1px solid #F3D3D5; background:#fff; color:#CC3338; cursor:pointer; font-size:12.5px; font-weight:700; padding:7px 12px; border-radius:9px;")} hover="background:#FDECEC"><Svg size={14} sw={2.2}><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></Svg>Excluir contato</Hoverable>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function Stat({ titulo, valor, sub }: { titulo: string; valor: string; sub?: string }) {
  return (
    <div style={css("background:#fff; border:1px solid #ECEDF1; border-radius:12px; padding:12px 14px;")}>
      <div style={css("font-size:12px; font-weight:700; color:#9398A6;")}>{titulo}</div>
      <div style={css("font-size:20px; font-weight:800; margin-top:3px; font-variant-numeric:tabular-nums;")}>{valor}</div>
      {sub && <div style={css("font-size:11.5px; color:#9398A6; margin-top:2px;")}>{sub}</div>}
    </div>
  );
}

function Card({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div style={css("background:#fff; border:1px solid #ECEDF1; border-radius:12px; padding:12px 14px;")}>
      <div style={css("font-size:12px; font-weight:800; letter-spacing:.3px; text-transform:uppercase; color:#9398A6; margin-bottom:6px;")}>{titulo}</div>
      <div style={css("display:flex; flex-direction:column; gap:2px;")}>{children}</div>
    </div>
  );
}

function Linha({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div style={css("display:flex; align-items:center; gap:12px; padding:5px 0; font-size:13px;")}>
      <span style={css("width:112px; flex:none; color:#7A8090; font-weight:600;")}>{k}</span>
      <span style={css("flex:1; min-width:0; color:#1B1B28; font-weight:600; word-break:break-word;")}>{v}</span>
    </div>
  );
}

/** Pílula colorida com menu de opções (status / responsável). */
export function Seletor({ valor, cor, opcoes, onChange, disabled }: { valor: string; cor: string; opcoes: { v: string; cor: string }[]; onChange: (v: string) => void; disabled?: boolean }) {
  const pilula = (tg?: () => void) => (
    <span onClick={(e) => { e.stopPropagation(); tg?.(); }} style={css(`display:inline-flex; align-items:center; gap:6px; font-size:12px; font-weight:700; padding:4px 10px; border-radius:999px; background:${cor}1F; color:${cor}; cursor:${disabled ? "default" : "pointer"}; white-space:nowrap;`)}>
      <span style={css(`width:7px; height:7px; border-radius:50%; background:${cor};`)} />{valor}
      {!disabled && <Svg size={11} sw={2.6} style={css("opacity:.7;")}><path d="m6 9 6 6 6-6" /></Svg>}
    </span>
  );
  if (disabled) return pilula();
  // O menu abre num portal, mas o clique ainda borbulha pela árvore do React: sem o
  // stopPropagation, escolher um status dentro de um cartão abriria o drawer do cartão.
  return (
    <span onClick={(e) => e.stopPropagation()} style={{ display: "inline-flex" }}>
      <Menu z={210} width={200} trigger={(tg) => pilula(tg)}>
        {(c) => opcoes.map((o) => (
          <MenuItem key={o.v} checked={o.v === valor} onClick={() => { onChange(o.v); c(); }}>
            <span style={css(`width:9px; height:9px; border-radius:50%; flex:none; background:${o.cor};`)} />
            <span style={{ flex: 1 }}>{o.v}</span>
          </MenuItem>
        ))}
      </Menu>
    </span>
  );
}
