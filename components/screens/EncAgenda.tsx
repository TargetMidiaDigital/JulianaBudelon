"use client";

import { useState } from "react";
import { BRAND } from "@/lib/theme";
import { PEDIDO_STATUS, itensDoPedido, resumoItensCurto, useEncomendas } from "@/lib/encomendas";
import LeadDetail from "../encomendas/LeadDetail";
import AgendaEncomendas, { min, type Evento } from "../encomendas/AgendaEncomendas";
import { useApp } from "../store";

/**
 * Encomendas → Agenda: entregas/retiradas dos pedidos (cor pelo status) e compromissos manuais,
 * em semana (horários) ou mês. A grade é a mesma da agenda da loja (encomendas/AgendaEncomendas).
 */
export default function EncAgenda() {
  const { canEditPage } = useApp();
  const editavel = canEditPage("encomendas-agenda");
  const { leads, pedidos, compromissos, unidadeDe, addCompromisso, removeCompromisso } = useEncomendas();
  const unidadeNome = (id?: string) => unidadeDe(id)?.nome;
  const [aberto, setAberto] = useState<{ leadId: string; pedidoId?: string } | null>(null);
  const porPedido = new Map(pedidos.map((p) => [p.id, p]));

  const eventos: Evento[] = [
    ...pedidos.map((p) => {
      const lead = leads.find((l) => l.id === p.leadId);
      const st = PEDIDO_STATUS.find((s) => s.key === p.status);
      return {
        id: p.id, data: p.data, ini: min(p.hora), fim: min(p.hora) + 60, cor: st?.agenda ?? "#DC2626",
        titulo: `${lead?.nome ?? "Cliente"} · ${resumoItensCurto(itensDoPedido(p).map((i) => ({ ...i, produtoNome: i.produtoNome.replace(/^Torta de /, "") })))}`,
        sub: `${p.tipo}${p.tipo === "Retirada" && (p.unidadeNome ?? unidadeNome(p.unidadeId)) ? ` · ${p.unidadeNome ?? unidadeNome(p.unidadeId)}` : ""} · ${p.status}`,
      };
    }),
    ...compromissos.map((c) => ({ id: c.id, titulo: c.titulo, data: c.data, ini: min(c.hora), fim: Math.max(min(c.horaFim), min(c.hora) + 15), cor: BRAND, sub: [c.contato, c.notas].filter(Boolean).join(" · "), manual: true })),
  ];

  return (
    <>
      <AgendaEncomendas
        cabecalho={{ titulo: "Agenda", subtitulo: "Entregas e retiradas de encomendas, e compromissos" }}
        eventos={eventos}
        legenda={[...PEDIDO_STATUS.map((s) => ({ cor: s.agenda, rotulo: s.key })), { cor: BRAND, rotulo: "Compromisso" }]}
        onAbrir={(e) => { const p = porPedido.get(e.id); if (p) setAberto({ leadId: p.leadId, pedidoId: p.id }); }}
        compromissos={{ editavel, add: addCompromisso, remove: removeCompromisso }}
      />
      {aberto && <LeadDetail leadId={aberto.leadId} pedidoAberto={aberto.pedidoId} canEdit={canEditPage("encomendas-crm") || editavel} onClose={() => setAberto(null)} />}
    </>
  );
}
