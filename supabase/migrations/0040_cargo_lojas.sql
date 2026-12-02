-- Acessos por cargo: restringir o cargo a algumas lojas (ex.: "Loja Pagani" só vê as tarefas e
-- encomendas da Pagani). Vazio/nulo = todas as lojas. Só acrescenta a coluna.
alter table public.cargo_permissao add column if not exists lojas text[];
