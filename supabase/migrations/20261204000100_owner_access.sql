update memberships set active=false where role <> 'owner' and active;
alter table memberships add constraint active_owner_only check (not active or role='owner');
