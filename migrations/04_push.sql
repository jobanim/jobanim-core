-- Abonnements aux notifications Web Push
create table if not exists push_subscriptions (
  id bigserial primary key,
  email text not null,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz default now()
);

create index if not exists push_subscriptions_email_idx on push_subscriptions(email);
