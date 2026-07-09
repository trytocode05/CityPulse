alter table comments
  alter column body drop not null;

alter table comments
  add column parent_comment_id uuid references comments(id) on delete cascade;

create index comments_parent_comment_idx on comments(parent_comment_id);

create table comment_attachments (
  id uuid primary key,
  comment_id uuid not null references comments(id) on delete cascade,
  type varchar(32) not null,
  media_url varchar(1000),
  icon varchar(32),
  original_filename varchar(255),
  content_type varchar(255),
  size_bytes bigint not null,
  display_order integer not null,
  created_at timestamptz not null
);

create index comment_attachments_comment_idx on comment_attachments(comment_id);

create table comment_reactions (
  id uuid primary key,
  comment_id uuid not null references comments(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  reaction_type varchar(32) not null,
  created_at timestamptz not null,
  constraint comment_reactions_comment_user_unique unique (comment_id, user_id)
);

create index comment_reactions_comment_idx on comment_reactions(comment_id);
