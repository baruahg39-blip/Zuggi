-- =============================================================================
-- Zuggi Transporter Commission Management System — Strictly Additive Migration
-- =============================================================================
-- BACKWARD-COMPATIBILITY & PRESERVATION RULES:
--   * Strictly additive: ONLY CREATE TABLE IF NOT EXISTS, CREATE INDEX IF NOT EXISTS,
--     CREATE OR REPLACE FUNCTION, and idempotent RLS policy creation.
--   * NEVER drops, truncates, renames, or alters any existing table, column, or row.
--   * Does NOT modify existing freight payment/escrow tables or user role columns.
--   * Does NOT invent GSTIN or registration numbers (left NULL/empty until configured by admin).
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION public.zuggi_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- -----------------------------------------------------------------------------
-- 1. transporter_commission_settings — Admin-configurable commission rules
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.transporter_commission_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  default_commission_rate_pct NUMERIC(5,2) NOT NULL DEFAULT 5.00
    CHECK (default_commission_rate_pct >= 0 AND default_commission_rate_pct <= 50),
  category_rates_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  transporter_overrides_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  grace_period_hours INTEGER NOT NULL DEFAULT 24
    CHECK (grace_period_hours >= 1 AND grace_period_hours <= 720),
  gst_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  gst_rate_pct NUMERIC(5,2) NOT NULL DEFAULT 18.00
    CHECK (gst_rate_pct >= 0 AND gst_rate_pct <= 28),
  sac_code TEXT NOT NULL DEFAULT '998599',
  allow_partial_payments BOOLEAN NOT NULL DEFAULT FALSE,
  -- Business invoice header details (NEVER invented; admin configures actual verified values)
  business_legal_name TEXT NOT NULL DEFAULT 'Zuggi Freight Marketplace',
  business_address TEXT NOT NULL DEFAULT '',
  business_gstin TEXT,
  business_pan TEXT,
  settlement_bank_name TEXT,
  settlement_bank_account TEXT,
  settlement_bank_ifsc TEXT,
  settlement_upi_id TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.transporter_commission_settings (id)
VALUES ('default')
ON CONFLICT (id) DO NOTHING;

DROP TRIGGER IF EXISTS trg_transporter_commission_settings_updated_at ON public.transporter_commission_settings;
CREATE TRIGGER trg_transporter_commission_settings_updated_at
  BEFORE UPDATE ON public.transporter_commission_settings
  FOR EACH ROW EXECUTE FUNCTION public.zuggi_set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. transporter_commission_agreements — Frozen commission rate per accepted booking
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.transporter_commission_agreements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id TEXT NOT NULL UNIQUE,
  load_id TEXT,
  transporter_id TEXT NOT NULL,
  transporter_name TEXT,
  driver_id TEXT,
  customer_id TEXT,
  customer_name TEXT,
  vehicle_category TEXT,
  agreed_freight_amount_inr NUMERIC(12,2) NOT NULL CHECK (agreed_freight_amount_inr > 0),
  frozen_commission_rate_pct NUMERIC(5,2) NOT NULL CHECK (frozen_commission_rate_pct >= 0 AND frozen_commission_rate_pct <= 50),
  estimated_commission_inr NUMERIC(12,2) NOT NULL CHECK (estimated_commission_inr >= 0),
  grace_period_hours INTEGER NOT NULL DEFAULT 24,
  terms_accepted BOOLEAN NOT NULL DEFAULT TRUE,
  terms_accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  terms_version TEXT NOT NULL DEFAULT 'v1-direct-freight-separate-commission',
  -- POD & delivery confirmation verification state
  pod_submitted BOOLEAN NOT NULL DEFAULT FALSE,
  pod_reference TEXT,
  pod_submitted_at TIMESTAMPTZ,
  pod_verified BOOLEAN NOT NULL DEFAULT FALSE,
  pod_verified_at TIMESTAMPTZ,
  delivery_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  delivery_confirmed_by TEXT,
  delivery_confirmed_at TIMESTAMPTZ,
  delivery_disputed BOOLEAN NOT NULL DEFAULT FALSE,
  delivery_dispute_reason TEXT,
  booking_cancelled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comm_agreements_transporter
  ON public.transporter_commission_agreements (transporter_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_transporter_commission_agreements_updated_at ON public.transporter_commission_agreements;
CREATE TRIGGER trg_transporter_commission_agreements_updated_at
  BEFORE UPDATE ON public.transporter_commission_agreements
  FOR EACH ROW EXECUTE FUNCTION public.zuggi_set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. transporter_commission_invoices — Unique commission invoice per booking
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.transporter_commission_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT NOT NULL UNIQUE,
  booking_id TEXT NOT NULL UNIQUE,
  agreement_id UUID REFERENCES public.transporter_commission_agreements(id) ON DELETE SET NULL,
  transporter_id TEXT NOT NULL,
  transporter_name TEXT,
  transporter_phone TEXT,
  transporter_gstin TEXT,
  customer_id TEXT,
  customer_name TEXT,
  driver_id TEXT,
  route_summary TEXT,
  -- Financial fields (commission billed separately; freight paid directly by customer)
  freight_amount_inr NUMERIC(12,2) NOT NULL CHECK (freight_amount_inr > 0),
  commission_rate_pct NUMERIC(5,2) NOT NULL CHECK (commission_rate_pct >= 0 AND commission_rate_pct <= 50),
  commission_amount_inr NUMERIC(12,2) NOT NULL CHECK (commission_amount_inr >= 0),
  gst_applicable BOOLEAN NOT NULL DEFAULT FALSE,
  gst_rate_pct NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  cgst_inr NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  sgst_inr NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  igst_inr NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  gst_amount_inr NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  total_payable_inr NUMERIC(12,2) NOT NULL CHECK (total_payable_inr >= 0),
  paid_amount_inr NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (paid_amount_inr >= 0),
  remaining_balance_inr NUMERIC(12,2) NOT NULL CHECK (remaining_balance_inr >= 0),
  sac_code TEXT NOT NULL DEFAULT '998599',
  pod_reference TEXT,
  status TEXT NOT NULL DEFAULT 'Pending Verification'
    CHECK (status IN (
      'Pending Verification',
      'Generated',
      'Payment Pending',
      'Overdue',
      'Paid',
      'Under Dispute',
      'Cancelled'
    )),
  invoice_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  due_date TIMESTAMPTZ NOT NULL,
  paid_at TIMESTAMPTZ,
  latest_payment_reference TEXT,
  dispute_reason TEXT,
  dispute_opened_by TEXT,
  dispute_opened_at TIMESTAMPTZ,
  dispute_resolution_note TEXT,
  cancelled_by TEXT,
  cancellation_reason TEXT,
  cancelled_at TIMESTAMPTZ,
  business_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comm_invoices_transporter_status
  ON public.transporter_commission_invoices (transporter_id, status, due_date);

CREATE INDEX IF NOT EXISTS idx_comm_invoices_status_due
  ON public.transporter_commission_invoices (status, due_date);

DROP TRIGGER IF EXISTS trg_transporter_commission_invoices_updated_at ON public.transporter_commission_invoices;
CREATE TRIGGER trg_transporter_commission_invoices_updated_at
  BEFORE UPDATE ON public.transporter_commission_invoices
  FOR EACH ROW EXECUTE FUNCTION public.zuggi_set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. transporter_commission_payments — Verified gateway & manual payment records
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.transporter_commission_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES public.transporter_commission_invoices(id) ON DELETE RESTRICT,
  invoice_number TEXT NOT NULL,
  booking_id TEXT NOT NULL,
  transporter_id TEXT NOT NULL,
  amount_inr NUMERIC(12,2) NOT NULL CHECK (amount_inr > 0),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('upi', 'payment_gateway', 'bank_transfer_neft_imps')),
  gateway_provider TEXT,
  gateway_order_id TEXT UNIQUE,
  gateway_payment_id TEXT,
  manual_reference_utr TEXT,
  webhook_event_id TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'initiated'
    CHECK (status IN ('initiated', 'pending_verification', 'verified', 'failed', 'rejected')),
  verified_on_backend BOOLEAN NOT NULL DEFAULT FALSE,
  verified_by TEXT,
  verified_at TIMESTAMPTZ,
  failure_or_rejection_reason TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comm_payments_invoice
  ON public.transporter_commission_payments (invoice_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_comm_payments_transporter
  ON public.transporter_commission_payments (transporter_id, status, created_at DESC);

DROP TRIGGER IF EXISTS trg_transporter_commission_payments_updated_at ON public.transporter_commission_payments;
CREATE TRIGGER trg_transporter_commission_payments_updated_at
  BEFORE UPDATE ON public.transporter_commission_payments
  FOR EACH ROW EXECUTE FUNCTION public.zuggi_set_updated_at();

-- -----------------------------------------------------------------------------
-- 5. transporter_commission_ledger — Immutable double-entry style commission ledger
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.transporter_commission_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transporter_id TEXT NOT NULL,
  invoice_id UUID REFERENCES public.transporter_commission_invoices(id) ON DELETE RESTRICT,
  payment_id UUID REFERENCES public.transporter_commission_payments(id) ON DELETE RESTRICT,
  booking_id TEXT,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('invoice_charge', 'payment_credit', 'invoice_cancellation', 'admin_adjustment')),
  debit_inr NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (debit_inr >= 0),
  credit_inr NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (credit_inr >= 0),
  running_outstanding_inr NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  description TEXT NOT NULL,
  dedup_key TEXT UNIQUE,
  created_by TEXT NOT NULL DEFAULT 'system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comm_ledger_transporter
  ON public.transporter_commission_ledger (transporter_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 6. transporter_commission_restrictions — Dedicated load-access restriction state
--    (NEVER alters existing user role or account verification status)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.transporter_commission_restrictions (
  transporter_id TEXT PRIMARY KEY,
  is_restricted BOOLEAN NOT NULL DEFAULT FALSE,
  restriction_reason TEXT,
  overdue_invoice_count INTEGER NOT NULL DEFAULT 0,
  overdue_amount_inr NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  restricted_at TIMESTAMPTZ,
  restored_at TIMESTAMPTZ,
  manual_override_active BOOLEAN NOT NULL DEFAULT FALSE,
  manual_override_by TEXT,
  manual_override_reason TEXT,
  manual_override_expires_at TIMESTAMPTZ,
  duplicate_evasion_flag BOOLEAN NOT NULL DEFAULT FALSE,
  duplicate_evasion_details TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_transporter_commission_restrictions_updated_at ON public.transporter_commission_restrictions;
CREATE TRIGGER trg_transporter_commission_restrictions_updated_at
  BEFORE UPDATE ON public.transporter_commission_restrictions
  FOR EACH ROW EXECUTE FUNCTION public.zuggi_set_updated_at();

-- -----------------------------------------------------------------------------
-- 7. transporter_commission_audit_logs — Immutable audit trail for all events
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.transporter_commission_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comm_audit_created
  ON public.transporter_commission_audit_logs (created_at DESC);

-- -----------------------------------------------------------------------------
-- 8. Transactional Payment Settlement Function (Atomic payment + invoice + ledger)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.settle_transporter_commission_payment(
  p_payment_id UUID,
  p_verified_by TEXT,
  p_gateway_payment_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_pay public.transporter_commission_payments%ROWTYPE;
  v_inv public.transporter_commission_invoices%ROWTYPE;
  v_new_paid NUMERIC(12,2);
  v_new_rem NUMERIC(12,2);
  v_new_status TEXT;
  v_outstanding NUMERIC(12,2);
  v_overdue_cnt INTEGER;
BEGIN
  SELECT * INTO v_pay
  FROM public.transporter_commission_payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'payment_not_found');
  END IF;

  IF v_pay.status = 'verified' THEN
    RETURN jsonb_build_object('ok', TRUE, 'idempotent', TRUE, 'invoice_id', v_pay.invoice_id);
  END IF;

  SELECT * INTO v_inv
  FROM public.transporter_commission_invoices
  WHERE id = v_pay.invoice_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'invoice_not_found');
  END IF;

  IF v_inv.status IN ('Paid', 'Cancelled') THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'invoice_already_closed');
  END IF;

  UPDATE public.transporter_commission_payments
  SET
    status = 'verified',
    verified_on_backend = TRUE,
    verified_by = p_verified_by,
    verified_at = NOW(),
    gateway_payment_id = COALESCE(p_gateway_payment_id, gateway_payment_id)
  WHERE id = p_payment_id;

  v_new_paid := LEAST(v_inv.total_payable_inr, v_inv.paid_amount_inr + v_pay.amount_inr);
  v_new_rem := GREATEST(0, v_inv.total_payable_inr - v_new_paid);
  v_new_status := CASE WHEN v_new_rem <= 0.01 THEN 'Paid' ELSE v_inv.status END;

  UPDATE public.transporter_commission_invoices
  SET
    paid_amount_inr = v_new_paid,
    remaining_balance_inr = v_new_rem,
    status = v_new_status,
    paid_at = CASE WHEN v_new_status = 'Paid' THEN NOW() ELSE paid_at END,
    latest_payment_reference = COALESCE(p_gateway_payment_id, v_pay.manual_reference_utr, v_pay.gateway_order_id)
  WHERE id = v_inv.id;

  SELECT COALESCE(SUM(remaining_balance_inr), 0)
  INTO v_outstanding
  FROM public.transporter_commission_invoices
  WHERE transporter_id = v_inv.transporter_id
    AND status IN ('Generated', 'Payment Pending', 'Overdue');

  INSERT INTO public.transporter_commission_ledger (
    transporter_id, invoice_id, payment_id, booking_id,
    entry_type, debit_inr, credit_inr, running_outstanding_inr,
    description, dedup_key, created_by
  ) VALUES (
    v_inv.transporter_id, v_inv.id, v_pay.id, v_inv.booking_id,
    'payment_credit', 0, v_pay.amount_inr, v_outstanding,
    format('Verified commission payment for invoice %s', v_inv.invoice_number),
    format('comm_pay_credit:%s', v_pay.id::text),
    p_verified_by
  ) ON CONFLICT (dedup_key) DO NOTHING;

  SELECT COUNT(*) INTO v_overdue_cnt
  FROM public.transporter_commission_invoices
  WHERE transporter_id = v_inv.transporter_id
    AND status = 'Overdue'
    AND remaining_balance_inr > 0.01;

  IF v_overdue_cnt = 0 THEN
    INSERT INTO public.transporter_commission_restrictions (
      transporter_id, is_restricted, restriction_reason, overdue_invoice_count, overdue_amount_inr, restored_at
    ) VALUES (
      v_inv.transporter_id, FALSE, NULL, 0, 0, NOW()
    )
    ON CONFLICT (transporter_id) DO UPDATE SET
      is_restricted = FALSE,
      restriction_reason = NULL,
      overdue_invoice_count = 0,
      overdue_amount_inr = 0,
      restored_at = NOW();
  END IF;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'idempotent', FALSE,
    'invoice_status', v_new_status,
    'remaining_balance_inr', v_new_rem,
    'outstanding_inr', v_outstanding,
    'access_restored', (v_overdue_cnt = 0)
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 9. Strict Row Level Security (RLS) Policies
-- -----------------------------------------------------------------------------
ALTER TABLE public.transporter_commission_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transporter_commission_agreements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transporter_commission_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transporter_commission_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transporter_commission_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transporter_commission_restrictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transporter_commission_audit_logs ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'transporter_commission_settings',
    'transporter_commission_agreements',
    'transporter_commission_invoices',
    'transporter_commission_payments',
    'transporter_commission_ledger',
    'transporter_commission_restrictions',
    'transporter_commission_audit_logs'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS service_role_all_%s ON public.%I', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY service_role_all_%s ON public.%I FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE)',
      tbl, tbl
    );
  END LOOP;
END $$;

-- Transporters may ONLY read their own commission records; customers & other transporters are blocked from reading/modifying them
DROP POLICY IF EXISTS comm_agreements_transporter_read ON public.transporter_commission_agreements;
CREATE POLICY comm_agreements_transporter_read ON public.transporter_commission_agreements
  FOR SELECT TO authenticated
  USING (transporter_id = auth.uid()::text);

DROP POLICY IF EXISTS comm_invoices_transporter_read ON public.transporter_commission_invoices;
CREATE POLICY comm_invoices_transporter_read ON public.transporter_commission_invoices
  FOR SELECT TO authenticated
  USING (transporter_id = auth.uid()::text);

DROP POLICY IF EXISTS comm_payments_transporter_read ON public.transporter_commission_payments;
CREATE POLICY comm_payments_transporter_read ON public.transporter_commission_payments
  FOR SELECT TO authenticated
  USING (transporter_id = auth.uid()::text);

DROP POLICY IF EXISTS comm_ledger_transporter_read ON public.transporter_commission_ledger;
CREATE POLICY comm_ledger_transporter_read ON public.transporter_commission_ledger
  FOR SELECT TO authenticated
  USING (transporter_id = auth.uid()::text);

DROP POLICY IF EXISTS comm_restrictions_transporter_read ON public.transporter_commission_restrictions;
CREATE POLICY comm_restrictions_transporter_read ON public.transporter_commission_restrictions
  FOR SELECT TO authenticated
  USING (transporter_id = auth.uid()::text);
