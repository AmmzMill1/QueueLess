create table salons (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name text not null, name_hi text not null,
  timezone text not null default 'Asia/Kolkata',
  paused boolean not null default false, remote boolean not null default false,
  capacity int not null default 100 check (capacity between 1 and 100),
  remote_limit int not null default 30 check (remote_limit between 1 and 100),
  grace_minutes int not null default 5 check (grace_minutes between 1 and 60),
  revision bigint not null default 0, next_sequence bigint not null default 1,
  board_hash text unique
);
create table salon_hours (
  salon_id uuid not null references salons(id),
  weekday int not null check (weekday between 0 and 6),
  opens time not null, closes time not null check (closes > opens),
  primary key(salon_id, weekday, opens)
);
create table salon_date_hours (
  salon_id uuid not null references salons(id),
  local_date date not null,
  opens time, closes time,
  check ((opens is null and closes is null) or (opens is not null and closes > opens)),
  unique nulls not distinct(salon_id, local_date, opens)
);
create table services (
  salon_id uuid not null references salons(id), id uuid not null default gen_random_uuid(),
  name text not null, name_hi text not null, minutes int not null check (minutes between 1 and 480),
  active boolean not null default true, primary key(salon_id,id)
);
create table barbers (
  salon_id uuid not null references salons(id), id uuid not null default gen_random_uuid(),
  name text not null, availability text not null default 'off' check (availability in ('available','break','off')),
  pending text check (pending in ('available','break','off')),
  primary key(salon_id,id)
);
create table memberships (
  salon_id uuid not null references salons(id), user_id uuid not null references auth.users(id),
  role text not null check(role in ('owner','operator','barber')), active boolean not null default true,
  barber_id uuid, primary key(salon_id,user_id),
  foreign key(salon_id,barber_id) references barbers(salon_id,id),
  check(role <> 'barber' or barber_id is not null)
);
create table barber_skills (
  salon_id uuid not null, barber_id uuid not null, service_id uuid not null,
  primary key(salon_id,barber_id,service_id),
  foreign key(salon_id,barber_id) references barbers(salon_id,id),
  foreign key(salon_id,service_id) references services(salon_id,id)
);
create table tickets (
  salon_id uuid not null references salons(id),
  id uuid not null default gen_random_uuid() unique,
  code text not null, channel text not null check(channel in ('qr','remote','walk-in')),
  stage text not null default 'waiting'
    check(stage in ('waiting','called','in_service','completed','cancelled','no_show','voided')),
  sequence bigint not null, version int not null default 1,
  tracking_hash text unique, barber_id uuid,
  joined_at timestamptz not null default now(), called_at timestamptz, deadline timestamptz,
  started_at timestamptz, completed_at timestamptz,
  primary key(salon_id,id), unique(salon_id,code), unique(salon_id,sequence),
  foreign key(salon_id,barber_id) references barbers(salon_id,id),
  check(stage not in ('called','in_service') or barber_id is not null),
  check(stage <> 'called' or deadline is not null),
  check(stage not in ('in_service','completed') or started_at is not null)
);
create unique index one_assignment_per_chair on tickets(salon_id,barber_id)
  where stage in ('called','in_service');
create index queue_order on tickets(salon_id,sequence) where stage in ('waiting','called','in_service');
create table ticket_services (
  salon_id uuid not null, ticket_id uuid not null, service_id uuid not null,
  name text not null, name_hi text not null, minutes int not null,
  primary key(salon_id,ticket_id,service_id),
  foreign key(salon_id,ticket_id) references tickets(salon_id,id),
  foreign key(salon_id,service_id) references services(salon_id,id)
);
create table ticket_events (
  salon_id uuid not null, ticket_id uuid not null, id bigint generated always as identity primary key,
  at timestamptz not null default now(), actor text not null, action text not null,
  previous text, next text not null, detail jsonb not null default '{}',
  foreign key(salon_id,ticket_id) references tickets(salon_id,id)
);
create table visit_samples (
  salon_id uuid not null, ticket_id uuid not null, barber_id uuid not null,
  bundle text[] not null, minutes double precision not null check(minutes >= 0),
  completed_at timestamptz not null, excluded boolean not null default false,
  primary key(salon_id,ticket_id),
  foreign key(salon_id,ticket_id) references tickets(salon_id,id),
  foreign key(salon_id,barber_id) references barbers(salon_id,id)
);
create index history_by_date on visit_samples(salon_id,completed_at desc) where not excluded;
create table join_forecasts (
  salon_id uuid not null, ticket_id uuid not null, predicted int[], baseline int[],
  model text not null default '1', at timestamptz not null default now(),
  primary key(salon_id,ticket_id),
  foreign key(salon_id,ticket_id) references tickets(salon_id,id)
);
create table request_keys (
  salon_id uuid not null references salons(id), actor text not null, operation text not null,
  key uuid not null, request_hash text not null, response text not null,
  expires timestamptz not null default now() + interval '1 day',
  primary key(salon_id,actor,operation,key)
);
create table revision_outbox (
  salon_id uuid not null references salons(id), revision bigint not null,
  created_at timestamptz not null default now(), published_at timestamptz,
  primary key(salon_id,revision)
);
create table admission_attempts (
  salon_id uuid not null references salons(id), scope text not null, at timestamptz not null default now()
);
create index admission_recent on admission_attempts(salon_id,scope,at);
do $$
declare entity text;
begin
  foreach entity in array array['salons','salon_hours','salon_date_hours','services','barbers','memberships',
    'barber_skills','tickets','ticket_services','ticket_events','visit_samples','join_forecasts',
    'request_keys','revision_outbox','admission_attempts'] loop
    execute format('alter table %I enable row level security', entity);
    execute format('revoke all on table %I from anon, authenticated', entity);
  end loop;
end $$;
