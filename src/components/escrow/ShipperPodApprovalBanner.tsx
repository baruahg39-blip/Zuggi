import React from 'react';
import { CheckCircle2, FileCheck2 } from 'lucide-react';
import {
  formatInrExact,
  type TripEscrowLedger,
  type EscrowPayoutTranche
} from '../../services/escrowClient';

interface ShipperPodApprovalBannerProps {
  tripId: string;
  ledger: TripEscrowLedger | null;
  tranches: EscrowPayoutTranche[];
  podUploadedFallback?: boolean;
  onLedgerUpdated?: (ledger: TripEscrowLedger, tranches: EscrowPayoutTranche[]) => void;
}

export const ShipperPodApprovalBanner: React.FC<ShipperPodApprovalBannerProps> = ({
  ledger,
  podUploadedFallback = false
}) => {
  if (!ledger && !podUploadedFallback) return null;

  const totalFreight = ledger?.total_freight_inr || 0;

  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
          <FileCheck2 className="w-5 h-5" />
        </div>
        <div>
          <h4 className="text-sm font-semibold text-emerald-950 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            <span>Proof of Delivery (e-POD) Recorded</span>
          </h4>
          <p className="text-xs text-emerald-800 mt-0.5">
            {totalFreight > 0
              ? `Total Agreed Freight: ${formatInrExact(totalFreight)} · Payment Mode: Direct Settlement / To-Pay on Delivery.`
              : 'Payment Mode: Direct Settlement / To-Pay on Delivery.'}
          </p>
        </div>
      </div>
    </div>
  );
};
