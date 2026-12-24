alter table users
  add column phone varchar(32),
  add column active boolean not null default true,
  add column civic_xp integer not null default 0,
  add column updated_at timestamptz;

alter table incidents
  add column sla_due_at timestamptz,
  add column reopen_count integer not null default 0,
  add column citizen_verified boolean,
  add column citizen_verified_at timestamptz,
  add column citizen_verification_note varchar(1000),
  add column updated_at timestamptz;

update incidents
set sla_due_at = case severity
  when 'CRITICAL' then created_at + interval '12 hours'
  when 'HIGH' then created_at + interval '24 hours'
  when 'MEDIUM' then created_at + interval '72 hours'
  else created_at + interval '168 hours'
end
where sla_due_at is null;

alter table incident_images
  add column image_role varchar(32) not null default 'BEFORE_EVIDENCE',
  add column image_width integer,
  add column image_height integer,
  add column ai_detections_json text,
  add column ai_model_version varchar(64),
  add column ai_latency_ms integer;

create table audit_logs (
  id uuid primary key,
  incident_id uuid references incidents(id) on delete set null,
  actor_id uuid references users(id) on delete set null,
  action varchar(64) not null,
  entity_type varchar(64) not null,
  entity_id uuid,
  summary varchar(1000) not null,
  metadata_json text,
  created_at timestamptz not null
);

create index audit_logs_created_idx on audit_logs(created_at desc);
create index audit_logs_incident_created_idx on audit_logs(incident_id, created_at desc);

create table notification_devices (
  id uuid primary key,
  user_id uuid not null references users(id) on delete cascade,
  platform varchar(32) not null,
  push_token varchar(512) not null,
  created_at timestamptz not null,
  constraint notification_devices_user_token_unique unique (user_id, push_token)
);

create table notification_outbox (
  id uuid primary key,
  user_id uuid references users(id) on delete set null,
  channel varchar(32) not null,
  recipient varchar(255) not null,
  subject varchar(255) not null,
  body varchar(2000) not null,
  status varchar(32) not null,
  error_message varchar(1000),
  created_at timestamptz not null
);

create index notification_outbox_created_idx on notification_outbox(created_at desc);

create table civic_xp_events (
  id uuid primary key,
  user_id uuid not null references users(id) on delete cascade,
  incident_id uuid references incidents(id) on delete set null,
  action varchar(64) not null,
  points integer not null,
  note varchar(500),
  created_at timestamptz not null
);

create index civic_xp_events_user_created_idx on civic_xp_events(user_id, created_at desc);

create table password_reset_tokens (
  id uuid primary key,
  user_id uuid not null references users(id) on delete cascade,
  token_hash varchar(128) not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null
);

create index password_reset_tokens_user_idx on password_reset_tokens(user_id, created_at desc);
