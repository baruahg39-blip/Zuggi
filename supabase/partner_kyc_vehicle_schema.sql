-- =============================================================================
-- Zuggi Partner KYC & Vehicle Document Verification Schema
-- Strictly additive, backward-compatible migration.
-- NEVER drops, alters, or truncates existing tables or records.
-- Paste and run once in Supabase Dashboard -> SQL Editor.
-- =============================================================================

-- 1. Partner KYC Profiles (links to existing public.zuggi_users via user_id)
create table if not exists public.partner_kyc_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id text not null unique references public.zuggi_users(id) on delete restrict,
  partner_type text not null check (partner_type in ('individual_driver', 'vehicle_owner', 'fleet_partner')),

  -- Common Identity / Contact
  full_legal_name text not null,
  date_of_birth date,
  mobile_number text not null,
  address text not null,

  -- Personal / Tax / Banking (minimized PII; no Aadhaar stored)
  pan_number text,
  driving_licence_number text,
  driving_licence_class text,
  driving_licence_valid_upto date,

  bank_account_holder text,
  bank_name text,
  bank_account_last4 text,
  bank_ifsc text,

  -- Vehicle Owner Specific
  ownership_or_authorisation_type text, -- 'self_owned' | 'leased' | 'authorised_operator'

  -- Fleet Partner / Transporter Specific (GSTIN optional when not legally required)
  legal_business_name text,
  trade_name text,
  business_type text, -- 'proprietorship' | 'partnership' | 'llp' | 'private_limited' | 'public_limited' | 'huf' | 'other'
  gst_registered boolean not null default false,
  gstin text,
  cin_or_llpin text,
  business_address text,
  authorised_rep_name text,
  authorised_rep_phone text,
  authorised_rep_designation text,

  -- Overall KYC Statuses (strictly separate from commission status & user role)
  personal_kyc_status text not null default 'Not Submitted' check (
    personal_kyc_status in (
      'Not Submitted', 'Uploaded', 'Pending Verification', 'Under Review',
      'Verified', 'Rejected', 'Expired', 'Resubmission Required'
    )
  ),
  business_kyc_status text not null default 'Not Submitted' check (
    business_kyc_status in (
      'Not Submitted', 'Uploaded', 'Pending Verification', 'Under Review',
      'Verified', 'Rejected', 'Expired', 'Resubmission Required'
    )
  ),
  overall_status text not null default 'Not Submitted' check (
    overall_status in (
      'Not Submitted', 'Uploaded', 'Pending Verification', 'Under Review',
      'Verified', 'Rejected', 'Expired', 'Resubmission Required'
    )
  ),
  verification_source text not null default 'none' check (
    verification_source in ('none', 'manual_admin', 'authorised_provider_api')
  ),
  government_verified boolean not null default false,
  rejection_remarks text,
  reviewed_by text,
  reviewed_at timestamptz,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_partner_kyc_profiles_type_status
  on public.partner_kyc_profiles (partner_type, overall_status);

-- 2. Partner KYC Documents (private storage paths only — never public URLs)
create table if not exists public.partner_kyc_documents (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.partner_kyc_profiles(id) on delete cascade,
  user_id text not null references public.zuggi_users(id) on delete restrict,
  doc_type text not null check (
    doc_type in (
      'profile_photo',
      'pan_card',
      'driving_licence',
      'bank_account_proof',
      'vehicle_authorisation_proof',
      'business_registration_proof',
      'gst_certificate',
      'mca_cin_llpin_proof',
      'authorisation_letter'
    )
  ),
  document_number text,
  holder_name text,
  issue_date date,
  expiry_date date,
  storage_bucket text not null default 'partner-kyc-documents',
  storage_path text,
  file_name text,
  mime_type text,
  file_size_bytes integer,
  status text not null default 'Not Submitted' check (
    status in (
      'Not Submitted', 'Uploaded', 'Pending Verification', 'Under Review',
      'Verified', 'Rejected', 'Expired', 'Resubmission Required'
    )
  ),
  verification_source text not null default 'none' check (
    verification_source in ('none', 'manual_admin', 'authorised_provider_api')
  ),
  government_verified boolean not null default false,
  provider_name text,
  provider_reference_id text,
  provider_summary jsonb not null default '{}'::jsonb,
  rejection_reason text,
  reviewed_by text,
  reviewed_at timestamptz,
  uploaded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (profile_id, doc_type)
);

create index if not exists idx_partner_kyc_documents_user on public.partner_kyc_documents (user_id);
create index if not exists idx_partner_kyc_documents_expiry on public.partner_kyc_documents (expiry_date)
  where expiry_date is not null;

-- 3. Independent Multi-Vehicle KYC Registry (links to zuggi_users & optionally existing zuggi_vehicles)
create table if not exists public.partner_vehicles (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.zuggi_users(id) on delete restrict,
  profile_id uuid references public.partner_kyc_profiles(id) on delete set null,
  legacy_vehicle_id text references public.zuggi_vehicles(id) on delete set null,
  registration_number text not null,
  vehicle_category text not null,
  model_name text,
  capacity_kg numeric default 0,
  permit_type text default 'state',
  ownership_type text not null default 'self_owned', -- 'self_owned' | 'leased' | 'attached_partner'
  owner_name_on_rc text,
  chassis_last5 text,
  fitness_applicable boolean not null default true,
  permit_applicable boolean not null default true,
  puc_applicable boolean not null default true,
  approval_status text not null default 'Not Submitted' check (
    approval_status in (
      'Not Submitted', 'Uploaded', 'Pending Verification', 'Under Review',
      'Verified', 'Rejected', 'Expired', 'Resubmission Required'
    )
  ),
  verification_source text not null default 'none' check (
    verification_source in ('none', 'manual_admin', 'authorised_provider_api')
  ),
  government_verified boolean not null default false,
  rejection_remarks text,
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, registration_number)
);

create index if not exists idx_partner_vehicles_user_status
  on public.partner_vehicles (user_id, approval_status);

-- 4. Independent Vehicle Documents (RC, Insurance, Fitness, Permit, PUC)
create table if not exists public.vehicle_documents (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references public.partner_vehicles(id) on delete cascade,
  user_id text not null references public.zuggi_users(id) on delete restrict,
  doc_type text not null check (
    doc_type in ('rc', 'insurance', 'fitness', 'permit', 'puc', 'ownership_authorisation')
  ),
  document_number text,
  holder_name text,
  issue_date date,
  expiry_date date,
  storage_bucket text not null default 'partner-kyc-documents',
  storage_path text,
  file_name text,
  mime_type text,
  file_size_bytes integer,
  status text not null default 'Not Submitted' check (
    status in (
      'Not Submitted', 'Uploaded', 'Pending Verification', 'Under Review',
      'Verified', 'Rejected', 'Expired', 'Resubmission Required'
    )
  ),
  verification_source text not null default 'none' check (
    verification_source in ('none', 'manual_admin', 'authorised_provider_api')
  ),
  government_verified boolean not null default false,
  provider_name text,
  provider_reference_id text,
  provider_summary jsonb not null default '{}'::jsonb,
  rejection_reason text,
  reviewed_by text,
  reviewed_at timestamptz,
  uploaded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (vehicle_id, doc_type)
);

create index if not exists idx_vehicle_documents_vehicle on public.vehicle_documents (vehicle_id);
create index if not exists idx_vehicle_documents_expiry on public.vehicle_documents (expiry_date)
  where expiry_date is not null;

-- 5. Immutable Partner KYC Verification Audit Log
create table if not exists public.partner_kyc_verification_logs (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.partner_kyc_profiles(id) on delete set null,
  document_id uuid references public.partner_kyc_documents(id) on delete set null,
  user_id text not null,
  actor_id text not null,
  actor_role text not null,
  action text not null,
  previous_status text,
  new_status text,
  verification_source text not null default 'none',
  remarks text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_partner_kyc_logs_user_time
  on public.partner_kyc_verification_logs (user_id, created_at desc);

-- 6. Immutable Vehicle Verification Audit Log
create table if not exists public.vehicle_verification_logs (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid references public.partner_vehicles(id) on delete set null,
  document_id uuid references public.vehicle_documents(id) on delete set null,
  user_id text not null,
  actor_id text not null,
  actor_role text not null,
  action text not null,
  previous_status text,
  new_status text,
  verification_source text not null default 'none',
  remarks text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_vehicle_verification_logs_vehicle_time
  on public.vehicle_verification_logs (vehicle_id, created_at desc);

-- =============================================================================
-- Row Level Security (Strict owner read-only + service_role backend mutations)
-- =============================================================================
alter table public.partner_kyc_profiles enable row level security;
alter table public.partner_kyc_documents enable row level security;
alter table public.partner_vehicles enable row level security;
alter table public.vehicle_documents enable row level security;
alter table public.partner_kyc_verification_logs enable row level security;
alter table public.vehicle_verification_logs enable row level security;

-- Drop & recreate named policies safely (idempotent)
do $$
begin
  -- partner_kyc_profiles
  drop policy if exists partner_kyc_profiles_self_read on public.partner_kyc_profiles;
  create policy partner_kyc_profiles_self_read on public.partner_kyc_profiles
    for select using (auth.uid()::text = user_id);

  drop policy if exists partner_kyc_profiles_service_all on public.partner_kyc_profiles;
  create policy partner_kyc_profiles_service_all on public.partner_kyc_profiles
    for all using (auth.role() = 'service_role') with check (auth.role() = 'service_role');

  -- partner_kyc_documents
  drop policy if exists partner_kyc_documents_self_read on public.partner_kyc_documents;
  create policy partner_kyc_documents_self_read on public.partner_kyc_documents
    for select using (auth.uid()::text = user_id);

  drop policy if exists partner_kyc_documents_service_all on public.partner_kyc_documents;
  create policy partner_kyc_documents_service_all on public.partner_kyc_documents
    for all using (auth.role() = 'service_role') with check (auth.role() = 'service_role');

  -- partner_vehicles
  drop policy if exists partner_vehicles_self_read on public.partner_vehicles;
  create policy partner_vehicles_self_read on public.partner_vehicles
    for select using (auth.uid()::text = user_id);

  drop policy if exists partner_vehicles_service_all on public.partner_vehicles;
  create policy partner_vehicles_service_all on public.partner_vehicles
    for all using (auth.role() = 'service_role') with check (auth.role() = 'service_role');

  -- vehicle_documents
  drop policy if exists vehicle_documents_self_read on public.vehicle_documents;
  create policy vehicle_documents_self_read on public.vehicle_documents
    for select using (auth.uid()::text = user_id);

  drop policy if exists vehicle_documents_service_all on public.vehicle_documents;
  create policy vehicle_documents_service_all on public.vehicle_documents
    for all using (auth.role() = 'service_role') with check (auth.role() = 'service_role');

  -- Audit logs: strictly backend service_role write/read (partners read via filtered API)
  drop policy if exists partner_kyc_logs_self_read on public.partner_kyc_verification_logs;
  create policy partner_kyc_logs_self_read on public.partner_kyc_verification_logs
    for select using (auth.uid()::text = user_id);

  drop policy if exists partner_kyc_logs_service_all on public.partner_kyc_verification_logs;
  create policy partner_kyc_logs_service_all on public.partner_kyc_verification_logs
    for all using (auth.role() = 'service_role') with check (auth.role() = 'service_role');

  drop policy if exists vehicle_logs_self_read on public.vehicle_verification_logs;
  create policy vehicle_logs_self_read on public.vehicle_verification_logs
    for select using (auth.uid()::text = user_id);

  drop policy if exists vehicle_logs_service_all on public.vehicle_verification_logs;
  create policy vehicle_logs_service_all on public.vehicle_verification_logs
    for all using (auth.role() = 'service_role') with check (auth.role() = 'service_role');
end $$;

-- =============================================================================
-- Private Supabase Storage Bucket for KYC & Vehicle Documents (Never Public)
-- =============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'partner-kyc-documents',
  'partner-kyc-documents',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
on conflict (id) do nothing;
