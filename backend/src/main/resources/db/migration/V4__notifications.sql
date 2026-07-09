create table notifications (
  id uuid primary key,
  user_id uuid not null references users(id) on delete cascade,
  incident_id uuid references incidents(id) on delete cascade,
  type varchar(64) not null,
  title varchar(255) not null,
  message varchar(1000) not null,
  read_at timestamptz,
  created_at timestamptz not null
);

create index notifications_user_created_idx on notifications(user_id, created_at desc);
create index notifications_unread_idx on notifications(user_id) where read_at is null;
