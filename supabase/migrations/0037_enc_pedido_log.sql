-- Encomendas: histórico do pedido (quem fez o quê e quando) — editar, excluir e mudar status no CRM.
-- O pedido excluído some de enc_pedido, mas fica aqui com o retrato completo (coluna `dados`).
-- Tudo passa pelo servidor do sistema (service role): RLS ligado e sem política.

create table if not exists public.enc_pedido_log (
  id           bigserial primary key,
  pedido_id    text not null,                 -- sem FK: o log sobrevive à exclusão do pedido
  contato_id   text,
  acao         text not null check (acao in ('editou', 'excluiu', 'status')),
  detalhe      text not null default '',      -- "alterou a data de 10/12 para 12/12; ..." / motivo da exclusão
  usuario_id   text,
  usuario_nome text not null default '',
  dados        jsonb,                         -- exclusão: o pedido como estava (itens, valores, loja, cliente)
  em           timestamptz not null default now()
);
create index if not exists enc_pedido_log_pedido_idx on public.enc_pedido_log (pedido_id);
create index if not exists enc_pedido_log_contato_idx on public.enc_pedido_log (contato_id);
create index if not exists enc_pedido_log_em_idx on public.enc_pedido_log (em desc);

alter table public.enc_pedido_log enable row level security;
