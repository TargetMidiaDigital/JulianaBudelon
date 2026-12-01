-- Lista de Reposição: parte de cada produto × loja atendida pelo estoque da Fábrica.
-- A reposição só gera produção do que falta; o relatório usa esta coluna para não acusar
-- "falta de produção" no que saiu do estoque. Formato: { "<produtoId>": { "<loja>": qtd } }.
alter table public.pedido add column if not exists do_estoque jsonb;
