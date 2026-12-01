/**
 * Relatórios para imprimir / salvar em PDF (reposição, contas a pagar, estoque, romaneio).
 *
 * No celular (e no app instalado) uma janela nova vira uma tela cheia SEM botão de voltar — a
 * pessoa ficava presa e tinha que fechar o app. Lá o relatório abre DENTRO do sistema, numa
 * camada com a barra "← Voltar" e "Imprimir / PDF". No computador continua numa janela nova
 * (o diálogo de impressão abre sozinho), com a mesma barra — que some no papel.
 */

const AUTO_PRINT = /<script>\s*window\.onload\s*=[\s\S]*?<\/script>/gi;

/** Celular, tablet ou app instalado (tela cheia, sem abas para fechar). */
export function semJanelas(): boolean {
  if (typeof window === "undefined") return false;
  const mm = (q: string) => window.matchMedia?.(q).matches ?? false;
  return mm("(display-mode: standalone)") || mm("(display-mode: fullscreen)") || mm("(pointer: coarse)") || window.innerWidth <= 760
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

const ICONE_VOLTAR = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>';
const ICONE_IMPRIMIR = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="7" rx="1"/></svg>';
const BOTAO = "display:inline-flex;align-items:center;gap:7px;border:1px solid #E2E3E9;background:#fff;color:#1B1B28;font:700 14px system-ui,-apple-system,'Segoe UI',sans-serif;padding:9px 14px;border-radius:10px;cursor:pointer;";
const BOTAO_ESCURO = BOTAO + "background:#1B1B28;border-color:#1B1B28;color:#fff;";

/** Barra da janela nova (computador): Voltar ao sistema / Imprimir. Some na impressão. */
function comBarra(html: string): string {
  const barra = `<style>@media print{.jb-barra{display:none!important}}</style>
<div class="jb-barra" style="position:sticky;top:0;z-index:10;display:flex;gap:8px;justify-content:space-between;align-items:center;padding:10px 12px;background:#fff;border-bottom:1px solid #ECEDF1;margin:0 0 12px;">
  <button type="button" onclick="window.close();setTimeout(function(){history.length>1?history.back():(location.href=${JSON.stringify(window.location.origin + "/")})},250)" style="${BOTAO}">${ICONE_VOLTAR}Voltar ao sistema</button>
  <button type="button" onclick="window.print()" style="${BOTAO_ESCURO}">${ICONE_IMPRIMIR}Imprimir / PDF</button>
</div>`;
  return html.replace(/<body([^>]*)>/i, (m) => `${m}${barra}`);
}

/** Celular: o relatório numa camada por cima do sistema, com Voltar sempre à vista. */
function abrirNoApp(html: string) {
  document.getElementById("jb-impressao")?.remove();
  const camada = document.createElement("div");
  camada.id = "jb-impressao";
  camada.setAttribute("role", "dialog");
  camada.setAttribute("aria-label", "Relatório");
  camada.style.cssText = "position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;background:#E9EAEE;";
  const barra = document.createElement("div");
  barra.style.cssText = "flex:none;display:flex;gap:8px;justify-content:space-between;align-items:center;padding:calc(env(safe-area-inset-top) + 10px) 12px 10px;background:#fff;border-bottom:1px solid #ECEDF1;box-shadow:0 2px 10px rgba(20,24,40,.08);";
  const voltar = document.createElement("button");
  voltar.type = "button"; voltar.innerHTML = `${ICONE_VOLTAR}Voltar`; voltar.style.cssText = BOTAO; voltar.setAttribute("aria-label", "Voltar ao sistema");
  const imprimir = document.createElement("button");
  imprimir.type = "button"; imprimir.innerHTML = `${ICONE_IMPRIMIR}Imprimir / PDF`; imprimir.style.cssText = BOTAO_ESCURO;
  const quadro = document.createElement("iframe");
  quadro.title = "Relatório";
  quadro.style.cssText = "flex:1;width:100%;border:none;background:#fff;";
  // O relatório é largo (A4): no celular ele cabe na largura e a pessoa amplia com os dedos.
  quadro.srcdoc = html.replace(AUTO_PRINT, "").replace(/<head>/i, '<head><meta name="viewport" content="width=820">');
  const fechar = () => { camada.remove(); document.removeEventListener("keydown", esc); };
  const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); fechar(); } };
  voltar.onclick = fechar;
  imprimir.onclick = () => {
    const w = quadro.contentWindow;
    try { w?.focus(); w?.print(); } catch { /* sem impressão no aparelho: segue na tela */ }
  };
  document.addEventListener("keydown", esc, true);
  barra.append(voltar, imprimir);
  camada.append(barra, quadro);
  document.body.appendChild(camada);
}

/** Abre o relatório (HTML completo). Devolve false se o navegador bloqueou a janela nova. */
export function abrirImpressao(html: string): boolean {
  if (semJanelas()) { abrirNoApp(html); return true; }
  const w = window.open("", "_blank");
  if (!w) { abrirNoApp(html); return true; } // pop-up bloqueado: abre dentro do sistema
  w.document.open(); w.document.write(comBarra(html)); w.document.close();
  return true;
}
