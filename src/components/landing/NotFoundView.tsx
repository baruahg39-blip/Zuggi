import React, { useEffect } from 'react';
import { ArrowLeft, ArrowRight, Compass, MessageCircle, PlusCircle } from 'lucide-react';
import { SEO_LANDING_PAGES } from '../../data/seoLandingPages';
import { getCustomerWhatsAppLoadUrl } from '../../constants/whatsapp';
import { applyClientSeo, navigateSpa } from '../../utils/seo';

interface NotFoundViewProps {
  pathname: string;
  onPostLoad?: () => void;
}

export const NotFoundView: React.FC<NotFoundViewProps> = ({ pathname, onPostLoad }) => {
  const whatsappUrl = getCustomerWhatsAppLoadUrl();

  useEffect(() => {
    applyClientSeo({
      title: 'Page Not Found (404) | Zuggi Freight',
      description:
        'The requested page could not be found on Zuggi.in. Return to the homepage, post a commercial load, or connect directly on WhatsApp.',
      canonicalPath: null,
      ogType: 'website',
      robots: 'noindex, follow',
      jsonLd: null
    });
  }, [pathname]);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 sm:py-20 space-y-10">
      <div className="bg-white rounded-3xl border border-[#E6DCE4] p-8 sm:p-12 text-center space-y-6">
        <div className="w-14 h-14 rounded-2xl bg-[#FFF0F6] text-[#E83E83] flex items-center justify-center mx-auto">
          <Compass className="w-7 h-7" />
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-center gap-2 text-xs font-medium text-slate-500">
            <span className="font-mono font-bold text-[#E83E83] tabular-nums">404</span>
            <span aria-hidden="true">·</span>
            <span>Route Not Found</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold text-[#171318] tracking-tight text-balance">
            We couldn&apos;t find this route on Zuggi
          </h1>
          <p className="text-sm sm:text-base text-[#5E5861] max-w-xl mx-auto leading-relaxed">
            The address <span className="font-mono text-[#171318] font-semibold break-all">{pathname}</span> may have moved or been mistyped. Jump back to the homepage, post a truck requirement directly, or reach our Guwahati dispatch desk on WhatsApp.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center gap-3 pt-2">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigateSpa('/');
            }}
            className="min-h-[48px] px-6 py-3 rounded-xl bg-[#171318] hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Go to Homepage</span>
          </a>

          <button
            type="button"
            onClick={() => {
              if (onPostLoad) {
                onPostLoad();
              } else {
                navigateSpa('/');
              }
            }}
            className="min-h-[48px] px-6 py-3 rounded-xl bg-[#E83E83] hover:bg-[#D62D72] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Post a Load</span>
          </button>

          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[48px] px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition whitespace-nowrap"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Post Load on WhatsApp</span>
          </a>
        </div>
      </div>

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-bold text-[#171318]">
            Popular Northeast &amp; Assam Freight Pages
          </h2>
          <a
            href="/corridors"
            onClick={(e) => {
              e.preventDefault();
              navigateSpa('/corridors');
            }}
            className="text-xs font-semibold text-[#E83E83] hover:underline whitespace-nowrap"
          >
            All Corridors
          </a>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {SEO_LANDING_PAGES.map((page) => (
            <a
              key={page.slug}
              href={page.slug}
              onClick={(e) => {
                e.preventDefault();
                navigateSpa(page.slug);
              }}
              className="bg-white rounded-2xl border border-slate-200 hover:border-[#E83E83] p-4 transition-colors flex items-center justify-between gap-2 text-sm font-semibold text-[#171318] min-h-[52px]"
            >
              <span className="truncate">{page.shortLabel}</span>
              <ArrowRight className="w-4 h-4 text-[#E83E83] shrink-0" />
            </a>
          ))}
        </div>
      </section>
    </div>
  );
};
