"use client";

import { useEffect, useRef, useState } from "react";
import { css } from "@/lib/css";
import { BG_GRADIENT } from "@/lib/theme";
import { AppProvider, useApp } from "./store";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";
import ListaView from "./screens/ListaView";
import LojaEncomendas from "./screens/LojaEncomendas";
import Indicadores from "./screens/Indicadores";
import Pedidos from "./screens/Pedidos";
import Estoque from "./screens/Estoque";
import BancoTalentos from "./screens/BancoTalentos";
import Vagas from "./screens/Vagas";
import AgenteIA from "./screens/AgenteIA";
import Config from "./screens/Config";
import ContasPagar from "./screens/ContasPagar";
import LinkBioPainel from "./screens/LinkBio";
import Treinamentos from "./screens/Treinamentos";
import { pedirAbaConfig } from "@/lib/abaConfig";
import EncAutoatendimento from "./screens/EncAutoatendimento";
import EncCrm from "./screens/EncCrm";
import EncContatos from "./screens/EncContatos";
import EncAgenda from "./screens/EncAgenda";
import TaskDetail from "./modals/TaskDetail";
import ConcluirTarefa from "./modals/ConcluirTarefa";
import TaskForm from "./modals/TaskForm";
import TalentoForm from "./modals/TalentoForm";
import Login from "./Login";
import { pageDaTarefa } from "@/lib/tarefas";

function Screens() {
  const { screen: rawScreen, canAccessPage, landingPage } = useApp();
  // Tela sem acesso → cai na tela inicial do cargo.
  const screen = canAccessPage(rawScreen) ? rawScreen : landingPage;
  return (
    <div className="m-screens" style={css("flex:1; overflow-y:auto;")}>
      {screen === "indicadores" && <Indicadores />}
      {screen === "listaview" && <ListaView selectable page="listaview" />}
      {screen === "expedicao" && <ListaView selectable page="expedicao" />}
      {screen === "unidades" && <ListaView selectable page="unidades" />}
      {screen === "lojas-encomendas" && <LojaEncomendas />}
      {screen === "pedidos" && <Pedidos />}
      {screen === "estoque" && <Estoque />}
      {screen === "recrutamento-talentos" && <BancoTalentos />}
      {screen === "recrutamento-vagas" && <Vagas />}
      {screen === "recrutamento-agente" && <AgenteIA />}
      {screen === "contas-pagar" && <ContasPagar />}
      {screen === "marketing-linkbio" && <LinkBioPainel />}
      {screen === "encomendas-autoatendimento" && <EncAutoatendimento />}
      {screen === "encomendas-crm" && <EncCrm />}
      {screen === "encomendas-contatos" && <EncContatos />}
      {screen === "encomendas-agenda" && <EncAgenda />}
      {screen === "treinamentos" && <Treinamentos />}
      {screen === "config" && <Config />}
    </div>
  );
}

function Shell() {
  // No mobile a moldura é full-bleed (sem a borda de 14px nem o cartão arredondado);
  // a Sidebar vira overlay (position:fixed) e sai do fluxo, então o main ocupa tudo.
  // Desktop: moldura de 14px e cartão arredondado. Celular: as classes app-shell/app-card
  // (globals.css) tiram a moldura e aplicam a área segura do iPhone — via CSS, já no 1º quadro.
  return (
    <div className="app-h app-shell" style={css(`width:100%; box-sizing:border-box; padding:14px; background:${BG_GRADIENT};`)}>
      <div
        className="app-card"
        style={css(
          "display:flex; height:100%; width:100%; overflow:hidden; background:#F7F7F9; color:#1B1B28; font-size:14px; border-radius:18px; box-shadow:0 20px 60px rgba(20,24,40,.28);",
        )}
      >
        <Sidebar />
        <main style={css("flex:1; display:flex; flex-direction:column; min-width:0;")}>
          <Topbar />
          <Screens />
        </main>
      </div>
      {/* modais/drawers (position:fixed) ficam fora do container arredondado */}
      <TaskDetail />
      <ConcluirTarefa />
      <TaskForm />
      <TalentoForm />
    </div>
  );
}

/** Tela de "sem acesso" (mesmo estilo da de carregamento). */
function SemAcessoTarefa({ onClose }: { onClose: () => void }) {
  return (
    <div className="app-h" style={css(`width:100%; display:flex; align-items:center; justify-content:center; padding:24px; box-sizing:border-box; background:${BG_GRADIENT};`)}>
      <div style={css("width:100%; max-width:440px; box-sizing:border-box; display:flex; flex-direction:column; align-items:center; gap:14px; background:#fff; border-radius:22px; padding:44px 40px; box-shadow:0 30px 80px rgba(20,24,40,.35); text-align:center;")}>
        <img src="/logo.png" alt="Ju Budelon" style={css("height:96px; width:auto; object-fit:contain; margin-bottom:2px;")} />
        <div style={css("font-size:17px; font-weight:800; color:#1B1B28; letter-spacing:-0.2px;")}>Você não tem acesso a este item</div>
        <div style={css("font-size:13.5px; font-weight:500; line-height:1.55; color:#7A8090;")}>Peça a um administrador acesso a esta área, ou entre com uma conta autorizada.</div>
        <button onClick={onClose} style={css("margin-top:8px; border:none; cursor:pointer; background:#955C6B; color:#fff; font-weight:700; font-size:14px; padding:11px 28px; border-radius:999px;")}>Ir para o início</button>
      </div>
    </div>
  );
}

function Gate() {
  const { authed, hasSession, authReady, hydrated, bootstrapError, reload, tasks, talentos, pedidos, canAccessPage, goto, setTaskDetailOpen, setTalentoDetailOpen, setPedidoDetailOpen } = useApp();
  // Deep-links compartilhados (lidos uma vez no mount): ?tarefa=<id> e ?talento=<id>
  // (este vem do aviso de candidatura no grupo de WhatsApp).
  const [linkId] = useState(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("tarefa")));
  const [linkTalento] = useState(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("talento")));
  const [linkPedido] = useState(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("pedido")));
  // ?config=<aba> abre Configurações já na aba (ex.: ?config=lojas → horário de cada loja).
  const [linkConfig] = useState(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("config")));
  const [denied, setDenied] = useState(false);
  const handledRef = useRef(false);

  useEffect(() => {
    if (!authReady || !authed || !hydrated || (!linkId && !linkTalento && !linkPedido && !linkConfig) || handledRef.current) return;
    handledRef.current = true;
    if (linkId) {
      const t = tasks.find((x) => x.id === linkId);
      if (t && canAccessPage(pageDaTarefa(t))) { goto(pageDaTarefa(t)); setTaskDetailOpen(linkId); }
      else setDenied(true);
    } else if (linkTalento) {
      const c = talentos.find((x) => x.id === linkTalento);
      if (c && canAccessPage("recrutamento-talentos")) { goto("recrutamento-talentos"); setTalentoDetailOpen(linkTalento); }
      else setDenied(true);
    } else if (linkPedido) {
      const p = pedidos.find((x) => x.id === linkPedido);
      if (p && canAccessPage("pedidos")) { goto("pedidos"); setPedidoDetailOpen(linkPedido); }
      else setDenied(true);
    } else if (linkConfig) {
      if (canAccessPage("config")) { pedirAbaConfig(linkConfig); goto("config"); }
      else setDenied(true);
    }
    if (typeof window !== "undefined") window.history.replaceState(null, "", window.location.pathname);
  }, [authReady, authed, hydrated, linkId, linkTalento, linkPedido, linkConfig, tasks, talentos, pedidos, canAccessPage, goto, setTaskDetailOpen, setTalentoDetailOpen, setPedidoDetailOpen]);

  if (!authReady) return <Carregando />;
  if (!hasSession) return <Login />;
  // Com Supabase: sessão ok, dados ainda carregando (ou falharam).
  if (!hydrated) return bootstrapError ? <ErroCarga msg={bootstrapError} onRetry={() => void reload()} /> : <Carregando />;
  if (!authed) return <Login />;
  if (denied) return <SemAcessoTarefa onClose={() => setDenied(false)} />;
  return <Shell />;
}

/** Falha ao carregar os dados do servidor (mostra o motivo + "Recarregar"). */
function ErroCarga({ msg, onRetry }: { msg: string; onRetry: () => void }) {
  const { logout } = useApp();
  return (
    <div className="app-h" style={css(`width:100%; display:flex; align-items:center; justify-content:center; padding:24px; box-sizing:border-box; background:${BG_GRADIENT};`)}>
      <div style={css("width:100%; max-width:440px; box-sizing:border-box; display:flex; flex-direction:column; align-items:center; gap:14px; background:#fff; border-radius:22px; padding:44px 40px; box-shadow:0 30px 80px rgba(20,24,40,.35); text-align:center;")}>
        <img src="/logo.png" alt="Ju Budelon" style={css("height:96px; width:auto; object-fit:contain; margin-bottom:2px;")} />
        <div style={css("font-size:17px; font-weight:800; color:#1B1B28; letter-spacing:-0.2px;")}>Não foi possível carregar os dados</div>
        <div style={css("font-size:13px; font-weight:500; line-height:1.55; color:#7A8090; word-break:break-word;")}>{msg}</div>
        <div style={css("display:flex; gap:10px; margin-top:8px;")}>
          <button onClick={onRetry} style={css("border:none; cursor:pointer; background:#955C6B; color:#fff; font-weight:700; font-size:14px; padding:11px 28px; border-radius:999px;")}>Recarregar</button>
          <button onClick={logout} style={css("border:1px solid #E2E3E9; cursor:pointer; background:#fff; color:#5B6472; font-weight:700; font-size:14px; padding:11px 22px; border-radius:999px;")}>Sair</button>
        </div>
      </div>
    </div>
  );
}

/** Tela de carregamento (logo + "Carregando…"). */
function Carregando() {
  return (
    <div className="app-h" style={css(`width:100%; display:flex; align-items:center; justify-content:center; padding:24px; box-sizing:border-box; background:${BG_GRADIENT};`)}>
      <style>{"@keyframes jb-pulse{0%,100%{opacity:.45}50%{opacity:1}}"}</style>
      <div style={css("width:100%; max-width:420px; box-sizing:border-box; display:flex; flex-direction:column; align-items:center; gap:14px; background:#fff; border-radius:22px; padding:48px 40px; box-shadow:0 30px 80px rgba(20,24,40,.35); text-align:center;")}>
        <img src="/logo.png" alt="Ju Budelon" style={css("height:100px; width:auto; object-fit:contain;")} />
        <div style={css("font-size:15px; font-weight:700; color:#7A8090; animation:jb-pulse 1.4s ease-in-out infinite;")}>Carregando…</div>
      </div>
    </div>
  );
}

export default function Dashboard() {
  return (
    <AppProvider>
      <Gate />
    </AppProvider>
  );
}
