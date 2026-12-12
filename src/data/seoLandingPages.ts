/**
 * Zuggi.in — Shared Factual SEO Landing Pages Registry
 * Single source of truth consumed by BOTH the Express server (SSR HTML shell,
 * <head> meta tags, Schema.org JSON-LD, and /sitemap.xml) and the React SPA.
 *
 * IMPORTANT: Do NOT import image/CSS assets in this file so `tsx` server execution
 * stays 100% Node-compatible. Image keys are resolved inside client components.
 */

export interface FactualVehicleCategory {
  id: string;
  name: string;
  capacityKg: number;
  capacityTonnes: number;
  dimensions: string;
  bodyTypes: string[];
  idealFor: string;
}

export interface SupportedRouteOverview {
  origin: string;
  destination: string;
  distanceKm: number;
  highway: string;
  corridorSlug?: string;
  typicalCargo: string;
  suitableVehicles: string[];
}

export interface SeoFaqItem {
  question: string;
  answer: string;
}

export interface SeoContentSection {
  heading: string;
  intro: string;
  subsections: Array<{
    subheading: string;
    body: string;
  }>;
}

export interface SeoWorkflowStep {
  step: string;
  title: string;
  detail: string;
}

export interface SeoLandingPageConfig {
  slug: string;
  category?: 'regional' | 'industry' | 'supply';
  shortLabel: string;
  targetKeyword: string;
  seoTitle: string;
  metaDescription: string;
  eyebrow: string;
  h1: string;
  heroLead: string;
  heroImageKey: 'highway' | 'hub';
  heroImageAlt: string;
  audience: 'shipper' | 'transporter';
  primaryCtaLabel: string;
  secondaryCtaLabel: string;
  secondaryCtaPath: string;
  areaServed: string[];
  serviceType: string;
  highlights: Array<{ label: string; detail: string }>;
  sections: SeoContentSection[];
  featuredVehicleIds: string[];
  featuredRoutes: SupportedRouteOverview[];
  workflowSteps: SeoWorkflowStep[];
  faqs: SeoFaqItem[];
  relatedSlugs: string[];
}

export const FACTUAL_VEHICLE_CATEGORIES: FactualVehicleCategory[] = [
  {
    id: 'three_wheeler',
    name: '3-Wheeler Cargo',
    capacityKg: 500,
    capacityTonnes: 0.5,
    dimensions: '5.5ft × 4.0ft × 4.0ft',
    bodyTypes: ['Open', 'Tarpaulin'],
    idealFor: 'Local urban distribution, retail cartons, vegetables, and small commercial dispatches'
  },
  {
    id: 'tata_ace',
    name: 'Tata Ace (Chota Hathi)',
    capacityKg: 850,
    capacityTonnes: 0.85,
    dimensions: '7.0ft × 4.8ft × 5.0ft',
    bodyTypes: ['Open', 'Closed Container', 'Tarpaulin'],
    idealFor: 'Intra-city and nearby town deliveries, hardware supplies, furniture, and wholesale boxes'
  },
  {
    id: 'bolero_pickup',
    name: 'Mahindra Bolero Maxi Truck',
    capacityKg: 1300,
    capacityTonnes: 1.3,
    dimensions: '8.2ft × 5.2ft × 5.5ft',
    bodyTypes: ['Open', 'Tarpaulin'],
    idealFor: 'Hilly terrain routes, rural feeder corridors, farm produce, and building supplies'
  },
  {
    id: 'ashok_leyland_dost',
    name: 'Ashok Leyland Dost+',
    capacityKg: 1500,
    capacityTonnes: 1.5,
    dimensions: '9.8ft × 5.3ft × 6.0ft',
    bodyTypes: ['Open', 'Closed Container', 'Tarpaulin'],
    idealFor: 'Packaged tea, electronics, wholesale distribution, and regional retail supply'
  },
  {
    id: 'tata_407',
    name: 'Tata 407 LCV',
    capacityKg: 2500,
    capacityTonnes: 2.5,
    dimensions: '10.0ft × 6.5ft × 6.5ft',
    bodyTypes: ['Open', 'Closed Container', 'Tarpaulin'],
    idealFor: 'State highway cargo, wholesale cartons, FMCG shipments, and mid-size commercial loads'
  },
  {
    id: 'eicher_14ft',
    name: 'Eicher Pro 14ft Truck',
    capacityKg: 4000,
    capacityTonnes: 4.0,
    dimensions: '14.0ft × 6.8ft × 7.0ft',
    bodyTypes: ['Open', 'Closed Container', 'Tarpaulin'],
    idealFor: 'Inter-district commercial loads, plywood, packaged fertilizers, and FMCG stockists'
  },
  {
    id: 'eicher_17ft',
    name: 'Eicher Pro 17ft Medium Truck',
    capacityKg: 6500,
    capacityTonnes: 6.5,
    dimensions: '17.0ft × 7.2ft × 7.5ft',
    bodyTypes: ['Open', 'Closed Container', 'Tarpaulin'],
    idealFor: 'Assam tea consignments, steel bars, PVC pipes, industrial equipment, and bulk goods'
  },
  {
    id: 'truck_20ft',
    name: 'BharatBenz 20ft / 24ft Heavy Truck',
    capacityKg: 10000,
    capacityTonnes: 10.0,
    dimensions: '22.0ft × 7.8ft × 8.0ft',
    bodyTypes: ['Open', 'Closed Container', 'Flatbed'],
    idealFor: 'Cement bags, structural steel, factory dispatches, and long-haul interstate freight'
  },
  {
    id: 'container_32ft',
    name: '32ft Multi-Axle Container (SXL/MXL)',
    capacityKg: 15000,
    capacityTonnes: 15.0,
    dimensions: '32.0ft × 8.0ft × 8.5ft',
    bodyTypes: ['Closed Container'],
    idealFor: 'Weather-protected FMCG, white goods, pharmaceuticals, and high-volume linehaul cargo'
  },
  {
    id: 'reefer_cold_chain',
    name: 'Refrigerated Reefer Truck',
    capacityKg: 7000,
    capacityTonnes: 7.0,
    dimensions: '18.0ft × 7.5ft × 7.5ft',
    bodyTypes: ['Refrigerated'],
    idealFor: 'Temperature-sensitive medical supplies, dairy, and perishable commercial consignments'
  }
];

const SHIPPER_WORKFLOW_STEPS: SeoWorkflowStep[] = [
  {
    step: '01',
    title: 'Post Freight Requirements',
    detail:
      'Enter pickup and delivery cities, cargo category, weight in kg, load type (full truckload or part-load), body preference, and pickup schedule.'
  },
  {
    step: '02',
    title: 'Receive Direct Transporter Bids',
    detail:
      'Onboarded truck owners, fleet operators, and transporters submit competitive quotes directly on your posted load without broker chains.'
  },
  {
    step: '03',
    title: 'Track Shipment Live on GPS',
    detail:
      'Once a quote is accepted and a vehicle is assigned, monitor real-time trip progress, live ETA updates, and automated pickup and delivery arrival alerts.'
  },
  {
    step: '04',
    title: 'Confirm Delivery & Settle Payment',
    detail:
      'Complete unloading with instant photo and OTP proof of delivery, paired with direct bank settlement and GST invoicing.'
  }
];

const TRANSPORTER_WORKFLOW_STEPS: SeoWorkflowStep[] = [
  {
    step: '01',
    title: 'Register & Complete Onboarding',
    detail:
      'Sign up through the Zuggi Partner portal with mobile OTP verification and upload driver license, vehicle RC, insurance, and commercial permit documents.'
  },
  {
    step: '02',
    title: 'Add Fleet Vehicles & Drivers',
    detail:
      'List your commercial vehicles across supported categories (from 3-wheelers and pickups to 17ft trucks and 32ft containers) and assign drivers.'
  },
  {
    step: '03',
    title: 'Browse Loads & Submit Quotes',
    detail:
      'Review posted shipper requirements—origin, destination, cargo weight, and body type—and submit your direct freight bid.'
  },
  {
    step: '04',
    title: 'Execute Trip & Receive Settlement',
    detail:
      'Share live GPS progress during transit, capture photo and OTP proof of delivery at unloading, and receive direct bank settlement with transparent pricing.'
  }
];

export const SEO_LANDING_PAGES: SeoLandingPageConfig[] = [
  {
    slug: '/truck-booking-guwahati',
    shortLabel: 'Truck Booking Guwahati',
    targetKeyword: 'Truck booking in Guwahati',
    seoTitle: 'Truck Booking in Guwahati | Commercial Freight | Zuggi',
    metaDescription:
      'Book commercial trucks in Guwahati online on Zuggi. Post loads, compare direct transporter quotes, track shipments live via GPS, and confirm delivery with photo and OTP.',
    eyebrow: 'Guwahati Commercial Freight Marketplace',
    h1: 'Online Commercial Truck Booking in Guwahati',
    heroLead:
      'Zuggi connects Guwahati manufacturers, wholesalers, distributors, and trading businesses directly with commercial truck owners and fleet operators for local, Assam, and interstate dispatches.',
    heroImageKey: 'hub',
    heroImageAlt: 'Commercial cargo trucks and pickups staged at a Guwahati freight dispatch yard',
    audience: 'shipper',
    primaryCtaLabel: 'Book a Truck in Guwahati',
    secondaryCtaLabel: 'View Live Freight Board',
    secondaryCtaPath: '/freight',
    areaServed: ['Guwahati', 'Kamrup Metropolitan', 'Assam', 'Northeast India'],
    serviceType: 'Commercial Truck Booking in Guwahati',
    highlights: [
      {
        label: 'Direct Freight Bidding',
        detail: 'Post your Guwahati load once and compare transparent quotes submitted directly by onboarded transporters.'
      },
      {
        label: '10 Commercial Vehicle Categories',
        detail: 'Select from 3-Wheeler Cargo, Tata Ace, Bolero Maxi Truck, Tata 407, Eicher 14ft/17ft, 20ft trucks, 32ft containers, and reefers.'
      },
      {
        label: 'Live GPS & Arrival Alerts',
        detail: 'Follow assigned vehicles in real time with automated arrival alerts near pickup and delivery points.'
      },
      {
        label: 'OTP Delivery & Direct Payment',
        detail: 'Verify unloading with instant photo and OTP proof of delivery alongside direct bank settlement directly from shippers.'
      }
    ],
    sections: [
      {
        heading: 'How Commercial Truck Booking Works From Guwahati',
        intro:
          'Guwahati serves as the primary commercial gateway for Assam and the Northeastern states, connecting wholesale markets around Beltola, GS Road, Lokhra, and industrial estates to regional highways. Zuggi replaces fragmented phone inquiries with a structured digital marketplace.',
        subsections: [
          {
            subheading: 'Post Full-Load or Part-Load Shipments Online',
            body: 'Specify exact pickup and delivery locations, cargo description, package count, weight in kilograms, and special handling needs such as covered tarpaulin, closed container, or refrigerated transport.'
          },
          {
            subheading: 'Compare Quotes Directly From Transporters',
            body: 'Instead of relying on single-source broker quotes, businesses receive bids directly from registered vehicle owners and fleet operators so pricing reflects actual route and vehicle requirements.'
          }
        ]
      },
      {
        heading: 'Built-In Shipment Visibility and Payment Controls',
        intro:
          'Commercial dispatches require clear accountability from loading bay to final unloading point. Every booking created through Zuggi follows a documented operational workflow.',
        subsections: [
          {
            subheading: 'Live GPS Route Tracking & Arrival Notifications',
            body: 'Shippers can monitor active trip location, route ETA estimates, and automated arrival alerts as the commercial vehicle approaches the loading or unloading site.'
          },
          {
            subheading: 'Direct Bank Settlement & Clean GST Documentation',
            body: 'Shippers settle directly with verified transporters after loading confirmation and instant photo and OTP proof of delivery, accompanied by clean GST invoices.'
          }
        ]
      }
    ],
    featuredVehicleIds: ['tata_ace', 'bolero_pickup', 'tata_407', 'eicher_14ft', 'eicher_17ft', 'container_32ft'],
    featuredRoutes: [
      {
        origin: 'Guwahati',
        destination: 'Dibrugarh',
        distanceKm: 442,
        highway: 'NH-27 & NH-37',
        corridorSlug: 'guwahati-to-dibrugarh',
        typicalCargo: 'FMCG, tea garden supplies, hardware, pharmaceuticals, industrial cargo',
        suitableVehicles: ['Eicher Pro 17ft', 'BharatBenz 20ft / 24ft', '32ft Container']
      },
      {
        origin: 'Guwahati',
        destination: 'Shillong',
        distanceKm: 98,
        highway: 'NH-6 (GS Road Hill Corridor)',
        corridorSlug: 'guwahati-to-shillong',
        typicalCargo: 'Groceries, packaged foods, retail stock, building hardware',
        suitableVehicles: ['Tata Ace', 'Mahindra Bolero Maxi Truck', 'Tata 407 LCV']
      },
      {
        origin: 'Guwahati',
        destination: 'Jorhat',
        distanceKm: 308,
        highway: 'NH-27 & NH-715',
        corridorSlug: 'guwahati-to-jorhat',
        typicalCargo: 'Wholesale FMCG, tiles, tea estate equipment, retail cartons',
        suitableVehicles: ['Tata 407 LCV', 'Eicher Pro 14ft', 'Eicher Pro 17ft']
      },
      {
        origin: 'Guwahati',
        destination: 'Silchar',
        distanceKm: 325,
        highway: 'NH-6 (Barak Valley Route)',
        corridorSlug: 'guwahati-to-silchar',
        typicalCargo: 'Cement, wholesale grains, beverages, construction material',
        suitableVehicles: ['Mahindra Bolero Maxi Truck', 'Tata 407 LCV', 'Eicher Pro 17ft']
      }
    ],
    workflowSteps: SHIPPER_WORKFLOW_STEPS,
    faqs: [
      {
        question: 'What types of commercial trucks can I book from Guwahati on Zuggi?',
        answer:
          'Zuggi supports 10 commercial vehicle categories ranging from 500 kg 3-Wheeler Cargo and 850 kg Tata Ace pickups to 14ft and 17ft Eicher trucks, 20ft/24ft heavy trucks, 32ft SXL/MXL closed containers, and refrigerated reefer trucks.'
      },
      {
        question: 'How are freight rates decided for Guwahati truck bookings?',
        answer:
          'Zuggi does not lock you into arbitrary flat tariffs. Shippers post load specifications and receive direct bids from registered truck owners and fleet operators so you can review and select a competitive quote for your route and cargo.'
      },
      {
        question: 'Can I track my truck after it leaves Guwahati?',
        answer:
          'Yes. Assigned trips support live GPS location tracking, live ETA estimates, arrival alerts near pickup and delivery sites, instant photo and OTP proof of delivery, and direct payment confirmation.'
      },
      {
        question: 'Are GST invoices available for commercial shipments booked on Zuggi?',
        answer:
          'Yes. Completed bookings generate digital GST-compliant consignment invoices alongside transparent records of your direct freight payments.'
      }
    ],
    relatedSlugs: [
      '/truck-transport-assam',
      '/truck-hire-guwahati-dibrugarh',
      '/northeast-india-transport',
      '/logistics-companies-assam'
    ]
  },
  {
    slug: '/truck-transport-assam',
    shortLabel: 'Truck Transport Assam',
    targetKeyword: 'Commercial truck transport Assam',
    seoTitle: 'Truck Transport in Assam – Online Truck Booking & Live Rates | Zuggi',
    metaDescription:
      'Book mini trucks, Eicher & heavy commercial vehicles across Assam at direct transporter rates with no middleman markup. Direct driver payment on POD. Get instant freight quotes on Zuggi.',
    eyebrow: 'Assam Commercial Freight Network',
    h1: 'Commercial Truck Transport Across Assam',
    heroLead:
      'Move tea consignments, agricultural produce, construction steel, plywood, and FMCG cargo across Lower, Central, Upper, and Barak Valley Assam through Zuggi’s direct shipper-to-transporter freight marketplace.',
    heroImageKey: 'highway',
    heroImageAlt: 'Commercial freight trucks moving along an Assam national highway corridor',
    audience: 'shipper',
    primaryCtaLabel: 'Post an Assam Freight Load',
    secondaryCtaLabel: 'Explore Supported Corridors',
    secondaryCtaPath: '/corridors',
    areaServed: ['Assam', 'Guwahati', 'Dibrugarh', 'Jorhat', 'Tezpur', 'Silchar', 'Tinsukia'],
    serviceType: 'Commercial Truck Transport in Assam',
    highlights: [
      {
        label: 'Statewide Corridor Workflows',
        detail: 'Post loads between Guwahati, Dibrugarh, Jorhat, Tinsukia, Tezpur, Nagaon, and Silchar on one platform.'
      },
      {
        label: 'Cargo-Specific Body Types',
        detail: 'Request open deck, tarpaulin-covered, closed container, flatbed, or refrigerated trucks to protect Assam monsoon-sensitive cargo.'
      },
      {
        label: 'Direct Fleet & Truck Owner Bidding',
        detail: 'Receive transparent freight quotations directly from onboarded vehicle owners and transport operators.'
      },
      {
        label: 'End-to-End Digital Audit Trail',
        detail: 'Track loading status, GPS movement, instant photo and OTP proof of delivery, and GST billing per consignment.'
      }
    ],
    sections: [
      {
        heading: 'Commercial Road Freight Tailored to Assam Industries',
        intro:
          'Assam’s supply chains span tea gardens in Upper Assam, wholesale hubs in Guwahati, North Bank agro-trade around Tezpur, and Barak Valley distribution in Silchar. Zuggi gives businesses a single workflow to source commercial vehicles across these lanes.',
        subsections: [
          {
            subheading: 'Weather-Protected Transport for Tea, FMCG & Pharmaceuticals',
            body: 'Shippers can specify closed-container or tarpaulin-covered requirements when posting loads, helping match moisture-sensitive cargo like CTC and orthodox tea sacks or packaged groceries with suitable trucks.'
          },
          {
            subheading: 'Heavy & Open-Body Vehicles for Steel, Cement & Plywood',
            body: 'For construction materials, TMT bars, cement, and industrial machinery, shippers can select 14ft/17ft medium trucks or 20ft/24ft heavy commercial vehicles with open or flatbed configurations.'
          }
        ]
      },
      {
        heading: 'How Zuggi Connects Assam Shippers With Transporters',
        intro:
          'Rather than acting as an opaque middleman, Zuggi operates as a commercial freight marketplace where both load requirements and transporter credentials are structured digitally.',
        subsections: [
          {
            subheading: 'Structured Transporter Onboarding',
            body: 'Truck owners, drivers, and fleet partners submit KYC details, driving licenses, vehicle registration certificates (RC), insurance, and commercial permits during platform onboarding.'
          },
          {
            subheading: 'Transparent Settlement & Delivery Verification',
            body: 'Delivery completion requires instant photo and OTP proof of delivery from the receiver before final direct bank settlement.'
          }
        ]
      }
    ],
    featuredVehicleIds: ['bolero_pickup', 'tata_407', 'eicher_14ft', 'eicher_17ft', 'truck_20ft', 'container_32ft'],
    featuredRoutes: [
      {
        origin: 'Guwahati',
        destination: 'Dibrugarh',
        distanceKm: 442,
        highway: 'NH-27 & NH-37 (Upper Assam Corridor)',
        corridorSlug: 'guwahati-to-dibrugarh',
        typicalCargo: 'FMCG, industrial machinery, tea estate inputs, pharmaceuticals',
        suitableVehicles: ['Eicher Pro 17ft', 'BharatBenz 20ft / 24ft', '32ft Container']
      },
      {
        origin: 'Guwahati',
        destination: 'Tezpur',
        distanceKm: 182,
        highway: 'NH-27 & NH-15 (North Bank Corridor)',
        corridorSlug: 'guwahati-to-tezpur',
        typicalCargo: 'Agricultural inputs, dairy, wholesale FMCG, hardware',
        suitableVehicles: ['Mahindra Bolero Maxi Truck', 'Tata 407 LCV', 'Eicher Pro 14ft']
      },
      {
        origin: 'Guwahati',
        destination: 'Tinsukia',
        distanceKm: 492,
        highway: 'NH-27 & NH-37 (Eastern Assam Hub)',
        corridorSlug: 'guwahati-to-tinsukia',
        typicalCargo: 'Oilfield spares, tea factory supplies, bulk grains, electrical goods',
        suitableVehicles: ['Eicher Pro 17ft', 'BharatBenz 20ft / 24ft', '32ft Container']
      },
      {
        origin: 'Guwahati',
        destination: 'Silchar',
        distanceKm: 325,
        highway: 'NH-6 (Barak Valley Corridor)',
        corridorSlug: 'guwahati-to-silchar',
        typicalCargo: 'Cement, consumer goods, wholesale grains, beverages',
        suitableVehicles: ['Mahindra Bolero Maxi Truck', 'Tata 407 LCV', 'Eicher Pro 17ft']
      }
    ],
    workflowSteps: SHIPPER_WORKFLOW_STEPS,
    faqs: [
      {
        question: 'Which Assam cities and corridors are supported on Zuggi?',
        answer:
          'Shippers can post commercial freight between Guwahati, Dibrugarh, Jorhat, Tinsukia, Tezpur, Nagaon, Silchar, and connecting regional hubs across Assam and neighboring states.'
      },
      {
        question: 'Can I book both full truckload (FTL) and part-load shipments in Assam?',
        answer:
          'Yes. Zuggi’s load posting workflow lets shippers choose between full truckload (FTL) and part truckload (PTL) depending on cargo weight, volume, and delivery urgency.'
      },
      {
        question: 'How does Zuggi verify delivery in remote Assam districts?',
        answer:
          'Assigned drivers update trip milestones with live GPS tracking and confirm unloading with instant photo and OTP proof of delivery.'
      },
      {
        question: 'Do Assam fleet owners pay to list their trucks on Zuggi?',
        answer:
          'Truck owners and fleet operators can register through the Zuggi Partner portal, upload vehicle RC and KYC documents, and bid directly on posted Assam freight loads.'
      }
    ],
    relatedSlugs: [
      '/truck-booking-guwahati',
      '/truck-hire-guwahati-dibrugarh',
      '/logistics-companies-assam',
      '/northeast-india-transport'
    ]
  },
  {
    slug: '/truck-hire-guwahati-dibrugarh',
    shortLabel: 'Guwahati to Dibrugarh Truck Hire',
    targetKeyword: 'Truck hire Guwahati to Dibrugarh',
    seoTitle: 'Truck Hire Guwahati to Dibrugarh | NH-27/37 | Zuggi',
    metaDescription:
      'Hire commercial trucks from Guwahati to Dibrugarh (~442 km via NH-27 & NH-37) on Zuggi. Compare direct transporter bids with live GPS tracking and OTP delivery confirmation.',
    eyebrow: 'Upper Assam Highway Corridor',
    h1: 'Commercial Truck Hire: Guwahati to Dibrugarh',
    heroLead:
      'Book commercial freight transport along the ~442 km Guwahati–Dibrugarh NH-27 and NH-37 corridor. Post your load requirements, compare direct transporter quotes, and monitor transit live until confirmed delivery.',
    heroImageKey: 'highway',
    heroImageAlt: 'Heavy commercial transport truck travelling the Guwahati to Dibrugarh highway corridor',
    audience: 'shipper',
    primaryCtaLabel: 'Hire a Guwahati–Dibrugarh Truck',
    secondaryCtaLabel: 'View Guwahati–Dibrugarh Corridor',
    secondaryCtaPath: '/corridors/guwahati-to-dibrugarh',
    areaServed: ['Guwahati', 'Dibrugarh', 'Nagaon', 'Jorhat', 'Sivasagar', 'Assam'],
    serviceType: 'Truck Hire Guwahati to Dibrugarh',
    highlights: [
      {
        label: '~442 km Upper Assam Route',
        detail: 'Connects Guwahati commercial hubs to Dibrugarh via NH-27 and NH-37, serving both outbound and return loads.'
      },
      {
        label: 'Right-Sized Truck Categories',
        detail: 'Post loads for Tata 407, Eicher 14ft/17ft, BharatBenz 20ft/24ft, 32ft closed containers, or reefer trucks.'
      },
      {
        label: 'Live Highway GPS & ETA',
        detail: 'Monitor active vehicle position, real-time ETA updates, and automated arrival alerts along the highway.'
      },
      {
        label: 'Bid-Based Market Pricing',
        detail: 'Compare live bids from transporters operating on the Upper Assam lane instead of paying opaque broker markups.'
      }
    ],
    sections: [
      {
        heading: 'Planning Freight Movement on the Guwahati–Dibrugarh Lane',
        intro:
          'The Guwahati to Dibrugarh route is one of Upper Assam’s busiest commercial highway corridors, carrying industrial equipment, FMCG distributions, pharmaceuticals, and return tea consignments from Dibrugarh back to Guwahati.',
        subsections: [
          {
            subheading: 'Choosing the Right Truck Size & Body Type',
            body: 'Medium-weight wholesale stock and hardware commonly fit Tata 407 or Eicher 14ft trucks, while bulk tea consignments, construction steel, and high-volume FMCG loads typically require Eicher 17ft, 20ft/24ft heavy trucks, or weather-sealed 32ft containers.'
          },
          {
            subheading: 'Bidirectional Freight Support (Guwahati ↔ Dibrugarh)',
            body: 'Zuggi supports load posting in both directions—outbound commercial dispatches from Guwahati to Dibrugarh and return cargo such as tea, plywood, or agricultural bulk from Dibrugarh to Guwahati.'
          }
        ]
      },
      {
        heading: 'Live Transit Monitoring and Payment Protection',
        intro:
          'Longer intra-state highway runs benefit from continuous visibility and clear payment checkpoints between pickup in Guwahati and unloading in Dibrugarh.',
        subsections: [
          {
            subheading: 'Live Arrival Alerts & Highway ETA',
            body: 'When an assigned truck enters the pickup or delivery area, the platform triggers arrival notifications and updates live highway ETA estimates for the shipper.'
          },
          {
            subheading: 'Direct Bank Settlement & Photo + OTP Proof',
            body: 'Shippers confirm loading and verify final delivery via instant photo and OTP proof of delivery before direct bank settlement, with GST invoicing generated on completion.'
          }
        ]
      }
    ],
    featuredVehicleIds: ['tata_407', 'eicher_14ft', 'eicher_17ft', 'truck_20ft', 'container_32ft', 'reefer_cold_chain'],
    featuredRoutes: [
      {
        origin: 'Guwahati',
        destination: 'Dibrugarh',
        distanceKm: 442,
        highway: 'NH-27 & NH-37 (Upper Assam Corridor)',
        corridorSlug: 'guwahati-to-dibrugarh',
        typicalCargo: 'FMCG, tea garden equipment, construction steel, medical supplies, industrial spares',
        suitableVehicles: ['Eicher Pro 17ft', 'BharatBenz 20ft / 24ft', '32ft Container']
      },
      {
        origin: 'Dibrugarh',
        destination: 'Guwahati',
        distanceKm: 442,
        highway: 'NH-37 & NH-27 (Return Corridor)',
        corridorSlug: 'dibrugarh-to-guwahati',
        typicalCargo: 'Assam CTC & Orthodox tea chests, plywood, bamboo products, agro bulk',
        suitableVehicles: ['Eicher Pro 14ft', 'Eicher Pro 17ft', '32ft Container']
      },
      {
        origin: 'Guwahati',
        destination: 'Tinsukia',
        distanceKm: 492,
        highway: 'NH-27 & NH-37 (Extended Upper Assam)',
        corridorSlug: 'guwahati-to-tinsukia',
        typicalCargo: 'Oilfield spares, tea factory supplies, industrial hardware',
        suitableVehicles: ['Eicher Pro 17ft', 'BharatBenz 20ft / 24ft', '32ft Container']
      }
    ],
    workflowSteps: SHIPPER_WORKFLOW_STEPS,
    faqs: [
      {
        question: 'What is the highway distance for truck transport from Guwahati to Dibrugarh?',
        answer:
          'The commercial highway route between Guwahati and Dibrugarh is approximately 442 km along NH-27 and NH-37, passing key Upper Assam transit towns.'
      },
      {
        question: 'Are freight rates fixed for Guwahati to Dibrugarh truck hire?',
        answer:
          'No. Freight pricing depends on vehicle size, cargo weight, body type, and seasonal demand. On Zuggi, you post your exact load details and compare competitive quotes directly from transporters before confirming.'
      },
      {
        question: 'Can I book a closed container or tarpaulin-covered truck for Dibrugarh?',
        answer:
          'Yes. When creating your load on Zuggi, select Closed Container, Tarpaulin Covered, or Refrigerated options so only matching vehicles quote on your consignment.'
      },
      {
        question: 'Does Zuggi also support return truck loads from Dibrugarh to Guwahati?',
        answer:
          'Yes. Shippers in Dibrugarh can post return consignments to Guwahati (such as tea or plywood), and transporters can bid on those loads through the Partner portal.'
      }
    ],
    relatedSlugs: [
      '/truck-booking-guwahati',
      '/truck-transport-assam',
      '/northeast-india-transport',
      '/truck-loads'
    ]
  },
  {
    slug: '/northeast-india-transport',
    shortLabel: 'Northeast India Transport',
    targetKeyword: 'Transport services in Northeast India',
    seoTitle: 'Transport Services in Northeast India | Freight | Zuggi',
    metaDescription:
      'Commercial freight transport across Northeast India on Zuggi. Book trucks between Assam, Shillong, Dimapur, Agartala, Siliguri & Kolkata with live GPS tracking.',
    eyebrow: 'Interstate Northeast Freight Corridors',
    h1: 'Commercial Transport Services in Northeast India',
    heroLead:
      'Coordinate interstate road freight across Assam, Meghalaya, Nagaland, Tripura, and the Siliguri–Kolkata gateway corridor through Zuggi’s direct digital freight exchange.',
    heroImageKey: 'highway',
    heroImageAlt: 'Commercial logistics vehicles crossing interstate highways in Northeast India',
    audience: 'shipper',
    primaryCtaLabel: 'Book Northeast Freight',
    secondaryCtaLabel: 'Explore All Corridors',
    secondaryCtaPath: '/corridors',
    areaServed: ['Assam', 'Meghalaya', 'Nagaland', 'Tripura', 'West Bengal', 'Northeast India'],
    serviceType: 'Interstate Commercial Transport Services in Northeast India',
    highlights: [
      {
        label: 'Hill & Plain Route Support',
        detail: 'Match hilly corridors (Shillong, Dimapur, Agartala) with agile pickups and LCVs, or highway trunk lanes with 17ft–32ft trucks.'
      },
      {
        label: 'Gateway Connections',
        detail: 'Post loads linking Guwahati and Assam districts with Shillong, Dimapur, Agartala, Siliguri, and Kolkata.'
      },
      {
        label: 'Direct Interstate Quotations',
        detail: 'Compare transparent bids from commercial vehicle owners and fleet operators who run Northeast routes.'
      },
      {
        label: 'Real-Time Transit Visibility',
        detail: 'Follow interstate trips with live GPS updates, ETA estimates, and instant photo and OTP proof of delivery.'
      }
    ],
    sections: [
      {
        heading: 'Navigating Interstate Road Freight Across the Northeast',
        intro:
          'Transporting commercial goods across Northeast India involves diverse terrain—from Brahmaputra Valley highways to hill approaches into Meghalaya, Nagaland, and Tripura, plus long-haul connections through the Siliguri corridor toward Kolkata.',
        subsections: [
          {
            subheading: 'Terrain-Appropriate Vehicle Selection',
            body: 'Hilly routes like Guwahati–Shillong or Barak Valley–Agartala often require Mahindra Bolero Maxi Trucks, Tata 407 LCVs, or 14ft/17ft Eicher trucks, while trunk corridors like Guwahati–Siliguri and Guwahati–Kolkata also accommodate 20ft/24ft trucks, 32ft containers, and reefers.'
          },
          {
            subheading: 'Single Platform for Multi-State Dispatches',
            body: 'Instead of managing separate regional brokers for Meghalaya, Nagaland, Tripura, and West Bengal lanes, shippers post every load in one dashboard and review quotes in a uniform format.'
          }
        ]
      },
      {
        heading: 'Operational Transparency on Long-Haul Regional Corridors',
        intro:
          'Interstate freight carries higher coordination stakes around transit timing, weather protection, and unloading confirmation.',
        subsections: [
          {
            subheading: 'Live GPS, ETA & Arrival Checkpoints',
            body: 'Drivers transmit live GPS locations during active trips so shippers can monitor progress across state borders and receive notifications when vehicles reach pickup or delivery zones.'
          },
          {
            subheading: 'Documented Compliance & Direct Bank Settlement',
            body: 'Shippers can attach cargo details and GST invoicing data while paying transporters directly upon verified loading and OTP-confirmed delivery with transparent pricing directly from verified fleet owners.'
          }
        ]
      }
    ],
    featuredVehicleIds: ['bolero_pickup', 'ashok_leyland_dost', 'tata_407', 'eicher_14ft', 'eicher_17ft', 'truck_20ft', 'container_32ft'],
    featuredRoutes: [
      {
        origin: 'Guwahati',
        destination: 'Shillong',
        distanceKm: 98,
        highway: 'NH-6 (Hill Corridor)',
        corridorSlug: 'guwahati-to-shillong',
        typicalCargo: 'FMCG, edible oil, retail electronics, construction hardware',
        suitableVehicles: ['Tata Ace', 'Mahindra Bolero Maxi Truck', 'Tata 407 LCV']
      },
      {
        origin: 'Guwahati',
        destination: 'Dimapur',
        distanceKm: 285,
        highway: 'NH-27 & NH-29',
        corridorSlug: 'guwahati-to-dimapur',
        typicalCargo: 'TMT steel, roofing sheets, FMCG distributions, hardware',
        suitableVehicles: ['Eicher Pro 14ft', 'Eicher Pro 17ft', 'BharatBenz 20ft / 24ft']
      },
      {
        origin: 'Guwahati',
        destination: 'Agartala',
        distanceKm: 540,
        highway: 'NH-6 & NH-8 (Tripura Corridor)',
        corridorSlug: 'guwahati-to-agartala',
        typicalCargo: 'Medical supplies, packaged foods, rubber industry inputs, retail stock',
        suitableVehicles: ['Eicher Pro 17ft', 'BharatBenz 20ft / 24ft', '32ft Container']
      },
      {
        origin: 'Guwahati',
        destination: 'Siliguri',
        distanceKm: 438,
        highway: 'NH-27 (East-West Gateway)',
        corridorSlug: 'guwahati-to-siliguri',
        typicalCargo: 'Tea consignments, plywood, agro produce, industrial spares',
        suitableVehicles: ['Eicher Pro 17ft', 'BharatBenz 20ft / 24ft', '32ft Container']
      },
      {
        origin: 'Guwahati',
        destination: 'Kolkata',
        distanceKm: 1015,
        highway: 'NH-27 & NH-12 (Trunk Line)',
        corridorSlug: 'guwahati-to-kolkata',
        typicalCargo: 'Auction tea, timber & bamboo goods, industrial return freight',
        suitableVehicles: ['BharatBenz 20ft / 24ft', '32ft Container', 'Refrigerated Reefer']
      }
    ],
    workflowSteps: SHIPPER_WORKFLOW_STEPS,
    faqs: [
      {
        question: 'Which Northeast India states and routes are supported on Zuggi?',
        answer:
          'Zuggi actively supports commercial freight corridors connecting Assam (Guwahati, Dibrugarh, Jorhat, Tezpur, Silchar, Tinsukia) with Shillong (Meghalaya), Dimapur (Nagaland), Agartala (Tripura), and the Siliguri–Kolkata West Bengal trunk corridors.'
      },
      {
        question: 'Which vehicles work best for hilly Northeast routes like Shillong or Agartala?',
        answer:
          'For hill-gradient corridors, shippers frequently select Mahindra Bolero Maxi Trucks (1.3 MT), Tata 407 LCVs (2.5 MT), or 14ft and 17ft Eicher trucks depending on cargo weight and road restrictions.'
      },
      {
        question: 'Can I book a refrigerated truck for medical or perishable cargo in the Northeast?',
        answer:
          'Yes. Zuggi includes a Refrigerated Reefer Truck category (7 MT) and a refrigeration requirement toggle inside the load posting workflow.'
      },
      {
        question: 'How does interstate delivery confirmation work?',
        answer:
          'Upon reaching the destination city, the assigned driver captures instant photo and OTP proof of delivery with the receiver before final direct bank settlement.'
      }
    ],
    relatedSlugs: [
      '/truck-booking-guwahati',
      '/truck-transport-assam',
      '/online-freight-booking',
      '/logistics-companies-assam'
    ]
  },
  {
    slug: '/online-freight-booking',
    shortLabel: 'Online Freight Booking',
    targetKeyword: 'Freight booking online India',
    seoTitle: 'Online Freight Booking in India | Commercial Trucks | Zuggi',
    metaDescription:
      'Book commercial freight online in India with Zuggi. Post full or part loads, compare direct transporter quotes, track live GPS & complete GST-ready settlements.',
    eyebrow: 'Digital Commercial Freight Exchange',
    h1: 'Online Freight Booking for Commercial Shippers in India',
    heroLead:
      'Replace manual transport phone calls with one transparent workflow: post full-load or part-load freight online, compare direct bids from onboarded truck owners, track shipments live, and settle securely with GST invoicing.',
    heroImageKey: 'hub',
    heroImageAlt: 'Commercial freight dispatch hub managing online truck bookings and cargo loading',
    audience: 'shipper',
    primaryCtaLabel: 'Post a Commercial Load',
    secondaryCtaLabel: 'Compare All 10 Vehicle Categories',
    secondaryCtaPath: '/fleet',
    areaServed: ['India', 'Assam', 'Northeast India', 'West Bengal'],
    serviceType: 'Online Commercial Freight Booking Marketplace',
    highlights: [
      {
        label: 'Full-Load (FTL) & Part-Load (PTL)',
        detail: 'Specify exact cargo weight, package count, body type, and pickup date for either dedicated full trucks or part-loads.'
      },
      {
        label: 'Direct Quote Comparison',
        detail: 'Review side-by-side bids directly from registered truck owners, drivers, and fleet operators before assigning a vehicle.'
      },
      {
        label: 'Live GPS Tracking & Arrival Alerts',
        detail: 'Monitor assigned trucks on live maps with automated arrival alerts near pickup and delivery points.'
      },
      {
        label: 'Direct Bank Settlement & GST',
        detail: 'Complete direct shipper-to-transporter bank settlement with transparent pricing and digital GST consignment invoices.'
      }
    ],
    sections: [
      {
        heading: 'Core Capabilities of Zuggi’s Online Freight Platform',
        intro:
          'Zuggi is built as a practical digital freight marketplace covering every operational step between posting a commercial requirement and archiving the final GST invoice.',
        subsections: [
          {
            subheading: 'Structured Load Posting & Vehicle Matching',
            body: 'Shippers choose from 10 commercial vehicle categories—from 500 kg three-wheelers up to 15 MT 32ft multi-axle containers and 7 MT refrigerated reefers—along with cargo categories such as tea, FMCG, building materials, industrial machinery, electronics, and pharmaceuticals.'
          },
          {
            subheading: 'Competitive Freight Bidding Without Opaque Middlemen',
            body: 'Posted loads become visible to onboarded transporters and fleet owners who submit transparent quotes directly inside the platform, letting shippers choose based on bid value and vehicle fit.'
          }
        ]
      },
      {
        heading: 'From Pickup Loading to OTP-Verified Delivery & Payment',
        intro:
          'Booking a truck online is only half the job—reliable execution on the highway depends on verified milestones and clean financial documentation.',
        subsections: [
          {
            subheading: 'Real-Time Shipment Tracking & Delivery Confirmation',
            body: 'Once dispatched, trips provide live GPS tracking, live ETA calculations, arrival alerts, and instant photo and OTP proof of delivery.'
          },
          {
            subheading: 'Direct Bank Payments & Digital Invoicing',
            body: 'Shippers pay directly into the transporter’s bank account upon verified loading and OTP-confirmed delivery with transparent pricing and GST-compliant tax invoices.'
          }
        ]
      }
    ],
    featuredVehicleIds: ['three_wheeler', 'tata_ace', 'bolero_pickup', 'tata_407', 'eicher_14ft', 'eicher_17ft', 'truck_20ft', 'container_32ft', 'reefer_cold_chain'],
    featuredRoutes: [
      {
        origin: 'Guwahati',
        destination: 'Kolkata',
        distanceKm: 1015,
        highway: 'NH-27 & NH-12',
        corridorSlug: 'guwahati-to-kolkata',
        typicalCargo: 'Tea exports, industrial goods, containers, packaged commodities',
        suitableVehicles: ['BharatBenz 20ft / 24ft', '32ft Container', 'Refrigerated Reefer']
      },
      {
        origin: 'Guwahati',
        destination: 'Siliguri',
        distanceKm: 438,
        highway: 'NH-27',
        corridorSlug: 'guwahati-to-siliguri',
        typicalCargo: 'FMCG linehaul, tea, plywood, agro produce',
        suitableVehicles: ['Eicher Pro 17ft', 'BharatBenz 20ft / 24ft', '32ft Container']
      },
      {
        origin: 'Guwahati',
        destination: 'Dibrugarh',
        distanceKm: 442,
        highway: 'NH-27 & NH-37',
        corridorSlug: 'guwahati-to-dibrugarh',
        typicalCargo: 'Industrial machinery, steel, FMCG, tea garden supplies',
        suitableVehicles: ['Eicher Pro 17ft', 'BharatBenz 20ft / 24ft', '32ft Container']
      }
    ],
    workflowSteps: SHIPPER_WORKFLOW_STEPS,
    faqs: [
      {
        question: 'How do I book commercial freight online on Zuggi?',
        answer:
          'Sign in to the Shipper portal with your mobile number, click Post a Load, enter pickup/delivery details, cargo weight, and required truck category, then compare direct bids from registered transporters before confirming.'
      },
      {
        question: 'Does Zuggi guarantee fixed freight rates before bidding?',
        answer:
          'No. Freight quotes are submitted directly by truck owners and fleet operators based on your exact route, tonnage, vehicle body type, and schedule so you always see real market quotes.'
      },
      {
        question: 'How does the payment and delivery verification workflow operate?',
        answer:
          'Zuggi supports direct shipper-to-transporter bank settlement with transparent pricing directly from verified fleet owners, backed by instant photo and OTP proof of delivery at unloading.'
      },
      {
        question: 'Can both small businesses and enterprise shippers use Zuggi?',
        answer:
          'Yes. Whether you need a 3-Wheeler Cargo or Tata Ace for local commercial cartons or a 32ft container for interstate linehaul, the same online load posting, tracking, and GST invoicing workflow applies.'
      }
    ],
    relatedSlugs: [
      '/truck-booking-guwahati',
      '/truck-transport-assam',
      '/northeast-india-transport',
      '/truck-loads'
    ]
  },
  {
    slug: '/truck-loads',
    shortLabel: 'Truck Loads for Transporters',
    targetKeyword: 'Truck loads for transporters',
    seoTitle: 'Daily Truck Loads in Guwahati & Northeast – Direct Payment | Zuggi',
    metaDescription:
      'Find verified daily freight loads from Guwahati to Dibrugarh, Silchar, Agartala & Shillong. Attach your truck on Zuggi and get direct shipper bookings.',
    eyebrow: 'Zuggi Partner — Drivers, Truck Owners & Fleet Operators',
    h1: 'Find Commercial Truck Loads for Transporters & Fleet Owners',
    heroLead:
      'Connect directly with commercial shippers posting full-load and part-load requirements. Onboard your trucks on Zuggi Partner, bid directly on matching loads, manage drivers, and receive structured bank settlements.',
    heroImageKey: 'highway',
    heroImageAlt: 'Commercial trucks and fleet operators hauling freight loads on Indian highways',
    audience: 'transporter',
    primaryCtaLabel: 'Open Zuggi Partner Portal',
    secondaryCtaLabel: 'Browse Public Freight Listings',
    secondaryCtaPath: '/freight',
    areaServed: ['Assam', 'Northeast India', 'West Bengal', 'India'],
    serviceType: 'Commercial Truck Loads Marketplace for Transporters',
    highlights: [
      {
        label: 'Direct Freight Bidding',
        detail: 'View shipper load specifications—pickup, destination, weight, and truck type—and submit your quote directly.'
      },
      {
        label: 'Multi-Role Partner Dashboards',
        detail: 'Dedicated tools for independent drivers, single-truck vehicle owners, and multi-vehicle fleet operators.'
      },
      {
        label: 'Digital Onboarding & Fleet Management',
        detail: 'Upload Driving License, Vehicle RC, insurance, and commercial permit documents and assign drivers to vehicles.'
      },
      {
        label: 'Direct Bank Payouts',
        detail: 'Receive direct bank settlement with transparent pricing after instant photo and OTP proof of delivery.'
      }
    ],
    sections: [
      {
        heading: 'Built for Drivers, Vehicle Owners, and Fleet Operators',
        intro:
          'Idle trucks and empty return trips erode transporter margins. Zuggi Partner gives commercial vehicle operators direct visibility into posted shipper loads across Assam, Northeast India, and connecting trunk lanes.',
        subsections: [
          {
            subheading: 'Simple Transporter & Vehicle Onboarding',
            body: 'Register with mobile OTP verification, submit identity KYC, Driving License, Vehicle Registration Certificate (RC), fitness, insurance, and permit records, and add your vehicles to start quoting on loads.'
          },
          {
            subheading: 'Assign Drivers & Manage Live Trips',
            body: 'Fleet partners can register multiple trucks and drivers, assign a driver to an accepted booking, share live GPS trip links, update transit milestones, and record delivery via instant photo and OTP proof of delivery.'
          }
        ]
      },
      {
        heading: 'Transparent Load Information & Settlement Flow',
        intro:
          'Every load listing clearly specifies cargo details before you submit a bid so you can price trips accurately based on distance, terrain, and truck capacity.',
        subsections: [
          {
            subheading: 'Clear Consignment Specifications Before Bidding',
            body: 'Inspect pickup city, delivery city, estimated highway distance, cargo category, weight in kg, full-load vs. part-load requirement, and body type (open, tarpaulin, closed container, flatbed, or refrigerated) upfront.'
          },
          {
            subheading: 'Direct Bank Settlement Directly From Verified Shippers',
            body: 'Once your bid is accepted and delivery is verified with instant photo and OTP proof of delivery, you receive direct bank settlement with transparent, upfront pricing.'
          }
        ]
      }
    ],
    featuredVehicleIds: ['tata_ace', 'bolero_pickup', 'ashok_leyland_dost', 'tata_407', 'eicher_14ft', 'eicher_17ft', 'truck_20ft', 'container_32ft'],
    featuredRoutes: [
      {
        origin: 'Dibrugarh',
        destination: 'Guwahati',
        distanceKm: 442,
        highway: 'NH-37 & NH-27',
        corridorSlug: 'dibrugarh-to-guwahati',
        typicalCargo: 'Return tea consignments, plywood, agro bulk',
        suitableVehicles: ['Eicher Pro 14ft', 'Eicher Pro 17ft', '32ft Container']
      },
      {
        origin: 'Tezpur',
        destination: 'Dimapur',
        distanceKm: 215,
        highway: 'NH-15 & NH-29',
        corridorSlug: 'tezpur-to-dimapur',
        typicalCargo: 'TMT steel rebars, galvanized roofing sheets, hardware',
        suitableVehicles: ['Eicher Pro 17ft', 'BharatBenz 20ft / 24ft']
      },
      {
        origin: 'Guwahati',
        destination: 'Siliguri',
        distanceKm: 438,
        highway: 'NH-27',
        corridorSlug: 'guwahati-to-siliguri',
        typicalCargo: 'Tea, plywood, industrial spares, e-commerce linehaul',
        suitableVehicles: ['Eicher Pro 17ft', 'BharatBenz 20ft / 24ft', '32ft Container']
      },
      {
        origin: 'Guwahati',
        destination: 'Shillong',
        distanceKm: 98,
        highway: 'NH-6',
        corridorSlug: 'guwahati-to-shillong',
        typicalCargo: 'Packaged groceries, FMCG, retail electronics',
        suitableVehicles: ['Tata Ace', 'Mahindra Bolero Maxi Truck', 'Tata 407 LCV']
      }
    ],
    workflowSteps: TRANSPORTER_WORKFLOW_STEPS,
    faqs: [
      {
        question: 'Who can register on Zuggi to find truck loads?',
        answer:
          'Independent commercial drivers, single-vehicle truck owners, and multi-truck fleet operators or transport companies with valid commercial vehicles and KYC/RC documentation can register through the Zuggi Partner portal.'
      },
      {
        question: 'What documents are needed for transporter onboarding?',
        answer:
          'Partners submit mobile OTP verification, identity KYC (PAN/GSTIN where applicable), Driving License, Vehicle Registration Certificate (RC), insurance, commercial permit details, and bank payout details.'
      },
      {
        question: 'What commercial vehicle sizes can bid on loads?',
        answer:
          'Zuggi supports 10 commercial vehicle categories—from 3-Wheeler Cargo (500 kg) and Tata Ace (850 kg) through Bolero Pickup, Dost+, Tata 407, Eicher 14ft/17ft, 20ft/24ft trucks, 32ft SXL/MXL containers, and refrigerated reefers.'
      },
      {
        question: 'How do transporters receive freight payments?',
        answer:
          'Payments settle directly to your bank account with transparent pricing once unloading is confirmed with instant photo and OTP proof of delivery.'
      }
    ],
    relatedSlugs: [
      '/truck-booking-guwahati',
      '/truck-transport-assam',
      '/truck-hire-guwahati-dibrugarh',
      '/online-freight-booking'
    ]
  },
  {
    slug: '/logistics-companies-assam',
    shortLabel: 'Logistics Companies Assam',
    targetKeyword: 'Logistics companies in Assam',
    seoTitle: 'Digital Freight & Logistics Marketplace in Assam | Zuggi',
    metaDescription:
      'Compare how Zuggi’s commercial freight marketplace in Assam connects shippers directly with onboarded truck owners, live GPS tracking, OTP delivery proof & GST billing.',
    eyebrow: 'Assam Commercial Freight Technology',
    h1: 'A Direct Commercial Freight Marketplace for Assam Logistics',
    heroLead:
      'Businesses comparing logistics companies in Assam can use Zuggi to connect directly with onboarded truck owners, fleet operators, and transporters—bringing transparent freight bidding, live GPS tracking, and digital invoicing into one platform.',
    heroImageKey: 'hub',
    heroImageAlt: 'Assam commercial logistics and freight operations hub connecting shippers with truck fleets',
    audience: 'shipper',
    primaryCtaLabel: 'Start Shipping on Zuggi',
    secondaryCtaLabel: 'Contact Guwahati Dispatch Desk',
    secondaryCtaPath: '/contact',
    areaServed: ['Assam', 'Guwahati', 'Dibrugarh', 'Jorhat', 'Silchar', 'Tezpur', 'Tinsukia'],
    serviceType: 'Commercial Freight Marketplace in Assam',
    highlights: [
      {
        label: 'Direct Marketplace Model',
        detail: 'Connect directly with onboarded Assam truck owners and fleet partners instead of multi-layer manual brokerage.'
      },
      {
        label: 'End-to-End Consignment Control',
        detail: 'Manage load posting, quotation comparison, vehicle assignment, GPS monitoring, and GST invoicing from one dashboard.'
      },
      {
        label: 'Built in Guwahati for Assam Trade',
        detail: 'Designed around Assam’s real cargo types—tea, building materials, FMCG, agro produce, and industrial supplies.'
      },
      {
        label: 'Verified Handover & Direct Payments',
        detail: 'Combine instant photo and OTP proof of delivery with direct bank settlement and transparent pricing directly from verified fleet owners.'
      }
    ],
    sections: [
      {
        heading: 'How a Digital Freight Marketplace Differs From Traditional Assam Brokers',
        intro:
          'When evaluating logistics companies in Assam, businesses often face manual rate negotiations, limited transit updates once a truck leaves the warehouse, and slow paper delivery reconciliation. Zuggi digitizes these core workflows.',
        subsections: [
          {
            subheading: 'Transparent Direct Bidding vs. Manual Phone Brokerage',
            body: 'Shippers publish structured load specifications once and compare competitive bids directly from registered transporters and fleet owners rather than chasing unverified phone quotes.'
          },
          {
            subheading: 'Documented Compliance & Digital Records',
            body: 'Every transporter onboarding captures vehicle RC, driving license, and permit documents, while completed bookings store digital GST invoices and photo/OTP delivery records in the shipper dashboard.'
          }
        ]
      },
      {
        heading: 'Operational Features Supporting Assam Commercial Supply Chains',
        intro:
          'Zuggi equips manufacturers, wholesale distributors, tea estates, and project contractors with practical dispatch visibility across Assam and connecting Northeast corridors.',
        subsections: [
          {
            subheading: 'Live GPS Location, ETA & Arrival Alerts',
            body: 'Track assigned trucks along NH-27, NH-37, NH-15, and NH-6 with live ETA estimates and automated notifications when the vehicle enters pickup or delivery zones.'
          },
          {
            subheading: 'Dedicated Shipper, Fleet & Operations Support',
            body: 'Use role-specific portals for shippers and fleet partners, backed by Zuggi’s Guwahati operations desk for dispatch coordination and support ticketing.'
          }
        ]
      }
    ],
    featuredVehicleIds: ['tata_ace', 'bolero_pickup', 'tata_407', 'eicher_14ft', 'eicher_17ft', 'truck_20ft', 'container_32ft'],
    featuredRoutes: [
      {
        origin: 'Guwahati',
        destination: 'Dibrugarh',
        distanceKm: 442,
        highway: 'NH-27 & NH-37',
        corridorSlug: 'guwahati-to-dibrugarh',
        typicalCargo: 'Tea garden machinery, FMCG, construction steel, pharma',
        suitableVehicles: ['Eicher Pro 17ft', 'BharatBenz 20ft / 24ft', '32ft Container']
      },
      {
        origin: 'Guwahati',
        destination: 'Jorhat',
        distanceKm: 308,
        highway: 'NH-27 & NH-715',
        corridorSlug: 'guwahati-to-jorhat',
        typicalCargo: 'Retail groceries, tea estate supplies, hardware, tiles',
        suitableVehicles: ['Tata 407 LCV', 'Eicher Pro 14ft', 'Eicher Pro 17ft']
      },
      {
        origin: 'Guwahati',
        destination: 'Silchar',
        distanceKm: 325,
        highway: 'NH-6 (Barak Valley Corridor)',
        corridorSlug: 'guwahati-to-silchar',
        typicalCargo: 'Cement, wholesale grains, beverages, consumer goods',
        suitableVehicles: ['Mahindra Bolero Maxi Truck', 'Tata 407 LCV', 'Eicher Pro 17ft']
      },
      {
        origin: 'Guwahati',
        destination: 'Tezpur',
        distanceKm: 182,
        highway: 'NH-27 & NH-15',
        corridorSlug: 'guwahati-to-tezpur',
        typicalCargo: 'Agricultural inputs, dairy, FMCG, iron & hardware',
        suitableVehicles: ['Mahindra Bolero Maxi Truck', 'Tata 407 LCV', 'Eicher Pro 14ft']
      }
    ],
    workflowSteps: SHIPPER_WORKFLOW_STEPS,
    faqs: [
      {
        question: 'Is Zuggi a traditional logistics company or a commercial freight marketplace?',
        answer:
          'Zuggi is a commercial freight marketplace headquartered in Guwahati, Assam that connects shippers directly with onboarded truck owners, drivers, and fleet operators, providing digital load posting, bidding, live GPS tracking, instant photo and OTP proof of delivery, and GST invoicing.'
      },
      {
        question: 'What industries in Assam use Zuggi for road freight?',
        answer:
          'Zuggi supports commercial goods categories including packaged and bulk tea, FMCG and groceries, building materials and steel, agricultural produce, industrial machinery, pharmaceuticals, textiles, and general commercial freight.'
      },
      {
        question: 'How can a business get GST invoices for Assam freight shipments?',
        answer:
          'Every completed booking on Zuggi generates a digital GST-compliant consignment invoice accessible directly from the Shipper dashboard.'
      },
      {
        question: 'Can Assam transport companies and fleet owners join Zuggi?',
        answer:
          'Yes. Fleet operators and transport companies can onboard their trucks and drivers on the Zuggi Partner portal to bid directly on commercial loads posted across Assam and Northeast India.'
      }
    ],
    relatedSlugs: [
      '/truck-booking-guwahati',
      '/truck-transport-assam',
      '/northeast-india-transport',
      '/online-freight-booking'
    ]
  },

  // --- DAY 3: 5 B2B INDUSTRY LOGISTICS LANDING PAGES (/industries/*) ---
  {
    slug: '/industries/fmcg-logistics-northeast',
    category: 'industry',
    shortLabel: 'FMCG & Grocery Logistics',
    targetKeyword: 'FMCG & grocery distribution transport Northeast India',
    seoTitle: 'FMCG & Grocery Distribution Transport in Northeast India | Zuggi',
    metaDescription:
      'Reliable FMCG & grocery truck transport from Guwahati C&F hubs to Assam, Shillong, Silchar, Dimapur & Agartala. Weatherproof containers, live GPS & direct driver POD payment.',
    eyebrow: 'B2B Industry Logistics · FMCG & Consumer Goods',
    h1: 'FMCG & Grocery Distribution Transport Across Northeast India',
    heroLead:
      'Move packaged food, beverages, edible oils, personal care cartons, and wholesale kirana stock from Guwahati C&F depots to Upper Assam, Barak Valley, Meghalaya, Nagaland, Manipur, and Tripura with weather-protected trucks, direct transporter rates with no middleman markup, and direct-to-driver POD payment.',
    heroImageKey: 'hub',
    heroImageAlt: 'Closed container trucks loading packaged FMCG and grocery cartons at a Guwahati C&F distribution hub',
    audience: 'shipper',
    primaryCtaLabel: 'Get Corporate Freight Quote',
    secondaryCtaLabel: 'Calculate FMCG Freight Rate',
    secondaryCtaPath: '/tools/freight-calculator',
    areaServed: ['Guwahati', 'Assam', 'Meghalaya', 'Nagaland', 'Manipur', 'Tripura', 'Mizoram', 'Northeast India'],
    serviceType: 'FMCG & Grocery Commercial Truck Distribution in Northeast India',
    highlights: [
      {
        label: 'Zero Monsoon Cargo Damage',
        detail: 'Book sealed closed-container Eicher 14ft/17ft and 32ft SXL trucks or double-tarpaulin LCVs built for Assam rain corridors.'
      },
      {
        label: 'Direct-to-Driver Bank Payment',
        detail: 'Pay transporters directly upon instant photo and OTP proof of delivery with transparent pricing and clear billing records.'
      },
      {
        label: 'On-Time C&F & Super-Stockist Dispatch',
        detail: 'Dispatch daily secondary and primary loads from Changsari, Amingaon, Lokhra, and Beltola depots with live GPS ETA alerts.'
      },
      {
        label: 'GST Invoices & Digital Bilty',
        detail: 'Receive instant digital LR / Consignment Notes and GST-ready freight invoices for clean corporate accounting and audit compliance.'
      }
    ],
    sections: [
      {
        heading: 'Industry-Specific Challenges in Northeast FMCG Distribution',
        intro:
          'Consumer goods companies, C&F agents, and regional super-stockists in Guwahati face uniquely tough operating conditions across the Seven Sisters—from heavy monsoon showers and narrow hill approaches to unpredictable broker vehicle placement during festival peaks.',
        subsections: [
          {
            subheading: 'Monsoon Water Damage & Pilferage on Multi-District Lanes',
            body: 'Corrugated grocery cartons, sugar bags, biscuits, and personal care packs deteriorate rapidly if exposed to Assam rain or loose single-sheet covers. Zuggi lets dispatch managers mandate Closed Container or Double-Tarpaulin body types upfront so only weather-sealed, KYC-verified vehicles quote on your FMCG loads.'
          },
          {
            subheading: 'Peak-Season Truck Shortages & Unpredictable Broker Markups',
            body: 'During Bihu, Durga Puja, and quarter-end sales pushes, traditional transport brokers inflate ad-hoc freight rates by 15%–25% and delay truck reporting. On Zuggi, your corporate team posts loads directly to Parivahan-verified truck owners and fleet operators running daily Guwahati–Upper Assam and hill lanes, securing direct transporter rates with no middleman markup.'
          }
        ]
      },
      {
        heading: 'Why FMCG Shippers Prefer Direct Bank Payment on Delivery',
        intro:
          'When fleet owners wait 45–60 days for broker settlements, driver commitment drops and vehicle placement suffers on rural Northeast routes. Zuggi’s direct-to-transporter bank payment upon verified delivery solves supply reliability at the root.',
        subsections: [
          {
            subheading: 'Instant Photo & OTP Proof of Delivery',
            body: 'At the distributor godown in Dibrugarh, Silchar, Shillong, or Agartala, the assigned driver captures signed delivery photographs and validates a 4-digit Receiver OTP before final payment—eliminating missing paper LRs and shortage disputes.'
          },
          {
            subheading: 'Transparent Direct Pricing & Dedicated Corporate Dispatch Desk',
            body: 'With transparent upfront pricing and direct settlement, drivers prioritize Zuggi FMCG dispatches, giving your C&F warehouse faster truck turnaround, predictable route transit times, and consolidated GST documentation inside the Shipper Business Dashboard.'
          }
        ]
      }
    ],
    featuredVehicleIds: ['tata_ace', 'bolero_pickup', 'tata_407', 'eicher_14ft', 'eicher_17ft', 'container_32ft'],
    featuredRoutes: [
      {
        origin: 'Guwahati',
        destination: 'Dibrugarh',
        distanceKm: 442,
        highway: 'NH-27 & NH-37 (Upper Assam Corridor)',
        corridorSlug: 'guwahati-to-dibrugarh',
        typicalCargo: 'C&F FMCG cartons, packaged foods, beverages & personal care stock',
        suitableVehicles: ['Eicher Pro 14ft', 'Eicher Pro 17ft', '32ft Container']
      },
      {
        origin: 'Guwahati',
        destination: 'Shillong',
        distanceKm: 98,
        highway: 'NH-6 (Hill Distribution Corridor)',
        corridorSlug: 'guwahati-to-shillong',
        typicalCargo: 'Wholesale kirana, edible oil tins, packaged snacks & dairy staples',
        suitableVehicles: ['Tata Ace', 'Mahindra Bolero Maxi Truck', 'Tata 407 LCV']
      },
      {
        origin: 'Guwahati',
        destination: 'Silchar',
        distanceKm: 325,
        highway: 'NH-6 (Barak Valley Distribution)',
        corridorSlug: 'guwahati-to-silchar',
        typicalCargo: 'FMCG distributor stock, soft drinks, packaged pulses & soaps',
        suitableVehicles: ['Tata 407 LCV', 'Eicher Pro 14ft', 'Eicher Pro 17ft']
      },
      {
        origin: 'Guwahati',
        destination: 'Agartala',
        distanceKm: 540,
        highway: 'NH-6 & NH-8 (Tripura FMCG Lane)',
        corridorSlug: 'guwahati-to-agartala',
        typicalCargo: 'Branded consumer goods, packaged groceries & retail cartons',
        suitableVehicles: ['Eicher Pro 17ft', 'BharatBenz 20ft / 24ft', '32ft Container']
      }
    ],
    workflowSteps: SHIPPER_WORKFLOW_STEPS,
    faqs: [
      {
        question: 'Which trucks are best for FMCG and grocery distribution from Guwahati to Northeast towns?',
        answer:
          'For primary C&F stock transfers along NH-27 and NH-37, shippers typically book 32ft SXL/MXL closed containers or Eicher 17ft closed-body trucks. For secondary distributor deliveries to hill towns like Shillong, Kohima, and Aizawl, Tata 407, Eicher 14ft, and Mahindra Bolero Pickups provide optimal maneuverability.'
      },
      {
        question: 'How does direct transporter payment on delivery benefit corporate FMCG shippers?',
        answer:
          'Direct bank settlement upon instant photo and OTP proof of delivery removes broker delays and surprise deductions, encouraging verified fleet owners to prioritize your warehouse dispatches while protecting your goods until the receiver confirms intact carton delivery.'
      },
      {
        question: 'Can Zuggi handle recurring weekly or monthly FMCG dispatch schedules with GST billing?',
        answer:
          'Yes. Corporate C&F agents and distributors can schedule recurring multi-drop or full-truckload dispatches, track every trip live on GPS, and download digital LRs and GST-compliant invoices from the Zuggi Business Dashboard.'
      }
    ],
    relatedSlugs: [
      '/industries/ecommerce-retail-freight',
      '/industries/tea-agriculture-transport-assam',
      '/truck-booking-guwahati',
      '/online-freight-booking'
    ]
  },
  {
    slug: '/industries/construction-material-transport',
    category: 'industry',
    shortLabel: 'Construction Material Transport',
    targetKeyword: 'Cement, steel & construction material truck transport Assam',
    seoTitle: 'Cement, Steel & Construction Material Truck Transport Assam | Zuggi',
    metaDescription:
      'Hire heavy open-body & flatbed trucks for cement, TMT steel bars, sand, tiles & infrastructure cargo across Assam & Northeast India. Direct driver payment on POD.',
    eyebrow: 'B2B Industry Logistics · Cement, Steel & Infrastructure',
    h1: 'Cement, Steel & Construction Material Truck Transport in Assam',
    heroLead:
      'Move OPC/PPC cement bags, TMT steel rebars, GI roofing sheets, ceramic tiles, PVC pipes, and project machinery from plants and stockyards across Guwahati, Lumding, Sonapur, Bongaigaon, and Meghalaya cement belts directly to construction sites at direct transporter rates with no middleman markup.',
    heroImageKey: 'highway',
    heroImageAlt: 'Heavy open-body and flatbed commercial trucks transporting cement and TMT steel along an Assam highway',
    audience: 'shipper',
    primaryCtaLabel: 'Get Corporate Freight Quote',
    secondaryCtaLabel: 'Calculate Heavy Load Fare',
    secondaryCtaPath: '/tools/freight-calculator',
    areaServed: ['Assam', 'Guwahati', 'Meghalaya', 'Nagaland', 'Arunachal Pradesh', 'Upper Assam', 'Barak Valley'],
    serviceType: 'Cement, Steel & Construction Material Commercial Road Freight in Assam',
    highlights: [
      {
        label: 'Heavy Payload Fleet (2.5 MT – 15 MT+)',
        detail: 'Source Open-Body, Flatbed, and High-Deck BharatBenz 20ft/24ft trucks, Eicher 17ft, and hill-ready Bolero Pickups for site access.'
      },
      {
        label: 'Direct Bank Payment on Delivery',
        detail: 'Transparent direct pricing and verified site handover via instant photo and OTP proof of delivery so drivers deliver on schedule even at remote project sites.'
      },
      {
        label: 'Moisture-Safe Cement Tarpaulin Spec',
        detail: 'Mandate waterproof heavy-duty tarpaulin covers when booking cement, plaster, or lime bags during Assam’s humid and monsoon months.'
      },
      {
        label: 'Verified Weighbridge & GST Audit Trail',
        detail: 'Track exact route progress via live GPS, capture unloading challan photos, and maintain clean GST invoices for EPC & contractor billing.'
      }
    ],
    sections: [
      {
        heading: 'Solving Construction & Infrastructure Freight Bottlenecks in Assam',
        intro:
          'EPC contractors, cement dealers, steel rolling mills, and hardware wholesalers across Assam cannot afford idle crane crews or concrete batching delays caused by late trucks or overloaded unverified vehicles.',
        subsections: [
          {
            subheading: 'Heavy Tonnage Compliance & Long-Length Steel Handling',
            body: 'TMT iron bars (12m bent or straight), structural steel channels, and heavy ceramic tile pallets require properly rated axles and open/flatbed decks. Zuggi matches your tonnage directly with Parivahan-verified BharatBenz 20ft/24ft heavy trucks and Eicher 17ft units with validated RC, fitness, and commercial permits.'
          },
          {
            subheading: 'Remote Site Delivery & Cement Humidity Protection',
            body: 'Infrastructure projects in Arunachal Pradesh, Karbi Anglong, Barak Valley, and Nagaland often involve last-mile unpaved approaches and sudden rainfall. Shippers specify terrain-suitable trucks and heavy tarpaulin requirements upfront to prevent cement clumping and roadside transshipment losses.'
          }
        ]
      },
      {
        heading: 'Direct-to-Driver POD Payment Benefits for EPC & Material Dealers',
        intro:
          'Traditional construction transport brokers frequently withhold driver advances or take opaque per-ton commissions, resulting in mid-route halts and inflated per-bag freight costs.',
        subsections: [
          {
            subheading: 'Transparent Direct Pricing & Faster Fleet Availability',
            body: 'By paying verified truck owners directly upon POD confirmation at your project site or hardware yard, you eliminate multi-tier brokerage margins and secure consistent truck supply even during peak post-monsoon construction booms.'
          },
          {
            subheading: 'Site Engineer OTP Sign-Off & Digital Chalan Proof',
            body: 'Drivers upload unloading site photos and verify the 4-digit Delivery POD PIN with your site supervisor before balance release—giving head-office procurement teams airtight proof of quantity received and GST-compliant transport bills.'
          }
        ]
      }
    ],
    featuredVehicleIds: ['bolero_pickup', 'tata_407', 'eicher_14ft', 'eicher_17ft', 'truck_20ft'],
    featuredRoutes: [
      {
        origin: 'Tezpur',
        destination: 'Dimapur',
        distanceKm: 215,
        highway: 'NH-15 & NH-29',
        corridorSlug: 'tezpur-to-dimapur',
        typicalCargo: 'TMT steel rebars, GI roofing sheets, OPC/PPC cement bags & structural hardware',
        suitableVehicles: ['Eicher Pro 17ft', 'BharatBenz 20ft / 24ft']
      },
      {
        origin: 'Guwahati',
        destination: 'Itanagar',
        distanceKm: 328,
        highway: 'NH-27, NH-15 & NH-415 via Banderdewa',
        corridorSlug: 'guwahati-to-itanagar',
        typicalCargo: 'Cement bags, road construction material, electrical poles & iron hardware',
        suitableVehicles: ['Mahindra Bolero Maxi Truck', 'Eicher Pro 14ft', 'Eicher Pro 17ft']
      },
      {
        origin: 'Guwahati',
        destination: 'Silchar',
        distanceKm: 325,
        highway: 'NH-6 (Barak Valley Corridor)',
        corridorSlug: 'guwahati-to-silchar',
        typicalCargo: 'Cement consignments, tiles, sanitaryware, PVC pipes & TMT steel',
        suitableVehicles: ['Tata 407 LCV', 'Eicher Pro 17ft', 'BharatBenz 20ft / 24ft']
      },
      {
        origin: 'Guwahati',
        destination: 'Bongaigaon',
        distanceKm: 178,
        highway: 'NH-17 & NH-27 (Lower Assam Corridor)',
        corridorSlug: 'guwahati-to-bongaigaon',
        typicalCargo: 'Steel fabrication, refinery piping, cement & industrial hardware',
        suitableVehicles: ['Eicher Pro 14ft', 'Eicher Pro 17ft', 'BharatBenz 20ft / 24ft']
      }
    ],
    workflowSteps: SHIPPER_WORKFLOW_STEPS,
    faqs: [
      {
        question: 'Which trucks can I book on Zuggi for cement bags and TMT steel bars in Assam?',
        answer:
          'For bulk cement and TMT steel dispatches (6 to 12+ metric tonnes), shippers book Eicher Pro 17ft (6.5 MT) and BharatBenz 20ft/24ft Open-Body or Flatbed trucks (10 MT). For smaller dealer deliveries or narrow hilly project sites, Bolero Maxi Trucks (1.3 MT) and Tata 407 LCVs (2.5 MT) are readily available.'
      },
      {
        question: 'How does Zuggi protect cement and gypsum loads during Assam rain?',
        answer:
          'Shippers can select mandatory Waterproof Tarpaulin Coverage or Closed Container options when posting a load, ensuring only equipped trucks bid and drivers maintain dry deck protection from factory loading to site unloading.'
      },
      {
        question: 'How does payment and delivery verification work at remote construction sites?',
        answer:
          'Zuggi uses live GPS tracking and a 4-digit Delivery OTP shared with your site engineer or dealer. Once unloading is inspected with instant photo and OTP proof of delivery, payment settles directly to the verified transporter with transparent pricing and GST documentation.'
      }
    ],
    relatedSlugs: [
      '/industries/fmcg-logistics-northeast',
      '/truck-transport-assam',
      '/truck-booking-guwahati',
      '/online-freight-booking'
    ]
  },
  {
    slug: '/industries/tea-agriculture-transport-assam',
    category: 'industry',
    shortLabel: 'Tea & Agriculture Transport',
    targetKeyword: 'Tea & agriculture goods transport Assam Dibrugarh Jorhat Guwahati',
    seoTitle: 'Tea & Agriculture Goods Transport in Assam – Dibrugarh, Jorhat to Guwahati | Zuggi',
    metaDescription:
      'Moisture-safe truck transport for Assam CTC/Orthodox tea chests & agro produce from Dibrugarh, Jorhat, Tinsukia & Nagaon to Guwahati Tea Auction Centre & Kolkata.',
    eyebrow: 'B2B Industry Logistics · Assam Tea Gardens & Agro Trade',
    h1: 'Tea & Agriculture Goods Transport Across Assam (Dibrugarh, Jorhat to Guwahati)',
    heroLead:
      'Transport Assam CTC & Orthodox tea sacks, garden machinery, ginger, turmeric, bamboo, plywood, and seasonal harvest loads from Dibrugarh, Tinsukia, Jorhat, Sivasagar, Golaghat, and Nagaon directly to the Guwahati Tea Auction Centre (GTAC), Siliguri, and Kolkata at direct transporter rates with no middleman markup.',
    heroImageKey: 'highway',
    heroImageAlt: 'Closed container trucks transporting Assam tea chests and agricultural cargo from Dibrugarh and Jorhat toward Guwahati',
    audience: 'shipper',
    primaryCtaLabel: 'Get Corporate Freight Quote',
    secondaryCtaLabel: 'View Dibrugarh–Guwahati Route',
    secondaryCtaPath: '/corridors/dibrugarh-to-guwahati',
    areaServed: ['Dibrugarh', 'Jorhat', 'Tinsukia', 'Sivasagar', 'Golaghat', 'Guwahati', 'Assam', 'Kolkata'],
    serviceType: 'Assam Tea Estate & Agricultural Produce Commercial Truck Transport',
    highlights: [
      {
        label: 'Moisture-Proof Tea Transport',
        detail: 'Clean, dry, odor-free Closed Containers (Eicher 14ft/17ft & 32ft) and double-tarpaulin trucks engineered to preserve Assam tea aroma.'
      },
      {
        label: 'Direct Garden-to-GTAC & Kolkata Lanes',
        detail: 'Dedicated return-load liquidity from Dibrugarh, Tinsukia, and Jorhat estates straight to Guwahati warehouses, Siliguri, and Kolkata ports.'
      },
      {
        label: 'Direct-to-Driver POD Settlement',
        detail: 'Eliminate mandi & transport commission leaks—settle directly with verified truck owners on OTP-verified warehouse POD.'
      },
      {
        label: 'Seasonal Flush & Harvest Capacity',
        detail: 'Scale trucks rapidly during peak second-flush tea dispatches and winter vegetable/spice harvests without middleman rate spikes.'
      }
    ],
    sections: [
      {
        heading: 'Overcoming Tea Estate & Agro Logistics Challenges in Upper Assam',
        intro:
          'Assam produces over half of India’s tea alongside high-value ginger, turmeric, areca nut, and paddy. Moving agricultural and tea consignments from estate factories in Upper Assam to auction warehouses in Guwahati and Kolkata demands strict moisture control and punctual auction-slot arrivals.',
        subsections: [
          {
            subheading: 'Protecting Tea Aroma & Preventing Transit Dampness',
            body: 'Tea paper sacks and jute bags rapidly absorb diesel fumes, chemical residues, or rainwater if loaded onto unclean or poorly covered trucks. Zuggi allows tea garden managers and agro aggregators to specify dry, clean closed-container or fresh double-tarpaulin vehicles—verified before dispatch.'
          },
          {
            subheading: 'Unlocking Competitive Return-Load Rates from Upper Assam',
            body: 'Hundreds of trucks unload FMCG and industrial cargo in Dibrugarh, Tinsukia, and Jorhat every week and seek reliable return loads to Guwahati and Kolkata. By posting directly on Zuggi, tea gardens and FPOs tap into verified return trucks at highly competitive direct market rates.'
          }
        ]
      },
      {
        heading: 'Direct-to-Driver POD Benefits for Tea Gardens & Agro Traders',
        intro:
          'Tea estates and agricultural mandis often lose 6%–12% of freight spend to multi-layer brokerage while struggling with unverified drivers and delayed warehouse arrival updates.',
        subsections: [
          {
            subheading: 'Live GPS ETA for Guwahati Tea Auction Centre (GTAC) Deadlines',
            body: 'Track every tea consignment from the garden factory gate along NH-37 and NH-27 with live highway GPS and arrival alerts at Guwahati warehousing hubs—ensuring you never miss auction cataloguing cut-offs.'
          },
          {
            subheading: 'Transparent Direct Pricing & Instant Photo + OTP Proof of Delivery',
            body: 'Once the warehouse manager verifies bag counts via instant photo and OTP proof of delivery, direct bank settlement releases cleanly to the transporter with GST-compliant freight bills and digital Bilty records.'
          }
        ]
      }
    ],
    featuredVehicleIds: ['bolero_pickup', 'ashok_leyland_dost', 'eicher_14ft', 'eicher_17ft', 'truck_20ft', 'container_32ft'],
    featuredRoutes: [
      {
        origin: 'Dibrugarh',
        destination: 'Guwahati',
        distanceKm: 442,
        highway: 'NH-37 & NH-27 (Upper Assam Tea Corridor)',
        corridorSlug: 'dibrugarh-to-guwahati',
        typicalCargo: 'Assam CTC & Orthodox tea sacks, plywood, bamboo & garden produce',
        suitableVehicles: ['Eicher Pro 14ft', 'Eicher Pro 17ft', '32ft Container']
      },
      {
        origin: 'Jorhat',
        destination: 'Dibrugarh',
        distanceKm: 138,
        highway: 'NH-37 (Tea Estate Belt)',
        corridorSlug: 'jorhat-to-dibrugarh',
        typicalCargo: 'Tea chests, estate machinery, fertilizers & agricultural inputs',
        suitableVehicles: ['Mahindra Bolero Maxi Truck', 'Eicher Pro 14ft', 'Eicher Pro 17ft']
      },
      {
        origin: 'Guwahati',
        destination: 'Kolkata',
        distanceKm: 1015,
        highway: 'NH-27 & NH-12 (Tea Auction Trunk Line)',
        corridorSlug: 'guwahati-to-kolkata',
        typicalCargo: 'Export tea consignments, spices, bamboo products & agro bulk',
        suitableVehicles: ['BharatBenz 20ft / 24ft', '32ft Container']
      },
      {
        origin: 'Guwahati',
        destination: 'Nagaon',
        distanceKm: 124,
        highway: 'NH-27 (Central Assam Agro Corridor)',
        corridorSlug: 'guwahati-to-nagaon',
        typicalCargo: 'Paddy, jute bales, fresh vegetables, mustard seeds & fertilizers',
        suitableVehicles: ['Tata Ace', 'Mahindra Bolero Maxi Truck', 'Eicher Pro 14ft']
      }
    ],
    workflowSteps: SHIPPER_WORKFLOW_STEPS,
    faqs: [
      {
        question: 'Can tea estates book closed-container trucks from Dibrugarh and Jorhat to Guwahati?',
        answer:
          'Yes. Tea factories and warehouses can book clean, moisture-proof Eicher 14ft, Eicher 17ft, and 32ft closed-container trucks from Dibrugarh, Tinsukia, Jorhat, Sivasagar, and Golaghat directly to Guwahati Tea Auction Centre (GTAC), Siliguri, or Kolkata.'
      },
      {
        question: 'How does Zuggi help reduce tea and agricultural freight costs from Upper Assam?',
        answer:
          'Zuggi connects estates and agro traders directly with verified trucks completing outbound deliveries in Upper Assam, eliminating middleman markups and providing transparent direct quotes for return loads toward Guwahati and West Bengal.'
      },
      {
        question: 'How are bag counts and warehouse handovers verified on long-haul tea trips?',
        answer:
          'Every trip includes live GPS monitoring from the tea estate gate, digital LR / Bilty records, and instant photo and OTP proof of delivery at the destination warehouse before direct bank settlement.'
      }
    ],
    relatedSlugs: [
      '/industries/fmcg-logistics-northeast',
      '/truck-hire-guwahati-dibrugarh',
      '/truck-transport-assam',
      '/online-freight-booking'
    ]
  },
  {
    slug: '/industries/ecommerce-retail-freight',
    category: 'industry',
    shortLabel: 'E-Commerce & Retail Linehaul',
    targetKeyword: 'E-commerce & retail intercity linehaul logistics Northeast',
    seoTitle: 'E-Commerce & Retail Intercity Linehaul Logistics Northeast | Zuggi',
    metaDescription:
      'Dedicated sealed-container linehaul & retail hub-to-hub truck transport across Guwahati, Siliguri, Dibrugarh, Silchar, Imphal & Agartala. Live GPS & direct POD payment.',
    eyebrow: 'B2B Industry Logistics · E-Commerce & Organized Retail',
    h1: 'E-Commerce & Retail Intercity Linehaul Logistics in Northeast India',
    heroLead:
      'Run scheduled hub-to-hub mother-warehouse linehaul, apparel and electronics store replenishments, and festival sale surge capacity across Guwahati, Siliguri, Kolkata, Dibrugarh, Shillong, Dimapur, Imphal, and Agartala with sealed containers, live GPS telemetry, and direct transporter rates with no middleman markup.',
    heroImageKey: 'hub',
    heroImageAlt: 'Sealed 32ft multi-axle containers and medium closed trucks staged at a Northeast e-commerce fulfillment hub',
    audience: 'shipper',
    primaryCtaLabel: 'Get Corporate Freight Quote',
    secondaryCtaLabel: 'Calculate Linehaul Fare',
    secondaryCtaPath: '/tools/freight-calculator',
    areaServed: ['Guwahati', 'Siliguri', 'Kolkata', 'Assam', 'Meghalaya', 'Nagaland', 'Manipur', 'Tripura', 'Mizoram'],
    serviceType: 'E-Commerce & Retail Intercity Linehaul Truck Logistics in Northeast India',
    highlights: [
      {
        label: 'Tamper-Proof Closed Containers',
        detail: 'Book lockable 32ft SXL/MXL containers, Eicher 17ft/14ft closed vans, and Dost+ city feeders for high-value parcels and electronics.'
      },
      {
        label: 'SLA-Driven Live GPS & Arrival Alerts',
        detail: 'Monitor sort-center departures, live highway ETA, and automated hub arrival alerts across every Northeast linehaul lane.'
      },
      {
        label: 'Direct Bank Payment on Delivery',
        detail: 'Guaranteed direct bank settlement on verified hub delivery removes fleet drop-offs during peak festive sales (Diwali, Puja, Bihu).'
      },
      {
        label: 'Elastic Ad-Hoc & Scheduled Fleet',
        detail: 'Scale from daily fixed-route linehaul to instant extra trucks during flash sales without locking into bloated third-party markups.'
      }
    ],
    sections: [
      {
        heading: 'Solving E-Commerce & Retail Linehaul Challenges in the Northeast',
        intro:
          'Marketplace fulfillment centers, D2C brands, and retail chains operating out of Changsari, Amingaon, and Siliguri face strict delivery SLAs, high-value cargo security risks, and sharp volume spikes across difficult Northeast geography.',
        subsections: [
          {
            subheading: 'High-Value Cargo Security & Weather-Sealed Container Reliability',
            body: 'Apparel cartons, consumer electronics, footwear, and boxed e-commerce parcels require lockable steel containers and verified driver identities. Zuggi verifies driver selfie KYC, Driving License, Vehicle RC, and commercial permits so high-value retail stock moves with documented accountability.'
          },
          {
            subheading: 'Managing Festive Surge Capacity Without SLA Breaches',
            body: 'When order volumes double or triple during festive sales, legacy contract vendors frequently miss dock-in timings. Zuggi’s direct marketplace gives logistics managers immediate access to vetted 14ft, 17ft, and 32ft closed containers across Assam and the Siliguri corridor.'
          }
        ]
      },
      {
        heading: 'Direct Bank Payment Benefits for Retail & 3PL Operations Teams',
        intro:
          'Reliable linehaul depends on motivated fleet owners whose working capital isn’t trapped for months in broker chains.',
        subsections: [
          {
            subheading: 'Faster Dock-to-Dock Turnaround & Transparent Direct Pricing',
            body: 'Direct shipper-to-transporter payment upon verified delivery ensures transporters keep their best closed containers available for your Guwahati–Siliguri, Guwahati–Dibrugarh, and Guwahati–Imphal runs—cutting ad-hoc sourcing costs by eliminating middleman commissions.'
          },
          {
            subheading: 'Digital Manifests, Photo & OTP Proof & Consolidated GST Billing',
            body: 'Every linehaul trip closes with instant photo and OTP proof of delivery and clean GST-compliant invoicing inside your corporate Business Dashboard.'
          }
        ]
      }
    ],
    featuredVehicleIds: ['tata_ace', 'ashok_leyland_dost', 'tata_407', 'eicher_14ft', 'eicher_17ft', 'container_32ft'],
    featuredRoutes: [
      {
        origin: 'Guwahati',
        destination: 'Siliguri',
        distanceKm: 438,
        highway: 'NH-27 (Northeast–Mainland E-Commerce Gateway)',
        corridorSlug: 'guwahati-to-siliguri',
        typicalCargo: 'E-commerce sort-center bags, electronics, apparel & retail replenishment',
        suitableVehicles: ['Eicher Pro 17ft', '32ft Container']
      },
      {
        origin: 'Guwahati',
        destination: 'Dibrugarh',
        distanceKm: 442,
        highway: 'NH-27 & NH-37 (Upper Assam Linehaul)',
        corridorSlug: 'guwahati-to-dibrugarh',
        typicalCargo: 'Branded retail cartons, appliances, footwear & parcel linehaul',
        suitableVehicles: ['Eicher Pro 14ft', 'Eicher Pro 17ft', '32ft Container']
      },
      {
        origin: 'Guwahati',
        destination: 'Imphal',
        distanceKm: 488,
        highway: 'NH-27, NH-29 & NH-2 (Manipur Linehaul)',
        corridorSlug: 'guwahati-to-imphal',
        typicalCargo: 'Sealed parcel cages, retail apparel, electronics & consumer durables',
        suitableVehicles: ['Eicher Pro 14ft', 'Eicher Pro 17ft', 'BharatBenz 20ft / 24ft']
      },
      {
        origin: 'Guwahati',
        destination: 'Aizawl',
        distanceKm: 462,
        highway: 'NH-6 & NH-306 (Mizoram Retail Lane)',
        corridorSlug: 'guwahati-to-aizawl',
        typicalCargo: 'Retail store inventory, e-commerce boxes & white goods',
        suitableVehicles: ['Mahindra Bolero Maxi Truck', 'Tata 407 LCV', 'Eicher Pro 14ft']
      }
    ],
    workflowSteps: SHIPPER_WORKFLOW_STEPS,
    faqs: [
      {
        question: 'Can e-commerce and retail chains book lockable 32ft containers on Guwahati–Siliguri and Assam routes?',
        answer:
          'Yes. Zuggi supports 32ft SXL/MXL multi-axle closed containers as well as 14ft and 17ft closed-body Eicher trucks for hub-to-hub e-commerce linehaul and retail store replenishments across Assam, Siliguri, Kolkata, and Northeast state capitals.'
      },
      {
        question: 'How does Zuggi support real-time SLA tracking for intercity linehaul shipments?',
        answer:
          'Assigned linehaul drivers share continuous GPS location updates from sort-center departure to destination hub arrival, paired with live ETA calculations, arrival notifications, and instant photo and OTP proof of delivery.'
      },
      {
        question: 'Can we book ad-hoc surge vehicles during festive sales without long-term lock-ins?',
        answer:
          'Yes. Post ad-hoc or scheduled linehaul loads anytime with transparent pricing directly from verified fleet owners, compare bids upfront, and settle directly upon OTP-verified delivery with clean GST invoicing.'
      }
    ],
    relatedSlugs: [
      '/industries/fmcg-logistics-northeast',
      '/industries/pharma-cold-chain-logistics',
      '/northeast-india-transport',
      '/online-freight-booking'
    ]
  },
  {
    slug: '/industries/pharma-cold-chain-logistics',
    category: 'industry',
    shortLabel: 'Pharma & Cold-Chain Logistics',
    targetKeyword: 'Pharma & reefer cold-chain transport Guwahati Northeast',
    seoTitle: 'Pharma & Reefer Cold-Chain Transport in Guwahati & Northeast | Zuggi',
    metaDescription:
      'Temperature-controlled reefer trucks & clean closed vans for pharmaceuticals, vaccines, diagnostics & dairy across Guwahati, Assam & Northeast India with live GPS.',
    eyebrow: 'B2B Industry Logistics · Pharmaceuticals & Cold Chain',
    h1: 'Pharma & Reefer Cold-Chain Transport in Guwahati & Northeast India',
    heroLead:
      'Move temperature-sensitive vaccines, insulin, hospital consumables, surgical supplies, fresh dairy, and frozen foods from Guwahati pharma C&F hubs to hospitals and medical distributors across Assam, Shillong, Silchar, Dimapur, Imphal, Agartala, and Kolkata with verified reefer & insulated fleets.',
    heroImageKey: 'hub',
    heroImageAlt: 'Temperature-controlled refrigerated reefer truck loading pharmaceutical and medical cold-chain shipments in Guwahati',
    audience: 'shipper',
    primaryCtaLabel: 'Get Corporate Freight Quote',
    secondaryCtaLabel: 'Inspect Reefer Truck Specs',
    secondaryCtaPath: '/fleet/reefer_cold_chain',
    areaServed: ['Guwahati', 'Assam', 'Meghalaya', 'Nagaland', 'Manipur', 'Tripura', 'Arunachal Pradesh', 'West Bengal'],
    serviceType: 'Pharmaceutical & Refrigerated Cold-Chain Road Transport in Northeast India',
    highlights: [
      {
        label: 'Dedicated Reefer & Insulated Fleet',
        detail: 'Book 7 MT Refrigerated Reefer Trucks and hygienic closed containers specifically vetted for medical, vaccine, and dairy cargo.'
      },
      {
        label: 'Continuous Live GPS & Arrival Alerts',
        detail: 'Track cold-chain consignments continuously across hills and highways with real-time ETA and instant arrival alerts at hospital/C&F docks.'
      },
      {
        label: 'Verified Handover & Direct Payment',
        detail: 'Verified driver KYC, OTP delivery confirmation, and direct bank settlement ensure zero unauthorized stops or unvetted handoffs.'
      },
      {
        label: 'GST-Ready Medical Freight Records',
        detail: 'Maintain clean digital Bilty / LR, e-Way bill references, timestamped delivery photos, and GST invoices for pharma compliance audits.'
      }
    ],
    sections: [
      {
        heading: 'Critical Challenges in Northeast Pharma & Cold-Chain Distribution',
        intro:
          'Guwahati is the primary pharmaceutical warehousing hub for all eight Northeastern states. Distributing temperature-critical medicines, biologics, and dairy across humid valleys and steep mountain highways leaves zero room for breakdowns or unmonitored delays.',
        subsections: [
          {
            subheading: 'Temperature Excursions & Unvetted Ambient Vehicle Substitutions',
            body: 'In traditional brokered bookings, last-minute vehicle swaps or poorly maintained cooling units risk spoiling entire batches of vaccines, diagnostics, or chilled food. Zuggi enables pharma shippers to explicitly flag Refrigeration Required and Closed Insulated Body specifications so only matching, verified reefer fleet operators quote.'
          },
          {
            subheading: 'Long Interstate Transit Visibility to Remote Medical Hubs',
            body: 'Routes from Guwahati to Agartala (540 km), Imphal (488 km), Dibrugarh (442 km), and Aizawl (462 km) require uninterrupted route oversight. Live GPS tracking and arrival notifications give pharma quality teams full visibility from C&F cold-room loading to stockist unloading.'
          }
        ]
      },
      {
        heading: 'Direct Bank Payment Benefits for Healthcare & Dairy Shippers',
        intro:
          'Cold-chain trucks carry higher fuel and refrigeration operating costs. Delayed broker payments frequently cause reefer owners to turn down Northeast hill trips.',
        subsections: [
          {
            subheading: 'Priority Reefer Placement with Transparent Direct Pricing',
            body: 'By settling directly with verified reefer and closed-van owners upon OTP-verified delivery, Zuggi keeps specialized cold-chain partners active on Guwahati and inter-state medical routes with transparent pricing directly from fleet owners.'
          },
          {
            subheading: 'Strict Chain-of-Custody via Instant Photo & OTP Proof',
            body: 'Unloading is authenticated directly with the receiving pharmacist, hospital storekeeper, or cold-storage supervisor via a 4-digit Delivery OTP and signed photo confirmation—creating an auditable compliance record.'
          }
        ]
      }
    ],
    featuredVehicleIds: ['reefer_cold_chain', 'tata_ace', 'ashok_leyland_dost', 'eicher_14ft', 'eicher_17ft', 'container_32ft'],
    featuredRoutes: [
      {
        origin: 'Guwahati',
        destination: 'Agartala',
        distanceKm: 540,
        highway: 'NH-6 & NH-8 (Tripura Medical Supply Corridor)',
        corridorSlug: 'guwahati-to-agartala',
        typicalCargo: 'Pharmaceutical cartons, hospital supplies, vaccines & cold-chain goods',
        suitableVehicles: ['Refrigerated Reefer', 'Eicher Pro 17ft', '32ft Container']
      },
      {
        origin: 'Guwahati',
        destination: 'Dibrugarh',
        distanceKm: 442,
        highway: 'NH-27 & NH-37 (Upper Assam Medical Hub)',
        corridorSlug: 'guwahati-to-dibrugarh',
        typicalCargo: 'Medical distributors, diagnostic kits, dairy & temperature-controlled cargo',
        suitableVehicles: ['Refrigerated Reefer', 'Eicher Pro 14ft', 'Eicher Pro 17ft']
      },
      {
        origin: 'Guwahati',
        destination: 'Imphal',
        distanceKm: 488,
        highway: 'NH-27, NH-29 & NH-2 (Manipur Healthcare Lane)',
        corridorSlug: 'guwahati-to-imphal',
        typicalCargo: 'Essential medicines, surgical consumables & insulated pharma stock',
        suitableVehicles: ['Refrigerated Reefer', 'Eicher Pro 14ft', 'Eicher Pro 17ft']
      },
      {
        origin: 'Guwahati',
        destination: 'Kolkata',
        distanceKm: 1015,
        highway: 'NH-27 & NH-12 (East India Cold-Chain Trunk)',
        corridorSlug: 'guwahati-to-kolkata',
        typicalCargo: 'Pharma C&F replenishments, biologics, dairy & frozen food stock',
        suitableVehicles: ['Refrigerated Reefer', '32ft Container']
      }
    ],
    workflowSteps: SHIPPER_WORKFLOW_STEPS,
    faqs: [
      {
        question: 'Can I book a dedicated refrigerated reefer truck from Guwahati to other Northeast states?',
        answer:
          'Yes. Zuggi offers a dedicated Refrigerated Reefer Truck category (7 MT) along with clean closed containers for pharma, vaccines, diagnostics, dairy, and perishable shipments from Guwahati to Dibrugarh, Silchar, Shillong, Dimapur, Imphal, Agartala, and Kolkata.'
      },
      {
        question: 'How does Zuggi maintain chain-of-custody for pharmaceutical shipments?',
        answer:
          'Every pharma consignment combines KYC-verified driver identity, live highway GPS tracking with ETA updates, arrival alerts, and 4-digit Delivery OTP sign-off directly with the authorized medical receiver.'
      },
      {
        question: 'Are GST-compliant freight bills and Lorry Receipts provided for pharma C&F compliance?',
        answer:
          'Yes. Completed cold-chain and ambient pharma dispatches generate digital LRs, instant photo and OTP delivery records, and GST tax invoices automatically in your Business Dashboard, with transparent pricing and direct payment upon delivery.'
      }
    ],
    relatedSlugs: [
      '/industries/fmcg-logistics-northeast',
      '/industries/ecommerce-retail-freight',
      '/fleet/reefer_cold_chain',
      '/online-freight-booking'
    ]
  },

  // --- DAY 3: DEDICATED FLEET OWNER ACQUISITION PAGE (/attach-truck-guwahati) ---
  {
    slug: '/attach-truck-guwahati',
    category: 'supply',
    shortLabel: 'Attach Truck in Guwahati',
    targetKeyword: 'Attach truck in Guwahati and Assam for daily loads',
    seoTitle: 'Attach Truck in Guwahati & Assam – Daily Loads & Zero Payment Delay | Zuggi',
    metaDescription:
      'Attach your Tata Ace, Bolero, Eicher 14ft/17ft, 20ft truck or 32ft container in Guwahati & Assam on Zuggi. Daily verified loads, transparent direct pricing & direct shipper payment on delivery.',
    eyebrow: 'Zuggi Partner · Fleet Owners, Drivers & Transporters',
    h1: 'Attach Your Truck in Guwahati & Assam — Daily Verified Loads & Zero Payment Delay',
    heroLead:
      'Stop losing 10%–15% of every trip to transport brokers or waiting weeks for freight balance. Attach your commercial truck or fleet on Zuggi Partner to bid directly on daily loads from Guwahati, Beltola, Changsari, and Upper Assam—with transparent pricing and direct bank settlement upon delivery.',
    heroImageKey: 'highway',
    heroImageAlt: 'Commercial trucks and fleet owners in Guwahati and Assam hauling daily verified loads with Zuggi Partner',
    audience: 'transporter',
    primaryCtaLabel: 'Attach Your Truck on Partner Portal',
    secondaryCtaLabel: 'Go Directly to /partner',
    secondaryCtaPath: '/partner',
    areaServed: ['Guwahati', 'Assam', 'Dibrugarh', 'Silchar', 'Shillong', 'Dimapur', 'Agartala', 'Northeast India'],
    serviceType: 'Commercial Truck Attachment & Daily Load Marketplace in Guwahati and Assam',
    highlights: [
      {
        label: 'Transparent Pricing Without Broker Markups',
        detail: 'Bid directly on verified shipper requirements with full rate transparency—see upfront terms with no surprise middleman deductions.'
      },
      {
        label: 'Direct Bank Settlement on Delivery',
        detail: 'Eliminate 30-to-60-day payment chases. Receive direct bank settlement with transparent pricing upon instant photo and OTP proof of delivery.'
      },
      {
        label: 'Daily Outbound & Return Loads',
        detail: 'Consistent daily loads from Guwahati (Beltola, Lokhra, Changsari, Amingaon) plus return cargo from Dibrugarh, Jorhat, Silchar, and Dimapur.'
      },
      {
        label: 'Tata Ace to 32ft Container Supported',
        detail: 'Attach single owner-driven pickups or multi-truck fleets across Tata Ace, Bolero, Dost+, Tata 407, Eicher 14ft/17ft, 20ft, and 32ft containers.'
      }
    ],
    sections: [
      {
        heading: 'Why Guwahati & Assam Truck Owners Switch to Zuggi Partner',
        intro:
          'Empty return runs and delayed broker payments destroy fleet profitability across Assam. Zuggi gives owner-cum-drivers and multi-vehicle transport operators direct digital access to verified factories, tea estates, C&F depots, and wholesale shippers.',
        subsections: [
          {
            subheading: 'Transparent Direct Bidding With Genuine Shippers',
            body: 'View complete load specs upfront—pickup hub, drop city, cargo type, weight in kg, and body preference—and submit your direct freight quote inside the Zuggi Partner app without opaque broker negotiations.'
          },
          {
            subheading: 'Zero Payment Delay — Direct Bank Settlement Upon Delivery',
            body: 'As soon as your driver unloads at the destination, uploads the delivery photo, and verifies the 4-digit Receiver Delivery OTP, payment settles directly to your bank account with transparent terms—keeping your diesel and EMI cash flow healthy.'
          }
        ]
      },
      {
        heading: 'Fast Digital Attachment & High-Demand Daily Corridors',
        intro:
          'Whether you own one Tata Ace in Guwahati or manage twenty 17ft Eicher and 32ft container trucks across Northeast India, onboarding takes minutes from your mobile phone.',
        subsections: [
          {
            subheading: '5-Minute Mobile KYC & Vehicle Document Upload',
            body: 'Register with mobile OTP on Zuggi Partner, capture a live driver selfie, upload Driving License, Vehicle RC, Insurance, and Commercial Permit, and start bidding on live Assam & Northeast freight loads as soon as your profile is approved.'
          },
          {
            subheading: 'High-Demand Daily Routes Out of Guwahati & Upper Assam',
            body: 'Keep wheels turning all week across high-frequency lanes including Guwahati–Dibrugarh, Guwahati–Silchar, Guwahati–Shillong, Guwahati–Dimapur, Guwahati–Jorhat, Guwahati–Agartala, Guwahati–Imphal, and return tea/agro runs from Upper Assam.'
          }
        ]
      }
    ],
    featuredVehicleIds: [
      'tata_ace',
      'bolero_pickup',
      'ashok_leyland_dost',
      'tata_407',
      'eicher_14ft',
      'eicher_17ft',
      'truck_20ft',
      'container_32ft'
    ],
    featuredRoutes: [
      {
        origin: 'Guwahati',
        destination: 'Dibrugarh',
        distanceKm: 442,
        highway: 'NH-27 & NH-37 (Daily Upper Assam Lane)',
        corridorSlug: 'guwahati-to-dibrugarh',
        typicalCargo: 'FMCG cartons, hardware, steel, tea estate supplies & pharma',
        suitableVehicles: ['Eicher Pro 14ft', 'Eicher Pro 17ft', 'BharatBenz 20ft / 24ft', '32ft Container']
      },
      {
        origin: 'Guwahati',
        destination: 'Silchar',
        distanceKm: 325,
        highway: 'NH-6 (Barak Valley High-Demand Lane)',
        corridorSlug: 'guwahati-to-silchar',
        typicalCargo: 'Cement, wholesale groceries, beverages & construction hardware',
        suitableVehicles: ['Mahindra Bolero Maxi Truck', 'Tata 407 LCV', 'Eicher Pro 17ft']
      },
      {
        origin: 'Guwahati',
        destination: 'Shillong',
        distanceKm: 98,
        highway: 'NH-6 (Daily Hill Shuttle)',
        corridorSlug: 'guwahati-to-shillong',
        typicalCargo: 'Daily groceries, edible oil, retail electronics & hardware',
        suitableVehicles: ['Tata Ace', 'Mahindra Bolero Maxi Truck', 'Tata 407 LCV']
      },
      {
        origin: 'Guwahati',
        destination: 'Agartala',
        distanceKm: 540,
        highway: 'NH-6 & NH-8 (Tripura Interstate Corridor)',
        corridorSlug: 'guwahati-to-agartala',
        typicalCargo: 'Medical supplies, packaged foods, retail stock & rubber inputs',
        suitableVehicles: ['Eicher Pro 17ft', 'BharatBenz 20ft / 24ft', '32ft Container']
      },
      {
        origin: 'Guwahati',
        destination: 'Dimapur',
        distanceKm: 285,
        highway: 'NH-27 & NH-29 (Nagaland Commercial Gateway)',
        corridorSlug: 'guwahati-to-dimapur',
        typicalCargo: 'TMT steel, roofing sheets, wholesale FMCG & timber supplies',
        suitableVehicles: ['Eicher Pro 14ft', 'Eicher Pro 17ft', 'BharatBenz 20ft / 24ft']
      },
      {
        origin: 'Dibrugarh',
        destination: 'Guwahati',
        distanceKm: 442,
        highway: 'NH-37 & NH-27 (Guaranteed Return Load Corridor)',
        corridorSlug: 'dibrugarh-to-guwahati',
        typicalCargo: 'Assam CTC/Orthodox tea bags, plywood, bamboo & agro produce',
        suitableVehicles: ['Eicher Pro 14ft', 'Eicher Pro 17ft', '32ft Container']
      }
    ],
    workflowSteps: TRANSPORTER_WORKFLOW_STEPS,
    faqs: [
      {
        question: 'Which commercial vehicles can I attach in Guwahati and Assam on Zuggi?',
        answer:
          'You can attach all major commercial vehicles from Tata Ace (Chota Hathi) and Mahindra Bolero Maxi Truck to Ashok Leyland Dost+, Tata 407 LCV, Eicher Pro 14ft, Eicher Pro 17ft, BharatBenz 20ft/24ft heavy trucks, 32ft SXL/MXL containers, and refrigerated reefers.'
      },
      {
        question: 'Are there any joining fees or surprise broker markups when I attach my truck?',
        answer:
          'No. Registering your truck and driver profile on Zuggi Partner is completely free, and Zuggi operates with transparent, upfront pricing—you see exact load details and quote your direct rate to verified shippers.'
      },
      {
        question: 'How fast do truck owners receive payment after delivering a load?',
        answer:
          'Zuggi removes broker payment delays by enabling direct bank settlement upon delivery. Once your driver uploads the delivery photo and enters the receiver’s 4-digit Delivery OTP, payment clears directly to your bank account without weeks of follow-up.'
      },
      {
        question: 'What documents are needed to attach my truck on Zuggi Partner?',
        answer:
          'You only need your 10-digit mobile number for OTP login, a clear driver selfie, Driving License (DL), PAN/Aadhaar KYC, Vehicle Registration Certificate (RC), valid commercial insurance, and fitness/permit documents.'
      }
    ],
    relatedSlugs: [
      '/truck-loads',
      '/truck-booking-guwahati',
      '/truck-transport-assam',
      '/northeast-india-transport'
    ]
  }
];

export const REGIONAL_SEO_LANDING_PAGES: SeoLandingPageConfig[] = SEO_LANDING_PAGES.filter(
  (page) => !page.category || page.category === 'regional'
);

export const INDUSTRY_SEO_LANDING_PAGES: SeoLandingPageConfig[] = SEO_LANDING_PAGES.filter(
  (page) => page.category === 'industry'
);

export const SUPPLY_SEO_LANDING_PAGES: SeoLandingPageConfig[] = SEO_LANDING_PAGES.filter(
  (page) => page.category === 'supply'
);

export const SEO_LANDING_PAGE_BY_SLUG: Record<string, SeoLandingPageConfig> = Object.fromEntries(
  SEO_LANDING_PAGES.map((page) => [page.slug, page])
);

export function normalizePathname(pathname: string): string {
  const clean = (pathname || '/').split('?')[0].split('#')[0].replace(/\/+$/, '');
  return clean ? clean.toLowerCase() : '/';
}

export function findSeoLandingPage(pathname: string): SeoLandingPageConfig | null {
  const normalized = normalizePathname(pathname);
  if (normalized === '/book/guwahati') {
    return SEO_LANDING_PAGE_BY_SLUG['/truck-booking-guwahati'] || null;
  }
  return SEO_LANDING_PAGE_BY_SLUG[normalized] || null;
}

export function isSeoLandingRoute(pathname: string): boolean {
  return Boolean(findSeoLandingPage(pathname));
}

export function getFactualVehiclesByIds(ids: string[]): FactualVehicleCategory[] {
  const map = new Map(FACTUAL_VEHICLE_CATEGORIES.map((v) => [v.id, v]));
  return ids.map((id) => map.get(id)).filter((v): v is FactualVehicleCategory => Boolean(v));
}
