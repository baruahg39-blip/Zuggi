-- Zuggi Freight — Supabase PostgreSQL Schema (Strictly zuggi_* tables)
-- Paste and run once in Supabase Dashboard -> SQL Editor

create table if not exists public.zuggi_users (
  id text primary key,
  name text not null,
  phone text,
  email text,
  role text not null,
  is_blocked boolean default false,
  selfie_url text,
  dl_url text,
  pan_url text,
  aadhaar_url text,
  kyc_status text default 'PENDING',
  kyc_rejection_reason text,
  has_unpaid_commission boolean default false,
  pending_commission_amount numeric default 0,
  fcm_token text,
  last_login_at timestamptz,
  last_seen_at timestamptz,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_zuggi_users_phone on public.zuggi_users (phone);
create index if not exists idx_zuggi_users_role on public.zuggi_users (role);
create index if not exists idx_zuggi_users_last_seen_at on public.zuggi_users (last_seen_at desc);
create index if not exists idx_zuggi_users_last_login_at on public.zuggi_users (last_login_at desc);

create table if not exists public.zuggi_vehicles (
  id text primary key,
  owner_id text not null,
  registration_number text not null,
  vehicle_type text,
  capacity_tons numeric default 0,
  assigned_driver_id text,
  rc_url text,
  insurance_url text,
  fitness_url text,
  is_online boolean default false,
  is_available boolean default true,
  verification_status text default 'pending',
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_zuggi_vehicles_owner on public.zuggi_vehicles (owner_id);

create table if not exists public.zuggi_loads (
  id text primary key,
  customer_id text not null,
  status text not null,
  pickup_city text,
  delivery_city text,
  pickup_lat double precision,
  pickup_lng double precision,
  drop_lat double precision,
  drop_lng double precision,
  receiver_name text,
  receiver_phone text,
  delivery_otp text,
  delivery_pod_pin text,
  referral_code text,
  weight_kg numeric default 0,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_zuggi_loads_status on public.zuggi_loads (status);
create index if not exists idx_zuggi_loads_customer on public.zuggi_loads (customer_id);

create table if not exists public.zuggi_bids (
  id text primary key,
  load_id text not null,
  transporter_id text not null,
  driver_id text,
  status text not null,
  quote_amount_inr numeric default 0,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_zuggi_bids_load on public.zuggi_bids (load_id);

create table if not exists public.zuggi_bookings (
  id text primary key,
  load_id text not null,
  customer_id text not null,
  transporter_id text not null,
  driver_id text,
  vehicle_id text,
  status text not null,
  total_agreed_amount_inr numeric default 0,
  delivery_otp text,
  delivery_pod_pin text,
  pod_photo_url text,
  pod_verified boolean default false,
  partner_commission_amount numeric default 0,
  partner_commission_settled boolean default false,
  commission_utr text,
  commission_settled_at timestamptz,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_zuggi_bookings_customer on public.zuggi_bookings (customer_id);
create index if not exists idx_zuggi_bookings_driver on public.zuggi_bookings (driver_id);

create table if not exists public.zuggi_trips (
  id text primary key,
  load_id text not null,
  assigned_vehicle_id text not null,
  assigned_driver_id text not null,
  status text not null,
  tracking_token text not null,
  latest_lat double precision,
  latest_lng double precision,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_zuggi_trips_load on public.zuggi_trips (load_id);

create table if not exists public.zuggi_location_pings (
  id bigserial primary key,
  trip_id text not null,
  lat double precision not null,
  lng double precision not null,
  speed numeric default 0,
  heading numeric default 0,
  battery_level numeric default 100,
  is_buffered boolean default false,
  recorded_at timestamptz not null default now()
);

create index if not exists idx_zuggi_location_pings_trip_time
  on public.zuggi_location_pings (trip_id, recorded_at desc);

create table if not exists public.zuggi_support_tickets (
  id text primary key,
  user_id text not null,
  status text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.zuggi_app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- Enable Row Level Security (backend connects securely with secret/service_role key)
alter table public.zuggi_users enable row level security;
alter table public.zuggi_vehicles enable row level security;
alter table public.zuggi_loads enable row level security;
alter table public.zuggi_bids enable row level security;
alter table public.zuggi_bookings enable row level security;
alter table public.zuggi_trips enable row level security;
alter table public.zuggi_location_pings enable row level security;
alter table public.zuggi_support_tickets enable row level security;
alter table public.zuggi_app_settings enable row level security;
