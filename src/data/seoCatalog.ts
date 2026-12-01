/**
 * Zuggi Commercial Freight — Shared SEO Catalog for Corridors & Vehicle Categories
 * Single source of truth imported by both Express SSR (`server/seo.ts`) and React SPA components.
 */

export interface SeoVehicleCategory {
  id: string;
  name: string;
  capacityKg: number;
  capacityTonnes: number;
  dimensions: string;
  basePricePerKm: number;
  minBasePrice: number;
  idealFor: string;
  bodyTypes: string[];
}

export interface SeoCorridor {
  slug: string;
  originCity: string;
  originState: string;
  destinationCity: string;
  destinationState: string;
  distanceKm: number;
  transitHours: string;
  highway: string;
  startingFareInr: number;
  popularCargo: string;
  recommendedVehicles: string[];
}

export interface CorridorVehicleFareRow {
  vehicleId: string;
  vehicleName: string;
  capacityLabel: string;
  dimensions: string;
  minFareInr: number;
  maxFareInr: number;
  isRecommended: boolean;
}

export interface CorridorFaqItem {
  question: string;
  answer: string;
}

export const SEO_VEHICLE_CATEGORIES: SeoVehicleCategory[] = [
  {
    id: 'three_wheeler',
    name: '3-Wheeler Cargo',
    capacityKg: 500,
    capacityTonnes: 0.5,
    dimensions: '5.5ft × 4.0ft × 4.0ft',
    basePricePerKm: 18,
    minBasePrice: 350,
    idealFor: 'Local city delivery, fruits, vegetables, small retail cartons, and FMCG dispatches',
    bodyTypes: ['Open', 'Tarpaulin']
  },
  {
    id: 'tata_ace',
    name: 'Tata Ace (Chota Hathi)',
    capacityKg: 850,
    capacityTonnes: 0.85,
    dimensions: '7.0ft × 4.8ft × 5.0ft',
    basePricePerKm: 24,
    minBasePrice: 650,
    idealFor: 'Intra-city and inter-town loads, furniture, building hardware, and grocery boxes',
    bodyTypes: ['Open', 'Closed Container', 'Tarpaulin']
  },
  {
    id: 'bolero_pickup',
    name: 'Mahindra Bolero Maxi Truck',
    capacityKg: 1300,
    capacityTonnes: 1.3,
    dimensions: '8.2ft × 5.2ft × 5.5ft',
    basePricePerKm: 29,
    minBasePrice: 950,
    idealFor: 'Rural and hilly corridors (Shillong, Dimapur), construction sand, cement, and farm produce',
    bodyTypes: ['Open', 'Tarpaulin']
  },
  {
    id: 'ashok_leyland_dost',
    name: 'Ashok Leyland Dost+',
    capacityKg: 1500,
    capacityTonnes: 1.5,
    dimensions: '9.8ft × 5.3ft × 6.0ft',
    basePricePerKm: 32,
    minBasePrice: 1100,
    idealFor: 'Electronic goods, tea bags, wholesale distributors, and packaged textiles',
    bodyTypes: ['Open', 'Closed Container', 'Tarpaulin']
  },
  {
    id: 'tata_407',
    name: 'Tata 407 LCV',
    capacityKg: 2500,
    capacityTonnes: 2.5,
    dimensions: '10.0ft × 6.5ft × 6.5ft',
    basePricePerKm: 38,
    minBasePrice: 1600,
    idealFor: 'Heavy retail cargo, mid-distance state highways, and corrugated wholesale cartons',
    bodyTypes: ['Open', 'Closed Container', 'Tarpaulin']
  },
  {
    id: 'eicher_14ft',
    name: 'Eicher Pro 14ft Truck',
    capacityKg: 4000,
    capacityTonnes: 4.0,
    dimensions: '14.0ft × 6.8ft × 7.0ft',
    basePricePerKm: 46,
    minBasePrice: 2400,
    idealFor: 'Inter-district bulk transport, plywood, packaged fertilizers, and FMCG stockists',
    bodyTypes: ['Open', 'Closed Container', 'Tarpaulin']
  },
  {
    id: 'eicher_17ft',
    name: 'Eicher Pro 17ft Medium Truck',
    capacityKg: 6500,
    capacityTonnes: 6.5,
    dimensions: '17.0ft × 7.2ft × 7.5ft',
    basePricePerKm: 54,
    minBasePrice: 3200,
    idealFor: 'Assam orthodox & CTC tea crates, TMT iron rods, PVC pipes, and industrial machinery',
    bodyTypes: ['Open', 'Closed Container', 'Tarpaulin']
  },
  {
    id: 'truck_20ft',
    name: 'BharatBenz 20ft / 24ft Heavy Truck',
    capacityKg: 10000,
    capacityTonnes: 10.0,
    dimensions: '22.0ft × 7.8ft × 8.0ft',
    basePricePerKm: 68,
    minBasePrice: 5500,
    idealFor: 'Cement bags, structural steel, and long-haul inter-state corridor freight',
    bodyTypes: ['Open', 'Closed Container', 'Flatbed']
  },
  {
    id: 'container_32ft',
    name: '32ft Multi-Axle Container (SXL/MXL)',
    capacityKg: 15000,
    capacityTonnes: 15.0,
    dimensions: '32.0ft × 8.0ft × 8.5ft',
    basePricePerKm: 85,
    minBasePrice: 9000,
    idealFor: 'E-commerce white goods, high-value FMCG, and pharmaceutical national supply chains',
    bodyTypes: ['Closed Container']
  },
  {
    id: 'reefer_cold_chain',
    name: 'Refrigerated Reefer Truck',
    capacityKg: 7000,
    capacityTonnes: 7.0,
    dimensions: '18.0ft × 7.5ft × 7.5ft',
    basePricePerKm: 75,
    minBasePrice: 6000,
    idealFor: 'Vaccines, fresh dairy, perishables, and temperature-controlled cold chain freight',
    bodyTypes: ['Refrigerated']
  }
];

export const SEO_CORRIDORS: SeoCorridor[] = [
  {
    slug: 'guwahati-to-dibrugarh',
    originCity: 'Guwahati',
    originState: 'Assam',
    destinationCity: 'Dibrugarh',
    destinationState: 'Assam',
    distanceKm: 442,
    transitHours: '9–11 hrs',
    highway: 'NH-27 & NH-37 (Upper Assam Corridor)',
    startingFareInr: 14500,
    popularCargo: 'FMCG, tea garden equipment, construction steel, pharmaceuticals & industrial machinery',
    recommendedVehicles: ['Eicher Pro 17ft', 'BharatBenz 20ft', '32ft Container']
  },
  {
    slug: 'dibrugarh-to-guwahati',
    originCity: 'Dibrugarh',
    originState: 'Assam',
    destinationCity: 'Guwahati',
    destinationState: 'Assam',
    distanceKm: 442,
    transitHours: '9–11 hrs',
    highway: 'NH-37 & NH-27',
    startingFareInr: 13800,
    popularCargo: 'Assam CTC & Orthodox tea chests, plywood, bamboo products & agricultural bulk',
    recommendedVehicles: ['Eicher Pro 17ft', 'Eicher Pro 14ft', '32ft Container']
  },
  {
    slug: 'guwahati-to-jorhat',
    originCity: 'Guwahati',
    originState: 'Assam',
    destinationCity: 'Jorhat',
    destinationState: 'Assam',
    distanceKm: 308,
    transitHours: '6.5–8 hrs',
    highway: 'NH-27 & NH-715',
    startingFareInr: 10500,
    popularCargo: 'Packaged groceries, tea estate supplies, hardware, tiles & retail stock',
    recommendedVehicles: ['Tata 407 LCV', 'Eicher Pro 14ft', 'Eicher Pro 17ft']
  },
  {
    slug: 'guwahati-to-silchar',
    originCity: 'Guwahati',
    originState: 'Assam',
    destinationCity: 'Silchar',
    destinationState: 'Assam',
    distanceKm: 325,
    transitHours: '8.5–10 hrs',
    highway: 'NH-6 (Barak Valley Corridor)',
    startingFareInr: 13200,
    popularCargo: 'Cement, consumer goods, wholesale grains, beverages & hardware supplies',
    recommendedVehicles: ['Bolero Maxi Truck', 'Tata 407 LCV', 'Eicher Pro 17ft']
  },
  {
    slug: 'guwahati-to-shillong',
    originCity: 'Guwahati',
    originState: 'Assam',
    destinationCity: 'Shillong',
    destinationState: 'Meghalaya',
    distanceKm: 98,
    transitHours: '3–4 hrs',
    highway: 'NH-6 (GS Road Hill Corridor)',
    startingFareInr: 4200,
    popularCargo: 'FMCG, packaged spices, edible oil, retail electronics & construction hardware',
    recommendedVehicles: ['Tata Ace', 'Bolero Maxi Truck', 'Tata 407 LCV']
  },
  {
    slug: 'guwahati-to-dimapur',
    originCity: 'Guwahati',
    originState: 'Assam',
    destinationCity: 'Dimapur',
    destinationState: 'Nagaland',
    distanceKm: 285,
    transitHours: '6.5–8 hrs',
    highway: 'NH-27 & NH-29',
    startingFareInr: 11200,
    popularCargo: 'TMT steel, roofing sheets, FMCG distributors, hardware & timber supplies',
    recommendedVehicles: ['Eicher Pro 14ft', 'Eicher Pro 17ft', 'BharatBenz 20ft']
  },
  {
    slug: 'tezpur-to-dimapur',
    originCity: 'Tezpur',
    originState: 'Assam',
    destinationCity: 'Dimapur',
    destinationState: 'Nagaland',
    distanceKm: 215,
    transitHours: '5.5–6.5 hrs',
    highway: 'NH-15 & NH-29',
    startingFareInr: 9200,
    popularCargo: 'TMT steel rebars, galvanized roofing sheets, cement & hardware material',
    recommendedVehicles: ['Eicher Pro 17ft', 'BharatBenz 20ft']
  },
  {
    slug: 'guwahati-to-agartala',
    originCity: 'Guwahati',
    originState: 'Assam',
    destinationCity: 'Agartala',
    destinationState: 'Tripura',
    distanceKm: 540,
    transitHours: '14–17 hrs',
    highway: 'NH-6 & NH-8 (Tripura Freight Corridor)',
    startingFareInr: 22500,
    popularCargo: 'Medical supplies, packaged foods, rubber industry inputs & retail shipments',
    recommendedVehicles: ['Eicher Pro 17ft', 'BharatBenz 20ft', '32ft Container']
  },
  {
    slug: 'guwahati-to-tezpur',
    originCity: 'Guwahati',
    originState: 'Assam',
    destinationCity: 'Tezpur',
    destinationState: 'Assam',
    distanceKm: 182,
    transitHours: '4–5 hrs',
    highway: 'NH-27 & NH-15 (North Bank Corridor)',
    startingFareInr: 6500,
    popularCargo: 'Wholesale FMCG, agricultural inputs, iron & hardware, dairy & cold chain',
    recommendedVehicles: ['Bolero Maxi Truck', 'Tata 407 LCV', 'Eicher Pro 14ft']
  },
  {
    slug: 'guwahati-to-tinsukia',
    originCity: 'Guwahati',
    originState: 'Assam',
    destinationCity: 'Tinsukia',
    destinationState: 'Assam',
    distanceKm: 492,
    transitHours: '10.5–12.5 hrs',
    highway: 'NH-27 & NH-37 (Eastern Assam Commercial Hub)',
    startingFareInr: 16200,
    popularCargo: 'Oilfield spare parts, tea factory supplies, electrical equipment & bulk grains',
    recommendedVehicles: ['Eicher Pro 17ft', 'BharatBenz 20ft', '32ft Container']
  },
  {
    slug: 'guwahati-to-siliguri',
    originCity: 'Guwahati',
    originState: 'Assam',
    destinationCity: 'Siliguri',
    destinationState: 'West Bengal',
    distanceKm: 438,
    transitHours: '9.5–11.5 hrs',
    highway: 'NH-27 (East-West National Corridor)',
    startingFareInr: 14800,
    popularCargo: 'Tea consignments, plywood, agro produce, industrial spares & e-commerce linehaul',
    recommendedVehicles: ['Eicher Pro 17ft', 'BharatBenz 20ft', '32ft Container']
  },
  {
    slug: 'guwahati-to-kolkata',
    originCity: 'Guwahati',
    originState: 'Assam',
    destinationCity: 'Kolkata',
    destinationState: 'West Bengal',
    distanceKm: 1015,
    transitHours: '24–30 hrs',
    highway: 'NH-27 & NH-12 (Northeast–Kolkata Trunk Line)',
    startingFareInr: 36500,
    popularCargo: 'Export tea auctions, bamboo & timber goods, industrial return loads & containers',
    recommendedVehicles: ['BharatBenz 20ft', '32ft Container', 'Refrigerated Reefer']
  }
];

function roundToNearestHundred(value: number): number {
  return Math.max(500, Math.round(value / 100) * 100);
}

/**
 * Generates a realistic vehicle-wise indicative fare table for any freight corridor
 * based on corridor highway distance, terrain factor, and vehicle per-km rates.
 */
export function buildCorridorVehicleFares(corridor: SeoCorridor): CorridorVehicleFareRow[] {
  const isHillOrBorderRoute =
    corridor.destinationCity === 'Shillong' ||
    corridor.destinationCity === 'Silchar' ||
    corridor.destinationCity === 'Agartala' ||
    corridor.destinationCity === 'Dimapur';
  const isShortRoute = corridor.distanceKm <= 200;
  const isLongTrunkRoute = corridor.distanceKm >= 450;

  // Choose the most appropriate commercial vehicles for this route distance
  const vehicleIds = isShortRoute
    ? ['tata_ace', 'bolero_pickup', 'ashok_leyland_dost', 'tata_407', 'eicher_14ft', 'eicher_17ft']
    : isLongTrunkRoute
      ? ['tata_407', 'eicher_14ft', 'eicher_17ft', 'truck_20ft', 'container_32ft', 'reefer_cold_chain']
      : ['bolero_pickup', 'tata_407', 'eicher_14ft', 'eicher_17ft', 'truck_20ft', 'container_32ft'];

  const terrainFactor = isHillOrBorderRoute ? 1.08 : 0.94;
  const longHaulEfficiency = corridor.distanceKm >= 800 ? 0.84 : corridor.distanceKm >= 400 ? 0.9 : 1.0;

  return vehicleIds
    .map((id) => SEO_VEHICLE_CATEGORIES.find((v) => v.id === id))
    .filter((v): v is SeoVehicleCategory => Boolean(v))
    .map((vehicle) => {
      const rawEstimate = Math.max(
        vehicle.minBasePrice,
        corridor.distanceKm * vehicle.basePricePerKm * terrainFactor * longHaulEfficiency
      );
      const minFareInr = roundToNearestHundred(rawEstimate * 0.93);
      const maxFareInr = roundToNearestHundred(rawEstimate * 1.12);
      const isRecommended = corridor.recommendedVehicles.some((rec) =>
        vehicle.name.toLowerCase().includes(rec.toLowerCase().split(' ')[0])
      );
      return {
        vehicleId: vehicle.id,
        vehicleName: vehicle.name,
        capacityLabel: `${vehicle.capacityTonnes} MT (${vehicle.capacityKg.toLocaleString('en-IN')} kg)`,
        dimensions: vehicle.dimensions,
        minFareInr,
        maxFareInr,
        isRecommended
      };
    });
}

/**
 * Generates 3 unique, route-specific FAQs per corridor for visible on-page rendering
 * and Schema.org FAQPage JSON-LD structured data.
 */
export function buildCorridorFaqs(corridor: SeoCorridor): CorridorFaqItem[] {
  const fares = buildCorridorVehicleFares(corridor);
  const topRecommended = corridor.recommendedVehicles.join(', ');
  const eicherRow = fares.find((f) => f.vehicleId === 'eicher_17ft') || fares[Math.min(2, fares.length - 1)];
  const sampleFareRange = eicherRow
    ? `₹${eicherRow.minFareInr.toLocaleString('en-IN')} – ₹${eicherRow.maxFareInr.toLocaleString('en-IN')} for a ${eicherRow.vehicleName}`
    : `₹${corridor.startingFareInr.toLocaleString('en-IN')} onwards`;

  const isInterstate = corridor.originState !== corridor.destinationState;
  const permitNote = isInterstate
    ? `Since ${corridor.originCity} (${corridor.originState}) to ${corridor.destinationCity} (${corridor.destinationState}) is an interstate corridor, consignments above ₹50,000 require a valid GST e-Way bill along with commercial interstate permits verified on Zuggi.`
    : `For intra-state Assam movement between ${corridor.originCity} and ${corridor.destinationCity}, Zuggi issues digital LR / consignment notes and GST-compliant invoices, and supports e-Way bill verification where applicable.`;

  return [
    {
      question: `What is the truck booking rate from ${corridor.originCity} to ${corridor.destinationCity}?`,
      answer: `Indicative commercial truck rates from ${corridor.originCity} to ${corridor.destinationCity} (${corridor.distanceKm} km via ${corridor.highway}) start around ₹${corridor.startingFareInr.toLocaleString('en-IN')} for light commercial vehicles and typically range between ${sampleFareRange}, depending on cargo weight, body type (open, tarpaulin, or closed container), and seasonal demand. On Zuggi, you receive direct transporter quotes with 0% hidden charges.`
    },
    {
      question: `How long does a commercial truck take from ${corridor.originCity} to ${corridor.destinationCity} and which trucks are best?`,
      answer: `Standard road freight transit from ${corridor.originCity} to ${corridor.destinationCity} takes approximately ${corridor.transitHours} across ${corridor.distanceKm} km on ${corridor.highway}. For popular route cargo such as ${corridor.popularCargo}, shippers most frequently book ${topRecommended} with live GPS tracking from loading to unloading.`
    },
    {
      question: `How do payment, POD verification, and GST documents work on the ${corridor.originCity}–${corridor.destinationCity} route?`,
      answer: `Every ${corridor.originCity} to ${corridor.destinationCity} booking on Zuggi uses verified driver KYC, live GPS tracking, and OTP-verified Proof of Delivery (POD) at the receiver's location so you can settle directly with drivers on verified POD. ${permitNote}`
    }
  ];
}
