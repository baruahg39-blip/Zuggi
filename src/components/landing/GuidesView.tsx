import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calculator,
  CheckCircle2,
  ChevronDown,
  FileSpreadsheet,
  FileText,
  MapPin
} from 'lucide-react';
import {
  findSeoGuide,
  SEO_GUIDE_BY_SLUG,
  SEO_GUIDES,
  type SeoGuideArticle
} from '../../data/seoGuides';
import { SEO_LOCATION_BY_SLUG, SEO_LOCATIONS, type SeoCityHub } from '../../data/seoLocations';
import { applyClientSeo, CANONICAL_SITE_ORIGIN, navigateSpa } from '../../utils/seo';

interface GuidesViewProps {
  pathname: string;
  onOpenAuth: (role: 'customer' | 'driver' | 'admin') => void;
}

function buildGuideIndexJsonLd(indexPath: '/guide' | '/guides' = '/guides'): Record<string, any> {
  const origin = CANONICAL_SITE_ORIGIN;
  const canonicalUrl = `${origin}${indexPath}`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${canonicalUrl}#collection`,
        url: canonicalUrl,
        name:
          indexPath === '/guide'
            ? 'Logistics Guide & Freight Playbooks — Assam & Northeast | Zuggi'
            : 'Logistics Knowledge Hub & Freight Guides — Assam & Northeast India | Zuggi',
        description:
          'Practical B2B freight guides for shippers and transporters across Assam and Northeast India covering 2026 E-Way Bill rules, GTA GST (5% RCM vs 12% FCM), truck dimensions, and freight cost optimization.',
        inLanguage: 'en-IN',
        isPartOf: { '@id': `${origin}/#website` }
      },
      {
        '@type': 'ItemList',
        '@id': `${canonicalUrl}#itemlist`,
        name: 'Zuggi B2B Freight & Compliance Guides',
        numberOfItems: SEO_GUIDES.length,
        itemListElement: SEO_GUIDES.map((guide, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: guide.h1,
          url: `${origin}${guide.path}`
        }))
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${canonicalUrl}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
          { '@type': 'ListItem', position: 2, name: 'Logistics Knowledge Hub', item: canonicalUrl }
        ]
      }
    ]
  };
}

function buildGuideArticleJsonLd(guide: SeoGuideArticle, canonicalPathOverride?: string): Record<string, any> {
  const origin = CANONICAL_SITE_ORIGIN;
  const canonicalUrl = `${origin}${canonicalPathOverride || guide.path}`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        '@id': `${canonicalUrl}#article`,
        mainEntityOfPage: {
          '@type': 'WebPage',
          '@id': canonicalUrl
        },
        headline: guide.h1,
        description: guide.metaDescription,
        image: `${origin}/og-zuggi.jpg`,
        datePublished: guide.datePublished,
        dateModified: guide.dateModified,
        inLanguage: 'en-IN',
        articleSection: guide.category,
        author: {
          '@type': 'Organization',
          name: guide.authorName,
          url: `${origin}/`
        },
        publisher: {
          '@type': 'Organization',
          '@id': `${origin}/#organization`,
          name: 'Zuggi',
          url: `${origin}/`,
          logo: {
            '@type': 'ImageObject',
            url: `${origin}/pwa-512x512.png`
          }
        }
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${canonicalUrl}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
          { '@type': 'ListItem', position: 2, name: 'Logistics Guides', item: `${origin}/guides` },
          { '@type': 'ListItem', position: 3, name: guide.shortTitle, item: canonicalUrl }
        ]
      },
      {
        '@type': 'FAQPage',
        '@id': `${canonicalUrl}#faq`,
        mainEntity: guide.faqs.map((faq) => ({
          '@type': 'Question',
          name: faq.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: faq.answer
          }
        }))
      }
    ]
  };
}

export const GuidesView: React.FC<GuidesViewProps> = ({ pathname, onOpenAuth }) => {
  const guide = findSeoGuide(pathname);
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  const cleanPath = (pathname || '/guides').split('?')[0].split('#')[0].replace(/\/+$/, '').toLowerCase();

  useEffect(() => {
    setOpenFaqIndex(0);
    if (guide) {
      const canonicalPath = cleanPath.startsWith('/guide/') ? `/guide/${guide.slug}` : guide.path;
      applyClientSeo({
        title: guide.seoTitle,
        description: guide.metaDescription,
        canonicalPath,
        ogType: 'website',
        robots: 'index, follow, max-image-preview:large, max-snippet:-1',
        jsonLd: buildGuideArticleJsonLd(guide, canonicalPath)
      });
    } else {
      const indexPath: '/guide' | '/guides' = cleanPath === '/guide' ? '/guide' : '/guides';
      applyClientSeo({
        title:
          indexPath === '/guide'
            ? 'Logistics Guide & Freight Playbooks — Assam & Northeast | Zuggi'
            : 'Logistics Knowledge Hub & B2B Freight Guides — Northeast India | Zuggi',
        description:
          indexPath === '/guide'
            ? 'Step-by-step logistics guides for Guwahati & Northeast India shippers and fleet owners covering 2026 E-Way Bill limits, GTA GST (RCM vs FCM), truck dimensions, and direct booking.'
            : 'Actionable B2B freight guides for shippers and transporters in Assam & Northeast India: 2026 E-Way Bill limits, GTA GST (5% RCM vs 12% FCM), truck dimensions chart & cost reduction.',
        canonicalPath: indexPath,
        ogType: 'website',
        robots: 'index, follow, max-image-preview:large, max-snippet:-1',
        jsonLd: buildGuideIndexJsonLd(indexPath)
      });
    }
  }, [guide, cleanPath]);

  // --- VIEW A: /guides KNOWLEDGE HUB INDEX ---
  if (!guide) {
    const categories = ['All', ...Array.from(new Set(SEO_GUIDES.map((g) => g.category)))];
    const filteredGuides =
      activeCategory === 'All'
        ? SEO_GUIDES
        : SEO_GUIDES.filter((g) => g.category === activeCategory);

    return (
      <div className="w-full bg-[#F8F6F8] text-[#171318]">
        <section className="bg-[#171318] text-white border-b border-gray-800">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-16 space-y-6">
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-gray-400">
              <a
                href="/"
                onClick={(e) => {
                  e.preventDefault();
                  navigateSpa('/');
                }}
                className="hover:text-white transition-colors"
              >
                Home
              </a>
              <span aria-hidden="true">/</span>
              <span className="text-gray-200 font-medium">Logistics Knowledge Hub</span>
            </nav>

            <div className="max-w-3xl space-y-4">
              <p className="text-xs sm:text-sm font-semibold text-[#FF85B7]">
                Zuggi B2B Logistics Playbooks · Assam &amp; Northeast India
              </p>
              <h1
                className="font-black text-white tracking-tight leading-[1.1] text-balance"
                style={{ fontSize: 'clamp(2rem, 4vw, 3.25rem)' }}
              >
                Logistics Knowledge Hub &amp; Commercial Freight Guides
              </h1>
              <p className="text-sm sm:text-base text-gray-300 leading-relaxed">
                Practical compliance tables, GST invoicing formats, Indian truck load capacity charts, and freight cost-saving playbooks built for B2B shippers, C&amp;F agents, and fleet owners operating across Assam and the Seven Sisters.
              </p>
            </div>
          </div>
        </section>

        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-14">
          {/* Interactive Category Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-200 pb-5">
            <div className="flex flex-wrap items-center gap-1.5 p-1 bg-white border border-gray-200 rounded-xl">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                    activeCategory === cat
                      ? 'bg-[#171318] text-white'
                      : 'text-[#5E5861] hover:text-[#171318]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <p className="text-xs text-[#5E5861] font-mono tabular-nums">
              Showing {filteredGuides.length} of {SEO_GUIDES.length} B2B Guides
            </p>
          </div>

          {/* Guides Editorial Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {filteredGuides.map((item, idx) => (
              <article
                key={item.slug}
                className="bg-white rounded-3xl border border-gray-200 hover:border-[#E83E83] transition-colors p-6 sm:p-8 flex flex-col justify-between gap-6"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#5E5861]">
                    <span className="font-semibold text-[#E83E83]">{item.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.readTime}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">Updated Dec 2026</span>
                  </div>

                  <h2 className="text-xl sm:text-2xl font-black text-[#171318] leading-snug text-balance">
                    <a
                      href={item.path}
                      onClick={(e) => {
                        e.preventDefault();
                        navigateSpa(item.path);
                      }}
                      className="hover:text-[#E83E83] transition-colors"
                    >
                      0{idx + 1}. {item.h1}
                    </a>
                  </h2>

                  <p className="text-sm text-[#5E5861] leading-relaxed">{item.summary}</p>
                </div>

                <div className="pt-4 border-t border-gray-100 flex items-center justify-between gap-4">
                  <span className="text-xs text-[#5E5861]">
                    Includes reference tables &amp; checklists
                  </span>
                  <a
                    href={item.path}
                    onClick={(e) => {
                      e.preventDefault();
                      navigateSpa(item.path);
                    }}
                    className="inline-flex items-center gap-1.5 text-sm font-bold text-[#E83E83] hover:underline whitespace-nowrap shrink-0"
                  >
                    <span>Read Full Guide</span>
                    <ArrowRight className="w-4 h-4" />
                  </a>
                </div>
              </article>
            ))}
          </div>

          {/* Free Logistics Tools Spotlight */}
          <section className="space-y-5">
            <div className="space-y-1">
              <p className="text-xs font-mono font-semibold text-[#E83E83]">No-Login Utilities</p>
              <h2 className="text-2xl font-black text-[#171318]">
                Free Freight &amp; GST Paperwork Tools
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <a
                href="/tools/free-bilty-maker"
                onClick={(e) => {
                  e.preventDefault();
                  navigateSpa('/tools/free-bilty-maker');
                }}
                className="bg-white rounded-2xl border border-gray-200 hover:border-[#E83E83] p-6 space-y-2.5 transition-colors"
              >
                <FileText className="w-5 h-5 text-[#E83E83]" />
                <h3 className="text-base font-extrabold text-[#171318]">Free Online Bilty / LR Maker (PDF)</h3>
                <p className="text-xs sm:text-sm text-[#5E5861] leading-relaxed">
                  Create and download clean GST-ready Lorry Receipts (Consignment Notes) with vehicle, E-Way Bill, and freight fields.
                </p>
              </a>

              <a
                href="/tools/gst-freight-invoice"
                onClick={(e) => {
                  e.preventDefault();
                  navigateSpa('/tools/gst-freight-invoice');
                }}
                className="bg-white rounded-2xl border border-gray-200 hover:border-[#E83E83] p-6 space-y-2.5 transition-colors"
              >
                <FileSpreadsheet className="w-5 h-5 text-[#E83E83]" />
                <h3 className="text-base font-extrabold text-[#171318]">Free GST Freight Invoice Generator</h3>
                <p className="text-xs sm:text-sm text-[#5E5861] leading-relaxed">
                  Switch between 5% RCM and 5%/12% FCM under SAC 996511 with instant CGST/SGST/IGST math and A4 PDF export.
                </p>
              </a>

              <a
                href="/tools/freight-calculator"
                onClick={(e) => {
                  e.preventDefault();
                  navigateSpa('/tools/freight-calculator');
                }}
                className="bg-white rounded-2xl border border-gray-200 hover:border-[#E83E83] p-6 space-y-2.5 transition-colors"
              >
                <Calculator className="w-5 h-5 text-[#E83E83]" />
                <h3 className="text-base font-extrabold text-[#171318]">Truck Load &amp; Freight Cost Calculator</h3>
                <p className="text-xs sm:text-sm text-[#5E5861] leading-relaxed">
                  Pick origin, destination, and cargo weight to match the exact truck size, distance, transit hours, and fare range.
                </p>
              </a>
            </div>
          </section>

          {/* Northeast City Hubs Directory Strip */}
          <section className="space-y-4">
            <h2 className="text-xl font-black text-[#171318]">Northeast City Transport Hubs</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
              {SEO_LOCATIONS.map((loc) => (
                <a
                  key={loc.slug}
                  href={loc.path}
                  onClick={(e) => {
                    e.preventDefault();
                    navigateSpa(loc.path);
                  }}
                  className="bg-white rounded-2xl border border-gray-200 hover:border-[#E83E83] p-4 transition-colors"
                >
                  <p className="text-sm font-extrabold text-[#171318]">{loc.city}</p>
                  <p className="text-xs text-[#5E5861] mt-0.5">{loc.state}</p>
                </a>
              ))}
            </div>
          </section>
        </div>
      </div>
    );
  }

  // --- VIEW B: /guides/:slug LONG-FORM B2B GUIDE ARTICLE ---
  const relatedGuides = guide.relatedGuideSlugs
    .map((slug) => SEO_GUIDE_BY_SLUG[slug])
    .filter((g): g is SeoGuideArticle => Boolean(g));
  const relatedCities = guide.relatedCitySlugs
    .map((slug) => SEO_LOCATION_BY_SLUG[slug])
    .filter((c): c is SeoCityHub => Boolean(c));

  return (
    <div className="w-full bg-[#F8F6F8] text-[#171318]">
      {/* Article Hero Header */}
      <section className="bg-[#171318] text-white border-b border-gray-800">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-gray-400">
            <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2">
              <a
                href="/"
                onClick={(e) => {
                  e.preventDefault();
                  navigateSpa('/');
                }}
                className="hover:text-white transition-colors"
              >
                Home
              </a>
              <span aria-hidden="true">/</span>
              <a
                href="/guides"
                onClick={(e) => {
                  e.preventDefault();
                  navigateSpa('/guides');
                }}
                className="hover:text-white transition-colors"
              >
                Logistics Guides
              </a>
              <span aria-hidden="true">/</span>
              <span className="text-gray-200 font-medium">{guide.shortTitle}</span>
            </nav>

            <a
              href="/guides"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/guides');
              }}
              className="inline-flex items-center gap-1.5 text-gray-300 hover:text-white font-semibold whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>All Guides</span>
            </a>
          </div>

          <div className="space-y-4 max-w-4xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-gray-300">
              <span className="font-semibold text-[#FF85B7]">{guide.category}</span>
              <span aria-hidden="true">·</span>
              <span>{guide.readTime}</span>
              <span aria-hidden="true">·</span>
              <span>By {guide.authorName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">Updated {guide.dateModified}</span>
            </div>

            <h1
              className="font-black text-white tracking-tight leading-[1.12] text-balance"
              style={{ fontSize: 'clamp(1.85rem, 3.8vw, 3rem)' }}
            >
              {guide.h1}
            </h1>

            <p className="text-sm sm:text-base text-gray-300 leading-relaxed max-w-3xl">
              {guide.summary}
            </p>
          </div>
        </div>
      </section>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-12">
        {/* Executive Key Takeaways + In-Page TOC */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-8 bg-white rounded-3xl border border-gray-200 p-6 sm:p-8 space-y-4">
            <div className="flex items-center gap-2 text-xs font-mono font-semibold text-[#E83E83]">
              <BookOpen className="w-4 h-4" />
              <span>Key Takeaways</span>
            </div>
            <ul className="space-y-3 text-sm text-[#3c3640] leading-relaxed">
              {guide.keyTakeaways.map((point) => (
                <li key={point} className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#E83E83] shrink-0 mt-0.5" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </section>

          <aside className="lg:col-span-4 bg-white rounded-3xl border border-gray-200 p-6 space-y-4">
            <p className="text-xs font-mono font-semibold text-[#E83E83]">In This Guide</p>
            <ol className="space-y-2.5 text-xs sm:text-sm font-semibold text-[#171318]">
              {guide.sections.map((sec, idx) => (
                <li key={sec.id}>
                  <a
                    href={`#${sec.id}`}
                    className="hover:text-[#E83E83] transition-colors inline-flex items-baseline gap-2"
                  >
                    <span className="font-mono text-xs text-gray-400 tabular-nums">0{idx + 1}.</span>
                    <span>{sec.heading}</span>
                  </a>
                </li>
              ))}
              <li>
                <a
                  href="#guide-faqs"
                  className="hover:text-[#E83E83] transition-colors inline-flex items-baseline gap-2"
                >
                  <span className="font-mono text-xs text-gray-400 tabular-nums">
                    0{guide.sections.length + 1}.
                  </span>
                  <span>Frequently Asked Questions</span>
                </a>
              </li>
            </ol>
          </aside>
        </div>

        {/* Long-Form Editorial Sections */}
        <article className="space-y-12">
          {guide.sections.map((sec, secIdx) => (
            <section
              key={sec.id}
              id={sec.id}
              className="scroll-mt-24 space-y-5 pb-10 border-b border-gray-200 last:border-b-0 last:pb-0"
            >
              <div className="space-y-2">
                <p className="text-xs font-mono font-semibold text-[#E83E83] tabular-nums">
                  Section 0{secIdx + 1}
                </p>
                <h2 className="text-2xl sm:text-3xl font-black text-[#171318] tracking-tight text-balance">
                  {sec.heading}
                </h2>
              </div>

              <div className="space-y-4 max-w-3xl text-[15px] sm:text-base text-[#3c3640] leading-[1.72]">
                {sec.paragraphs.map((p) => (
                  <p key={p.slice(0, 48)}>{p}</p>
                ))}
              </div>

              {sec.table && (
                <div className="bg-white rounded-3xl border border-gray-200 overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-gray-200 bg-[#F8F6F8]">
                    <p className="text-xs font-bold text-[#171318]">{sec.table.caption}</p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-gray-200 text-xs font-bold text-[#5E5861]">
                          {sec.table.headers.map((header) => (
                            <th key={header} className="py-3.5 px-5 whitespace-nowrap">
                              {header}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 text-xs sm:text-sm">
                        {sec.table.rows.map((row, rowIdx) => (
                          <tr key={rowIdx} className="hover:bg-[#F8F6F8]/60 transition-colors">
                            {row.map((cell, cellIdx) => (
                              <td
                                key={cellIdx}
                                className={`py-3.5 px-5 ${
                                  cellIdx === 0
                                    ? 'font-bold text-[#171318]'
                                    : 'text-[#4b454e] tabular-nums'
                                }`}
                              >
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {sec.checklist && sec.checklist.length > 0 && (
                <div className="bg-white rounded-2xl border border-gray-200 p-6 space-y-3">
                  <p className="text-xs font-mono font-semibold text-[#E83E83]">Actionable Checklist</p>
                  <ul className="space-y-2.5 text-sm text-[#3c3640] leading-relaxed">
                    {sec.checklist.map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-[#E83E83] shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {sec.toolLink && (
                <div className="bg-white rounded-2xl border border-gray-200 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1 max-w-2xl">
                    <p className="text-sm sm:text-base font-extrabold text-[#171318]">
                      {sec.toolLink.title}
                    </p>
                    <p className="text-xs sm:text-sm text-[#5E5861] leading-relaxed">
                      {sec.toolLink.description}
                    </p>
                  </div>
                  <a
                    href={sec.toolLink.href}
                    onClick={(e) => {
                      e.preventDefault();
                      navigateSpa(sec.toolLink!.href);
                    }}
                    className="px-5 py-3 rounded-xl bg-[#E83E83] hover:bg-[#D62D72] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition whitespace-nowrap shrink-0"
                  >
                    <span>{sec.toolLink.label}</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </a>
                </div>
              )}
            </section>
          ))}
        </article>

        {/* All 3 Free Logistics Tools Quick Strip */}
        <section className="bg-[#171318] text-white rounded-3xl p-6 sm:p-8 border border-gray-800 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[#FF85B7]">Zuggi Free Shipper &amp; Transporter Toolkit</p>
              <h2 className="text-xl sm:text-2xl font-black tracking-tight">
                Put This Guide Into Action With Free No-Login PDF Tools
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onOpenAuth('customer')}
              className="px-5 py-2.5 rounded-xl bg-[#E83E83] hover:bg-[#D62D72] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Book a Verified Truck</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <a
              href="/tools/free-bilty-maker"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/tools/free-bilty-maker');
              }}
              className="rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 p-4 space-y-1.5 transition"
            >
              <p className="font-bold text-white">Online Bilty / LR Maker (PDF) →</p>
              <p className="text-gray-400">Instant GST-ready Lorry Receipt with E-Way Bill &amp; vehicle fields.</p>
            </a>
            <a
              href="/tools/gst-freight-invoice"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/tools/gst-freight-invoice');
              }}
              className="rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 p-4 space-y-1.5 transition"
            >
              <p className="font-bold text-white">GST Freight Invoice Generator →</p>
              <p className="text-gray-400">5% RCM &amp; 5%/12% FCM GTA tax invoice under SAC 996511.</p>
            </a>
            <a
              href="/tools/freight-calculator"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/tools/freight-calculator');
              }}
              className="rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 p-4 space-y-1.5 transition"
            >
              <p className="font-bold text-white">Truck Load &amp; Freight Calculator →</p>
              <p className="text-gray-400">Instant truck selector, km distance &amp; indicative route fares.</p>
            </a>
          </div>
        </section>

        {/* Frequently Asked Questions (Matches FAQPage JSON-LD 1-to-1) */}
        <section id="guide-faqs" className="scroll-mt-24 space-y-5">
          <h2 className="text-2xl sm:text-3xl font-black text-[#171318] tracking-tight">
            Frequently Asked Questions
          </h2>
          <div className="bg-white rounded-3xl border border-gray-200 divide-y divide-gray-200 overflow-hidden">
            {guide.faqs.map((faq, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div key={faq.question} className="p-5 sm:p-6">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    className="w-full flex items-center justify-between gap-4 text-left cursor-pointer"
                  >
                    <h3 className="text-sm sm:text-base font-extrabold text-[#171318]">
                      {faq.question}
                    </h3>
                    <ChevronDown
                      className={`w-5 h-5 text-[#5E5861] shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-[#E83E83]' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-3 text-sm text-[#5E5861] leading-relaxed pr-6">{faq.answer}</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Related Guides & City Transport Hubs */}
        <section className="space-y-5">
          <h2 className="text-xl font-black text-[#171318]">More Logistics Guides</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {relatedGuides.map((rel) => (
              <a
                key={rel.slug}
                href={rel.path}
                onClick={(e) => {
                  e.preventDefault();
                  navigateSpa(rel.path);
                }}
                className="bg-white rounded-2xl border border-gray-200 hover:border-[#E83E83] p-5 transition-colors flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[#E83E83]">
                    {rel.category} · {rel.readTime}
                  </p>
                  <h3 className="text-sm font-extrabold text-[#171318] leading-snug">{rel.shortTitle}</h3>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#171318]">
                  <span>Read Guide</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#E83E83]" />
                </span>
              </a>
            ))}
          </div>

          {relatedCities.length > 0 && (
            <div className="pt-4 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-[#5E5861]">
                Dispatch Directly From Northeast City Hubs
              </p>
              <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
                {relatedCities.map((city) => (
                  <a
                    key={city.slug}
                    href={city.path}
                    onClick={(e) => {
                      e.preventDefault();
                      navigateSpa(city.path);
                    }}
                    className="px-4 py-2 rounded-xl bg-white border border-gray-200 hover:border-[#E83E83] text-[#171318] transition-colors inline-flex items-center gap-1.5"
                  >
                    <MapPin className="w-3.5 h-3.5 text-[#E83E83]" />
                    <span>{city.city} Transport Hub</span>
                  </a>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
