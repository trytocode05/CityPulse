create extension if not exists postgis;

create table users (
  id uuid primary key,
  full_name varchar(255) not null,
  email varchar(255) not null unique,
  password_hash varchar(255) not null,
  role varchar(32) not null,
  created_at timestamptz not null
);

create table incidents (
  id uuid primary key,
  title varchar(255) not null,
  description varchar(2000) not null,
  category varchar(255) not null,
  severity varchar(32) not null,
  status varchar(32) not null,
  district varchar(255) not null,
  address varchar(255) not null,
  latitude numeric(10, 7) not null,
  longitude numeric(10, 7) not null,
  location geography(point, 4326) generated always as (
    st_setsrid(st_makepoint(longitude::double precision, latitude::double precision), 4326)::geography
  ) stored,
  created_at timestamptz not null,
  reporter_id uuid not null references users(id)
);

create index incidents_status_idx on incidents(status);
create index incidents_district_idx on incidents(district);
create index incidents_location_idx on incidents using gist(location);

create table comments (
  id uuid primary key,
  incident_id uuid not null references incidents(id) on delete cascade,
  author_id uuid not null references users(id),
  body varchar(1000) not null,
  created_at timestamptz not null
);

create index comments_incident_idx on comments(incident_id);

create table votes (
  id uuid primary key,
  incident_id uuid not null references incidents(id) on delete cascade,
  user_id uuid not null references users(id),
  created_at timestamptz not null,
  constraint votes_incident_user_unique unique (incident_id, user_id)
);

create index votes_incident_idx on votes(incident_id);
