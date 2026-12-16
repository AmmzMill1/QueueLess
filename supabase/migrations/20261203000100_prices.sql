-- Existing menu items and historical quotes have no listed price.
alter table services add column price_paise integer check (price_paise >= 0);
alter table ticket_services add column price_paise integer check (price_paise >= 0);
