-- Service reports are not marketing consent. A disabled preference always wins.
alter table public.cgl_report_contacts add column service_enabled boolean not null default false;
