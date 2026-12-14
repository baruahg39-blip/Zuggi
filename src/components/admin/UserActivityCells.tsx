import React from 'react';
import { formatLastLoginIST, getLastSeenDisplay } from '../../utils/activityTime';

interface LastLoginCellProps {
  timestamp?: string | null;
  className?: string;
}

export const LastLoginCell: React.FC<LastLoginCellProps> = ({ timestamp, className = '' }) => {
  const formatted = formatLastLoginIST(timestamp);
  if (formatted === '—') {
    return (
      <span className={`text-slate-400 text-[11px] whitespace-nowrap ${className}`} title="Never signed in">
        —
      </span>
    );
  }
  return (
    <span
      className={`font-mono text-[11px] text-slate-700 whitespace-nowrap tabular-nums ${className}`}
      title={`Last Login (IST): ${formatted}`}
    >
      {formatted}
    </span>
  );
};

interface LastSeenBadgeProps {
  timestamp?: string | null;
  nowMs?: number;
  className?: string;
}

export const LastSeenBadge: React.FC<LastSeenBadgeProps> = ({
  timestamp,
  nowMs,
  className = ''
}) => {
  const info = getLastSeenDisplay(timestamp, nowMs);

  if (info.isOnline) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap ${className}`}
        title={info.exactIST ? `Active now · Last seen ${info.exactIST} IST` : 'Online'}
      >
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
        Online
      </span>
    );
  }

  if (info.label === '—') {
    return (
      <span className={`text-slate-400 text-[11px] whitespace-nowrap ${className}`} title="No activity recorded">
        —
      </span>
    );
  }

  return (
    <span
      className={`text-[11px] font-medium text-slate-600 whitespace-nowrap ${className}`}
      title={info.exactIST ? `Last seen ${info.exactIST} IST` : info.label}
    >
      {info.label}
    </span>
  );
};
