import React from 'react';
import { ShieldCheck, Award } from 'lucide-react';
import type { PartnerTier } from '../../services/trustClient';

interface VerifiedPartnerBadgeProps {
  badgeActive?: boolean;
  tier?: PartnerTier;
  compact?: boolean;
}

export const VerifiedPartnerBadge: React.FC<VerifiedPartnerBadgeProps> = ({
  badgeActive = false,
  tier,
  compact = false
}) => {
  if (!badgeActive && (!tier || tier === 'Standard Partner')) {
    return null;
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {badgeActive && (
        <span
          className={`inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold ${
            compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]'
          }`}
          title="Documents, identity, and vehicle information verified by Zuggi Admin"
        >
          <ShieldCheck className={compact ? 'w-3 h-3 text-emerald-600' : 'w-3.5 h-3.5 text-emerald-600'} />
          Zuggi Verified Partner
        </span>
      )}
      {tier && tier !== 'Standard Partner' && (
        <span
          className={`inline-flex items-center gap-1 rounded-full border font-bold ${
            tier === 'Premium Partner'
              ? 'bg-amber-50 border-amber-300 text-amber-800'
              : 'bg-pink-50 border-pink-200 text-[#E83E83]'
          } ${compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]'}`}
          title={`Performance-based tier: ${tier}`}
        >
          <Award className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
          {tier}
        </span>
      )}
    </span>
  );
};
