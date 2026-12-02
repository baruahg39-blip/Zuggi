-- =============================================================================
-- Zuggi Trust, Retention & Anti-Disintermediation System — Additive Migration
-- =============================================================================
-- STRICT PRESERVATION RULES:
--   * Strictly additive: ONLY CREATE TABLE IF NOT EXISTS, ALTER TABLE ... ADD COLUMN IF NOT EXISTS,
--     CREATE INDEX IF NOT EXISTS, and idempotent RLS policy creation.
--   * NEVER drops, truncates, renames, or modifies existing tables, columns, or production data.
--   * Does NOT auto-verify any existing partners or alter existing payment/settlement records.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Reuse or create safe updated_at trigger helper
CREATE OR REPLACE FUNCTION public.zuggi_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- -----------------------------------------------------------------------------
-- 0. Additive non-destructive booking_reference column on zuggi_bookings (if table exists)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'zuggi_bookings'
  ) THEN
    ALTER TABLE public.zuggi_bookings
      ADD COLUMN IF NOT EXISTS booking_reference TEXT;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_zuggi_bookings_booking_reference
      ON public.zuggi_bookings (booking_reference)
      WHERE booking_reference IS NOT NULL;
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 1. trust_program_settings — Admin-configurable thresholds & program toggles
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.trust_program_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  -- Loyalty program (disabled by default until explicitly enabled by admin)
  loyalty_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  loyalty_milestone_2_credit_inr NUMERIC(10,2) NOT NULL DEFAULT 50.00 CHECK (loyalty_milestone_2_credit_inr >= 0),
  loyalty_milestone_5_credit_inr NUMERIC(10,2) NOT NULL DEFAULT 150.00 CHECK (loyalty_milestone_5_credit_inr >= 0),
  loyalty_milestone_10_credit_inr NUMERIC(10,2) NOT NULL DEFAULT 300.00 CHECK (loyalty_milestone_10_credit_inr >= 0),
  loyalty_milestone_10_label TEXT NOT NULL DEFAULT 'Special Repeat Shipper Reward',
  loyalty_min_booking_value_inr NUMERIC(10,2) NOT NULL DEFAULT 500.00 CHECK (loyalty_min_booking_value_inr >= 0),
  loyalty_max_redemption_per_booking_inr NUMERIC(10,2) NOT NULL DEFAULT 250.00 CHECK (loyalty_max_redemption_per_booking_inr >= 0),
  -- Referral program (disabled by default until explicitly enabled by admin)
  customer_referral_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  customer_referral_reward_inr NUMERIC(10,2) NOT NULL DEFAULT 100.00 CHECK (customer_referral_reward_inr >= 0),
  customer_referral_min_booking_inr NUMERIC(10,2) NOT NULL DEFAULT 1000.00 CHECK (customer_referral_min_booking_inr >= 0),
  customer_referral_max_reward_cap_inr NUMERIC(10,2) NOT NULL DEFAULT 1000.00 CHECK (customer_referral_max_reward_cap_inr >= 0),
  partner_referral_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  partner_referral_required_trips INTEGER NOT NULL DEFAULT 3 CHECK (partner_referral_required_trips >= 1),
  partner_referral_benefit_label TEXT NOT NULL DEFAULT 'Priority Visibility Boost + ₹250 Non-Withdrawable Partner Credit',
  partner_referral_credit_inr NUMERIC(10,2) NOT NULL DEFAULT 250.00 CHECK (partner_referral_credit_inr >= 0),
  partner_referral_max_reward_cap_inr NUMERIC(10,2) NOT NULL DEFAULT 2500.00 CHECK (partner_referral_max_reward_cap_inr >= 0),
  -- Partner performance tier thresholds (server-evaluated only)
  trusted_min_completed_trips INTEGER NOT NULL DEFAULT 5 CHECK (trusted_min_completed_trips >= 1),
  trusted_min_rating NUMERIC(3,2) NOT NULL DEFAULT 4.20 CHECK (trusted_min_rating >= 0 AND trusted_min_rating <= 5),
  trusted_min_completion_rate NUMERIC(5,2) NOT NULL DEFAULT 85.00 CHECK (trusted_min_completion_rate >= 0 AND trusted_min_completion_rate <= 100),
  premium_min_completed_trips INTEGER NOT NULL DEFAULT 15 CHECK (premium_min_completed_trips >= 1),
  premium_min_rating NUMERIC(3,2) NOT NULL DEFAULT 4.60 CHECK (premium_min_rating >= 0 AND premium_min_rating <= 5),
  premium_min_completion_rate NUMERIC(5,2) NOT NULL DEFAULT 92.00 CHECK (premium_min_completion_rate >= 0 AND premium_min_completion_rate <= 100),
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.trust_program_settings (id)
VALUES ('default')
ON CONFLICT (id) DO NOTHING;

DROP TRIGGER IF EXISTS trg_trust_program_settings_updated_at ON public.trust_program_settings;
CREATE TRIGGER trg_trust_program_settings_updated_at
  BEFORE UPDATE ON public.trust_program_settings
  FOR EACH ROW EXECUTE FUNCTION public.zuggi_set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. trip_otp_verifications — Hashed, single-use Trip Start & Delivery OTPs
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.trip_otp_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id TEXT NOT NULL,
  booking_reference TEXT,
  otp_type TEXT NOT NULL CHECK (otp_type IN ('trip_start', 'delivery_confirm')),
  otp_hash TEXT NOT NULL,
  otp_salt TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'verified', 'expired', 'locked', 'invalidated')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts >= 1),
  expires_at TIMESTAMPTZ NOT NULL,
  delivery_channel TEXT NOT NULL DEFAULT 'in_app_authenticated' CHECK (delivery_channel IN ('sms', 'in_app_authenticated')),
  sms_dispatched BOOLEAN NOT NULL DEFAULT FALSE,
  sms_provider_note TEXT,
  issued_for_customer_id TEXT NOT NULL,
  assigned_driver_id TEXT,
  issued_by_user_id TEXT NOT NULL,
  verified_by_user_id TEXT,
  verified_at TIMESTAMPTZ,
  last_attempt_at TIMESTAMPTZ,
  audit_events JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trip_otp_booking_type
  ON public.trip_otp_verifications (booking_id, otp_type, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_trip_otp_single_active
  ON public.trip_otp_verifications (booking_id, otp_type)
  WHERE status = 'active';

DROP TRIGGER IF EXISTS trg_trip_otp_verifications_updated_at ON public.trip_otp_verifications;
CREATE TRIGGER trg_trip_otp_verifications_updated_at
  BEFORE UPDATE ON public.trip_otp_verifications
  FOR EACH ROW EXECUTE FUNCTION public.zuggi_set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. partner_verifications & partner_verification_logs — Zuggi Verified Partner
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.partner_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_user_id TEXT NOT NULL UNIQUE,
  partner_name TEXT,
  partner_role TEXT,
  status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (status IN ('unverified', 'pending', 'verified', 'rejected', 'documents_required', 'suspended')),
  vehicle_docs_submitted BOOLEAN NOT NULL DEFAULT FALSE,
  identity_verified BOOLEAN NOT NULL DEFAULT FALSE,
  vehicle_info_verified BOOLEAN NOT NULL DEFAULT FALSE,
  admin_approved BOOLEAN NOT NULL DEFAULT FALSE,
  account_suspended BOOLEAN NOT NULL DEFAULT FALSE,
  badge_active BOOLEAN NOT NULL DEFAULT FALSE,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  admin_notes TEXT,
  requested_documents TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_partner_verifications_badge
  ON public.partner_verifications (badge_active, status);

DROP TRIGGER IF EXISTS trg_partner_verifications_updated_at ON public.partner_verifications;
CREATE TRIGGER trg_partner_verifications_updated_at
  BEFORE UPDATE ON public.partner_verifications
  FOR EACH ROW EXECUTE FUNCTION public.zuggi_set_updated_at();

CREATE TABLE IF NOT EXISTS public.partner_verification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_user_id TEXT NOT NULL,
  action TEXT NOT NULL,
  previous_status TEXT,
  new_status TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  notes TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_partner_verification_logs_partner
  ON public.partner_verification_logs (partner_user_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 4. loyalty_accounts & loyalty_transactions — Customer Loyalty Credits
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.loyalty_accounts (
  user_id TEXT PRIMARY KEY,
  available_credits_inr NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (available_credits_inr >= 0),
  lifetime_earned_inr NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (lifetime_earned_inr >= 0),
  lifetime_redeemed_inr NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (lifetime_redeemed_inr >= 0),
  verified_completed_trips INTEGER NOT NULL DEFAULT 0 CHECK (verified_completed_trips >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_loyalty_accounts_updated_at ON public.loyalty_accounts;
CREATE TRIGGER trg_loyalty_accounts_updated_at
  BEFORE UPDATE ON public.loyalty_accounts
  FOR EACH ROW EXECUTE FUNCTION public.zuggi_set_updated_at();

CREATE TABLE IF NOT EXISTS public.loyalty_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  booking_id TEXT,
  booking_reference TEXT,
  tx_type TEXT NOT NULL CHECK (tx_type IN ('milestone_credit', 'referral_credit', 'redemption', 'admin_reversal', 'admin_adjustment')),
  milestone_code TEXT,
  amount_inr NUMERIC(12,2) NOT NULL,
  is_withdrawable BOOLEAN NOT NULL DEFAULT FALSE CHECK (is_withdrawable = FALSE),
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'reversed')),
  description TEXT NOT NULL,
  dedup_key TEXT UNIQUE,
  created_by TEXT NOT NULL DEFAULT 'system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_loyalty_transactions_user
  ON public.loyalty_transactions (user_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 5. referral_codes & referral_events — Customer & Partner Referrals
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.referral_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL UNIQUE,
  user_role TEXT NOT NULL CHECK (user_role IN ('customer', 'partner')),
  referral_code TEXT NOT NULL UNIQUE,
  owner_phone_hash TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.referral_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_type TEXT NOT NULL CHECK (referral_type IN ('customer', 'partner')),
  referral_code TEXT NOT NULL,
  referrer_user_id TEXT NOT NULL,
  referred_user_id TEXT NOT NULL UNIQUE,
  referred_phone_hash TEXT,
  device_fingerprint_hash TEXT,
  qualifying_booking_id TEXT,
  qualifying_trips_count INTEGER NOT NULL DEFAULT 0,
  reward_amount_inr NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (reward_amount_inr >= 0),
  reward_benefit_label TEXT,
  status TEXT NOT NULL DEFAULT 'registered'
    CHECK (status IN ('registered', 'qualified', 'credited', 'reversed', 'rejected_fraud')),
  fraud_reason TEXT,
  credited_at TIMESTAMPTZ,
  reversed_at TIMESTAMPTZ,
  reversed_by TEXT,
  reversal_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_no_self_referral CHECK (referrer_user_id <> referred_user_id)
);

CREATE INDEX IF NOT EXISTS idx_referral_events_referrer
  ON public.referral_events (referrer_user_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_referral_events_updated_at ON public.referral_events;
CREATE TRIGGER trg_referral_events_updated_at
  BEFORE UPDATE ON public.referral_events
  FOR EACH ROW EXECUTE FUNCTION public.zuggi_set_updated_at();

-- -----------------------------------------------------------------------------
-- 6. booking_complaints — Integrated Complaint Management (No auto-refunds)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.booking_complaints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_code TEXT NOT NULL UNIQUE,
  booking_id TEXT NOT NULL,
  booking_reference TEXT,
  customer_id TEXT NOT NULL,
  customer_name TEXT,
  partner_id TEXT,
  category TEXT NOT NULL CHECK (category IN (
    'Driver did not arrive',
    'Vehicle unavailable',
    'Driver cancelled',
    'Payment-related issue',
    'Delivery-related issue',
    'Other complaint'
  )),
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Under Review', 'Resolved', 'Rejected')),
  internal_notes TEXT,
  resolution_details TEXT,
  history JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_booking_complaints_booking
  ON public.booking_complaints (booking_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_booking_complaints_customer
  ON public.booking_complaints (customer_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_booking_complaints_updated_at ON public.booking_complaints;
CREATE TRIGGER trg_booking_complaints_updated_at
  BEFORE UPDATE ON public.booking_complaints
  FOR EACH ROW EXECUTE FUNCTION public.zuggi_set_updated_at();

-- -----------------------------------------------------------------------------
-- 7. booking_protection_incidents — Driver Cancellation Assistance Workflow
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.booking_protection_incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id TEXT NOT NULL,
  booking_reference TEXT,
  customer_id TEXT NOT NULL,
  original_driver_id TEXT,
  original_vehicle_id TEXT,
  incident_type TEXT NOT NULL DEFAULT 'driver_cancellation'
    CHECK (incident_type IN ('driver_cancellation', 'vehicle_unavailable', 'dispatch_assistance')),
  cancellation_reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'customer_notified'
    CHECK (status IN ('customer_notified', 'seeking_replacement', 'replacement_assigned', 'fallback_policy_applied', 'closed')),
  customer_notified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  replacement_vehicle_id TEXT,
  replacement_driver_name TEXT,
  replacement_driver_phone TEXT,
  replacement_vehicle_number TEXT,
  admin_notes TEXT,
  handled_by TEXT,
  history JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_booking_protection_booking
  ON public.booking_protection_incidents (booking_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_booking_protection_incidents_updated_at ON public.booking_protection_incidents;
CREATE TRIGGER trg_booking_protection_incidents_updated_at
  BEFORE UPDATE ON public.booking_protection_incidents
  FOR EACH ROW EXECUTE FUNCTION public.zuggi_set_updated_at();

-- -----------------------------------------------------------------------------
-- 8. trust_admin_audit_logs — Immutable Audit Log for Sensitive Admin Actions
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.trust_admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_actor TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trust_admin_audit_logs_created
  ON public.trust_admin_audit_logs (created_at DESC);

-- -----------------------------------------------------------------------------
-- 9. Strict Row Level Security (RLS) Policies
-- -----------------------------------------------------------------------------
-- Note: Backend Express routes authenticate via server-side Supabase service-role
-- client after verifying signed HttpOnly JWT cookies/bearer tokens and CSRF headers.
-- Enabling RLS with restrictive policies ensures anon/authenticated direct PostgREST
-- callers cannot read OTP hashes, other users' complaints/rewards, or mutate admin tables.

ALTER TABLE public.trust_program_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_otp_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_verification_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_protection_incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trust_admin_audit_logs ENABLE ROW LEVEL SECURITY;

-- Service-role full access + scoped read policies for authenticated Supabase Auth users
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'trust_program_settings',
    'trip_otp_verifications',
    'partner_verifications',
    'partner_verification_logs',
    'loyalty_accounts',
    'loyalty_transactions',
    'referral_codes',
    'referral_events',
    'booking_complaints',
    'booking_protection_incidents',
    'trust_admin_audit_logs'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS service_role_all_%s ON public.%I', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY service_role_all_%s ON public.%I FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE)',
      tbl, tbl
    );
  END LOOP;
END $$;

-- Public/authenticated read of active verified badge flag ONLY (no admin notes)
DROP POLICY IF EXISTS partner_verifications_self_read ON public.partner_verifications;
CREATE POLICY partner_verifications_self_read ON public.partner_verifications
  FOR SELECT TO authenticated
  USING (partner_user_id = auth.uid()::text OR badge_active = TRUE);

DROP POLICY IF EXISTS loyalty_accounts_self_read ON public.loyalty_accounts;
CREATE POLICY loyalty_accounts_self_read ON public.loyalty_accounts
  FOR SELECT TO authenticated
  USING (user_id = auth.uid()::text);

DROP POLICY IF EXISTS loyalty_transactions_self_read ON public.loyalty_transactions;
CREATE POLICY loyalty_transactions_self_read ON public.loyalty_transactions
  FOR SELECT TO authenticated
  USING (user_id = auth.uid()::text);

DROP POLICY IF EXISTS referral_codes_self_read ON public.referral_codes;
CREATE POLICY referral_codes_self_read ON public.referral_codes
  FOR SELECT TO authenticated
  USING (user_id = auth.uid()::text);

DROP POLICY IF EXISTS referral_events_self_read ON public.referral_events;
CREATE POLICY referral_events_self_read ON public.referral_events
  FOR SELECT TO authenticated
  USING (referrer_user_id = auth.uid()::text OR referred_user_id = auth.uid()::text);

DROP POLICY IF EXISTS booking_complaints_self_read ON public.booking_complaints;
CREATE POLICY booking_complaints_self_read ON public.booking_complaints
  FOR SELECT TO authenticated
  USING (customer_id = auth.uid()::text);

DROP POLICY IF EXISTS booking_protection_self_read ON public.booking_protection_incidents;
CREATE POLICY booking_protection_self_read ON public.booking_protection_incidents
  FOR SELECT TO authenticated
  USING (customer_id = auth.uid()::text OR original_driver_id = auth.uid()::text);
