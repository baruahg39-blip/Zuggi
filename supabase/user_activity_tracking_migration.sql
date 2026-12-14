-- Zuggi Freight — User Activity Tracking Migration (Last Login & Last Seen)
-- Safe, idempotent migration: run once in Supabase Dashboard -> SQL Editor.

ALTER TABLE public.zuggi_users
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_zuggi_users_last_seen_at
  ON public.zuggi_users (last_seen_at DESC);

CREATE INDEX IF NOT EXISTS idx_zuggi_users_last_login_at
  ON public.zuggi_users (last_login_at DESC);
