-- NexShare JWT authentication schema update
-- Run this in the Supabase SQL editor before relying on JWT user ids/owner ids.

create extension if not exists pgcrypto;

create table if not exists public.users (
    id uuid primary key default gen_random_uuid(),
    username text unique not null,
    email text unique not null,
    password_hash text not null,
    created_at timestamp with time zone not null default now(),
    role text not null default 'user',
    phone text,
    email_verified boolean not null default true,
    verify_token text
);

alter table public.users add column if not exists id uuid default gen_random_uuid();
alter table public.users add column if not exists password_hash text;
alter table public.users add column if not exists created_at timestamp with time zone default now();
alter table public.users add column if not exists role text default 'user';
alter table public.users add column if not exists phone text;
alter table public.users add column if not exists email_verified boolean default true;
alter table public.users add column if not exists verify_token text;

create unique index if not exists idx_users_username on public.users(username);
create unique index if not exists idx_users_email on public.users(email);

alter table public.files add column if not exists owner_id uuid references public.users(id) on delete set null;
create index if not exists idx_files_owner_id on public.files(owner_id);
