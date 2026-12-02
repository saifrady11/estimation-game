
-- Authentication tables expected by the Stage 1 backend.
-- Apply this in Supabase SQL Editor. It does not replace your existing game schema.
create extension if not exists pgcrypto;

create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  email text not null,
  password_hash text not null,
  username text not null
);

create unique index if not exists users_email_lower_unique
  on public.users (lower(email));
create unique index if not exists users_username_lower_unique
  on public.users (lower(username));

create table if not exists public.player_profiles (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null unique references public.users(id) on delete cascade,
  display_name text not null,
  avatar_url text
);
