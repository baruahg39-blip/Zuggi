/**
 * Zuggi Commercial Freight — Shared SEO Catalog for Corridors, Vehicle Categories & Free Logistics Tools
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
  highwayNotes: string;
}

export const TOP_PRIORITY_CORRIDOR_SLUGS: string[] = [
  'guwahati-to-silchar',
  'guwahati-to-jorhat',
  'guwahati-to-dibrugarh',
  'guwahati-to-shillong',
  'guwahati-to-agartala',
  'guwahati-to-dimapur',
  'guwahati-to-tinsukia',
  'guwahati-to-tezpur',
  'guwahati-to-itanagar',
  'guwahati-to-kolkata'
];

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

export interface CalculatorCityOption {
  city: string;
  state: string;
  lat: number;
  lng: number;
  isHillOrBorder?: boolean;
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
    idealFor: 'Rural and hilly corridors (Shillong, Dimapur, Aizawl), construction sand, cement, and farm produce',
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
    recommendedVehicles: ['Eicher Pro 17ft', 'BharatBenz 20ft', '32ft Container'],
    highwayNotes: 'Runs from Beltola / Lokhra via Nagaon bypass, Kaziranga speed-restricted stretch (40 km/h animal corridor), Jorhat, and Sivasagar. Heavy trucks plan evening departure from Guwahati to reach Dibrugarh Mancotta / Bogibeel industrial belt by morning.'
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
    recommendedVehicles: ['Eicher Pro 17ft', 'Eicher Pro 14ft', '32ft Container'],
    highwayNotes: 'Primary return-load lane for Upper Assam tea estates and plywood mills into Guwahati Tea Auction Centre (GTAC) and Changsari warehouses. Closed-body containers or double-tarpaulin sheets are essential during May–September monsoon rains.'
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
    recommendedVehicles: ['Tata 407 LCV', 'Eicher Pro 14ft', 'Eicher Pro 17ft'],
    highwayNotes: 'Follows four-lane NH-27 past Jagiroad and Nagaon, branching onto NH-715 across Bokakhat and Numaligarh. Allow extra 45 minutes through the Kaziranga elevated wildlife corridor where speed-camera enforcement is active.'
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
    recommendedVehicles: ['Bolero Maxi Truck', 'Tata 407 LCV', 'Eicher Pro 17ft'],
    highwayNotes: 'Climbs Jorabat–Nongpoh–Byrnihat into Meghalaya before descending via Jowai, Ratacherra, and Badarpur into Barak Valley. Drivers check Meghalaya weighbridge clearances and Sonapur tunnel/landslide advisories during monsoon months.'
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
    recommendedVehicles: ['Tata Ace', 'Bolero Maxi Truck', 'Tata 407 LCV'],
    highwayNotes: 'Short steep hill ascent from Khanapara/Jorabat through Byrnihat industrial zone, Nongpoh, and Umiam Barapani. Daytime city no-entry rules apply inside Shillong Police Bazar and Bara Bazar for 6-wheeler+ trucks; Bolero Pickups and 407 LCVs clear faster.'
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
    recommendedVehicles: ['Eicher Pro 14ft', 'Eicher Pro 17ft', 'BharatBenz 20ft'],
    highwayNotes: 'Runs along NH-27 up to Daboka/Doboka and turns via Lumding–Diphu/Khatkhati checkgate onto NH-29 into Dimapur (Nagaland main commercial railhead). Keep GST e-Way bill and consignee invoice ready for Khatkhati inter-state border inspection.'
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
    recommendedVehicles: ['Eicher Pro 17ft', 'BharatBenz 20ft'],
    highwayNotes: 'Crosses the Brahmaputra via Koliabhomora Bridge towards Jakhalabandha and connects south through Bokajan / Khatkhati into Dimapur. Smooth plain-to-foothill highway ideal for steel and cement full truckloads.'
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
    recommendedVehicles: ['Eicher Pro 17ft', 'BharatBenz 20ft', '32ft Container'],
    highwayNotes: 'Long inter-state corridor through Jorabat, Jowai, Badarpur, Karimganj/Churaibari Tripura border gate, and Ambassa (Atharomura hill pass) to Agartala. Carry complete GST e-Way bill Part-B and vehicle fitness papers for smooth Churaibari checkpost clearance.'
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
    recommendedVehicles: ['Bolero Maxi Truck', 'Tata 407 LCV', 'Eicher Pro 14ft'],
    highwayNotes: 'Two reliable options: via Mangaldoi–Orang on NH-15 (North Bank) or via Nagaon–Koliabhomora Bridge across the Brahmaputra. Ideal for same-day morning dispatch and evening return loads.'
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
    recommendedVehicles: ['Eicher Pro 17ft', 'BharatBenz 20ft', '32ft Container'],
    highwayNotes: 'Extends past Dibrugarh along NH-37/NH-15 to Makum and Tinsukia wholesale market (gateway for Digboi, Duliajan, and eastern Arunachal districts). Overnight highway transit helps avoid urban traffic near Nagaon and Jorhat.'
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
    recommendedVehicles: ['Eicher Pro 17ft', 'BharatBenz 20ft', '32ft Container'],
    highwayNotes: 'Runs along four-lane NH-27 via Nalbari, Barpeta Road, Bongaigaon, Srirampur Assam–Bengal checkgate, and Cooch Behar/Alipurduar to Siliguri (Chicken’s Neck freight gateway). Smooth flat highway supporting 32ft containers and reefers year-round.'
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
    recommendedVehicles: ['BharatBenz 20ft', '32ft Container', 'Refrigerated Reefer'],
    highwayNotes: 'Primary East India trunk corridor via Bongaigaon, Srirampur border, Siliguri, Malda, Farakka Barrage, and Dankuni/Kolkata port hubs. Double-driver operation recommended for 30-hour express container commitments.'
  },
  {
    slug: 'guwahati-to-imphal',
    originCity: 'Guwahati',
    originState: 'Assam',
    destinationCity: 'Imphal',
    destinationState: 'Manipur',
    distanceKm: 488,
    transitHours: '13–16 hrs',
    highway: 'NH-27, NH-29 & NH-2 (Imphal Valley Highway)',
    startingFareInr: 21500,
    popularCargo: 'FMCG cartons, wholesale rice & pulses, pharmaceuticals, hardware & retail stock',
    recommendedVehicles: ['Eicher Pro 14ft', 'Eicher Pro 17ft', 'BharatBenz 20ft'],
    highwayNotes: 'Travels via Dimapur and climbs through Kohima and Mao Gate checkpost into Manipur valley. Ensure Interstate Permit, Nagaland/Manipur road pass, and waterproof tarpaulin cover for mountain mist and rain stretches.'
  },
  {
    slug: 'guwahati-to-itanagar',
    originCity: 'Guwahati',
    originState: 'Assam',
    destinationCity: 'Itanagar',
    destinationState: 'Arunachal Pradesh',
    distanceKm: 328,
    transitHours: '7.5–9.5 hrs',
    highway: 'NH-27, NH-15 & NH-415 via Banderdewa',
    startingFareInr: 12800,
    popularCargo: 'Construction materials, cement, packaged groceries, electrical goods & hardware',
    recommendedVehicles: ['Bolero Maxi Truck', 'Eicher Pro 14ft', 'Eicher Pro 17ft'],
    highwayNotes: 'Follows North Bank NH-15 past Tezpur, Biswanath Chariali, and Gohpur before entering Arunachal Pradesh at Banderdewa checkgate onto four-lane NH-415 (Naharlagun–Itanagar). Drivers/crews carry valid ILP/commercial transit documentation at Banderdewa.'
  },
  {
    slug: 'guwahati-to-aizawl',
    originCity: 'Guwahati',
    originState: 'Assam',
    destinationCity: 'Aizawl',
    destinationState: 'Mizoram',
    distanceKm: 462,
    transitHours: '13–16 hrs',
    highway: 'NH-6 & NH-306 (Mizoram Hill Freight Corridor)',
    startingFareInr: 21800,
    popularCargo: 'Packaged foods, hardware, pharmaceuticals, ceramic tiles & consumer durables',
    recommendedVehicles: ['Bolero Maxi Truck', 'Tata 407 LCV', 'Eicher Pro 14ft'],
    highwayNotes: 'Combines NH-6 across Meghalaya and Silchar with the steep winding climb from Vairengte Assam–Mizoram border gate to Kolasib and Aizawl. Medium wheelbase 14ft Eicher, Tata 407, and Bolero Pickups handle Aizawl hill bends most reliably.'
  },
  {
    slug: 'guwahati-to-kohima',
    originCity: 'Guwahati',
    originState: 'Assam',
    destinationCity: 'Kohima',
    destinationState: 'Nagaland',
    distanceKm: 352,
    transitHours: '8.5–10.5 hrs',
    highway: 'NH-27 & NH-29 (Dimapur–Kohima Hill Route)',
    startingFareInr: 14800,
    popularCargo: 'Building hardware, packaged groceries, beverages, roofing sheets & retail stock',
    recommendedVehicles: ['Bolero Maxi Truck', 'Eicher Pro 14ft', 'Eicher Pro 17ft'],
    highwayNotes: 'Plain highway up to Dimapur followed by the upgraded NH-29 four-lane hill climb via Chümoukedima and Piphema to Kohima. Avoid overloading past hill axle limits; check Kohima town daytime heavy-vehicle restriction hours.'
  },
  {
    slug: 'guwahati-to-nagaon',
    originCity: 'Guwahati',
    originState: 'Assam',
    destinationCity: 'Nagaon',
    destinationState: 'Assam',
    distanceKm: 124,
    transitHours: '2.5–3.5 hrs',
    highway: 'NH-27 (Central Assam Four-Lane Corridor)',
    startingFareInr: 4500,
    popularCargo: 'Agricultural produce, paddy & jute bales, wholesale FMCG, hardware & fertilizers',
    recommendedVehicles: ['Tata Ace', 'Bolero Maxi Truck', 'Eicher Pro 14ft'],
    highwayNotes: 'Fast four-lane divided highway passing Khanapara, Sonapur, Jagiroad, and Raha toll plaza straight to Nagaon bypass. Supports quick half-day turnaround for FMCG and mandi produce trucks.'
  },
  {
    slug: 'guwahati-to-bongaigaon',
    originCity: 'Guwahati',
    originState: 'Assam',
    destinationCity: 'Bongaigaon',
    destinationState: 'Assam',
    distanceKm: 178,
    transitHours: '3.5–4.5 hrs',
    highway: 'NH-17 & NH-27 (Lower Assam Refinery Corridor)',
    startingFareInr: 6200,
    popularCargo: 'Petrochemical spares, steel fabrication, FMCG cartons & agricultural inputs',
    recommendedVehicles: ['Bolero Maxi Truck', 'Tata 407 LCV', 'Eicher Pro 14ft'],
    highwayNotes: 'Accessible via four-lane NH-27 (North Bank through Rangiya–Pathsala–Barpeta Road) or NH-17 across Jogighopa/Naranarayan Setu. High return-load availability from New Bongaigaon & Dhaligaon refinery industrial zone.'
  },
  {
    slug: 'guwahati-to-barpeta',
    originCity: 'Guwahati',
    originState: 'Assam',
    destinationCity: 'Barpeta',
    destinationState: 'Assam',
    distanceKm: 94,
    transitHours: '2–3 hrs',
    highway: 'NH-27 & SH-2 (Lower Assam Agro Belt)',
    startingFareInr: 3600,
    popularCargo: 'Fresh vegetables, wholesale grains, packaged groceries & building hardware',
    recommendedVehicles: ['Tata Ace', 'Bolero Maxi Truck', 'Tata 407 LCV'],
    highwayNotes: 'Short 2.5-hour agricultural & wholesale market run via Saraighat Bridge, Baihata Chariali, and Pathsala/Howly turnoff. Ideal for morning vegetable mandi and Fancy Bazar grocery dispatches.'
  },
  {
    slug: 'guwahati-to-north-lakhimpur',
    originCity: 'Guwahati',
    originState: 'Assam',
    destinationCity: 'North Lakhimpur',
    destinationState: 'Assam',
    distanceKm: 368,
    transitHours: '8–9.5 hrs',
    highway: 'NH-27 & NH-15 (North Bank Assam Highway)',
    startingFareInr: 13400,
    popularCargo: 'Tea garden supplies, packaged foods, cement, electrical goods & agro produce',
    recommendedVehicles: ['Tata 407 LCV', 'Eicher Pro 14ft', 'Eicher Pro 17ft'],
    highwayNotes: 'Travels via Tezpur, Biswanath Chariali, Gohpur, and Banderdewa/Harmuti along NH-15. Drivers watch for seasonal river-crossing diversions near Dikrong and Subansiri during peak monsoon months.'
  },
  {
    slug: 'guwahati-to-sivasagar',
    originCity: 'Guwahati',
    originState: 'Assam',
    destinationCity: 'Sivasagar',
    destinationState: 'Assam',
    distanceKm: 362,
    transitHours: '7.5–9 hrs',
    highway: 'NH-27 & NH-37 (Upper Assam Oil & Tea Belt)',
    startingFareInr: 12600,
    popularCargo: 'Oilfield equipment, tea factory machinery, TMT steel rods, hardware & FMCG',
    recommendedVehicles: ['Eicher Pro 14ft', 'Eicher Pro 17ft', 'BharatBenz 20ft'],
    highwayNotes: 'Follows NH-27 to Nagaon and NH-37/NH-715 past Kaziranga, Dergaon, and Jorhat bypass directly into Sivasagar and Nazira ONGC industrial belt. Overnight departure ensures smooth morning gate entry.'
  },
  {
    slug: 'guwahati-to-golaghat',
    originCity: 'Guwahati',
    originState: 'Assam',
    destinationCity: 'Golaghat',
    destinationState: 'Assam',
    distanceKm: 292,
    transitHours: '6–7.5 hrs',
    highway: 'NH-27 & NH-715 (Kaziranga–Numaligarh Corridor)',
    startingFareInr: 10200,
    popularCargo: 'Refinery hardware, tea estate inputs, retail cartons & construction materials',
    recommendedVehicles: ['Tata 407 LCV', 'Eicher Pro 14ft', 'Eicher Pro 17ft'],
    highwayNotes: 'Branches south at Numaligarh on NH-715/NH-39 into Golaghat town and Dergaon. Steady industrial demand from Numaligarh Refinery (NRL) expansion contractors and surrounding tea estates.'
  },
  {
    slug: 'guwahati-to-diphu',
    originCity: 'Guwahati',
    originState: 'Assam',
    destinationCity: 'Diphu',
    destinationState: 'Assam',
    distanceKm: 265,
    transitHours: '6–7.5 hrs',
    highway: 'NH-27 & NH-329 (Karbi Anglong Corridor)',
    startingFareInr: 9800,
    popularCargo: 'Ginger & turmeric agro loads, bamboo goods, cement & wholesale groceries',
    recommendedVehicles: ['Bolero Maxi Truck', 'Tata 407 LCV', 'Eicher Pro 14ft'],
    highwayNotes: 'Uses NH-27 to Daboka/Lumding and winds through Karbi Anglong hill highway via Manja to Diphu. Bolero Pickups and 14ft LCVs perform well on forested curves and rural spice-collection points.'
  },
  {
    slug: 'guwahati-to-goalpara',
    originCity: 'Guwahati',
    originState: 'Assam',
    destinationCity: 'Goalpara',
    destinationState: 'Assam',
    distanceKm: 136,
    transitHours: '3–4 hrs',
    highway: 'NH-17 (South Bank Lower Assam Highway)',
    startingFareInr: 4900,
    popularCargo: 'Banana & agro produce, timber, retail FMCG, cement & roofing iron sheets',
    recommendedVehicles: ['Tata Ace', 'Bolero Maxi Truck', 'Eicher Pro 14ft'],
    highwayNotes: 'Smooth South Bank NH-17 run past Mirza (LGBI Airport bypass), Chaygaon, Boko, and Dudhnoi into Goalpara and Daranggiri Asia’s largest banana mandi.'
  },
  {
    slug: 'guwahati-to-dhubri',
    originCity: 'Guwahati',
    originState: 'Assam',
    destinationCity: 'Dhubri',
    destinationState: 'Assam',
    distanceKm: 245,
    transitHours: '5.5–7 hrs',
    highway: 'NH-17 (Western Assam River Port Route)',
    startingFareInr: 8900,
    popularCargo: 'Jute bales, grains, wholesale trade cargo, construction steel & textiles',
    recommendedVehicles: ['Tata 407 LCV', 'Eicher Pro 14ft', 'Eicher Pro 17ft'],
    highwayNotes: 'Continues west along NH-17 via Dudhnoi, Goalpara, and Naranarayan Setu across the Brahmaputra through Bilasipara/Gauripur to Dhubri river terminal and Gauripur wholesale markets.'
  },
  {
    slug: 'guwahati-to-karimganj',
    originCity: 'Guwahati',
    originState: 'Assam',
    destinationCity: 'Karimganj',
    destinationState: 'Assam',
    distanceKm: 332,
    transitHours: '8.5–10.5 hrs',
    highway: 'NH-6 & NH-37 (Barak Valley Border Corridor)',
    startingFareInr: 13600,
    popularCargo: 'Border trade goods, FMCG stock, wholesale grains, cement & hardware supplies',
    recommendedVehicles: ['Bolero Maxi Truck', 'Eicher Pro 14ft', 'Eicher Pro 17ft'],
    highwayNotes: 'Crosses Meghalaya via Jowai and Ratacherra to Malidor, Kalain, and Badarpur Ghat into Karimganj and Sutarkandi border trade hub. Check Barak Valley night convoy movement during heavy monsoon weeks.'
  },
  {
    slug: 'guwahati-to-hailakandi',
    originCity: 'Guwahati',
    originState: 'Assam',
    destinationCity: 'Hailakandi',
    destinationState: 'Assam',
    distanceKm: 344,
    transitHours: '9–11 hrs',
    highway: 'NH-6 & NH-154 (Barak Valley Southern Route)',
    startingFareInr: 14200,
    popularCargo: 'Wholesale groceries, tea estate goods, bamboo & plywood, hardware & cement',
    recommendedVehicles: ['Bolero Maxi Truck', 'Eicher Pro 14ft', 'Eicher Pro 17ft'],
    highwayNotes: 'Proceeds along NH-6 through Meghalaya down to Badarpur/Panchgram and south onto NH-154 into Hailakandi and Lala. Narrower approach bridges favour 14ft–17ft single-axle commercial trucks.'
  },
  {
    slug: 'silchar-to-agartala',
    originCity: 'Silchar',
    originState: 'Assam',
    destinationCity: 'Agartala',
    destinationState: 'Tripura',
    distanceKm: 268,
    transitHours: '7–9 hrs',
    highway: 'NH-37 & NH-8 (Barak–Tripura Trunk Route)',
    startingFareInr: 11400,
    popularCargo: 'Rubber sheets, packaged foods, medicines, hardware & consumer goods',
    recommendedVehicles: ['Tata 407 LCV', 'Eicher Pro 14ft', 'Eicher Pro 17ft'],
    highwayNotes: 'Crucial Barak–Tripura supply link via Karimganj, Churaibari Tripura border gate, Dharmanagar, Kumarghat, and Ambassa. Watch for hill bends across Baramura and Atharomura ranges.'
  },
  {
    slug: 'silchar-to-aizawl',
    originCity: 'Silchar',
    originState: 'Assam',
    destinationCity: 'Aizawl',
    destinationState: 'Mizoram',
    distanceKm: 172,
    transitHours: '5.5–7 hrs',
    highway: 'NH-306 (Silchar–Vairengte–Aizawl Highway)',
    startingFareInr: 8600,
    popularCargo: 'Essential groceries, construction materials, hardware & retail distributor stock',
    recommendedVehicles: ['Bolero Maxi Truck', 'Tata 407 LCV', 'Eicher Pro 14ft'],
    highwayNotes: 'Primary lifeline into Mizoram from Assam rail/road hub Silchar via Dholai, Vairengte checkpost, Kolasib, and Kawnpui. Keep hill brakes inspected and Mizoram Inner Line / goods entry passes handy at Vairengte.'
  },
  {
    slug: 'silchar-to-imphal',
    originCity: 'Silchar',
    originState: 'Assam',
    destinationCity: 'Imphal',
    destinationState: 'Manipur',
    distanceKm: 258,
    transitHours: '8–10 hrs',
    highway: 'NH-37 (Jiribam–Imphal Lifeline Highway)',
    startingFareInr: 12900,
    popularCargo: 'Bulk grains, cement, TMT steel, industrial spares & wholesale FMCG',
    recommendedVehicles: ['Eicher Pro 14ft', 'Eicher Pro 17ft', 'BharatBenz 20ft'],
    highwayNotes: 'Runs east from Silchar through Lakhipur and Jiribam Manipur gate across Barak, Makru, and Irang bridges through Noney to Imphal. Check convoy timing windows at Jiribam before dispatch.'
  },
  {
    slug: 'jorhat-to-dibrugarh',
    originCity: 'Jorhat',
    originState: 'Assam',
    destinationCity: 'Dibrugarh',
    destinationState: 'Assam',
    distanceKm: 138,
    transitHours: '3–4 hrs',
    highway: 'NH-37 (Upper Assam Tea Corridor)',
    startingFareInr: 5200,
    popularCargo: 'Tea chests, oil & gas supplies, plywood, hardware & inter-district FMCG',
    recommendedVehicles: ['Tata Ace', 'Bolero Maxi Truck', 'Eicher Pro 14ft'],
    highwayNotes: 'Direct Upper Assam four-lane link passing Jhanji, Sivasagar bypass, Moranhat, and Lepetkata petrochemical corridor into Dibrugarh. Ideal for quick half-day tea and industrial spares shuttles.'
  },
  {
    slug: 'dimapur-to-imphal',
    originCity: 'Dimapur',
    originState: 'Nagaland',
    destinationCity: 'Imphal',
    destinationState: 'Manipur',
    distanceKm: 208,
    transitHours: '6.5–8.5 hrs',
    highway: 'NH-29 & NH-2 (Kohima–Mao–Imphal Corridor)',
    startingFareInr: 10800,
    popularCargo: 'Railhead transshipment cargo, rice & pulses, steel, medicines & FMCG stock',
    recommendedVehicles: ['Eicher Pro 14ft', 'Eicher Pro 17ft', 'BharatBenz 20ft'],
    highwayNotes: 'Busiest freight feeder connecting Dimapur railway sidings to Manipur through Kohima bypass, Viswema, Mao checkgate, Senapati, and Kangpokpi. Early-morning dispatch clears Kohima hill traffic smoothly.'
  }
];

export const FREIGHT_CALCULATOR_CITIES: CalculatorCityOption[] = [
  { city: 'Guwahati', state: 'Assam', lat: 26.1445, lng: 91.7362 },
  { city: 'Dibrugarh', state: 'Assam', lat: 27.4728, lng: 94.912 },
  { city: 'Jorhat', state: 'Assam', lat: 26.7509, lng: 94.2037 },
  { city: 'Silchar', state: 'Assam', lat: 24.8333, lng: 92.7789, isHillOrBorder: true },
  { city: 'Shillong', state: 'Meghalaya', lat: 25.5788, lng: 91.8933, isHillOrBorder: true },
  { city: 'Dimapur', state: 'Nagaland', lat: 25.9063, lng: 93.7276, isHillOrBorder: true },
  { city: 'Tezpur', state: 'Assam', lat: 26.6528, lng: 92.7926 },
  { city: 'Tinsukia', state: 'Assam', lat: 27.4922, lng: 95.3537 },
  { city: 'Agartala', state: 'Tripura', lat: 23.8315, lng: 91.2868, isHillOrBorder: true },
  { city: 'Imphal', state: 'Manipur', lat: 24.817, lng: 93.9368, isHillOrBorder: true },
  { city: 'Itanagar', state: 'Arunachal Pradesh', lat: 27.0844, lng: 93.6053, isHillOrBorder: true },
  { city: 'Aizawl', state: 'Mizoram', lat: 23.7271, lng: 92.7176, isHillOrBorder: true },
  { city: 'Kohima', state: 'Nagaland', lat: 25.6751, lng: 94.1086, isHillOrBorder: true },
  { city: 'Nagaon', state: 'Assam', lat: 26.348, lng: 92.6838 },
  { city: 'Bongaigaon', state: 'Assam', lat: 26.4767, lng: 90.5581 },
  { city: 'Barpeta', state: 'Assam', lat: 26.3216, lng: 91.0041 },
  { city: 'North Lakhimpur', state: 'Assam', lat: 27.236, lng: 94.1038 },
  { city: 'Sivasagar', state: 'Assam', lat: 26.9826, lng: 94.6425 },
  { city: 'Golaghat', state: 'Assam', lat: 26.5239, lng: 93.9623 },
  { city: 'Diphu', state: 'Assam', lat: 25.845, lng: 93.4316, isHillOrBorder: true },
  { city: 'Goalpara', state: 'Assam', lat: 26.1641, lng: 90.6252 },
  { city: 'Dhubri', state: 'Assam', lat: 26.0187, lng: 89.9856 },
  { city: 'Karimganj', state: 'Assam', lat: 24.8691, lng: 92.3554, isHillOrBorder: true },
  { city: 'Hailakandi', state: 'Assam', lat: 24.6828, lng: 92.5646, isHillOrBorder: true },
  { city: 'Siliguri', state: 'West Bengal', lat: 26.7271, lng: 88.3953 },
  { city: 'Kolkata', state: 'West Bengal', lat: 22.5726, lng: 88.3639 }
];

const HILL_OR_BORDER_CITIES = new Set([
  'Shillong',
  'Silchar',
  'Agartala',
  'Dimapur',
  'Imphal',
  'Aizawl',
  'Kohima',
  'Itanagar',
  'Diphu',
  'Karimganj',
  'Hailakandi'
]);

function roundToNearestHundred(value: number): number {
  return Math.max(500, Math.round(value / 100) * 100);
}

/**
 * Generates a realistic vehicle-wise indicative fare table for any freight corridor
 * based on corridor highway distance, terrain factor, and vehicle per-km rates.
 */
export function buildCorridorVehicleFares(corridor: SeoCorridor): CorridorVehicleFareRow[] {
  const isHillOrBorderRoute =
    HILL_OR_BORDER_CITIES.has(corridor.destinationCity) || HILL_OR_BORDER_CITIES.has(corridor.originCity);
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
      answer: `Indicative commercial truck rates from ${corridor.originCity} to ${corridor.destinationCity} (${corridor.distanceKm} km via ${corridor.highway}) start around ₹${corridor.startingFareInr.toLocaleString('en-IN')} for light commercial vehicles and typically range between ${sampleFareRange}, depending on cargo weight, body type (open, tarpaulin, or closed container), and seasonal demand. On Zuggi, you receive transparent direct transporter quotes with no middleman markup.`
    },
    {
      question: `How long does a commercial truck take from ${corridor.originCity} to ${corridor.destinationCity} and which trucks are best?`,
      answer: `Standard road freight transit from ${corridor.originCity} to ${corridor.destinationCity} takes approximately ${corridor.transitHours} across ${corridor.distanceKm} km on ${corridor.highway}. For popular route cargo such as ${corridor.popularCargo}, shippers most frequently book ${topRecommended} with live GPS tracking from loading to unloading.`
    },
    {
      question: `How do payment, delivery proof, and GST documents work on the ${corridor.originCity}–${corridor.destinationCity} route?`,
      answer: `Every ${corridor.originCity} to ${corridor.destinationCity} booking on Zuggi uses verified driver KYC, live GPS tracking, and instant photo and OTP proof of delivery at the receiver's location — with transparent pricing directly from verified fleet owners and direct bank settlement. ${permitNote} Route note: ${corridor.highwayNotes}`
    }
  ];
}

export interface FreightCalculationResult {
  originCity: string;
  originState: string;
  destinationCity: string;
  destinationState: string;
  distanceKm: number;
  transitHours: string;
  highwayLabel: string;
  matchedCorridorSlug: string | null;
  weightKg: number;
  recommendedVehicle: SeoVehicleCategory;
  utilizationPct: number;
  minFareInr: number;
  maxFareInr: number;
  isMultiTruckNeeded: boolean;
  trucksRequiredCount: number;
  comparisonRows: CorridorVehicleFareRow[];
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const CALCULATOR_LINEUP_IDS = [
  'tata_ace',
  'bolero_pickup',
  'eicher_14ft',
  'eicher_17ft',
  'truck_20ft',
  'container_32ft'
];

export function calculateFreightEstimate(
  originCityName: string,
  destinationCityName: string,
  rawWeightKg: number,
  bodyType: 'open' | 'closed' | 'reefer' = 'open'
): FreightCalculationResult {
  const originOpt =
    FREIGHT_CALCULATOR_CITIES.find((c) => c.city.toLowerCase() === originCityName.toLowerCase()) ||
    FREIGHT_CALCULATOR_CITIES[0];
  const destOpt =
    FREIGHT_CALCULATOR_CITIES.find((c) => c.city.toLowerCase() === destinationCityName.toLowerCase()) ||
    FREIGHT_CALCULATOR_CITIES[1];

  const weightKg = Math.max(50, Math.round(Number.isFinite(rawWeightKg) ? rawWeightKg : 1000));

  // Look for exact or reverse corridor match in SEO_CORRIDORS
  const exactCorridor = SEO_CORRIDORS.find(
    (c) =>
      c.originCity.toLowerCase() === originOpt.city.toLowerCase() &&
      c.destinationCity.toLowerCase() === destOpt.city.toLowerCase()
  );
  const reverseCorridor = !exactCorridor
    ? SEO_CORRIDORS.find(
        (c) =>
          c.originCity.toLowerCase() === destOpt.city.toLowerCase() &&
          c.destinationCity.toLowerCase() === originOpt.city.toLowerCase()
      )
    : undefined;

  const isSameCity = originOpt.city.toLowerCase() === destOpt.city.toLowerCase();
  const isHillOrBorder = Boolean(originOpt.isHillOrBorder || destOpt.isHillOrBorder);

  let distanceKm: number;
  let transitHours: string;
  let highwayLabel: string;

  if (exactCorridor) {
    distanceKm = exactCorridor.distanceKm;
    transitHours = exactCorridor.transitHours;
    highwayLabel = exactCorridor.highway;
  } else if (reverseCorridor) {
    distanceKm = reverseCorridor.distanceKm;
    transitHours = reverseCorridor.transitHours;
    highwayLabel = reverseCorridor.highway;
  } else if (isSameCity) {
    distanceKm = 25;
    transitHours = '1–2 hrs';
    highwayLabel = `${originOpt.city} Intra-City Commercial Ring`;
  } else {
    const straightKm = haversineKm(originOpt.lat, originOpt.lng, destOpt.lat, destOpt.lng);
    const roadWinding = isHillOrBorder ? 1.48 : 1.32;
    distanceKm = Math.max(40, Math.round(straightKm * roadWinding));
    const avgSpeed = isHillOrBorder ? 32 : 42;
    const minHrs = Math.max(1.5, Math.round((distanceKm / (avgSpeed + 5)) * 2) / 2);
    const maxHrs = Math.max(minHrs + 1, Math.round((distanceKm / Math.max(22, avgSpeed - 5)) * 2) / 2);
    transitHours = `${minHrs}–${maxHrs} hrs`;
    highwayLabel =
      originOpt.state === destOpt.state
        ? `${originOpt.state} Commercial State & National Highway`
        : `${originOpt.state}–${destOpt.state} Interstate National Highway`;
  }

  // Pick recommended truck from exact lineup (or reefer if cold chain selected)
  const lineupVehicles = CALCULATOR_LINEUP_IDS.map((id) =>
    SEO_VEHICLE_CATEGORIES.find((v) => v.id === id)
  ).filter((v): v is SeoVehicleCategory => Boolean(v));

  let recommendedVehicle: SeoVehicleCategory;
  if (bodyType === 'reefer') {
    recommendedVehicle =
      SEO_VEHICLE_CATEGORIES.find((v) => v.id === 'reefer_cold_chain') || lineupVehicles[3];
  } else {
    recommendedVehicle =
      lineupVehicles.find((v) => v.capacityKg >= weightKg) || lineupVehicles[lineupVehicles.length - 1];
  }

  const trucksRequiredCount = Math.max(1, Math.ceil(weightKg / recommendedVehicle.capacityKg));
  const isMultiTruckNeeded = trucksRequiredCount > 1;
  const utilizationPct = Math.min(
    100,
    Math.round((weightKg / (recommendedVehicle.capacityKg * trucksRequiredCount)) * 100)
  );

  const terrainFactor = isHillOrBorder ? 1.08 : 0.94;
  const longHaulEfficiency = distanceKm >= 800 ? 0.84 : distanceKm >= 400 ? 0.9 : 1.0;
  const closedContainerMultiplier = bodyType === 'closed' ? 1.06 : 1.0;

  const computeFare = (vehicle: SeoVehicleCategory) => {
    const rawEstimate = Math.max(
      vehicle.minBasePrice,
      distanceKm * vehicle.basePricePerKm * terrainFactor * longHaulEfficiency * closedContainerMultiplier
    );
    return {
      minFareInr: roundToNearestHundred(rawEstimate * 0.93),
      maxFareInr: roundToNearestHundred(rawEstimate * 1.12)
    };
  };

  const primaryFare = computeFare(recommendedVehicle);
  const comparisonSource =
    bodyType === 'reefer' ? [...lineupVehicles, recommendedVehicle] : lineupVehicles;

  const comparisonRows: CorridorVehicleFareRow[] = comparisonSource.map((v) => {
    const fare = computeFare(v);
    return {
      vehicleId: v.id,
      vehicleName: v.name,
      capacityLabel: `${v.capacityTonnes} MT (${v.capacityKg.toLocaleString('en-IN')} kg)`,
      dimensions: v.dimensions,
      minFareInr: fare.minFareInr,
      maxFareInr: fare.maxFareInr,
      isRecommended: v.id === recommendedVehicle.id
    };
  });

  return {
    originCity: originOpt.city,
    originState: originOpt.state,
    destinationCity: destOpt.city,
    destinationState: destOpt.state,
    distanceKm,
    transitHours,
    highwayLabel,
    matchedCorridorSlug: exactCorridor?.slug || reverseCorridor?.slug || null,
    weightKg,
    recommendedVehicle,
    utilizationPct,
    minFareInr: primaryFare.minFareInr * trucksRequiredCount,
    maxFareInr: primaryFare.maxFareInr * trucksRequiredCount,
    isMultiTruckNeeded,
    trucksRequiredCount,
    comparisonRows
  };
}

export const BILTY_MAKER_FAQS: CorridorFaqItem[] = [
  {
    question: 'Is the Zuggi Online Bilty / LR Maker completely free to use without login?',
    answer:
      'Yes. Any transporter, fleet owner, broker, or shipper can generate unlimited Lorry Receipts (LR / Bilty) and print or save them as clean PDF documents immediately without creating an account or paying any subscription fee.'
  },
  {
    question: 'What mandatory fields are included in an Indian GST-compliant Lorry Receipt (Bilty)?',
    answer:
      'The Zuggi Bilty Maker includes Transporter Name, LR Number, Dispatch Date, Commercial Vehicle Number, Origin & Destination Cities, Consignor & Consignee Name and GSTIN, Material Description, Weight, Freight Amount, Payment Basis (To Pay / Paid / TBB), and signature blocks.'
  },
  {
    question: 'How do I save the generated Bilty as a PDF on mobile or desktop?',
    answer:
      'Fill in your consignment fields, review the live document preview, and click "Print / Save PDF Bilty". In the print dialog, choose "Save as PDF" (or select your office printer) to export a clean, single-page A4 Lorry Receipt with no website buttons or clutter.'
  },
  {
    question: 'Can I also book a verified truck for this consignment directly on Zuggi?',
    answer:
      'Yes. Click the booking banner below the Bilty Maker to post your load on Zuggi with direct transporter pricing, live GPS tracking, OTP Proof of Delivery (POD), and direct driver payment on POD.'
  }
];

export const FREIGHT_CALCULATOR_FAQS: CorridorFaqItem[] = [
  {
    question: 'How accurate are the truck freight rates in the Zuggi Freight Calculator?',
    answer:
      'Rates are calculated using real Assam and Northeast India highway distances, terrain factors for hill and border corridors (such as Shillong, Silchar, Imphal, Aizawl, Agartala, and Kohima), and current per-km commercial vehicle benchmarks across Tata Ace, Bolero Pickup, Eicher 14ft/17ft, 20ft trucks, and 32ft containers.'
  },
  {
    question: 'How do I choose the right commercial truck size for my cargo weight?',
    answer:
      'Enter your load weight in kilograms or metric tons. Loads up to 850 kg fit a Tata Ace, up to 1.3 tons fit a Bolero Pickup, up to 4 tons fit an Eicher 14ft, up to 6.5 tons fit an Eicher 17ft, up to 10 tons fit a 20ft Heavy Truck, and up to 15 tons fit a 32ft Container.'
  },
  {
    question: 'Why do hill routes in Northeast India cost slightly more per km than Assam plain highways?',
    answer:
      'Hill and interstate corridors like Guwahati–Shillong, Silchar–Aizawl, Silchar–Imphal, and Dimapur–Imphal involve steep gradients, slower average speeds, higher diesel consumption, and interstate permits, which are factored into the calculator’s indicative range.'
  },
  {
    question: 'Are there any middleman markups when I book the recommended truck on Zuggi?',
    answer:
      'No. Zuggi connects shippers directly with verified truck owners and fleet partners with transparent direct pricing, live GPS tracking, digital LR/GST invoices, and direct driver payment upon OTP-verified POD.'
  }
];

export interface IndianStateGstOption {
  code: string;
  name: string;
}

export const INDIAN_STATE_GST_CODES: IndianStateGstOption[] = [
  { code: '18', name: 'Assam' },
  { code: '17', name: 'Meghalaya' },
  { code: '13', name: 'Nagaland' },
  { code: '14', name: 'Manipur' },
  { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '11', name: 'Sikkim' },
  { code: '19', name: 'West Bengal' },
  { code: '10', name: 'Bihar' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '07', name: 'Delhi' },
  { code: '06', name: 'Haryana' },
  { code: '27', name: 'Maharashtra' },
  { code: '24', name: 'Gujarat' },
  { code: '29', name: 'Karnataka' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '36', name: 'Telangana' }
];

export const GST_INVOICE_FAQS: CorridorFaqItem[] = [
  {
    question: 'What is the difference between RCM and FCM on a Goods Transport Agency (GTA) GST freight invoice?',
    answer:
      'Under RCM (Reverse Charge Mechanism), the transporter issues a freight bill without adding GST to the payable total and the GST-registered consignor or consignee pays 5% GST directly to the government. Under FCM (Forward Charge Mechanism), the GTA charges GST directly on the invoice—either at 5% (without Input Tax Credit) or 12% (with ITC)—as CGST+SGST for intra-state trips or IGST for interstate trips.'
  },
  {
    question: 'Which HSN/SAC code is used for commercial road freight and truck transport in India?',
    answer:
      'SAC code 996511 is the standard GST Services Accounting Code for road transport services of goods including Goods Transport Agency (GTA) freight bills, full truckloads (FTL), and intercity commercial carriage across India.'
  },
  {
    question: 'Can I generate and print a PDF GST freight bill on Zuggi without logging in?',
    answer:
      'Yes. Zuggi’s GST Freight Invoice Generator is 100% free and requires no signup. Fill in your transporter details, Consignor/Consignee GSTIN, LR number, vehicle number, SAC 996511 charges, and select RCM or FCM to instantly preview and download a clean A4 PDF via Print / Save PDF.'
  },
  {
    question: 'Does Zuggi automatically generate GST invoices when I book a truck on the platform?',
    answer:
      'Yes. Every completed commercial booking on Zuggi automatically generates digital LRs, instant photo and OTP proof of delivery, and GST-compliant consignment invoices inside your Shipper Business Dashboard with transparent direct pricing.'
  }
];

