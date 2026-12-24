alter table users
  add column token_version integer not null default 0;

create table revoked_tokens (
  jti varchar(64) primary key,
  user_id uuid not null references users(id) on delete cascade,
  expires_at timestamptz not null,
  revoked_at timestamptz not null default now()
);
create index revoked_tokens_expires_idx on revoked_tokens(expires_at);

create table incident_subscriptions (
  id uuid primary key,
  user_id uuid not null references users(id) on delete cascade,
  incident_id uuid not null references incidents(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint incident_subscriptions_unique unique (user_id, incident_id)
);
create index incident_subscriptions_user_idx on incident_subscriptions(user_id, created_at desc);
create index incident_subscriptions_incident_idx on incident_subscriptions(incident_id);

create table watched_areas (
  id uuid primary key,
  user_id uuid not null references users(id) on delete cascade,
  label varchar(120) not null,
  district varchar(120) not null,
  latitude numeric(10, 7),
  longitude numeric(10, 7),
  radius_meters integer not null default 2000,
  created_at timestamptz not null default now()
);
create index watched_areas_user_idx on watched_areas(user_id, created_at desc);
