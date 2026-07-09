create table incident_images (
  id uuid primary key,
  incident_id uuid not null references incidents(id) on delete cascade,
  image_url varchar(1000) not null,
  original_filename varchar(255),
  content_type varchar(100),
  size_bytes bigint not null,
  ai_category varchar(255),
  ai_severity varchar(32),
  ai_confidence numeric(5, 4),
  display_order integer not null default 0,
  created_at timestamptz not null
);

create index incident_images_incident_idx on incident_images(incident_id);
