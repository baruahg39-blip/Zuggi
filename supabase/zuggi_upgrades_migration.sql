-- =============================================================================
-- Zuggi Freight Marketplace — Production Supabase PostgreSQL Upgrade Migration
-- =============================================================================
-- Scope: Database Only (Tables, Alters, Constraints, Indexes, Triggers, RLS)
-- Safe & Idempotent: Can be executed cleanly in Supabase Dashboard -> SQL Editor
-- =============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- =============================================================================
-- 0. SHARED HELPER FUNCTIONS (Updated-At & Secure Admin Role Check)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.zuggi_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

-- Checks server-controlled JWT app_metadata, service_role, or DB superuser (never trusts editable user_metadata)
CREATE OR REPLACE FUNCTION public.is_zuggi_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT (
    current_user IN ('postgres', 'supabase_admin', 'service_role')
    OR auth.role() = 'service_role'
    OR lower(COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', '')) IN ('admin', 'super_admin')
    OR COALESCE((auth.jwt() -> 'app_metadata' ->> 'is_admin')::boolean, FALSE) = TRUE
  );
$$;

REVOKE ALL ON FUNCTION public.is_zuggi_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_zuggi_admin() TO anon, authenticated, service_role;

-- =============================================================================
-- 1. APP SETTINGS TABLE (Global Admin-Editable JSONB Configuration)
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.app_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL CHECK (jsonb_typeof(value) = 'object'),
  description TEXT,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.app_settings (key, value, description)
VALUES
  (
    'platform_commission',
    '{"percent": 5}'::jsonb,
    'Default Zuggi platform commission percentage editable by Admin'
  ),
  (
    'referral_program',
    '{"active": true, "commission_rate": 0.01, "payout_cycle_days": 15}'::jsonb,
    'Admin master switch, creator commission rate (1%), and payout cycle in days'
  )
ON CONFLICT (key) DO NOTHING;

DROP TRIGGER IF EXISTS trg_app_settings_updated_at ON public.app_settings;
CREATE TRIGGER trg_app_settings_updated_at
  BEFORE UPDATE ON public.app_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.zuggi_set_updated_at();

-- =============================================================================
-- 2. DRIVER PROFILES TABLE (KYC, Mandatory Selfie & Commission Debt Tracking)
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.driver_profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  selfie_url TEXT NOT NULL CHECK (length(trim(selfie_url)) > 0),
  dl_url TEXT,
  pan_url TEXT,
  aadhaar_url TEXT,
  kyc_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (kyc_status IN ('PENDING', 'APPROVED', 'REJECTED')),
  kyc_rejection_reason TEXT,
  has_unpaid_commission BOOLEAN NOT NULL DEFAULT FALSE,
  pending_commission_amount NUMERIC(12,2) NOT NULL DEFAULT 0
    CHECK (pending_commission_amount >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Safe upgrade statements if driver_profiles already existed
ALTER TABLE public.driver_profiles
  ADD COLUMN IF NOT EXISTS full_name TEXT,
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS selfie_url TEXT,
  ADD COLUMN IF NOT EXISTS dl_url TEXT,
  ADD COLUMN IF NOT EXISTS pan_url TEXT,
  ADD COLUMN IF NOT EXISTS aadhaar_url TEXT,
  ADD COLUMN IF NOT EXISTS kyc_status TEXT NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS kyc_rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS has_unpaid_commission BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS pending_commission_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_driver_profiles_selfie_mandatory'
  ) THEN
    ALTER TABLE public.driver_profiles
      ADD CONSTRAINT chk_driver_profiles_selfie_mandatory
      CHECK (selfie_url IS NOT NULL AND length(trim(selfie_url)) > 0) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_driver_profiles_kyc_status'
  ) THEN
    ALTER TABLE public.driver_profiles
      ADD CONSTRAINT chk_driver_profiles_kyc_status
      CHECK (kyc_status IN ('PENDING', 'APPROVED', 'REJECTED')) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_driver_profiles_pending_comm_non_neg'
  ) THEN
    ALTER TABLE public.driver_profiles
      ADD CONSTRAINT chk_driver_profiles_pending_comm_non_neg
      CHECK (pending_commission_amount >= 0) NOT VALID;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_driver_profiles_kyc_status
  ON public.driver_profiles (kyc_status);

CREATE INDEX IF NOT EXISTS idx_driver_profiles_unpaid_commission
  ON public.driver_profiles (has_unpaid_commission)
  WHERE has_unpaid_commission = TRUE;

-- Prevent non-admin drivers from self-approving KYC or clearing commission balances
CREATE OR REPLACE FUNCTION public.fn_protect_driver_profile_admin_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_zuggi_admin() THEN
    -- Allow rejected drivers to resubmit back to PENDING, but never self-approve
    IF NEW.kyc_status IS DISTINCT FROM OLD.kyc_status THEN
      IF NOT (OLD.kyc_status = 'REJECTED' AND NEW.kyc_status = 'PENDING') THEN
        RAISE EXCEPTION 'Only administrators can modify driver KYC approval status';
      END IF;
    END IF;

    IF NEW.kyc_rejection_reason IS DISTINCT FROM OLD.kyc_rejection_reason
       AND NOT (OLD.kyc_status = 'REJECTED' AND NEW.kyc_status = 'PENDING') THEN
      RAISE EXCEPTION 'Only administrators can modify kyc_rejection_reason';
    END IF;

    IF NEW.has_unpaid_commission IS DISTINCT FROM OLD.has_unpaid_commission
       OR NEW.pending_commission_amount IS DISTINCT FROM OLD.pending_commission_amount THEN
      RAISE EXCEPTION 'Only administrators can modify driver commission balances';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_driver_profiles_protect_admin_fields ON public.driver_profiles;
CREATE TRIGGER trg_driver_profiles_protect_admin_fields
  BEFORE UPDATE ON public.driver_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_protect_driver_profile_admin_fields();

DROP TRIGGER IF EXISTS trg_driver_profiles_updated_at ON public.driver_profiles;
CREATE TRIGGER trg_driver_profiles_updated_at
  BEFORE UPDATE ON public.driver_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.zuggi_set_updated_at();

-- =============================================================================
-- 3. VEHICLES TABLE (Owner/Transporter Fleet + Driver & KYC Availability Guard)
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  vehicle_number TEXT NOT NULL UNIQUE,
  vehicle_type TEXT NOT NULL,
  capacity_tons NUMERIC(8,2) NOT NULL CHECK (capacity_tons > 0),
  rc_url TEXT,
  insurance_url TEXT,
  fitness_url TEXT,
  assigned_driver_id UUID REFERENCES public.driver_profiles(user_id) ON DELETE SET NULL,
  kyc_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (kyc_status IN ('PENDING', 'APPROVED', 'REJECTED')),
  kyc_rejection_reason TEXT,
  is_available_for_loads BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_vehicle_available_requires_driver_and_kyc CHECK (
    is_available_for_loads = FALSE
    OR (assigned_driver_id IS NOT NULL AND kyc_status = 'APPROVED')
  )
);

-- Safe upgrade statement if vehicles already existed
ALTER TABLE public.vehicles
  ADD COLUMN IF NOT EXISTS assigned_driver_id UUID REFERENCES public.driver_profiles(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS kyc_status TEXT NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS kyc_rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS is_available_for_loads BOOLEAN NOT NULL DEFAULT FALSE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_vehicle_available_requires_driver_and_kyc'
  ) THEN
    ALTER TABLE public.vehicles
      ADD CONSTRAINT chk_vehicle_available_requires_driver_and_kyc
      CHECK (
        is_available_for_loads = FALSE
        OR (assigned_driver_id IS NOT NULL AND kyc_status = 'APPROVED')
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_vehicles_owner_id
  ON public.vehicles (owner_id);

CREATE INDEX IF NOT EXISTS idx_vehicles_assigned_driver_id
  ON public.vehicles (assigned_driver_id)
  WHERE assigned_driver_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_vehicles_available_loads
  ON public.vehicles (vehicle_type, capacity_tons)
  WHERE is_available_for_loads = TRUE AND kyc_status = 'APPROVED';

-- Enforce availability rule, normalize vehicle_number, and protect admin KYC status
CREATE OR REPLACE FUNCTION public.fn_validate_vehicle_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF NEW.vehicle_number IS NOT NULL THEN
    NEW.vehicle_number := upper(regexp_replace(trim(NEW.vehicle_number), '\s+', '', 'g'));
  END IF;

  -- Prevent non-admin owners from self-approving vehicle KYC
  IF TG_OP = 'UPDATE' AND NOT public.is_zuggi_admin() THEN
    IF NEW.kyc_status IS DISTINCT FROM OLD.kyc_status THEN
      IF NOT (OLD.kyc_status = 'REJECTED' AND NEW.kyc_status = 'PENDING') THEN
        RAISE EXCEPTION 'Only administrators can modify vehicle KYC approval status';
      END IF;
    END IF;
    IF NEW.kyc_rejection_reason IS DISTINCT FROM OLD.kyc_rejection_reason
       AND NOT (OLD.kyc_status = 'REJECTED' AND NEW.kyc_status = 'PENDING') THEN
      RAISE EXCEPTION 'Only administrators can modify vehicle kyc_rejection_reason';
    END IF;
  END IF;

  -- If an approved/available vehicle loses its assigned driver or KYC approval, force offline automatically
  IF TG_OP = 'UPDATE'
     AND OLD.is_available_for_loads = TRUE
     AND NEW.is_available_for_loads = TRUE
     AND (NEW.assigned_driver_id IS NULL OR NEW.kyc_status <> 'APPROVED') THEN
    NEW.is_available_for_loads := FALSE;
  END IF;

  -- Explicitly block attempting to mark a vehicle available without assigned driver & APPROVED KYC
  IF NEW.is_available_for_loads = TRUE
     AND (NEW.assigned_driver_id IS NULL OR NEW.kyc_status <> 'APPROVED') THEN
    RAISE EXCEPTION 'Vehicle cannot be marked is_available_for_loads = true unless assigned_driver_id IS NOT NULL and kyc_status = ''APPROVED''';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_vehicles_validate_write ON public.vehicles;
CREATE TRIGGER trg_vehicles_validate_write
  BEFORE INSERT OR UPDATE ON public.vehicles
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_validate_vehicle_write();

DROP TRIGGER IF EXISTS trg_vehicles_updated_at ON public.vehicles;
CREATE TRIGGER trg_vehicles_updated_at
  BEFORE UPDATE ON public.vehicles
  FOR EACH ROW
  EXECUTE FUNCTION public.zuggi_set_updated_at();

-- =============================================================================
-- 4. LOADS TABLE UPDATES (Alter Existing Table + Auto 4-Digit POD PIN)
-- =============================================================================

-- Ensure base loads table exists if executing in a clean environment
CREATE TABLE IF NOT EXISTS public.loads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
  assigned_driver_id UUID REFERENCES public.driver_profiles(user_id) ON DELETE SET NULL,
  assigned_vehicle_id UUID REFERENCES public.vehicles(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'POSTED',
  freight_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (freight_amount >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Add required upgrade columns safely to existing loads table
ALTER TABLE public.loads
  ADD COLUMN IF NOT EXISTS assigned_driver_id UUID REFERENCES public.driver_profiles(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS assigned_vehicle_id UUID REFERENCES public.vehicles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS freight_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS receiver_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS receiver_phone TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS delivery_pod_pin TEXT,
  ADD COLUMN IF NOT EXISTS pickup_lat DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS pickup_lng DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS drop_lat DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS drop_lng DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS pod_photo_url TEXT,
  ADD COLUMN IF NOT EXISTS pod_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS partner_commission_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS partner_commission_settled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS commission_utr TEXT,
  ADD COLUMN IF NOT EXISTS commission_settled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS referral_code TEXT;

-- Drop temporary backfill defaults so all new loads MUST supply receiver_name & receiver_phone
ALTER TABLE public.loads
  ALTER COLUMN receiver_name DROP DEFAULT,
  ALTER COLUMN receiver_phone DROP DEFAULT;

-- Remove legacy Cashfree / escrow columns from loads if present
ALTER TABLE public.loads
  DROP COLUMN IF EXISTS cashfree_order_id,
  DROP COLUMN IF EXISTS cashfree_payment_id,
  DROP COLUMN IF EXISTS cf_payment_id,
  DROP COLUMN IF EXISTS cashfree_vendor_id,
  DROP COLUMN IF EXISTS cashfree_split_ref_id,
  DROP COLUMN IF EXISTS payment_session_id,
  DROP COLUMN IF EXISTS escrow_status,
  DROP COLUMN IF EXISTS escrow_state,
  DROP COLUMN IF EXISTS escrow_ledger_id,
  DROP COLUMN IF EXISTS escrow_funded_at,
  DROP COLUMN IF EXISTS escrow_released_at,
  DROP COLUMN IF EXISTS advance_70_amount,
  DROP COLUMN IF EXISTS balance_30_amount;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_loads_delivery_pod_pin_format') THEN
    ALTER TABLE public.loads
      ADD CONSTRAINT chk_loads_delivery_pod_pin_format
      CHECK (delivery_pod_pin IS NULL OR delivery_pod_pin ~ '^[0-9]{4}$');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_loads_pickup_coords') THEN
    ALTER TABLE public.loads
      ADD CONSTRAINT chk_loads_pickup_coords
      CHECK (
        (pickup_lat IS NULL OR (pickup_lat BETWEEN -90 AND 90))
        AND (pickup_lng IS NULL OR (pickup_lng BETWEEN -180 AND 180))
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_loads_drop_coords') THEN
    ALTER TABLE public.loads
      ADD CONSTRAINT chk_loads_drop_coords
      CHECK (
        (drop_lat IS NULL OR (drop_lat BETWEEN -90 AND 90))
        AND (drop_lng IS NULL OR (drop_lng BETWEEN -180 AND 180))
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_loads_partner_commission_non_neg') THEN
    ALTER TABLE public.loads
      ADD CONSTRAINT chk_loads_partner_commission_non_neg
      CHECK (partner_commission_amount >= 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_loads_assigned_driver_id
  ON public.loads (assigned_driver_id)
  WHERE assigned_driver_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_loads_referral_code
  ON public.loads (upper(referral_code))
  WHERE referral_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_loads_settlement_lookup
  ON public.loads (pod_verified, partner_commission_settled)
  WHERE referral_code IS NOT NULL;

-- Auto-generate cryptographically random 4-digit delivery_pod_pin on load creation
CREATE OR REPLACE FUNCTION public.fn_loads_before_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_bytes BYTEA;
  v_pin_int INTEGER;
  v_comm_pct NUMERIC;
BEGIN
  IF NEW.delivery_pod_pin IS NULL OR length(trim(NEW.delivery_pod_pin)) = 0 THEN
    v_bytes := gen_random_bytes(2);
    v_pin_int := 1000 + ((get_byte(v_bytes, 0) * 256 + get_byte(v_bytes, 1)) % 9000);
    NEW.delivery_pod_pin := v_pin_int::text;
  END IF;

  IF NEW.referral_code IS NOT NULL THEN
    NEW.referral_code := NULLIF(upper(trim(NEW.referral_code)), '');
  END IF;

  -- Auto-calculate partner_commission_amount from app_settings if not explicitly supplied
  IF COALESCE(NEW.partner_commission_amount, 0) = 0 AND COALESCE(NEW.freight_amount, 0) > 0 THEN
    SELECT COALESCE((value ->> 'percent')::numeric, 5)
      INTO v_comm_pct
    FROM public.app_settings
    WHERE key = 'platform_commission';

    NEW.partner_commission_amount := ROUND(NEW.freight_amount * COALESCE(v_comm_pct, 5) / 100.0, 2);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_loads_before_insert ON public.loads;
CREATE TRIGGER trg_loads_before_insert
  BEFORE INSERT ON public.loads
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_loads_before_insert();

-- Enforce that non-admin drivers updating assigned loads can ONLY update trip status & POD photo
CREATE OR REPLACE FUNCTION public.fn_protect_loads_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF NEW.referral_code IS NOT NULL THEN
    NEW.referral_code := NULLIF(upper(trim(NEW.referral_code)), '');
  END IF;

  -- Stamp commission_settled_at automatically when admin marks commission settled
  IF NEW.partner_commission_settled = TRUE
     AND COALESCE(OLD.partner_commission_settled, FALSE) = FALSE
     AND NEW.commission_settled_at IS NULL THEN
    NEW.commission_settled_at := NOW();
  END IF;

  IF NOT public.is_zuggi_admin() THEN
    -- If caller is the assigned driver, restrict mutations strictly to trip status & pod_photo_url
    IF OLD.assigned_driver_id = auth.uid() THEN
      IF NEW.customer_id IS DISTINCT FROM OLD.customer_id
         OR NEW.assigned_driver_id IS DISTINCT FROM OLD.assigned_driver_id
         OR NEW.assigned_vehicle_id IS DISTINCT FROM OLD.assigned_vehicle_id
         OR NEW.freight_amount IS DISTINCT FROM OLD.freight_amount
         OR NEW.receiver_name IS DISTINCT FROM OLD.receiver_name
         OR NEW.receiver_phone IS DISTINCT FROM OLD.receiver_phone
         OR NEW.delivery_pod_pin IS DISTINCT FROM OLD.delivery_pod_pin
         OR NEW.pickup_lat IS DISTINCT FROM OLD.pickup_lat
         OR NEW.pickup_lng IS DISTINCT FROM OLD.pickup_lng
         OR NEW.drop_lat IS DISTINCT FROM OLD.drop_lat
         OR NEW.drop_lng IS DISTINCT FROM OLD.drop_lng
         OR NEW.pod_verified IS DISTINCT FROM OLD.pod_verified
         OR NEW.partner_commission_amount IS DISTINCT FROM OLD.partner_commission_amount
         OR NEW.partner_commission_settled IS DISTINCT FROM OLD.partner_commission_settled
         OR NEW.commission_utr IS DISTINCT FROM OLD.commission_utr
         OR NEW.commission_settled_at IS DISTINCT FROM OLD.commission_settled_at
         OR NEW.referral_code IS DISTINCT FROM OLD.referral_code THEN
        RAISE EXCEPTION 'Drivers may only update trip status and pod_photo_url on assigned loads';
      END IF;
    ELSE
      RAISE EXCEPTION 'Unauthorized load modification';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_loads_protect_update ON public.loads;
CREATE TRIGGER trg_loads_protect_update
  BEFORE UPDATE ON public.loads
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_protect_loads_update();

DROP TRIGGER IF EXISTS trg_loads_updated_at ON public.loads;
CREATE TRIGGER trg_loads_updated_at
  BEFORE UPDATE ON public.loads
  FOR EACH ROW
  EXECUTE FUNCTION public.zuggi_set_updated_at();

-- =============================================================================
-- 5. DRIVER LIVE LOCATIONS TABLE (Real-Time GPS Telemetry)
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.driver_live_locations (
  driver_id UUID PRIMARY KEY REFERENCES public.driver_profiles(user_id) ON DELETE CASCADE,
  load_id UUID REFERENCES public.loads(id) ON DELETE SET NULL,
  lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_driver_live_locations_load_id
  ON public.driver_live_locations (load_id)
  WHERE load_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_driver_live_locations_updated_at
  ON public.driver_live_locations (updated_at DESC);

DROP TRIGGER IF EXISTS trg_driver_live_locations_updated_at ON public.driver_live_locations;
CREATE TRIGGER trg_driver_live_locations_updated_at
  BEFORE UPDATE ON public.driver_live_locations
  FOR EACH ROW
  EXECUTE FUNCTION public.zuggi_set_updated_at();

-- =============================================================================
-- 6. CREATORS & CREATOR EARNINGS TABLES + AUTO-CREDIT SETTLEMENT TRIGGER
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.creators (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  referral_code TEXT NOT NULL UNIQUE
    CHECK (referral_code = upper(trim(referral_code)) AND length(trim(referral_code)) >= 3),
  upi_id TEXT,
  bank_details JSONB NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(bank_details) = 'object'),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_creators_user_id
  ON public.creators (user_id);

CREATE INDEX IF NOT EXISTS idx_creators_active_referral_code
  ON public.creators (referral_code)
  WHERE is_active = TRUE;

DROP TRIGGER IF EXISTS trg_creators_updated_at ON public.creators;
CREATE TRIGGER trg_creators_updated_at
  BEFORE UPDATE ON public.creators
  FOR EACH ROW
  EXECUTE FUNCTION public.zuggi_set_updated_at();

CREATE TABLE IF NOT EXISTS public.creator_earnings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id UUID NOT NULL REFERENCES public.creators(id) ON DELETE RESTRICT,
  load_id UUID NOT NULL UNIQUE REFERENCES public.loads(id) ON DELETE RESTRICT,
  load_amount NUMERIC(12,2) NOT NULL CHECK (load_amount > 0),
  commission_amount NUMERIC(12,2) NOT NULL CHECK (commission_amount >= 0),
  settled_date DATE NOT NULL DEFAULT CURRENT_DATE,
  payout_eligible_date DATE NOT NULL DEFAULT (CURRENT_DATE + 15),
  payout_status TEXT NOT NULL DEFAULT 'ELIGIBLE'
    CHECK (payout_status IN ('ELIGIBLE', 'PAID')),
  payout_utr TEXT,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_creator_earnings_payout_dates CHECK (payout_eligible_date >= settled_date)
);

CREATE INDEX IF NOT EXISTS idx_creator_earnings_creator_status
  ON public.creator_earnings (creator_id, payout_status, payout_eligible_date);

CREATE INDEX IF NOT EXISTS idx_creator_earnings_payout_queue
  ON public.creator_earnings (payout_status, payout_eligible_date)
  WHERE payout_status = 'ELIGIBLE';

-- Auto-stamp paid_at when Admin marks a creator earning row as PAID
CREATE OR REPLACE FUNCTION public.fn_creator_earnings_before_update()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.payout_status = 'PAID' AND OLD.payout_status <> 'PAID' AND NEW.paid_at IS NULL THEN
    NEW.paid_at := NOW();
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_creator_earnings_before_update ON public.creator_earnings;
CREATE TRIGGER trg_creator_earnings_before_update
  BEFORE UPDATE ON public.creator_earnings
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_creator_earnings_before_update();

-- Auto-credit creator (1% of freight amount) ONLY when:
--   1) NEW.pod_verified = TRUE
--   2) NEW.partner_commission_settled = TRUE
--   3) NEW.referral_code IS NOT NULL
--   4) app_settings.referral_program.active = true
CREATE OR REPLACE FUNCTION public.fn_credit_creator_on_settlement()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ref_cfg JSONB;
  v_is_program_active BOOLEAN;
  v_commission_rate NUMERIC;
  v_payout_cycle_days INTEGER;
  v_creator_id UUID;
  v_load_amount NUMERIC(12,2);
  v_commission_amount NUMERIC(12,2);
  v_settled_date DATE;
  v_row_json JSONB;
BEGIN
  -- Hard guard: both POD verification and partner commission settlement must be TRUE
  IF NEW.pod_verified IS NOT TRUE
     OR NEW.partner_commission_settled IS NOT TRUE
     OR NEW.referral_code IS NULL
     OR length(trim(NEW.referral_code)) = 0 THEN
    RETURN NEW;
  END IF;

  -- Check Admin master switch in app_settings
  SELECT value
    INTO v_ref_cfg
  FROM public.app_settings
  WHERE key = 'referral_program';

  v_is_program_active := COALESCE((v_ref_cfg ->> 'active')::boolean, FALSE);
  IF v_is_program_active IS NOT TRUE THEN
    RETURN NEW;
  END IF;

  v_commission_rate := COALESCE((v_ref_cfg ->> 'commission_rate')::numeric, 0.01);
  v_payout_cycle_days := GREATEST(0, COALESCE((v_ref_cfg ->> 'payout_cycle_days')::integer, 15));

  IF v_commission_rate <= 0 THEN
    RETURN NEW;
  END IF;

  -- Resolve active creator by normalized referral code
  SELECT id
    INTO v_creator_id
  FROM public.creators
  WHERE referral_code = upper(trim(NEW.referral_code))
    AND is_active = TRUE
  LIMIT 1;

  IF v_creator_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Resolve freight amount (supports freight_amount and common existing column names)
  v_row_json := to_jsonb(NEW);
  v_load_amount := COALESCE(
    NULLIF((v_row_json ->> 'freight_amount')::numeric, 0),
    NULLIF((v_row_json ->> 'agreed_freight_amount')::numeric, 0),
    NULLIF((v_row_json ->> 'total_amount')::numeric, 0),
    NULLIF((v_row_json ->> 'amount')::numeric, 0),
    0
  );

  IF v_load_amount <= 0 THEN
    RETURN NEW;
  END IF;

  v_commission_amount := ROUND(v_load_amount * v_commission_rate, 2);
  v_settled_date := COALESCE(
    (NEW.commission_settled_at AT TIME ZONE 'Asia/Kolkata')::date,
    (NOW() AT TIME ZONE 'Asia/Kolkata')::date
  );

  INSERT INTO public.creator_earnings (
    creator_id,
    load_id,
    load_amount,
    commission_amount,
    settled_date,
    payout_eligible_date,
    payout_status
  )
  VALUES (
    v_creator_id,
    NEW.id,
    v_load_amount,
    v_commission_amount,
    v_settled_date,
    v_settled_date + v_payout_cycle_days,
    'ELIGIBLE'
  )
  ON CONFLICT (load_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_credit_creator_on_settlement ON public.loads;
CREATE TRIGGER trg_credit_creator_on_settlement
  AFTER UPDATE ON public.loads
  FOR EACH ROW
  WHEN (
    NEW.pod_verified IS TRUE
    AND NEW.partner_commission_settled IS TRUE
    AND NEW.referral_code IS NOT NULL
    AND length(trim(NEW.referral_code)) > 0
  )
  EXECUTE FUNCTION public.fn_credit_creator_on_settlement();

-- =============================================================================
-- 7. ROW LEVEL SECURITY (RLS) POLICIES
-- =============================================================================

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.driver_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.driver_live_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creators ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_earnings ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 7.1 app_settings Policies
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS admin_all_app_settings ON public.app_settings;
CREATE POLICY admin_all_app_settings
  ON public.app_settings
  FOR ALL
  TO authenticated, service_role
  USING (public.is_zuggi_admin())
  WITH CHECK (public.is_zuggi_admin());

DROP POLICY IF EXISTS authenticated_read_app_settings ON public.app_settings;
CREATE POLICY authenticated_read_app_settings
  ON public.app_settings
  FOR SELECT
  TO authenticated
  USING (key IN ('platform_commission', 'referral_program'));

-- -----------------------------------------------------------------------------
-- 7.2 driver_profiles Policies
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS admin_all_driver_profiles ON public.driver_profiles;
CREATE POLICY admin_all_driver_profiles
  ON public.driver_profiles
  FOR ALL
  TO authenticated, service_role
  USING (public.is_zuggi_admin())
  WITH CHECK (public.is_zuggi_admin());

DROP POLICY IF EXISTS driver_select_own_profile ON public.driver_profiles;
CREATE POLICY driver_select_own_profile
  ON public.driver_profiles
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS driver_insert_own_profile ON public.driver_profiles;
CREATE POLICY driver_insert_own_profile
  ON public.driver_profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND kyc_status = 'PENDING'
    AND has_unpaid_commission = FALSE
    AND pending_commission_amount = 0
  );

DROP POLICY IF EXISTS driver_update_own_profile ON public.driver_profiles;
CREATE POLICY driver_update_own_profile
  ON public.driver_profiles
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 7.3 vehicles Policies
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS admin_all_vehicles ON public.vehicles;
CREATE POLICY admin_all_vehicles
  ON public.vehicles
  FOR ALL
  TO authenticated, service_role
  USING (public.is_zuggi_admin())
  WITH CHECK (public.is_zuggi_admin());

DROP POLICY IF EXISTS owner_or_driver_select_vehicles ON public.vehicles;
CREATE POLICY owner_or_driver_select_vehicles
  ON public.vehicles
  FOR SELECT
  TO authenticated
  USING (owner_id = auth.uid() OR assigned_driver_id = auth.uid());

DROP POLICY IF EXISTS owner_insert_own_vehicle ON public.vehicles;
CREATE POLICY owner_insert_own_vehicle
  ON public.vehicles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    owner_id = auth.uid()
    AND kyc_status = 'PENDING'
    AND is_available_for_loads = FALSE
  );

DROP POLICY IF EXISTS owner_update_own_vehicle ON public.vehicles;
CREATE POLICY owner_update_own_vehicle
  ON public.vehicles
  FOR UPDATE
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS owner_delete_own_vehicle ON public.vehicles;
CREATE POLICY owner_delete_own_vehicle
  ON public.vehicles
  FOR DELETE
  TO authenticated
  USING (owner_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 7.4 loads Policies
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS admin_all_loads ON public.loads;
CREATE POLICY admin_all_loads
  ON public.loads
  FOR ALL
  TO authenticated, service_role
  USING (public.is_zuggi_admin())
  WITH CHECK (public.is_zuggi_admin());

DROP POLICY IF EXISTS customer_select_own_loads ON public.loads;
CREATE POLICY customer_select_own_loads
  ON public.loads
  FOR SELECT
  TO authenticated
  USING (customer_id = auth.uid());

DROP POLICY IF EXISTS customer_insert_own_loads ON public.loads;
CREATE POLICY customer_insert_own_loads
  ON public.loads
  FOR INSERT
  TO authenticated
  WITH CHECK (
    customer_id = auth.uid()
    AND pod_verified = FALSE
    AND partner_commission_settled = FALSE
  );

DROP POLICY IF EXISTS driver_select_assigned_loads ON public.loads;
CREATE POLICY driver_select_assigned_loads
  ON public.loads
  FOR SELECT
  TO authenticated
  USING (assigned_driver_id = auth.uid());

-- Drivers can ONLY update trip status & POD photo on loads assigned to them
-- (column restrictions enforced atomically by trg_loads_protect_update)
DROP POLICY IF EXISTS driver_update_assigned_loads ON public.loads;
CREATE POLICY driver_update_assigned_loads
  ON public.loads
  FOR UPDATE
  TO authenticated
  USING (assigned_driver_id = auth.uid())
  WITH CHECK (assigned_driver_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 7.5 driver_live_locations Policies
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS admin_all_driver_live_locations ON public.driver_live_locations;
CREATE POLICY admin_all_driver_live_locations
  ON public.driver_live_locations
  FOR ALL
  TO authenticated, service_role
  USING (public.is_zuggi_admin())
  WITH CHECK (public.is_zuggi_admin());

DROP POLICY IF EXISTS driver_select_own_live_location ON public.driver_live_locations;
CREATE POLICY driver_select_own_live_location
  ON public.driver_live_locations
  FOR SELECT
  TO authenticated
  USING (driver_id = auth.uid());

DROP POLICY IF EXISTS driver_insert_own_live_location ON public.driver_live_locations;
CREATE POLICY driver_insert_own_live_location
  ON public.driver_live_locations
  FOR INSERT
  TO authenticated
  WITH CHECK (
    driver_id = auth.uid()
    AND (
      load_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.loads l
        WHERE l.id = driver_live_locations.load_id
          AND l.assigned_driver_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS driver_update_own_live_location ON public.driver_live_locations;
CREATE POLICY driver_update_own_live_location
  ON public.driver_live_locations
  FOR UPDATE
  TO authenticated
  USING (driver_id = auth.uid())
  WITH CHECK (
    driver_id = auth.uid()
    AND (
      load_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.loads l
        WHERE l.id = driver_live_locations.load_id
          AND l.assigned_driver_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS customer_select_assigned_driver_location ON public.driver_live_locations;
CREATE POLICY customer_select_assigned_driver_location
  ON public.driver_live_locations
  FOR SELECT
  TO authenticated
  USING (
    load_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.loads l
      WHERE l.id = driver_live_locations.load_id
        AND l.customer_id = auth.uid()
    )
  );

-- -----------------------------------------------------------------------------
-- 7.6 creators Policies (Strict Read-Only Own Profile for Creators; Full Admin)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS admin_all_creators ON public.creators;
CREATE POLICY admin_all_creators
  ON public.creators
  FOR ALL
  TO authenticated, service_role
  USING (public.is_zuggi_admin())
  WITH CHECK (public.is_zuggi_admin());

DROP POLICY IF EXISTS creator_select_own_profile ON public.creators;
CREATE POLICY creator_select_own_profile
  ON public.creators
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 7.7 creator_earnings Policies (Strict Read-Only Own Rows for Creators; Full Admin)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS admin_all_creator_earnings ON public.creator_earnings;
CREATE POLICY admin_all_creator_earnings
  ON public.creator_earnings
  FOR ALL
  TO authenticated, service_role
  USING (public.is_zuggi_admin())
  WITH CHECK (public.is_zuggi_admin());

DROP POLICY IF EXISTS creator_select_own_earnings ON public.creator_earnings;
CREATE POLICY creator_select_own_earnings
  ON public.creator_earnings
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.creators c
      WHERE c.id = creator_earnings.creator_id
        AND c.user_id = auth.uid()
    )
  );

COMMIT;
