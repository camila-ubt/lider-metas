-- Identidade Atos por competência mensal, sem modificar os lançamentos do PA.
alter table public.usuarios_pa
  add column if not exists athos_liberado_a_partir date,
  add constraint usuarios_pa_athos_liberacao_mes_check check (
    athos_liberado_a_partir is null or (
      numero_athos is not null and not ativo
      and extract(day from athos_liberado_a_partir) = 1
    )
  );

create table public.vinculos_athos_mensais (
  numero_athos integer not null check (numero_athos between 1 and 18),
  competencia date not null check (extract(day from competencia) = 1),
  usuario_id uuid not null references public.usuarios_pa(id) on delete restrict,
  origem text not null default 'gestao' check (origem in ('pa','gestao')),
  criado_em timestamptz not null default now(),
  primary key (numero_athos, competencia)
);
create index vinculos_athos_mensais_usuario_idx on public.vinculos_athos_mensais(usuario_id, competencia);
alter table public.vinculos_athos_mensais enable row level security;
revoke all on public.vinculos_athos_mensais from public, anon, authenticated;
grant select, insert on public.vinculos_athos_mensais to authenticated;
create policy vinculos_athos_gestao_le on public.vinculos_athos_mensais
  for select to authenticated using ((select private.usuario_admin()));
create policy vinculos_athos_gestao_insere on public.vinculos_athos_mensais
  for insert to authenticated with check ((select private.usuario_admin()) and origem = 'gestao');

-- Evidência histórica: somente meses com lançamentos reais do PA.
insert into public.vinculos_athos_mensais(numero_athos, competencia, usuario_id, origem)
select distinct u.numero_athos, date_trunc('month', d.data)::date, u.id, 'pa'
from public.usuarios_pa u
join public.dias_pa d on d.usuario_id=u.id
join public.lancamentos_pa l on l.dia_id=d.id
where u.tipo_usuario='vendedora' and u.numero_athos between 1 and 18
  and d.situacao='trabalhado';

-- Reserva exclusiva para cadastros ativos E pendentes.
create unique index usuarios_pa_athos_reserva_unique
  on public.usuarios_pa(numero_athos)
  where numero_athos is not null and athos_liberado_a_partir is null;

create or replace function private.validar_reserva_athos()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  mes_atual date := date_trunc('month', now() at time zone 'America/Sao_Paulo')::date;
  ultimo_mes date;
begin
  if tg_op = 'UPDATE' then
    if old.numero_athos is not null and new.numero_athos is distinct from old.numero_athos then
      raise exception 'O número Atos histórico não pode ser alterado diretamente.' using errcode='23514';
    end if;
  end if;
  if new.numero_athos is null then
    return new;
  end if;
  if new.numero_athos not between 1 and 18 then
    raise exception 'Número Atos deve estar entre 1 e 18.' using errcode='23514';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(812613, new.numero_athos);

  if tg_op = 'INSERT' then
    if new.athos_liberado_a_partir is not null then
      raise exception 'Novo cadastro deve reservar o código Atos.' using errcode='23514';
    end if;
  else
    if old.ativo and not new.ativo then
      -- Por segurança, baixa comum reserva o código até a virada do mês.
      new.athos_liberado_a_partir := (mes_atual + interval '1 month')::date;
    elsif not old.ativo and new.ativo then
      new.athos_liberado_a_partir := null;
    end if;
  end if;

  if new.athos_liberado_a_partir is not null then
    if new.ativo or extract(day from new.athos_liberado_a_partir) <> 1
      or new.athos_liberado_a_partir > (mes_atual + interval '1 month')::date then
      raise exception 'Informe uma competência de liberação válida para perfil inativo.' using errcode='23514';
    end if;
    if tg_op = 'UPDATE' and old.athos_liberado_a_partir is not null
      and new.athos_liberado_a_partir > old.athos_liberado_a_partir then
      raise exception 'Não é permitido adiar uma liberação já registrada.' using errcode='23514';
    end if;
    select max(competencia) into ultimo_mes from (
      select v.competencia from public.vinculos_athos_mensais v where v.usuario_id=new.id
      union all
      select date_trunc('month', d.data)::date
      from public.dias_pa d join public.lancamentos_pa l on l.dia_id=d.id
      where d.usuario_id=new.id and d.situacao='trabalhado'
    ) evidencias;
    if ultimo_mes is not null and new.athos_liberado_a_partir <= ultimo_mes then
      raise exception 'O código só pode ser liberado após o último mês com registros.' using errcode='23514';
    end if;
    return new;
  end if;

  -- Uma solicitação pendente também ocupa o número; a baixa não libera no mesmo mês.
  if exists (
    select 1 from public.usuarios_pa u
    where u.id<>new.id and u.numero_athos=new.numero_athos
      and (u.athos_liberado_a_partir is null or u.athos_liberado_a_partir>mes_atual)
  ) or exists (
    select 1 from public.vinculos_athos_mensais v
    where v.numero_athos=new.numero_athos and v.usuario_id<>new.id and v.competencia>=mes_atual
  ) or exists (
    select 1 from public.usuarios_pa u
    join public.dias_pa d on d.usuario_id=u.id
    join public.lancamentos_pa l on l.dia_id=d.id
    where u.id<>new.id and u.numero_athos=new.numero_athos and d.situacao='trabalhado'
      and d.data>=mes_atual
  ) then
    raise exception 'Número Atos reservado para outra vendedora nesta competência.' using errcode='23505';
  end if;
  return new;
end;
$$;
revoke all on function private.validar_reserva_athos() from public, anon, authenticated;

create trigger validar_reserva_athos
before insert or update of numero_athos, ativo, athos_liberado_a_partir on public.usuarios_pa
for each row execute function private.validar_reserva_athos();

-- A nova reserva e seu gatilho estão instalados antes de retirar a unicidade antiga.
drop index public.usuarios_pa_numero_athos_unique;

create or replace function private.validar_vinculo_athos_mensal()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(812613, new.numero_athos);
  if not exists (
    select 1 from public.usuarios_pa u where u.id=new.usuario_id
    and u.numero_athos=new.numero_athos and u.tipo_usuario='vendedora'
    and (u.athos_liberado_a_partir is null or new.competencia<u.athos_liberado_a_partir)
  ) then
    raise exception 'Vínculo mensal incompatível com o perfil ou a liberação do código.' using errcode='23514';
  end if;
  if new.competencia>date_trunc('month', now() at time zone 'America/Sao_Paulo')::date
    or exists (
      select 1 from public.usuarios_pa u
      join public.dias_pa d on d.usuario_id=u.id
      join public.lancamentos_pa l on l.dia_id=d.id
      where u.numero_athos=new.numero_athos and u.id<>new.usuario_id
        and d.situacao='trabalhado' and d.data>=new.competencia
        and d.data<(new.competencia+interval '1 month')::date
    ) then
    raise exception 'Competência futura ou evidência de outra vendedora; conferir antes de vincular.' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function private.validar_vinculo_athos_mensal() from public, anon, authenticated;
create trigger validar_vinculo_athos_mensal before insert on public.vinculos_athos_mensais
for each row execute function private.validar_vinculo_athos_mensal();

-- Consulta mensal: inclui novos lançamentos sem criar gatilhos ou alterar dados do PA.
-- Se duas identidades surgirem na mesma competência, não retorna uma escolha automática.
create view public.vinculos_athos_consulta with (security_invoker=true) as
with evidencias as (
  select numero_athos, competencia, usuario_id, origem from public.vinculos_athos_mensais
  union all
  select u.numero_athos, date_trunc('month',d.data)::date, u.id, 'pa'::text
  from public.usuarios_pa u join public.dias_pa d on d.usuario_id=u.id
  join public.lancamentos_pa l on l.dia_id=d.id
  where u.tipo_usuario='vendedora' and u.numero_athos between 1 and 18 and d.situacao='trabalhado'
)
select numero_athos, competencia,
  case when count(distinct usuario_id)=1 then min(usuario_id::text)::uuid else null end as usuario_id,
  case when count(distinct usuario_id)>1 then 'conflito'
       when bool_or(origem='gestao') then 'confirmado' else 'evidencia_pa' end as status
from evidencias
where (select private.usuario_admin())
group by numero_athos, competencia;
revoke all on public.vinculos_athos_consulta from public, anon, authenticated;
grant select on public.vinculos_athos_consulta to authenticated;
