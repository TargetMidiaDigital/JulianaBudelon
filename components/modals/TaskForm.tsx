"use client";

import { useFecharComEsc } from "../ui/useFecharComEsc";
import { useEffect, useState } from "react";
import { css } from "@/lib/css";
import { TODAY } from "@/lib/format";
import { prioInfo, statusInfo } from "@/lib/theme";
import type { Prioridade, Task, TaskStatus } from "@/lib/types";
import { Avatar } from "../ui/bits";
import { Svg } from "../ui/Svg";
import Hoverable from "../ui/Hoverable";
import Menu, { MenuItem } from "../ui/Menu";
import DatePicker from "../ui/DatePicker";
import CommentEditor from "../ui/CommentEditor";
import { PRIO_ORDER, gestorOf, responsaveisDoScope, statusEscolhiveis, useApp } from "../store";
import { categoriaDaPage, pageSemEtapaDoMeio, pageSemProducao } from "@/lib/tarefas";
import { LOCAIS_ESTOQUE, corDaCategoria, corDoLocal, parseQuantidade } from "@/lib/estoque";

/** Tipos de tarefa oferecidos no formulário (a lista pode ser agrupada por tipo). */
// Por enquanto só "Produção" (é o tipo das tarefas geradas pela Ordem de Serviço); os demais entram quando a operação pedir.
export const TIPOS_TAREFA = ["Produção", "Expedição", "Recebimento"];

const pad = (n: number) => String(n).padStart(2, "0");
const hojeBR = () => { const d = new Date(); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
const horaBR = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

export default function TaskForm() {
  const { taskFormOpen, setTaskFormOpen, team, produtos, addTask, taskFormPrefill, setTaskFormPrefill, currentUser, screen, ownScopeOnly, canSeeAll, lojasRestritas } = useApp();
  const statusOpts = statusEscolhiveis(canSeeAll, pageSemEtapaDoMeio(screen)); // sem "Atrasada"; Expedição sem "Em produção"
  const [titulo, setTitulo] = useState("");
  const [resp, setResp] = useState<string | null>(currentUser.id || null);
  const [prio, setPrio] = useState<Prioridade | null>(null);
  const [tipo, setTipo] = useState<string>("");
  const [produtoId, setProdutoId] = useState("");
  const [quantidade, setQuantidade] = useState("");
  const [status, setStatus] = useState<TaskStatus>("verificar");
  const [venc, setVenc] = useState("");
  const [vencHora, setVencHora] = useState("");
  const [obs, setObs] = useState("");
  // Expedição: a loja que recebe o envio e os produtos com a quantidade (vira a conferência da tarefa).
  const exped = screen === "expedicao";
  const [loja, setLoja] = useState("");
  const [linhas, setLinhas] = useState<{ produtoId: string; qtd: string }[]>([{ produtoId: "", qtd: "" }]);
  // Popup de confirmação (resumo da tarefa criada) — exibido após criar.
  const [criada, setCriada] = useState<{ titulo: string; respNome: string; respIni?: string; respCor?: string; respFoto?: string } | null>(null);

  // Pré-preenchimento (cliente/responsável vindos de outra tela).
  useEffect(() => {
    if (taskFormOpen && taskFormPrefill) {
      if (taskFormPrefill.gestor !== undefined) setResp(taskFormPrefill.gestor ?? null);
      setTaskFormPrefill(null);
    }
  }, [taskFormOpen, taskFormPrefill, setTaskFormPrefill]);

  // Hook ANTES do return antecipado (regra dos hooks).
  useFecharComEsc(taskFormOpen, () => close());
  if (!taskFormOpen) return null;

  const reset = () => {
    setTitulo(""); setResp(currentUser.id || null); setPrio(null); setTipo(""); setProdutoId(""); setQuantidade("");
    setStatus("verificar"); setVenc(""); setVencHora(""); setObs(""); setLoja(""); setLinhas([{ produtoId: "", qtd: "" }]);
  };
  const close = () => { setTaskFormOpen(false); reset(); };
  const fecharCriada = () => { setCriada(null); close(); };

  const respM = resp ? gestorOf(team, resp) : undefined;
  const produtoSel = produtoId ? produtos.find((p) => p.id === produtoId) : undefined;
  const lojaSel = LOCAIS_ESTOQUE.find((l) => l.id === loja);
  const linhasOk = linhas.filter((l) => l.produtoId && (parseQuantidade(l.qtd) ?? 0) > 0);
  // Expedição: nome automático "Expedição - Loja - data" se ficar em branco.
  const tituloFinal = titulo.trim() || (exped && lojaSel ? `Expedição - ${lojaSel.label} - ${venc || hojeBR()}` : "");
  const valido = !!tituloFinal && !!resp && !!prio && !!venc && (!exped || (!!loja && linhasOk.length > 0));

  const submit = () => {
    if (!valido || !prio || !resp) return;
    const categoria = categoriaDaPage(screen); // Produção ou Expedição, conforme a tela aberta
    const tipoFinal = tipo || (screen === "expedicao" ? "Expedição" : screen === "unidades" ? "Recebimento" : screen === "lojas-encomendas" ? "Encomenda" : undefined);

    const t: Task = {
      id: `t-${Date.now()}`,
      titulo: tituloFinal,
      gestor: resp,
      status,
      prio,
      tipo: tipoFinal,
      categoria,
      criada: hojeBR(),
      criadaHora: horaBR(),
      venc,
      vencHora: vencHora || undefined,
      desc: obs || undefined,
      produtoId: !pageSemProducao(screen) && produtoId ? produtoId : undefined,
      quantidade: !pageSemProducao(screen) && produtoId ? parseQuantidade(quantidade) ?? 0 : undefined,
      conferencia: exped
        ? linhasOk.map((l) => ({ produtoId: l.produtoId, pedido: parseQuantidade(l.qtd) ?? 0 }))
        : !pageSemProducao(screen) && produtoId ? [{ produtoId, pedido: parseQuantidade(quantidade) ?? 0 }] : undefined,
      // Usuário de uma loja só (ex.: Loja Pagani): a tarefa nasce na loja dele.
      local: exped ? loja : lojasRestritas.length === 1 ? lojasRestritas[0] : undefined,
    };
    addTask(t);
    setCriada({
      titulo: t.titulo,
      respNome: respM?.nome ?? "—", respIni: respM?.ini, respCor: respM?.cor, respFoto: respM?.foto,
    });
  };

  return (
    <>
      <div onClick={close} style={css("position:fixed; inset:0; z-index:64; background:rgba(20,24,40,.32);")} />
      <div className="m-drawer" style={css("position:fixed; top:0; right:0; bottom:0; z-index:65; background:#fff; box-shadow:-10px 0 44px rgba(20,24,40,.18); width:720px; max-width:96vw; display:flex; flex-direction:column; overflow:hidden;")}>
        <div style={css("display:flex; align-items:center; gap:10px; padding:18px 24px; border-bottom:1px solid #ECEDF1;")}>
          <h2 style={css("margin:0; font-size:18px; font-weight:800; letter-spacing:-0.3px;")}>Nova tarefa</h2>
          <span style={{ flex: 1 }} />
          <Hoverable as="button" onClick={close} s={css("width:32px; height:32px; flex:none; border:1px solid #ECEDF1; background:#fff; border-radius:9px; cursor:pointer; display:flex; align-items:center; justify-content:center; color:#7A8090;")} hover="background:#F4F4F7"><Svg size={16} sw={2.2}><path d="M6 6l12 12M18 6 6 18" /></Svg></Hoverable>
        </div>
        <div style={css("flex:1; min-height:0; overflow-y:auto; padding:22px 24px; display:flex; flex-direction:column; gap:18px;")}>
          <div style={css("background:#F7F8FA; border:1px solid #ECEDF1; border-radius:12px; padding:14px 16px; display:flex; gap:12px;")}>
            <span style={css("flex:none; width:30px; height:30px; border-radius:8px; background:#EAF0FE; color:#2563EB; display:flex; align-items:center; justify-content:center;")}>
              <Svg size={16} sw={2.2}><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></Svg>
            </span>
            <div style={css("min-width:0;")}>
              <div style={css("font-size:14px; font-weight:800; color:#1B1B28; letter-spacing:-0.2px; margin-bottom:4px;")}>Registre uma nova demanda para o time</div>
              <div style={css("font-size:13px; line-height:1.55; color:#7A8090;")}>Preencha os campos abaixo e detalhe o pedido na descrição.<br />Quanto mais contexto — o que precisa, prazo, links e imagens —, mais rápido e certeiro o time executa.</div>
            </div>
          </div>
          <div className="m-grid-1" style={css("display:grid; grid-template-columns:1fr 1fr; gap:18px 22px;")}>
          <Field label="Nome" req={!exped} full>
            <input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder={exped ? (lojaSel ? `Em branco: Expedição - ${lojaSel.label} - data` : "Em branco: Expedição - Loja - data") : "Ex: Otimizar campanha de mensagens"} style={css(inp)} />
          </Field>
          <Field label="Responsável" req>
            {ownScopeOnly ? (
              <div style={css(`display:flex; align-items:center; gap:8px; border:1px solid #E2E3E9; border-radius:10px; padding:9px 13px; background:#F7F7F9; font-size:13.5px; font-weight:600; color:#1B1B28;`)}>
                {respM && <Avatar ini={respM.ini} cor={respM.cor} src={respM.foto} size={24} fontSize={10} />}<span style={{ flex: 1 }}>{respM?.nome ?? "—"}</span>
              </div>
            ) : (
              <Menu trigger={(tg) => (
                <SelectBox onClick={tg} placeholder={!respM}>
                  {respM ? <><Avatar ini={respM.ini} cor={respM.cor} src={respM.foto} size={24} fontSize={10} /><span style={{ flex: 1 }}>{respM.nome}</span></> : <span style={{ flex: 1 }}>Selecionar responsável</span>}
                </SelectBox>
              )} z={70} width={260}>
                {(c) => responsaveisDoScope(team, "operacional").map((m) => (<MenuItem key={m.id} checked={resp === m.id} onClick={() => { setResp(m.id); c(); }}><Avatar ini={m.ini} cor={m.cor} src={m.foto} size={24} fontSize={10} /><span style={{ flex: 1 }}>{m.nome}</span></MenuItem>))}
              </Menu>
            )}
          </Field>
          <Field label="Urgência" req>
            <Menu trigger={(tg) => (
              <SelectBox onClick={tg} placeholder={!prio}>
                {prio ? <><Svg size={15} stroke={prioInfo[prio].dot}><path d="M5 21V4h11l-2.2 4 2.2 4H5" /></Svg><span style={{ flex: 1, color: prioInfo[prio].fg, fontWeight: 700 }}>{prioInfo[prio].label}</span></> : <span style={{ flex: 1 }}>Selecionar urgência</span>}
              </SelectBox>
            )} z={70} width={220}>
              {(c) => PRIO_ORDER.map((p) => (<MenuItem key={p} checked={prio === p} onClick={() => { setPrio(p); c(); }}><Svg size={14} stroke={prioInfo[p].dot}><path d="M5 21V4h11l-2.2 4 2.2 4H5" /></Svg><span style={{ flex: 1 }}>{prioInfo[p].label}</span></MenuItem>))}
            </Menu>
          </Field>
          {!pageSemProducao(screen) && (
            <Field label="Produto">
              <Menu trigger={(tg) => (
                <SelectBox onClick={tg} placeholder={!produtoSel}>
                  {produtoSel && <span style={css(`width:8px; height:8px; border-radius:50%; background:${corDaCategoria(produtoSel.categoria)};`)} />}
                  <span style={{ flex: 1 }}>{produtoSel?.nome ?? "Selecionar produto (opcional)"}</span>
                </SelectBox>
              )} z={70} width={300} popStyle="max-height:320px; overflow-y:auto;">
                {(c) => (
                  <>
                    <MenuItem checked={!produtoId} onClick={() => { setProdutoId(""); c(); }}><span style={{ flex: 1, color: "#9398A6" }}>— Nenhum —</span></MenuItem>
                    {[...produtos].sort((a, b) => a.nome.localeCompare(b.nome, "pt")).map((p) => (
                      <MenuItem key={p.id} checked={produtoId === p.id} onClick={() => { setProdutoId(p.id); if (!titulo.trim()) setTitulo(p.nome); c(); }}>
                        <span style={css(`width:9px; height:9px; border-radius:50%; background:${corDaCategoria(p.categoria)};`)} /><span style={{ flex: 1 }}>{p.nome}</span><span style={css("font-size:11px; color:#9398A6;")}>{p.categoria}</span>
                      </MenuItem>
                    ))}
                  </>
                )}
              </Menu>
            </Field>
          )}
          {!pageSemProducao(screen) && (
            <Field label="Quantidade">
              <input value={quantidade} onChange={(e) => setQuantidade(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" placeholder="0" disabled={!produtoId} style={{ ...css(inp), opacity: produtoId ? 1 : 0.55 }} />
              <p style={css("margin:5px 0 0; font-size:11.5px; color:#9398A6;")}>Ao concluir a tarefa, soma no estoque da Fábrica.</p>
            </Field>
          )}
          {exped && (
            <Field label="Loja (destino do envio)" req full>
              <div style={css("display:flex; gap:6px; flex-wrap:wrap;")}>
                {LOCAIS_ESTOQUE.filter((l) => l.id !== "fabrica" && (!lojasRestritas.length || lojasRestritas.includes(l.id))).map((l) => {
                  const on = loja === l.id;
                  return (
                    <button key={l.id} type="button" onClick={() => setLoja(l.id)}
                      style={css(`display:inline-flex; align-items:center; gap:7px; cursor:pointer; font-size:13px; font-weight:700; padding:8px 13px; border-radius:10px; border:1.5px solid ${on ? corDoLocal(l.id) : "#E2E3E9"}; background:${on ? corDoLocal(l.id) + "14" : "#fff"}; color:${on ? "#1B1B28" : "#5B6472"};`)}>
                      <span style={css(`width:8px; height:8px; border-radius:50%; background:${corDoLocal(l.id)};`)} />{l.label}
                    </button>
                  );
                })}
              </div>
            </Field>
          )}
          {exped && (
            <Field label="Produtos e quantidades" req full>
              <div style={css("border:1px solid #ECEDF1; border-radius:12px; overflow:hidden;")}>
                {linhas.map((l, i) => {
                  const p = produtos.find((x) => x.id === l.produtoId);
                  return (
                    <div key={i} style={css(`display:flex; align-items:center; gap:8px; padding:8px 10px; ${i ? "border-top:1px solid #F4F5F7;" : ""}`)}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <Menu trigger={(tg) => (
                          <SelectBox onClick={tg} placeholder={!p}>
                            {p && <span style={css(`width:8px; height:8px; border-radius:50%; background:${corDaCategoria(p.categoria)};`)} />}
                            <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p?.nome ?? "Selecionar produto"}</span>
                          </SelectBox>
                        )} z={70} width={300} popStyle="max-height:320px; overflow-y:auto;">
                          {(c) => [...produtos].sort((a, b) => a.nome.localeCompare(b.nome, "pt")).map((x) => (
                            <MenuItem key={x.id} checked={l.produtoId === x.id} onClick={() => { setLinhas((ls) => ls.map((y, j) => (j === i ? { ...y, produtoId: x.id } : y))); c(); }}>
                              <span style={css(`width:9px; height:9px; border-radius:50%; background:${corDaCategoria(x.categoria)};`)} /><span style={{ flex: 1 }}>{x.nome}</span><span style={css("font-size:11px; color:#9398A6;")}>{x.categoria}</span>
                            </MenuItem>
                          ))}
                        </Menu>
                      </div>
                      <input value={l.qtd} onChange={(e) => { const v = e.target.value.replace(/[^\d]/g, ""); setLinhas((ls) => ls.map((y, j) => (j === i ? { ...y, qtd: v } : y))); }}
                        inputMode="numeric" placeholder="Qtd." aria-label={`Quantidade ${i + 1}`} style={{ ...css(inp), width: 84, textAlign: "right" }} />
                      {linhas.length > 1 && (
                        <button type="button" aria-label="Remover produto" onClick={() => setLinhas((ls) => ls.filter((_, j) => j !== i))}
                          style={css("flex:none; width:32px; height:32px; border:1px solid #ECEDF1; background:#fff; border-radius:8px; cursor:pointer; color:#9398A6;")}>×</button>
                      )}
                    </div>
                  );
                })}
                <div style={css("padding:8px 10px; border-top:1px solid #F4F5F7; display:flex; align-items:center; gap:10px; background:#FAFAFB;")}>
                  <button type="button" onClick={() => setLinhas((ls) => [...ls, { produtoId: "", qtd: "" }])}
                    style={css("border:none; background:transparent; cursor:pointer; color:#955C6B; font-size:13px; font-weight:800;")}>+ Adicionar produto</button>
                  <span style={{ flex: 1 }} />
                  <span style={css("font-size:12px; color:#7A8090; font-weight:700;")}>{linhasOk.reduce((s, l) => s + (parseQuantidade(l.qtd) ?? 0), 0)} un. a separar</span>
                </div>
              </div>
              <p style={css("margin:5px 0 0; font-size:11.5px; color:#9398A6;")}>Ao concluir, a expedição registra o que foi separado de cada produto (como nas expedições da reposição).</p>
            </Field>
          )}
          <Field label="Tipo">
            <Menu trigger={(tg) => (
              <SelectBox onClick={tg} placeholder={!tipo}>
                <span style={{ flex: 1 }}>{tipo || "Selecionar tipo (opcional)"}</span>
              </SelectBox>
            )} z={70} width={220}>
              {(c) => (
                <>
                  <MenuItem checked={!tipo} onClick={() => { setTipo(""); c(); }}><span style={{ flex: 1, color: "#9398A6" }}>Sem tipo</span></MenuItem>
                  {TIPOS_TAREFA.map((tp) => (<MenuItem key={tp} checked={tipo === tp} onClick={() => { setTipo(tp); c(); }}><span style={{ flex: 1 }}>{tp}</span></MenuItem>))}
                </>
              )}
            </Menu>
          </Field>
          <Field label="Status" req>
            <Menu trigger={(tg) => (
              <SelectBox onClick={tg}>
                <span style={css(`width:8px; height:8px; border-radius:50%; background:${statusInfo[status].dot};`)} /><span style={{ flex: 1 }}>{statusInfo[status].label}</span>
              </SelectBox>
            )} z={70} width={220}>
              {(c) => statusOpts.map((s) => (<MenuItem key={s} checked={status === s} onClick={() => { setStatus(s); c(); }}><span style={css(`width:8px; height:8px; border-radius:50%; background:${statusInfo[s].dot};`)} /><span style={{ flex: 1 }}>{statusInfo[s].label}</span></MenuItem>))}
            </Menu>
          </Field>
          <Field label="Vencimento" req full>
            <DatePicker
              date={venc}
              time={vencHora || undefined}
              align="left"
              z={300}
              minDate={TODAY}
              onSave={(d, t) => { setVenc(d); setVencHora(t); }}
              trigger={(toggle) => (
                <SelectBox onClick={toggle} placeholder={!venc}>
                  <Svg size={15} stroke="#9398A6"><rect x="3" y="4.5" width="18" height="16" rx="2.2" /><path d="M3 9h18M8 3v3M16 3v3" /></Svg>
                  <span style={{ flex: 1 }}>{venc ? `${venc}${vencHora ? ` às ${vencHora}` : ""}` : "Selecionar data de vencimento"}</span>
                </SelectBox>
              )}
            />
          </Field>
          </div>
          <div style={css("flex:1; min-height:160px; display:flex; flex-direction:column;")}>
            <label style={css("display:block; font-size:13px; font-weight:700; margin-bottom:6px;")}>Descrição</label>
            <div style={css("flex:1; min-height:0;")}>
              <CommentEditor taskId="nova-tarefa" fill hideActions placeholder="Detalhes, contexto, imagens ou vídeos… (arraste aqui)" onChange={(html) => setObs(html)} />
            </div>
          </div>
        </div>
        <div style={css("flex:none; padding:16px 24px; border-top:1px solid #ECEDF1; display:flex; flex-direction:column; gap:10px;")}>
          <div style={css("display:flex; gap:10px;")}>
            <Hoverable as="button" onClick={close} s={css("border:1px solid #E2E3E9; cursor:pointer; background:#fff; color:#5B6472; font-weight:700; font-size:14px; padding:13px 20px; border-radius:11px;")} hover="background:#F4F4F7">Cancelar</Hoverable>
            <Hoverable as="button" onClick={submit} {...{ disabled: !valido }} s={css(`flex:1; border:none; cursor:${valido ? "pointer" : "not-allowed"}; opacity:${valido ? 1 : 0.5}; background:#1B1B28; color:#fff; font-weight:700; font-size:14px; padding:13px; border-radius:11px;`)} hover={valido ? "filter:brightness(1.15)" : undefined}>Criar tarefa</Hoverable>
          </div>
        </div>
      </div>

      {criada && (
        <>
          <div onClick={fecharCriada} style={css("position:fixed; inset:0; z-index:80; background:rgba(20,24,40,.42);")} />
          <div style={css("position:fixed; top:50%; left:50%; transform:translate(-50%,-50%); z-index:81; background:#fff; border:1px solid #E2E3E9; border-radius:18px; box-shadow:0 24px 70px rgba(20,24,40,.32); width:420px; max-width:94vw; overflow:hidden;")}>
            <div style={css("display:flex; flex-direction:column; align-items:center; text-align:center; padding:26px 24px 8px;")}>
              <span style={css("width:52px; height:52px; border-radius:50%; background:#E7F6EC; color:#1B7F4D; display:flex; align-items:center; justify-content:center; margin-bottom:14px;")}>
                <Svg size={26} sw={2.4}><path d="M20 6 9 17l-5-5" /></Svg>
              </span>
              <div style={css("font-size:17px; font-weight:800; letter-spacing:-0.3px; color:#1B1B28;")}>Tarefa criada com sucesso!</div>
              <div style={css("font-size:13.5px; color:#7A8090; margin-top:4px; line-height:1.5;")}>{criada.titulo}</div>
            </div>
            <div style={css("padding:14px 22px 4px; display:flex; flex-direction:column; gap:12px;")}>
              <div style={css("display:flex; align-items:center; gap:11px;")}>
                <span style={css("font-size:11px; font-weight:800; letter-spacing:0.4px; color:#A6AAB6; text-transform:uppercase; width:92px; flex:none;")}>Responsável</span>
                <span style={css("display:flex; align-items:center; gap:8px; min-width:0;")}>
                  <Avatar ini={criada.respIni ?? "?"} cor={criada.respCor ?? "#9398A6"} src={criada.respFoto} size={26} fontSize={11} />
                  <span style={css("font-size:14px; font-weight:700; color:#1B1B28; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;")}>{criada.respNome}</span>
                </span>
              </div>
            </div>
            <div style={css("padding:18px 22px 20px;")}>
              <Hoverable as="button" onClick={fecharCriada} s={css("width:100%; border:none; cursor:pointer; background:#1B1B28; color:#fff; font-weight:700; font-size:14px; padding:12px; border-radius:11px;")} hover="filter:brightness(1.15)">Concluir</Hoverable>
            </div>
          </div>
        </>
      )}
    </>
  );
}

const inp = "width:100%; box-sizing:border-box; border:1px solid #E2E3E9; border-radius:10px; font-size:13.5px; padding:11px 13px; outline:none;";

function Field({ label, req, full, children }: { label: string; req?: boolean; full?: boolean; children: React.ReactNode }) {
  return (
    <div style={full ? { gridColumn: "1 / -1" } : undefined}>
      <label style={css("display:block; font-size:13px; font-weight:700; margin-bottom:6px;")}>{label} {req && <span style={{ color: "#E5484D" }}>*</span>}</label>
      {children}
    </div>
  );
}

function SelectBox({ onClick, placeholder, children }: { onClick: () => void; placeholder?: boolean; children: React.ReactNode }) {
  return (
    <div onClick={onClick} style={css(`display:flex; align-items:center; gap:8px; cursor:pointer; border:1px solid #E2E3E9; border-radius:10px; padding:9px 13px; background:#fff; font-size:13.5px; font-weight:600; color:${placeholder ? "#9398A6" : "#1B1B28"};`)}>
      {children}
      <Svg size={13} sw={2.4} stroke="#9398A6"><path d="m6 9 6 6 6-6" /></Svg>
    </div>
  );
}
