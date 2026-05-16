-- NexShare secure share links table
-- Run this once in the Supabase SQL editor before using share-link APIs.

create table if not exists public.shared_links (
    share_token text primary key,
    filename text not null references public.files(filename) on delete cascade,
    owner text not null references public.users(username) on delete cascade, -- share creator
    expires_at timestamp with time zone not null,
    require_login boolean not null default false,
    allow_public boolean not null default true,
    revoked boolean not null default false,
    created_at timestamp with time zone not null default now(),
    revoked_at timestamp with time zone
);

create index if not exists idx_shared_links_owner on public.shared_links(owner);
create index if not exists idx_shared_links_filename on public.shared_links(filename);
create index if not exists idx_shared_links_expires_at on public.shared_links(expires_at);
create index if not exists idx_shared_links_active
    on public.shared_links(share_token)
    where revoked = false;
