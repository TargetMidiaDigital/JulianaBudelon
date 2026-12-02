-- Encomendas: novo status "Pagamento confirmado", entre "Verificar pagamento" e "Confirmado com o cliente".
-- As tarefas da Produção e da loja continuam nascendo em "Confirmado com o cliente". Só amplia a lista.
alter table public.enc_pedido drop constraint if exists enc_pedido_status_check;
alter table public.enc_pedido add constraint enc_pedido_status_check
  check (status in ('Verificar pagamento', 'Pagamento confirmado', 'Confirmado com o cliente', 'Em produção', 'Pronto para retirada', 'Entregue'));
