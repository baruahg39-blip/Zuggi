import React from 'react';
import {
  CustomerWhatsAppLoadPrefill,
  getCustomerWhatsAppLoadUrl
} from '../../constants/whatsapp';

export const WhatsAppIcon: React.FC<{ className?: string }> = ({
  className = 'w-5 h-5'
}) => (
  <svg
    viewBox="0 0 32 32"
    fill="currentColor"
    aria-hidden="true"
    className={className}
  >
    <path d="M16.004 3.2c-7.06 0-12.8 5.736-12.8 12.796 0 2.256.592 4.46 1.716 6.4L3.1 28.9l6.672-1.748a12.76 12.76 0 0 0 6.232 1.624h.004c7.056 0 12.792-5.736 12.792-12.796 0-3.416-1.332-6.628-3.748-9.04A12.714 12.714 0 0 0 16.004 3.2Zm0 23.416h-.004a10.614 10.614 0 0 1-5.412-1.48l-.388-.232-3.96 1.036 1.056-3.86-.252-.4a10.578 10.578 0 0 1-1.628-5.684c0-5.868 4.772-10.64 10.644-10.64 2.84 0 5.512 1.108 7.52 3.116a10.576 10.576 0 0 1 3.116 7.524c-.004 5.868-4.776 10.62-10.692 10.62Zm5.832-7.96c-.32-.16-1.892-.932-2.184-1.04-.292-.108-.504-.16-.716.16-.212.32-.824 1.04-1.012 1.252-.188.212-.372.24-.692.08-.32-.16-1.348-.496-2.568-1.584-.948-.848-1.588-1.896-1.776-2.216-.188-.32-.02-.492.14-.652.144-.144.32-.372.48-.56.16-.188.212-.32.32-.532.108-.212.052-.4-.028-.56-.08-.16-.716-1.728-.984-2.368-.26-.62-.524-.536-.716-.548-.188-.008-.4-.012-.612-.012s-.56.08-.852.4c-.292.32-1.12 1.092-1.12 2.664s1.148 3.092 1.308 3.304c.16.212 2.256 3.448 5.468 4.832.764.332 1.36.528 1.824.676.768.244 1.464.208 2.016.128.616-.092 1.892-.772 2.16-1.52.268-.744.268-1.384.188-1.52-.08-.132-.292-.212-.612-.372Z" />
  </svg>
);

interface FloatingWhatsAppButtonProps {
  prefill?: CustomerWhatsAppLoadPrefill;
  hasBottomNav?: boolean;
}

export const FloatingWhatsAppButton: React.FC<FloatingWhatsAppButtonProps> = ({
  prefill,
  hasBottomNav = false
}) => {
  const href = getCustomerWhatsAppLoadUrl(prefill);

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Post Load on WhatsApp"
      className={`fixed right-4 sm:right-6 z-40 inline-flex items-center gap-2.5 pl-3.5 pr-4 sm:pr-5 py-3 rounded-full bg-[#25D366] hover:bg-[#1ebe5d] active:scale-[0.98] text-white font-extrabold text-xs sm:text-sm shadow-lg shadow-emerald-900/25 border border-white/25 transition-all ${
        hasBottomNav ? 'bottom-20 md:bottom-6' : 'bottom-5 sm:bottom-6'
      }`}
    >
      <span className="w-7 h-7 rounded-full bg-white/15 flex items-center justify-center shrink-0">
        <WhatsAppIcon className="w-5 h-5 text-white" />
      </span>
      <span className="whitespace-nowrap">Post Load on WhatsApp</span>
    </a>
  );
};
