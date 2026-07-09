alter table users
  alter column password_hash drop not null,
  add column auth_provider varchar(32),
  add column provider_subject varchar(255),
  add column avatar_url varchar(1000);

create unique index users_auth_provider_subject_idx
  on users(auth_provider, provider_subject)
  where auth_provider is not null and provider_subject is not null;
