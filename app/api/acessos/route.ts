import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { requireAdmin } from "@/lib/auth-admin";
import { lerCargos } from "@/lib/cargos-server";
import type { NivelAcesso } from "@/lib/types";

/**
 * Acessos por cargo (Configurações → Acessos).
 *  - PATCH { acessos: { [cargo]: { [page]: nivel } }, escopoProprio: { [cargo]: bool } }
 *    → upsert em `cargo_acesso` (permitido + pode_editar) e `cargo_permissao`. Só Administrador.
 */
export const dynamic = "force-dynamic";

export async function PATCH(req: Request) {
  const sb = getSupabase();
  if (!sb) return NextResponse.json({ persisted: false });
  const adm = await requireAdmin(req, sb);
  if (!adm.ok) return NextResponse.json({ error: adm.error }, { status: adm.status });

  const body = (await req.json().catch(() => ({}))) as { acessos?: Record<string, Record<string, NivelAcesso>>; escopoProprio?: Record<string, boolean>; lojasDoCargo?: Record<string, string[]> };

  const nomes = (await lerCargos(sb)).map((c) => c.nome);
  const rows: { cargo: string; page: string; permitido: boolean; pode_editar: boolean }[] = [];
  for (const [cargo, pages] of Object.entries(body.acessos ?? {})) {
    if (!nomes.includes(cargo) || cargo === "Administrador") continue;
    for (const [page, nivel] of Object.entries(pages ?? {})) {
      if (!page) continue;
      rows.push({ cargo, page, permitido: nivel !== "nenhum", pode_editar: nivel === "editar" });
    }
  }
  if (rows.length) {
    const { error } = await sb.from("cargo_acesso").upsert(rows, { onConflict: "cargo,page" });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const escopos = Object.entries(body.escopoProprio ?? {})
    .filter(([cargo]) => nomes.includes(cargo) && cargo !== "Administrador")
    .map(([cargo, v]) => ({ cargo, escopo_proprio: v === true }));
  if (escopos.length) {
    const { error } = await sb.from("cargo_permissao").upsert(escopos, { onConflict: "cargo" });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  // Lojas por cargo (coluna `lojas`, migração 0040): [] = todas.
  const lojas = Object.entries(body.lojasDoCargo ?? {})
    .filter(([cargo]) => nomes.includes(cargo) && cargo !== "Administrador")
    .map(([cargo, ls]) => ({ cargo, lojas: (Array.isArray(ls) ? ls : []).filter((x) => typeof x === "string" && /^[\w-]{1,40}$/.test(x)).slice(0, 20) }));
  for (const l of lojas) {
    const { error } = await sb.from("cargo_permissao").upsert(l, { onConflict: "cargo" });
    if (error) return NextResponse.json({ error: /lojas/.test(error.message) ? "Falta rodar a migração 0040 (lojas por cargo) no banco." : error.message }, { status: 500 });
  }
  return NextResponse.json({ persisted: true });
}
