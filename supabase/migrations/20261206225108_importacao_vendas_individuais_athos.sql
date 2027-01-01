create table public.vendas_individuais_athos (
  numero_athos integer not null check (numero_athos between 1 and 18),
  usuario_id uuid not null references public.usuarios_pa(id) on delete restrict,
  loja_id bigint not null references public.lojas(id) on delete restrict,
  data date not null,
  vendas integer not null check (vendas >= 0),
  pecas integer not null check (pecas >= vendas),
  faturamento_centavos bigint not null check (faturamento_centavos >= 0),
  importado_por uuid not null default auth.uid() references public.perfis(id),
  atualizado_em timestamptz not null default now(),
  primary key (numero_athos, loja_id, data),
  check (vendas > 0 or (pecas=0 and faturamento_centavos=0))
);
create index vendas_individuais_athos_usuario_data_idx on public.vendas_individuais_athos(usuario_id,data);
create index vendas_individuais_athos_loja_idx on public.vendas_individuais_athos(loja_id);
create index vendas_individuais_athos_autor_idx on public.vendas_individuais_athos(importado_por);
alter table public.vendas_individuais_athos enable row level security;
revoke all on public.vendas_individuais_athos from public,anon,authenticated;
grant select,insert,update on public.vendas_individuais_athos to authenticated;
create policy athos_vendas_le on public.vendas_individuais_athos for select to authenticated using ((select private.usuario_admin()));
create policy athos_vendas_insere on public.vendas_individuais_athos for insert to authenticated with check ((select private.usuario_admin()) and importado_por=(select auth.uid()));
create policy athos_vendas_atualiza on public.vendas_individuais_athos for update to authenticated using ((select private.usuario_admin())) with check ((select private.usuario_admin()) and importado_por=(select auth.uid()));

create function private.validar_venda_individual_athos() returns trigger language plpgsql security invoker set search_path='' as $$
declare titular uuid; estado text;
begin
  if new.data > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'Data futura não permitida.' using errcode='23514';
  end if;
  if tg_op='UPDATE' and (new.usuario_id,new.numero_athos,new.loja_id,new.data) is distinct from (old.usuario_id,old.numero_athos,old.loja_id,old.data) then
    raise exception 'A identidade do lançamento não pode ser alterada.' using errcode='23514';
  end if;
  select usuario_id,status into titular,estado from public.vinculos_athos_consulta
  where numero_athos=new.numero_athos and competencia=date_trunc('month',new.data)::date;
  if titular is distinct from new.usuario_id or estado not in ('confirmado','evidencia_pa') then
    raise exception 'Confirme o vínculo mensal antes de importar.' using errcode='23514';
  end if;
  return new;
end; $$;
revoke all on function private.validar_venda_individual_athos() from public,anon,authenticated;
create trigger validar_venda_individual_athos before insert or update on public.vendas_individuais_athos
for each row execute function private.validar_venda_individual_athos();

create function public.salvar_demonstrativo_athos(p_numero integer,p_mes date,p_usuario uuid,p_loja bigint,p_linhas jsonb)
returns integer language plpgsql security invoker set search_path='' as $$
declare titular uuid; estado text; qtd integer; r record;
begin
  if not (select private.usuario_admin()) then raise exception 'Acesso restrito.' using errcode='42501'; end if;
  if p_numero is null or p_usuario is null or p_loja is null or p_mes is null or extract(day from p_mes)<>1
    or p_mes>date_trunc('month',now() at time zone 'America/Sao_Paulo')::date
    or jsonb_typeof(p_linhas) is distinct from 'array' then
    raise exception 'Confira código, loja, mês e vendedora.' using errcode='22023';
  end if;
  qtd:=jsonb_array_length(p_linhas);
  if qtd<1 or qtd>31 then raise exception 'Envie entre 1 e 31 linhas de um único mês.' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(812613,p_numero);
  select usuario_id,status into titular,estado from public.vinculos_athos_consulta where numero_athos=p_numero and competencia=p_mes;
  if estado='conflito' or (titular is not null and titular<>p_usuario) then
    raise exception 'Conflito de titularidade. Revise o vínculo mensal.' using errcode='23514';
  end if;
  if not exists(select 1 from public.perfis p join public.usuarios_pa u on u.id=p.id where u.id=p_usuario and u.tipo_usuario='vendedora' and p.aprovado_em is not null and u.numero_athos=p_numero) then
    raise exception 'Vendedora incompatível com o código.' using errcode='23514';
  end if;
  if estado is distinct from 'confirmado' then
    -- Preserva os vínculos históricos recuperados do PA; registra confirmação quando não há vínculo persistido.
    if not exists(select 1 from public.vinculos_athos_mensais where numero_athos=p_numero and competencia=p_mes) then
      insert into public.vinculos_athos_mensais(numero_athos,competencia,usuario_id,origem) values(p_numero,p_mes,p_usuario,'gestao');
    end if;
  end if;
  for r in select * from jsonb_to_recordset(p_linhas) as x(data date,vendas integer,pecas integer,faturamento_centavos bigint) loop
    if r.data is null or r.data<p_mes or r.data>=(p_mes+interval '1 month')::date or r.vendas is null or r.pecas is null or r.faturamento_centavos is null then
      raise exception 'Linha incompleta ou fora da competência.' using errcode='22023';
    end if;
  end loop;
  if (select count(distinct x->>'data') from jsonb_array_elements(p_linhas) x)<>qtd then
    raise exception 'Datas duplicadas no demonstrativo.' using errcode='22023';
  end if;
  insert into public.vendas_individuais_athos(numero_athos,usuario_id,loja_id,data,vendas,pecas,faturamento_centavos,importado_por)
  select p_numero,p_usuario,p_loja,x.data,x.vendas,x.pecas,x.faturamento_centavos,auth.uid()
  from jsonb_to_recordset(p_linhas) as x(data date,vendas integer,pecas integer,faturamento_centavos bigint)
  on conflict(numero_athos,loja_id,data) do update set vendas=excluded.vendas,pecas=excluded.pecas,faturamento_centavos=excluded.faturamento_centavos,importado_por=excluded.importado_por,atualizado_em=now()
  where public.vendas_individuais_athos.usuario_id=excluded.usuario_id;
  get diagnostics qtd=row_count;
  if qtd<>jsonb_array_length(p_linhas) then raise exception 'Conflito com importação anterior.' using errcode='23514'; end if;
  return qtd;
end; $$;
revoke all on function public.salvar_demonstrativo_athos(integer,date,uuid,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.salvar_demonstrativo_athos(integer,date,uuid,bigint,jsonb) to authenticated;
