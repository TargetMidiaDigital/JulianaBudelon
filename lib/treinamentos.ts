import type { ScreenPage } from "./types";

/**
 * Treinamentos → Guias de processo. Conteúdo dos guias (como cada tela é usada no dia a dia).
 * Fica em dados, separado da tela, para atualizar o texto sem mexer em layout. Ao mudar uma
 * regra do sistema (status, quem valida, o que mexe no estoque), atualize o guia junto.
 */

/** Fluxograma em raias (estilo Miro): cada raia é quem faz; nós em colunas; setas entre nós. */
export type Raia = { id: string; rotulo: string; cor: string; linhas?: number };
export type No = { id: string; raia: string; col: number; linha?: number; texto: string; forma?: "inicio" | "fim" | "etapa" | "sistema" | "decisao" };
export type Seta = { de: string; para: string; rotulo?: string; tracejada?: boolean };
export type Diagrama = { tipo: "diagrama"; titulo?: string; raias: Raia[]; nos: No[]; setas: Seta[] };

export type Bloco =
  /** Vídeo narrado do processo (MP4 em public/treinamentos). Fica no topo do guia. */
  | { tipo: "video"; src: string; poster?: string; duracao?: string }
  | Diagrama
  | { tipo: "fluxo"; titulo?: string; itens: { rotulo: string; texto: string }[] }
  | { tipo: "passos"; titulo: string; itens: string[] }
  | { tipo: "status"; titulo: string; itens: { rotulo: string; cor: string; texto: string }[] }
  | { tipo: "lista"; titulo: string; itens: { rotulo: string; texto: string }[] }
  | { tipo: "dica"; texto: string }
  | { tipo: "atencao"; texto: string };

export type Guia = {
  id: string;
  setor: string; // agrupamento no índice
  titulo: string;
  resumo: string;
  page?: ScreenPage; // tela do sistema (botão "Abrir a tela" e filtro por acesso)
  quem?: string; // quem usa
  blocos: Bloco[];
};

export const SETORES_TREINAMENTO = ["Visão geral", "Produção", "Lojas", "Encomendas", "Marketing", "RH", "Administrativo"];

const COR = {
  verificar: "#9398A6", andamento: "#F76808", atrasada: "#E5484D", concluida: "#16A34A", validada: "#2563EB",
  aberta: "#9398A6", pago: "#0E8FB0", aberto: "#C98500", vencida: "#E5484D", breve: "#F76808",
};

const BASE: Guia[] = [
  // ───────────── Visão geral ─────────────
  {
    id: "fluxo-pedido",
    setor: "Visão geral",
    titulo: "Como um pedido percorre o sistema",
    resumo: "Da reposição até o produto na prateleira da loja: quem faz cada etapa e o que acontece no estoque.",
    page: "pedidos",
    quem: "Todos da operação",
    blocos: [
      {
        tipo: "fluxo",
        itens: [
          { rotulo: "Lista de Reposição", texto: "Gerente ou Administrador monta o pedido: quanto de cada produto vai para cada loja e a data de entrega." },
          { rotulo: "Produção", texto: "O sistema confere o estoque livre da Fábrica: o que ela já tem atende as lojas e só o que falta vira tarefa (uma por produto e loja). A fábrica produz e informa o que realmente fez." },
          { rotulo: "Expedição", texto: "Uma tarefa por loja: separar os produtos, imprimir o romaneio e enviar." },
          { rotulo: "Lojas", texto: "Cada loja confere o que chegou e informa o que recebeu." },
          { rotulo: "Estoque", texto: "Atualizado sozinho: a produção soma na Fábrica; o recebimento tira da Fábrica e coloca na loja." },
        ],
      },
      {
        tipo: "status",
        titulo: "Status da reposição",
        itens: [
          { rotulo: "Aberta", cor: COR.aberta, texto: "Criada, nenhuma tarefa começou ainda." },
          { rotulo: "Em andamento", cor: COR.andamento, texto: "Pelo menos uma tarefa (produção, expedição ou loja) saiu de “A verificar”." },
          { rotulo: "Concluída", cor: COR.concluida, texto: "Todas as tarefas de todos os setores foram concluídas." },
          { rotulo: "Validada", cor: COR.validada, texto: "Gerente ou Administrador conferiu o relatório e fechou a reposição." },
        ],
      },
      { tipo: "dica", texto: "O status da reposição muda sozinho conforme as tarefas andam. Ninguém precisa atualizar a reposição à mão — só validar no final." },
      { tipo: "atencao", texto: "Pedidos só para a Fábrica (sem loja) geram apenas tarefa de produção: não há expedição nem recebimento." },
      { tipo: "dica", texto: "Encomendas de clientes seguem outro caminho (sem reposição e sem expedição) — veja “Como uma encomenda percorre o sistema”." },
      { tipo: "dica", texto: "Quem tem permissão de edição em Produção, Expedição ou Lojas conclui qualquer tarefa da sua tela, mesmo as que estão no nome de quem criou a reposição." },
    ],
  },
  {
    id: "fluxo-encomenda",
    setor: "Visão geral",
    titulo: "Como uma encomenda percorre o sistema",
    resumo: "Do pedido do cliente pela página de encomendas até a retirada na loja: quem faz cada etapa e o que o sistema faz sozinho.",
    page: "encomendas-crm",
    quem: "Atendimento, Produção e Lojas",
    blocos: [
      {
        tipo: "fluxo",
        itens: [
          { rotulo: "Cliente", texto: "Monta o pedido na página de encomendas (um ou vários produtos), escolhe a loja, a data e o horário e paga por PIX." },
          { rotulo: "Encomendas", texto: "O pedido chega em “Verificar pagamento”. Quem atende confere o PIX e passa para “Confirmado com o cliente”." },
          { rotulo: "Produção", texto: "Recebe a tarefa da encomenda com todos os produtos e a observação de cada um. Ao começar, o pedido vai para “Em produção”." },
          { rotulo: "Loja", texto: "Recebe a encomenda da produção (Recebido → “Pronto para retirada”) e entrega ao cliente (Entregue → “Entregue”)." },
          { rotulo: "Cliente", texto: "Acompanha cada etapa pelo link do pedido, que vai na mensagem de confirmação." },
        ],
      },
      {
        tipo: "status",
        titulo: "Status do pedido (tela Encomendas)",
        itens: [
          { rotulo: "Verificar pagamento", cor: "#EAB308", texto: "Pedido feito; falta conferir o PIX." },
          { rotulo: "Confirmado com o cliente", cor: "#0EA5E9", texto: "PIX conferido. O sistema cria as tarefas da Produção e da loja." },
          { rotulo: "Em produção", cor: "#F97316", texto: "Automático: a Produção colocou a tarefa em “Em produção”." },
          { rotulo: "Pronto para retirada", cor: "#8B5CF6", texto: "Automático: a loja marcou “Chegou na loja” (Disponível na loja)." },
          { rotulo: "Entregue", cor: "#10B981", texto: "Automático: a loja marcou “Entregue”." },
        ],
      },
      { tipo: "dica", texto: "Só a confirmação do pagamento é feita à mão na tela Encomendas. Depois disso o pedido anda sozinho, conforme a Produção e a loja atualizam as tarefas delas." },
      { tipo: "dica", texto: "Pedido errado ou duplicado? Na tela Encomendas dá para editar (antes de confirmar o pagamento) ou excluir o pedido, com o motivo. Tudo fica no histórico: quem fez, o quê e quando." },
    ],
  },
  {
    id: "cadastro-lojas",
    setor: "Visão geral",
    titulo: "Lojas: o cadastro único",
    resumo: "Onde as lojas são cadastradas e como uma loja nova passa a aparecer na operação, nas vagas e nas encomendas.",
    page: "config",
    quem: "Administrador (os demais só consultam)",
    blocos: [
      { tipo: "lista", titulo: "Configurações → Lojas", itens: [
        { rotulo: "Um cadastro só", texto: "Nome, cidade, endereço e horário de funcionamento de cada loja ficam num lugar só, para todo o sistema." },
        { rotulo: "Operação", texto: "Ligada, a loja aparece na Lista de Reposição, na Produção, na Expedição, em Lojas, no Estoque, nos Indicadores e nos filtros." },
        { rotulo: "Vagas", texto: "Ligada, a loja aparece em RH → Vagas e na página “Trabalhe conosco”. O RH também pode pausar a loja na tela de Vagas." },
        { rotulo: "Retirada de encomendas", texto: "Ligada, o cliente pode escolher a loja para retirar a encomenda, com o endereço e o horário do cadastro." },
      ] },
      { tipo: "passos", titulo: "Abrir uma loja nova", itens: [
        "Em Configurações → Lojas, clique em “+ Nova loja”.",
        "Preencha nome, cidade e endereço.",
        "Deixe ligadas as chaves de onde a loja deve aparecer (Operação, Vagas, Retirada).",
        "Se quiser, informe o horário de funcionamento da loja. Com a retirada ligada, defina o horário de retirada dela em Encomendas → Autoatendimento → Configurações.",
        "Clique em “Criar loja”. Ela já aparece nas telas, conforme as chaves.",
      ] },
      { tipo: "dica", texto: "Use as setas ↑ ↓ para mudar a ordem das lojas: é a ordem das colunas no Estoque, na Lista de Reposição e nos filtros." },
      { tipo: "atencao", texto: "Loja com histórico (estoque, tarefas, encomendas, vagas ou candidatos) não é excluída: desligue as chaves. O link da página de vagas e o código da loja não mudam, para nada se perder." },
    ],
  },

  // ───────────── Produção ─────────────
  {
    id: "ordem-servico",
    setor: "Produção",
    titulo: "Lista de Reposição: abrir e acompanhar",
    resumo: "Como montar o pedido das lojas, o que o sistema gera automaticamente e como fechar a reposição com o relatório.",
    page: "pedidos",
    quem: "Administrador e Gerente (os demais só visualizam)",
    blocos: [
      { tipo: "video", src: "/treinamentos/ordem-de-servico.mp4", poster: "/treinamentos/ordem-de-servico.jpg", duracao: "3min04" },
      {
        tipo: "passos",
        titulo: "Criar uma reposição",
        itens: [
          "Em Produção → Lista de Reposição, clique em “+ Nova reposição”.",
          "O título já vem preenchido com a data (ex.: “Pedido 24/10/2026”); troque se quiser.",
          "Escolha a data de Entrega — é obrigatória e vira o prazo de todas as tarefas.",
          "Na tabela de produtos, digite a quantidade de cada produto para a Fábrica e para cada loja da operação. Use a busca para achar o produto.",
          "Confira o quadro “Necessidade real de produção”: para cada produto ele mostra o que vai para as lojas, o disponível na Fábrica, quanto sai do estoque e quanto vai para a produção.",
          "Confira o rodapé: ele mostra quantos produtos entram e quantas tarefas serão criadas (e quantas unidades saem do estoque).",
          "Clique em “Criar reposição”. As tarefas de Produção (só do que falta), Expedição e Lojas aparecem na hora nas listas de cada setor.",
        ],
      },
      {
        tipo: "lista",
        titulo: "Necessidade real de produção (estoque da Fábrica)",
        itens: [
          { rotulo: "Disponível na Fábrica", texto: "O estoque da Fábrica menos o que outras reposições em aberto ainda vão levar de lá. Assim o mesmo estoque não é contado duas vezes." },
          { rotulo: "Do estoque", texto: "O que o disponível atende das lojas. Isso não vira tarefa de produção: vai direto para a Expedição e para a loja." },
          { rotulo: "Produzir", texto: "O que falta para as lojas mais a parte pedida para a própria Fábrica (essa é sempre produzida, para repor o estoque)." },
          { rotulo: "✓ estoque suficiente", texto: "O estoque cobre tudo: o produto não gera nenhuma tarefa de produção." },
          { rotulo: "Histórico", texto: "A reposição registra quanto de cada produto saiu do estoque." },
        ],
      },
      {
        tipo: "lista",
        titulo: "O que a lista mostra",
        itens: [
          { rotulo: "Colunas Produção / Expedição / Lojas", texto: "Quantas tarefas de cada setor já foram concluídas (ex.: 3/5)." },
          { rotulo: "Colunas das lojas", texto: "Total pedido para cada loja." },
          { rotulo: "Botão ✓ na barra", texto: "Mostra ou esconde as reposições já validadas (ficam ocultas por padrão)." },
          { rotulo: "Ícone de link", texto: "Copia o link direto da reposição para mandar a alguém." },
        ],
      },
      {
        tipo: "passos",
        titulo: "Fechar a reposição",
        itens: [
          "Para acompanhar no meio do caminho, abra a reposição e clique em “Relatório” a qualquer momento: o traço (—) indica etapa ainda sem registro.",
          "Quando todas as tarefas forem concluídas, a reposição fica “Concluída” sozinha.",
          "Abra a reposição e clique em “Relatório”: ele compara o pedido com o produzido, o separado e o recebido, e destaca as diferenças. O que saiu do estoque aparece como “estoque” (ou “+N est.”) e não conta como falta de produção.",
          "Conferido, mude o status para “Validada”. Se precisar, imprima ou salve o relatório em PDF (A4).",
        ],
      },
      { tipo: "atencao", texto: "Excluir uma reposição apaga também todas as tarefas dela. Use só para pedido lançado por engano." },
      { tipo: "dica", texto: "No celular, o relatório abre dentro do app, com “← Voltar” e “Imprimir / PDF” no topo." },
    ],
  },
  {
    id: "tarefas-producao",
    setor: "Produção",
    titulo: "Produção: tarefas e conferência",
    resumo: "As tarefas que chegam para a fábrica (da reposição e das encomendas), como andar com elas e registrar o que foi produzido.",
    page: "listaview",
    quem: "Equipe de Produção",
    blocos: [
      { tipo: "lista", titulo: "Como a tarefa chega", itens: [
        { rotulo: "Da reposição", texto: "Uma tarefa por produto e loja, só com o que precisa ser produzido. Ex.: “Banoffinha - Centro: 10”. Se parte saiu do estoque da Fábrica, a descrição avisa. O prazo é a data de entrega da reposição." },
        { rotulo: "Das encomendas", texto: "Uma tarefa por pedido de cliente, criada quando o pagamento é confirmado na tela Encomendas. Ex.: “Encomenda - 2× Cheesecake Pistache + 2 itens - Maria - 20/12/2026”. A descrição lista todos os produtos, a observação de cada um, a loja e o horário de retirada (o prazo)." },
        { rotulo: "Filtro no topo", texto: "Todas / Lista de reposição / Encomendas mostra só as tarefas de cada origem." },
        { rotulo: "Filtrar → Loja", texto: "Marque uma ou várias lojas (ex.: Santa Mônica, Coqueiros e Areias) para ver só as tarefas delas. “Todas as lojas” limpa. Vale também em Expedição e Lojas." },
      ] },
      {
        tipo: "status",
        titulo: "Status da tarefa de produção",
        itens: [
          { rotulo: "A verificar", cor: COR.verificar, texto: "Chegou e ainda não começou." },
          { rotulo: "Em produção", cor: COR.andamento, texto: "Começou a ser feita. Use o botão › no cartão para avançar. Numa encomenda, o pedido na tela Encomendas também vai para “Em produção”." },
          { rotulo: "Atrasada", cor: COR.atrasada, texto: "Colocado pelo sistema quando o prazo passa sem a tarefa ser concluída. Ninguém escolhe à mão." },
          { rotulo: "Concluída", cor: COR.concluida, texto: "Feita e conferida (último status). O produzido soma no estoque da Fábrica. Some da visão padrão (botão ✓ mostra)." },
        ],
      },
      {
        tipo: "passos",
        titulo: "Concluir com a conferência",
        itens: [
          "Ao marcar “Concluída”, abre a conferência: para cada produto aparece o PEDIDO e um campo PRODUZIDO.",
          "Digite a quantidade que realmente foi feita (mesmo se for igual ao pedido). Todos os campos são obrigatórios.",
          "Confirme. O sistema soma o produzido no estoque da Fábrica e registra no histórico do produto e da tarefa.",
        ],
      },
      { tipo: "passos", titulo: "Relatório da produção", itens: [
        "Na tela Produção, clique em “Relatório”.",
        "Escolha o período pela data de entrega das reposições: Hoje, Próximos 7 dias, Este mês, Últimos 7 ou 30 dias, ou datas à escolha.",
        "Escolha as lojas (todas ou só as que marcar) e os produtos (todos ou um produto específico).",
        "Veja, por loja e produto, o pedido, o produzido, o separado e o recebido, com as divergências. “—” = etapa ainda sem registro; “*” = parte registrada.",
        "Clique em “Gerar PDF / Imprimir” para salvar ou imprimir (A4).",
      ] },
      { tipo: "dica", texto: "Use o Quadro (colunas por status) para enxergar o dia e a Lista para filtrar por responsável, prazo ou status." },
      { tipo: "dica", texto: "Quem tem permissão de edição na Produção conclui qualquer tarefa da tela, mesmo as que estão no nome de quem criou a reposição. Se o sistema recusar uma gravação, aparece um aviso com o motivo." },
      { tipo: "atencao", texto: "Encomenda não passa pela Expedição: a tarefa já diz para qual loja ela vai e o horário em que o cliente retira. Ela precisa estar pronta e na loja antes disso." },
      { tipo: "atencao", texto: "Reabrir uma tarefa concluída desfaz a entrada no estoque. Só reabra se a conferência estiver errada." },
    ],
  },
  {
    id: "tarefas-expedicao",
    setor: "Produção",
    titulo: "Expedição: separar e enviar",
    resumo: "Uma tarefa por loja em cada reposição: separar os produtos, imprimir o romaneio e registrar o que foi separado.",
    page: "expedicao",
    quem: "Equipe de Expedição",
    blocos: [
      { tipo: "lista", titulo: "Como a tarefa chega", itens: [
        { rotulo: "Uma tarefa por loja", texto: "Ex.: “Expedição - Centro - 24/10/2026”, com a lista de produtos e quantidades daquela loja." },
        { rotulo: "Fábrica não entra", texto: "O que fica na Fábrica não gera expedição." },
        { rotulo: "Inclui o que veio do estoque", texto: "A tarefa traz tudo o que a loja pediu — o produzido agora e o que já estava no estoque da Fábrica." },
      ] },
      {
        tipo: "status",
        titulo: "Status da tarefa de expedição",
        itens: [
          { rotulo: "A verificar", cor: COR.verificar, texto: "A separar." },
          { rotulo: "Atrasada", cor: COR.atrasada, texto: "Passou da data de entrega sem concluir (automático)." },
          { rotulo: "Concluída", cor: COR.concluida, texto: "Separado e enviado, com a conferência preenchida (último status; some da visão padrão)." },
        ],
      },
      {
        tipo: "passos",
        titulo: "Passo a passo",
        itens: [
          "Abra a tarefa da loja e clique em “Romaneio” para imprimir a lista (A4) que vai junto com a carga.",
          "Separe os produtos conferindo pelo romaneio.",
          "Marque “Concluída” e preencha o SEPARADO de cada produto na conferência.",
        ],
      },
      { tipo: "dica", texto: "A expedição não mexe no estoque: o produto só sai da Fábrica quando a loja confirma o recebimento." },
      { tipo: "dica", texto: "Qualquer pessoa com edição na Expedição conclui as tarefas da tela. No celular, o romaneio abre dentro do app com “← Voltar” e “Imprimir / PDF”." },
    ],
  },
  {
    id: "estoque",
    setor: "Produção",
    titulo: "Estoque: como está organizado",
    resumo: "Saldo de cada produto na Fábrica e em cada loja, o que movimenta os números e como tirar o relatório.",
    page: "estoque",
    quem: "Gestão (edita) · Produção, Expedição e Lojas (consultam)",
    blocos: [
      { tipo: "lista", titulo: "Organização", itens: [
        { rotulo: "Categorias", texto: "Os produtos ficam agrupados como na planilha de reposição: Frutas, Caseirinhos, Brownies, Copinhos, Bolos Gelados, Bolos de Potes, Congelados, Tortas Acrílico Fatia e Encomendas." },
        { rotulo: "Colunas por local", texto: "Fábrica e cada loja da operação (na ordem de Configurações → Lojas) — o saldo de cada um." },
        { rotulo: "Detalhe do produto", texto: "Clique no produto para ver o histórico de todas as movimentações (quem, quando e por quê)." },
      ] },
      { tipo: "fluxo", titulo: "O que muda os números", itens: [
        { rotulo: "Produção concluída", texto: "Soma o produzido na Fábrica." },
        { rotulo: "Recebimento concluído", texto: "Tira da Fábrica e coloca na loja que recebeu." },
        { rotulo: "Reposição nova", texto: "Não muda os números na hora, mas usa o estoque livre da Fábrica para decidir quanto produzir. O que sai do estoque só deixa a Fábrica no recebimento da loja." },
        { rotulo: "Encomenda", texto: "Só para produtos de encomenda ligados a um item do Estoque: a produção soma na Fábrica, o “Chegou na loja” (Disponível na loja) tira da Fábrica e coloca na loja, e o “Entregue” dá baixa na loja." },
        { rotulo: "Ajuste manual", texto: "Quem tem permissão de edição pode corrigir o número na célula; fica no histórico." },
      ] },
      { tipo: "passos", titulo: "Relatório de estoque", itens: [
        "Clique em “Relatório” no topo da tela.",
        "Escolha uma, várias ou todas as lojas.",
        "Imprima ou salve em PDF (A4). No celular, o relatório abre dentro do app: use “← Voltar” para sair.",
      ] },
      { tipo: "atencao", texto: "O estoque é dado real da operação. Corrija à mão só com contagem física feita — o ajuste vale na hora para todos." },
    ],
  },

  // ───────────── Lojas ─────────────
  {
    id: "unidades",
    setor: "Lojas",
    titulo: "Lojas: conferir o recebimento",
    resumo: "Cada loja confirma o que chegou da fábrica. É essa confirmação que transfere o estoque.",
    page: "unidades",
    quem: "Líder (Loja)",
    blocos: [
      { tipo: "lista", titulo: "Como a tarefa chega", itens: [
        { rotulo: "Uma tarefa por loja", texto: "Ex.: “Recebimento - Coqueiros - 24/10/2026”, com os produtos e quantidades enviados." },
      ] },
      { tipo: "passos", titulo: "Passo a passo", itens: [
        "Quando a carga chegar, confira os produtos com o romaneio que veio junto.",
        "Abra a tarefa da sua loja e marque “Concluída”.",
        "Na conferência, digite o RECEBIDO de cada produto — o que de fato chegou, mesmo que diferente do enviado.",
        "Confirme. O recebido sai do estoque da Fábrica e entra no estoque da sua loja.",
      ] },
      { tipo: "dica", texto: "Diferença entre separado e recebido aparece no relatório da reposição — por isso digite o número real, não o do romaneio." },
      { tipo: "dica", texto: "As encomendas de clientes ficam em outra tela, Lojas → Encomendas — veja o guia “Encomendas na loja: receber e entregar”." },
    ],
  },
  {
    id: "lojas-encomendas",
    setor: "Lojas",
    titulo: "Encomendas na loja: receber e entregar",
    resumo: "As encomendas de clientes que vão ser retiradas na sua loja: conferir quando chegam da produção e marcar a entrega ao cliente.",
    page: "lojas-encomendas",
    quem: "Líder (Loja)",
    blocos: [
      { tipo: "lista", titulo: "O que aparece na tela", itens: [
        { rotulo: "Quando aparece", texto: "Assim que o pagamento é confirmado na tela Encomendas. Antes disso a encomenda não chega à loja." },
        { rotulo: "Quadro", texto: "Kanban como o das tarefas da loja: colunas Aguardando, Disponível na loja e Entregue (e Atrasada, quando houver). Cada cartão começa pelo nome e telefone do cliente; depois a foto, os produtos, a retirada (dia, hora e loja) e o botão do próximo passo." },
        { rotulo: "Lista", texto: "A mesma informação em linhas, agrupadas pelos mesmos status: Cliente (nome e telefone), Encomenda (foto, produtos, nº e valor), Retirada, Status e o botão." },
        { rotulo: "Status", texto: "Aguardando (mostra a situação na produção: na fila, sendo feita, saindo para a loja), Disponível na loja e Entregue." },
        { rotulo: "Calendário", texto: "A mesma agenda Semana/Mês de Encomendas, com o nome do cliente em cada retirada (também em Próximos)." },
        { rotulo: "Busca, retirada e loja", texto: "Busca por cliente, telefone, produto ou nº. “Retirada” abre em Próximos 7 dias (com as atrasadas) e tem Hoje + atrasadas, Amanhã, Todas as datas ou um dia escolhido. “Todas as lojas” escolhe a loja." },
      ] },
      {
        tipo: "status",
        titulo: "Status da encomenda na loja",
        itens: [
          { rotulo: "Aguardando", cor: COR.verificar, texto: "Ainda não chegou da produção. A linha mostra a situação: na fila, sendo feita ou saindo para a loja." },
          { rotulo: "Disponível na loja", cor: COR.andamento, texto: "Chegou na loja e foi conferida. O cliente vê “Pronto para retirada”." },
          { rotulo: "Atrasada", cor: COR.atrasada, texto: "Passou do horário de retirada sem ser entregue (automático)." },
          { rotulo: "Entregue", cor: COR.concluida, texto: "O cliente retirou. A tela Encomendas fecha o pedido como “Entregue”." },
        ],
      },
      { tipo: "passos", titulo: "Passo a passo", itens: [
        "Quando a encomenda chegar da produção, confira os produtos e a observação de cada um.",
        "Clique em “Chegou na loja” na linha da encomenda: ela passa para “Disponível na loja”. Se pedir conferência, digite o RECEBIDO de cada produto.",
        "Na retirada, confira o nome do cliente e entregue.",
        "Clique em “Entregar ao cliente”: ela sai da lista e vai para Entregues.",
      ] },
      { tipo: "dica", texto: "Não precisa avisar ninguém: o “Disponível na loja” e o “Entregue” atualizam sozinhos a tela Encomendas e a página de acompanhamento do cliente." },
      { tipo: "atencao", texto: "Só marque “Chegou na loja” com a encomenda fisicamente na loja: nesse momento o cliente passa a ver que o pedido está pronto para retirada." },
    ],
  },

  // ───────────── Encomendas ─────────────
  {
    id: "encomendas-autoatendimento",
    setor: "Encomendas",
    titulo: "Autoatendimento: a página de encomendas",
    resumo: "O que o cliente vê ao encomendar, como cadastrar produtos e categorias e as regras de loja, data, horário e PIX.",
    page: "encomendas-autoatendimento",
    quem: "Gestão / Atendimento",
    blocos: [
      { tipo: "passos", titulo: "O caminho do cliente na página", itens: [
        "Escolhe uma categoria na vitrine e toca no produto (foto, descrição, porções e preço).",
        "Escolhe a quantidade, escreve uma observação se quiser (ex.: “Feliz aniversário, Ana”) e toca em “Adicionar ao pedido”.",
        "Vê a tela “Seu pedido”: os produtos escolhidos, a quantidade de cada um e o total. Pode tirar, mudar a quantidade ou tocar em “Adicionar mais produtos”.",
        "Escolhe a loja de retirada.",
        "Escolhe a data e o horário. Só aparecem horários que respeitam a antecedência dos produtos escolhidos e o funcionamento da loja.",
        "Informa nome e WhatsApp. Nessa tela aparece o resumo do pedido: todos os produtos, observações, loja, data e total.",
        "Paga por PIX (QR Code ou copia e cola), toca em “Já fiz o PIX” e recebe o link para acompanhar o pedido.",
      ] },
      { tipo: "lista", titulo: "Abas da tela", itens: [
        { rotulo: "Página de encomendas", texto: "O link para divulgar (botão Copiar) e uma prévia de como o cliente vê a página." },
        { rotulo: "Produtos", texto: "Categorias (nome, frase, foto de capa, ordem e mostrar/ocultar) e produtos (nome, foto, descrição, porções, peso, preço, antecedência em horas e produto no estoque)." },
        { rotulo: "Configurações", texto: "Vitrine, ordem das categorias, horário de retirada de cada unidade, entrega (taxa e horários), regras do pedido, PIX e WhatsApp de contato. Quais lojas aceitam retirada (e o endereço) vêm de Configurações → Lojas." },
      ] },
      { tipo: "lista", titulo: "Regras que valem para o pedido", itens: [
        { rotulo: "Antecedência mínima", texto: "Regra geral em Configurações (hoje 48 horas). Todo produto novo já vem com ela." },
        { rotulo: "Antecedência do produto (horas)", texto: "No cadastro do produto. Vem com as 48 h da regra geral; mude para o produto aceitar menos tempo (ex.: 24) ou pedir mais (ex.: 72). Num pedido com vários produtos vale o maior prazo." },
        { rotulo: "Máximo de cada produto", texto: "Quantas unidades de um mesmo produto o cliente pode pôr no pedido." },
        { rotulo: "Horário da loja", texto: "O horário de retirada de encomendas é por unidade, em Encomendas → Autoatendimento → Configurações, separado do horário de funcionamento da loja (Configurações → Lojas)." },
        { rotulo: "Produto no estoque", texto: "Ligando o produto a um item do Estoque, a produção soma na Fábrica, o “Chegou na loja” transfere e o “Entregue” dá baixa. “Não movimentar o estoque” deixa o estoque de fora." },
      ] },
      { tipo: "atencao", texto: "Sem chave PIX em Configurações → Pagamento e contato, a página não mostra o QR Code: avisa o cliente que a equipe vai mandar o PIX pelo WhatsApp." },
    ],
  },
  {
    id: "encomendas-crm",
    setor: "Encomendas",
    titulo: "Encomendas: do pagamento à entrega",
    resumo: "Conferir o PIX, confirmar o pedido com o cliente pelo WhatsApp e acompanhar a encomenda até a entrega.",
    page: "encomendas-crm",
    quem: "Atendimento / Gestão",
    blocos: [
      { tipo: "lista", titulo: "Como o pedido chega", itens: [
        { rotulo: "Pedido novo", texto: "Cai na aba “Verificar pagamento” com cliente, WhatsApp, produtos, data, horário, loja e total." },
        { rotulo: "Contato", texto: "O cliente entra em Encomendas e em Vendas (ou é atualizado, se o WhatsApp já existir) com o status “Venda”." },
        { rotulo: "Agenda", texto: "A retirada aparece na Agenda no dia e horário escolhidos, com a cor do status." },
      ] },
      { tipo: "passos", titulo: "Confirmar o pagamento", itens: [
        "Abra a aba “Verificar pagamento” e confira no banco se o PIX do valor do pedido entrou.",
        "Clique na seta › do cartão (“Passar para Confirmado com o cliente”).",
        "Abre a mensagem de confirmação pronta: produtos, observações, loja, data, horário, total e o link de acompanhamento.",
        "Clique em “Abrir WhatsApp” para enviar ao cliente, ou em “Só mudar o status” se já falou com ele.",
        "Pronto: as tarefas da Produção e da loja são criadas na hora.",
      ] },
      { tipo: "lista", titulo: "Depois da confirmação (sozinho)", itens: [
        { rotulo: "Em produção", texto: "Quando a Produção coloca a tarefa em “Em produção”." },
        { rotulo: "Pronto para retirada", texto: "Quando a loja marca “Chegou na loja” (Disponível na loja)." },
        { rotulo: "Entregue", texto: "Quando a loja marca “Entregue”." },
      ] },
      { tipo: "lista", titulo: "No cartão e no detalhe", itens: [
        { rotulo: "Botão do WhatsApp", texto: "Abre a conversa com o cliente já com a mensagem do pedido." },
        { rotulo: "Ícone de link", texto: "Copia o link de acompanhamento do pedido para mandar ao cliente." },
        { rotulo: "Clique no cartão", texto: "Abre o cliente com todos os pedidos dele. Cada pedido mostra o número, os itens, a loja, a data, o valor e o link de acompanhamento daquele pedido (Copiar / Abrir). “Detalhes” mostra preços, observações e o histórico." },
      ] },
      { tipo: "lista", titulo: "Editar ou excluir um pedido", itens: [
        { rotulo: "Onde", texto: "Abra o contato, clique no pedido e use “Editar pedido” ou “Excluir pedido”." },
        { rotulo: "Editar", texto: "Data, horário, loja, quantidades, observações, tirar um produto e (na entrega) a taxa. O total é recalculado. Só enquanto o pedido está em “Verificar pagamento”." },
        { rotulo: "Excluir", texto: "Administrador ou Gerente, com o motivo obrigatório (ex.: “cliente fez o pedido duas vezes”). Apaga junto as tarefas do pedido ainda não concluídas. Pedido “Entregue” não pode ser excluído." },
        { rotulo: "Excluir o contato", texto: "No fim do detalhe do cliente, “Excluir contato” (Administrador ou Gerente, com motivo) apaga o cliente e todos os pedidos dele. Cada pedido fica guardado no histórico." },
        { rotulo: "Histórico", texto: "Cada pedido mostra quem editou, o que mudou e quando; a mudança de status também entra. O pedido excluído fica no contato em “Pedidos excluídos”, com o motivo, quem excluiu e o horário." },
      ] },
      { tipo: "dica", texto: "O cliente acompanha tudo pelo link: Pedido recebido → Pagamento confirmado → Em produção → Pronto para retirada → Retirado. A página não mostra as observações do pedido nem o telefone da loja." },
      { tipo: "atencao", texto: "Só passe para “Confirmado com o cliente” com o PIX conferido: é isso que manda o pedido para a Produção." },
      { tipo: "dica", texto: "Depois de confirmado, o pedido não é mais editado (já gerou as tarefas). Se estiver errado, exclua com o motivo e registre de novo." },
    ],
  },
  {
    id: "encomendas-vendas",
    setor: "Encomendas",
    titulo: "Vendas: acompanhar as encomendas vendidas",
    resumo: "Todas as vendas em uma tabela: quem comprou, o quê, quanto, quando entrega e o faturamento do período.",
    page: "encomendas-contatos",
    quem: "Gestão / Atendimento",
    blocos: [
      { tipo: "lista", titulo: "A tabela (uma linha por venda)", itens: [
        { rotulo: "Data e status", texto: "Quando o pedido foi feito e em que etapa está (Verificar pagamento → Entregue)." },
        { rotulo: "Cliente e telefone", texto: "Nome, número do pedido e o botão do WhatsApp, que abre a conversa com uma mensagem sobre aquele pedido." },
        { rotulo: "Produtos e Qtd.", texto: "O resumo do que foi comprado e o total de unidades." },
        { rotulo: "Entrega", texto: "Data, horário e loja de retirada." },
        { rotulo: "Valor e Pedidos", texto: "O total da venda e quantos pedidos o cliente já fez." },
      ] },
      { tipo: "lista", titulo: "No topo", itens: [
        { rotulo: "Período", texto: "Tudo, Hoje, 7 dias, 30 dias ou Este mês (pela data do pedido)." },
        { rotulo: "Números", texto: "Faturamento e ticket médio (vendas com pagamento confirmado), produtos vendidos, a entregar e aguardando pagamento." },
        { rotulo: "Status", texto: "Filtra a tabela por etapa, com a contagem de cada uma." },
        { rotulo: "Busca", texto: "Por cliente, telefone, produto ou número do pedido." },
      ] },
      { tipo: "passos", titulo: "Ver tudo de um cliente", itens: [
        "Clique na venda.",
        "Abre o cliente já no pedido clicado, com os outros pedidos dele abaixo.",
        "Em cima: quantidade de pedidos, faturamento e ticket médio, produtos comprados e a próxima entrega.",
      ] },
      { tipo: "dica", texto: "Clique no título de uma coluna para ordenar (de novo inverte a ordem). No celular a tabela vira cartões." },
    ],
  },

  // ───────────── Marketing ─────────────
  {
    id: "marketing-linkbio",
    setor: "Marketing",
    titulo: "Link na Bio: a página dos links",
    resumo: "A página pública com os botões (Instagram, iFood, Encomendas), como editar o visual e acompanhar os cliques.",
    page: "marketing-linkbio",
    quem: "Administrador / Marketing",
    blocos: [
      { tipo: "lista", titulo: "Como funciona", itens: [
        { rotulo: "Página pública", texto: "O endereço /bio do sistema é o link para colocar na bio do Instagram. Mostra a foto, o nome, a frase e os botões." },
        { rotulo: "Botões", texto: "Cada botão leva a um lugar: Instagram, iFood, a página de Encomendas ou qualquer outro link." },
        { rotulo: "Cliques", texto: "Cada visita e cada clique é contado, com a origem (Instagram, Facebook, direto…) e o aparelho (celular ou computador)." },
      ] },
      { tipo: "lista", titulo: "Abas da tela", itens: [
        { rotulo: "Relatório", texto: "Visitas, cliques e taxa de clique no período, o gráfico por dia, os cliques de cada botão, de onde vieram e por qual aparelho." },
        { rotulo: "Configurações", texto: "Perfil (foto, capa, nome e frase), estilo e cores (temas prontos), os botões (criar, editar, ligar/desligar e ordenar) e o rastreamento (Pixel da Meta). A prévia do celular mostra como fica antes de salvar." },
      ] },
      { tipo: "passos", titulo: "Adicionar ou mudar um botão", itens: [
        "Em Marketing → Link na Bio, abra a aba Configurações.",
        "Em Botões, clique em “Novo botão” (ou no botão que quer mudar).",
        "Preencha o título, a frase de baixo e o link. Se quiser, coloque uma imagem.",
        "Salve. Use as setas para mudar a ordem e a chave para esconder um botão sem apagar.",
      ] },
      { tipo: "dica", texto: "Desligar um botão é melhor que apagar: ele some da página, mas os cliques dele continuam no relatório." },
    ],
  },

  // ───────────── RH ─────────────
  {
    id: "vagas",
    setor: "RH",
    titulo: "Vagas: criar e divulgar",
    resumo: "Cadastrar lojas e vagas, escrever a descrição e usar a página pública de candidatura (link na bio).",
    page: "recrutamento-vagas",
    quem: "Recursos Humanos",
    blocos: [
      { tipo: "passos", titulo: "Criar uma vaga", itens: [
        "Em RH → Vagas, escolha a loja. Lojas novas são cadastradas pelo Administrador em Configurações → Lojas.",
        "Clique em “+ Nova vaga” e informe o cargo (ex.: Auxiliar de Cozinha/Confeitaria).",
        "Preencha Descrição (rotina e responsabilidades), Requisitos (um por linha) e Diferenciais (um por linha).",
        "Deixe a vaga aberta para ela aparecer na página pública. Feche quando não estiver mais contratando.",
      ] },
      { tipo: "lista", titulo: "Por que a descrição é tão importante", itens: [
        { rotulo: "Para o candidato", texto: "Antes de enviar o currículo ele lê “Sobre a vaga”. Sem descrição, vai direto ao formulário sem saber o que faz o cargo." },
        { rotulo: "Para o Agente de IA", texto: "A nota de cada candidato (0 a 100, Ótimo/Bom/Ruim) é calculada comparando o currículo com a descrição, os requisitos e os diferenciais. Sem esse texto, a IA não tem base para avaliar." },
        { rotulo: "Aviso na tela", texto: "Vaga sem descrição aparece em laranja: “Sem descrição — o candidato vai direto ao formulário e a IA fica sem base”." },
      ] },
      { tipo: "lista", titulo: "Página pública", itens: [
        { rotulo: "Link na bio", texto: "/vagas mostra um botão por loja; cada loja lista as vagas abertas. Use “Copiar link” ou “Copiar link da loja”." },
        { rotulo: "Textos e Pixel", texto: "Título, subtítulo, rodapé, Instagram e Pixel do Facebook são editados no bloco “Página pública”." },
        { rotulo: "Candidatura", texto: "O candidato informa nome, WhatsApp e currículo. Entra no Banco de Talentos como “Novo”; se o WhatsApp já existir, atualiza o cadastro em vez de duplicar." },
      ] },
    ],
  },
  {
    id: "banco-talentos",
    setor: "RH",
    titulo: "Banco de Talentos: o Kanban do recrutamento",
    resumo: "Como os candidatos andam pelas colunas, do currículo recebido à contratação.",
    page: "recrutamento-talentos",
    quem: "Recursos Humanos",
    blocos: [
      {
        tipo: "status",
        titulo: "Colunas do quadro (na ordem do funil)",
        itens: [
          { rotulo: "Novo", cor: "#38BDF8", texto: "Acabou de se candidatar pela página pública (ou foi cadastrado à mão)." },
          { rotulo: "Banco de Talentos", cor: "#F8AE00", texto: "Perfil bom, mas sem vaga no momento — fica guardado para chamar depois." },
          { rotulo: "Qualificado", cor: "#16A34A", texto: "Passou na triagem; vale chamar para conversar." },
          { rotulo: "Reunião agendada", cor: "#3DB88B", texto: "Entrevista marcada." },
          { rotulo: "Em teste", cor: "#8B5CF6", texto: "Aprovado na entrevista; em período de teste antes da contratação." },
          { rotulo: "Contratado", cor: "#2563EB", texto: "Entrou na equipe." },
          { rotulo: "Desqualificado", cor: "#87909E", texto: "Não segue no processo. Fica oculto por padrão." },
          { rotulo: "Antigos", cor: "#78716C", texto: "Arquivo de candidatos antigos. Oculto por padrão." },
        ],
      },
      { tipo: "passos", titulo: "Triagem do dia a dia", itens: [
        "Abra a coluna Novo e clique no candidato.",
        "Leia o resumo e a nota da IA (Qualidade: Ótimo / Bom / Ruim). Abra o currículo anexado se precisar.",
        "Use o botão do WhatsApp: a conversa abre com a mensagem de primeiro contato já escrita com o nome e a vaga.",
        "Conforme o andamento, troque o Status no detalhe do candidato — o cartão muda de coluna.",
      ] },
      { tipo: "lista", titulo: "Filtros do topo", itens: [
        { rotulo: "Lojas", texto: "“Todas as lojas” ou uma loja só (com o número de candidatos de cada). “Sem loja” mostra quem foi cadastrado sem loja." },
        { rotulo: "Status / Vaga", texto: "Combina com o filtro de loja — ex.: só os candidatos de Coqueiros para Atendente." },
      ] },
      { tipo: "dica", texto: "Mudou a vaga do candidato? A análise antiga fica marcada como desatualizada — clique em “Reanalisar”." },
    ],
  },
  {
    id: "agente-ia",
    setor: "RH",
    titulo: "Agente IA: análise de currículo",
    resumo: "O que a IA faz com cada currículo e onde ajustar o comportamento dela.",
    page: "recrutamento-agente",
    quem: "Recursos Humanos / Administrador",
    blocos: [
      { tipo: "lista", titulo: "O que a IA entrega", itens: [
        { rotulo: "Resumo", texto: "3 a 5 frases sobre o candidato, experiências, formação, pontos fortes e alertas." },
        { rotulo: "Nota e classificação", texto: "0 a 100 e Ótimo / Bom / Ruim, comparando com a vaga, com justificativa e lacunas." },
        { rotulo: "Quando roda", texto: "Automaticamente na candidatura (se a ferramenta estiver ligada) ou no botão “Analisar com IA” do candidato." },
      ] },
      { tipo: "lista", titulo: "Abas da tela", itens: [
        { rotulo: "Prompt", texto: "As instruções que a IA segue. Pode ajustar o critério da empresa." },
        { rotulo: "LLM", texto: "Token do OpenRouter, modelo e leitor de PDF." },
        { rotulo: "Ferramentas", texto: "Liga/desliga a análise automática e escolhe os grupos de WhatsApp avisados a cada candidatura." },
      ] },
      { tipo: "atencao", texto: "A IA é apoio à triagem, não decisão final: sempre leia o currículo antes de desqualificar alguém." },
    ],
  },

  // ───────────── Administrativo ─────────────
  {
    id: "contas-cadastrar",
    setor: "Administrativo",
    titulo: "Contas a Pagar: cadastrar uma conta",
    resumo: "Lançar conta única ou parcelada, com empresa, plano de contas, forma de pagamento e comprovante.",
    page: "contas-pagar",
    quem: "Administrativo / Financeiro",
    blocos: [
      { tipo: "passos", titulo: "Nova conta", itens: [
        "Em Administrativo → Contas a Pagar, clique em “+ Nova conta”.",
        "Descrição: fornecedor + referência, em maiúsculas (ex.: “CELESC - FÁBRICA 09/2026”, “TORTELLI NF000024861”).",
        "Vencimento e Valor original (o valor do boleto, sem juros).",
        "Plano de contas e Empresa (CNPJ que paga). Se faltar, use “+ Novo plano de contas” / “+ Nova empresa” dentro da própria lista.",
        "Forma: Boleto, PIX, Débito automático, Cartão de crédito ou Transferência.",
        "Parcelas (mensais): informe o total. O sistema cria uma conta por mês, com “(PARCELA 1/6)”, “(PARCELA 2/6)”… no nome.",
        "Situação: “A pagar” para conta nova. Se já foi paga, escolha a situação de pago e informe valor e data do pagamento.",
        "Observação / código de barras: cole a linha digitável do boleto — vira o botão “copiar código” na lista.",
        "Anexe o boleto ou comprovante (PDF, JPG ou PNG até 20 MB) e clique em Salvar.",
      ] },
      { tipo: "dica", texto: "Na conta parcelada, o comprovante e o pagamento informados ficam só na 1ª parcela; as demais nascem “A pagar”." },
    ],
  },
  {
    id: "contas-status",
    setor: "Administrativo",
    titulo: "Contas a Pagar: pagar e alterar status",
    resumo: "Como dar baixa num pagamento, anexar o comprovante e ler os sinais da lista.",
    page: "contas-pagar",
    quem: "Administrativo / Financeiro",
    blocos: [
      {
        tipo: "status",
        titulo: "Situações",
        itens: [
          { rotulo: "A pagar", cor: COR.aberto, texto: "Em aberto. A lista mostra o prazo: “Vence hoje”, “Vence em 3d” ou “Vencida · 5d”." },
          { rotulo: "QR Code / PIX", cor: COR.aberto, texto: "Em aberto, a pagar por PIX." },
          { rotulo: "Pago", cor: COR.pago, texto: "Pago, ainda sem comprovante anexado." },
          { rotulo: "Pago c/ comprovante", cor: COR.pago, texto: "Pago e com comprovante no sistema." },
          { rotulo: "Pago no débito / no crédito", cor: COR.pago, texto: "Pago por débito automático ou cartão." },
        ],
      },
      { tipo: "passos", titulo: "Dar baixa num pagamento", itens: [
        "Na lista, clique na etiqueta de situação da conta e escolha a situação de pago — a data de hoje e o valor original entram sozinhos.",
        "Pagou com juros ou em outra data? Clique em Editar e ajuste “Valor pago (com juros)” e “Data de pagamento”.",
        "Clique no clipe para anexar o comprovante.",
      ] },
      { tipo: "lista", titulo: "Sinais da lista", itens: [
        { rotulo: "Bolinha vermelha no clipe", texto: "A conta não tem comprovante. Some quando você anexa." },
        { rotulo: "Borda vermelha na linha", texto: "Conta vencida e ainda não paga." },
        { rotulo: "“pago R$ …” em vermelho", texto: "Foi paga com valor acima do original (juros/multa)." },
        { rotulo: "Clipe com número", texto: "Quantos comprovantes há — clique para abrir ou anexar outro." },
      ] },
      { tipo: "lista", titulo: "Encontrar contas", itens: [
        { rotulo: "Mês", texto: "As setas ‹ › no topo trocam o mês de vencimento." },
        { rotulo: "Filtros", texto: "Busca (fornecedor, NF, código de barras), Todas / A pagar / Vencidas / Pagas, plano, empresas (várias), forma e intervalo de vencimento (“Hoje” mostra o que vence hoje)." },
        { rotulo: "Por plano de contas", texto: "O quadro à direita soma o filtro por plano; clique num plano para filtrar." },
      ] },
    ],
  },
  {
    id: "contas-dashboard",
    setor: "Administrativo",
    titulo: "Contas a Pagar: indicadores e dashboard",
    resumo: "O que cada número significa e como usar a visão do ano.",
    page: "contas-pagar",
    quem: "Administrativo / Gestão",
    blocos: [
      { tipo: "lista", titulo: "Cartões do topo (todas as contas, sem filtro)", itens: [
        { rotulo: "Vencidas", texto: "Soma do que passou do vencimento e não foi pago. Clique para ver a lista." },
        { rotulo: "Vencem amanhã", texto: "O que precisa ser pago no dia seguinte. Clique para ver a lista." },
        { rotulo: "Total em aberto", texto: "Tudo que ainda falta pagar, de qualquer mês." },
        { rotulo: "Pago no mês atual", texto: "Pagamentos com data de pagamento neste mês (com juros)." },
      ] },
      { tipo: "lista", titulo: "Resumo do filtro (aba Contas)", itens: [
        { rotulo: "Contas filtradas · Valor total · Pago · Em aberto", texto: "Mudam com os filtros — ex.: escolha uma empresa para ver quanto ela tem em aberto." },
      ] },
      { tipo: "lista", titulo: "Aba Dashboard (visão do ano)", itens: [
        { rotulo: "Total lançado / Pago / Em aberto / Vencido", texto: "Somas do ano escolhido, com o % já pago." },
        { rotulo: "Juros e multas pagos", texto: "Quanto foi pago acima do valor original — o custo de pagar atrasado." },
        { rotulo: "Despesas por mês", texto: "Barras por mês de vencimento: azul = pago, âmbar = em aberto." },
        { rotulo: "Maiores planos / Por empresa", texto: "Onde está o gasto, em ordem do maior." },
        { rotulo: "Vencidas há mais tempo / Próximos 30 dias", texto: "Prioridades: o que está atrasado e o que vem pela frente. Clique para abrir a conta." },
      ] },
      { tipo: "dica", texto: "Rotina sugerida: começar o dia pelos cartões Vencidas e Vencem amanhã, e no fim do mês conferir Juros e multas pagos." },
    ],
  },
];

// ───────────── Fluxogramas (um por guia; entram como 1º bloco e substituem a lista "fluxo") ─────────────
const R = {
  gestao: { id: "gestao", rotulo: "Gestão", cor: "#955C6B" },
  producao: { id: "producao", rotulo: "Produção", cor: "#A4466A" },
  expedicao: { id: "expedicao", rotulo: "Expedição", cor: "#0E8FB0" },
  loja: { id: "loja", rotulo: "Loja", cor: "#C98500" },
  sistema: { id: "sistema", rotulo: "Sistema", cor: "#5B6472" },
  setores: { id: "setores", rotulo: "Setores", cor: "#A4466A" },
  rh: { id: "rh", rotulo: "RH", cor: "#C2410C" },
  candidato: { id: "candidato", rotulo: "Candidato", cor: "#2563EB" },
  ia: { id: "ia", rotulo: "Agente IA", cor: "#7C3AED" },
  fin: { id: "fin", rotulo: "Financeiro", cor: "#1B7F4D" },
  cliente: { id: "cliente", rotulo: "Cliente", cor: "#2563EB" },
  atendimento: { id: "atendimento", rotulo: "Atendimento", cor: "#C2410C" },
};
const linhas = (r: Raia, n: number): Raia => ({ ...r, linhas: n });
const enc = (pares: [string, string, string?][]): Seta[] => pares.map(([de, para, rotulo]) => ({ de, para, rotulo }));

const DIAGRAMAS: Record<string, Diagrama> = {
  "fluxo-pedido": {
    tipo: "diagrama", titulo: "O caminho do pedido",
    raias: [R.gestao, R.producao, R.expedicao, R.loja, R.sistema],
    nos: [
      { id: "a", raia: "gestao", col: 0, forma: "inicio", texto: "Cria a reposição" },
      { id: "b", raia: "sistema", col: 1, forma: "sistema", texto: "Desconta o estoque da Fábrica e gera as tarefas" },
      { id: "c", raia: "producao", col: 2, texto: "Produz e informa o PRODUZIDO" },
      { id: "d", raia: "sistema", col: 3, forma: "sistema", texto: "Soma no estoque da Fábrica" },
      { id: "e", raia: "expedicao", col: 4, texto: "Separa, imprime o romaneio e envia" },
      { id: "f", raia: "loja", col: 5, texto: "Confere e informa o RECEBIDO" },
      { id: "g", raia: "sistema", col: 6, forma: "sistema", texto: "Tira da Fábrica e coloca na loja" },
      { id: "h", raia: "gestao", col: 7, texto: "Confere o relatório da reposição" },
      { id: "i", raia: "gestao", col: 8, forma: "fim", texto: "Valida a reposição" },
    ],
    setas: enc([["a", "b"], ["b", "c"], ["c", "d"], ["d", "e"], ["e", "f"], ["f", "g"], ["g", "h"], ["h", "i"]]),
  },
  "fluxo-encomenda": {
    tipo: "diagrama", titulo: "O caminho da encomenda",
    raias: [R.cliente, R.atendimento, R.producao, R.loja, R.sistema],
    nos: [
      { id: "a", raia: "cliente", col: 0, forma: "inicio", texto: "Monta o pedido e paga o PIX" },
      { id: "b", raia: "atendimento", col: 1, texto: "Confere o PIX e confirma no WhatsApp" },
      { id: "c", raia: "sistema", col: 2, forma: "sistema", texto: "Cria as tarefas da Produção e da loja" },
      { id: "d", raia: "producao", col: 3, texto: "Produz e leva para a loja" },
      { id: "e", raia: "loja", col: 4, texto: "Marca Recebido" },
      { id: "f", raia: "cliente", col: 5, texto: "Retira na loja" },
      { id: "g", raia: "loja", col: 6, texto: "Marca Entregue" },
      { id: "h", raia: "sistema", col: 7, forma: "fim", texto: "Encomendas e link do cliente: Entregue" },
    ],
    setas: enc([["a", "b"], ["b", "c"], ["c", "d"], ["d", "e"], ["e", "f"], ["f", "g"], ["g", "h"]]),
  },
  "lojas-encomendas": {
    tipo: "diagrama",
    raias: [R.sistema, R.loja, R.cliente],
    nos: [
      { id: "a", raia: "sistema", col: 0, forma: "inicio", texto: "Pagamento confirmado: encomenda aparece na loja" },
      { id: "b", raia: "loja", col: 1, texto: "Encomenda chega da produção" },
      { id: "c", raia: "loja", col: 2, texto: "Confere e marca Recebido" },
      { id: "d", raia: "sistema", col: 3, forma: "sistema", texto: "Encomendas: Pronto para retirada" },
      { id: "e", raia: "cliente", col: 4, texto: "Vem retirar no horário" },
      { id: "f", raia: "loja", col: 5, texto: "Entrega e marca Entregue" },
      { id: "g", raia: "sistema", col: 6, forma: "fim", texto: "Encomendas: Entregue" },
    ],
    setas: enc([["a", "b"], ["b", "c"], ["c", "d"], ["d", "e"], ["e", "f"], ["f", "g"]]),
  },
  "encomendas-autoatendimento": {
    tipo: "diagrama", titulo: "O caminho do cliente",
    raias: [linhas(R.cliente, 2), R.sistema],
    nos: [
      { id: "a", raia: "cliente", col: 0, forma: "inicio", texto: "Escolhe o produto" },
      { id: "b", raia: "cliente", col: 1, texto: "Quantidade e observação" },
      { id: "c", raia: "cliente", col: 2, texto: "Seu pedido (total)" },
      { id: "d", raia: "cliente", col: 3, forma: "decisao", texto: "Quer mais alguma coisa?" },
      { id: "e", raia: "cliente", col: 4, texto: "Loja, data e horário" },
      { id: "f", raia: "cliente", col: 5, texto: "Nome e WhatsApp + resumo" },
      { id: "g", raia: "cliente", col: 6, texto: "Paga o PIX" },
      { id: "h", raia: "sistema", col: 7, forma: "fim", texto: "Encomendas: Verificar pagamento" },
    ],
    setas: [...enc([["a", "b"], ["b", "c"], ["c", "d"], ["d", "e", "Não"], ["e", "f"], ["f", "g"], ["g", "h"]]), { de: "d", para: "a", rotulo: "Sim", tracejada: true }],
  },
  "encomendas-crm": {
    tipo: "diagrama",
    raias: [linhas(R.atendimento, 2), R.sistema],
    nos: [
      { id: "a", raia: "atendimento", col: 0, forma: "inicio", texto: "Pedido em Verificar pagamento" },
      { id: "b", raia: "atendimento", col: 1, forma: "decisao", texto: "O PIX entrou?" },
      { id: "c", raia: "atendimento", col: 2, texto: "› Confirmado com o cliente" },
      { id: "x", raia: "atendimento", col: 2, linha: 1, texto: "Fala com o cliente pelo WhatsApp" },
      { id: "d", raia: "atendimento", col: 3, texto: "Envia a confirmação no WhatsApp" },
      { id: "e", raia: "sistema", col: 4, forma: "sistema", texto: "Cria as tarefas da Produção e da loja" },
      { id: "f", raia: "sistema", col: 5, forma: "sistema", texto: "Em produção → Pronto → Entregue (sozinho)" },
    ],
    setas: [...enc([["a", "b"], ["b", "c", "Sim"], ["b", "x", "Não"], ["c", "d"], ["d", "e"], ["e", "f"]]), { de: "x", para: "b", rotulo: "pagou", tracejada: true }],
  },
  "ordem-servico": {
    tipo: "diagrama",
    raias: [R.gestao, R.sistema, R.setores],
    nos: [
      { id: "a", raia: "gestao", col: 0, forma: "inicio", texto: "+ Nova reposição" },
      { id: "b", raia: "gestao", col: 1, texto: "Entrega + quantidade por produto e loja" },
      { id: "c", raia: "sistema", col: 2, forma: "sistema", texto: "Usa o estoque livre e cria Produção (só o que falta), Expedição e Lojas" },
      { id: "d", raia: "setores", col: 3, texto: "Setores trabalham nas tarefas" },
      { id: "e", raia: "sistema", col: 4, forma: "sistema", texto: "Reposição vai para Em andamento → Concluída" },
      { id: "f", raia: "gestao", col: 5, texto: "Abre o Relatório" },
      { id: "g", raia: "gestao", col: 6, forma: "decisao", texto: "Pedido bate com o realizado?" },
      { id: "h", raia: "gestao", col: 7, forma: "fim", texto: "Validada" },
      { id: "i", raia: "setores", col: 7, texto: "Setor revisa a conferência" },
    ],
    setas: [...enc([["a", "b"], ["b", "c"], ["c", "d"], ["d", "e"], ["e", "f"], ["f", "g"], ["g", "h", "Sim"], ["g", "i", "Não"]]), { de: "i", para: "f", rotulo: "corrigido", tracejada: true }],
  },
  "tarefas-producao": {
    tipo: "diagrama",
    raias: [R.sistema, R.producao, R.gestao],
    nos: [
      { id: "a", raia: "sistema", col: 0, forma: "inicio", texto: "Tarefa chega: produto × loja (só o que falta)" },
      { id: "b", raia: "producao", col: 1, texto: "A verificar" },
      { id: "c", raia: "producao", col: 2, texto: "› Em produção" },
      { id: "x", raia: "sistema", col: 2, forma: "sistema", texto: "Prazo passou: vira Atrasada" },
      { id: "d", raia: "producao", col: 3, texto: "Marca Concluída" },
      { id: "e", raia: "producao", col: 4, texto: "Informa o PRODUZIDO de cada produto" },
      { id: "f", raia: "sistema", col: 5, forma: "sistema", texto: "Soma na Fábrica + histórico" },
      { id: "g", raia: "gestao", col: 6, forma: "fim", texto: "Gestão valida" },
    ],
    setas: [...enc([["a", "b"], ["b", "c"], ["c", "d"], ["d", "e"], ["e", "f"], ["f", "g"]]), { de: "c", para: "x", rotulo: "se atrasar", tracejada: true }],
  },
  "tarefas-expedicao": {
    tipo: "diagrama",
    raias: [R.sistema, R.expedicao, R.loja],
    nos: [
      { id: "a", raia: "sistema", col: 0, forma: "inicio", texto: "Uma tarefa por loja (Fábrica não entra)" },
      { id: "b", raia: "expedicao", col: 1, texto: "Abre a tarefa e imprime o Romaneio" },
      { id: "c", raia: "expedicao", col: 2, texto: "Separa conferindo o romaneio" },
      { id: "d", raia: "expedicao", col: 3, texto: "Envia a carga com o romaneio" },
      { id: "e", raia: "expedicao", col: 4, texto: "Concluída + informa o SEPARADO" },
      { id: "g", raia: "sistema", col: 5, forma: "sistema", texto: "Estoque ainda não muda" },
      { id: "f", raia: "loja", col: 5, forma: "fim", texto: "Loja confere no recebimento" },
    ],
    setas: [...enc([["a", "b"], ["b", "c"], ["c", "d"], ["d", "e"], ["e", "f"]]), { de: "e", para: "g", tracejada: true }],
  },
  unidades: {
    tipo: "diagrama",
    raias: [linhas(R.loja, 2), R.sistema, R.gestao],
    nos: [
      { id: "a", raia: "loja", col: 0, forma: "inicio", texto: "Carga chega com o romaneio" },
      { id: "b", raia: "loja", col: 1, texto: "Confere os produtos" },
      { id: "c", raia: "loja", col: 2, forma: "decisao", texto: "Chegou tudo certo?" },
      { id: "d", raia: "loja", col: 3, texto: "RECEBIDO = o que foi enviado" },
      { id: "e", raia: "loja", col: 3, linha: 1, texto: "RECEBIDO = o que chegou de fato" },
      { id: "f", raia: "loja", col: 4, texto: "Marca Concluída" },
      { id: "g", raia: "sistema", col: 5, forma: "sistema", texto: "Sai da Fábrica, entra na loja" },
      { id: "h", raia: "gestao", col: 6, forma: "fim", texto: "Diferenças no relatório da reposição" },
    ],
    setas: enc([["a", "b"], ["b", "c"], ["c", "d", "Sim"], ["c", "e", "Não"], ["d", "f"], ["e", "f"], ["f", "g"], ["g", "h"]]),
  },
  estoque: {
    tipo: "diagrama", titulo: "O que muda os números",
    raias: [R.producao, R.loja, R.gestao],
    nos: [
      { id: "a", raia: "producao", col: 0, forma: "inicio", texto: "Produção concluída" },
      { id: "d", raia: "producao", col: 1, forma: "sistema", texto: "+ Fábrica (produzido)" },
      { id: "b", raia: "loja", col: 0, forma: "inicio", texto: "Recebimento concluído" },
      { id: "e", raia: "loja", col: 1, forma: "sistema", texto: "− Fábrica / + loja (recebido)" },
      { id: "c", raia: "gestao", col: 0, forma: "inicio", texto: "Contagem física" },
      { id: "f", raia: "gestao", col: 1, texto: "Corrige o número na célula" },
      { id: "g", raia: "loja", col: 2, forma: "sistema", texto: "Novo saldo + histórico do produto" },
      { id: "h", raia: "gestao", col: 3, forma: "fim", texto: "Relatório por loja (A4/PDF)" },
    ],
    setas: enc([["a", "d"], ["b", "e"], ["c", "f"], ["d", "g"], ["e", "g"], ["f", "g"], ["g", "h"]]),
  },
  vagas: {
    tipo: "diagrama",
    raias: [R.rh, R.candidato, linhas(R.sistema, 2), R.ia],
    nos: [
      { id: "a", raia: "rh", col: 0, forma: "inicio", texto: "Nova vaga na loja" },
      { id: "b", raia: "rh", col: 1, texto: "Escreve descrição, requisitos e diferenciais" },
      { id: "c", raia: "rh", col: 2, texto: "Vaga aberta + link na bio" },
      { id: "d", raia: "candidato", col: 3, texto: "Lê “Sobre a vaga” e envia o currículo" },
      { id: "e", raia: "sistema", col: 4, forma: "decisao", texto: "WhatsApp já cadastrado?" },
      { id: "f", raia: "sistema", col: 5, forma: "sistema", texto: "Atualiza o cadastro (recandidatura)" },
      { id: "g", raia: "sistema", col: 5, linha: 1, forma: "sistema", texto: "Entra como Novo no Banco de Talentos" },
      { id: "h", raia: "ia", col: 6, forma: "sistema", texto: "Compara currículo × vaga e dá a nota" },
      { id: "i", raia: "rh", col: 7, forma: "fim", texto: "Triagem no Banco de Talentos" },
    ],
    setas: enc([["a", "b"], ["b", "c"], ["c", "d"], ["d", "e"], ["e", "f", "Sim"], ["e", "g", "Não"], ["f", "h"], ["g", "h"], ["h", "i"]]),
  },
  "banco-talentos": {
    tipo: "diagrama",
    raias: [linhas(R.rh, 3)],
    nos: [
      { id: "a", raia: "rh", col: 0, linha: 1, forma: "inicio", texto: "Novo" },
      { id: "b", raia: "rh", col: 1, linha: 1, texto: "Lê o resumo e a nota da IA" },
      { id: "c", raia: "rh", col: 2, linha: 1, forma: "decisao", texto: "O perfil serve?" },
      { id: "d", raia: "rh", col: 3, linha: 0, texto: "Qualificado" },
      { id: "e", raia: "rh", col: 3, linha: 1, texto: "Banco de Talentos (sem vaga agora)" },
      { id: "f", raia: "rh", col: 3, linha: 2, forma: "fim", texto: "Desqualificado" },
      { id: "g", raia: "rh", col: 4, linha: 0, texto: "WhatsApp com mensagem pronta" },
      { id: "h", raia: "rh", col: 5, linha: 0, texto: "Reunião agendada" },
      { id: "l", raia: "rh", col: 6, linha: 0, texto: "Em teste" },
      { id: "i", raia: "rh", col: 7, linha: 0, forma: "decisao", texto: "Aprovado?" },
      { id: "j", raia: "rh", col: 8, linha: 0, forma: "fim", texto: "Contratado" },
      { id: "k", raia: "rh", col: 8, linha: 1, forma: "fim", texto: "Desqualificado" },
    ],
    setas: [...enc([["a", "b"], ["b", "c"], ["c", "d", "Sim"], ["c", "e", "Depois"], ["c", "f", "Não"], ["d", "g"], ["g", "h"], ["h", "l"], ["l", "i"], ["i", "j", "Sim"], ["i", "k", "Não"]]), { de: "e", para: "d", rotulo: "abriu vaga", tracejada: true }],
  },
  "agente-ia": {
    tipo: "diagrama",
    raias: [R.candidato, R.sistema, R.rh, R.ia],
    nos: [
      { id: "a", raia: "candidato", col: 0, forma: "inicio", texto: "Envia o currículo" },
      { id: "b", raia: "sistema", col: 1, forma: "decisao", texto: "Análise automática ligada?" },
      { id: "d", raia: "rh", col: 2, texto: "Clica “Analisar com IA” no candidato" },
      { id: "c", raia: "ia", col: 3, forma: "sistema", texto: "Lê o currículo (PDF ou foto)" },
      { id: "e", raia: "ia", col: 4, forma: "sistema", texto: "Compara com descrição, requisitos e diferenciais" },
      { id: "f", raia: "ia", col: 5, forma: "sistema", texto: "Resumo + nota 0–100 + Ótimo/Bom/Ruim" },
      { id: "g", raia: "rh", col: 6, forma: "fim", texto: "RH decide a próxima etapa" },
    ],
    setas: enc([["a", "b"], ["b", "c", "Sim"], ["b", "d", "Não"], ["d", "c"], ["c", "e"], ["e", "f"], ["f", "g"]]),
  },
  "contas-cadastrar": {
    tipo: "diagrama",
    raias: [linhas(R.fin, 2), linhas(R.sistema, 2)],
    nos: [
      { id: "a", raia: "fin", col: 0, forma: "inicio", texto: "+ Nova conta" },
      { id: "b", raia: "fin", col: 1, texto: "Descrição, vencimento e valor" },
      { id: "c", raia: "fin", col: 2, texto: "Plano, empresa e forma" },
      { id: "d", raia: "fin", col: 3, forma: "decisao", texto: "Já está paga?" },
      { id: "e", raia: "fin", col: 4, texto: "Situação de pago + valor, data e comprovante" },
      { id: "f", raia: "fin", col: 4, linha: 1, texto: "Fica “A pagar” (anexe o boleto)" },
      { id: "g", raia: "fin", col: 5, forma: "decisao", texto: "Mais de 1 parcela?" },
      { id: "h", raia: "sistema", col: 6, forma: "sistema", texto: "Cria 1 conta por mês (PARCELA x/N)" },
      { id: "i", raia: "sistema", col: 6, linha: 1, forma: "sistema", texto: "Cria 1 conta" },
      { id: "j", raia: "sistema", col: 7, forma: "fim", texto: "Aparece na lista e nos cartões" },
    ],
    setas: enc([["a", "b"], ["b", "c"], ["c", "d"], ["d", "e", "Sim"], ["d", "f", "Não"], ["e", "g"], ["f", "g"], ["g", "h", "Sim"], ["g", "i", "Não"], ["h", "j"], ["i", "j"]]),
  },
  "contas-status": {
    tipo: "diagrama",
    raias: [linhas(R.sistema, 2), linhas(R.fin, 2)],
    nos: [
      { id: "a", raia: "sistema", col: 0, forma: "inicio", texto: "Conta “A pagar”" },
      { id: "b", raia: "sistema", col: 1, forma: "decisao", texto: "Passou do vencimento?" },
      { id: "c", raia: "sistema", col: 2, forma: "sistema", texto: "Vencida · Nd (borda vermelha)" },
      { id: "d", raia: "sistema", col: 2, linha: 1, forma: "sistema", texto: "Vence hoje / em Nd" },
      { id: "e", raia: "fin", col: 3, texto: "Paga o boleto ou PIX" },
      { id: "f", raia: "fin", col: 4, texto: "Troca a situação na etiqueta" },
      { id: "g", raia: "fin", col: 5, forma: "decisao", texto: "Juros ou outra data?" },
      { id: "h", raia: "fin", col: 6, linha: 1, texto: "Editar: valor pago e data" },
      { id: "i", raia: "fin", col: 7, texto: "Anexa o comprovante no clipe" },
      { id: "j", raia: "sistema", col: 8, forma: "fim", texto: "Bolinha vermelha some" },
    ],
    setas: enc([["a", "b"], ["b", "c", "Sim"], ["b", "d", "Não"], ["c", "e"], ["d", "e"], ["e", "f"], ["f", "g"], ["g", "h", "Sim"], ["g", "i", "Não"], ["h", "i"], ["i", "j"]]),
  },
  "contas-dashboard": {
    tipo: "diagrama", titulo: "Rotina sugerida",
    raias: [linhas(R.fin, 2)],
    nos: [
      { id: "a", raia: "fin", col: 0, forma: "inicio", texto: "Abre Contas a Pagar" },
      { id: "b", raia: "fin", col: 1, texto: "Olha Vencidas e Vencem amanhã" },
      { id: "c", raia: "fin", col: 2, forma: "decisao", texto: "Tem conta vencida?" },
      { id: "d", raia: "fin", col: 3, texto: "Clica no cartão e paga primeiro" },
      { id: "e", raia: "fin", col: 3, linha: 1, texto: "Confere o mês na lista" },
      { id: "f", raia: "fin", col: 4, texto: "Fim do mês: aba Dashboard" },
      { id: "g", raia: "fin", col: 5, forma: "fim", texto: "Juros pagos e maiores gastos" },
    ],
    setas: enc([["a", "b"], ["b", "c"], ["c", "d", "Sim"], ["c", "e", "Não"], ["d", "f"], ["e", "f"], ["f", "g"]]),
  },
};

/** Guias com o fluxograma na frente (no lugar da lista "fluxo", quando houver). */
export const GUIAS: Guia[] = BASE.map((g) => {
  const d = DIAGRAMAS[g.id];
  if (!d) return g;
  // Ordem: vídeo (se houver) → fluxograma → o resto do guia.
  const videos = g.blocos.filter((b) => b.tipo === "video");
  return { ...g, blocos: [...videos, d, ...g.blocos.filter((b) => b.tipo !== "fluxo" && b.tipo !== "video")] };
});
