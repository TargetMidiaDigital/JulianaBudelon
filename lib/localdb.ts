import type { CargoDef, Client, GrupoInterno, LinkBioConfig, NivelAcesso, Pedido, Produto, Talento, Task, TeamMember, Unidade, Vaga, Workspace } from "./types";
import {
  seedTeam, seedSenhas, seedClients, seedTasks, seedTalentos, seedGrupos, seedWorkspace, seedAcessos, seedEscopoProprio,
  seedUnidades, seedVagas, seedLinkBio, cargoDoCatalogo,
} from "./seed";
import { CARGOS_PADRAO } from "./acesso";

/**
 * "BANCO" LOCAL (fase sem backend): um objeto no localStorage, compartilhado entre o
 * painel (store.tsx) e a página pública de vagas (/vagas), que grava candidaturas aqui.
 * Quando houver Supabase, este módulo vira a camada de acesso ao banco.
 */
export type Db = {
  /** Versão do seed. Quando os dados de exemplo mudam de forma incompatível, sobe aqui
   *  e `loadDb` refaz só a parte afetada (sem apagar o resto do que foi editado). */
  seedVersion?: number;
  team: TeamMember[];
  senhas: Record<string, string>; // id do usuário → senha (só na demo)
  clients: Client[];
  tasks: Task[];
  talentos: Talento[];
  produtos: Produto[];
  pedidos: Pedido[];
  unidades: Unidade[];
  vagas: Vaga[];
  linkbio: LinkBioConfig;
  gruposInternos: GrupoInterno[];
  workspace: Workspace;
  acessos: Record<string, Record<string, NivelAcesso>>;
  escopoProprio: Record<string, boolean>;
  lojasDoCargo?: Record<string, string[]>;
  /** Cargos cadastrados (Configurações → Acessos → Cargos). */
  cargos: CargoDef[];
};

export const DB_KEY = "jb.db.v1";

export const SEED_VERSION = 5;

export function seedDb(): Db {
  return {
    seedVersion: SEED_VERSION,
    team: seedTeam, senhas: seedSenhas, clients: seedClients, tasks: seedTasks, talentos: seedTalentos, produtos: [], pedidos: [],
    unidades: seedUnidades, vagas: seedVagas, linkbio: seedLinkBio,
    gruposInternos: seedGrupos, workspace: seedWorkspace, acessos: seedAcessos, escopoProprio: seedEscopoProprio,
    cargos: CARGOS_PADRAO,
  };
}

const TITULOS_EXEMPLO_ANTIGOS = [
  "Revisar campanha de agendamentos", "Subir coleção de inverno nos anúncios", "Otimizar campanha de captação de leads",
  "Configurar cardápio no WhatsApp", "Montar relatório mensal", "Validar pixel de conversão", "Recarregar saldo da conta",
  "Ajustar criativos do feed", "Organizar pasta de referências", "Alinhar retomada das campanhas", "Enviar relatório semanal",
  "Trocar imagem da campanha de matrícula", "Revisar segmentação por região",
];

export function loadDb(): Db {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (!raw) return seedDb();
    const d = JSON.parse(raw) as Partial<Db>;
    const seed = seedDb();
    // Campos novos (unidades/vagas/linkbio) entram do seed se o banco salvo for de antes deles.
    const out: Db = { ...seed, ...d };
    // v2 (15/09/2026): catálogo de vagas trocado pelos cargos reais da Ju Budelon. Um banco
    // salvo antes disso ainda tem as vagas antigas ("Atendente", "Caixa"…): troca vagas e
    // candidatos de exemplo pelos novos, mantendo unidades, tarefas, pessoas e o resto.
    if ((d.seedVersion ?? 1) < 2) {
      out.vagas = seed.vagas;
      out.talentos = seed.talentos;
    }
    // v3 (28/09/2026): vagas ganharam descrição/requisitos/diferenciais (base da análise por IA).
    // Vagas salvas sem esses textos recebem o padrão do catálogo; as já editadas ficam como estão.
    if ((d.seedVersion ?? 1) < 3) {
      out.vagas = out.vagas.map((v) => {
        if (v.descricao || v.requisitos) return v;
        const c = cargoDoCatalogo(v.titulo);
        return c ? { ...v, descricao: c.descricao, requisitos: c.requisitos, diferenciais: c.diferenciais } : v;
      });
    }
    // v4 (09/11/2026): saem as tarefas de exemplo de outro projeto ("Validar pixel de conversão"…).
    // Só as do exemplo (ids t1…t13 com o título original); as criadas pela equipe ficam.
    if ((d.seedVersion ?? 1) < 4) {
      const antigas = new Set(TITULOS_EXEMPLO_ANTIGOS);
      out.tasks = out.tasks.filter((t) => !(/^t([1-9]|1[0-3])$/.test(t.id) && antigas.has(t.titulo)));
    }
    // v5 (24/11/2026): cadastro único de lojas — as lojas de exemplo ganham código/operação/retirada.
    // As que já existem (mesmo id) só recebem os campos novos; as que faltam entram do exemplo.
    if ((d.seedVersion ?? 1) < 5) {
      const porId = new Map(seed.unidades.map((u) => [u.id, u]));
      out.unidades = out.unidades.map((u) => (u.codigo === undefined && porId.has(u.id) ? { ...porId.get(u.id)!, ...u, nome: porId.get(u.id)!.nome, codigo: porId.get(u.id)!.codigo, operacao: porId.get(u.id)!.operacao, retirada: porId.get(u.id)!.retirada, ordem: porId.get(u.id)!.ordem } : u));
      for (const u of seed.unidades) if (!out.unidades.some((x) => x.id === u.id || (x.codigo && x.codigo === u.codigo))) out.unidades.push(u);
    }
    out.seedVersion = SEED_VERSION;
    return out;
  } catch {
    return seedDb();
  }
}

export function saveDb(d: Db): boolean {
  try { localStorage.setItem(DB_KEY, JSON.stringify(d)); return true; } catch { return false; }
}

/** "Florianópolis Campeche" → "florianopolis-campeche". */
export function slugify(s: string): string {
  return (s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/** Rótulo de exibição da unidade: "Florianópolis — Campeche". */
export function unidadeLabel(u?: Unidade | null): string {
  if (!u) return "—";
  return u.cidade ? `${u.cidade} — ${u.nome}` : u.nome;
}

/** Rótulo do botão de vaga: "Vaga — Caixa [DIURNO]". */
export function vagaLabel(v: Vaga): string {
  return v.turno ? `${v.titulo} [${v.turno.toUpperCase()}]` : v.titulo;
}
