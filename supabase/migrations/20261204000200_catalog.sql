create table categories (
 salon_id uuid not null references salons(id), id uuid not null default gen_random_uuid(),
 name text not null,name_hi text not null,display_order integer not null default 0,active boolean not null default true,
 primary key(salon_id,id)
);
alter table services add category_id uuid,add foreign key(salon_id,category_id) references categories(salon_id,id);
create table shortcuts (
 salon_id uuid not null references salons(id),id uuid not null default gen_random_uuid(),
 name text not null,name_hi text not null,display_order integer not null default 0,active boolean not null default true,
 service_id uuid,category_id uuid, primary key(salon_id,id),
 foreign key(salon_id,category_id) references categories(salon_id,id),
 foreign key(salon_id,service_id) references services(salon_id,id),check(num_nonnulls(service_id,category_id)=1)
);
alter table categories enable row level security;
alter table shortcuts enable row level security;
alter table salons add catalog_seeded boolean not null default false;
