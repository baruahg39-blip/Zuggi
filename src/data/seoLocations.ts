/**
 * Zuggi Commercial Freight — Day 4 Northeast City Transport Hub Pages (/locations/*)
 * Single source of truth imported by both Express SSR (`server/seo.ts`) and React SPA (`CityHubPage.tsx`).
 */

import { SEO_CORRIDORS, SEO_VEHICLE_CATEGORIES, type SeoCorridor, type SeoVehicleCategory } from './seoCatalog.js';

export interface CityPickupZone {
  name: string;
  focus: string;
  typicalCargo: string;
}

export interface CityOutboundRoute {
  destination: string;
  corridorSlug: string;
  distanceKm: number;
  highway: string;
  transitHours: string;
  startingFareInr: number;
  typicalCargo: string;
}

export interface CityFaqItem {
  question: string;
  answer: string;
}

export interface SeoCityHub {
  slug: string;
  path: string;
  city: string;
  state: string;
  regionLabel: string;
  seoTitle: string;
  metaDescription: string;
  eyebrow: string;
  h1: string;
  heroLead: string;
  primaryCtaLabel: string;
  serviceType: string;
  areaServed: string[];
  pickupZones: CityPickupZone[];
  outboundRoutes: CityOutboundRoute[];
  fleetIds: string[];
  localHighlights: Array<{ label: string; detail: string }>;
  faqs: CityFaqItem[];
  relatedCitySlugs: string[];
}

export const SEO_LOCATIONS: SeoCityHub[] = [
  {
    slug: 'dibrugarh',
    path: '/locations/dibrugarh',
    city: 'Dibrugarh',
    state: 'Assam',
    regionLabel: 'Upper Assam Tea, Petrochemical & Bogibeel Freight Hub',
    seoTitle: 'Truck Booking & Transport Company in Dibrugarh – Live Rates | Zuggi',
    metaDescription:
      'Book verified mini trucks, Eicher 14ft/17ft, 20ft & 32ft containers in Dibrugarh, Assam. Instant quotes from BCPL Lepetkata, Bogibeel & tea estates with direct driver POD payment.',
    eyebrow: 'City Transport Hub · Upper Assam (NH-37 & Bogibeel Corridor)',
    h1: 'Truck Booking & Commercial Goods Transport in Dibrugarh',
    heroLead:
      'Dispatch Assam CTC & Orthodox tea chests, BCPL petrochemical polymers, oilfield equipment, plywood, and wholesale retail cargo across Dibrugarh, Moran, Chabua, and North Bank corridors via Bogibeel Bridge—with transparent direct transporter rates and driver payment upon POD.',
    primaryCtaLabel: 'Book Truck in Dibrugarh',
    serviceType: 'Commercial Truck Booking & Goods Transport in Dibrugarh, Assam',
    areaServed: ['Dibrugarh', 'Lepetkata', 'Chabua', 'Moran', 'Naharkatia', 'Dhemaji', 'Assam'],
    pickupZones: [
      {
        name: 'BCPL Lepetkata Petrochemical Zone',
        focus: 'Industrial & Polymer Bulk',
        typicalCargo: 'HDPE/LLDPE polymer granules, industrial machinery, chemical drums & spares'
      },
      {
        name: 'Graham Bazar & New Market Wholesale Hub',
        focus: 'FMCG & General Trade',
        typicalCargo: 'Packaged groceries, edible oil tins, hardware, apparel cartons & stationery'
      },
      {
        name: 'Chabua, Moran & Tengakhat Tea Estate Belt',
        focus: 'Tea Factories & Warehouses',
        typicalCargo: 'Moisture-proof CTC/Orthodox tea paper sacks, garden machinery & fertilizers'
      },
      {
        name: 'Bogibeel Bridge Approach & Mohanbari',
        focus: 'North Bank & Airport Feeder',
        typicalCargo: 'Inter-district distribution to Dhemaji, Lakhimpur & Arunachal Pradesh projects'
      },
      {
        name: 'Mankotta & Chowkidinghee Commercial Yards',
        focus: 'Steel, Cement & Plywood',
        typicalCargo: 'TMT iron bars, cement bags, GI roofing sheets, plywood & electrical transformers'
      }
    ],
    outboundRoutes: [
      {
        destination: 'Guwahati',
        corridorSlug: 'dibrugarh-to-guwahati',
        distanceKm: 442,
        highway: 'NH-37 & NH-27',
        transitHours: '9–11 hrs',
        startingFareInr: 13800,
        typicalCargo: 'Tea auction consignments (GTAC), polymer granules, plywood & return loads'
      },
      {
        destination: 'Jorhat',
        corridorSlug: 'jorhat-to-dibrugarh',
        distanceKm: 138,
        highway: 'NH-37 (Upper Assam Tea Corridor)',
        transitHours: '3–4 hrs',
        startingFareInr: 5200,
        typicalCargo: 'Tea chests, estate hardware, FMCG distributor stock & oilfield parts'
      },
      {
        destination: 'Tinsukia',
        corridorSlug: 'guwahati-to-tinsukia',
        distanceKm: 48,
        highway: 'NH-37 / NH-15',
        transitHours: '1.5–2 hrs',
        startingFareInr: 2200,
        typicalCargo: 'Oilfield spares, workshop machinery, hardware & wholesale retail goods'
      },
      {
        destination: 'Siliguri & Kolkata',
        corridorSlug: 'guwahati-to-kolkata',
        distanceKm: 1450,
        highway: 'NH-37, NH-27 & NH-12',
        transitHours: '34–42 hrs',
        startingFareInr: 44500,
        typicalCargo: 'Export tea auctions, bulk plywood, bamboo goods & full container loads'
      }
    ],
    fleetIds: ['tata_ace', 'bolero_pickup', 'tata_407', 'eicher_14ft', 'eicher_17ft', 'truck_20ft', 'container_32ft'],
    localHighlights: [
      {
        label: 'Moisture-Safe Tea & Polymer Containers',
        detail: 'Book dry, odor-free closed-body Eicher 14ft/17ft and 32ft containers vetted for Upper Assam tea estates and BCPL dispatches.'
      },
      {
        label: 'Daily Return-Load Rates to Guwahati',
        detail: 'Access competitive return freight quotes from Parivahan-verified trucks unloading daily in Dibrugarh and Tinsukia.'
      },
      {
        label: 'Direct Driver Payment on Verified POD',
        detail: 'Direct transporter rates with no middleman markup and instant OTP-verified e-POD handover at Guwahati Tea Auction Centre or factory yards.'
      },
      {
        label: 'Live GPS Along NH-37 & Bogibeel',
        detail: 'Monitor real-time truck progress across Sivasagar, Jorhat, Nagaon, and North Bank crossings with geofence alerts.'
      }
    ],
    faqs: [
      {
        question: 'How fast can I book a commercial truck in Dibrugarh for Guwahati or Kolkata?',
        answer:
          'Post your pickup zone (such as Lepetkata, Graham Bazar, or Chabua), weight, and vehicle type on Zuggi to receive direct bids from verified Dibrugarh and Upper Assam transporters within 15–30 minutes, with same-day placement available across 14ft, 17ft, 20ft, and 32ft trucks.'
      },
      {
        question: 'Are closed-container trucks available in Dibrugarh for Assam tea sacks?',
        answer:
          'Yes. Tea estates and warehouses in Dibrugarh, Moran, and Naharkatia regularly book clean, weather-sealed Eicher 14ft/17ft closed bodies and 32ft containers on Zuggi to protect CTC and Orthodox tea aroma during monsoon transit.'
      },
      {
        question: 'What is the typical freight rate from Dibrugarh to Guwahati?',
        answer:
          'Indicative full-truckload rates from Dibrugarh to Guwahati (442 km via NH-37 & NH-27) start around ₹13,800 for compact LCVs and vary by payload for Eicher 17ft, 20ft heavy trucks, and 32ft containers. Use Zuggi’s free Freight Calculator or post your load for exact direct quotes from verified fleet owners.'
      }
    ],
    relatedCitySlugs: ['tinsukia', 'jorhat', 'tezpur', 'dimapur']
  },
  {
    slug: 'silchar',
    path: '/locations/silchar',
    city: 'Silchar',
    state: 'Assam',
    regionLabel: 'Barak Valley, Mizoram, Tripura & Manipur Transshipment Hub',
    seoTitle: 'Truck Booking & Goods Transport in Silchar, Barak Valley | Zuggi',
    metaDescription:
      'Hire verified mini trucks, Bolero pickups, Eicher 14ft/17ft & heavy trucks in Silchar, Cachar. Direct freight connectivity to Guwahati, Agartala, Aizawl & Imphal with transparent pricing.',
    eyebrow: 'City Transport Hub · Barak Valley Commercial Gateway (NH-6, NH-37 & NH-306)',
    h1: 'Truck Booking & Goods Transport in Silchar, Barak Valley',
    heroLead:
      'Move wholesale grains, FMCG cartons, cement, TMT steel, tea garden cargo, and interstate consignments across Silchar, Karimganj, Hailakandi, Mizoram (Aizawl), Tripura (Agartala), and Manipur (Imphal) with Parivahan-verified trucks and direct driver POD payment.',
    primaryCtaLabel: 'Book Truck in Silchar',
    serviceType: 'Commercial Truck Booking & Goods Transport in Silchar, Barak Valley, Assam',
    areaServed: ['Silchar', 'Cachar', 'Karimganj', 'Hailakandi', 'Badarpur', 'Jiribam', 'Barak Valley'],
    pickupZones: [
      {
        name: 'Rongpur Transport Nagar & Truck Terminus',
        focus: 'Interstate FTL & Transshipment',
        typicalCargo: 'Long-haul freight reloading for Mizoram, Tripura, Manipur & Guwahati'
      },
      {
        name: 'Tarapur & Silchar Railway Freight Yard',
        focus: 'Railhead Bulk & Grain Movement',
        typicalCargo: 'Foodgrains, sugar, cement bags, fertilizers & wholesale FMCG pallets'
      },
      {
        name: 'Rangirkhari, Sonai Road & Central Road Markets',
        focus: 'Wholesale Retail & Pharma',
        typicalCargo: 'Kirana supplies, pharmaceuticals, textiles, hardware & consumer durables'
      },
      {
        name: 'Meherpur, Ghungoor & Badarpur Industrial Belt',
        focus: 'Manufacturing & Construction',
        typicalCargo: 'Steel rods, GI sheets, tiles, PVC pipes, bamboo & Cachar tea estate loads'
      },
      {
        name: 'Srikona & Panchgram Corridor',
        focus: 'Institutional & Highway Dispatch',
        typicalCargo: 'Project equipment, hardware, agro produce & Barak Valley district stock'
      }
    ],
    outboundRoutes: [
      {
        destination: 'Guwahati',
        corridorSlug: 'guwahati-to-silchar',
        distanceKm: 325,
        highway: 'NH-6 (Jowai–Badarpur–Guwahati Corridor)',
        transitHours: '8.5–10 hrs',
        startingFareInr: 13200,
        typicalCargo: 'Barak Valley tea, bamboo/plywood, betel nut & return commercial loads'
      },
      {
        destination: 'Agartala',
        corridorSlug: 'silchar-to-agartala',
        distanceKm: 268,
        highway: 'NH-37 & NH-8 (Tripura Trunk Highway)',
        transitHours: '7–9 hrs',
        startingFareInr: 11400,
        typicalCargo: 'FMCG stock, medicines, construction hardware, grains & rubber inputs'
      },
      {
        destination: 'Aizawl',
        corridorSlug: 'silchar-to-aizawl',
        distanceKm: 172,
        highway: 'NH-306 (Vairengte–Kolasib Hill Route)',
        transitHours: '5.5–7 hrs',
        startingFareInr: 8600,
        typicalCargo: 'Essential groceries, cement, TMT steel, tiles & retail store cartons'
      },
      {
        destination: 'Imphal',
        corridorSlug: 'silchar-to-imphal',
        distanceKm: 258,
        highway: 'NH-37 (Jiribam–Imphal Lifeline)',
        transitHours: '8–10 hrs',
        startingFareInr: 12900,
        typicalCargo: 'Bulk rice & pulses, cement, industrial spares & medical consumables'
      }
    ],
    fleetIds: ['tata_ace', 'bolero_pickup', 'ashok_leyland_dost', 'tata_407', 'eicher_14ft', 'eicher_17ft', 'truck_20ft'],
    localHighlights: [
      {
        label: 'Hill-Rated Fleet for NH-306 & NH-6',
        detail: 'Book high-torque Bolero Maxi Trucks, Tata 407 LCVs, and Eicher 14ft/17ft trucks proven on Barak Valley, Aizawl, and Jiribam ghats.'
      },
      {
        label: 'Seamless Railhead-to-Truck Dispatch',
        detail: 'Rapid truck placement at Tarapur railway goods shed and Rongpur Transport Nagar with direct fleet dispatch and no broker waiting delays.'
      },
      {
        label: 'Direct Shipper-to-Driver POD Settlement',
        detail: 'Keep interstate freight costs transparent with direct fleet quotes, no middleman markup, and OTP-verified delivery confirmation.'
      },
      {
        label: 'Multi-State E-Way & GST Readiness',
        detail: 'Generate free digital Bilty (LR) and GST Freight Invoices for cross-border Assam–Mizoram–Tripura–Manipur movements.'
      }
    ],
    faqs: [
      {
        question: 'Which trucks are best for transporting goods from Silchar to Aizawl and Imphal?',
        answer:
          'Due to hill gradients along NH-306 (Aizawl) and NH-37 (Jiribam–Imphal), shippers prefer Mahindra Bolero Maxi Trucks (1.3 MT), Tata 407 LCVs (2.5 MT), and Eicher Pro 14ft/17ft medium trucks (4–6.5 MT) equipped with waterproof tarpaulin or closed bodies.'
      },
      {
        question: 'Can I book trucks directly from Rongpur Transport Nagar or Silchar Railway Yard?',
        answer:
          'Yes. Zuggi connects businesses directly with verified fleet owners operating around Rongpur Transport Nagar, Tarapur Freight Yard, and Badarpur, providing transparent quotes directly from transporters.'
      },
      {
        question: 'How does payment and delivery tracking work for Silchar to Agartala or Guwahati trips?',
        answer:
          'Every Silchar dispatch includes live GPS highway tracking, driver selfie & RC KYC verification, digital LR records, and 4-digit Delivery POD PIN confirmation before final direct driver settlement.'
      }
    ],
    relatedCitySlugs: ['agartala', 'shillong', 'dimapur', 'dibrugarh']
  },
  {
    slug: 'jorhat',
    path: '/locations/jorhat',
    city: 'Jorhat',
    state: 'Assam',
    regionLabel: 'Central-Upper Assam Tea Capital & Commercial Distribution Hub',
    seoTitle: 'Online Truck Hire & Logistics Company in Jorhat, Assam | Zuggi',
    metaDescription:
      'Hire commercial trucks online in Jorhat, Assam for tea estates, FMCG, hardware & agro cargo. Direct quotes for Jorhat to Guwahati, Dibrugarh & Sivasagar with live GPS.',
    eyebrow: 'City Transport Hub · Assam Tea Capital (NH-715 & NH-37)',
    h1: 'Online Truck Hire & Commercial Logistics in Jorhat, Assam',
    heroLead:
      'Book verified mini trucks, Tata 407 LCVs, Eicher 14ft/17ft closed containers, and heavy 20ft trucks from Jorhat, Mariani, Titabar, and Teok tea estates directly to Guwahati, Dibrugarh, Golaghat, and Sivasagar—with live GPS and transparent direct pricing.',
    primaryCtaLabel: 'Book Truck in Jorhat',
    serviceType: 'Online Commercial Truck Hire & Goods Logistics in Jorhat, Assam',
    areaServed: ['Jorhat', 'Mariani', 'Titabar', 'Teok', 'Golaghat', 'Numaligarh', 'Majuli Approach'],
    pickupZones: [
      {
        name: 'AT Road, Gar-Ali & Marwari Patty Wholesale Hub',
        focus: 'Wholesale Trade & Retail',
        typicalCargo: 'Packaged groceries, textiles, pharmaceuticals, electronics & hardware'
      },
      {
        name: 'Cinnamara & Rowriah Industrial & Tea Belt',
        focus: 'Tea Estates & Light Industry',
        typicalCargo: 'CTC/Orthodox tea bags, tea machinery spares, packaging & agro inputs'
      },
      {
        name: 'Jorhat ISBT Bypass & Lichubari Transport Zone',
        focus: 'Highway FTL Staging',
        typicalCargo: 'Inter-district FMCG, cement, TMT steel & multi-drop Upper Assam loads'
      },
      {
        name: 'Mariani, Titabar & Teok Corridor',
        focus: 'Tea Gardens & Timber/Bamboo',
        typicalCargo: 'Bulk tea factory dispatches, bamboo crafts, fertilizers & garden supplies'
      },
      {
        name: 'Nematighat Approach & Numaligarh Link',
        focus: 'Refinery & River Feeder',
        typicalCargo: 'Refinery spares, construction hardware & essential supplies for Majuli ferry points'
      }
    ],
    outboundRoutes: [
      {
        destination: 'Guwahati',
        corridorSlug: 'guwahati-to-jorhat',
        distanceKm: 308,
        highway: 'NH-715 & NH-27 (via Kaziranga & Nagaon)',
        transitHours: '6.5–8 hrs',
        startingFareInr: 10500,
        typicalCargo: 'Assam tea bags, agricultural bulk, hardware & commercial return freight'
      },
      {
        destination: 'Dibrugarh',
        corridorSlug: 'jorhat-to-dibrugarh',
        distanceKm: 138,
        highway: 'NH-37 (Upper Assam Tea Highway)',
        transitHours: '3–4 hrs',
        startingFareInr: 5200,
        typicalCargo: 'Tea chests, estate equipment, retail FMCG & oil/gas supplies'
      },
      {
        destination: 'Sivasagar',
        corridorSlug: 'guwahati-to-sivasagar',
        distanceKm: 56,
        highway: 'NH-37',
        transitHours: '1.5–2 hrs',
        startingFareInr: 2500,
        typicalCargo: 'ONGC/oilfield hardware, wholesale groceries, building materials & pipes'
      },
      {
        destination: 'Dimapur',
        corridorSlug: 'guwahati-to-dimapur',
        distanceKm: 135,
        highway: 'NH-715 & NH-29 (via Golaghat & Bokajan)',
        transitHours: '3.5–4.5 hrs',
        startingFareInr: 5800,
        typicalCargo: 'Construction materials, FMCG stock, hardware & Nagaland trade cargo'
      }
    ],
    fleetIds: ['tata_ace', 'bolero_pickup', 'ashok_leyland_dost', 'tata_407', 'eicher_14ft', 'eicher_17ft', 'truck_20ft'],
    localHighlights: [
      {
        label: 'Direct Tea Estate Factory Pickups',
        detail: 'Schedule clean, dry closed-container trucks straight at Cinnamara, Mariani, Titabar, and Teok garden gates.'
      },
      {
        label: 'Direct Bidding & Transparent Quotes',
        detail: 'Compare transparent direct quotes from verified Jorhat and Upper Assam truck owners with no middleman markup.'
      },
      {
        label: 'Kaziranga Corridor GPS Monitoring',
        detail: 'Live highway GPS tracking with realistic ETA updates along the NH-715 corridor toward Nagaon and Guwahati.'
      },
      {
        label: 'GST Invoices & OTP Delivery Proof',
        detail: 'Download instant GST transport bills and verified e-POD photos inside your Zuggi shipper dashboard.'
      }
    ],
    faqs: [
      {
        question: 'Can I hire a mini truck or Eicher 14ft in Jorhat for same-day delivery?',
        answer:
          'Yes. Zuggi offers same-day availability across Tata Ace, Bolero Pickup, Dost+, Tata 407, and Eicher 14ft/17ft trucks in Jorhat for local market deliveries as well as intercity trips to Sivasagar, Golaghat, Dibrugarh, and Guwahati.'
      },
      {
        question: 'Do you serve tea gardens around Mariani, Titabar, and Teok near Jorhat?',
        answer:
          'Yes. Verified fleet partners regularly pick up bulk CTC and Orthodox tea consignments directly from tea estate factories around Mariani, Titabar, Cinnamara, and Teok with clean, moisture-protected truck decks.'
      },
      {
        question: 'How long does truck transport take from Jorhat to Guwahati?',
        answer:
          'Commercial trucks typically complete the 308 km Jorhat–Guwahati route via NH-715 and NH-27 in 6.5 to 8 hours depending on Kaziranga corridor speed regulations and loading windows.'
      }
    ],
    relatedCitySlugs: ['dibrugarh', 'tinsukia', 'tezpur', 'dimapur']
  },
  {
    slug: 'agartala',
    path: '/locations/agartala',
    city: 'Agartala',
    state: 'Tripura',
    regionLabel: 'Tripura Capital, Rubber & Border Trade Freight Hub',
    seoTitle: 'Truck Transport & Freight Booking in Agartala, Tripura | Zuggi',
    metaDescription:
      'Book reliable commercial trucks in Agartala, Tripura for rubber sheets, bamboo, FMCG, pharma & construction loads to Guwahati, Silchar & Kolkata with direct POD payment.',
    eyebrow: 'City Transport Hub · Tripura Capital & Cross-Border Trade Gateway (NH-8)',
    h1: 'Truck Transport & Online Freight Booking in Agartala, Tripura',
    heroLead:
      'Move natural rubber sheets, bamboo products, pharmaceuticals, FMCG retail stock, foodgrains, and border trade shipments from Bodhjungnagar Industrial Estate, Jirania, and Agartala wholesale depots to Silchar, Guwahati, and Kolkata with verified trucks and live GPS.',
    primaryCtaLabel: 'Book Truck in Agartala',
    serviceType: 'Commercial Truck Transport & Freight Booking in Agartala, Tripura',
    areaServed: ['Agartala', 'Bodhjungnagar', 'Jirania', 'Dharmanagar', 'Udaipur Tripura', 'Sabroom', 'Tripura'],
    pickupZones: [
      {
        name: 'Bodhjungnagar Industrial Growth Centre',
        focus: 'Manufacturing & Rubber Processing',
        typicalCargo: 'Natural rubber sheets, processed foods, plastics, bamboo tiles & packaged goods'
      },
      {
        name: 'Battala, Maharajganj Bazar & Central Agartala',
        focus: 'Wholesale FMCG & Pharma',
        typicalCargo: 'Wholesale groceries, medical supplies, textiles, electronics & consumer goods'
      },
      {
        name: 'Jirania & Badharghat Transport Yards',
        focus: 'Interstate FTL & Railhead',
        typicalCargo: 'Long-haul truck staging for NH-8 highway runs to Silchar, Guwahati & Kolkata'
      },
      {
        name: 'Akhaura Integrated Check Post (ICP) Approach',
        focus: 'Cross-Border Trade Logistics',
        typicalCargo: 'Export-import bonded cargo, stone aggregates, industrial inputs & agro bulk'
      },
      {
        name: 'AD Nagar & Udaipur Highway Commercial Belt',
        focus: 'Construction & Hardware',
        typicalCargo: 'Cement bags, TMT steel rods, ceramic tiles, PVC pipes & electrical cables'
      }
    ],
    outboundRoutes: [
      {
        destination: 'Guwahati',
        corridorSlug: 'guwahati-to-agartala',
        distanceKm: 540,
        highway: 'NH-8 & NH-6 (Tripura–Assam Lifeline)',
        transitHours: '14–17 hrs',
        startingFareInr: 22500,
        typicalCargo: 'Natural rubber bales, bamboo products, pineapples/agro cargo & return loads'
      },
      {
        destination: 'Silchar',
        corridorSlug: 'silchar-to-agartala',
        distanceKm: 268,
        highway: 'NH-8 & NH-37 (via Dharmanagar & Churaibari)',
        transitHours: '7–9 hrs',
        startingFareInr: 11400,
        typicalCargo: 'Rubber sheets, retail goods, hardware, medicines & transshipment loads'
      },
      {
        destination: 'Kolkata',
        corridorSlug: 'guwahati-to-kolkata',
        distanceKm: 1550,
        highway: 'NH-8, NH-6, NH-27 & NH-12',
        transitHours: '38–48 hrs',
        startingFareInr: 56000,
        typicalCargo: 'Industrial rubber, handicraft & bamboo exports, long-haul 20ft/32ft loads'
      },
      {
        destination: 'Shillong',
        corridorSlug: 'guwahati-to-shillong',
        distanceKm: 445,
        highway: 'NH-8 & NH-6 (via Badarpur & Jowai)',
        transitHours: '12–15 hrs',
        startingFareInr: 19200,
        typicalCargo: 'Packaged goods, agro produce, construction materials & retail stock'
      }
    ],
    fleetIds: ['tata_ace', 'bolero_pickup', 'tata_407', 'eicher_14ft', 'eicher_17ft', 'truck_20ft', 'container_32ft'],
    localHighlights: [
      {
        label: 'Rubber & Industrial Export Capacity',
        detail: 'Dedicated Eicher 17ft, 20ft heavy trucks, and 32ft sealed containers serving Bodhjungnagar Industrial Estate and Jirania.'
      },
      {
        label: 'Churaibari Border & NH-8 Route Expertise',
        detail: 'Onboarded interstate drivers experienced with Tripura–Assam checkposts, E-Way Bill documentation, and long-haul compliance.'
      },
      {
        label: 'Direct Driver Payment Upon POD',
        detail: 'Direct transporter rates with no middleman markup—settle directly upon OTP-verified e-POD at destination warehouses.'
      },
      {
        label: 'Continuous GPS Over 540+ km Runs',
        detail: 'Real-time truck visibility through Dharmanagar, Karimganj, Badarpur, and Jowai all the way to Guwahati.'
      }
    ],
    faqs: [
      {
        question: 'Can factories in Bodhjungnagar, Agartala book direct return trucks to Guwahati and Kolkata?',
        answer:
          'Yes. Many commercial trucks deliver FMCG and construction materials into Agartala daily and look for direct return loads. Posting on Zuggi connects Bodhjungnagar rubber, food, and bamboo shippers directly with verified return trucks at competitive rates.'
      },
      {
        question: 'How long does freight transport take between Agartala and Guwahati?',
        answer:
          'The 540 km highway route between Agartala and Guwahati via NH-8 and NH-6 typically takes 14 to 17 hours for commercial trucks depending on weather and border checkpost clearance at Churaibari.'
      },
      {
        question: 'Is an E-Way Bill mandatory for interstate truck loads leaving Agartala?',
        answer:
          'Yes. Any interstate commercial movement from Tripura to Assam or West Bengal with consignment value exceeding ₹50,000 requires a valid GST E-Way Bill along with a Lorry Receipt (LR). You can generate free PDF LRs and GST Freight Invoices using Zuggi’s free tools.'
      }
    ],
    relatedCitySlugs: ['silchar', 'shillong', 'dimapur', 'dibrugarh']
  },
  {
    slug: 'dimapur',
    path: '/locations/dimapur',
    city: 'Dimapur',
    state: 'Nagaland',
    regionLabel: 'Nagaland Commercial Capital & Manipur Railhead Gateway',
    seoTitle: 'Commercial Truck Booking & Transport Service in Dimapur, Nagaland | Zuggi',
    metaDescription:
      'Book verified trucks in Dimapur, Nagaland for Kohima, Imphal, Guwahati & Tezpur. Fast placement at Dimapur Railway Yard, Khatkhati & Purana Bazar with live GPS & direct POD.',
    eyebrow: 'City Transport Hub · Nagaland Commercial & Railhead Gateway (NH-29 & NH-2)',
    h1: 'Commercial Truck Booking & Transport Service in Dimapur, Nagaland',
    heroLead:
      'Coordinate rapid truck dispatch from Dimapur Railway Goods Shed, Purana Bazar, Khatkhati (Assam–Nagaland border), and Chümoukedima industrial yards to Kohima, Imphal, Guwahati, and Upper Assam—with Parivahan-verified fleets and transparent direct pricing.',
    primaryCtaLabel: 'Book Truck in Dimapur',
    serviceType: 'Commercial Truck Booking & Transport Service in Dimapur, Nagaland',
    areaServed: ['Dimapur', 'Chümoukedima', 'Khatkhati', 'Kohima', 'Bokajan', 'Nagaland', 'Manipur Approach'],
    pickupZones: [
      {
        name: 'Dimapur Railway Goods Shed & Station Road',
        focus: 'Rail-to-Road Transshipment',
        typicalCargo: 'Foodgrains, cement, TMT steel, salt, sugar & bulk interstate supplies'
      },
      {
        name: 'Khatkhati Border & Bokajan Industrial Corridor',
        focus: 'Cement, Steel & Interstate Staging',
        typicalCargo: 'CCI Bokajan cement, structural steel, GI sheets & cross-border wholesale freight'
      },
      {
        name: 'Purana Bazar, GS Road & Hongkong Market',
        focus: 'Wholesale FMCG & Textiles',
        typicalCargo: 'Packaged groceries, garments, footwear, electronics & retail cartons'
      },
      {
        name: 'Chümoukedima & 4th–7th Mile Highway Warehouses',
        focus: 'Hill Staging & C&F Godowns',
        typicalCargo: 'Consolidated distributor loads heading up NH-29 to Kohima and NH-2 to Imphal'
      },
      {
        name: 'Industrial Estate & Burma Camp Transport Hub',
        focus: 'Timber, Hardware & Auto Spares',
        typicalCargo: 'Plywood, saw-mill timber, automotive spares, machinery & hardware'
      }
    ],
    outboundRoutes: [
      {
        destination: 'Guwahati',
        corridorSlug: 'guwahati-to-dimapur',
        distanceKm: 285,
        highway: 'NH-29 & NH-27 (via Karbi Anglong & Nagaon)',
        transitHours: '6.5–8 hrs',
        startingFareInr: 11200,
        typicalCargo: 'Timber/plywood, ginger/agro produce, return FMCG containers & hardware'
      },
      {
        destination: 'Imphal',
        corridorSlug: 'dimapur-to-imphal',
        distanceKm: 208,
        highway: 'NH-29 & NH-2 (via Kohima & Mao Gate)',
        transitHours: '6.5–8.5 hrs',
        startingFareInr: 10800,
        typicalCargo: 'Railhead rice/pulses, steel, pharmaceuticals, wholesale groceries & textiles'
      },
      {
        destination: 'Kohima',
        corridorSlug: 'guwahati-to-kohima',
        distanceKm: 74,
        highway: 'NH-29 (Four-Lane Hill Expressway)',
        transitHours: '2.5–3.5 hrs',
        startingFareInr: 4200,
        typicalCargo: 'Daily retail replenishment, building hardware, beverages & cement'
      },
      {
        destination: 'Tezpur',
        corridorSlug: 'tezpur-to-dimapur',
        distanceKm: 215,
        highway: 'NH-29 & NH-15',
        transitHours: '5.5–6.5 hrs',
        startingFareInr: 9200,
        typicalCargo: 'Steel rebars, GI roofing sheets, industrial hardware & North Bank trade'
      }
    ],
    fleetIds: ['tata_ace', 'bolero_pickup', 'ashok_leyland_dost', 'tata_407', 'eicher_14ft', 'eicher_17ft', 'truck_20ft'],
    localHighlights: [
      {
        label: 'Fast Railhead Clearance in Dimapur',
        detail: 'Book multiple LCVs and heavy trucks simultaneously to clear railway rake arrivals without demurrage charges.'
      },
      {
        label: 'Hill-Capable Fleet for Kohima & Imphal',
        detail: 'Access hill-experienced drivers operating Bolero Pickups, Tata 407, and Eicher 14ft/17ft trucks along NH-29 and NH-2.'
      },
      {
        label: 'Direct Bidding & Transparent Quotes',
        detail: 'Receive direct bids from Nagaland and Assam vehicle owners with transparent pricing, no middleman markup, and verified KYC.'
      },
      {
        label: 'OTP-Verified Delivery & GST Billing',
        detail: 'Verify intact consignment unloading via 4-digit Delivery PIN and download GST-compliant freight bills instantly.'
      }
    ],
    faqs: [
      {
        question: 'Can I book trucks in Dimapur for Imphal and Kohima hill deliveries?',
        answer:
          'Yes. Zuggi connects shippers in Dimapur, Khatkhati, and Chümoukedima with verified hill-route transporters operating daily along NH-29 to Kohima and NH-2 via Mao Gate to Imphal across Bolero Pickups, Tata 407, Eicher 14ft/17ft, and 20ft trucks.'
      },
      {
        question: 'How quickly can trucks report at Dimapur Railway Goods Shed or Khatkhati?',
        answer:
          'Most load posts in Dimapur receive verified transporter bids within 15–30 minutes, enabling rapid dock-in at Dimapur Railway Yard, Purana Bazar, and Khatkhati warehouses.'
      },
      {
        question: 'How does Zuggi price Dimapur–Guwahati and Dimapur–Imphal loads?',
        answer:
          'Zuggi offers transparent pricing directly from verified fleet owners with no middleman markup and direct shipper-to-driver settlement upon verified POD, helping wholesalers and contractors manage per-trip freight costs reliably.'
      }
    ],
    relatedCitySlugs: ['jorhat', 'tezpur', 'dibrugarh', 'silchar']
  },
  {
    slug: 'tinsukia',
    path: '/locations/tinsukia',
    city: 'Tinsukia',
    state: 'Assam',
    regionLabel: 'Eastern Assam Oilfield, Tea, Timber & Arunachal Trade Hub',
    seoTitle: 'Goods Transport & Mini Truck Booking in Tinsukia, Assam | Zuggi',
    metaDescription:
      'Book verified mini trucks, Bolero pickups, Eicher 14ft/17ft & heavy 20ft trucks in Tinsukia, Digboi, Duliajan & Makum. Direct freight rates to Guwahati & Arunachal Pradesh.',
    eyebrow: 'City Transport Hub · Eastern Assam Industrial & Oilfield Belt (NH-37 & NH-15)',
    h1: 'Goods Transport & Mini Truck Booking in Tinsukia, Assam',
    heroLead:
      'Hire mini trucks, LCVs, and heavy commercial trucks across Tinsukia, Duliajan, Digboi, Margherita, Makum, and Doom Dooma for oilfield engineering parts, CTC tea factories, coal/hardware trade, and Eastern Arunachal supplies—with direct driver POD payment.',
    primaryCtaLabel: 'Book Truck in Tinsukia',
    serviceType: 'Goods Transport & Commercial Mini Truck Booking in Tinsukia, Assam',
    areaServed: ['Tinsukia', 'Duliajan', 'Digboi', 'Makum', 'Margherita', 'Doom Dooma', 'Eastern Arunachal'],
    pickupZones: [
      {
        name: 'AT Road, Hijuguri & Tinsukia Railway Junction Hub',
        focus: 'Wholesale Distribution & Railhead',
        typicalCargo: 'FMCG cartons, wholesale grains, electrical equipment, auto spares & textiles'
      },
      {
        name: 'Duliajan & Digboi Oilfield Industrial Belt',
        focus: 'Oil & Gas Engineering',
        typicalCargo: 'Drilling spares, industrial valves, pipes, generators & heavy workshop machinery'
      },
      {
        name: 'Makum, Doom Dooma & Panitola Tea Estates',
        focus: 'Upper Assam Tea Production',
        typicalCargo: 'Packaged CTC & Orthodox tea bags, tea chest packaging & estate supplies'
      },
      {
        name: 'Margherita & Ledo Commercial Belt',
        focus: 'Plywood, Veneer & Bulk Hardware',
        typicalCargo: 'Plywood panels, timber products, cement, iron hardware & mining spares'
      },
      {
        name: 'Sadiya / Dhola–Sadiya Bridge Feeder Zone',
        focus: 'Eastern Arunachal Supply Corridor',
        typicalCargo: 'Project construction materials, groceries & hardware for Roing, Tezu & Namsai'
      }
    ],
    outboundRoutes: [
      {
        destination: 'Guwahati',
        corridorSlug: 'guwahati-to-tinsukia',
        distanceKm: 492,
        highway: 'NH-37 & NH-27 (Eastern Assam Trunk Line)',
        transitHours: '10.5–12.5 hrs',
        startingFareInr: 16200,
        typicalCargo: 'Tea auction consignments, plywood, oilfield returns & bulk agro cargo'
      },
      {
        destination: 'Dibrugarh',
        corridorSlug: 'dibrugarh-to-guwahati',
        distanceKm: 48,
        highway: 'NH-37',
        transitHours: '1.5–2 hrs',
        startingFareInr: 2200,
        typicalCargo: 'Industrial machinery, wholesale trade stock, BCPL supplies & medical goods'
      },
      {
        destination: 'Jorhat',
        corridorSlug: 'jorhat-to-dibrugarh',
        distanceKm: 185,
        highway: 'NH-37',
        transitHours: '4–5 hrs',
        startingFareInr: 6800,
        typicalCargo: 'Tea factory machinery, hardware, FMCG stock & spare parts'
      },
      {
        destination: 'Siliguri & Kolkata',
        corridorSlug: 'guwahati-to-siliguri',
        distanceKm: 930,
        highway: 'NH-37 & NH-27',
        transitHours: '21–26 hrs',
        startingFareInr: 31500,
        typicalCargo: 'Export tea chests, plywood loads, industrial spares & full-truckload returns'
      }
    ],
    fleetIds: ['three_wheeler', 'tata_ace', 'bolero_pickup', 'tata_407', 'eicher_14ft', 'eicher_17ft', 'truck_20ft', 'container_32ft'],
    localHighlights: [
      {
        label: 'Mini Trucks to 32ft Containers',
        detail: 'Book Tata Ace & Bolero Pickups for Tinsukia–Duliajan–Digboi runs or 17ft–32ft trucks for Guwahati & Kolkata lanes.'
      },
      {
        label: 'Oilfield & Tea Estate Compliance',
        detail: 'Parivahan-verified vehicles with valid RC, insurance, fitness, and KYC-checked drivers for industrial plant entry.'
      },
      {
        label: 'Dhola–Sadiya & Arunachal Coverage',
        detail: 'Reliable commercial fleet availability for contractors supplying Namsai, Tezu, Roing, and Pasighat projects.'
      },
      {
        label: 'Direct Driver POD Payment & GST Bills',
        detail: 'Transparent direct bidding with no middleman markup and instant GST-ready freight invoicing.'
      }
    ],
    faqs: [
      {
        question: 'Can I book a Tata Ace or Bolero Pickup in Tinsukia for local Duliajan and Digboi deliveries?',
        answer:
          'Yes. Zuggi supports instant mini-truck bookings including 3-Wheeler Cargo, Tata Ace (850 kg), Mahindra Bolero Maxi Truck (1.3 MT), and Ashok Leyland Dost+ (1.5 MT) across Tinsukia, Hijuguri, Makum, Duliajan, Digboi, and Doom Dooma.'
      },
      {
        question: 'Are heavy trucks available in Tinsukia for oilfield machinery and tea estate consignments?',
        answer:
          'Yes. Verified Eicher 14ft, Eicher 17ft, BharatBenz 20ft/24ft open/flatbed trucks, and 32ft closed containers are available for heavy equipment, plywood, and moisture-safe tea dispatches toward Guwahati and Siliguri.'
      },
      {
        question: 'How does Zuggi verify drivers and vehicles for industrial dispatches in Tinsukia?',
        answer:
          'Every onboarded driver and vehicle undergoes mobile OTP authentication, live selfie verification, Driving License check, and Vehicle RC, insurance, and commercial permit validation before bidding on your load.'
      }
    ],
    relatedCitySlugs: ['dibrugarh', 'jorhat', 'tezpur', 'dimapur']
  },
  {
    slug: 'tezpur',
    path: '/locations/tezpur',
    city: 'Tezpur',
    state: 'Assam',
    regionLabel: 'North Bank Assam & Arunachal Pradesh Logistics Gateway',
    seoTitle: 'Truck Hire & Intercity Transport Company in Tezpur, Assam | Zuggi',
    metaDescription:
      'Hire commercial trucks in Tezpur, Sonitpur for Guwahati, Dimapur, Itanagar & North Lakhimpur. Verified pickups, Eicher 14ft/17ft & 20ft trucks with live GPS & direct POD.',
    eyebrow: 'City Transport Hub · North Bank Assam Gateway (NH-15 & Kaliabhomora Bridge)',
    h1: 'Truck Hire & Intercity Commercial Transport in Tezpur, Assam',
    heroLead:
      'Dispatch steel, cement, wholesale FMCG, tea garden cargo, dairy/agro produce, and project supplies from Tezpur, Mission Chariali, Balipara, and Rangapara directly across North Bank Assam, Itanagar (Arunachal Pradesh), Guwahati, and Dimapur—with transparent direct transporter rates.',
    primaryCtaLabel: 'Book Truck in Tezpur',
    serviceType: 'Commercial Truck Hire & Intercity Goods Transport in Tezpur, Assam',
    areaServed: ['Tezpur', 'Sonitpur', 'Balipara', 'Rangapara', 'Biswanath Chariali', 'Bhalukpong', 'North Bank Assam'],
    pickupZones: [
      {
        name: 'Mission Chariali & NH-15 Transport Hub',
        focus: 'Intercity FTL & Highway Junction',
        typicalCargo: 'Construction steel, cement, FMCG cartons & highway cross-docking freight'
      },
      {
        name: 'Bhabani Bazar, Main Road & Tezpur Markets',
        focus: 'Wholesale Retail & Medical',
        typicalCargo: 'Packaged groceries, edible oil, pharmaceuticals, hardware & stationery'
      },
      {
        name: 'Balipara & Rangapara Tea & Industrial Belt',
        focus: 'Tea Gardens & Agro Processing',
        typicalCargo: 'Sonitpur tea bags, jute/paddy, agro inputs, packaged food & beverages'
      },
      {
        name: 'Kaliabhomora Bridge & Dolabari Corridor',
        focus: 'South Bank & Dimapur Connector',
        typicalCargo: 'TMT iron bars, GI sheets, pipes & direct transit toward Nagaon and Dimapur'
      },
      {
        name: 'Bhalukpong & Jamugurihat Feeder',
        focus: 'Western Arunachal & Defense Supply',
        typicalCargo: 'Infrastructure materials, rations, electrical goods & Bomdila/Tawang supplies'
      }
    ],
    outboundRoutes: [
      {
        destination: 'Guwahati',
        corridorSlug: 'guwahati-to-tezpur',
        distanceKm: 182,
        highway: 'NH-15 & NH-27 (via Kaliabhomora & Nagaon)',
        transitHours: '4–5 hrs',
        startingFareInr: 6500,
        typicalCargo: 'Sonitpur tea, agricultural produce, packaged foods & commercial returns'
      },
      {
        destination: 'Dimapur',
        corridorSlug: 'tezpur-to-dimapur',
        distanceKm: 215,
        highway: 'NH-15 & NH-29',
        transitHours: '5.5–6.5 hrs',
        startingFareInr: 9200,
        typicalCargo: 'TMT steel rebars, galvanized roofing sheets, cement & hardware'
      },
      {
        destination: 'Itanagar',
        corridorSlug: 'guwahati-to-itanagar',
        distanceKm: 165,
        highway: 'NH-15 & NH-415 (via Biswanath & Banderdewa)',
        transitHours: '4–5.5 hrs',
        startingFareInr: 6800,
        typicalCargo: 'Cement, road construction hardware, groceries & institutional supplies'
      },
      {
        destination: 'North Lakhimpur',
        corridorSlug: 'guwahati-to-north-lakhimpur',
        distanceKm: 192,
        highway: 'NH-15 (North Bank Highway)',
        transitHours: '4.5–5.5 hrs',
        startingFareInr: 7400,
        typicalCargo: 'Wholesale FMCG, tea factory goods, hardware, pipes & agro inputs'
      }
    ],
    fleetIds: ['tata_ace', 'bolero_pickup', 'ashok_leyland_dost', 'tata_407', 'eicher_14ft', 'eicher_17ft', 'truck_20ft'],
    localHighlights: [
      {
        label: 'Fastest Gateway to Western & Central Arunachal',
        detail: 'Source hill-ready Bolero Pickups, Tata 407, and Eicher 14ft trucks for Bhalukpong, Bomdila, and Itanagar runs.'
      },
      {
        label: 'Direct Tezpur–Guwahati & Tezpur–Dimapur Lanes',
        detail: 'Same-day 4–6 hour commercial connectivity across Kaliabhomora Bridge with live GPS ETA notifications.'
      },
      {
        label: 'Transparent Direct Bidding',
        detail: 'Compare verified quotes directly from Sonitpur and Assam truck owners without middleman markups.'
      },
      {
        label: 'Verified e-POD & Instant GST Invoicing',
        detail: 'Close every trip with a 4-digit Receiver POD PIN, unloading photos, and GST-compliant freight bills.'
      }
    ],
    faqs: [
      {
        question: 'How much does a truck from Tezpur to Guwahati or Dimapur cost?',
        answer:
          'Indicative rates start around ₹6,500 for Tezpur to Guwahati (182 km) and ₹9,200 for Tezpur to Dimapur (215 km), scaling by vehicle payload from Bolero Pickup and Tata 407 up to Eicher 17ft and BharatBenz 20ft trucks. Post your load on Zuggi for exact direct quotes.'
      },
      {
        question: 'Can I hire trucks in Tezpur for Itanagar and Bhalukpong project sites?',
        answer:
          'Yes. Tezpur is the primary staging hub for Western and Central Arunachal Pradesh. Zuggi’s verified fleet partners regularly deliver cement, steel, electrical poles, and FMCG cargo via Balipara–Bhalukpong and Biswanath–Banderdewa.'
      },
      {
        question: 'Are refrigerated or closed-container trucks available near Tezpur?',
        answer:
          'Yes. Closed-container Eicher 14ft/17ft trucks and refrigerated reefer trucks can be booked from Tezpur and Guwahati hubs for tea, dairy, and pharmaceutical shipments.'
      }
    ],
    relatedCitySlugs: ['dimapur', 'jorhat', 'dibrugarh', 'shillong']
  },
  {
    slug: 'shillong',
    path: '/locations/shillong',
    city: 'Shillong',
    state: 'Meghalaya',
    regionLabel: 'Meghalaya Capital & Hill-Terrain Freight Distribution Hub',
    seoTitle: 'Pickup & Truck Transport Service in Shillong, Meghalaya | Zuggi',
    metaDescription:
      'Book hill-ready Bolero pickups, Tata Ace, Tata 407 & Eicher 14ft trucks in Shillong, Meghalaya. Daily commercial transport between Shillong, Guwahati, Byrnihat & Jowai.',
    eyebrow: 'City Transport Hub · Meghalaya Hill Freight Network (NH-6 & GS Road)',
    h1: 'Pickup & Commercial Truck Transport Service in Shillong, Meghalaya',
    heroLead:
      'Book hill-experienced Mahindra Bolero Maxi Trucks, Tata Ace, Ashok Leyland Dost+, Tata 407 LCVs, and Eicher 14ft trucks across Shillong, Bara Bazar (Iewduh), Byrnihat Industrial Area, Nongpoh, and Jowai—with transparent direct rates and OTP-verified POD.',
    primaryCtaLabel: 'Book Truck in Shillong',
    serviceType: 'Pickup & Commercial Truck Transport Service in Shillong, Meghalaya',
    areaServed: ['Shillong', 'Umiam', 'Byrnihat', 'Nongpoh', 'Jowai', 'Cherrapunji', 'East Khasi Hills', 'Meghalaya'],
    pickupZones: [
      {
        name: 'Bara Bazar (Iewduh) & Police Bazar Commercial Hub',
        focus: 'Wholesale Agro, FMCG & Retail',
        typicalCargo: 'Fresh hill vegetables, ginger, turmeric, packaged groceries, textiles & hardware'
      },
      {
        name: 'Byrnihat & EPIP Industrial Growth Area',
        focus: 'Steel, Cement & Manufacturing',
        typicalCargo: 'Ferro-alloys, TMT steel bars, cement bags, beverages & packaged industrial goods'
      },
      {
        name: 'Umiam Industrial Estate & Shillong Bypass',
        focus: 'Warehousing & Heavy Staging',
        typicalCargo: 'Intercity FTL cross-docking, construction materials & consumer durables'
      },
      {
        name: 'Mawlai, Nongmynsong & Happy Valley Zones',
        focus: 'Local Distribution & Institutions',
        typicalCargo: 'Building supplies, furniture, electrical goods, pharma & institutional rations'
      },
      {
        name: 'Jowai & Khliehriat Cement Corridor Link',
        focus: 'Meghalaya Cement & Limestone Belt',
        typicalCargo: 'Cement bags, construction hardware & Barak Valley transit freight'
      }
    ],
    outboundRoutes: [
      {
        destination: 'Guwahati',
        corridorSlug: 'guwahati-to-shillong',
        distanceKm: 98,
        highway: 'NH-6 (Four-Lane GS Road Hill Highway)',
        transitHours: '3–4 hrs',
        startingFareInr: 4200,
        typicalCargo: 'Meghalaya ginger, Lakadong turmeric, broomsticks, potatoes & return loads'
      },
      {
        destination: 'Silchar',
        corridorSlug: 'guwahati-to-silchar',
        distanceKm: 225,
        highway: 'NH-6 (via Jowai, Khliehriat & Badarpur)',
        transitHours: '6.5–8 hrs',
        startingFareInr: 9800,
        typicalCargo: 'Meghalaya cement, agro produce, hardware & Barak Valley wholesale goods'
      },
      {
        destination: 'Agartala',
        corridorSlug: 'guwahati-to-agartala',
        distanceKm: 445,
        highway: 'NH-6 & NH-8 (via Badarpur & Churaibari)',
        transitHours: '12–15 hrs',
        startingFareInr: 19200,
        typicalCargo: 'Cement, hill agricultural produce, packaged foods & interstate trade'
      },
      {
        destination: 'Nagaon & Upper Assam',
        corridorSlug: 'guwahati-to-nagaon',
        distanceKm: 205,
        highway: 'NH-6 & NH-27 (via Jorabat)',
        transitHours: '5.5–7 hrs',
        startingFareInr: 8600,
        typicalCargo: 'Byrnihat steel/ferro goods, industrial materials & wholesale farm cargo'
      }
    ],
    fleetIds: ['three_wheeler', 'tata_ace', 'bolero_pickup', 'ashok_leyland_dost', 'tata_407', 'eicher_14ft', 'eicher_17ft'],
    localHighlights: [
      {
        label: 'Hill-Torque Pickups & LCVs on Demand',
        detail: 'Book Mahindra Bolero Maxi Trucks, Dost+, and Tata 407 LCVs ideally suited for Shillong’s narrow slopes and steep markets.'
      },
      {
        label: '3–4 Hour Shillong–Guwahati Express Shuttle',
        detail: 'Daily two-way availability along NH-6 connecting Bara Bazar, Umiam, and Byrnihat with Guwahati warehouses.'
      },
      {
        label: 'Weather-Sealed Tarpaulin & Closed Vans',
        detail: 'Protect dry groceries, Lakadong turmeric, and electronics from sudden Khasi Hills rain and mist.'
      },
      {
        label: 'Direct Driver POD Payment & Live GPS',
        detail: 'Direct transporter rates with no middleman markup, live highway GPS updates, and 4-digit Receiver POD PIN verification on delivery.'
      }
    ],
    faqs: [
      {
        question: 'Which pickup or truck size is permitted inside Shillong city markets like Bara Bazar?',
        answer:
          'For inner-city Shillong lanes around Bara Bazar (Iewduh), Police Bazar, and Laitumkhrah, shippers book Tata Ace (850 kg), Mahindra Bolero Maxi Truck (1.3 MT), Ashok Leyland Dost+ (1.5 MT), and Tata 407 LCVs (2.5 MT). Larger Eicher 14ft/17ft trucks operate smoothly along the Shillong Bypass, Umiam, and Byrnihat.'
      },
      {
        question: 'What is the truck fare from Shillong to Guwahati?',
        answer:
          'Indicative commercial transport fares between Shillong and Guwahati (98 km via NH-6) start around ₹4,200 for mini trucks and pickups, scaling up for Tata 407 and Eicher 14ft trucks depending on weight and pickup zone.'
      },
      {
        question: 'Can factories in Byrnihat Industrial Area book daily heavy trucks on Zuggi?',
        answer:
          'Yes. Steel rolling mills, beverage plants, and cement units in Byrnihat and Umiam use Zuggi to source Parivahan-verified Eicher 17ft and BharatBenz 20ft trucks directly from fleet owners with GST invoicing and transparent direct rates.'
      }
    ],
    relatedCitySlugs: ['silchar', 'agartala', 'tezpur', 'dimapur']
  }
];

export const SEO_LOCATION_BY_SLUG: Record<string, SeoCityHub> = Object.fromEntries(
  SEO_LOCATIONS.map((loc) => [loc.slug, loc])
);

export function findSeoLocation(pathnameOrSlug: string): SeoCityHub | null {
  const clean = (pathnameOrSlug || '').split('?')[0].split('#')[0].replace(/\/+$/, '').toLowerCase();
  const slug = clean.startsWith('/locations/') ? clean.slice('/locations/'.length) : clean;
  return SEO_LOCATION_BY_SLUG[slug] || null;
}

export function isSeoLocationRoute(pathname: string): boolean {
  return Boolean(findSeoLocation(pathname));
}

export function getCityVehicles(fleetIds: string[]): SeoVehicleCategory[] {
  const byId = new Map(SEO_VEHICLE_CATEGORIES.map((v) => [v.id, v]));
  return fleetIds.map((id) => byId.get(id)).filter((v): v is SeoVehicleCategory => Boolean(v));
}

export function getCorridorBySlug(slug: string): SeoCorridor | undefined {
  return SEO_CORRIDORS.find((c) => c.slug === slug);
}
