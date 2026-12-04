"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { css } from "@/lib/css";
import { brl, foneBR, normalizePhone } from "@/lib/format";
import { Svg } from "../ui/Svg";
import {
  CORES_DESTAQUE, FOTO_POSICAO, PERIODOS, catalogoPorCategoria, criarPedidoAutoatendimento, dataBR, horarioRetirada, horariosDoDia, isoDia, resumoHorario,
  MAX_ITENS_PEDIDO, antecedenciaDoPedido, itensDescricao, itensDoPedido, maiorPreparo, numeroPedido, pixCopiaECola, respeitaAntecedencia, textoPreparo, useEncomendas, vitrineDe,
  type Categoria, type ConfigEncomendas, type PedidoEncomenda, type ProdutoEncomenda, type TipoEntrega, type UnidadeRetirada, type Vitrine,
} from "@/lib/encomendas";

/**
 * Funil do cliente (o "totem" do Cachorrão, adaptado para um catálogo em categorias), como um carrinho:
 * 1 escolhe o produto → 2 quantidade e observação → 3 "Seu pedido" (adicionar mais produtos) →
 * 4 entrega ou retirada → 5 data e horário → 6 nome e WhatsApp com o extrato → 7 PIX. Produtos, unidades, taxa e horários vêm da
 * configuração do Autoatendimento. Mobile-first; roda na página pública /encomendar e
 * dentro do celular de pré-visualização em Encomendas → Autoatendimento.
 */

const COR = "#955C6B";
const COR_ESCURA = "#5E2F3E";
const TINTA = "#1B1B28", FRACA = "#9398A6", BORDA = "#E6E7EC", CAMPO = "#F8F9FB";
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

type Passo = 1 | 2 | 3 | 4 | 5 | 6 | 7;
/** Item no carrinho do cliente (preço e nome vêm do catálogo; o servidor recalcula). */
type ItemCarrinho = { chave: string; produtoId: string; quantidade: number; mensagem?: string };
/** Chave do grupo "Outros" (produtos sem categoria) na vitrine. */
const SEM = "__sem__";
const TITULO = "margin:0; font-size:26px; font-weight:800; letter-spacing:-.5px; line-height:1.15;";
const SUBTITULO = `margin:6px 0 0; font-size:15.5px; color:${FRACA}; line-height:1.4;`;
const ETAPAS = 5;
const etapaDe = (p: Passo) => (p <= 2 ? 1 : Math.min(ETAPAS, p - 1));
const novaChave = () => Math.random().toString(36).slice(2, 10);

/**
 * Chave do pedido guardada no navegador por 30 min: se a página for recarregada (ou aberta em outra aba)
 * no meio do envio e a cliente refizer o MESMO pedido, vai a mesma chave e o servidor devolve o que já gravou.
 */
function chaveDoPedido(digital: string): string {
  const K = "jb.enc.ultimoEnvio";
  try {
    const s = JSON.parse(window.localStorage.getItem(K) || "null") as { d: string; c: string; t: number } | null;
    if (s && s.d === digital && Date.now() - s.t < 30 * 60 * 1000) return s.c;
    const c = crypto.randomUUID();
    window.localStorage.setItem(K, JSON.stringify({ d: digital, c, t: Date.now() }));
    return c;
  } catch {
    return crypto.randomUUID();
  }
}

/** Tela larga (computador): layout em grade, como a vitrine da VIP Room. */
function useTelaLarga(emTela: boolean) {
  const [larga, setLarga] = useState(false);
  useEffect(() => {
    if (!emTela) return;
    const mq = window.matchMedia("(min-width: 1024px)");
    const f = () => setLarga(mq.matches);
    f();
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, [emTela]);
  return larga;
}

export default function FunilEncomenda({ emTela = true }: { emTela?: boolean }) {
  const pc = useTelaLarga(emTela);
  const { config: cfg, categorias, produtos, produtoDe, carregado, erroCarga } = useEncomendas();
  const unidades = cfg.retiradaAtiva ? cfg.unidades.filter((u) => u.ativo && u.nome.trim()) : [];
  const grupos = catalogoPorCategoria(categorias, produtos);
  const vit = vitrineDe(cfg);
  const [passo, setPasso] = useState<Passo>(1);
  // Passo 1 em duas telas: a vitrine de categorias e os produtos da categoria aberta.
  // Só uma categoria (ou só produtos sem categoria): vai direto aos produtos.
  const [catAberta, setCatAberta] = useState<string | null>(null);
  const grupoAberto = grupos.length === 1 ? grupos[0] : grupos.find((g) => (g.categoria?.id ?? SEM) === catAberta);
  const naVitrine = grupos.length !== 1 && !grupoAberto;
  const algumDestaque = grupos.some((g) => g.categoria?.destaque);
  // Cada tela abre no topo (sem isto, tocar num produto no fim da lista abria o passo 2 rolado).
  const rolagem = useRef<HTMLDivElement>(null);
  useEffect(() => { rolagem.current?.scrollTo(0, 0); }, [passo, catAberta]);
  // Produto aberto (passo 2) — ainda não está no pedido até tocar em "Adicionar ao pedido".
  const [produtoId, setProdutoId] = useState<string | null>(null);
  const [qtd, setQtd] = useState(1);
  const [mensagem, setMensagem] = useState("");
  const [obsAberta, setObsAberta] = useState(false);
  // O pedido (carrinho).
  const [carrinho, setCarrinho] = useState<ItemCarrinho[]>([]);
  const [tipo, setTipo] = useState<TipoEntrega | null>(null);
  const [unidadeId, setUnidadeId] = useState<string | null>(null);
  const [end, setEnd] = useState({ cidade: "", bairro: "", rua: "", numero: "", complemento: "" });
  const [data, setData] = useState<string | null>(null);
  const [hora, setHora] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [whats, setWhats] = useState("");
  const [pedido, setPedido] = useState<PedidoEncomenda | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [pago, setPago] = useState(false);
  const pix = pedido ? pixCopiaECola(cfg, pedido.total, `JB${numeroPedido(pedido.id)}`) : null;

  const produto = produtoId ? produtoDe(produtoId) : undefined;
  const categoriaDoProduto = grupos.length > 1 ? categorias.find((c) => c.id === produto?.categoriaId)?.nome : undefined;
  // Itens do carrinho com o produto do catálogo (produto que saiu do catálogo some do pedido).
  const itens = carrinho.map((c) => ({ ...c, produto: produtoDe(c.produtoId) })).filter((c): c is ItemCarrinho & { produto: ProdutoEncomenda } => !!c.produto);
  const unidadesNoPedido = itens.reduce((s, i) => s + i.quantidade, 0);
  const subtotal = Math.round(itens.reduce((s, i) => s + i.produto.preco * i.quantidade, 0) * 100) / 100;
  const taxa = tipo === "Entrega" ? cfg.taxaEntrega : 0;
  const total = subtotal + taxa;
  const preparo = maiorPreparo(itens, produtoDe);
  const ant = antecedenciaDoPedido(itens, produtoDe, cfg);
  const endOk = end.cidade.trim().length >= 3 && end.bairro.trim().length >= 2 && end.rua.trim().length >= 3 && end.numero.trim().length >= 1;
  const unidade = unidades.find((u) => u.id === unidadeId);
  // Só uma forma ligada (ex.: só retirada): já vem escolhida, sem a pergunta "Entrega ou retirada?".
  const soRetirada = unidades.length > 0 && !cfg.entregaAtiva;
  const soEntrega = unidades.length === 0 && cfg.entregaAtiva;
  useEffect(() => {
    if (soRetirada && tipo !== "Retirada") setTipo("Retirada");
    else if (soEntrega && tipo !== "Entrega") { setTipo("Entrega"); setUnidadeId(null); }
  }, [soRetirada, soEntrega, tipo]);
  const unidadeNome = unidade?.nome;

  const pode: Record<Passo, boolean> = {
    1: itens.length > 0,
    2: !!produto && produto.ativo && qtd >= 1 && qtd <= cfg.maxPorPedido && (itens.length < MAX_ITENS_PEDIDO || itens.some((i) => i.produtoId === produto.id && !i.mensagem && !mensagem.trim())),
    3: itens.length > 0 && itens.every((i) => i.quantidade >= 1 && i.quantidade <= cfg.maxPorPedido),
    4: tipo === "Retirada" ? !!unidade : tipo === "Entrega" ? cfg.entregaAtiva && endOk : false,
    5: !!data && !!hora && respeitaAntecedencia(cfg, data, hora, new Date(), preparo.dias, ant.horas) && horariosDoDia(cfg, data, tipo === "Retirada" ? unidade : null).includes(hora),
    6: nome.trim().length >= 2 && normalizePhone(whats).length >= 10,
    7: true,
  };

  /** Abre um produto (passo 2) com quantidade 1 e sem observação. */
  const abrirProduto = (id: string) => { setProdutoId(id); setQtd(1); setMensagem(""); setObsAberta(false); setPasso(2); };
  /** Põe o produto aberto no pedido (mesmo produto sem observação soma na linha que já existe) e mostra o pedido. */
  const adicionar = () => {
    if (!produto || !pode[2]) return;
    const obs = mensagem.trim() || undefined;
    setCarrinho((c) => {
      const igual = !obs ? c.find((i) => i.produtoId === produto.id && !i.mensagem) : undefined;
      if (igual) return c.map((i) => (i === igual ? { ...i, quantidade: Math.min(cfg.maxPorPedido, i.quantidade + qtd) } : i));
      return [...c, { chave: novaChave(), produtoId: produto.id, quantidade: qtd, mensagem: obs }];
    });
    // Mudou o pedido: a data escolhida pode não servir mais (preparo de outro produto).
    setHora(null);
    setPasso(3);
  };
  const mudarQtd = (chave: string, d: number) => setCarrinho((c) => c.map((i) => (i.chave === chave ? { ...i, quantidade: Math.max(1, Math.min(cfg.maxPorPedido, i.quantidade + d)) } : i)));
  const remover = (chave: string) => { setCarrinho((c) => c.filter((i) => i.chave !== chave)); setHora(null); };
  const maisProdutos = () => { setCatAberta(null); setPasso(1); };

  const [enviando, setEnviando] = useState(false);
  // Trava síncrona (o estado só muda no próximo render: dois toques rápidos passariam) e a chave do
  // pedido, a mesma em todas as tentativas até dar certo: o servidor nunca grava o pedido duas vezes.
  const enviandoRef = useRef(false);
  const chaveRef = useRef<string | null>(null);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);
  // Voltou para mexer no pedido: o próximo envio é outro pedido (chave nova).
  useEffect(() => { setErroEnvio(null); if (passo !== 6) chaveRef.current = null; }, [passo]);
  const confirmar = async () => {
    if (!itens.length || !tipo || !data || !hora || enviandoRef.current) return;
    enviandoRef.current = true;
    chaveRef.current ??= chaveDoPedido(JSON.stringify([itens.map((i) => [i.produtoId, i.quantidade, i.mensagem ?? ""]), tipo, unidadeId, end, data, hora, normalizePhone(whats)]));
    setEnviando(true); setErroEnvio(null);
    try {
      const p = await criarPedidoAutoatendimento({
        itens: itens.map((i) => ({ produtoId: i.produtoId, quantidade: i.quantidade, mensagem: i.mensagem })), tipo,
        unidadeId: tipo === "Retirada" ? unidadeId ?? undefined : undefined,
        endereco: tipo === "Entrega" ? { ...end, complemento: end.complemento.trim() || undefined } : undefined,
        data, hora, nome: nome.trim(), whatsapp: whats, chave: chaveRef.current,
      });
      chaveRef.current = null;
      try { window.localStorage.removeItem("jb.enc.ultimoEnvio"); } catch { /* sem localStorage: nada a limpar */ }
      setPedido(p);
      setPasso(7);
    } catch (e) {
      // Ex.: o horário deixou de respeitar a antecedência, a loja foi desativada… — mostra e deixa corrigir.
      setErroEnvio(e instanceof Error ? e.message : "Não foi possível enviar o pedido. Tente de novo.");
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };
  const avancar = () => {
    if (!pode[passo] || enviando) return;
    if (passo === 1) setPasso(3);
    else if (passo === 2) adicionar();
    else if (passo === 6) confirmar();
    else if (passo < 6) setPasso((passo + 1) as Passo);
  };
  const voltar = () => {
    if (passo === 1) setCatAberta(null);
    else if (passo === 2 || passo === 3) setPasso(1); // do produto e do pedido, volta para a lista de produtos
    else setPasso((passo - 1) as Passo);
  };
  const recomecar = () => {
    setPasso(1); setCatAberta(null); setProdutoId(null); setQtd(1); setMensagem(""); setCarrinho([]); setTipo(null); setUnidadeId(null);
    setEnd({ cidade: "", bairro: "", rua: "", numero: "", complemento: "" }); setData(null); setHora(null);
    setNome(""); setWhats(""); setPedido(null); setPago(false); setObsAberta(false);
  };

  const botao = passo === 1 ? "Ver pedido" : passo === 2 ? "Adicionar ao pedido" : passo === 6 ? (enviando ? "Enviando…" : "Confirmar pedido") : "Continuar";
  const temVoltar = (passo > 1 && passo < 7) || (passo === 1 && !naVitrine && grupos.length > 1);
  // Rodapé: no passo 1 só aparece com algo no pedido (tocar no produto já abre o produto).
  // No computador: passo 1 usa o botão "Seu pedido" do topo, o 2 tem o botão ao lado da foto e o 3–6 no resumo à direita.
  const temRodape = pc ? passo === 7 : passo > 1 || itens.length > 0;
  const lateral = pc && passo >= 3 && passo <= 6;
  const nItens = (n: number) => `${n} ${n === 1 ? "item" : "itens"}`;
  const botaoAvancar = (
    <button onClick={avancar} disabled={!pode[passo]} style={css(`border:none; background:${pode[passo] ? COR : "#D9C6CC"}; color:#fff; border-radius:999px; padding:16px ${passo === 2 ? 20 : 26}px; font-size:17.5px; font-weight:800; cursor:${pode[passo] ? "pointer" : "not-allowed"}; display:inline-flex; align-items:center; justify-content:center; gap:6px; ${lateral ? "width:100%;" : ""}`)}>
      {passo === 2 && <Svg size={19} sw={2.8}><path d="M12 5v14M5 12h14" /></Svg>}
      {botao}
      {passo !== 2 && <Svg size={19} sw={2.6}><path d="M5 12h14M13 6l6 6-6 6" /></Svg>}
    </button>
  );
  /** Computador, passos 3–6: resumo do pedido fixo à direita, com o total e o botão de seguir. */
  const resumo = (
    <aside style={css(`background:#fff; border:1px solid ${BORDA}; border-radius:22px; padding:20px; display:flex; flex-direction:column; gap:10px; font-size:15px;`)}>
      <div style={css(`font-size:13px; font-weight:800; letter-spacing:.5px; color:${FRACA};`)}>RESUMO DO PEDIDO</div>
      {itens.length === 0 && <div style={css(`color:${FRACA};`)}>Nenhum produto ainda.</div>}
      {itens.map((i) => (
        <div key={i.chave} style={css("display:flex; align-items:center; gap:10px;")}>
          <div style={css("width:44px; height:44px; flex:none; border-radius:10px; overflow:hidden;")}><Foto src={i.produto.foto} alt="" proporcao="1/1" cortar miniatura /></div>
          <div style={css("flex:1; min-width:0;")}>
            <div style={css("font-size:15px; font-weight:800; line-height:1.25;")}>{i.quantidade}× {i.produto.nome}</div>
            {i.mensagem && <div style={css("font-size:13px; color:#7A5512; margin-top:2px; word-break:break-word;")}>Obs.: {i.mensagem}</div>}
          </div>
          <div style={css("flex:none; font-size:15px; font-weight:800; font-variant-numeric:tabular-nums;")}>{brl(i.produto.preco * i.quantidade)}</div>
        </div>
      ))}
      <div style={css(`border-top:1px dashed ${BORDA}; margin:2px 0;`)} />
      <Linha k={`Subtotal · ${nItens(unidadesNoPedido)}`} v={brl(subtotal)} />
      {passo >= 4 && tipo && <Linha k={tipo === "Entrega" ? "Taxa de entrega" : "Retirada no local"} v={tipo === "Entrega" ? brl(taxa) : "Sem taxa"} />}
      {passo >= 4 && unidadeNome && <Linha k="Loja" v={unidadeNome} />}
      {passo >= 5 && tipo && data && hora && <Linha k={tipo} v={`${dataBR(data)} às ${hora}`} />}
      {passo === 6 && tipo === "Entrega" && <Linha k="Endereço" v={`${end.rua}, ${end.numero} · ${end.bairro} · ${end.cidade}`} />}
      {passo === 6 && <Linha k="Pagamento" v="PIX" />}
      <div style={css(`border-top:1px dashed ${BORDA}; margin:2px 0;`)} />
      <div style={css("display:flex; align-items:baseline; gap:12px;")}>
        <span style={css("flex:1; font-size:17px; font-weight:800;")}>Total</span>
        <span style={css("font-size:22px; font-weight:800; font-variant-numeric:tabular-nums;")}>{brl(passo >= 4 ? total : subtotal)}</span>
      </div>
      {erroEnvio && passo === 6 && <div role="alert" style={css("font-size:15px; font-weight:600; color:#B42318; background:#FEF3F2; border:1px solid #FECDCA; border-radius:12px; padding:9px 12px;")}>{erroEnvio}</div>}
      <div style={css("margin-top:6px;")}>{botaoAvancar}</div>
    </aside>
  );

  return (
    <div style={css(`${emTela ? "height:100dvh;" : "height:100%;"} background:${pc ? "#F7F2F4" : `linear-gradient(135deg, ${COR}, ${COR_ESCURA})`}; display:flex; justify-content:center; font-family:inherit; color:${TINTA};`)}>
      <div style={css(`width:100%; max-width:${pc ? "none" : "560px"}; ${pc ? "background:transparent;" : ""} ${emTela ? "height:100dvh;" : "height:100%;"} background:#fff; display:flex; flex-direction:column; position:relative;`)}>
        {/* Cabeçalho */}
        <div style={css(`flex:none; position:sticky; top:0; z-index:5; background:#fff; padding:${emTela ? "calc(env(safe-area-inset-top) + 12px)" : "12px"} ${pc ? "32px 12px" : "16px 10px"}; border-bottom:1px solid ${BORDA};`)}>
          <div style={css(`display:flex; align-items:center; gap:10px; min-height:46px; ${pc ? "max-width:1200px; margin:0 auto;" : ""}`)}>
            {temVoltar ? (
              <button onClick={voltar} style={css(`display:inline-flex; align-items:center; gap:6px; border:1.5px solid ${BORDA}; background:#fff; border-radius:999px; padding:10px 18px 10px 13px; font-size:16px; font-weight:800; color:${TINTA}; cursor:pointer;`)}>
                <Svg size={18} sw={2.6}><path d="m15 18-6-6 6-6" /></Svg>{passo === 1 ? "Categorias" : passo === 3 ? "Produtos" : "Voltar"}
              </button>
            ) : <span style={css(`font-size:16px; font-weight:800; color:${COR}; letter-spacing:.2px;`)}>Encomendas</span>}
            <span style={{ flex: 1 }} />
            {passo < 7 && <span style={css(`font-size:14px; font-weight:700; color:${FRACA};`)}>{etapaDe(passo)} de {ETAPAS}</span>}
            {pc && passo <= 2 && itens.length > 0 && (
              <button onClick={() => setPasso(3)} style={css(`display:inline-flex; align-items:center; gap:10px; border:none; background:${COR}; color:#fff; border-radius:999px; padding:11px 18px; font-size:15.5px; font-weight:800; cursor:pointer; margin-left:6px;`)}>
                <Svg size={18} sw={2.4}><path d="M6 7h12l-1 13H7z" /><path d="M9 7a3 3 0 0 1 6 0" /></Svg>
                Seu pedido · {nItens(unidadesNoPedido)} · {brl(subtotal)}
              </button>
            )}
            <img src="/icone-jb-180.png" alt="Ju Budelon" style={css("width:44px; height:44px; border-radius:12px;")} />
          </div>
          {passo < 7 && (
            <div style={css(`display:grid; grid-template-columns:repeat(${ETAPAS},1fr); gap:5px; margin-top:10px; ${pc ? "max-width:1200px; margin-left:auto; margin-right:auto;" : ""}`)}>
              {Array.from({ length: ETAPAS }, (_, i) => i + 1).map((n) => <span key={n} style={css(`height:4px; border-radius:99px; background:${etapaDe(passo) >= n ? COR : BORDA};`)} />)}
            </div>
          )}
        </div>

        {/* Conteúdo */}
        <div ref={rolagem} style={css(`flex:1; min-height:0; overflow-y:auto; padding:${pc ? "28px 32px 48px" : "18px 16px 24px"};`)}>
         <div style={css(pc ? `max-width:${passo === 7 ? 560 : 1200}px; margin:0 auto; ${lateral ? "display:grid; grid-template-columns:minmax(0,1fr) 380px; gap:32px; align-items:stretch;" : ""}` : "")}>
          <div style={css(lateral ? `min-width:0; background:#fff; border:1px solid ${BORDA}; border-radius:22px; padding:26px 28px;` : "")}>
          {passo === 1 && naVitrine && (
            <>
              {vit.destaqueAtivo && (vit.destaqueTitulo || vit.destaqueTexto) && <FaixaDestaque vitrine={vit} />}
              <h1 style={css(TITULO)}>{itens.length ? "Quer mais alguma coisa?" : vit.titulo}</h1>
              {(itens.length || vit.subtitulo) && <p style={css(SUBTITULO)}>{itens.length ? "Escolha outra categoria para adicionar ao seu pedido." : vit.subtitulo}</p>}
              {!carregado && <div style={css(`padding:40px 0; text-align:center; color:${FRACA}; font-size:16px;`)}>Carregando o cardápio…</div>}
              {carregado && erroCarga && <div role="alert" style={css("margin-top:14px; font-size:15px; font-weight:600; color:#B42318; background:#FEF3F2; border:1px solid #FECDCA; border-radius:12px; padding:12px 14px;")}>Não foi possível carregar o cardápio agora. Atualize a página em instantes.</div>}
              {carregado && !erroCarga && grupos.length === 0 && <div style={css(`padding:30px 0; text-align:center; color:${FRACA}; font-size:16px;`)}>Nenhum produto disponível para encomenda no momento.</div>}
              {/* Vitrine: um card por categoria. As marcadas como destaque ocupam a linha toda; sem nenhuma
                  marcada e com número ímpar, a primeira ocupa (para não sobrar um card sozinho no fim). */}
              <div style={css(pc ? "display:grid; grid-template-columns:repeat(auto-fill, minmax(260px,1fr)); gap:20px; margin-top:22px;" : "display:grid; grid-template-columns:repeat(2, minmax(0,1fr)); gap:12px; margin-top:16px;")}>
                {grupos.map((g, i) => (
                  <CardCategoria key={g.categoria?.id ?? "sem"} grupo={g} largo={pc ? false : algumDestaque ? !!g.categoria?.destaque : grupos.length % 2 === 1 && i === 0} vitrine={vit}
                    onClick={() => setCatAberta(g.categoria?.id ?? SEM)} />
                ))}
              </div>
            </>
          )}

          {passo === 1 && !naVitrine && grupoAberto && (
            <>
              {/* Uma categoria só: a faixa de destaque e o título da vitrine ficam aqui. */}
              {grupos.length === 1 && vit.destaqueAtivo && (vit.destaqueTitulo || vit.destaqueTexto) && <FaixaDestaque vitrine={vit} />}
              <h1 style={css(TITULO)}>{grupos.length === 1 ? vit.titulo : grupoAberto.categoria?.nome ?? "Outros"}</h1>
              <p style={css(SUBTITULO)}>{grupos.length > 1 && grupoAberto.categoria?.descricao ? `${grupoAberto.categoria.descricao} · ` : ""}Toque no produto para escolher.</p>
              <div style={css(pc ? "display:grid; grid-template-columns:repeat(auto-fill, minmax(220px,1fr)); gap:20px; margin-top:22px;" : "display:grid; grid-template-columns:repeat(2, minmax(0,1fr)); gap:12px; margin-top:16px;")}>
                {grupoAberto.produtos.map((p) => {
                  // Já está no pedido: marca com a quantidade.
                  const noPedido = itens.filter((i) => i.produtoId === p.id).reduce((s, i) => s + i.quantidade, 0);
                  return (
                    <button key={p.id} onClick={() => abrirProduto(p.id)} style={css(`text-align:left; padding:0; border:2px solid ${noPedido ? COR : BORDA}; background:#fff; border-radius:18px; overflow:hidden; cursor:pointer; box-shadow:${noPedido ? `0 6px 18px ${COR}33` : "0 2px 10px rgba(27,27,40,.05)"}; position:relative; display:flex; flex-direction:column;`)}>
                      <Foto src={p.foto} alt={p.nome} proporcao="1/1" cortar miniatura />
                      {noPedido > 0 && <span style={css(`position:absolute; top:8px; right:8px; min-width:30px; height:30px; padding:0 8px; box-sizing:border-box; border-radius:999px; background:${COR}; color:#fff; display:flex; align-items:center; justify-content:center; gap:3px; font-size:14px; font-weight:800;`)}><Svg size={14} sw={3}><path d="M20 6 9 17l-5-5" /></Svg>{noPedido}</span>}
                      <div style={css("padding:11px 12px 13px;")}>
                        <div style={css("font-size:16px; font-weight:800; line-height:1.25;")}>{p.nome.replace(/^Torta de /, "")}</div>
                        <div style={css(`font-size:17px; font-weight:800; color:${COR}; margin-top:5px;`)}>{brl(p.preco)}</div>
                        {(p.peso || p.porcoes) && <div style={css(`font-size:15.5px; color:${FRACA}; margin-top:2px;`)}>{[p.peso, p.porcoes].filter(Boolean).join(" · ")}</div>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {passo === 2 && produto && (
            <>
              {/* Foto de ponta a ponta, como no totem. */}
             <div style={css(pc ? "display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:36px; align-items:start;" : "")}>
              <div style={css(pc ? `position:sticky; top:0; background:${FUNDO_FOTO}; border-radius:24px; overflow:hidden; border:1px solid ${BORDA};` : `margin:-18px -16px 0; background:${FUNDO_FOTO}; overflow:hidden;`)}>
                <Foto src={produto.foto} alt={produto.nome} proporcao="auto" alturaMax={pc ? "78vh" : "52vh"} />
              </div>
              <div style={css(pc ? `background:#fff; border:1px solid ${BORDA}; border-radius:24px; padding:28px;` : "position:relative; margin:-18px -16px 0; background:#fff; border-radius:22px 22px 0 0; padding:20px 16px 0;")}>
                {categoriaDoProduto && <div style={css(`font-size:13.5px; font-weight:800; letter-spacing:.4px; text-transform:uppercase; color:${COR};`)}>{categoriaDoProduto}</div>}
                <h1 style={css("margin:4px 0 0; font-size:27px; font-weight:800; letter-spacing:-.5px; line-height:1.15;")}>{produto.nome}</h1>
                <div style={css("display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-top:10px;")}>
                  <span style={css(`font-size:26px; font-weight:800; color:${COR}; letter-spacing:-.3px; margin-right:4px;`)}>{brl(produto.preco)}</span>
                  {produto.peso && <Etiqueta icone={<><path d="M6 8h12l2 12H4z" /><circle cx="12" cy="5.5" r="2.2" /></>}>{produto.peso}</Etiqueta>}
                  {produto.porcoes && <Etiqueta icone={<><circle cx="12" cy="12" r="8.5" /><path d="M12 3.5V12l6 6" /></>}>{produto.porcoes}</Etiqueta>}
                  {typeof produto.antecedenciaHoras === "number" && produto.antecedenciaHoras !== cfg.antecedenciaHoras && <Etiqueta icone={<><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>}>Encomende com {produto.antecedenciaHoras}h de antecedência</Etiqueta>}
                  {!!produto.preparoDias && <Etiqueta icone={<><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>}>{textoPreparo(produto.preparoDias)}</Etiqueta>}
                </div>

                {itensDescricao(produto.descricao).length > 0 && (
                  <Secao titulo={itensDescricao(produto.descricao).length > 1 ? "O que vai" : "Sobre"}>
                    <ListaItens itens={itensDescricao(produto.descricao)} />
                  </Secao>
                )}
                {produto.camadas.length > 0 && (
                  <Secao titulo="Ordem das camadas">
                    <ListaItens itens={produto.camadas} numerada />
                  </Secao>
                )}

                {/* Quantidade numa linha só: rótulo à esquerda, − n + à direita. */}
                <div style={css(`margin-top:20px; border:1.5px solid ${BORDA}; border-radius:18px; padding:14px 14px 14px 16px; display:flex; align-items:center; gap:10px;`)}>
                  <div style={css("flex:1; min-width:0;")}>
                    <div style={css("font-size:17px; font-weight:800;")}>Quantidade</div>
                    <div style={css(`font-size:13.5px; color:${FRACA}; margin-top:2px;`)}>até {cfg.maxPorPedido} de cada produto</div>
                  </div>
                  <Passador onClick={() => setQtd((q) => Math.max(1, q - 1))} disabled={qtd <= 1}>−</Passador>
                  <span style={css("font-size:28px; font-weight:800; min-width:34px; text-align:center; font-variant-numeric:tabular-nums; line-height:1;")}>{qtd}</span>
                  <Passador onClick={() => setQtd((q) => Math.min(cfg.maxPorPedido, q + 1))} disabled={qtd >= cfg.maxPorPedido} cheio>+</Passador>
                </div>

                {/* Observação recolhida: só abre se o cliente quiser. */}
                {obsAberta || mensagem ? (
                  <div style={css("margin-top:14px;")}>
                    <label style={css("display:block; font-size:16.5px; font-weight:800;")}>Observação <span style={css(`font-weight:600; color:${FRACA};`)}>(opcional)</span></label>
                    <textarea autoFocus={!mensagem} value={mensagem} maxLength={300} onChange={(e) => setMensagem(e.target.value)} rows={3} placeholder="Ex.: escrever “Feliz aniversário, Ana!”" style={css(campo("margin-top:8px; resize:none;"))} />
                    <div style={css(`text-align:right; font-size:13px; color:${FRACA}; margin-top:3px;`)}>{mensagem.length}/300</div>
                  </div>
                ) : (
                  <button onClick={() => setObsAberta(true)} style={css(`margin-top:12px; width:100%; display:flex; align-items:center; gap:12px; border:1.5px dashed #D9C6CC; background:#fff; border-radius:18px; padding:15px 16px; cursor:pointer; color:${TINTA}; text-align:left;`)}>
                    <span style={css(`flex:none; width:40px; height:40px; border-radius:12px; background:#FDF1F4; color:${COR}; display:flex; align-items:center; justify-content:center;`)}><Svg size={20} sw={2.2}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></Svg></span>
                    <span style={{ flex: 1 }}>
                      <span style={css("display:block; font-size:16.5px; font-weight:800;")}>Adicionar observação</span>
                      <span style={css(`display:block; font-size:14px; color:${FRACA}; margin-top:1px;`)}>Mensagem no bolo, pedido especial…</span>
                    </span>
                    <Svg size={20} sw={2.4} stroke={COR}><path d="M12 5v14M5 12h14" /></Svg>
                  </button>
                )}
                {itens.length >= MAX_ITENS_PEDIDO && !pode[2] && <div style={css("margin-top:12px; font-size:15px; font-weight:600; color:#B42318;")}>O pedido já tem {MAX_ITENS_PEDIDO} produtos, o máximo por pedido.</div>}
                {pc && (
                  <div style={css(`margin-top:22px; padding-top:18px; border-top:1px solid ${BORDA}; display:flex; align-items:center; gap:14px;`)}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={css(`font-size:13px; font-weight:700; color:${FRACA};`)}>Este produto</div>
                      <div style={css("font-size:24px; font-weight:800; font-variant-numeric:tabular-nums;")}>{brl(produto.preco * qtd)}</div>
                    </div>
                    {botaoAvancar}
                  </div>
                )}
              </div>
             </div>
            </>
          )}

          {passo === 3 && (
            <>
              <h1 style={css(TITULO)}>Seu pedido</h1>
              <p style={css(SUBTITULO)}>{itens.length ? "Confira os produtos. Quer mais alguma coisa? Adicione antes de escolher a loja." : "Seu pedido está vazio."}</p>
              {itens.length > 0 && (
                <div style={css(`margin-top:16px; border:1px solid ${BORDA}; border-radius:18px; overflow:hidden;`)}>
                  {itens.map((i, k) => (
                    <div key={i.chave} style={css(`display:flex; gap:12px; padding:14px; ${k ? `border-top:1px solid ${BORDA};` : ""}`)}>
                      <div style={css("width:68px; height:68px; flex:none; border-radius:14px; overflow:hidden;")}><Foto src={i.produto.foto} alt="" proporcao="1/1" cortar miniatura /></div>
                      <div style={css("flex:1; min-width:0; display:flex; flex-direction:column; gap:6px;")}>
                        <div style={css("display:flex; gap:8px; align-items:flex-start;")}>
                          <div style={css("flex:1; min-width:0;")}>
                            <div style={css("font-size:16px; font-weight:800; line-height:1.25;")}>{i.produto.nome}</div>
                            <div style={css(`font-size:13.5px; color:${FRACA}; margin-top:2px;`)}>{brl(i.produto.preco)} cada</div>
                          </div>
                          <div style={css("flex:none; font-size:16px; font-weight:800; font-variant-numeric:tabular-nums;")}>{brl(i.produto.preco * i.quantidade)}</div>
                        </div>
                        {i.mensagem && <div style={css("font-size:13.5px; color:#7A5512; background:#FFF8E6; border-radius:9px; padding:5px 9px; line-height:1.35; word-break:break-word;")}><b>Obs.:</b> {i.mensagem}</div>}
                        <div style={css("display:flex; align-items:center; gap:8px;")}>
                          <Mini onClick={() => mudarQtd(i.chave, -1)} disabled={i.quantidade <= 1} rotulo="Diminuir">−</Mini>
                          <span style={css("min-width:22px; text-align:center; font-size:17px; font-weight:800; font-variant-numeric:tabular-nums;")}>{i.quantidade}</span>
                          <Mini onClick={() => mudarQtd(i.chave, 1)} disabled={i.quantidade >= cfg.maxPorPedido} rotulo="Aumentar">+</Mini>
                          <span style={{ flex: 1 }} />
                          <button onClick={() => remover(i.chave)} aria-label={`Tirar ${i.produto.nome} do pedido`} style={css(`border:none; background:transparent; color:#B42318; font-size:14px; font-weight:700; cursor:pointer; padding:6px 2px; display:inline-flex; align-items:center; gap:4px;`)}>
                            <Svg size={16} sw={2.2}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></Svg>Tirar
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {itens.length < MAX_ITENS_PEDIDO && (
                <button onClick={maisProdutos} style={css(`margin-top:14px; width:100%; display:flex; align-items:center; gap:12px; border:1.5px dashed #D9C6CC; background:#fff; border-radius:18px; padding:15px 16px; cursor:pointer; color:${TINTA}; text-align:left;`)}>
                  <span style={css(`flex:none; width:40px; height:40px; border-radius:12px; background:${COR}; color:#fff; display:flex; align-items:center; justify-content:center;`)}><Svg size={20} sw={2.6}><path d="M12 5v14M5 12h14" /></Svg></span>
                  <span style={{ flex: 1 }}>
                    <span style={css("display:block; font-size:16.5px; font-weight:800;")}>{itens.length ? "Adicionar mais produtos" : "Escolher produtos"}</span>
                    <span style={css(`display:block; font-size:14px; color:${FRACA}; margin-top:1px;`)}>Cheesecake, sobremesa, empadão…</span>
                  </span>
                  <Svg size={20} sw={2.4} stroke={COR}><path d="m9 6 6 6-6 6" /></Svg>
                </button>
              )}
              {itens.length > 0 && (
                <div style={css(`margin-top:16px; background:${CAMPO}; border:1px solid ${BORDA}; border-radius:14px; padding:12px 14px; display:flex; flex-direction:column; gap:8px; font-size:15px;`)}>
                  <Linha k={`Subtotal · ${nItens(unidadesNoPedido)}`} v={brl(subtotal)} />
                  {preparo.dias > 0 && preparo.produto && <div style={css(`font-size:13.5px; color:${FRACA};`)}>{preparo.produto.nome} precisa de {textoPreparo(preparo.dias)}: isso vale para o pedido todo.</div>}
                  {itens.length > 1 && ant.produto && ant.horas > cfg.antecedenciaHoras && <div style={css(`font-size:13.5px; color:${FRACA};`)}>{ant.produto.nome} precisa de {ant.horas}h de antecedência: isso vale para o pedido todo.</div>}
                </div>
              )}
            </>
          )}

          {passo === 4 && (
            <>
              <h1 style={css("margin:0 0 14px; font-size:26px; font-weight:800; letter-spacing:-.4px;")}>{soRetirada ? "Em qual loja você vai retirar?" : soEntrega ? "Onde vamos entregar?" : "Entrega ou retirada?"}</h1>
              {soRetirada && <p style={css(`margin:-6px 0 14px; font-size:15.5px; color:${FRACA};`)}>A encomenda é retirada na loja, sem taxa.</p>}
              {/* Dois botões grandes lado a lado; some quando só uma forma está ligada. */}
              <div style={css(`display:${soRetirada || soEntrega ? "none" : "grid"}; grid-template-columns:repeat(${unidades.length > 0 && cfg.entregaAtiva ? 2 : 1}, minmax(0,1fr)); gap:12px;`)}>
                {unidades.length > 0 && (
                  <OpcaoGrande sel={tipo === "Retirada"} onClick={() => setTipo("Retirada")} titulo="Retirada" sub="Busco na loja" detalhe="Sem taxa"
                    icone={<><path d="M3 9.5 4.6 4h14.8L21 9.5" /><path d="M5 12v8h14v-8M10 20v-4.5h4V20" /></>} />
                )}
                {cfg.entregaAtiva && (
                  <OpcaoGrande sel={tipo === "Entrega"} onClick={() => { setTipo("Entrega"); setUnidadeId(null); }} titulo="Entrega" sub="Levamos até você" detalhe={cfg.taxaEntrega > 0 ? `+ ${brl(cfg.taxaEntrega)}` : "Grátis"}
                    icone={<><path d="M1 6h13v10H1zM14 10h4l3 3v3h-7" /><circle cx="5.5" cy="17.5" r="1.8" /><circle cx="17.5" cy="17.5" r="1.8" /></>} />
                )}
              </div>
              {tipo === "Retirada" && unidades.length > 0 && (
                <>
                  {!soRetirada && <div style={css("margin:20px 0 8px; font-size:16.5px; font-weight:800;")}>Em qual loja você vai retirar?</div>}
                  <div style={css("display:grid; grid-template-columns:repeat(2, minmax(0,1fr)); gap:10px;")}>
                    {unidades.map((u) => <Loja key={u.id} sel={unidadeId === u.id} onClick={() => { if (u.id !== unidadeId) setHora(null); setUnidadeId(u.id); }} nome={u.nome} endereco={u.endereco} horario={resumoHorario(horarioRetirada(cfg, u.id))} />)}
                  </div>
                </>
              )}
              {tipo === "Entrega" && (
                <>
                  {cfg.taxaEntrega > 0 && <div style={css("margin-top:16px; font-size:15px; color:#92400E; background:#FFFBEB; border:1px solid #FDE68A; border-radius:12px; padding:10px 12px;")}>A entrega tem uma taxa de <b>{brl(cfg.taxaEntrega)}</b>, somada ao total do pedido.</div>}
                  <div style={css("display:flex; flex-direction:column; gap:10px; margin-top:14px;")}>
                    <Campo rotulo="Cidade" valor={end.cidade} onChange={(v) => setEnd({ ...end, cidade: v })} ph="Ex.: Florianópolis" />
                    <Campo rotulo="Bairro" valor={end.bairro} onChange={(v) => setEnd({ ...end, bairro: v })} ph="Ex.: Centro" />
                    <div style={css("display:flex; gap:10px;")}>
                      <div style={{ flex: 1, minWidth: 0 }}><Campo rotulo="Rua" valor={end.rua} onChange={(v) => setEnd({ ...end, rua: v })} ph="Ex.: Rua Felipe Schmidt" /></div>
                      <div style={{ width: 96, flex: "none" }}><Campo rotulo="Número" valor={end.numero} onChange={(v) => setEnd({ ...end, numero: v })} ph="Ex.: 85" /></div>
                    </div>
                    <label style={css("font-size:15px; font-weight:700;")}>Outras informações <span style={css(`font-weight:600; color:${FRACA};`)}>(opcional)</span>
                      <textarea value={end.complemento} onChange={(e) => setEnd({ ...end, complemento: e.target.value })} rows={2} placeholder="Apartamento, ponto de referência…" style={css(campo("margin-top:6px; resize:none;"))} />
                    </label>
                  </div>
                </>
              )}
            </>
          )}

          {passo === 5 && <PassoData key={`${tipo === "Retirada" ? unidadeId ?? "" : "entrega"}-${preparo.dias}-${ant.horas}`} cfg={cfg} unidade={tipo === "Retirada" ? unidade : undefined} preparoDias={preparo.dias} produtoNome={preparo.produto?.nome} horas={ant.horas} data={data} hora={hora} onData={(d) => { setData(d); setHora(null); }} onHora={setHora} />}

          {passo === 6 && itens.length > 0 && tipo && data && hora && (
            <>
              <h1 style={css("margin:0 0 4px; font-size:26px; font-weight:800; letter-spacing:-.4px;")}>Quase lá!</h1>
              <p style={css(`margin:0 0 16px; font-size:15.5px; color:${FRACA};`)}>Só precisamos saber para quem é o pedido.</p>
              <div style={css("display:flex; flex-direction:column; gap:10px;")}>
                <Campo rotulo="Seu nome" valor={nome} onChange={setNome} ph="Como podemos te chamar?" />
                <Campo rotulo="WhatsApp" valor={whats} onChange={(v) => setWhats(mascara(v))} ph="(48) 99999-9999" tipo="tel" dica="É por aqui que confirmamos seu pedido." />
              </div>
              {/* Extrato do pedido: todos os produtos, onde/quando e o total (no computador fica no resumo à direita). */}
              {!pc && <div style={css(`margin-top:18px; background:${CAMPO}; border:1px solid ${BORDA}; border-radius:14px; padding:12px 14px; display:flex; flex-direction:column; gap:9px; font-size:15px;`)}>
                <div style={css(`font-size:13px; font-weight:800; letter-spacing:.5px; color:${FRACA};`)}>RESUMO DO PEDIDO</div>
                {itens.map((i) => (
                  <div key={i.chave} style={css("display:flex; align-items:center; gap:10px;")}>
                    <div style={css("width:44px; height:44px; flex:none; border-radius:10px; overflow:hidden;")}><Foto src={i.produto.foto} alt="" proporcao="1/1" cortar miniatura /></div>
                    <div style={css("flex:1; min-width:0;")}>
                      <div style={css("font-size:15px; font-weight:800; line-height:1.25;")}>{i.quantidade}× {i.produto.nome}</div>
                      {i.mensagem && <div style={css("font-size:13px; color:#7A5512; margin-top:2px; word-break:break-word;")}>Obs.: {i.mensagem}</div>}
                    </div>
                    <div style={css("flex:none; font-size:15px; font-weight:800; font-variant-numeric:tabular-nums;")}>{brl(i.produto.preco * i.quantidade)}</div>
                  </div>
                ))}
                <div style={css(`border-top:1px dashed ${BORDA}; margin:2px 0;`)} />
                <Linha k={`Subtotal · ${nItens(unidadesNoPedido)}`} v={brl(subtotal)} />
                <Linha k={tipo === "Entrega" ? "Taxa de entrega" : "Retirada no local"} v={tipo === "Entrega" ? brl(taxa) : "Sem taxa"} />
                {unidadeNome && <Linha k="Loja" v={unidadeNome} />}
                <Linha k={tipo} v={`${dataBR(data)} às ${hora}`} />
                {tipo === "Entrega" && <Linha k="Endereço" v={`${end.rua}, ${end.numero} · ${end.bairro} · ${end.cidade}`} />}
                <Linha k="Pagamento" v="PIX" />
                <div style={css(`border-top:1px dashed ${BORDA}; margin:2px 0;`)} />
                <div style={css("display:flex; align-items:baseline; gap:12px;")}>
                  <span style={css("flex:1; font-size:17px; font-weight:800;")}>Total</span>
                  <span style={css("font-size:21px; font-weight:800; font-variant-numeric:tabular-nums;")}>{brl(total)}</span>
                </div>
              </div>}
            </>
          )}

          {passo === 7 && pedido && (
            !pago ? (
              <div style={css("text-align:center;")}>
                <div style={css("width:56px; height:56px; border-radius:50%; background:#E7F6EE; color:#1B7F4D; display:flex; align-items:center; justify-content:center; margin:8px auto 12px;")}><Svg size={28} sw={2.6}><path d="M20 6 9 17l-5-5" /></Svg></div>
                <h1 style={css("margin:0; font-size:26px; font-weight:800;")}>Pedido registrado!</h1>
                <p style={css(`margin:6px 0 16px; font-size:15.5px; color:${FRACA};`)}>Agora é só pagar com PIX para entrar na fila de produção.</p>
                {pix ? (
                  <div style={css(`border:1px solid ${BORDA}; border-radius:16px; padding:16px;`)}>
                    <div style={css("font-size:30px; font-weight:800; letter-spacing:-.6px;")}>{brl(pedido.total)}</div>
                    <QrPix codigo={pix} />
                    <div style={css(`font-size:14.5px; color:${FRACA}; margin-bottom:8px;`)}>Escaneie no app do seu banco ou use o código abaixo.</div>
                    <div style={css(`font-family:ui-monospace,monospace; font-size:11px; color:#5B6472; background:${CAMPO}; border-radius:9px; padding:8px; word-break:break-all; user-select:all;`)}>{pix}</div>
                    <button onClick={() => { void navigator.clipboard?.writeText(pix).catch(() => {}); setCopiado(true); setTimeout(() => setCopiado(false), 2000); }} style={css(`margin-top:10px; border:1.5px solid ${COR}; background:#fff; color:${COR}; border-radius:999px; padding:13px 22px; font-size:16px; font-weight:800; cursor:pointer;`)}>{copiado ? "Copiado!" : "Copiar código PIX"}</button>
                  </div>
                ) : (
                  // Chave PIX ainda não cadastrada em Autoatendimento → Configurações: nada de PIX falso.
                  <div style={css(`border:1px solid ${BORDA}; border-radius:16px; padding:16px;`)}>
                    <div style={css("font-size:30px; font-weight:800; letter-spacing:-.6px;")}>{brl(pedido.total)}</div>
                    <div style={css("margin-top:10px; font-size:15px; color:#1E3A8A; background:#EFF6FF; border:1px solid #BFDBFE; border-radius:12px; padding:10px 12px;")}>Nossa equipe vai te enviar a chave PIX pelo WhatsApp <b>{foneBR(normalizePhone(whats))}</b> para você pagar.</div>
                  </div>
                )}
              </div>
            ) : (
              <div>
                <h1 style={css("margin:6px 0 4px; font-size:26px; font-weight:800;")}>Obrigado, {nome.trim().split(" ")[0]}!</h1>
                <p style={css(`margin:0 0 14px; font-size:15.5px; color:${FRACA};`)}>Recebemos sua encomenda.</p>
                <div style={css("background:#EFF6FF; border:1px solid #BFDBFE; border-radius:14px; padding:12px 14px; font-size:15px; color:#1E3A8A; margin-bottom:14px;")}>
                  <b>Vamos entrar em contato</b><br />Nossa equipe vai te chamar no WhatsApp {foneBR(normalizePhone(whats))} para confirmar o pagamento e o seu pedido.
                </div>
                <div style={css(`border:1px solid ${BORDA}; border-radius:14px; padding:12px 14px; display:flex; flex-direction:column; gap:9px; font-size:15px;`)}>
                  <div style={css(`font-size:13px; font-weight:800; letter-spacing:.5px; color:${FRACA};`)}>PEDIDO #{numeroPedido(pedido.id)}</div>
                  {itensDoPedido(pedido).map((i, k) => <Linha key={k} k={`${i.quantidade}× ${i.produtoNome}`} v={brl(i.preco * i.quantidade)} />)}
                  {pedido.taxa > 0 && <Linha k="Taxa de entrega" v={brl(pedido.taxa)} />}
                  <Linha k="Total" v={brl(pedido.total)} forte />
                  <div style={css(`border-top:1px dashed ${BORDA}; margin:3px 0;`)} />
                  <Linha k="Data" v={`${dataBR(pedido.data)} às ${pedido.hora}`} />
                  <Linha k={pedido.tipo} v={pedido.tipo === "Entrega" ? "No endereço informado" : unidadeNome ?? "No local"} />
                  <Linha k="Pagamento" v="PIX" />
                </div>
                <a href={`/pedido/${encodeURIComponent(pedido.id)}`} target="_blank" rel="noopener noreferrer" style={css(`margin-top:14px; display:flex; align-items:center; justify-content:center; gap:8px; border:none; background:${COR}; color:#fff; border-radius:999px; padding:15px; font-size:16.5px; font-weight:800; text-decoration:none;`)}>
                  <Svg size={19} sw={2.4}><circle cx="12" cy="12" r="9" /><path d="M12 7.5V12l3 2" /></Svg>Acompanhar meu pedido
                </a>
                <div style={css(`text-align:center; font-size:14px; color:${FRACA}; margin-top:10px;`)}>Guarde o link do acompanhamento: ele mostra o status do pedido até a entrega.</div>
              </div>
            )
          )}
          </div>
          {lateral && resumo}
         </div>
        </div>

        {/* Rodapé */}
        {temRodape && <div style={css(`flex:none; position:sticky; bottom:0; background:#fff; border-top:1px solid ${BORDA}; padding:12px ${pc ? "max(16px, calc((100% - 560px) / 2))" : "16px"} ${emTela ? "calc(env(safe-area-inset-bottom) + 12px)" : "12px"}; display:flex; align-items:center; gap:12px; flex-wrap:wrap;`)}>
          {erroEnvio && passo === 6 && <div role="alert" style={css("flex-basis:100%; font-size:15px; font-weight:600; color:#B42318; background:#FEF3F2; border:1px solid #FECDCA; border-radius:12px; padding:9px 12px;")}>{erroEnvio}</div>}
          {passo < 7 ? (
            <>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={css(`font-size:13px; font-weight:700; color:${FRACA};`)}>{passo === 1 ? `Seu pedido · ${nItens(unidadesNoPedido)}` : passo === 2 ? "Este produto" : passo === 3 ? "Subtotal" : "Total"}</div>
                <div style={css("font-size:22px; font-weight:800; font-variant-numeric:tabular-nums;")}>{brl(passo === 2 ? (produto?.preco ?? 0) * qtd : passo <= 3 ? subtotal : total)}</div>
              </div>
              {botaoAvancar}
            </>
          ) : !pago ? (
            <button onClick={() => setPago(true)} style={css(`flex:1; border:none; background:${COR}; color:#fff; border-radius:999px; padding:17px; font-size:17.5px; font-weight:800; cursor:pointer;`)}>Já fiz o PIX</button>
          ) : (
            <button onClick={recomecar} style={css(`flex:1; border:1.5px solid ${COR}; background:#fff; color:${COR}; border-radius:999px; padding:16px; font-size:17.5px; font-weight:800; cursor:pointer;`)}>Fazer outra encomenda</button>
          )}
        </div>}
      </div>
    </div>
  );
}

/** Botão − / + pequeno (quantidade de cada produto na tela "Seu pedido"). */
function Mini({ onClick, disabled, rotulo, children }: { onClick: () => void; disabled?: boolean; rotulo: string; children: React.ReactNode }) {
  return <button onClick={onClick} disabled={disabled} aria-label={rotulo} style={css(`width:38px; height:38px; flex:none; border-radius:50%; border:1.5px solid ${BORDA}; background:#fff; font-size:21px; font-weight:700; line-height:1; color:${disabled ? "#CDD0D8" : TINTA}; cursor:${disabled ? "default" : "pointer"}; display:flex; align-items:center; justify-content:center;`)}>{children}</button>;
}

/** Faixa de destaque no topo da vitrine (ex.: "Natal 2026"), com texto e cor da configuração. */
function FaixaDestaque({ vitrine: v }: { vitrine: Vitrine }) {
  const cor = CORES_DESTAQUE.find((c) => c.key === v.destaqueCor) ?? CORES_DESTAQUE[0];
  return (
    <div style={css(`position:relative; overflow:hidden; border-radius:20px; padding:20px 20px 19px; margin-bottom:20px; color:#fff; background:linear-gradient(135deg, ${cor.de}, ${cor.ate}); box-shadow:0 10px 24px ${cor.ate}40;`)}>
      {/* Brilhos decorativos (só enfeite, não leem na tela de leitura). */}
      <svg aria-hidden width="150" height="150" viewBox="0 0 150 150" style={css("position:absolute; right:-18px; top:-22px; opacity:.22;")}>
        {[[110, 40, 16], [62, 26, 8], [128, 98, 9], [80, 76, 5]].map(([x, y, r], i) => (
          <path key={i} fill="#fff" d={`M${x} ${y - r}C${x + r * 0.18} ${y - r * 0.18} ${x + r * 0.18} ${y - r * 0.18} ${x + r} ${y}C${x + r * 0.18} ${y + r * 0.18} ${x + r * 0.18} ${y + r * 0.18} ${x} ${y + r}C${x - r * 0.18} ${y + r * 0.18} ${x - r * 0.18} ${y + r * 0.18} ${x - r} ${y}C${x - r * 0.18} ${y - r * 0.18} ${x - r * 0.18} ${y - r * 0.18} ${x} ${y - r}Z`} />
        ))}
      </svg>
      {v.destaqueTitulo && <div style={css("position:relative; font-size:27px; font-weight:800; letter-spacing:-.5px; line-height:1.1;")}>{v.destaqueTitulo}</div>}
      {v.destaqueTexto && <div style={css(`position:relative; font-size:15.5px; font-weight:600; line-height:1.4; opacity:.95; ${v.destaqueTitulo ? "margin-top:7px;" : ""} max-width:92%;`)}>{v.destaqueTexto}</div>}
    </div>
  );
}

/** Card grande de categoria na vitrine: capa, nome, frase curta, nº de opções e preço inicial. */
function CardCategoria({ grupo, largo, vitrine: v, onClick }: { grupo: { categoria: Categoria | null; produtos: ProdutoEncomenda[] }; largo: boolean; vitrine: Vitrine; onClick: () => void }) {
  const { categoria: c, produtos } = grupo;
  const capa = c?.foto || produtos.find((p) => p.foto)?.foto || null;
  const menor = Math.min(...produtos.map((p) => p.preco));
  const n = produtos.length;
  const preco = v.mostrarPreco && Number.isFinite(menor);
  return (
    <button onClick={onClick} style={css(`${largo ? "grid-column:1 / -1;" : ""} position:relative; text-align:left; padding:0; border:1.5px solid ${BORDA}; background:#fff; border-radius:20px; overflow:hidden; cursor:pointer; color:${TINTA}; display:flex; flex-direction:column; box-shadow:0 4px 16px rgba(27,27,40,.07);`)}>
      <Foto src={capa} alt={c?.nome ?? "Outros"} proporcao={largo ? "16/10" : "1/1"} cortar miniatura />
      {v.mostrarQuantidade && <span style={css(`position:absolute; top:10px; left:10px; background:rgba(255,255,255,.94); color:${TINTA}; border-radius:999px; padding:5px 11px; font-size:13.5px; font-weight:800; box-shadow:0 2px 8px rgba(0,0,0,.12);`)}>{n} {n === 1 ? "opção" : "opções"}</span>}
      <div style={css(`padding:12px 13px 14px; display:flex; flex-direction:column; gap:3px; flex:1;`)}>
        <div style={css(`display:flex; align-items:flex-start; gap:6px;`)}>
          <span style={css(`flex:1; min-width:0; font-size:${largo ? 21 : 17.5}px; font-weight:800; line-height:1.2; letter-spacing:-.2px;`)}>{c?.nome ?? "Outros"}</span>
          <span style={css(`flex:none; width:28px; height:28px; border-radius:50%; background:${COR}; color:#fff; display:flex; align-items:center; justify-content:center; margin-top:-1px;`)}><Svg size={15} sw={2.8}><path d="m9 6 6 6-6 6" /></Svg></span>
        </div>
        {c?.descricao && <span style={css(`font-size:14px; color:${FRACA}; line-height:1.35;`)}>{c.descricao}</span>}
        {preco && (
          <span style={css("margin-top:auto; padding-top:6px; display:flex; flex-direction:column;")}>
            {n > 1 && <span style={css(`font-size:13px; font-weight:600; color:${FRACA};`)}>a partir de</span>}
            <span style={css(`font-size:${largo ? 20 : 18}px; font-weight:800; color:${COR}; letter-spacing:-.2px;`)}>{brl(menor)}</span>
          </span>
        )}
      </div>
    </button>
  );
}

function PassoData({ cfg, unidade, preparoDias, produtoNome, horas, data, hora, onData, onHora }: { cfg: ConfigEncomendas; unidade?: UnidadeRetirada; preparoDias: number; produtoNome?: string; horas: number; data: string | null; hora: string | null; onData: (d: string) => void; onHora: (h: string) => void }) {
  const hoje = new Date();
  // Primeiro dia com algum horário que respeita a antecedência e o preparo do produto (busca até 90 dias).
  const respeita = (iso: string, h: string) => respeitaAntecedencia(cfg, iso, h, new Date(), preparoDias, horas);
  const disponivel = (iso: string) => horariosDoDia(cfg, iso, unidade).some((h) => respeita(iso, h));
  const primeiro = useMemo(() => {
    for (let i = 0; i < 90; i++) { const d = new Date(hoje); d.setDate(d.getDate() + i); if (disponivel(isoDia(d))) return d; }
    return hoje;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [mes, setMes] = useState(() => new Date(primeiro.getFullYear(), primeiro.getMonth(), 1));
  const limite = new Date(primeiro); limite.setDate(limite.getDate() + 60);
  const inicioGrade = new Date(mes); inicioGrade.setDate(1 - mes.getDay());
  const dias = Array.from({ length: 42 }, (_, i) => { const d = new Date(inicioGrade); d.setDate(d.getDate() + i); return d; });
  const podeVoltar = mes > new Date(primeiro.getFullYear(), primeiro.getMonth(), 1);
  const podeAvancar = new Date(mes.getFullYear(), mes.getMonth() + 1, 1) <= limite;
  const horarios = data ? horariosDoDia(cfg, data, unidade) : [];
  const algum = horarios.some((h) => respeita(data!, h));

  return (
    <>
      <h1 style={css("margin:0 0 4px; font-size:26px; font-weight:800; letter-spacing:-.4px;")}>Quando você quer receber?</h1>
      <p style={css(`margin:0 0 14px; font-size:15.5px; color:${FRACA};`)}>{preparoDias > 0
        ? <>{produtoNome ? <>{produtoNome} precisa de </> : "Precisa de "}<b>{textoPreparo(preparoDias)}</b>: a primeira data disponível é <b>{dataBR(isoDia(primeiro))}</b>.</>
        : <>Precisamos de pelo menos <b>{horas}h</b> de antecedência.</>}</p>
      <div style={css(`border:1px solid ${BORDA}; border-radius:16px; padding:12px;`)}>
        <div style={css("display:flex; align-items:center; margin-bottom:8px;")}>
          <span style={css("flex:1; font-size:18px; font-weight:800; text-transform:capitalize;")}>{MESES[mes.getMonth()]} {mes.getFullYear()}</span>
          <SetaMes dir={-1} off={!podeVoltar} onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() - 1, 1))} />
          <SetaMes dir={1} off={!podeAvancar} onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() + 1, 1))} />
        </div>
        <div style={css("display:grid; grid-template-columns:repeat(7,1fr); gap:3px; text-align:center;")}>
          {["D", "S", "T", "Q", "Q", "S", "S"].map((d, i) => <span key={i} style={css(`font-size:13px; font-weight:700; color:${FRACA}; padding:4px 0;`)}>{d}</span>)}
          {dias.map((d) => {
            const iso = isoDia(d);
            const doMes = d.getMonth() === mes.getMonth();
            const ok = doMes && d <= limite && disponivel(iso);
            const sel = iso === data;
            return (
              <button key={iso} disabled={!ok} onClick={() => onData(iso)} style={css(`height:46px; border:none; border-radius:12px; font-size:16.5px; font-weight:${sel ? 800 : 600}; cursor:${ok ? "pointer" : "default"}; background:${sel ? COR : "transparent"}; color:${sel ? "#fff" : !doMes ? "transparent" : ok ? TINTA : "#CDD0D8"}; ${ok && !sel ? `box-shadow:inset 0 0 0 1px ${BORDA};` : ""}`)}>{d.getDate()}</button>
            );
          })}
        </div>
      </div>
      {data && (
        <>
          <div style={css("margin:18px 0 8px; font-size:16.5px; font-weight:800;")}>Horário · {dataBR(data)}</div>
          {!algum && <div style={css("font-size:15px; color:#CC3338; font-weight:600;")}>{preparoDias > 0 ? `Esse dia não dá tempo para os ${textoPreparo(preparoDias)}.` : `Nenhum horário desse dia atende a antecedência de ${horas}h.`} Escolha um dia depois.</div>}
          {PERIODOS.map((p) => {
            const hs = horarios.filter((h) => { const n = Number(h.slice(0, 2)); return n >= p.de && n < p.ate; });
            if (!hs.length) return null;
            return (
              <div key={p.label} style={css("margin-bottom:10px;")}>
                <div style={css(`font-size:14px; font-weight:700; color:${FRACA}; margin-bottom:7px;`)}>{p.label}</div>
                <div style={css("display:grid; grid-template-columns:repeat(4,1fr); gap:8px;")}>
                  {hs.map((h) => {
                    const ok = respeita(data, h);
                    const sel = h === hora;
                    return <button key={h} disabled={!ok} onClick={() => onHora(h)} style={css(`height:50px; border-radius:999px; border:1.5px solid ${sel ? COR : BORDA}; background:${sel ? COR : "#fff"}; color:${sel ? "#fff" : TINTA}; font-size:16.5px; font-weight:700; opacity:${ok ? 1 : 0.3}; cursor:${ok ? "pointer" : "default"};`)}>{h}</button>;
                  })}
                </div>
              </div>
            );
          })}
        </>
      )}
    </>
  );
}

const campo = (extra = "") => `width:100%; box-sizing:border-box; border:1px solid ${BORDA}; background:${CAMPO}; border-radius:13px; padding:14px 14px; font-size:17px; font-family:inherit; color:${TINTA}; outline:none; ${extra}`;

function Campo({ rotulo, valor, onChange, ph, tipo = "text", dica }: { rotulo: string; valor: string; onChange: (v: string) => void; ph?: string; tipo?: string; dica?: string }) {
  return (
    <label style={css("display:block; font-size:15px; font-weight:700;")}>
      {rotulo}
      <input type={tipo} value={valor} onChange={(e) => onChange(e.target.value)} placeholder={ph} style={css(campo("margin-top:6px;"))} />
      {dica && <span style={css(`display:block; font-size:13.5px; font-weight:500; color:${FRACA}; margin-top:5px;`)}>{dica}</span>}
    </label>
  );
}

function Opcao({ sel, onClick, titulo, sub, icone }: { sel: boolean; onClick: () => void; titulo: string; sub: string; icone: React.ReactNode }) {
  return (
    <button onClick={onClick} style={css(`display:flex; align-items:center; gap:12px; text-align:left; width:100%; border:1.5px solid ${sel ? COR : BORDA}; background:${sel ? "#FDF1F4" : "#fff"}; border-radius:16px; padding:15px 16px; cursor:pointer; color:${TINTA};`)}>
      <span style={css(`flex:none; width:46px; height:46px; border-radius:13px; background:${sel ? COR : CAMPO}; color:${sel ? "#fff" : "#5B6472"}; display:flex; align-items:center; justify-content:center;`)}><Svg size={22} sw={2}>{icone}</Svg></span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={css("display:block; font-size:17px; font-weight:800;")}>{titulo}</span>
        <span style={css(`display:block; font-size:14.5px; color:${FRACA}; margin-top:2px;`)}>{sub}</span>
      </span>
      <span style={css(`flex:none; width:24px; height:24px; border-radius:50%; border:2px solid ${sel ? COR : "#CDD0D8"}; display:flex; align-items:center; justify-content:center;`)}>{sel && <span style={css(`width:12px; height:12px; border-radius:50%; background:${COR};`)} />}</span>
    </button>
  );
}

/** Botão grande de escolha (Retirada / Entrega): ícone em destaque, nome, explicação e taxa. */
function OpcaoGrande({ sel, onClick, titulo, sub, detalhe, icone }: { sel: boolean; onClick: () => void; titulo: string; sub: string; detalhe: string; icone: React.ReactNode }) {
  return (
    <button onClick={onClick} style={css(`position:relative; display:flex; flex-direction:column; align-items:center; text-align:center; gap:6px; min-height:150px; justify-content:center; border:2px solid ${sel ? COR : BORDA}; background:${sel ? "#FDF1F4" : "#fff"}; border-radius:18px; padding:16px 10px; cursor:pointer; color:${TINTA}; box-shadow:${sel ? `0 6px 18px ${COR}2E` : "none"};`)}>
      {sel && <span style={css(`position:absolute; top:10px; right:10px; width:22px; height:22px; border-radius:50%; background:${COR}; color:#fff; display:flex; align-items:center; justify-content:center;`)}><Svg size={13} sw={3}><path d="M20 6 9 17l-5-5" /></Svg></span>}
      <span style={css(`width:56px; height:56px; border-radius:16px; background:${sel ? COR : CAMPO}; color:${sel ? "#fff" : "#5B6472"}; display:flex; align-items:center; justify-content:center;`)}><Svg size={26} sw={1.9}>{icone}</Svg></span>
      <span style={css("font-size:19px; font-weight:800; margin-top:2px;")}>{titulo}</span>
      <span style={css(`font-size:14.5px; color:${FRACA}; line-height:1.3;`)}>{sub}</span>
      <span style={css(`font-size:15px; font-weight:800; color:${sel ? COR : "#3A3F4C"};`)}>{detalhe}</span>
    </button>
  );
}

/** Botão − / + da quantidade; `cheio` = o "+" na cor da marca (a ação principal). */
function Passador({ onClick, disabled, cheio, children }: { onClick: () => void; disabled?: boolean; cheio?: boolean; children: React.ReactNode }) {
  const ativo = cheio && !disabled;
  return <button onClick={onClick} disabled={disabled} style={css(`width:60px; height:60px; border-radius:50%; border:1.5px solid ${ativo ? COR : BORDA}; background:${ativo ? COR : "#fff"}; font-size:26px; font-weight:700; line-height:1; color:${disabled ? "#CDD0D8" : ativo ? "#fff" : TINTA}; cursor:${disabled ? "default" : "pointer"}; display:flex; align-items:center; justify-content:center;`)}>{children}</button>;
}

function SetaMes({ dir, off, onClick }: { dir: 1 | -1; off: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} disabled={off} style={css(`width:44px; height:44px; border:none; background:transparent; border-radius:11px; cursor:${off ? "default" : "pointer"}; color:${off ? "#CDD0D8" : "#5B6472"}; display:flex; align-items:center; justify-content:center;`)}>
      <Svg size={21} sw={2.4}>{dir < 0 ? <path d="m15 18-6-6 6-6" /> : <path d="m9 6 6 6-6 6" />}</Svg>
    </button>
  );
}

/** Etiqueta (peso, porções) ao lado do preço. */
function Etiqueta({ icone, children }: { icone: React.ReactNode; children: React.ReactNode }) {
  return (
    <span style={css(`display:inline-flex; align-items:center; gap:6px; background:${CAMPO}; border:1px solid ${BORDA}; border-radius:999px; padding:6px 12px; font-size:14.5px; font-weight:700; color:#3A3F4C;`)}>
      <Svg size={15} sw={2} stroke={FRACA}>{icone}</Svg>{children}
    </span>
  );
}

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div style={css("margin-top:20px;")}>
      <div style={css(`font-size:13.5px; font-weight:800; letter-spacing:.5px; text-transform:uppercase; color:${COR}; margin-bottom:10px;`)}>{titulo}</div>
      {children}
    </div>
  );
}

/** Lista um abaixo do outro: marcador na cor da marca (ou número, nas camadas). */
function ListaItens({ itens, numerada }: { itens: string[]; numerada?: boolean }) {
  return (
    <ul style={css("margin:0; padding:0; list-style:none; display:flex; flex-direction:column; gap:9px;")}>
      {itens.map((t, i) => (
        <li key={i} style={css("display:flex; align-items:flex-start; gap:11px; font-size:16px; color:#3A3F4C; line-height:1.4;")}>
          {numerada
            ? <span style={css(`flex:none; width:24px; height:24px; border-radius:50%; background:#FDF1F4; color:${COR}; font-size:13px; font-weight:800; display:flex; align-items:center; justify-content:center;`)}>{i + 1}</span>
            : <span style={css(`flex:none; width:8px; height:8px; border-radius:50%; background:${COR}; margin:8px 8px 0 8px;`)} />}
          <span style={{ flex: 1, minWidth: 0 }}>{t}</span>
        </li>
      ))}
    </ul>
  );
}

/** Loja de retirada em quadrado grande (2 por linha). */
function Loja({ sel, onClick, nome, endereco, horario }: { sel: boolean; onClick: () => void; nome: string; endereco: string; horario?: string }) {
  return (
    <button onClick={onClick} style={css(`position:relative; display:flex; flex-direction:column; align-items:flex-start; gap:8px; text-align:left; min-height:112px; border:2px solid ${sel ? COR : BORDA}; background:${sel ? "#FDF1F4" : "#fff"}; border-radius:18px; padding:14px; cursor:pointer; color:${TINTA}; box-shadow:${sel ? `0 6px 18px ${COR}2E` : "none"};`)}>
      <span style={css(`width:42px; height:42px; border-radius:13px; background:${sel ? COR : CAMPO}; color:${sel ? "#fff" : "#5B6472"}; display:flex; align-items:center; justify-content:center;`)}><Svg size={21} sw={2}><path d="M12 21s-6-5.3-6-11a6 6 0 0 1 12 0c0 5.7-6 11-6 11z" /><circle cx="12" cy="10" r="2.2" /></Svg></span>
      {sel && <span style={css(`position:absolute; top:12px; right:12px; width:26px; height:26px; border-radius:50%; background:${COR}; color:#fff; display:flex; align-items:center; justify-content:center;`)}><Svg size={15} sw={3}><path d="M20 6 9 17l-5-5" /></Svg></span>}
      <span style={css("font-size:18px; font-weight:800; line-height:1.2;")}>{nome}</span>
      {endereco && <span style={css(`font-size:13.5px; color:${FRACA}; line-height:1.3; margin-top:-4px;`)}>{endereco}</span>}
      {horario && <span style={css(`display:flex; gap:5px; align-items:flex-start; font-size:13px; color:${FRACA}; line-height:1.3; margin-top:-2px;`)}><Svg size={14} sw={2} style={css("flex:none; margin-top:1px;")}><circle cx="12" cy="12" r="9" /><path d="M12 7.5V12l3 2" /></Svg>{horario}</span>}
    </button>
  );
}

function Linha({ k, v, forte }: { k: string; v: string; forte?: boolean }) {
  return (
    <div style={css("display:flex; gap:12px; align-items:baseline;")}>
      <span style={css(`flex:1; min-width:0; color:${forte ? TINTA : "#5B6472"}; font-weight:${forte ? 800 : 600};`)}>{k}</span>
      <span style={css(`text-align:right; max-width:60%; font-weight:${forte ? 800 : 600}; color:${TINTA}; word-break:break-word;`)}>{v}</span>
    </div>
  );
}

/** Máscara (48) 99999-9999 enquanto digita. */
function mascara(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : "";
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/** QR Code do PIX copia-e-cola (gerado no navegador, sem serviço externo). */
function QrPix({ codigo }: { codigo: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    void import("qrcode").then((q) => q.toDataURL(codigo, { margin: 1, width: 360, color: { dark: TINTA, light: "#ffffff" } })).then((u) => { if (vivo) setSrc(u); }).catch(() => {});
    return () => { vivo = false; };
  }, [codigo]);
  return src
    ? <img src={src} alt="QR Code do PIX" width={180} height={180} style={{ display: "block", margin: "12px auto" }} />
    : <div style={{ width: 180, height: 180, margin: "12px auto", background: CAMPO, borderRadius: 8 }} />;
}

/**
 * Foto do produto SEM CORTE: as artes do catálogo são flyers (texto em volta da torta) e
 * qualquer recorte comia título, preço ou a própria torta. `proporcao="auto"` mostra a
 * imagem inteira na altura natural; com proporção fixa, ela cabe no quadro (contain) sobre
 * o rosa dos flyers. `cortar` só para miniaturas, onde caber inteira ficaria ilegível.
 * Sem foto → quadro neutro com ícone.
 */
export function Foto({ src: original, alt, proporcao, cortar, alturaMax, miniatura }: { src: string | null; alt: string; proporcao: string; cortar?: boolean; alturaMax?: string; miniatura?: boolean }) {
  // Flyer do catálogo: em listas e miniaturas usa a versão "-card" (~24 KB em vez de ~75 KB).
  const flyer = !!original && /^\/encomendas\/torta-[\w-]+\.webp$/.test(original);
  // Fotos do cardápio de Natal também têm versão "-card" (440px, ~12 KB em vez de ~50 KB).
  const natal = !!original && /^\/encomendas\/natal\/[\w-]+\.webp$/.test(original) && !original.endsWith("-card.webp");
  const src = (flyer || natal) && miniatura ? original!.replace(/\.webp$/, "-card.webp") : original;
  // Lazy nas listas; width/height do flyer reservam o espaço antes de carregar (sem "pulo").
  const extra = { loading: miniatura ? ("lazy" as const) : undefined, decoding: "async" as const, ...(flyer ? { width: 941, height: 1672 } : {}) };
  if (!src) {
    return (
      <div style={css(`width:100%; aspect-ratio:${proporcao === "auto" ? "3/4" : proporcao}; background:#FDF1F4; color:${COR}; display:flex; align-items:center; justify-content:center;`)}>
        <Svg size={34} sw={1.6}><path d="M4 11h16v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" /><path d="M3 7h18v4H3zM12 7v14" /></Svg>
      </div>
    );
  }
  if (proporcao === "auto") {
    return <img src={src} alt={alt} {...extra} style={css(`display:block; width:100%; height:auto; ${alturaMax ? `max-height:${alturaMax}; object-fit:contain;` : ""} background:${FUNDO_FOTO};`)} />;
  }
  return <img src={src} alt={alt} {...extra} style={css(`display:block; width:100%; height:auto; aspect-ratio:${proporcao}; object-fit:${cortar ? "cover" : "contain"}; ${cortar && flyer ? `object-position:${FOTO_POSICAO};` : ""} background:${FUNDO_FOTO};`)} />;
}

/** Rosa de fundo dos flyers: as sobras do "contain" somem na arte. */
const FUNDO_FOTO = "#F6D3DA";
