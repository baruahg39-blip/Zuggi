/**
 * Zuggi Commercial Freight — Day 4 Logistics Knowledge Hub (/guides) & 4 High-Search B2B Guides (/guides/*)
 * Single source of truth imported by both Express SSR (`server/seo.ts`) and React SPA (`GuidesView.tsx`).
 */

export interface GuideTable {
  caption: string;
  headers: string[];
  rows: string[][];
}

export interface GuideSection {
  id: string;
  heading: string;
  paragraphs: string[];
  table?: GuideTable;
  checklist?: string[];
  toolLink?: {
    title: string;
    description: string;
    href: string;
    label: string;
  };
}

export interface GuideFaq {
  question: string;
  answer: string;
}

export interface SeoGuideArticle {
  slug: string;
  path: string;
  shortTitle: string;
  category: string;
  readTime: string;
  datePublished: string;
  dateModified: string;
  authorName: string;
  seoTitle: string;
  metaDescription: string;
  h1: string;
  summary: string;
  keyTakeaways: string[];
  sections: GuideSection[];
  faqs: GuideFaq[];
  relatedGuideSlugs: string[];
  relatedCitySlugs: string[];
}

export const SEO_GUIDES: SeoGuideArticle[] = [
  {
    slug: 'eway-bill-rules-northeast-india',
    path: '/guides/eway-bill-rules-northeast-india',
    shortTitle: 'E-Way Bill Rules in Assam & Northeast (2026)',
    category: 'GST & Compliance',
    readTime: '7 min read',
    datePublished: '2026-12-01',
    dateModified: '2026-12-01',
    authorName: 'Zuggi Freight Operations Desk',
    seoTitle: 'E-Way Bill Rules & State Threshold Limits in Assam & Northeast India (2026) | Zuggi',
    metaDescription:
      'Complete 2026 guide to GST E-Way Bill rules, state-wise intrastate threshold limits across Assam, Meghalaya, Nagaland, Tripura, Manipur, Mizoram & Arunachal, validity math & Part-B checklist.',
    h1: 'E-Way Bill Rules & State Threshold Limits in Assam & Northeast India (2026)',
    summary:
      'Moving commercial goods across Guwahati, Upper Assam, and the Seven Sisters involves frequent interstate highway crossings and state-specific intrastate thresholds. This practical 2026 reference explains exact threshold limits, Part-A/Part-B rules, distance validity, and checkpoint compliance to avoid Section 129 detention penalties.',
    keyTakeaways: [
      'Interstate commercial movement across any Northeast state border always triggers mandatory E-Way Bill generation above ₹50,000 consignment value (including GST).',
      'Intrastate threshold limits vary by state: Assam enforces ₹50,000, while Meghalaya, Nagaland, Tripura, Manipur, Mizoram, and Arunachal Pradesh have specific notified intrastate limits—always verify before local dispatch.',
      'Validity is strictly calculated at 1 day per 200 km (or part thereof) for normal commercial trucks, and 1 day per 20 km for Over Dimensional Cargo (ODC).',
      'Part-B (Vehicle Number & LR/Transporter Document details) must be updated before the truck rolls out—especially when transshipping cargo at Guwahati, Silchar, or Dimapur hubs.'
    ],
    sections: [
      {
        id: 'state-thresholds',
        heading: 'State-Wise E-Way Bill Threshold Limits Across Northeast India (2026)',
        paragraphs: [
          'Under CGST Rule 138, an E-Way Bill is mandatory for every interstate movement of taxable goods exceeding ₹50,000 in total invoice value (inclusive of CGST, SGST, IGST, and cess, excluding exempt goods). Because Northeast India routes frequently cross state lines—such as Guwahati (Assam) to Shillong (Meghalaya), Silchar (Assam) to Agartala (Tripura), or Dimapur (Nagaland) to Imphal (Manipur)—most regional FTL trips fall under the ₹50,000 interstate rule.',
          'For purely intrastate transport (pickup and delivery within the same state), individual state GST departments notify their own threshold limits. Keep the quick-reference matrix below at your dispatch desk:'
        ],
        table: {
          caption: 'Northeast India E-Way Bill Threshold Matrix (Interstate vs Intrastate)',
          headers: ['State (GST Code)', 'Interstate Limit', 'Intrastate Limit', 'Key Freight Checkpoints & Corridors'],
          rows: [
            ['Assam (18)', '₹50,000', '₹50,000', 'Srirampur, Boxirhat, Churaibari, Khanapara, Khatkhati'],
            ['Meghalaya (17)', '₹50,000', '₹50,000', 'Byrnihat (NH-6), Ratacherra, Damra'],
            ['Nagaland (13)', '₹50,000', '₹50,000', 'Khatkhati / Dimapur Gate, Mao Border (NH-2)'],
            ['Tripura (16)', '₹50,000', '₹50,000', 'Churaibari Checkpost (NH-8), Akhaura ICP'],
            ['Manipur (14)', '₹50,000', '₹50,000', 'Mao Gate (NH-2), Jiribam Checkpost (NH-37)'],
            ['Mizoram (15)', '₹50,000', '₹50,000', 'Vairengte Gate (NH-306), Kanhmun'],
            ['Arunachal Pradesh (12)', '₹50,000', '₹50,000', 'Banderdewa (NH-415), Bhalukpong, Dirak Gate'],
            ['West Bengal (19 — Siliguri/Kolkata)', '₹50,000', '₹1,00,000', 'Baxirhat / Barobisha (NH-27 Siliguri Corridor)']
          ]
        }
      },
      {
        id: 'validity-calculation',
        heading: 'Validity Period Calculation on Long Hill & Highway Corridors',
        paragraphs: [
          'A single day of E-Way Bill validity starts from the exact time Part-B is updated and expires at midnight (12:00 AM) of the following day. For normal commercial trucks (non-ODC), validity grants 1 day for every 200 km or part thereof.',
          'On hilly Northeast corridors—such as Guwahati to Agartala (540 km via NH-6/NH-8) or Guwahati to Imphal (488 km via NH-29/NH-2)—weather, landslides, or hill traffic can slow transit below 200 km/day. Dispatchers must track live GPS ETA closely and extend validity within the 8-hour window before expiry (or within 8 hours after expiry) on the NIC E-Way Bill portal.'
        ],
        table: {
          caption: 'Sample Northeast Corridor Distances & E-Way Bill Validity Windows',
          headers: ['Corridor', 'Approx. Distance', 'Standard Validity (Non-ODC)', 'Extension Reminder Window'],
          rows: [
            ['Guwahati to Shillong', '98 km', '1 Day', 'Check if delayed past 4 PM dispatch'],
            ['Guwahati to Jorhat', '308 km', '2 Days', 'Extend before midnight Day 2 if halted'],
            ['Guwahati to Dibrugarh', '442 km', '3 Days', 'Safe buffer for NH-27/NH-37 transit'],
            ['Guwahati to Agartala', '540 km', '3 Days', 'Watch Churaibari / Badarpur queues'],
            ['Guwahati to Kolkata', '1,015 km', '6 Days', 'Track Siliguri & Malda bottlenecks via GPS']
          ]
        },
        toolLink: {
          title: 'Estimate Exact Distance & Transit Time Before Generating Your E-Way Bill',
          description:
            'Use Zuggi’s free Northeast Freight Calculator to check accurate highway distance (km), recommended truck size, and transit hours across 20+ cities.',
          href: '/tools/freight-calculator',
          label: 'Open Truck Freight Calculator'
        }
      },
      {
        id: 'part-b-and-lr',
        heading: 'Mandatory Documents in the Driver Cabin & Part-B Transshipment Rules',
        paragraphs: [
          'GST mobile squads along NH-27 (Nagaon, Jorhat, Bongaigaon) and interstate gates at Byrnihat, Churaibari, and Khatkhati routinely inspect three documents together: (1) Tax Invoice or Delivery Challan, (2) E-Way Bill with matching Part-B Vehicle Registration Number, and (3) Lorry Receipt (LR / Bilty).',
          'If cargo is shifted from a heavy 32ft container arriving in Guwahati or Silchar onto smaller hill-rated Bolero Pickups or Tata 407 LCVs for Shillong or Aizawl, the transporter or consignor MUST update Part-B with the new vehicle number and LR number immediately before onward dispatch.'
        ],
        checklist: [
          'Verify Consignor GSTIN, Consignee GSTIN, HSN code (minimum 4 or 6 digits as applicable), and exact PIN-to-PIN distance on the E-Way Bill.',
          'Confirm the Vehicle Registration Number in Part-B matches the physical RC plate of the reporting truck (no typos like AS01 vs ASO1).',
          'Carry a clean printed or PDF Lorry Receipt (Bilty) referencing the exact E-Way Bill number and dispatch date.',
          'Update Part-B immediately during any hub transshipment at Beltola/Changsari (Guwahati), Rongpur (Silchar), or Dimapur.',
          'Set a calendar or GPS geofence alert 8 hours before E-Way Bill midnight expiry on monsoon-prone hill corridors.'
        ],
        toolLink: {
          title: 'Create a Clean GST-Ready Lorry Receipt (Bilty PDF) in 30 Seconds',
          description:
            'Need a crisp LR / Consignment Note with E-Way Bill, Consignor/Consignee GSTIN, and Vehicle Number fields? Generate and print a free PDF with zero login.',
          href: '/tools/free-bilty-maker',
          label: 'Open Free Bilty / LR Maker'
        }
      },
      {
        id: 'penalties-and-gta-billing',
        heading: 'Avoiding Section 129 Detention & Pairing With Compliant GTA Invoices',
        paragraphs: [
          'Under Section 129 of the CGST Act, transporting taxable goods without a valid E-Way Bill or with an expired/mismatched Part-B vehicle number exposes the consignment to roadside detention and a penalty equal to 200% of the tax payable (for taxable goods when the owner comes forward). Minor clerical errors (such as a 1–2 digit PIN typo) carry smaller fixed penalties under CBIC circulars, so double-checking paperwork before loading saves thousands of rupees and prevents multi-day truck detention.',
          'Once delivery completes, pair your signed LR and E-Way Bill copy with a properly formatted GST Freight Invoice (either 5% RCM or 5%/12% FCM under SAC 996511) to safeguard your company’s Input Tax Credit (ITC) during annual GST audits.'
        ],
        toolLink: {
          title: 'Generate Compliant GST Freight Invoices (RCM 5% & FCM 5%/12%)',
          description:
            'Create clean GTA Transport Bills with automatic SAC 996511, CGST/SGST/IGST math, and RCM declarations using Zuggi’s free PDF tool.',
          href: '/tools/gst-freight-invoice',
          label: 'Open Free GST Freight Invoice Generator'
        }
      }
    ],
    faqs: [
      {
        question: 'Is an E-Way Bill required for moving goods between Guwahati and Shillong worth ₹45,000?',
        answer:
          'No. Although Guwahati (Assam) to Shillong (Meghalaya) is an interstate movement, an E-Way Bill is mandatory only when the consignment value exceeds ₹50,000 (except for certain specified handicraft or job-work scenarios). However, always carry the Tax Invoice and Lorry Receipt (LR).'
      },
      {
        question: 'What happens if a truck breaks down on NH-6 or NH-37 and the E-Way Bill is about to expire?',
        answer:
          'You must update Part-B with the replacement vehicle number (if transshipping cargo) and extend the E-Way Bill validity on the NIC portal within 8 hours before or 8 hours after the original expiry time, citing vehicle breakdown or highway congestion.'
      },
      {
        question: 'Can a transporter generate the E-Way Bill if the shipper hasn’t generated it?',
        answer:
          'Yes. If neither the consignor nor consignee generates the E-Way Bill for a consignment above ₹50,000, the Goods Transport Agency (GTA) or enrolled transporter can generate it using the supplier’s invoice details and Transporter ID (TRANSIN) before commencing movement.'
      }
    ],
    relatedGuideSlugs: [
      'gst-on-goods-transport-agency-gta-rcm-fcm',
      'truck-load-capacity-dimensions-chart-india',
      'how-to-reduce-freight-cost-northeast-logistics'
    ],
    relatedCitySlugs: ['dibrugarh', 'silchar', 'agartala', 'dimapur']
  },
  {
    slug: 'gst-on-goods-transport-agency-gta-rcm-fcm',
    path: '/guides/gst-on-goods-transport-agency-gta-rcm-fcm',
    shortTitle: 'GST on Transport (GTA): 5% RCM vs 12% FCM',
    category: 'GST & Billing',
    readTime: '8 min read',
    datePublished: '2026-12-01',
    dateModified: '2026-12-01',
    authorName: 'Zuggi Freight Operations Desk',
    seoTitle: 'GST on Transport (GTA): 5% RCM vs 12% FCM Rules & Invoice Format | Zuggi',
    metaDescription:
      'Clear 2026 breakdown of GST on Goods Transport Agency (GTA) services in India: 5% RCM vs 5% FCM vs 12% FCM, SAC code 996511, ITC eligibility, Annexure V declaration & invoice checklist.',
    h1: 'GST on Transport (GTA): 5% RCM vs 12% FCM Rules & Invoice Format',
    summary:
      'Confused whether your transporter should charge 12% GST on the freight bill or leave tax payable under 5% Reverse Charge Mechanism (RCM)? Here is a clear, accountant-verified guide to GTA taxation under SAC 996511, Input Tax Credit (ITC) rules, and mandatory invoice declarations.',
    keyTakeaways: [
      'A Goods Transport Agency (GTA) is defined by law as any transport provider that issues a Consignment Note (Lorry Receipt / Bilty) for road transportation of goods.',
      'Three valid GST options exist for GTA services under SAC 996511: 5% RCM (recipient pays GST), 5% FCM (GTA pays GST without ITC), and 12% FCM (GTA pays GST with full ITC).',
      'Most corporate shippers prefer 5% RCM or 12% FCM—both allow the registered B2B shipper/recipient to claim full Input Tax Credit (ITC) on eligible business freight.',
      'Every GTA Tax Invoice must clearly display Consignor/Consignee GSTIN, LR Number, Vehicle Number, SAC 996511, and the mandatory RCM or FCM Annexure V declaration.'
    ],
    sections: [
      {
        id: 'rcm-vs-fcm-table',
        heading: 'GTA Tax Options Compared: 5% RCM vs 5% FCM vs 12% FCM',
        paragraphs: [
          'Under GST Notification No. 11/2017-Central Tax (Rate) and subsequent amendments, Goods Transport Agencies choose their tax mechanism annually (via Annexure V on the GST portal for Forward Charge, which continues automatically unless opted out via Annexure VI).',
          'Compare how each tax slab affects cash flow, invoice totals, and Input Tax Credit for both the transporter and the B2B shipper:'
        ],
        table: {
          caption: 'GST on Goods Transport Agency (SAC 996511) — Side-by-Side Comparison',
          headers: ['Parameter', '5% RCM (Reverse Charge)', '5% FCM (Forward Charge)', '12% FCM (Forward Charge)'],
          rows: [
            ['Who Pays GST to Govt?', 'Recipient (Shipper / Consignee paying freight)', 'Transporter (GTA)', 'Transporter (GTA)'],
            ['GST Shown on Invoice Total?', 'No (₹0 charged; noted as RCM @ 5%)', 'Yes (+5% CGST/SGST or IGST)', 'Yes (+12% CGST/SGST or IGST)'],
            ['Transporter (GTA) ITC Allowed?', 'No', 'No', 'Yes (trucks, spares, office, tyres)'],
            ['Shipper / Recipient ITC Allowed?', 'Yes (after paying 5% RCM in cash)', 'Yes (via GSTR-2B match)', 'Yes (via GSTR-2B match)'],
            ['Best Suited For', 'Owner-drivers & small/mid GTAs', 'Registered GTAs billing SMEs', 'Large fleets claiming vehicle ITC']
          ]
        },
        toolLink: {
          title: 'Generate Instant RCM 5% or FCM 5%/12% GST Freight Invoices (PDF)',
          description:
            'Switch between RCM and FCM in one click, auto-calculate CGST + SGST or IGST under SAC 996511, and print/save a compliant A4 Transport Bill for free.',
          href: '/tools/gst-freight-invoice',
          label: 'Open Free GST Freight Invoice Generator'
        }
      },
      {
        id: 'who-pays-rcm',
        heading: 'When Does Reverse Charge (RCM 5%) Apply to Freight Bills?',
        paragraphs: [
          'Under Section 9(3) of the CGST Act, Reverse Charge applies when a GTA (not opting for Forward Charge) supplies road transport services to any of the seven specified categories of recipients: (1) Factory registered under Factories Act, (2) Society, (3) Co-operative Society, (4) Any person registered under GST, (5) Body Corporate (Pvt. Ltd. / Public Ltd. / LLP), (6) Partnership Firm (registered or unregistered), or (7) Casual Taxable Person.',
          'Critically, the party liable to pay GST under RCM is the person who actually pays (or is liable to pay) the freight—meaning the Consignor on "Paid" bookings and the Consignee on "To Pay" bookings. Always confirm the payment basis on your Lorry Receipt (Bilty) so both accounting teams stay aligned.'
        ],
        toolLink: {
          title: 'Issue a Clear Lorry Receipt (Bilty) With Paid / To Pay Basis',
          description:
            'A GTA consignment note (LR) is legally required to establish GTA status and freight payment liability. Create a clean PDF LR with Zuggi’s free tool.',
          href: '/tools/free-bilty-maker',
          label: 'Open Free Online Bilty / LR Maker'
        }
      },
      {
        id: 'exempt-commodities',
        heading: 'GST-Exempt Agricultural & Essential Cargo Under GTA',
        paragraphs: [
          'Certain essential commodities transported by a GTA are 100% exempt from GST under both RCM and FCM. In Assam and Northeast India, this exemption frequently applies to unprocessed agricultural produce (fresh ginger, turmeric, paddy, raw vegetables, fruits, bamboo shoots), milk, salt, foodgrains (rice, pulses, flour), organic manure, and relief materials.',
          'Note that processed and packaged commercial goods—such as packaged CTC/Orthodox tea sacks (once processed in tea factories), FMCG cartons, cement, TMT steel, plywood, and pharmaceuticals—are taxable under standard GTA RCM/FCM rules.'
        ]
      },
      {
        id: 'mandatory-invoice-checklist',
        heading: 'Mandatory GST Freight Invoice Format Checklist (Rule 54)',
        paragraphs: [
          'Under Rule 54(3) of the CGST Rules, a valid Goods Transport Agency Tax Invoice must include specific transport fields beyond a generic service bill. Missing vehicle numbers or consignment weights are a common reason corporate accounts teams reject freight bills or delay payment:'
        ],
        checklist: [
          'Transporter / GTA Legal Name, Address, State Code (e.g. 18 – Assam), and GSTIN (or Unregistered declaration if applicable).',
          'Unique Sequential Invoice Number (max 16 characters) and Invoice Date.',
          'Consignor Name & GSTIN, Consignee Name & GSTIN, and explicit Bill-To party selection.',
          'Lorry Receipt (LR / Bilty) Number, Dispatch Date, Commercial Vehicle Registration Number, Origin City, and Destination City.',
          'Gross Weight of Consignment (in kg or MT), Material Description, and SAC Code 996511 (Road Transport Services of Goods).',
          'Tax Breakdown: Intra-state CGST + SGST vs Interstate IGST (for FCM), OR explicit RCM Declaration ("Tax is payable on Reverse Charge basis by the recipient under Section 9(3) of CGST Act").',
          'Forward Charge Declaration (mandatory on FCM invoices per CBIC notification): Confirmation that GTA has exercised the option to pay GST under Forward Charge.'
        ],
        toolLink: {
          title: 'Check Route Freight Rates Before Invoicing Your Shipper',
          description:
            'Verify standard market truck rates across Assam and Northeast corridors with Zuggi’s free Freight Calculator.',
          href: '/tools/freight-calculator',
          label: 'Open Truck Freight Calculator'
        }
      }
    ],
    faqs: [
      {
        question: 'What is the correct HSN / SAC code for truck freight invoices in India?',
        answer:
          'The standard Service Accounting Code (SAC) for Goods Transport Agency (GTA) road freight services in India is 996511. Using SAC 996511 ensures seamless GSTR-1 and GSTR-2B reconciliation for B2B shippers.'
      },
      {
        question: 'If a transporter charges 5% RCM, can my company claim Input Tax Credit (ITC)?',
        answer:
          'Yes. When you pay 5% GST under Reverse Charge (RCM) in cash via your Electronic Cash Ledger in GSTR-3B for taxable business freight, you can claim the exact same 5% back as Input Tax Credit in the same return period (subject to standard Section 16/17 ITC rules).'
      },
      {
        question: 'Do owner-cum-drivers without GST registration need to charge GST on truck hire?',
        answer:
          'An individual truck owner who only rents a truck without issuing a Consignment Note (LR) is not classified as a GTA, and a small GTA operating purely under RCM does not charge GST on the face of the invoice—instead, the registered corporate shipper discharges 5% GST directly under RCM.'
      }
    ],
    relatedGuideSlugs: [
      'eway-bill-rules-northeast-india',
      'how-to-reduce-freight-cost-northeast-logistics',
      'truck-load-capacity-dimensions-chart-india'
    ],
    relatedCitySlugs: ['dibrugarh', 'jorhat', 'silchar', 'tinsukia']
  },
  {
    slug: 'truck-load-capacity-dimensions-chart-india',
    path: '/guides/truck-load-capacity-dimensions-chart-india',
    shortTitle: 'Truck Size, Dimensions & Load Capacity Chart India',
    category: 'Fleet & Operations',
    readTime: '6 min read',
    datePublished: '2026-12-01',
    dateModified: '2026-12-01',
    authorName: 'Zuggi Freight Operations Desk',
    seoTitle: 'Truck Size, Dimensions & Load Capacity Chart in India (Tata Ace to 32ft) | Zuggi',
    metaDescription:
      'Complete Indian commercial truck dimensions (L × W × H in feet) & payload capacity chart from Tata Ace (850 kg) & Bolero Pickup to Eicher 14ft/17ft, 20ft trucks & 32ft SXL/MXL containers.',
    h1: 'Truck Size, Dimensions & Load Capacity Chart in India (Tata Ace to 32ft)',
    summary:
      'Booking an undersized truck triggers overloading fines and damaged cartons, while over-booking a 20ft truck for a 3.5 MT load wastes 30% of your freight budget. Use this accurate Indian truck size, deck dimension, and payload capacity chart to pick the exact vehicle for every load.',
    keyTakeaways: [
      'Always match BOTH cargo weight (kg / metric tonnes) AND volumetric size (deck length × width × height in feet) before confirming a truck.',
      'For light, high-volume goods (cartons, chips, thermocol, apparel, tea sacks), deck cubic volume fills up before maximum tonnage is reached.',
      'For dense cargo (cement bags, TMT steel, tiles, oil tins), payload weight limit is hit first—never exceed RC-permitted Gross Vehicle Weight (GVW).',
      'On Northeast hill corridors (Shillong, Aizawl, Kohima, Imphal), prioritize compact high-torque pickups and 14ft/17ft LCVs over 32ft multi-axle trailers.'
    ],
    sections: [
      {
        id: 'master-truck-chart',
        heading: 'Master Indian Commercial Truck Size & Payload Capacity Chart',
        paragraphs: [
          'Below are the standard internal deck dimensions (Length × Width × Height in feet), practical legal payload capacity, body configurations, and best cargo fit across all 10 commercial vehicle categories operating on Indian highways and Northeast corridors:'
        ],
        table: {
          caption: 'Commercial Truck Dimensions & Payload Capacity in India (Tata Ace to 32ft Container)',
          headers: ['Vehicle Category', 'Payload Capacity', 'Deck Size (L × W × H)', 'Body Options', 'Best Cargo Fit'],
          rows: [
            ['3-Wheeler Cargo', '500 kg (0.5 MT)', '5.5ft × 4.0ft × 4.0ft', 'Open, Tarpaulin', 'Local market drops, veggies, small boxes'],
            ['Tata Ace (Chota Hathi)', '850 kg (0.85 MT)', '7.0ft × 4.8ft × 5.0ft', 'Open, Closed, Tarpaulin', 'Intra-city retail, furniture, kirana'],
            ['Mahindra Bolero Maxi Truck', '1,300 kg (1.3 MT)', '8.2ft × 5.2ft × 5.5ft', 'Open, Tarpaulin', 'Hill towns (Shillong, Aizawl), hardware, farm produce'],
            ['Ashok Leyland Dost+', '1,500 kg (1.5 MT)', '9.8ft × 5.3ft × 6.0ft', 'Open, Closed, Tarpaulin', 'Electronics, textiles, wholesale cartons'],
            ['Tata 407 LCV', '2,500 kg (2.5 MT)', '10.0ft × 6.5ft × 6.5ft', 'Open, Closed, Tarpaulin', 'Mid-distance state routes, FMCG stockists'],
            ['Eicher Pro 14ft Truck', '4,000 kg (4.0 MT)', '14.0ft × 6.8ft × 7.0ft', 'Open, Closed, Tarpaulin', 'Inter-district FMCG, plywood, agro bags'],
            ['Eicher Pro 17ft Medium Truck', '6,500 kg (6.5 MT)', '17.0ft × 7.2ft × 7.5ft', 'Open, Closed, Tarpaulin', 'Assam tea chests, TMT steel, pipes, C&F loads'],
            ['BharatBenz 20ft / 24ft Truck', '10,000 kg (10 MT)', '22.0ft × 7.8ft × 8.0ft', 'Open, Closed, Flatbed', 'Cement bags, structural steel, heavy bulk'],
            ['32ft SXL / MXL Container', '7–15 MT (SXL/MXL)', '32.0ft × 8.0ft × 8.5ft', 'Closed Container', 'E-commerce linehaul, high-volume FMCG, pharma'],
            ['Refrigerated Reefer Truck', '7,000 kg (7.0 MT)', '18.0ft × 7.5ft × 7.5ft', 'Insulated Reefer', 'Vaccines, pharma cold chain, fresh dairy']
          ]
        },
        toolLink: {
          title: 'Not Sure Which Truck Fits Your Cargo Weight & Route?',
          description:
            'Enter your origin, destination, and exact weight (in kg or tons) in Zuggi’s free Freight Calculator to get an instant truck recommendation and fare range.',
          href: '/tools/freight-calculator',
          label: 'Use Instant Truck & Fare Calculator'
        }
      },
      {
        id: 'sxl-vs-mxl',
        heading: '32ft SXL vs 32ft MXL Container: Key Difference Shippers Must Know',
        paragraphs: [
          'One of the most common booking mistakes in B2B logistics is confusing a 32ft Single-Axle (SXL) container with a 32ft Multi-Axle (MXL) container. Both have the exact same external box size (32ft × 8ft × 8.5ft = ~2,176 cubic feet), but vastly different legal weight limits:',
          'A 32ft SXL container is built for lightweight, bulky cargo up to 7–7.5 MT (such as potato chips, e-commerce parcels, apparel cartons, or plastic ware). A 32ft MXL container adds an extra rear axle to legally carry 14.5–15 MT of denser cargo (such as bottled beverages, edible oil boxes, or packaged groceries).'
        ],
        table: {
          caption: '32ft SXL vs 32ft MXL Container Quick Comparison',
          headers: ['Specification', '32ft SXL (Single Axle)', '32ft MXL (Multi Axle)'],
          rows: [
            ['Internal Dimensions', '32ft × 8.0ft × 8.5ft', '32ft × 8.0ft × 8.5ft'],
            ['Legal Payload Limit', '7.0 – 7.5 Metric Tonnes', '14.5 – 15.0 Metric Tonnes'],
            ['Typical Cost Difference', '15% – 22% Lower Than MXL', 'Higher base rate, lower ₹/kg for heavy loads'],
            ['Ideal Cargo Examples', 'E-commerce parcels, snacks, footwear, empty bottles', 'Edible oil, beverages, bulk tea chests, dense FMCG']
          ]
        }
      },
      {
        id: 'selection-checklist',
        heading: '5-Step Truck Selection Checklist Before Dispatch',
        paragraphs: [
          'Run through these five checks before confirming a commercial vehicle on any city or highway corridor:'
        ],
        checklist: [
          'Calculate total gross weight including pallets, wooden crates, and gunny/carton packaging—not just net product weight.',
          'Check longest single-piece length (for example, 12m bent TMT rods or 20ft PVC pipes require an open-body 17ft or 20ft/22ft truck).',
          'Verify destination road restrictions: inner markets in Shillong, Silchar, or Fancy Bazar (Guwahati) enforce day-time no-entry hours for trucks above 2.5 MT.',
          'Select Closed Container or Double Tarpaulin body types for moisture-sensitive Assam tea, sugar, cement, and corrugated FMCG cartons.',
          'Match your selected vehicle’s exact registration number and payload on both the Lorry Receipt (Bilty) and GST Freight Invoice.'
        ],
        toolLink: {
          title: 'Generate Your Lorry Receipt (Bilty) & GST Transport Bill Free',
          description:
            'Once you pick the right truck size, create clean PDF Bilty documents and RCM/FCM GST invoices in seconds with zero login.',
          href: '/tools/free-bilty-maker',
          label: 'Open Free Bilty / LR Maker'
        }
      },
      {
        id: 'gst-billing-tip',
        heading: 'Billing & Documentation Alignment by Truck Tier',
        paragraphs: [
          'Whether you book a 1.3 MT Bolero Pickup for a local distributor drop or a 15 MT 32ft MXL container from Guwahati to Kolkata, make sure the freight invoice accurately records gross weight, vehicle number, LR number, and SAC 996511. Clean documentation speeds up unloading approvals and corporate accounting.'
        ],
        toolLink: {
          title: 'Create a GST-Compliant Transport Bill (PDF)',
          description:
            'Generate professional GTA freight invoices with automatic RCM 5% or FCM 5%/12% calculations.',
          href: '/tools/gst-freight-invoice',
          label: 'Open Free GST Freight Invoice Generator'
        }
      }
    ],
    faqs: [
      {
        question: 'How many cement bags fit in an Eicher 17ft vs a 20ft heavy truck?',
        answer:
          'Standard Indian cement bags weigh 50 kg each. An Eicher Pro 17ft (6.5 MT legal payload) safely carries ~130 cement bags, while a BharatBenz 20ft/24ft 10 MT heavy truck safely carries ~200 cement bags without overloading.'
      },
      {
        question: 'What is the maximum weight a Tata Ace (Chota Hathi) can legally carry?',
        answer:
          'A standard Tata Ace Gold / Chota Hathi has a practical legal payload capacity of 750 kg to 850 kg with a 7ft × 4.8ft cargo deck. For loads between 1,000 kg and 1,500 kg, upgrade to a Mahindra Bolero Maxi Truck (1.3 MT) or Ashok Leyland Dost+ (1.5 MT).'
      },
      {
        question: 'Which truck is best for Assam tea bags from Dibrugarh or Jorhat to Guwahati?',
        answer:
          'Tea estates most commonly book clean, moisture-proof Eicher Pro 17ft closed containers (carrying ~120–160 tea sacks up to 6.5 MT) or 32ft SXL/MXL containers for bulk auction dispatches to Guwahati and Kolkata.'
      }
    ],
    relatedGuideSlugs: [
      'how-to-reduce-freight-cost-northeast-logistics',
      'eway-bill-rules-northeast-india',
      'gst-on-goods-transport-agency-gta-rcm-fcm'
    ],
    relatedCitySlugs: ['shillong', 'tinsukia', 'tezpur', 'dibrugarh']
  },
  {
    slug: 'how-to-reduce-freight-cost-northeast-logistics',
    path: '/guides/how-to-reduce-freight-cost-northeast-logistics',
    shortTitle: '7 Ways to Reduce Freight Costs in Northeast India',
    category: 'Cost Optimization',
    readTime: '7 min read',
    datePublished: '2026-12-01',
    dateModified: '2026-12-01',
    authorName: 'Zuggi Freight Operations Desk',
    seoTitle: '7 Proven Ways to Reduce Freight & Truck Transport Costs in Northeast India | Zuggi',
    metaDescription:
      'Cut truck transport & logistics costs across Assam & Northeast India by 12%–22%. Practical B2B strategies covering return-load pricing, direct fleet quotes, right-sizing fleets & faster POD.',
    h1: '7 Proven Ways to Reduce Freight & Truck Transport Costs in Northeast India',
    summary:
      'Logistics often accounts for 11%–16% of landed product cost in Assam and the Seven Sisters—significantly higher than mainland India due to empty return miles, multi-tier brokers, and hill-route detention. Here are 7 proven operational levers B2B shippers use to cut freight spend by 12%–22% without sacrificing delivery reliability.',
    keyTakeaways: [
      'Eliminating 2-to-3 layer transport dalal/broker commissions immediately saves 8%–14% per trip when sourcing directly from verified fleet owners.',
      'Booking return-leg trucks out of Dibrugarh, Tinsukia, Silchar, Agartala, and Imphal reduces Upper Assam and interstate haulage rates by up to 20%.',
      'Paying drivers directly upon verified POD removes the hidden 4%–6% "credit delay markup" transporters bake into quotes when brokers pay after 45 days.',
      'Right-sizing between 14ft, 17ft, 32ft SXL, and 32ft MXL trucks eliminates paying for dead air or facing costly weighbridge overloading penalties.'
    ],
    sections: [
      {
        id: 'cost-savings-summary',
        heading: 'Where Freight Money Actually Leaks in Northeast Logistics',
        paragraphs: [
          'Before negotiating harder on per-kilometer rates, dispatch heads should audit the seven real structural cost drivers across Guwahati, Upper Assam, Barak Valley, and hill corridors. The table below quantifies realistic per-trip savings from each lever:'
        ],
        table: {
          caption: '7 Proven Freight Cost-Reduction Levers & Typical Savings Impact',
          headers: ['#', 'Cost-Reduction Lever', 'Typical Savings', 'How to Execute Immediately'],
          rows: [
            ['01', 'Eliminate Multi-Tier Broker Markups', '8% – 14%', 'Post loads directly to KYC-verified fleet owners on Zuggi with transparent pricing'],
            ['02', 'Tap Return-Load Liquidity', '10% – 20%', 'Schedule Dibrugarh/Silchar/Agartala dispatches with inbound empty trucks'],
            ['03', 'Direct Bank Settlement on Delivery', '4% – 6%', 'Replace 45-day credit quotes with direct bank payment upon photo and OTP delivery proof'],
            ['04', 'Right-Size Vehicle Tier (SXL vs MXL)', '10% – 18%', 'Match exact kg + cubic volume using the Freight Calculator before booking'],
            ['05', 'Consolidate Multi-Drop District Runs', '8% – 15%', 'Combine Jorhat + Sivasagar or Nagaon + Tezpur drops into one 14ft/17ft FTL'],
            ['06', 'Prevent Detention & Gate Delays', '₹1,500–₹3,000/trip', 'Pre-verify E-Way Bill Part-B, LR/Bilty, and dock slots before truck arrival'],
            ['07', 'Protect Monsoon Cargo & ITC Claims', '3% – 5%', 'Mandate sealed bodies & accurate SAC 996511 GST invoices for 100% ITC']
          ]
        },
        toolLink: {
          title: 'Benchmark Fair Market Freight Rates Before Accepting Any Quote',
          description:
            'Compare indicative market fare ranges across 32+ Assam and Northeast corridors instantly with Zuggi’s free calculator.',
          href: '/tools/freight-calculator',
          label: 'Open Truck Freight Rate Calculator'
        }
      },
      {
        id: 'broker-and-pod',
        heading: '1–3. Cut Broker Commissions, Capture Return Loads & Pay Directly on POD',
        paragraphs: [
          '1. Eliminate Multi-Tier Broker Markups: In traditional Beltola, Silchar, and Dimapur transport markets, a single factory load frequently passes through two sub-brokers before reaching the actual truck owner—adding ₹2,000–₹4,500 in opaque markups. Posting directly on a transparent marketplace lets verified truck owners bid competitively with direct transporter rates and no middleman markup.',
          '2. Leverage Asymmetric Return Flows: Northeast India imports far more consumer goods from Guwahati and Siliguri than it exports back. As a result, trucks unloading FMCG in Dibrugarh, Tinsukia, Agartala, Silchar, or Dimapur actively hunt for return loads back to Guwahati or Kolkata. Scheduling tea, rubber, plywood, or agro dispatches 12–24 hours ahead unlocks steep return-load discounts.',
          '3. Pay Directly on Verified POD: Fleet owners pay diesel and driver bhatta upfront. When brokers delay balance payments by 30–60 days, transporters pad their freight quotes by 4%–6% to cover working-capital interest. Paying verified drivers directly upon 4-digit Receiver POD OTP immediately earns preferred lower quotes.'
        ]
      },
      {
        id: 'right-sizing-and-detention',
        heading: '4–7. Right-Size Fleets, Consolidate Routes, Stop Detention & Claim Full GST ITC',
        paragraphs: [
          '4. Stop Paying for Empty Air: Audit your last 20 dispatches. If 4 MT carton loads are moving on 20ft heavy trucks or 6 MT light parcels are booked on 32ft MXL instead of 32ft SXL containers, switching to the exact vehicle category trims 10%–18% immediately.',
          '5. Milk-Run Consolidation: Instead of booking two separate pickups for nearby Assam towns (e.g., Nagaon + Tezpur or Jorhat + Sivasagar), consolidate into one Eicher 14ft or 17ft truck with sequenced unloading.',
          '6. Zero-Detention Dispatch Discipline: Truck halting charges in Assam average ₹1,500–₹3,000 per day. Keeping Tax Invoices, E-Way Bill Part-B, and clean Lorry Receipts ready before loading eliminates unnecessary halting bills.',
          '7. Never Lose 5% or 12% GST Input Tax Credit: Informal hand-written transport slips fail GST audits. Always collect clean SAC 996511 GST Freight Invoices (RCM or FCM) so your finance team recovers every rupee of eligible ITC.'
        ],
        checklist: [
          'Benchmark every route quote against live corridor rates before awarding a truck.',
          'Collect at least 3 direct transporter quotes instead of relying on a single local broker.',
          'Prepare Tax Invoice, E-Way Bill (Part-B ready), and PDF Lorry Receipt before the truck reaches your loading bay.',
          'Share the 4-digit Delivery OTP with the receiver beforehand so unloading and photo confirmation close within 2 hours.',
          'Archive digital LR + GST Freight Invoice (RCM/FCM) for every trip to ensure 100% ITC compliance.'
        ],
        toolLink: {
          title: 'Standardize Your Dispatch Paperwork With Free Bilty & GST Invoice Tools',
          description:
            'Eliminate detention delays and missing ITC claims by generating clean PDF Lorry Receipts and RCM/FCM GST Freight Invoices online.',
          href: '/tools/free-bilty-maker',
          label: 'Open Free Bilty / LR Maker'
        }
      },
      {
        id: 'gst-itc-recovery',
        heading: 'Recovering 100% Eligible GST Input Tax Credit on Freight',
        paragraphs: [
          'Many SMEs in Assam and Northeast India unknowingly add 5%–12% to their net logistics cost simply because their transporters hand over informal kachha slips instead of compliant GTA invoices. Switching to standardized digital GTA Tax Invoices under SAC 996511 keeps your freight expense audit-ready and protects cash flow.'
        ],
        toolLink: {
          title: 'Create Compliant GTA GST Freight Invoices Free (RCM 5% & FCM 5%/12%)',
          description:
            'Generate clean A4 PDF transport invoices with Consignor/Consignee GSTIN, LR No., Vehicle No., and SAC 996511 in under a minute.',
          href: '/tools/gst-freight-invoice',
          label: 'Open Free GST Freight Invoice Generator'
        }
      }
    ],
    faqs: [
      {
        question: 'How much can a business save by booking trucks directly instead of through traditional brokers in Assam?',
        answer:
          'Most B2B shippers in Guwahati, Dibrugarh, and Silchar reduce per-trip freight costs by 8%–15% by avoiding multi-layer middleman markups and receiving transparent, competitive direct bids from verified fleet owners.'
      },
      {
        question: 'Why are return-load truck rates cheaper from Upper Assam, Silchar, and Agartala to Guwahati?',
        answer:
          'Because outbound trade from Guwahati into Upper Assam, Barak Valley, Tripura, and Nagaland exceeds inbound trade, many trucks finish unloading and face an empty return trip. Shippers who book those verified return trucks save 10%–20% compared to one-way dedicated hire.'
      },
      {
        question: 'How does direct-to-driver POD payment lower my freight quotes over time?',
        answer:
          'Transporters price credit risk into every quote. When verified truck owners know they will receive direct settlement immediately after OTP-verified POD instead of waiting 45 days for a broker, they quote sharper rates and prioritize your warehouse dispatches.'
      }
    ],
    relatedGuideSlugs: [
      'truck-load-capacity-dimensions-chart-india',
      'gst-on-goods-transport-agency-gta-rcm-fcm',
      'eway-bill-rules-northeast-india'
    ],
    relatedCitySlugs: ['dibrugarh', 'silchar', 'agartala', 'shillong']
  }
];

export const SEO_GUIDE_BY_SLUG: Record<string, SeoGuideArticle> = Object.fromEntries(
  SEO_GUIDES.map((g) => [g.slug, g])
);

export function findSeoGuide(pathnameOrSlug: string): SeoGuideArticle | null {
  const clean = (pathnameOrSlug || '').split('?')[0].split('#')[0].replace(/\/+$/, '').toLowerCase();
  const slug = clean.startsWith('/guides/')
    ? clean.slice('/guides/'.length)
    : clean.startsWith('/guide/')
      ? clean.slice('/guide/'.length)
      : clean;
  return SEO_GUIDE_BY_SLUG[slug] || null;
}

export function isSeoGuideIndexRoute(pathname: string): boolean {
  const clean = (pathname || '/').split('?')[0].split('#')[0].replace(/\/+$/, '').toLowerCase();
  return clean === '/guides' || clean === '/guide';
}

export function isSeoGuideRoute(pathname: string): boolean {
  return isSeoGuideIndexRoute(pathname) || Boolean(findSeoGuide(pathname));
}

