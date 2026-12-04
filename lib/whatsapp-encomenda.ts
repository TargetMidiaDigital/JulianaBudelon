/**
 * Botão de WhatsApp da encomenda na loja: abre a conversa com o cliente com o aviso de
 * "pedido disponível para retirada" já escrito (saudação pela hora, nº do pedido e os itens
 * numerados). A loja só revisa e envia — nada é enviado automaticamente.
 */
import { primeiroNome } from "./whatsapp-candidato";
import { itensDoPedido, numeroPedido, type Lead, type PedidoEncomenda } from "./encomendas-base";
import { normalizePhone } from "./format";

export interface EncomendaContato {
  cliente: string;
  /** Telefone com DDI (55…). */
  fone?: string;
  numeroPedido?: string;
  itens: { q: number; nome: string }[];
  loja?: string;
}

/** Bom dia / Boa tarde / Boa noite pelo horário de Brasília. */
export function saudacao(d = new Date()): string {
  const h = Number(new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", hourCycle: "h23", timeZone: "America/Sao_Paulo" }).format(d));
  return h >= 5 && h < 12 ? "Bom dia" : h >= 12 && h < 18 ? "Boa tarde" : "Boa noite";
}

/** Texto do aviso (formatação do WhatsApp: *negrito* e lista 1. 2. 3.). */
export function mensagemEncomendaPronta(e: EncomendaContato, empresa: string, agora = new Date()): string {
  const nome = primeiroNome(e.cliente);
  const pedido = e.numeroPedido ? ` *#${e.numeroPedido}*` : "";
  const loja = e.loja ? ` na loja *${e.loja}*` : " na loja";
  const itens = e.itens.filter((i) => i.nome).map((i, k) => `${k + 1}. ${i.q}x ${i.nome}`);
  return [
    `${saudacao(agora)}${nome ? `, ${nome}` : ""}! Tudo bem com você?`,
    `Aqui é da ${empresa || "Ju Budelon"}. Estamos entrando em contato para avisar que o seu pedido${pedido} já está *disponível para retirada*${loja}.`,
    itens.length ? `*Itens do pedido:*\n${itens.join("\n")}` : "",
    "Te esperamos!",
  ].filter(Boolean).join("\n\n");
}

export function linkWhatsappEncomenda(e: EncomendaContato, empresa: string): string | null {
  const n = (e.fone ?? "").replace(/\D/g, "");
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(mensagemEncomendaPronta(e, empresa))}` : null;
}

/**
 * Dados de contato de uma tarefa de encomenda da loja: do pedido (id `…-encl-<pedido>` ou
 * "Encomenda #XXXXXXXX" na descrição) e, sem pedido, da descrição gerada pelo sistema.
 */
export function contatoDaTarefaEncomenda(
  t: { id: string; titulo: string; desc?: string },
  pedidos: PedidoEncomenda[],
  leads: Lead[],
  lojaPadrao?: string,
): EncomendaContato {
  const id = /-encl-(.+)$/.exec(t.id)?.[1];
  const num = /Encomenda #([0-9A-Z]{8})\b/.exec(t.desc ?? "")?.[1];
  const p = id ? pedidos.find((x) => x.id === id) : num ? pedidos.find((x) => numeroPedido(x.id) === num) : undefined;
  const lead = p ? leads.find((l) => l.id === p.leadId) : undefined;
  const desc = (t.desc ?? "").replace(/&amp;/g, "&");
  const doCliente = /Cliente:<\/strong> ([^<·]+?)(?: · ([^<]+))?<\/p>/.exec(desc);
  const foneDesc = doCliente?.[2] ? normalizePhone(doCliente[2]) : "";
  const itensDesc = [...desc.matchAll(/<li>(\d+)× ([^<]+?)(?: — <em>.*?<\/em>)?<\/li>/g)].map((m) => ({ q: Number(m[1]), nome: m[2].trim() }));
  return {
    cliente: lead?.nome || doCliente?.[1]?.trim() || (/^Encomenda [-–] (.+?) [-–] /.exec(t.titulo)?.[1] ?? ""),
    fone: lead?.numero || (foneDesc.length >= 10 ? foneDesc.replace(/^(?!55)/, "55") : undefined),
    numeroPedido: p ? numeroPedido(p.id) : num,
    itens: p ? itensDoPedido(p).map((i) => ({ q: i.quantidade, nome: i.produtoNome })) : itensDesc,
    loja: p?.unidadeNome || lojaPadrao,
  };
}
