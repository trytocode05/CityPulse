alter table incidents
  add column assigned_to uuid references users(id),
  add column resolution_note varchar(2000),
  add column resolved_at timestamptz;

create table status_history (
  id uuid primary key,
  incident_id uuid not null references incidents(id) on delete cascade,
  changed_by uuid references users(id),
  old_status varchar(32),
  new_status varchar(32) not null,
  note varchar(1000),
  created_at timestamptz not null
);

create index status_history_incident_idx on status_history(incident_id);
