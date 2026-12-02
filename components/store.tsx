"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { CARGOS_PADRAO, DEFAULT_ESCOPO, cargosDoSetor, isCargoFull, matrizEfetiva, nivelPadrao, ordenarCargos, registrarCargos } from "@/lib/acesso";
import { planoDeProducao, qtdDoEstoque } from "@/lib/necessidade";
import { clienteDe } from "@/lib/selectors";
import { CATEGORIAS_ESTOQUE, LOCAIS_ESTOQUE, definirLojasOperacao, qtdEm } from "@/lib/estoque";
import { itemQtd, nomeProduto, pedidoStatusInfo, statusDerivadoDoPedido, totalPorLocal, totalProdutoNoPedido } from "@/lib/pedido";
import { CATEGORIA_EXPEDICAO, CATEGORIA_UNIDADE, ehEncomendaLoja, ehProducao, ehUnidade, passouDaConferencia } from "@/lib/tarefas";
import { avancarPedidoPelaTarefa, lojasMudaram } from "@/lib/encomendas";
import { faltamPreencher, linhasDaTarefa, qtdEfetiva, rotuloRealizado } from "@/lib/conferencia";
import { statusInfo, prioInfo } from "@/lib/theme";
import { DEFAULT_DUE_TIME, fmtNowBR, parseBR } from "@/lib/format";
import { spacesTree } from "@/lib/seed";
import { validarNomeCargo } from "@/lib/cargos";
import { DB_KEY, loadDb, saveDb, seedDb, slugify, type Db } from "@/lib/localdb";
import { apiJson, authHeaders, getSupabaseBrowser } from "@/lib/supabase-browser";
import { dataUrlParaFile, uploadAvatar } from "@/lib/upload";
import type { AppData } from "@/lib/data";
import type {
  CargoDef,
  Client,
  Comentario,
  GrupoInterno,
  LinkBioConfig,
  NivelAcesso,
  Pedido,
  Prioridade,
  Produto,
  ScreenPage,
  Talento,
  Task,
  TaskStatus,
  TeamMember,
  Unidade,
  Vaga,
  Workspace,
} from "@/lib/types";

/**
 * STORE do app. As telas usam a mesma API (useApp) nos dois modos:
 *
 *  - COM SUPABASE (NEXT_PUBLIC_SUPABASE_URL/ANON_KEY definidos): login pelo Supabase
 *    Auth; os dados vêm de /api/bootstrap (recortados por cargo no servidor); toda
 *    escrita é otimista no estado local e persistida nas rotas /api/* (Bearer da
 *    sessão). O realtime_ping (tabela-sinal) avisa quando algo mudou e o app refaz o
 *    bootstrap — várias abas/pessoas ficam em sincronia.
 *  - SEM SUPABASE (modo demo, fase 1): tudo no localStorage (`Db`, lib/localdb.ts).
 */
const SESSION_KEY = "jb.session";

/** Página inicial padrão por cargo (aplicada uma vez ao logar). */
const LANDING_POR_CARGO: Record<string, ScreenPage> = {
  "Administrador": "pedidos",
  "Gerente": "pedidos",
  "Produção": "listaview",
  "Expedição": "expedicao",
  "Líder (Loja)": "unidades",
  "Recursos Humanos": "recrutamento-talentos",
};

export type ListGroupBy =
  | "produto" // só na lista de Produção
  | "unidade"
  | "status"
  | "responsavel"
  | "prioridade"
  | "vencimento"
  | "tipo"
  | "none";

type Store = {
  // auth / usuário logado
  /** true = modo demo (sem Supabase): dados de exemplo no localStorage. */
  demo: boolean;
  authed: boolean;
  hasSession: boolean;
  authReady: boolean;
  hydrated: boolean;
  /** Falha ao carregar os dados do servidor (mostra "Recarregar"). */
  bootstrapError: string | null;
  /** Erro de acesso mostrado na tela de login (ex.: e-mail sem cadastro na equipe). */
  authErro: string | null;
  reload: () => Promise<void>;
  currentUser: TeamMember;
  login: (email: string, senha: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => void;
  /** Troca a senha de uma pessoa (a própria, ou de outra se Administrador). */
  setSenha: (userId: string, senha: string) => Promise<{ ok: boolean; error?: string }>;
  // controle de acesso por cargo
  isAdmin: boolean;
  canSeeAll: boolean;
  canEditResponsavel: boolean;
  podeTrocarResp: (categoria?: string | null, gestorId?: string | null) => boolean;
  acessos: Record<string, Record<string, NivelAcesso>>;
  setAcessos: (next: Record<string, Record<string, NivelAcesso>>) => void;
  canAccessPage: (page: ScreenPage) => boolean;
  landingPage: ScreenPage;
  canEditPage: (page: ScreenPage) => boolean;
  escopoProprio: Record<string, boolean>;
  setEscopoProprio: (next: Record<string, boolean>) => void;
  ownScopeOnly: boolean;
  /** Lojas a que o cargo do usuário está restrito ([] = todas). */
  lojasRestritas: string[];
  lojasDoCargo: Record<string, string[]>;
  setLojasDoCargo: (next: Record<string, string[]>) => void;
  /** Cargos cadastrados, na ordem de exibição (Administrador primeiro). */
  cargos: CargoDef[];
  /** Cria um cargo (começa sem acesso a nenhuma tela). */
  criarCargo: (c: { nome: string; cor: string; acessoTotal: boolean }) => Promise<{ ok: boolean; error?: string }>;
  /** Edita nome/cor/acesso total. Renomear leva junto pessoas, acessos, escopo e grupos. */
  editarCargo: (nomeAtual: string, patch: { nome?: string; cor?: string; acessoTotal?: boolean }) => Promise<{ ok: boolean; error?: string }>;
  /** Exclui um cargo sem pessoas. */
  excluirCargo: (nome: string) => Promise<{ ok: boolean; error?: string }>;

  // dados
  team: TeamMember[];
  updateUsuario: (id: string, patch: Partial<TeamMember>) => void;
  addUsuario: (u: TeamMember, senha: string) => Promise<{ ok: boolean; error?: string }>;
  tasks: Task[];
  updateTask: (id: string, patch: Partial<Task>) => void;
  /** Concluir tarefa com conferência abre o popup de confirmação (fila, para ações em lote). */
  conclusoesPendentes: { id: string; status: TaskStatus }[];
  /** Popup: grava o realizado e conclui; null = cancelou esta da fila. */
  resolverConclusao: (id: string, conferencia: Task["conferencia"] | null) => void;
  addTask: (t: Task) => void;
  removeTask: (id: string) => void;
  clients: Client[];
  clientesInativos: Client[];
  talentos: Talento[];
  addTalento: (t: Talento) => void;
  updateTalento: (id: string, patch: Partial<Talento>) => void;
  removeTalento: (id: string) => void;
  /** Análise do currículo por IA (servidor). Resolve com a mensagem de erro, ou null se deu certo. */
  analisarTalento: (id: string) => Promise<string | null>;
  // Operacional → Estoque
  produtos: Produto[];
  addProduto: (p: Pick<Produto, "nome" | "categoria" | "quantidades">) => Produto;
  /** Grava as mudanças e registra no histórico do produto quem mudou o quê. */
  updateProduto: (id: string, patch: Partial<Pick<Produto, "nome" | "categoria" | "quantidades">>) => void;
  removeProduto: (id: string) => void;
  // Operacional → Ordem de Serviço
  pedidos: Pedido[];
  addPedido: (p: Pick<Pedido, "titulo" | "entrega" | "itens">) => Pedido;
  updatePedido: (id: string, patch: Partial<Pick<Pedido, "titulo" | "status" | "entrega" | "itens">>) => void;
  removePedido: (id: string) => void;
  // Recrutamento → Vagas (unidades + vagas + página pública)
  unidades: Unidade[];
  /** Lojas (cadastro único). `aoFalhar` recebe a mensagem do servidor quando a gravação é recusada. */
  addUnidade: (u: Omit<Unidade, "id" | "slug" | "criada">, aoFalhar?: (erro: string) => void) => Unidade;
  updateUnidade: (id: string, patch: Partial<Unidade>, aoFalhar?: (erro: string) => void) => void;
  /** Remove a unidade e as vagas dela; candidatos ficam (perdem só o vínculo). */
  removeUnidade: (id: string, aoFalhar?: (erro: string) => void) => void;
  vagas: Vaga[];
  addVaga: (v: Omit<Vaga, "id" | "criada">) => Vaga;
  updateVaga: (id: string, patch: Partial<Vaga>) => void;
  removeVaga: (id: string) => void;
  linkbio: LinkBioConfig;
  setLinkbio: (patch: Partial<LinkBioConfig>) => void;
  gruposInternos: GrupoInterno[];
  criarGrupoInterno: (g: GrupoInterno) => void;
  updateGrupoInterno: (id: string, patch: Partial<GrupoInterno>) => void;
  removerGrupoInterno: (id: string) => void;
  workspace: Workspace;
  setWorkspace: (patch: Partial<Workspace>) => void;
  /** Modo demo: apaga as edições locais e volta aos dados de exemplo. Com Supabase: recarrega do servidor. */
  restaurarDados: () => void;

  // navegação
  screen: ScreenPage;
  goto: (s: ScreenPage) => void;
  sidebarOpen: boolean;
  toggleSidebar: () => void;
  expanded: Record<string, boolean>;
  toggleSector: (id: string) => void;
  expandSector: (id: string) => void;

  // filtros das listas
  globalGestor: string;
  setGlobalGestor: (g: string) => void;
  escopoGestor: string;
  globalCliente: string;
  setGlobalCliente: (c: string) => void;
  globalStatus: string;
  setGlobalStatus: (s: string) => void;
  globalPrio: string;
  setGlobalPrio: (p: string) => void;
  globalLocal: string; // loja(s) (ids de LOCAIS_ESTOQUE separados por vírgula) nas listas de tarefas; "" = todas
  setGlobalLocal: (l: string) => void;
  listView: "list" | "board";
  setListView: (v: "list" | "board") => void;
  listGroupBy: ListGroupBy;
  setListGroupBy: (g: ListGroupBy) => void;

  // modais
  taskDetailOpen: string | null;
  setTaskDetailOpen: (id: string | null) => void;
  /** Ordem de serviço aberta no drawer (deep-link ?pedido=<id>, botão "Copiar link"). */
  pedidoDetailOpen: string | null;
  setPedidoDetailOpen: (id: string | null) => void;
  /** Candidato a abrir no Banco de Talentos (deep-link ?talento=<id> vindo do aviso no WhatsApp). */
  talentoDetailOpen: string | null;
  setTalentoDetailOpen: (id: string | null) => void;
  taskFormOpen: boolean;
  setTaskFormOpen: (v: boolean) => void;
  taskFormPrefill: { cliente?: string | null; gestor?: string | null } | null;
  setTaskFormPrefill: (p: { cliente?: string | null; gestor?: string | null } | null) => void;
  talentoFormOpen: boolean;
  setTalentoFormOpen: (v: boolean) => void;
};

const Ctx = createContext<Store | null>(null);

export function useApp(): Store {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp must be used within AppProvider");
  return v;
}

const FALLBACK_USER: TeamMember = { id: "", nome: "—", cargo: "", ini: "—", cor: "#5B6472" };

/** Db vazio (com Supabase o conteúdo vem do bootstrap; até lá, nada). */
function dbVazio(): Db {
  return { ...seedDb(), team: [], senhas: {}, clients: [], tasks: [], talentos: [], produtos: [], pedidos: [], unidades: [], vagas: [], gruposInternos: [], acessos: {}, escopoProprio: {}, cargos: [] };
}

/** Cookie com o access token — só para a mídia do /api/anexo (tags <img> e links não
 *  enviam Bearer). Sincronizado com a sessão (login/refresh/logout). */
function setMediaCookie(token: string | null) {
  if (typeof document === "undefined") return;
  const secure = typeof location !== "undefined" && location.protocol === "https:" ? "; Secure" : "";
  document.cookie = token
    ? `jb-at=${token}; path=/; max-age=3600; SameSite=Lax${secure}`
    : `jb-at=; path=/; max-age=0; SameSite=Lax${secure}`;
}

export function AppProvider({ children }: { children: ReactNode }) {
  // Modo: com Supabase (auth + API) ou demo (localStorage). Decidido uma vez.
  const [demo] = useState(() => !getSupabaseBrowser());
  const [db, setDb] = useState<Db>(demo ? seedDb : dbVazio);
  const [hydrated, setHydrated] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null); // usuarios.id logado
  const [authEmail, setAuthEmail] = useState<string | null>(null); // e-mail da sessão Supabase
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [authErro, setAuthErro] = useState<string | null>(null);

  // ── modo demo: carrega o "banco" e a sessão do localStorage ─────────────────
  useEffect(() => {
    if (!demo) return;
    const d = loadDb();
    d.tasks = marcarAtrasadasLocal(d.tasks); // o que o servidor faz no bootstrap
    setDb(d);
    setHydrated(true);
    try { setSessionId(localStorage.getItem(SESSION_KEY)); } catch { /* ignore */ }
    setAuthReady(true);
  }, [demo]);

  // Persiste toda mudança (só no demo, depois de hidratar). `skipSave` evita regravar
  // o que acabou de chegar de OUTRA aba (evento storage).
  const skipSave = useRef(false);
  useEffect(() => {
    if (!demo || !hydrated) return;
    if (skipSave.current) { skipSave.current = false; return; }
    saveDb(db);
  }, [db, hydrated, demo]);
  useEffect(() => {
    if (!demo) return;
    const onStorage = (e: StorageEvent) => {
      if (e.key !== DB_KEY || !e.newValue) return;
      skipSave.current = true;
      setDb(loadDb());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [demo]);

  // ── modo Supabase: sessão do Auth ───────────────────────────────────────────
  useEffect(() => {
    if (demo) return;
    const sb = getSupabaseBrowser();
    if (!sb) return;
    const { data: sub } = sb.auth.onAuthStateChange((_evt, session) => {
      setAuthEmail(session?.user.email ?? null);
      setMediaCookie(session?.access_token ?? null);
      try { sb.realtime.setAuth(session?.access_token ?? null); } catch { /* noop */ }
      setAuthReady(true);
    });
    sb.auth.getSession()
      .then(({ data: s }) => { setAuthEmail(s.session?.user.email ?? null); setMediaCookie(s.session?.access_token ?? null); setAuthReady(true); })
      .catch(() => setAuthReady(true));
    const t = setTimeout(() => setAuthReady(true), 5000); // nunca ficar preso no "Carregando…"
    return () => { clearTimeout(t); sub.subscription.unsubscribe(); };
  }, [demo]);

  // Re-busca o /api/bootstrap (recortado por cargo) e aplica. `epoch` faz a última
  // resposta vencer. Falha num re-fetch já hidratado não derruba a tela.
  const reloadEpoch = useRef(0);
  const hydratedRef = useRef(false);
  const versaoRef = useRef<string | null>(null);
  const reload = useCallback(async () => {
    if (demo) return;
    const epoch = ++reloadEpoch.current;
    try {
      const res = await fetch("/api/bootstrap", { headers: await authHeaders() });
      if (res.status === 401 || res.status === 403) {
        const j = await res.json().catch(() => ({}));
        await getSupabaseBrowser()?.auth.signOut().catch(() => {});
        setAuthEmail(null); setMediaCookie(null); setSessionId(null);
        setAuthErro(res.status === 403 ? (j?.error === "Usuário inativo." ? "Este usuário está inativo." : "Este e-mail não está cadastrado na equipe.") : null);
        return;
      }
      if (!res.ok) throw new Error(`bootstrap ${res.status}`);
      const j = (await res.json()) as { data?: AppData; userId?: string; versao?: string | null; demo?: boolean };
      if (j.demo) throw new Error("Banco não configurado no servidor (SUPABASE_SERVICE_ROLE_KEY).");
      if (!j.data) throw new Error("bootstrap vazio");
      if (epoch !== reloadEpoch.current) return; // resposta obsoleta
      setDb((d) => ({ ...d, ...j.data, senhas: {}, clients: [] }));
      setSessionId(j.userId ?? null);
      versaoRef.current = typeof j.versao === "string" ? j.versao : null;
      setBootstrapError(null);
      hydratedRef.current = true; setHydrated(true);
    } catch (e) {
      console.error("Falha ao carregar dados (bootstrap):", e);
      if (!hydratedRef.current) setBootstrapError(e instanceof Error ? e.message : String(e));
    }
  }, [demo]);

  // Hidratação inicial (uma vez, após autenticar).
  useEffect(() => {
    if (demo || !authReady || hydrated || !authEmail) return;
    void reload();
  }, [demo, authReady, authEmail, hydrated, reload]);

  // Realtime: assina a tabela-sinal `realtime_ping` e re-busca o bootstrap (debounce).
  // Fallbacks: checagem de versão ao voltar para a aba + backstop de 5 min.
  const reloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleReload = useCallback(() => {
    if (reloadTimer.current) clearTimeout(reloadTimer.current);
    reloadTimer.current = setTimeout(() => { void reload(); }, 1000);
  }, [reload]);
  const checarVersao = useCallback(async () => {
    try {
      const res = await fetch("/api/bootstrap/versao", { headers: await authHeaders() });
      if (!res.ok) return;
      const j = await res.json().catch(() => ({}));
      const v = typeof j?.v === "string" ? j.v : null;
      if (v !== versaoRef.current) scheduleReload();
    } catch { /* offline */ }
  }, [scheduleReload]);
  useEffect(() => {
    if (demo || !authReady || !authEmail) return;
    const sb = getSupabaseBrowser();
    if (!sb) return;
    sb.auth.getSession().then(({ data }) => { const tk = data.session?.access_token; if (tk) { try { sb.realtime.setAuth(tk); } catch { /* noop */ } } });
    const ch = sb.channel("realtime-ping")
      .on("postgres_changes", { event: "*", schema: "public", table: "realtime_ping" }, (msg) => {
        // Contas a Pagar não está no bootstrap (a tela recarrega sozinha).
        const dom = (msg.new as { dominio?: string } | null)?.dominio ?? "";
        if (!["conta_pagar", "cp_empresa", "cp_plano"].includes(dom)) scheduleReload();
      })
      .subscribe();
    const onVisible = () => { if (document.visibilityState === "visible") void checarVersao(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    const backstop = setInterval(() => { if (document.visibilityState === "visible") void checarVersao(); }, 5 * 60_000);
    return () => {
      sb.removeChannel(ch);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      clearInterval(backstop);
      if (reloadTimer.current) clearTimeout(reloadTimer.current);
    };
  }, [demo, authReady, authEmail, scheduleReload, checarVersao]);

  const patchDb = useCallback((fn: (d: Db) => Partial<Db>) => setDb((d) => ({ ...d, ...fn(d) })), []);

  /** Persistência (modo Supabase). A UI já foi atualizada de forma otimista; se o
   *  servidor recusar, loga e refaz o bootstrap para a tela voltar ao que está gravado. */
  const persist = useCallback(async (url: string, method: "POST" | "PATCH" | "DELETE", body: unknown): Promise<{ ok: boolean; error?: string }> => {
    if (demo) return { ok: true };
    try {
      await apiJson(url, method, body);
      return { ok: true };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(`Falha ao salvar (${method} ${url}):`, msg);
      scheduleReload();
      return { ok: false, error: msg };
    }
  }, [demo, scheduleReload]);

  /** Imagem que a tela entregou como data-URL → URL pública no Storage (modo Supabase). */
  const resolverImagem = useCallback(async (valor: string | null | undefined, dir: "usuarios" | "workspace" | "grupos", chave: string): Promise<string | null | undefined> => {
    if (demo || !valor || !valor.startsWith("data:")) return valor;
    return uploadAvatar(dataUrlParaFile(valor), dir, chave);
  }, [demo]);

  const { team, tasks, clients: allClients, talentos, produtos, pedidos, unidades, vagas, linkbio, gruposInternos, workspace, acessos, escopoProprio } = db;
  const cargos = useMemo(() => ordenarCargos(db.cargos?.length ? db.cargos : CARGOS_PADRAO), [db.cargos]);
  // Funções puras (cor da pílula, responsáveis por setor) leem os cargos/acessos daqui.
  registrarCargos(cargos, acessos);
  // Lojas da operação (estoque, tarefas, ordem de serviço, filtros) vêm do cadastro único de lojas.
  // Roda no render (antes das telas filhas), como os cargos acima; o array de LOCAIS_ESTOQUE é o mesmo.
  useMemo(() => { if (unidades.some((u) => u.codigo)) definirLojasOperacao(unidades); }, [unidades]);
  // Lojas editadas: as Encomendas (retirada) leem de novo. A primeira carga não conta.
  const lojasAntes = useRef<typeof unidades | null>(null);
  useEffect(() => {
    if (lojasAntes.current && lojasAntes.current !== unidades) lojasMudaram();
    lojasAntes.current = unidades;
  }, [unidades]);
  produtosGlobais = produtos;
  const currentUser: TeamMember = (sessionId && team.find((t) => t.id === sessionId)) || FALLBACK_USER;
  const authed = !!sessionId && currentUser.id !== "";
  const hasSession = demo ? !!sessionId : !!authEmail;

  // Cargo → acessos.
  const canSeeAll = isCargoFull(currentUser.cargo, cargos);
  const isAdmin = currentUser.cargo === "Administrador";
  const canEditResponsavel = canSeeAll;
  const podeTrocarResp = (): boolean => canEditResponsavel;

  const setorDe = (page: ScreenPage) => spacesTree.find((sp) => sp.children.some((k) => k.page === page))?.id ?? "";
  const nivelDaTela = (page: ScreenPage): NivelAcesso =>
    acessos[currentUser.cargo]?.[page] ?? nivelPadrao(currentUser.cargo, setorDe(page), page);

  const canAccessPage = (page: ScreenPage): boolean => {
    if (page === "config") return true; // Perfil/config: todos
    if (isAdmin) return true;
    return nivelDaTela(page) !== "nenhum";
  };
  const landingPage: ScreenPage = (() => {
    const dest = LANDING_POR_CARGO[currentUser.cargo];
    if (dest && canAccessPage(dest)) return dest;
    const primeira = spacesTree.flatMap((sp) => sp.children).find((k) => canAccessPage(k.page));
    return primeira?.page ?? "config";
  })();
  const canEditPage = (page: ScreenPage): boolean => isAdmin || nivelDaTela(page) === "editar";
  const ownScopeOnly = !isAdmin && (escopoProprio[currentUser.cargo] ?? DEFAULT_ESCOPO[currentUser.cargo] ?? false);
  const lojasDoCargo = db.lojasDoCargo ?? {};
  const lojasRestritas = isAdmin ? [] : lojasDoCargo[currentUser.cargo] ?? [];

  // ── navegação ──────────────────────────────────────────────────────────────
  const initialScreen = ((): ScreenPage => {
    if (typeof window === "undefined") return "listaview";
    const page = new URLSearchParams(window.location.search).get("page");
    const valid: ScreenPage[] = ["indicadores", "listaview", "pedidos", "expedicao", "unidades", "lojas-encomendas", "estoque", "recrutamento-talentos", "recrutamento-vagas", "recrutamento-agente", "contas-pagar", "marketing-linkbio", "encomendas-autoatendimento", "encomendas-crm", "encomendas-contatos", "encomendas-agenda", "treinamentos", "config"];
    return (valid as string[]).includes(page ?? "") ? (page as ScreenPage) : "listaview";
  })();
  const [screen, setScreen] = useState<ScreenPage>(initialScreen);
  const landedRef = useRef(false);
  // Deep-link lido UMA vez, na montagem: o Gate (filho) trata ?tarefa/?talento/?pedido e limpa a
  // URL no mesmo ciclo em que este efeito roda — e efeitos de filho rodam antes dos do pai.
  // Olhar a URL aqui já encontraria a query apagada e mandaria a tela inicial por cima do link.
  const deepLinkRef = useRef<boolean>((() => {
    if (typeof window === "undefined") return false;
    const sp = new URLSearchParams(window.location.search);
    return !!(sp.get("tarefa") || sp.get("talento") || sp.get("pedido") || sp.get("config") || sp.get("page"));
  })());
  useEffect(() => { if (!authed) landedRef.current = false; }, [authed]);
  useEffect(() => {
    if (!authReady || !authed || landedRef.current) return;
    landedRef.current = true;
    if (deepLinkRef.current) { deepLinkRef.current = false; return; } // vale só para o primeiro login desta carga
    setScreen(landingPage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, authed, currentUser.cargo]);

  const [sidebarOpen, setSidebarOpen] = useState(() => (typeof window === "undefined" ? true : window.innerWidth > 768));
  const [expanded, setExpanded] = useState<Record<string, boolean>>({ operacional: true, recrutamento: true, lojas: true, encomendas: true, marketing: true, administrativo: true, treinamentos: true });

  // ── filtros ────────────────────────────────────────────────────────────────
  const [globalGestor, setGlobalGestorState] = useState("todos");
  const [globalCliente, setGlobalCliente] = useState("");
  const [globalStatus, setGlobalStatus] = useState("");
  const [globalPrio, setGlobalPrio] = useState("");
  const [globalLocal, setGlobalLocal] = useState("");
  const [listView, setListView] = useState<"list" | "board">("board"); // Produção abre no Quadro
  const [listGroupBy, setListGroupByState] = useState<ListGroupBy>("status");
  const gestorKey = (userId: string) => `jb.globalGestor.${userId}`;
  const setGlobalGestor = (g: string) => {
    setGlobalGestorState(g);
    if (!currentUser.id) return;
    try { localStorage.setItem(gestorKey(currentUser.id), g); } catch { /* ignore */ }
  };
  const setListGroupBy = (g: ListGroupBy) => { setListGroupByState(g); try { localStorage.setItem("jb.listGroupBy", g); } catch { /* ignore */ } };
  useEffect(() => {
    try { const lg = localStorage.getItem("jb.listGroupBy"); if (lg) setListGroupByState(lg as ListGroupBy); } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    try { const g = currentUser.id ? localStorage.getItem(gestorKey(currentUser.id)) : null; setGlobalGestorState(g || "todos"); } catch { setGlobalGestorState("todos"); }
  }, [currentUser.id]);

  // ── modais ─────────────────────────────────────────────────────────────────
  const [taskDetailOpen, setTaskDetailOpen] = useState<string | null>(null);
  const [talentoDetailOpen, setTalentoDetailOpen] = useState<string | null>(null);
  const [pedidoDetailOpen, setPedidoDetailOpen] = useState<string | null>(null);
  const [taskFormOpen, setTaskFormOpen] = useState(false);
  const [taskFormPrefill, setTaskFormPrefill] = useState<{ cliente?: string | null; gestor?: string | null } | null>(null);
  const [talentoFormOpen, setTalentoFormOpen] = useState(false);
  const [conclusoesPendentes, setConclusoesPendentes] = useState<{ id: string; status: TaskStatus }[]>([]);

  // Clientes (legado do demo): ativos/pausados nas seleções; inativos só p/ resolver nomes.
  const clients = useMemo(() => allClients.filter((c) => c.status !== "inativo"), [allClients]);
  const clientesInativos = useMemo(() => allClients.filter((c) => c.status === "inativo"), [allClients]);

  /** Grava a mudança da tarefa (logs, estoque/ordem locais e servidor) — sem o popup de conclusão. */
  const aplicarUpdateTask = (old: Task, patch: Partial<Task>) => {
    const id = old.id;
    const logs = buildTaskLogs(old, patch, currentUser, team, allClients);
    const nowBR = fmtNowBR();
    const fp: Partial<Task> = logs.length
      ? { ...patch, comentarios: [...((patch.comentarios ?? old.comentarios) ?? []), ...logs], atualizada: nowBR.date, atualizadaHora: nowBR.hora }
      : { ...patch, atualizada: nowBR.date, atualizadaHora: nowBR.hora };
    patchDb((d) => {
      const comTarefa = { ...d, tasks: d.tasks.map((t) => (t.id === id ? { ...t, ...fp } : t)) };
      const comEstoque = patch.status ? aplicarRecebimentoLocal(aplicarEstoqueLocal(comTarefa, { ...old, ...fp }, old.status, patch.status, demo), { ...old, ...fp }, old.status, patch.status) : comTarefa;
      // sincronizarPedidoLocal devolve só tarefas/ordens: os produtos (estoque) vão junto, senão
      // a soma da produção e a transferência do recebimento se perdiam no modo demo.
      return { ...sincronizarPedidoLocal(comEstoque, old.pedidoId, demo), produtos: comEstoque.produtos };
    });
    const salvo = persist("/api/tarefas", "PATCH", { id, patch: fp });
    // Recusado pelo servidor: a tela volta ao que está salvo (reload) — avisa o motivo em vez de "desfazer" calada.
    void salvo.then((r) => { if (!r.ok && typeof window !== "undefined") window.alert(`Não foi possível salvar a tarefa "${old.titulo}".\n${r.error ?? ""}`); });
    // Encomenda: o pedido acompanha no CRM (demo: aqui; banco: o servidor grava e a tela busca de novo).
    if (patch.status && patch.status !== old.status) { const st = patch.status; void salvo.then(() => avancarPedidoPelaTarefa(old, st)); }
  };

  const value: Store = {
    demo,
    authed,
    hasSession,
    authReady,
    hydrated,
    bootstrapError,
    authErro,
    reload,
    currentUser,
    login: async (email, senha) => {
      setAuthErro(null);
      const e = email.trim().toLowerCase();
      if (demo) {
        const u = team.find((t) => (t.email ?? "").toLowerCase() === e);
        if (!u) return { ok: false, error: "Email ou senha incorretos." };
        if (u.ativo === false) return { ok: false, error: "Usuário inativo." };
        if ((db.senhas[u.id] ?? "") !== senha) return { ok: false, error: "Email ou senha incorretos." };
        setSessionId(u.id);
        try { localStorage.setItem(SESSION_KEY, u.id); } catch { /* ignore */ }
        return { ok: true };
      }
      const sb = getSupabaseBrowser();
      if (!sb) return { ok: false, error: "Login indisponível." };
      const { data: res, error } = await sb.auth.signInWithPassword({ email: e, password: senha });
      if (error || !res.session) return { ok: false, error: /invalid/i.test(error?.message ?? "") ? "Email ou senha incorretos." : (error?.message || "Falha ao entrar.") };
      return { ok: true };
    },
    logout: () => {
      if (demo) { setSessionId(null); try { localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ } return; }
      getSupabaseBrowser()?.auth.signOut().catch(() => {});
      setAuthEmail(null); setMediaCookie(null); setSessionId(null);
      setDb(dbVazio()); setHydrated(false); hydratedRef.current = false; versaoRef.current = null;
    },
    setSenha: async (userId, senha) => {
      if (senha.length < 6) return { ok: false, error: "A senha precisa ter ao menos 6 caracteres." };
      if (demo) { patchDb((d) => ({ senhas: { ...d.senhas, [userId]: senha } })); return { ok: true }; }
      if (userId === currentUser.id) {
        const sb = getSupabaseBrowser();
        const { error } = await sb!.auth.updateUser({ password: senha });
        return error ? { ok: false, error: error.message } : { ok: true };
      }
      try { await apiJson("/api/usuarios", "PATCH", { id: userId, patch: { senha } }); return { ok: true }; }
      catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
    },
    isAdmin,
    canSeeAll,
    canEditResponsavel,
    podeTrocarResp,
    acessos,
    setAcessos: (next) => { patchDb(() => ({ acessos: next })); void persist("/api/acessos", "PATCH", { acessos: next }); },
    canAccessPage,
    landingPage,
    canEditPage,
    escopoProprio,
    setEscopoProprio: (next) => { patchDb(() => ({ escopoProprio: next })); void persist("/api/acessos", "PATCH", { escopoProprio: next }); },
    ownScopeOnly,
    lojasRestritas,
    lojasDoCargo,
    setLojasDoCargo: (next) => { patchDb(() => ({ lojasDoCargo: next })); void persist("/api/acessos", "PATCH", { lojasDoCargo: next }); },

    cargos,
    criarCargo: async (c) => {
      const nome = c.nome.trim().replace(/\s+/g, " ");
      const erro = validarNomeCargo(nome, cargos);
      if (erro) return { ok: false, error: erro };
      if (demo) {
        patchDb((d) => ({ cargos: [...(d.cargos?.length ? d.cargos : CARGOS_PADRAO), { nome, cor: c.cor, acessoTotal: c.acessoTotal, sistema: false, ordem: Math.max(0, ...cargos.map((x) => x.ordem)) + 1 }] }));
        return { ok: true };
      }
      try { await apiJson("/api/cargos", "POST", { acao: "criar", nome, cor: c.cor, acessoTotal: c.acessoTotal }); await reload(); return { ok: true }; }
      catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
    },
    editarCargo: async (nomeAtual, patch) => {
      const atual = cargos.find((x) => x.nome === nomeAtual);
      if (!atual) return { ok: false, error: "Cargo não encontrado." };
      const novo = patch.nome !== undefined ? patch.nome.trim().replace(/\s+/g, " ") : nomeAtual;
      if (novo !== nomeAtual) {
        if (atual.sistema) return { ok: false, error: "O cargo Administrador não pode ser renomeado." };
        const erro = validarNomeCargo(novo, cargos.filter((x) => x.nome !== nomeAtual));
        if (erro) return { ok: false, error: erro };
      }
      if (atual.sistema && patch.acessoTotal === false) return { ok: false, error: "O Administrador sempre tem acesso total." };
      if (demo) {
        patchDb((d) => {
          const lista = (d.cargos?.length ? d.cargos : CARGOS_PADRAO).map((x) => (x.nome === nomeAtual ? { ...x, nome: novo, cor: patch.cor ?? x.cor, acessoTotal: patch.acessoTotal ?? x.acessoTotal } : x));
          const team = d.team.map((t) => (t.cargo === nomeAtual ? { ...t, cargo: novo, cor: patch.cor ?? t.cor } : t));
          if (novo === nomeAtual) return { cargos: lista, team };
          // Renomear: a matriz do cargo (salva ou padrão) passa inteira para o nome novo.
          const { [nomeAtual]: _a, ...restoAcessos } = d.acessos;
          const { [nomeAtual]: esc, ...restoEscopo } = d.escopoProprio;
          return {
            cargos: lista, team,
            acessos: { ...restoAcessos, [novo]: matrizEfetiva(d.acessos, nomeAtual) },
            escopoProprio: esc === undefined ? restoEscopo : { ...restoEscopo, [novo]: esc },
            gruposInternos: d.gruposInternos.map((g) => ({ ...g, visivelCargos: g.visivelCargos.map((v) => (v === nomeAtual ? novo : v)) })),
          };
        });
        return { ok: true };
      }
      try { await apiJson("/api/cargos", "POST", { acao: "editar", nomeAtual, nome: novo, cor: patch.cor, acessoTotal: patch.acessoTotal }); await reload(); return { ok: true }; }
      catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
    },
    excluirCargo: async (nome) => {
      const atual = cargos.find((x) => x.nome === nome);
      if (!atual) return { ok: false, error: "Cargo não encontrado." };
      if (atual.sistema) return { ok: false, error: "O cargo Administrador não pode ser excluído." };
      if (team.some((t) => t.cargo === nome)) return { ok: false, error: "Há pessoas com esse cargo. Troque o cargo delas antes de excluir." };
      if (demo) {
        patchDb((d) => {
          const { [nome]: _a, ...acessos } = d.acessos;
          const { [nome]: _e, ...escopoProprio } = d.escopoProprio;
          return {
            cargos: (d.cargos?.length ? d.cargos : CARGOS_PADRAO).filter((x) => x.nome !== nome), acessos, escopoProprio,
            gruposInternos: d.gruposInternos.map((g) => ({ ...g, visivelCargos: g.visivelCargos.filter((v) => v !== nome) })),
          };
        });
        return { ok: true };
      }
      try { await apiJson("/api/cargos", "POST", { acao: "excluir", nome }); await reload(); return { ok: true }; }
      catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
    },

    team,
    updateUsuario: (id, patch) => {
      void (async () => {
        let p = patch;
        if ("foto" in patch) {
          try { p = { ...patch, foto: (await resolverImagem(patch.foto, "usuarios", id)) || undefined }; }
          catch (e) { console.error("Falha ao enviar a foto:", e); return; }
        }
        patchDb((d) => ({ team: d.team.map((t) => (t.id === id ? { ...t, ...p } : t)) }));
        void persist("/api/usuarios", "PATCH", { id, patch: p });
      })();
    },
    addUsuario: async (u, senha) => {
      const e = (u.email ?? "").trim().toLowerCase();
      if (!u.nome.trim()) return { ok: false, error: "Informe o nome." };
      if (!e) return { ok: false, error: "Informe o e-mail." };
      if (team.some((t) => (t.email ?? "").toLowerCase() === e)) return { ok: false, error: "Já existe uma pessoa com este e-mail." };
      if (senha.length < 6) return { ok: false, error: "A senha precisa ter ao menos 6 caracteres." };
      if (demo) {
        patchDb((d) => ({ team: [...d.team, { ...u, email: e }], senhas: { ...d.senhas, [u.id]: senha } }));
        return { ok: true };
      }
      try {
        const r = await apiJson<{ user: TeamMember }>("/api/usuarios", "POST", { nome: u.nome.trim(), email: e, cargo: u.cargo, senha });
        patchDb((d) => ({ team: [...d.team.filter((t) => t.id !== r.user.id), r.user] }));
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    },
    tasks,
    updateTask: (id, patch) => {
      const old = tasks.find((t) => t.id === id);
      if (!old) return;
      // Conferência: concluir uma tarefa com produtos abre o popup para registrar/confirmar o
      // realizado (produzido / separado / recebido). Só o popup conclui de fato.
      if (patch.status && passouDaConferencia(old, patch.status) && !passouDaConferencia(old, old.status) && linhasDaTarefa({ ...old, ...patch }).length) {
        const resto: Partial<Task> = { ...patch };
        delete resto.status;
        if (Object.keys(resto).length) aplicarUpdateTask(old, resto);
        const status = patch.status;
        setConclusoesPendentes((f) => (f.some((x) => x.id === id) ? f : [...f, { id, status }]));
        return;
      }
      aplicarUpdateTask(old, patch);
    },
    conclusoesPendentes,
    resolverConclusao: (id, conferencia) => {
      const item = conclusoesPendentes.find((x) => x.id === id);
      setConclusoesPendentes((f) => f.filter((x) => x.id !== id));
      const old = tasks.find((t) => t.id === id);
      if (!item || !old || !conferencia || faltamPreencher(conferencia)) return;
      aplicarUpdateTask(old, { conferencia, status: item.status });
    },
    addTask: (t) => {
      // Registra quem criou (filtro "Criada por" nas listas). As automáticas já vêm com o log do sistema.
      const nova: Task = t.comentarios?.length ? t : { ...t, comentarios: [logComentario(currentUser, "criou a tarefa")] };
      patchDb((d) => ({ tasks: [nova, ...d.tasks] }));
      void persist("/api/tarefas", "POST", { task: nova });
    },
    removeTask: (id) => {
      patchDb((d) => {
        // Remove o id + todos os descendentes (subtarefas).
        const mortos = new Set<string>([id]);
        let cresceu = true;
        while (cresceu) {
          cresceu = false;
          for (const t of d.tasks) if (t.parentId && mortos.has(t.parentId) && !mortos.has(t.id)) { mortos.add(t.id); cresceu = true; }
        }
        return sincronizarPedidoLocal({ ...d, tasks: d.tasks.filter((t) => !mortos.has(t.id)) }, d.tasks.find((t) => t.id === id)?.pedidoId, demo);
      });
      void persist("/api/tarefas", "DELETE", { id });
    },
    clients,
    clientesInativos,
    talentos,
    addTalento: (t) => { patchDb((d) => ({ talentos: [t, ...d.talentos] })); void persist("/api/talentos", "POST", { talento: t }); },
    updateTalento: (id, patch) => {
      const old = talentos.find((t) => t.id === id);
      if (!old) return;
      const logs = buildTalentoLogs(old, patch, currentUser);
      const fp: Partial<Talento> = logs.length ? { ...patch, comentarios: [...((patch.comentarios ?? old.comentarios) ?? []), ...logs] } : patch;
      patchDb((d) => ({ talentos: d.talentos.map((t) => (t.id === id ? { ...t, ...fp } : t)) }));
      void persist("/api/talentos", "PATCH", { id, patch: fp });
    },
    removeTalento: (id) => { patchDb((d) => ({ talentos: d.talentos.filter((t) => t.id !== id) })); void persist("/api/talentos", "DELETE", { id }); },
    analisarTalento: async (id) => {
      if (demo) return "A análise por IA funciona com o Supabase ligado (fora do modo demo).";
      try {
        const r = await apiJson<{ ok: boolean; talento?: Talento | null; error?: string }>("/api/talentos/analisar", "POST", { id });
        if (r.talento) { const t = r.talento; patchDb((d) => ({ talentos: d.talentos.map((x) => (x.id === id ? { ...x, ...t } : x)) })); }
        return r.ok ? null : (r.error || "Falha na análise.");
      } catch (e) {
        // 422 = análise não concluída (sem currículo, formato, IA…) — a mensagem vem do servidor.
        scheduleReload();
        return e instanceof Error ? e.message : "Falha na análise.";
      }
    },
    produtos,
    addProduto: (p) => {
      const agora = new Date().toISOString();
      const novo: Produto = { ...p, id: `p-${Date.now()}`, criada: agora, atualizada: agora, historico: [logComentario(currentUser, `cadastrou o produto em ${p.categoria}${resumoQuantidades(p.quantidades)}`)] };
      patchDb((d) => ({ produtos: [...d.produtos, novo] }));
      void persist("/api/estoque", "POST", { produto: novo });
      return novo;
    },
    updateProduto: (id, patch) => {
      const old = produtos.find((x) => x.id === id);
      if (!old) return;
      const logs = buildProdutoLogs(old, patch, currentUser);
      const fp: Partial<Produto> = logs.length ? { ...patch, historico: [...(old.historico ?? []), ...logs] } : patch;
      patchDb((d) => ({ produtos: d.produtos.map((x) => (x.id === id ? { ...x, ...fp, atualizada: new Date().toISOString() } : x)) }));
      void persist("/api/estoque", "PATCH", { id, patch: fp });
    },
    removeProduto: (id) => { patchDb((d) => ({ produtos: d.produtos.filter((x) => x.id !== id) })); void persist("/api/estoque", "DELETE", { id }); },
    pedidos,
    addPedido: (p) => {
      const agora = new Date().toISOString();
      // Necessidade real: o estoque disponível na Fábrica atende as lojas; só o que falta vira produção.
      const plano = planoDeProducao(p.itens, { produtos, pedidos, tasks });
      const doEstoque = Object.keys(plano.doEstoque).length ? plano.doEstoque : undefined;
      const novo: Pedido = { ...p, ...(doEstoque ? { doEstoque } : {}), id: `ped-${Date.now()}`, status: "aberta", criadoPor: currentUser.id, criada: agora, atualizada: agora, historico: [logComentario(currentUser, "criou a reposição")] };
      const atendidos = plano.produtos.filter((x) => x.doEstoque > 0);
      if (atendidos.length) novo.historico!.push(logComentario(currentUser, `usou o estoque da Fábrica (sem produção): ${atendidos.map((x) => `${x.nome} ${x.doEstoque} un.${x.produzir ? ` (produzir ${x.produzir})` : " (nada a produzir)"}`).join("; ")}`));
      // Ciclo completo: PRODUÇÃO por produto, EXPEDIÇÃO por unidade (separar) e UNIDADES por unidade
      // (a loja confere o que recebeu). Todas vencem na entrega.
      const prod = tarefasDaOrdem(novo, produtos, currentUser);
      const exped = tarefasPorUnidadeDaOrdem(novo, produtos, currentUser, "expedicao");
      const receb = tarefasPorUnidadeDaOrdem(novo, produtos, currentUser, "unidade");
      const tarefas = [...prod, ...exped, ...receb];
      if (tarefas.length) novo.historico!.push(logComentario(currentUser, `gerou ${prod.length} ${prod.length === 1 ? "tarefa" : "tarefas"} de produção, ${exped.length} de expedição e ${receb.length} de recebimento nas lojas`));
      patchDb((d) => ({ pedidos: [novo, ...d.pedidos], tasks: [...tarefas, ...d.tasks] }));
      // A ordem precisa existir ANTES das tarefas (FK tarefas.pedido_id): grava a ordem, espera,
      // e só então as tarefas. Uma tarefa que falhar é tentada mais uma vez antes de desistir.
      void (async () => {
        const r = await persist("/api/pedidos", "POST", { pedido: novo });
        if (!r.ok) return; // o persist já agendou o reload: a reposição some da tela
        await Promise.all(tarefas.map(async (t) => {
          const r1 = await persist("/api/tarefas", "POST", { task: t });
          if (!r1.ok) { await new Promise((res) => setTimeout(res, 600)); await persist("/api/tarefas", "POST", { task: t }); }
        }));
      })();
      return novo;
    },
    updatePedido: (id, patch) => {
      const old = pedidos.find((x) => x.id === id);
      if (!old) return;
      const logs = buildPedidoLogs(old, patch, currentUser, produtos);
      const fp: Partial<Pedido> = logs.length ? { ...patch, historico: [...(old.historico ?? []), ...logs] } : patch;
      patchDb((d) => ({ pedidos: d.pedidos.map((x) => (x.id === id ? { ...x, ...fp, atualizada: new Date().toISOString() } : x)) }));
      void persist("/api/pedidos", "PATCH", { id, patch: fp });
    },
    // Excluir a ordem leva junto as tarefas de produção que ela gerou (no banco, FK on delete cascade).
    removePedido: (id) => { patchDb((d) => ({ pedidos: d.pedidos.filter((x) => x.id !== id), tasks: d.tasks.filter((t) => t.pedidoId !== id) })); void persist("/api/pedidos", "DELETE", { id }); },
    unidades,
    addUnidade: (u, aoFalhar) => {
      // Slug único a partir de "cidade nome"; colisão ganha sufixo numérico.
      const base = slugify(`${u.cidade} ${u.nome}`) || `loja-${Date.now()}`;
      let slug = base, n = 2;
      while (unidades.some((x) => x.slug === slug)) slug = `${base}-${n++}`;
      // Código da operação (estoque/tarefas): o nome da loja ("Santa Mônica" → "santa-monica"), único e fixo.
      const baseCod = (u.codigo || slugify(u.nome) || `loja-${Date.now()}`).slice(0, 40);
      let codigo = baseCod, k = 2;
      while (codigo === "fabrica" || unidades.some((x) => x.codigo === codigo)) codigo = `${baseCod}-${k++}`;
      const ordem = Math.max(0, ...unidades.filter((x) => (x.ordem ?? 0) < 99).map((x) => x.ordem ?? 0)) + 1;
      const nova: Unidade = { ordem, ...u, codigo, id: `u-${Date.now()}`, slug, criada: new Date().toISOString() };
      patchDb((d) => ({ unidades: [...d.unidades, nova] }));
      void persist("/api/unidades", "POST", { unidade: nova }).then((r) => { if (!r.ok) aoFalhar?.(r.error ?? "Falha ao salvar."); });
      return nova;
    },
    updateUnidade: (id, patch, aoFalhar) => {
      // Loja ainda sem código (cadastro vindo do RH): ganha um ao ser salva, para poder entrar na operação.
      const atual = unidades.find((x) => x.id === id);
      if (atual && !atual.codigo && !patch.codigo) {
        const baseCod = (slugify(patch.nome ?? atual.nome) || `loja-${Date.now()}`).slice(0, 40);
        let codigo = baseCod, k = 2;
        while (codigo === "fabrica" || unidades.some((x) => x.codigo === codigo)) codigo = `${baseCod}-${k++}`;
        patch = { ...patch, codigo };
      }
      patchDb((d) => ({ unidades: d.unidades.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
      void persist("/api/unidades", "PATCH", { id, patch }).then((r) => { if (!r.ok) aoFalhar?.(r.error ?? "Falha ao salvar."); });
    },
    removeUnidade: (id, aoFalhar) => {
      patchDb((d) => ({
        unidades: d.unidades.filter((x) => x.id !== id),
        vagas: d.vagas.filter((v) => v.unidadeId !== id),
        talentos: d.talentos.map((t) => (t.unidadeId === id ? { ...t, unidadeId: undefined, vagaId: undefined } : t)),
      }));
      void persist("/api/unidades", "DELETE", { id }).then((r) => { if (!r.ok) aoFalhar?.(r.error ?? "Falha ao excluir."); });
    },
    vagas,
    addVaga: (v) => {
      const nova: Vaga = { ...v, id: `v-${Date.now()}`, criada: new Date().toISOString() };
      patchDb((d) => ({ vagas: [...d.vagas, nova] }));
      void persist("/api/vagas", "POST", { vaga: nova });
      return nova;
    },
    updateVaga: (id, patch) => {
      patchDb((d) => ({
        vagas: d.vagas.map((x) => (x.id === id ? { ...x, ...patch } : x)),
        // Renomear a vaga reflete no texto dos candidatos vinculados.
        talentos: patch.titulo ? d.talentos.map((t) => (t.vagaId === id ? { ...t, vaga: patch.titulo } : t)) : d.talentos,
      }));
      void persist("/api/vagas", "PATCH", { id, patch });
    },
    removeVaga: (id) => {
      patchDb((d) => ({ vagas: d.vagas.filter((x) => x.id !== id), talentos: d.talentos.map((t) => (t.vagaId === id ? { ...t, vagaId: undefined } : t)) }));
      void persist("/api/vagas", "DELETE", { id });
    },
    linkbio,
    setLinkbio: (patch) => { patchDb((d) => ({ linkbio: { ...d.linkbio, ...patch } })); void persist("/api/vagas", "PATCH", { pagina: patch }); },
    gruposInternos,
    criarGrupoInterno: (g) => {
      void (async () => {
        let grupo = g;
        try { grupo = { ...g, logo: (await resolverImagem(g.logo, "grupos", g.id)) || undefined }; }
        catch (e) { console.error("Falha ao enviar o logo:", e); }
        patchDb((d) => ({ gruposInternos: [...d.gruposInternos, grupo] }));
        void persist("/api/grupos", "POST", { grupo });
      })();
    },
    updateGrupoInterno: (id, patch) => {
      void (async () => {
        let p = patch;
        if ("logo" in patch) {
          try { p = { ...patch, logo: (await resolverImagem(patch.logo, "grupos", id)) || undefined }; }
          catch (e) { console.error("Falha ao enviar o logo:", e); return; }
        }
        patchDb((d) => ({ gruposInternos: d.gruposInternos.map((x) => (x.id === id ? { ...x, ...p } : x)) }));
        void persist("/api/grupos", "PATCH", { id, patch: p });
      })();
    },
    removerGrupoInterno: (id) => { patchDb((d) => ({ gruposInternos: d.gruposInternos.filter((x) => x.id !== id) })); void persist("/api/grupos", "DELETE", { id }); },
    workspace,
    setWorkspace: (patch) => {
      void (async () => {
        let p = patch;
        if ("logo" in patch) {
          try { p = { ...patch, logo: (await resolverImagem(patch.logo, "workspace", "logo")) || null }; }
          catch (e) { console.error("Falha ao enviar o logo:", e); return; }
        }
        patchDb((d) => ({ workspace: { ...d.workspace, ...p } }));
        void persist("/api/workspace", "PATCH", p);
      })();
    },
    restaurarDados: () => {
      if (!demo) { void reload(); return; }
      setDb(seedDb());
    },

    screen,
    goto: (s) => {
      // Ao trocar de SETOR, reseta o filtro de Responsável para "Todos".
      if (!ownScopeOnly && setorDe(s) !== setorDe(screen)) setGlobalGestor("todos");
      if (s !== screen) { setGlobalCliente(""); setGlobalStatus(""); setGlobalPrio(""); setGlobalLocal(""); }
      setScreen(s);
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.set("page", s);
        window.history.replaceState(null, "", url.pathname + url.search + url.hash);
      }
    },
    sidebarOpen,
    toggleSidebar: () => setSidebarOpen((v) => !v),
    expanded,
    toggleSector: (id) => setExpanded((e) => ({ ...e, [id]: !e[id] })),
    expandSector: (id) => { setSidebarOpen(true); setExpanded({ [id]: true }); },

    // Cargos com escopo próprio só enxergam os próprios dados (filtro travado).
    globalGestor: ownScopeOnly ? currentUser.id : globalGestor,
    setGlobalGestor: ownScopeOnly ? () => {} : setGlobalGestor,
    escopoGestor: ownScopeOnly ? currentUser.id : "todos",
    globalCliente, setGlobalCliente,
    globalStatus, setGlobalStatus,
    globalPrio, setGlobalPrio,
    globalLocal, setGlobalLocal,
    listView,
    setListView,
    listGroupBy,
    setListGroupBy,

    taskDetailOpen,
    setTaskDetailOpen,
    pedidoDetailOpen,
    setPedidoDetailOpen,
    talentoDetailOpen,
    setTalentoDetailOpen,
    taskFormOpen,
    setTaskFormOpen,
    taskFormPrefill,
    setTaskFormPrefill,
    talentoFormOpen,
    setTalentoFormOpen,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Helpers shared by screens. */
export function gestorOf(team: TeamMember[], id: string): TeamMember {
  return team.find((t) => t.id === id) ?? team[0] ?? FALLBACK_USER;
}

/** Um comentário de log "Fulano <ação>". */
function logComentario(user: TeamMember, msg: string): Comentario {
  return { id: crypto.randomUUID(), message: `${user.nome} ${msg}`, author: user.id, created_at: new Date().toISOString(), tipo: "log" as const };
}

// Gera comentários de log p/ as mudanças de campos de uma tarefa.
function buildTaskLogs(old: Task, patch: Partial<Task>, user: TeamMember, team: TeamMember[], clients: Client[]): Comentario[] {
  const parts: string[] = [];
  if (patch.titulo != null && patch.titulo !== old.titulo) parts.push(`renomeou a tarefa para "${patch.titulo}"`);
  if (patch.status != null && patch.status !== old.status) parts.push(`mudou o status para "${statusInfo[patch.status].label}"`);
  if (patch.prio != null && patch.prio !== old.prio) parts.push(`mudou a prioridade para "${prioInfo[patch.prio].label}"`);
  if (patch.gestor != null && patch.gestor !== old.gestor) parts.push(`alterou o responsável para ${gestorOf(team, patch.gestor).nome}`);
  if (patch.cliente != null && patch.cliente !== old.cliente) parts.push(`alterou o cliente para ${clienteDe(clients, patch.cliente)?.nome ?? patch.cliente}`);
  if ((patch.venc != null && patch.venc !== old.venc) || (patch.vencHora != null && patch.vencHora !== old.vencHora)) {
    const d = patch.venc ?? old.venc;
    const h = patch.vencHora ?? old.vencHora;
    parts.push(`alterou o vencimento para ${d}${h ? ` ${h}` : ""}`);
  }
  if ("desc" in patch && (patch.desc ?? "") !== (old.desc ?? "")) parts.push("alterou a descrição");
  if ("produtoId" in patch && (patch.produtoId ?? "") !== (old.produtoId ?? "")) parts.push(patch.produtoId ? `definiu o produto ${nomeProduto(produtosGlobais, patch.produtoId)}` : "removeu o produto");
  if ("quantidade" in patch && (patch.quantidade ?? 0) !== (old.quantidade ?? 0)) parts.push(`alterou a quantidade de ${old.quantidade ?? 0} para ${patch.quantidade ?? 0}`);
  if (patch.conferencia) {
    const antes = linhasDaTarefa(old), rot = rotuloRealizado(old.categoria).toLowerCase();
    for (const l of patch.conferencia) {
      const a = antes.find((x) => x.produtoId === l.produtoId)?.feito;
      if (a !== l.feito) parts.push(l.feito == null ? `limpou o ${rot} de ${nomeProduto(produtosGlobais, l.produtoId)}` : `registrou ${rot} ${l.feito} de ${nomeProduto(produtosGlobais, l.produtoId)} (pedido ${l.pedido})`);
    }
  }
  return parts.map((msg) => logComentario(user, msg));
}
// Nome do produto nos logs de tarefa (buildTaskLogs não recebe o store; o AppProvider mantém esta lista).
let produtosGlobais: Produto[] = [];

// Log de atividade do CANDIDATO (status/vaga/qualidade).
function buildTalentoLogs(old: Talento, patch: Partial<Talento>, user: TeamMember): Comentario[] {
  const txt = (v: unknown) => (v == null || v === "" ? "—" : String(v));
  const dif = (k: keyof Talento) => k in patch && String(patch[k] ?? "") !== String(old[k] ?? "");
  const parts: string[] = [];
  if (dif("nome")) parts.push(`renomeou o candidato para "${patch.nome}"`);
  if (dif("status")) parts.push(`alterou o status de ${txt(old.status)} para ${txt(patch.status)}`);
  if (dif("vaga")) parts.push(`alterou a vaga de ${txt(old.vaga)} para ${txt(patch.vaga)}`);
  if (dif("qualidade")) parts.push(`alterou a qualidade de ${txt(old.qualidade)} para ${txt(patch.qualidade)}`);
  if (dif("fone")) parts.push(`alterou o WhatsApp`);
  return parts.map((msg) => logComentario(user, msg));
}

/** "· Fábrica 8 · Centro 2" só dos locais com quantidade; vazio se tudo zero. */
function resumoQuantidades(q: Record<string, number>): string {
  const partes = LOCAIS_ESTOQUE.filter((l) => qtdEm(q, l.id) > 0).map((l) => `${l.label} ${qtdEm(q, l.id)}`);
  return partes.length ? ` (${partes.join(" · ")})` : "";
}

// Log de atividade do PRODUTO (nome / categoria / quantidade por local).
function buildProdutoLogs(old: Produto, patch: Partial<Produto>, user: TeamMember): Comentario[] {
  const parts: string[] = [];
  if (patch.nome != null && patch.nome !== old.nome) parts.push(`renomeou o produto para "${patch.nome}"`);
  if (patch.categoria != null && patch.categoria !== old.categoria) parts.push(`alterou a categoria de ${old.categoria || "—"} para ${patch.categoria}`);
  if (patch.quantidades) {
    for (const l of LOCAIS_ESTOQUE) {
      const de = qtdEm(old.quantidades, l.id), para = qtdEm(patch.quantidades, l.id);
      if (de !== para) parts.push(`atualizou a quantidade de ${de} para ${para} em ${l.label}`);
    }
  }
  return parts.map((msg) => logComentario(user, msg));
}

/** Modo demo: vencidas em "A verificar"/"Em produção" viram "Atrasada" com log de sistema. */
function marcarAtrasadasLocal(tasks: Task[]): Task[] {
  const agora = Date.now();
  return tasks.map((t) => {
    if (t.status !== "verificar" && t.status !== "em andamento") return t;
    if (ehEncomendaLoja(t) && t.status === "em andamento") return t; // Recebida: esperando o cliente
    const d = parseBR(t.venc);
    if (!d) return t;
    const m = /^(\d{1,2}):(\d{2})/.exec(t.vencHora ?? "");
    const venc = d.getTime() + (m ? (Number(m[1]) * 60 + Number(m[2])) * 60000 : 24 * 3600000 - 60000);
    if (venc >= agora) return t;
    const log: Comentario = { id: crypto.randomUUID(), message: `⏰ Sistema marcou como "Atrasada": venceu em ${t.venc}${t.vencHora ? ` ${t.vencHora}` : ""}.`, author: "sistema", created_at: new Date().toISOString(), tipo: "log" };
    return { ...t, status: "atrasada", comentarios: [...(t.comentarios ?? []), log] };
  });
}

/**
 * Tarefas de produção de uma ordem: uma por produto ("Banoffinha: 10"), com o detalhe por
 * unidade na descrição, vencendo na data de entrega e sob responsabilidade de quem criou.
 */
function tarefasDaOrdem(pedido: Pedido, produtos: Produto[], user: TeamMember): Task[] {
  // PRODUÇÃO: uma tarefa por produto × unidade ("Banoffinha - Centro: 3"), com a linha de
  // conferência (pedido × produzido). Inclui a parte da Fábrica.
  const now = fmtNowBR();
  const ordemCat = (c: string) => { const i = CATEGORIAS_ESTOQUE.findIndex((x) => x.v === c); return i < 0 ? 999 : i; };
  const ids = Object.keys(pedido.itens)
    .map((id) => ({ id, p: produtos.find((x) => x.id === id) }))
    .sort((a, b) => (ordemCat(a.p?.categoria ?? "") - ordemCat(b.p?.categoria ?? "")) || (a.p?.nome ?? "").localeCompare(b.p?.nome ?? "", "pt"));
  const base = Date.now();
  const out: Task[] = [];
  for (const { id, p } of ids) {
    const nome = p?.nome ?? "Produto removido";
    for (const l of LOCAIS_ESTOQUE) {
      // O que o estoque da Fábrica já atende não vira produção (necessidade real).
      const doEst = qtdDoEstoque(pedido, id, l.id);
      const q = itemQtd(pedido.itens, id, l.id) - doEst;
      if (q <= 0) continue;
      const desc = `<p><strong>Lista de reposição:</strong> ${pedido.titulo}${pedido.entrega ? ` · entrega ${pedido.entrega}` : ""}</p><p>Produzir <strong>${q} un. de ${nome}</strong> para <strong>${l.label}</strong>.${doEst ? ` As outras ${doEst} un. saem do estoque da Fábrica.` : ""} Registre o produzido antes de concluir.</p>`;
      out.push({
        id: `t-${base}-p${out.length}`, titulo: `${nome} - ${l.label}: ${q}`, gestor: user.id, status: "verificar", prio: "normal", tipo: "Produção", categoria: "operacional",
        pedidoId: pedido.id, produtoId: id, quantidade: q, local: l.id, conferencia: [{ produtoId: id, pedido: q }],
        criada: now.date, criadaHora: now.hora, venc: pedido.entrega ?? now.date, vencHora: DEFAULT_DUE_TIME, desc,
        comentarios: [{ id: crypto.randomUUID(), message: `📦 Criada automaticamente pela reposição "${pedido.titulo}".`, author: "sistema", created_at: new Date().toISOString(), tipo: "log" as const }],
      });
    }
  }
  return out;
}

/**
 * Espelho local de lib/tarefas-server.ts: produção concluída soma a quantidade no estoque da
 * Fábrica; reaberta estorna. Com Supabase o servidor grava e registra os logs (a tela só
 * antecipa o número); no demo, grava também o histórico aqui.
 */
function aplicarEstoqueLocal(d: Db, t: Task, de: TaskStatus, para: TaskStatus, demo: boolean): Db {
  const feita = (s: TaskStatus) => s === "concluida" || s === "validada";
  if (!ehProducao(t) || feita(de) === feita(para)) return d;
  const linhas = linhasDaTarefa(t);
  if (!linhas.length) return d;
  const sinal = feita(para) ? 1 : -1;
  return {
    ...d,
    produtos: d.produtos.map((p) => {
      const q = linhas.filter((l) => l.produtoId === p.id).reduce((s, l) => s + qtdEfetiva(l), 0);
      if (q <= 0) return p;
      const atual = qtdEm(p.quantidades, "fabrica"), novo = Math.max(0, atual + sinal * q);
      const log: Comentario = { id: crypto.randomUUID(), message: `Sistema ${sinal > 0 ? "somou" : "estornou"} ${q} un. na Fábrica (${atual} → ${novo}) — tarefa "${t.titulo}" ${sinal > 0 ? "concluída" : "reaberta"}`, author: "sistema", created_at: new Date().toISOString(), tipo: "log" };
      return { ...p, quantidades: { ...p.quantidades, fabrica: novo }, atualizada: new Date().toISOString(), historico: demo ? [...(p.historico ?? []), log] : p.historico };
    }),
  };
}

/**
 * Encomenda da loja Entregue: o recebido sai do estoque da loja (no banco, quem dá a baixa é o
 * pedido do CRM ao ir para "Entregue"; aqui a tela antecipa). Reaberta, devolve.
 */
function aplicarEntregaEncomendaLocal(d: Db, t: Task, de: TaskStatus, para: TaskStatus): Db {
  const feita = (s: TaskStatus) => s === "concluida" || s === "validada";
  if (!ehEncomendaLoja(t) || !t.local || t.local === "fabrica" || feita(de) === feita(para)) return d;
  const linhas = linhasDaTarefa(t);
  if (!linhas.length) return d;
  const local = t.local, sinal = feita(para) ? -1 : 1;
  return {
    ...d,
    produtos: d.produtos.map((p) => {
      const q = linhas.filter((l) => l.produtoId === p.id).reduce((s, l) => s + qtdEfetiva(l), 0);
      if (q <= 0) return p;
      return { ...p, quantidades: { ...p.quantidades, [local]: Math.max(0, qtdEm(p.quantidades, local) + sinal * q) }, atualizada: new Date().toISOString() };
    }),
  };
}

/** Espelho local de aplicarEstoqueRecebimento: o recebimento move Fábrica → unidade (encomenda: no Recebido). */
function aplicarRecebimentoLocal(d: Db, t: Task, de: TaskStatus, para: TaskStatus): Db {
  const d2 = aplicarEntregaEncomendaLocal(d, t, de, para);
  if ((!ehUnidade(t) && !ehEncomendaLoja(t)) || !t.local || t.local === "fabrica" || passouDaConferencia(t, de) === passouDaConferencia(t, para)) return d2;
  d = d2;
  const ped = t.pedidoId ? d.pedidos.find((p) => p.id === t.pedidoId) : undefined;
  const local = t.local, ida = passouDaConferencia(t, para);
  const linhas = linhasDaTarefa(t);
  const qtdDe = (pid: string) => (linhas.length ? linhas.filter((l) => l.produtoId === pid).reduce((s, l) => s + qtdEfetiva(l), 0) : ped ? itemQtd(ped.itens, pid, local) : 0);
  return {
    ...d,
    produtos: d.produtos.map((p) => {
      const q = qtdDe(p.id);
      if (q <= 0) return p;
      const fab = qtdEm(p.quantidades, "fabrica"), uni = qtdEm(p.quantidades, local);
      const quantidades = ida ? { ...p.quantidades, fabrica: Math.max(0, fab - q), [local]: uni + q } : { ...p.quantidades, fabrica: fab + q, [local]: Math.max(0, uni - q) };
      return { ...p, quantidades, atualizada: new Date().toISOString() };
    }),
  };
}

/**
 * Espelho local do que o servidor faz em /api/tarefas: a ordem acompanha as tarefas que gerou
 * (alguma começou → em produção; todas concluídas → concluída). No modo demo é a única
 * sincronização; com Supabase a UI só antecipa o que o servidor vai gravar.
 */
function sincronizarPedidoLocal(d: Db, pedidoId: string | undefined, demo: boolean): Partial<Db> {
  if (!pedidoId) return { tasks: d.tasks };
  const pedido = d.pedidos.find((p) => p.id === pedidoId);
  if (!pedido) return { tasks: d.tasks };
  const novo = statusDerivadoDoPedido(pedido.status, d.tasks.filter((t) => t.pedidoId === pedidoId).map((t) => t.status));
  if (!novo) return { tasks: d.tasks };
  const log: Comentario = { id: crypto.randomUUID(), message: `Sistema mudou o status para "${pedidoStatusInfo(novo).label}" (pelas tarefas de produção)`, author: "sistema", created_at: new Date().toISOString(), tipo: "log" };
  // Com Supabase o log de verdade é o do servidor; aqui só o status muda, para não duplicar.
  const atualizado: Pedido = { ...pedido, status: novo, atualizada: new Date().toISOString(), historico: demo ? [...(pedido.historico ?? []), log] : pedido.historico };
  return { tasks: d.tasks, pedidos: d.pedidos.map((p) => (p.id === pedidoId ? atualizado : p)) };
}

/**
 * Tarefas por UNIDADE de uma ordem (uma por loja que recebe algo), com "produto: quantidade"
 * na descrição:
 *  - "expedicao": a expedição separa e envia  → "Expedição - Centro - dd/mm/aaaa";
 *  - "unidade":   a loja confere o recebimento → "Recebimento - Centro - dd/mm/aaaa".
 */
function tarefasPorUnidadeDaOrdem(pedido: Pedido, produtos: Produto[], user: TeamMember, setor: "expedicao" | "unidade"): Task[] {
  const exp = setor === "expedicao";
  const now = fmtNowBR();
  const ordemCat = (c: string) => { const i = CATEGORIAS_ESTOQUE.findIndex((x) => x.v === c); return i < 0 ? 999 : i; };
  const totais = totalPorLocal(pedido.itens);
  const base = Date.now();
  // A parte da Fábrica fica na Fábrica: não gera expedição nem recebimento.
  return LOCAIS_ESTOQUE.filter((l) => l.id !== "fabrica" && totais[l.id] > 0).map((l, i) => {
    const linhas = Object.keys(pedido.itens)
      .map((id) => ({ id, nome: produtos.find((x) => x.id === id)?.nome ?? "Produto removido", cat: produtos.find((x) => x.id === id)?.categoria ?? "", qtd: itemQtd(pedido.itens, id, l.id) }))
      .filter((x) => x.qtd > 0)
      .sort((a, b) => (ordemCat(a.cat) - ordemCat(b.cat)) || a.nome.localeCompare(b.nome, "pt"));
    const intro = exp ? "" : `<p>Confira o que chegou da expedição. Faltou ou sobrou algum produto? Registre o recebido de cada produto antes de concluir.</p>`;
    const desc = `<p><strong>Lista de reposição:</strong> ${pedido.titulo}${pedido.entrega ? ` · entrega ${pedido.entrega}` : ""}</p>${intro}<p><strong>${l.label}</strong> — ${totais[l.id]} un. ${exp ? "a separar" : "a receber"}:</p><ul>${linhas.map((x) => `<li>${x.nome}: <strong>${x.qtd}</strong></li>`).join("")}</ul>`;
    return {
      id: `t-${base}-${exp ? "e" : "u"}${i}`, titulo: `${exp ? "Expedição" : "Recebimento"} - ${l.label} - ${pedido.entrega ?? now.date}`, gestor: user.id, status: "verificar", prio: "normal", tipo: exp ? "Expedição" : "Recebimento", categoria: exp ? CATEGORIA_EXPEDICAO : CATEGORIA_UNIDADE, pedidoId: pedido.id, local: l.id,
      conferencia: linhas.map((x) => ({ produtoId: x.id, pedido: x.qtd })),
      criada: now.date, criadaHora: now.hora, venc: pedido.entrega ?? now.date, vencHora: DEFAULT_DUE_TIME, desc,
      comentarios: [{ id: crypto.randomUUID(), message: `📦 Criada automaticamente pela reposição "${pedido.titulo}".`, author: "sistema", created_at: new Date().toISOString(), tipo: "log" as const }],
    };
  });
}

// Log de atividade da ORDEM DE SERVIÇO (título / status / entrega / itens por produto × unidade).
function buildPedidoLogs(old: Pedido, patch: Partial<Pedido>, user: TeamMember, produtos: Produto[]): Comentario[] {
  const parts: string[] = [];
  if (patch.titulo != null && patch.titulo !== old.titulo) parts.push(`renomeou a reposição para "${patch.titulo}"`);
  if (patch.status != null && patch.status !== old.status) parts.push(`mudou o status para "${pedidoStatusInfo(patch.status).label}"`);
  if ("entrega" in patch && (patch.entrega ?? "") !== (old.entrega ?? "")) parts.push(patch.entrega ? `alterou a entrega para ${patch.entrega}` : "removeu a data de entrega");
  if (patch.itens) {
    const ids = new Set([...Object.keys(old.itens), ...Object.keys(patch.itens)]);
    for (const pid of ids) for (const l of LOCAIS_ESTOQUE) {
      const de = itemQtd(old.itens, pid, l.id), para = itemQtd(patch.itens, pid, l.id);
      if (de !== para) parts.push(`alterou ${nomeProduto(produtos, pid)} em ${l.label} de ${de} para ${para}`);
    }
  }
  return parts.map((msg) => logComentario(user, msg));
}

export function filterByGestor<T extends { gestor: string }>(items: T[], g: string): T[] {
  return g === "todos" ? items : items.filter((i) => i.gestor === g);
}

const SCOPE_TO_SETOR: Record<string, string> = { operacional: "Operacional", recrutamento: "Recrutamento" };

// Responsáveis elegíveis p/ um escopo de tarefa (ativos + cargo do setor).
export function responsaveisDoScope(team: TeamMember[], scope?: string) {
  const setor = SCOPE_TO_SETOR[scope ?? "operacional"] ?? "Operacional";
  const cargos = cargosDoSetor(setor);
  return team.filter((t) => t.ativo !== false && cargos.includes(t.cargo));
}

// Ordem dos grupos/colunas. Tarefa não tem mais "validada": "Concluída" é o fim (fica oculta por padrão).
export const STATUS_ORDER: TaskStatus[] = ["verificar", "em andamento", "atrasada", "concluida"];
/** Status que uma pessoa pode escolher: "Atrasada" é só do sistema (vencimento). "Concluída" é o último.
 *  Expedição não tem "Em produção": vai direto de A verificar para Concluída. */
export const statusEscolhiveis = (_canSeeAll: boolean, expedicao = false /* Expedição ou Unidades */): TaskStatus[] =>
  (["verificar", "em andamento", "concluida"] as TaskStatus[]).filter((s) => !expedicao || s !== "em andamento");
/** Próximo status do fluxo (A verificar → Em produção → Concluída), entre os que a pessoa
 *  pode escolher (`opcoes` = statusEscolhiveis). "Atrasada" segue para Concluída. null = fim do fluxo. */
export const proximoStatusTarefa = (atual: TaskStatus, opcoes: TaskStatus[], encomendaLoja = false): TaskStatus | null => {
  const fluxo: TaskStatus[] = ["verificar", "em andamento", "concluida"];
  // Atrasada: produção segue para Concluída; encomenda da loja (ainda não recebida) para Recebido.
  const i = atual === "atrasada" ? fluxo.indexOf(encomendaLoja ? "verificar" : "em andamento") : fluxo.indexOf(atual);
  if (i < 0) return null;
  return fluxo.slice(i + 1).find((s) => opcoes.includes(s)) ?? null;
};
/** Colunas/grupos de status de uma lista (Produção ou Expedição). */
export const statusDaLista = (expedicao: boolean): TaskStatus[] => (expedicao ? STATUS_ORDER.filter((s) => s !== "em andamento") : STATUS_ORDER);
export const PRIO_ORDER: Prioridade[] = ["urgente", "alta", "normal", "baixa"];
