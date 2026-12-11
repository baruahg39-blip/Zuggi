import React from 'react';
import { IndianRupee, ShieldCheck } from 'lucide-react';
import {
  formatInrExact,
  type TripEscrowLedger,
  type EscrowPayoutTranche,
  type FleetVendorSummary
} from '../../services/escrowClient';

interface FleetEscrowTimelineCardProps {
  tripId: string;
  totalFreightInr: number;
  ledger: TripEscrowLedger | null;
  tranches: EscrowPayoutTranche[];
  vendor?: FleetVendorSummary | null;
  tripLoaded?: boolean;
  tripDelivered?: boolean;
  onLedgerUpdated?: (ledger: TripEscrowLedger, tranches: EscrowPayoutTranche[]) => void;
  title?: string;
  compact?: boolean;
}

export const FleetEscrowTimelineCard: React.FC<FleetEscrowTimelineCardProps> = ({
  totalFreightInr,
  ledger,
  title = 'Trip Freight & Platform Commission',
  compact = false
}) => {
  const freight = ledger?.total_freight_inr || totalFreightInr || 0;
  const commission = ledger?.platform_fee_inr || Math.round(freight * 0.05);

  return (
    <section className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
      <div className={`${compact ? 'px-4 py-3' : 'px-5 py-4'} border-b border-slate-100 flex flex-wrap items-center justify-between gap-2`}>
        <div className="flex items-center gap-2">
          <IndianRupee className="w-4 h-4 text-[#F97316]" />
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        </div>
        <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
          Direct Shipper Settlement
        </span>
      </div>

      <div className={`${compact ? 'p-4' : 'p-5'} space-y-3`}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <span className="text-xs text-slate-500 block">Total Trip Freight</span>
            <div className="mt-1 text-lg font-bold text-slate-900 font-mono tabular-nums">
              {formatInrExact(freight)}
            </div>
          </div>
          <div className="rounded-lg border border-orange-200 bg-orange-50/60 p-3">
            <span className="text-xs text-orange-800 block">Zuggi Platform Commission</span>
            <div className="mt-1 text-lg font-bold text-[#F97316] font-mono tabular-nums">
              {formatInrExact(commission)}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-1">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span>Collect freight directly from shipper/consignee and settle platform commission via Zuggi UPI.</span>
        </div>
      </div>
    </section>
  );
};
