import { NextResponse } from "next/server";
import { getSupabase, type SB } from "@/lib/supabase";
import { nivelNaTela, requireSession, type Sessao } from "@/lib/auth-admin";
import {
  colunasCategoria, colunasCompromisso, colunasProduto, editarPedido, excluirContato, excluirPedido, registrarLogPedido, lerLojasCadastro, lerTudo, mudarStatusPedido, statusLeadValido, statusPedidoValido, subirFotoSeNova, validarConfigServidor,
} from "@/lib/encomendas-server";
import { mudancaManualPermitida, retiradaDasLojas, type Categoria, type Compromisso, type ConfigEncomendas, type PedidoStatus, type ProdutoEncomenda } from "@/lib/encomendas-base";
import type { ScreenPage } from "@/lib/types";
import type { EdicaoPedido } from "@/lib/encomendas-base";

/**
 * Encomendas no painel (tabelas enc_*).
 *  - GET  → { categorias, produtos, config, leads, pedidos, compromissos }  (nível ≥ "ver" em alguma tela de Encomendas).
 *           Só com Lojas → Encomendas: a versão da loja (pedidos com foto do produto e o contato de quem encomendou).
 *  - POST { acao, ... } → { ok }   cada ação exige "editar" na tela correspondente:
 *      Autoatendimento: produto, excluirProduto, categoria, excluirCategoria, ordemCategorias, config
 *      CRM (ou Contatos, para o contato): pedidoStatus, leadStatus, responsavel
 *      Agenda: compromisso, excluirCompromisso
 *      CRM: editarPedido (antes do pagamento confirmado), excluirPedido (Administrador/Gerente, com motivo)
 *      — as duas e a mudança de status ficam no histórico (enc_pedido_log: quem, o quê, quando).
 *  O status do pedido cria as tarefas (pagamento confirmado) e mexe no estoque (Entregue) — lib/encomendas-server.
 */
export const dynamic = "force-dynamic";

const PAGES: ScreenPage[] = ["encomendas-autoatendimento", "encomendas-crm", "encomendas-contatos", "encomendas-agenda"];
const DA_ACAO: Record<string, ScreenPage[]> = {
  produto: ["encomendas-autoatendimento"], excluirProduto: ["encomendas-autoatendimento"], categoria: ["encomendas-autoatendimento"],
  excluirCategoria: ["encomendas-autoatendimento"], ordemCategorias: ["encomendas-autoatendimento"], config: ["encomendas-autoatendimento"],
  pedidoStatus: ["encomendas-crm"], leadStatus: ["encomendas-crm", "encomendas-contatos"], responsavel: ["encomendas-crm", "encomendas-contatos"],
  compromisso: ["encomendas-agenda"], excluirCompromisso: ["encomendas-agenda"],
  editarPedido: ["encomendas-crm"], excluirPedido: ["encomendas-crm"], excluirContato: ["encomendas-crm", "encomendas-contatos"],
};

const erro = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });
const ok = (extra: Record<string, unknown> = {}) => NextResponse.json({ ok: true, ...extra });

export async function GET(req: Request) {
  const sb = getSupabase();
  if (!sb) return erro("Banco não configurado.", 503);
  const sess = await requireSession(req, sb);
  if (!sess.ok) return erro(sess.error, sess.status);
  const niveis = await Promise.all(PAGES.map((p) => nivelNaTela(sb, sess.cargo, p)));
  const soLoja = niveis.every((n) => n === "nenhum");
  if (soLoja && (await nivelNaTela(sb, sess.cargo, "lojas-encomendas")) === "nenhum") return erro("Sem acesso às Encomendas.", 403);
  try {
    const tudo = await lerTudo(sb);
    if (!soLoja) return NextResponse.json(tudo);
    tudo.logs = [];
    // Loja: só o necessário para a tela de encomendas da loja (sem a lista inteira de contatos nem a agenda).
    const comPedido = new Set(tudo.pedidos.map((p) => p.leadId));
    return NextResponse.json({ ...tudo, leads: tudo.leads.filter((l) => comPedido.has(l.id)).map((l) => ({ ...l, resumo: undefined })), compromissos: [] });
  } catch (e) {
    return erro(e instanceof Error ? e.message : "Falha ao carregar.", 500);
  }
}

async function podeEditar(sb: SB, sess: Sessao, pages: ScreenPage[]) {
  for (const p of pages) if ((await nivelNaTela(sb, sess.cargo, p)) === "editar") return true;
  return false;
}

/** Próxima posição numa tabela com coluna `ordem` (registro novo vai para o fim). */
async function ordemDe(sb: SB, tabela: string, id: string): Promise<number> {
  const { data } = await sb.from(tabela).select("ordem").eq("id", id).maybeSingle();
  const atual = (data as { ordem?: number } | null)?.ordem;
  if (atual != null) return atual;
  const { count } = await sb.from(tabela).select("id", { count: "exact", head: true });
  return count ?? 0;
}

export async function POST(req: Request) {
  const sb = getSupabase();
  if (!sb) return erro("Banco não configurado.", 503);
  const sess = await requireSession(req, sb);
  if (!sess.ok) return erro(sess.error, sess.status);
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown> & { acao?: string };
  const pages = DA_ACAO[b.acao ?? ""];
  if (!pages) return erro("Ação desconhecida.");
  if (!(await podeEditar(sb, sess, pages))) return erro("Sem permissão para editar nesta tela.", 403);
  const id = typeof b.id === "string" ? b.id : "";

  switch (b.acao) {
    case "produto": {
      const p = b.produto as ProdutoEncomenda;
      const cols = colunasProduto(p, await ordemDe(sb, "enc_produto", String(p?.id ?? "")));
      if (typeof cols === "string") return erro(cols);
      try { cols.foto = await subirFotoSeNova(sb, p.id, cols.foto as string | null); } catch (e) { return erro(e instanceof Error ? e.message : "Falha ao enviar a foto."); }
      const { error } = await sb.from("enc_produto").upsert(cols);
      return error ? erro(error.message, 500) : ok();
    }
    case "excluirProduto": {
      // Com pedidos, o produto só é desativado (os pedidos guardam o nome; o catálogo deixa de mostrar).
      const [{ count: c1 }, { count: c2 }] = await Promise.all([
        sb.from("enc_pedido").select("id", { count: "exact", head: true }).eq("produto_id", id),
        sb.from("enc_pedido").select("id", { count: "exact", head: true }).contains("itens", [{ produtoId: id }]),
      ]);
      const count = (c1 ?? 0) + (c2 ?? 0);
      const { error } = count ? await sb.from("enc_produto").update({ ativo: false }).eq("id", id) : await sb.from("enc_produto").delete().eq("id", id);
      return error ? erro(error.message, 500) : ok({ desativado: !!count });
    }
    case "categoria": {
      const c = b.categoria as Categoria;
      const cols = colunasCategoria(c, await ordemDe(sb, "enc_categoria", String(c?.id ?? "")));
      if (typeof cols === "string") return erro(cols);
      try { cols.foto = await subirFotoSeNova(sb, "categoria-" + c.id, cols.foto as string | null); } catch (e) { return erro(e instanceof Error ? e.message : "Falha ao enviar a foto."); }
      const { error } = await sb.from("enc_categoria").upsert(cols);
      return error ? erro(error.message, 500) : ok();
    }
    case "excluirCategoria": {
      const { error } = await sb.from("enc_categoria").delete().eq("id", id); // produtos ficam "Sem categoria" (on delete set null)
      return error ? erro(error.message, 500) : ok();
    }
    case "ordemCategorias": {
      const ids = (Array.isArray(b.ids) ? b.ids : []).filter((x): x is string => typeof x === "string").slice(0, 200);
      for (const [i, cid] of ids.entries()) {
        const { error } = await sb.from("enc_categoria").update({ ordem: i }).eq("id", cid);
        if (error) return erro(error.message, 500);
      }
      return ok();
    }
    case "config": {
      // As lojas de retirada vêm do cadastro único (Configurações → Lojas): valida com elas e
      // mantém intacta a lista antiga gravada na configuração (fica como histórico).
      const lojas = await lerLojasCadastro(sb);
      const entrada = b.config as ConfigEncomendas;
      const c = validarConfigServidor(lojas.length ? { ...entrada, unidades: retiradaDasLojas(lojas) } : entrada);
      if (typeof c === "string") return erro(c);
      let dados: ConfigEncomendas = c;
      if (lojas.length) {
        const { data: atual } = await sb.from("enc_config").select("dados").eq("id", "geral").maybeSingle();
        const antigas = (atual as { dados?: Partial<ConfigEncomendas> } | null)?.dados?.unidades;
        dados = { ...c, unidades: Array.isArray(antigas) ? antigas : c.unidades };
      }
      const { error } = await sb.from("enc_config").upsert({ id: "geral", dados });
      return error ? erro(error.message, 500) : ok();
    }
    case "pedidoStatus": {
      if (!statusPedidoValido(b.status)) return erro("Status inválido.");
      // Manual só até "Confirmado com o cliente" (Verificar pagamento → Pagamento confirmado → Confirmado); o resto vem das tarefas.
      const { data: atualPed } = await sb.from("enc_pedido").select("status").eq("id", id).maybeSingle();
      const de = (atualPed as { status: PedidoStatus } | null)?.status;
      if (!de) return erro("Pedido não encontrado.", 404);
      if (de !== b.status && !mudancaManualPermitida(de, b.status)) return erro("Depois de confirmado, o status do pedido muda sozinho: pela Produção (Em produção) e pela loja (Pronto para retirada e Entregue).", 409);
      const falha = await mudarStatusPedido(sb, id, b.status, sess.userId);
      if (falha) return erro(falha, 500);
      if (de !== b.status) await registrarLogPedido(sb, { pedidoId: id, acao: "status", detalhe: `mudou o status de "${de}" para "${b.status}"`, usuarioId: sess.userId });
      return ok();
    }
    case "editarPedido": {
      const falha = await editarPedido(sb, id, b.edicao as EdicaoPedido, sess.userId);
      return falha ? erro(falha, 409) : ok();
    }
    case "excluirContato": {
      if (!sess.acessoTotal) return erro("Só Administrador ou Gerente podem excluir contatos.", 403);
      const motivo = typeof b.motivo === "string" ? b.motivo.trim().slice(0, 500) : "";
      if (motivo.length < 3) return erro("Informe o motivo da exclusão.");
      const falha = await excluirContato(sb, id, motivo, sess.userId);
      return falha ? erro(falha, 409) : ok();
    }
    case "excluirPedido": {
      if (!sess.acessoTotal) return erro("Só Administrador ou Gerente podem excluir pedidos.", 403);
      const motivo = typeof b.motivo === "string" ? b.motivo.trim().slice(0, 500) : "";
      if (motivo.length < 3) return erro("Informe o motivo da exclusão.");
      const falha = await excluirPedido(sb, id, motivo, sess.userId);
      return falha ? erro(falha, 409) : ok();
    }
    case "leadStatus": {
      if (!statusLeadValido(b.status)) return erro("Status inválido.");
      const { error } = await sb.from("enc_contato").update({ status: b.status }).eq("id", id);
      return error ? erro(error.message, 500) : ok();
    }
    case "responsavel": {
      if (b.responsavel !== "I.A" && b.responsavel !== "Humano") return erro("Responsável inválido.");
      const { error } = await sb.from("enc_contato").update({ responsavel: b.responsavel }).eq("id", id);
      return error ? erro(error.message, 500) : ok();
    }
    case "compromisso": {
      const cols = colunasCompromisso(b.compromisso as Compromisso);
      if (typeof cols === "string") return erro(cols);
      const { error } = await sb.from("enc_compromisso").upsert(cols);
      return error ? erro(error.message, 500) : ok();
    }
    case "excluirCompromisso": {
      const { error } = await sb.from("enc_compromisso").delete().eq("id", id);
      return error ? erro(error.message, 500) : ok();
    }
  }
  return erro("Ação desconhecida.");
}
