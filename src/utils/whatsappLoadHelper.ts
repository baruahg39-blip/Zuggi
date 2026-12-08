import { GoodsCategory, LoadItem, VehicleCategoryType } from '../types';
import { HUBS_LOCATIONS, VEHICLE_CATEGORIES } from '../data/mockData';

export const CUSTOMER_WHATSAPP_TEMPLATE = `*Zuggi Freight — Load Inquiry*
Customer Name: 
Customer Phone: 
Pickup Location: 
Drop Location: 
Material: 
Weight (Tons): 
Vehicle Type: 
Freight Offer (₹): 
Payment Terms: 80% Advance / 20% on POD`;

export interface ParsedWhatsAppLoad {
  customerName: string;
  customerPhone: string;
  pickupCity: string;
  pickupAddress: string;
  dropCity: string;
  dropAddress: string;
  material: string;
  goodsCategory: GoodsCategory;
  weightTons: string;
  vehicleCategory: VehicleCategoryType;
  freightRateInr: string;
  paymentTerms: string;
  matchedFields: string[];
}

const KNOWN_CITIES: Array<{ city: string; state: string; lat: number; lng: number; pincode: string }> = [
  ...HUBS_LOCATIONS.map((h) => ({
    city: h.city,
    state: h.state,
    lat: h.lat,
    lng: h.lng,
    pincode: h.pincode
  })),
  { city: 'Tinsukia', state: 'Assam', lat: 27.4922, lng: 95.3468, pincode: '786125' },
  { city: 'Nagaon', state: 'Assam', lat: 26.3480, lng: 92.6838, pincode: '782001' },
  { city: 'Bongaigaon', state: 'Assam', lat: 26.4767, lng: 90.5582, pincode: '783380' },
  { city: 'Sivasagar', state: 'Assam', lat: 26.9826, lng: 94.6425, pincode: '785640' },
  { city: 'Sibsagar', state: 'Assam', lat: 26.9826, lng: 94.6425, pincode: '785640' },
  { city: 'Goalpara', state: 'Assam', lat: 26.1783, lng: 90.6258, pincode: '783101' },
  { city: 'Barpeta', state: 'Assam', lat: 26.3229, lng: 91.0063, pincode: '781301' },
  { city: 'Karimganj', state: 'Assam', lat: 24.8696, lng: 92.3554, pincode: '788710' },
  { city: 'Lakhimpur', state: 'Assam', lat: 27.2360, lng: 94.1038, pincode: '787001' },
  { city: 'Golaghat', state: 'Assam', lat: 26.5239, lng: 93.9623, pincode: '785621' },
  { city: 'Imphal', state: 'Manipur', lat: 24.8170, lng: 93.9368, pincode: '795001' },
  { city: 'Aizawl', state: 'Mizoram', lat: 23.7271, lng: 92.7176, pincode: '796001' },
  { city: 'Itanagar', state: 'Arunachal Pradesh', lat: 27.0844, lng: 93.6053, pincode: '791111' },
  { city: 'Siliguri', state: 'West Bengal', lat: 26.7271, lng: 88.3953, pincode: '734001' },
  { city: 'Kolkata', state: 'West Bengal', lat: 22.5726, lng: 88.3639, pincode: '700001' },
  { city: 'Patna', state: 'Bihar', lat: 25.5941, lng: 85.1376, pincode: '800001' },
  { city: 'Delhi', state: 'Delhi', lat: 28.6139, lng: 77.2090, pincode: '110001' },
  { city: 'Mumbai', state: 'Maharashtra', lat: 19.0760, lng: 72.8777, pincode: '400001' }
];

export function normalizeIndianPhone10(raw: string): string {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) {
    digits = digits.slice(2);
  }
  if (digits.length > 10 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (digits.length > 10) {
    digits = digits.slice(-10);
  }
  return /^[6-9]\d{9}$/.test(digits) ? digits : '';
}

export function resolveHubCoordinates(cityOrAddress: string): {
  city: string;
  state: string;
  pincode: string;
  lat: number;
  lng: number;
} {
  const lower = String(cityOrAddress || '').toLowerCase();
  const matched = KNOWN_CITIES.find((c) => lower.includes(c.city.toLowerCase()));
  if (matched) {
    return matched;
  }
  const firstSegment = String(cityOrAddress || '').split(',')[0].trim();
  return {
    city: firstSegment || 'Guwahati',
    state: 'Assam',
    pincode: '781001',
    lat: 26.1445,
    lng: 91.7362
  };
}

export function estimateCorridorDistanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  const straightKm = 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  // Apply realistic Northeast highway road-curvature factor (1.28x)
  const roadKm = Math.round(straightKm * 1.28);
  return roadKm > 15 ? roadKm : 120;
}

export function inferVehicleCategory(rawText: string): VehicleCategoryType | null {
  const text = String(rawText || '').toLowerCase();
  if (!text.trim()) return null;
  if (/(reefer|cold\s*chain|refrig|frozen|chiller)/.test(text)) return 'reefer_cold_chain';
  if (/(40\s*ft|40ft|trailer|flatbed)/.test(text)) return 'trailer_40ft';
  if (/(32\s*ft|32ft|mxl|sxl|multi[\s-]*axle|container)/.test(text)) return 'container_32ft';
  if (/(20\s*ft|20ft|22\s*ft|22ft|24\s*ft|24ft|10\s*wheel|10\s*chakka|12\s*wheel|taurus|bharat\s*benz|heavy\s*truck)/.test(text)) {
    return 'truck_20ft';
  }
  if (/(17\s*ft|17ft|19\s*ft|19ft|eicher\s*17|6\s*wheel|6\s*chakka)/.test(text)) return 'eicher_17ft';
  if (/(14\s*ft|14ft|eicher\s*14|eicher)/.test(text)) return 'eicher_14ft';
  if (/(407|lcv|tata\s*407)/.test(text)) return 'tata_407';
  if (/(dost|bada\s*dost|ashok\s*leyland)/.test(text)) return 'ashok_leyland_dost';
  if (/(bolero|pickup|pick\s*up|maxi\s*truck|yodha|intra)/.test(text)) return 'bolero_pickup';
  if (/(tata\s*ace|chota\s*hathi|ace\s*gold|supro|jeeto)/.test(text)) return 'tata_ace';
  if (/(3[\s-]*wheel|three[\s-]*wheel|ape|auto\s*cargo|e[\s-]*rickshaw)/.test(text)) return 'three_wheeler';
  return null;
}

export function inferGoodsCategory(material: string): GoodsCategory {
  const m = String(material || '').toLowerCase();
  if (/(tea|ctc|orthodox|leaf)/.test(m)) return 'tea_packaged_bulk';
  if (/(cement|sand|brick|steel|iron|rod|tmt|marble|tile|stone|construction|plywood|pipe)/.test(m)) {
    return 'building_materials_cement';
  }
  if (/(rice|wheat|potato|onion|ginger|turmeric|spice|fruit|veg|agri|grain|fertilizer|mustard|betel|areca|supari)/.test(m)) {
    return 'agricultural_produce';
  }
  if (/(fmcg|grocery|biscuit|oil|flour|atta|sugar|beverage|water|snack|ration)/.test(m)) {
    return 'fmcg_groceries';
  }
  if (/(timber|bamboo|wood|log)/.test(m)) return 'timber_bamboo';
  if (/(machine|hardware|spare|generator|motor|transformer|industrial|electrical)/.test(m)) {
    return 'hardware_machinery';
  }
  if (/(pharma|medicine|medical|vaccine|surgical)/.test(m)) return 'pharmaceuticals';
  if (/(parcel|courier|ecom|e-com|carton|amazon|flipkart)/.test(m)) return 'ecommerce_parcels';
  if (/(textile|garment|cloth|fabric|saree|apparel)/.test(m)) return 'textiles_garments';
  if (/(chemical|lubricant|paint|resin|oil\s*drum)/.test(m)) return 'petroleum_chemicals_safe';
  if (/(household|furniture|shifting|home|sofa|almirah)/.test(m)) return 'household_shifting';
  return 'general_freight';
}

function cleanValue(raw: string): string {
  return raw.replace(/^\*+|\*+$/g, '').trim();
}

function parseNumericAmount(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const kMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*k\b/i);
  if (kMatch) {
    const val = Math.round(parseFloat(kMatch[1]) * 1000);
    return Number.isFinite(val) && val > 0 ? String(val) : '';
  }
  const numMatch = trimmed.replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
  if (numMatch) {
    const val = Math.round(parseFloat(numMatch[1]));
    return Number.isFinite(val) && val > 0 ? String(val) : '';
  }
  return '';
}

function parseWeightToTons(raw: string): string {
  const lower = String(raw || '').toLowerCase().replace(/,/g, '');
  const kgMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:kg|kgs|kilogram)/);
  if (kgMatch) {
    const tons = parseFloat(kgMatch[1]) / 1000;
    return Number.isFinite(tons) && tons > 0 ? String(Math.round(tons * 100) / 100) : '';
  }
  const quintalMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:qtl|quintal)/);
  if (quintalMatch) {
    const tons = parseFloat(quintalMatch[1]) / 10;
    return Number.isFinite(tons) && tons > 0 ? String(Math.round(tons * 100) / 100) : '';
  }
  const tonMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:mt|m\.t\.|tonnes?|tons?|t\b)?/);
  if (tonMatch) {
    const tons = parseFloat(tonMatch[1]);
    return Number.isFinite(tons) && tons > 0 ? String(Math.round(tons * 100) / 100) : '';
  }
  return '';
}

function splitCityAndAddress(locationText: string): { city: string; address: string } {
  const cleaned = cleanValue(locationText);
  if (!cleaned) return { city: '', address: '' };
  const matchedCity = KNOWN_CITIES.find((c) => cleaned.toLowerCase().includes(c.city.toLowerCase()));
  if (matchedCity) {
    return {
      city: matchedCity.city,
      address: cleaned
    };
  }
  const parts = cleaned.split(',').map((p) => p.trim()).filter(Boolean);
  return {
    city: parts[0] || cleaned,
    address: cleaned
  };
}

/**
 * Parses either structured WhatsApp key-value templates OR free-form WhatsApp customer messages
 * into editable load + customer form fields.
 */
export function parseWhatsAppLoadMessage(rawText: string): ParsedWhatsAppLoad {
  const text = String(rawText || '').trim();
  const matchedFields: string[] = [];

  let customerName = '';
  let customerPhone = '';
  let pickupRaw = '';
  let dropRaw = '';
  let material = '';
  let weightTons = '';
  let vehicleCategory: VehicleCategoryType | null = null;
  let freightRateInr = '';
  let paymentTerms = '';

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Pass 1: Key-value line parsing (handles "Key: Value", "*Key*: Value", "Key - Value")
  for (const line of lines) {
    const kvMatch = line.match(/^[\s*•\-–]*([a-zA-Z\s/()₹]+?)\s*[:=\-–]\s*(.+)$/);
    if (!kvMatch) continue;
    const key = kvMatch[1].replace(/\*/g, '').trim().toLowerCase();
    const val = cleanValue(kvMatch[2]);
    if (!val) continue;

    if (/^(customer\s*name|shipper\s*name|party\s*name|consignor|name|sender)$/.test(key)) {
      customerName = val;
    } else if (/^(customer\s*phone|phone|mobile|contact|mob|whatsapp|number|phone\s*no|contact\s*no)$/.test(key)) {
      const p10 = normalizeIndianPhone10(val);
      if (p10) customerPhone = p10;
    } else if (/^(pickup|pickup\s*location|pickup\s*city|from|origin|loading|loading\s*point|source)$/.test(key)) {
      pickupRaw = val;
    } else if (/^(drop|drop\s*location|drop\s*city|delivery|delivery\s*location|to|destination|unloading|unloading\s*point)$/.test(key)) {
      dropRaw = val;
    } else if (/^(route|corridor)$/.test(key)) {
      const routeSplit = val.split(/\s*(?:->|→|=>|\bto\b|-)\s*/i);
      if (routeSplit.length >= 2) {
        if (!pickupRaw) pickupRaw = routeSplit[0].trim();
        if (!dropRaw) dropRaw = routeSplit[1].trim();
      }
    } else if (/^(material|goods|cargo|item|commodity|product|load\s*material)$/.test(key)) {
      material = val;
    } else if (/^(weight|weight\s*\(?tons?\)?|tonnage|qty|quantity|load\s*weight)$/.test(key)) {
      const parsedW = parseWeightToTons(val);
      if (parsedW) weightTons = parsedW;
    } else if (/^(vehicle|vehicle\s*type|truck|truck\s*type|gaadi|gadi|body\s*type)$/.test(key)) {
      vehicleCategory = inferVehicleCategory(val) || vehicleCategory;
    } else if (/^(freight|freight\s*offer|freight\s*offer\s*\(₹\)|rate|price|budget|offer|amount|fare|bhada)$/.test(key)) {
      const amt = parseNumericAmount(val);
      if (amt) freightRateInr = amt;
    } else if (/^(payment|payment\s*terms|terms|advance|settlement)$/.test(key)) {
      paymentTerms = val;
    }
  }

  // Pass 2: Natural-language fallbacks for any missing fields
  if (!customerPhone) {
    const phoneMatch = text.match(/(?:\+?91[\s-]?)?([6-9]\d{4}[\s-]?\d{5}|[6-9]\d{9})\b/);
    if (phoneMatch) {
      const p10 = normalizeIndianPhone10(phoneMatch[0]);
      if (p10) customerPhone = p10;
    }
  }

  if (!pickupRaw || !dropRaw) {
    // Match patterns like "from Guwahati to Silchar" or "Guwahati -> Dibrugarh" or "Guwahati to Jorhat"
    const routeMatch =
      text.match(/\bfrom\s+([A-Za-z][A-Za-z\s]{1,28}?)\s+(?:to|->|→)\s+([A-Za-z][A-Za-z\s]{1,28}?)(?:[,.\n|]|$|\b(?:material|weight|ton|mt|kg|truck|vehicle|rate|rs|₹|contact|phone)\b)/i) ||
      text.match(/([A-Za-z][A-Za-z\s]{1,24}?)\s*(?:->|→|=>)\s*([A-Za-z][A-Za-z\s]{1,24}?)(?:[,.\n|]|$)/i);
    if (routeMatch) {
      if (!pickupRaw) pickupRaw = routeMatch[1].trim();
      if (!dropRaw) dropRaw = routeMatch[2].trim();
    } else {
      // Detect order of known Northeast/India cities appearing in text
      const foundCities: Array<{ city: string; idx: number }> = [];
      const lower = text.toLowerCase();
      for (const c of KNOWN_CITIES) {
        const re = new RegExp(`\\b${c.city.toLowerCase()}\\b`);
        const m = re.exec(lower);
        if (m && !foundCities.some((f) => f.city === c.city)) {
          foundCities.push({ city: c.city, idx: m.index });
        }
      }
      foundCities.sort((a, b) => a.idx - b.idx);
      if (foundCities.length >= 2) {
        if (!pickupRaw) pickupRaw = foundCities[0].city;
        if (!dropRaw) dropRaw = foundCities[1].city;
      } else if (foundCities.length === 1 && !pickupRaw) {
        pickupRaw = foundCities[0].city;
      }
    }
  }

  if (!weightTons) {
    const wtMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:metric\s*tons?|tonnes?|tons?|mt\b|m\.t\.|kgs?\b|kilograms?|quintals?|qtl\b)/i);
    if (wtMatch) {
      weightTons = parseWeightToTons(wtMatch[0]);
    }
  }

  if (!vehicleCategory) {
    vehicleCategory = inferVehicleCategory(text);
  }

  if (!freightRateInr) {
    const rateMatch =
      text.match(/(?:₹|rs\.?|inr|rate|freight|budget|offer|price|bhada)\s*[:=\-]?\s*(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?\s*k?)/i) ||
      text.match(/\b(\d+(?:\.\d+)?)\s*k\b/i);
    if (rateMatch) {
      const candidate = parseNumericAmount(rateMatch[1]);
      // Avoid confusing a 10-digit phone number with freight rate
      if (candidate && Number(candidate) >= 300 && Number(candidate) <= 5000000) {
        freightRateInr = candidate;
      }
    }
  }

  if (!material) {
    const materialKeywords = [
      'tea bags', 'tea crates', 'tea', 'cement', 'iron rods', 'steel', 'tmt bars', 'plywood',
      'rice', 'potato', 'ginger', 'spices', 'grocery', 'fmcg', 'timber', 'bamboo',
      'machinery', 'hardware', 'pipes', 'medicines', 'pharma', 'furniture', 'parcels', 'cartons',
      'fertilizer', 'bricks', 'sand', 'marble', 'tiles', 'textiles', 'garments', 'sugar', 'atta', 'flour'
    ];
    const lower = text.toLowerCase();
    const hit = materialKeywords.find((kw) => new RegExp(`\\b${kw}\\b`, 'i').test(lower));
    if (hit) {
      material = hit.replace(/\b\w/g, (ch) => ch.toUpperCase());
    }
  }

  if (!customerName) {
    const contactNameMatch = text.match(/(?:contact|call|name|party|shipper)\s*[:\-]?\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})/);
    if (contactNameMatch) {
      customerName = contactNameMatch[1].trim();
    }
  }

  const pickup = splitCityAndAddress(pickupRaw);
  const drop = splitCityAndAddress(dropRaw);

  if (customerName) matchedFields.push('Customer Name');
  if (customerPhone) matchedFields.push('Phone');
  if (pickup.city) matchedFields.push('Pickup');
  if (drop.city) matchedFields.push('Drop');
  if (material) matchedFields.push('Material');
  if (weightTons) matchedFields.push('Weight');
  if (vehicleCategory) matchedFields.push('Vehicle');
  if (freightRateInr) matchedFields.push('Freight Rate');
  if (paymentTerms) matchedFields.push('Payment Terms');

  return {
    customerName,
    customerPhone,
    pickupCity: pickup.city,
    pickupAddress: pickup.address,
    dropCity: drop.city,
    dropAddress: drop.address,
    material,
    goodsCategory: inferGoodsCategory(material || text),
    weightTons,
    vehicleCategory: vehicleCategory || 'eicher_17ft',
    freightRateInr,
    paymentTerms: paymentTerms || '80% Advance / 20% on POD',
    matchedFields
  };
}

/**
 * Formats a clean load summary for transporter WhatsApp groups.
 * Strictly omits customer's personal phone number to protect privacy and prevent leakage.
 */
export function buildTransporterWhatsAppShareText(load: LoadItem): string {
  const vehicleObj = VEHICLE_CATEGORIES.find((v) => v.id === load.requiredVehicleCategory);
  const truckLabel = vehicleObj?.name || load.requiredVehicleCategory.replace(/_/g, ' ').toUpperCase();
  const weightTons = load.weightKg ? Math.round((load.weightKg / 1000) * 100) / 100 : 0;
  const weightDisplay = weightTons >= 1 ? `${weightTons} Tons (${load.weightKg.toLocaleString('en-IN')} kg)` : `${load.weightKg.toLocaleString('en-IN')} kg`;
  const rateDisplay =
    load.targetBudgetInr && load.targetBudgetInr > 0
      ? `₹${Number(load.targetBudgetInr).toLocaleString('en-IN')}`
      : 'Open for Bids';
  const routePickup = load.pickup?.city || load.pickup?.address || 'Pickup';
  const routeDrop = load.delivery?.city || load.delivery?.address || 'Drop';
  const shortId = load.id.toUpperCase();

  const lines = [
    `*NEW VERIFIED LOAD — ZUGGI FREIGHT*`,
    ``,
    `*Load ID:* ${shortId}`,
    `*Route:* ${routePickup} → ${routeDrop}`,
    `*Material:* ${load.goodsDescription || 'Commercial Goods'}`,
    `*Weight:* ${weightDisplay}`,
    `*Truck Type:* ${truckLabel}`,
    `*Freight Rate:* ${rateDisplay}`
  ];

  if (load.paymentTerms) {
    lines.push(`*Payment Terms:* ${load.paymentTerms}`);
  }

  lines.push(
    ``,
    `Place your bid / book instantly on Zuggi Partner Portal:`,
    `https://zuggi.in/partner`
  );

  return lines.join('\n');
}

export function buildTransporterWhatsAppShareUrl(load: LoadItem): string {
  const text = buildTransporterWhatsAppShareText(load);
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
