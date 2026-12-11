import React from 'react';
import { ShieldCheck, CheckCircle2, Wallet } from 'lucide-react';
import {
  formatInrExact,
  type TripEscrowLedger,
  type EscrowPayoutTranche,
  type FleetVendorSummary
} from '../../services/escrowClient';

interface ShipperCheckoutBreakdownCardProps {
  tripId: string;
  totalFreightInr: number;
  driverId?: string;
  vendorName?: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  ledger: TripEscrowLedger | null;
  tranches: EscrowPayoutTranche[];
  vendor?: FleetVendorSummary | null;
  onLedgerUpdated?: (ledger: TripEscrowLedger, tranches: EscrowPayoutTranche[]) => void;
  compact?: boolean;
}

export const ShipperCheckoutBreakdownCard: React.FC<ShipperCheckoutBreakdownCardProps> = ({
  totalFreightInr,
  ledger,
  compact = false
}) => {
  const totalInr = ledger?.total_freight_inr || totalFreightInr || 0;

  return (
    <section className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
      <div className={`${compact ? 'px-4 py-3.5' : 'px-5 py-4'} border-b border-slate-100 flex flex-wrap items-center justify-between gap-2`}>
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#0B1120] text-white flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4 text-[#F97316]" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900 leading-tight">
              Freight Summary
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Zero Hidden Surcharges · Transparent Direct Settlement
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          <span>Direct Settlement / To-Pay on Delivery</span>
        </span>
      </div>

      <div className={`${compact ? 'p-4' : 'p-5'} space-y-3`}>
        <div className="flex items-baseline justify-between pb-3 border-b border-slate-100">
          <span className="text-sm font-semibold text-slate-600">Total Agreed Freight</span>
          <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums tracking-tight">
            {formatInrExact(totalInr)}
          </span>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <p className="text-xs text-slate-700 leading-relaxed">
            Settle the agreed freight directly with the assigned fleet partner upon safe delivery and e-POD confirmation. No online advance split required.
          </p>
        </div>
      </div>
    </section>
  );
};
