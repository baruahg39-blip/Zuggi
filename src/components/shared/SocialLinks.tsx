import React from 'react';

export const ZUGGI_SOCIAL_LINKS = {
  facebook: 'https://www.facebook.com/bookzuggi',
  linkedin: 'https://www.linkedin.com/company/bookzuggi'
} as const;

interface SocialLinksProps {
  className?: string;
}

export const SocialLinks: React.FC<SocialLinksProps> = ({ className = '' }) => {
  return (
    <div className={`flex items-center gap-2.5 ${className}`.trim()}>
      <a
        href={ZUGGI_SOCIAL_LINKS.facebook}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Follow Zuggi on Facebook"
        title="Zuggi on Facebook"
        className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 text-slate-300 hover:bg-[#1877F2] hover:border-[#1877F2] hover:text-white flex items-center justify-center transition-colors"
      >
        <svg
          className="w-4 h-4 fill-current"
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4.1v2.1H7.5v3h2.7V21h3.3z" />
        </svg>
      </a>
      <a
        href={ZUGGI_SOCIAL_LINKS.linkedin}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Follow Zuggi on LinkedIn"
        title="Zuggi on LinkedIn"
        className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 text-slate-300 hover:bg-[#0A66C2] hover:border-[#0A66C2] hover:text-white flex items-center justify-center transition-colors"
      >
        <svg
          className="w-4 h-4 fill-current"
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M6.94 8.5H3.56V19.5H6.94V8.5ZM5.25 3.5C4.14 3.5 3.25 4.39 3.25 5.5C3.25 6.6 4.14 7.5 5.25 7.5C6.35 7.5 7.25 6.6 7.25 5.5C7.25 4.39 6.35 3.5 5.25 3.5ZM20.44 13.02C20.44 9.88 18.76 8.22 16.16 8.22C14.37 8.22 13.48 9.21 13.02 9.93V8.5H9.65C9.7 9.46 9.65 19.5 9.65 19.5H13.02V13.36C13.02 13.03 13.05 12.7 13.15 12.46C13.42 11.8 14.03 11.11 15.07 11.11C16.41 11.11 17.06 12.13 17.06 13.63V19.5H20.44V13.02Z" />
        </svg>
      </a>
    </div>
  );
};
