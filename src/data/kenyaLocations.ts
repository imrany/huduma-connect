export type LocationSource = 'self_declared' | 'gps_verified';

export interface KenyaCountyDefinition {
  code: number;
  name: string;
  lat: number;
  lng: number;
  subCounties: readonly string[];
  aliases?: readonly string[];
}

export const KENYA_COUNTIES: readonly KenyaCountyDefinition[] = [
  {
    code: 1,
    name: 'Mombasa',
    lat: -4.0435,
    lng: 39.6682,
    subCounties: ['Changamwe', 'Jomvu', 'Kisauni', 'Nyali', 'Likoni', 'Mvita'],
  },
  {
    code: 2,
    name: 'Kwale',
    lat: -4.1737,
    lng: 39.4521,
    subCounties: ['Msambweni', 'Lunga Lunga', 'Matuga', 'Kinango'],
  },
  {
    code: 3,
    name: 'Kilifi',
    lat: -3.6305,
    lng: 39.8499,
    subCounties: ['Kilifi North', 'Kilifi South', 'Kaloleni', 'Rabai', 'Ganze', 'Malindi', 'Magarini'],
  },
  {
    code: 4,
    name: 'Tana River',
    lat: -1.4998,
    lng: 40.0334,
    subCounties: ['Garsen', 'Galole', 'Bura'],
  },
  {
    code: 5,
    name: 'Lamu',
    lat: -2.2717,
    lng: 40.902,
    subCounties: ['Lamu East', 'Lamu West'],
  },
  {
    code: 6,
    name: 'Taita-Taveta',
    lat: -3.396,
    lng: 38.356,
    aliases: ['Taita Taveta', 'Taita'],
    subCounties: ['Taveta', 'Wundanyi', 'Mwatate', 'Voi'],
  },
  {
    code: 7,
    name: 'Garissa',
    lat: -0.4532,
    lng: 39.646,
    subCounties: ['Garissa Township', 'Balambala', 'Lagdera', 'Dadaab', 'Fafi', 'Ijara'],
  },
  {
    code: 8,
    name: 'Wajir',
    lat: 1.7471,
    lng: 40.0573,
    subCounties: ['Wajir North', 'Wajir East', 'Tarbaj', 'Wajir West', 'Eldas', 'Wajir South'],
  },
  {
    code: 9,
    name: 'Mandera',
    lat: 3.9373,
    lng: 41.8569,
    subCounties: ['Mandera West', 'Banissa', 'Mandera North', 'Mandera South', 'Mandera East', 'Lafey'],
  },
  {
    code: 10,
    name: 'Marsabit',
    lat: 2.3284,
    lng: 37.9899,
    subCounties: ['Moyale', 'North Horr', 'Saku', 'Laisamis'],
  },
  {
    code: 11,
    name: 'Isiolo',
    lat: 0.3546,
    lng: 37.5822,
    subCounties: ['Isiolo North', 'Isiolo South'],
  },
  {
    code: 12,
    name: 'Meru',
    lat: 0.047,
    lng: 37.6498,
    subCounties: [
      'Igembe South',
      'Igembe Central',
      'Igembe North',
      'Tigania West',
      'Tigania East',
      'North Imenti',
      'Buuri',
      'Central Imenti',
      'South Imenti',
    ],
  },
  {
    code: 13,
    name: 'Tharaka-Nithi',
    lat: -0.3072,
    lng: 37.9685,
    aliases: ['Tharaka Nithi', 'Tharaka'],
    subCounties: ['Maara', "Chuka/Igambang'ombe", 'Tharaka'],
  },
  {
    code: 14,
    name: 'Embu',
    lat: -0.5389,
    lng: 37.4596,
    subCounties: ['Manyatta', 'Runyenjes', 'Mbeere South', 'Mbeere North'],
  },
  {
    code: 15,
    name: 'Kitui',
    lat: -1.367,
    lng: 38.0106,
    subCounties: [
      'Mwingi North',
      'Mwingi West',
      'Mwingi Central',
      'Kitui West',
      'Kitui Rural',
      'Kitui Central',
      'Kitui East',
      'Kitui South',
    ],
  },
  {
    code: 16,
    name: 'Machakos',
    lat: -1.5177,
    lng: 37.2634,
    subCounties: ['Masinga', 'Yatta', 'Kangundo', 'Matungulu', 'Kathiani', 'Mavoko', 'Machakos Town', 'Mwala'],
  },
  {
    code: 17,
    name: 'Makueni',
    lat: -1.8041,
    lng: 37.6203,
    subCounties: ['Mbooni', 'Kilome', 'Kaiti', 'Makueni', 'Kibwezi West', 'Kibwezi East'],
  },
  {
    code: 18,
    name: 'Nyandarua',
    lat: -0.2643,
    lng: 36.3788,
    subCounties: ['Kinangop', 'Kipipiri', 'Ol Kalou', 'Ol Jorok', 'Ndaragwa'],
  },
  {
    code: 19,
    name: 'Nyeri',
    lat: -0.4201,
    lng: 36.9476,
    subCounties: ['Tetu', 'Kieni', 'Mathira', 'Othaya', 'Mukurweini', 'Nyeri Town'],
  },
  {
    code: 20,
    name: 'Kirinyaga',
    lat: -0.4989,
    lng: 37.2803,
    subCounties: ['Mwea', 'Gichugu', 'Ndia', 'Kirinyaga Central'],
  },
  {
    code: 21,
    name: "Murang'a",
    lat: -0.721,
    lng: 37.1526,
    aliases: ['Muranga'],
    subCounties: ['Kangema', 'Mathioya', 'Kiharu', 'Kigumo', 'Maragua', 'Kandara', 'Gatanga'],
  },
  {
    code: 22,
    name: 'Kiambu',
    lat: -1.1714,
    lng: 36.8356,
    subCounties: [
      'Gatundu South',
      'Gatundu North',
      'Juja',
      'Thika Town',
      'Ruiru',
      'Githunguri',
      'Kiambu',
      'Kiambaa',
      'Kabete',
      'Kikuyu',
      'Limuru',
      'Lari',
    ],
  },
  {
    code: 23,
    name: 'Turkana',
    lat: 3.1167,
    lng: 35.5997,
    subCounties: ['Turkana North', 'Turkana West', 'Turkana Central', 'Loima', 'Turkana South', 'Turkana East'],
  },
  {
    code: 24,
    name: 'West Pokot',
    lat: 1.2389,
    lng: 35.1119,
    subCounties: ['Kapenguria', 'Sigor', 'Kacheliba', 'Pokot South'],
  },
  {
    code: 25,
    name: 'Samburu',
    lat: 1.0968,
    lng: 36.698,
    subCounties: ['Samburu West', 'Samburu North', 'Samburu East'],
  },
  {
    code: 26,
    name: 'Trans Nzoia',
    lat: 1.0157,
    lng: 35.0062,
    aliases: ['Trans-Nzoia'],
    subCounties: ['Kwanza', 'Endebess', 'Saboti', 'Kiminini', 'Cherangany'],
  },
  {
    code: 27,
    name: 'Uasin Gishu',
    lat: 0.5143,
    lng: 35.2698,
    subCounties: ['Soy', 'Turbo', 'Moiben', 'Ainabkoi', 'Kapseret', 'Kesses'],
  },
  {
    code: 28,
    name: 'Elgeyo-Marakwet',
    lat: 0.6703,
    lng: 35.5084,
    aliases: ['Elgeyo Marakwet', 'Keiyo-Marakwet'],
    subCounties: ['Marakwet East', 'Marakwet West', 'Keiyo North', 'Keiyo South'],
  },
  {
    code: 29,
    name: 'Nandi',
    lat: 0.2039,
    lng: 35.105,
    subCounties: ['Tinderet', 'Aldai', 'Nandi Hills', 'Chesumei', 'Emgwen', 'Mosop'],
  },
  {
    code: 30,
    name: 'Baringo',
    lat: 0.4919,
    lng: 35.743,
    subCounties: ['Tiaty', 'Baringo North', 'Baringo Central', 'Baringo South', 'Mogotio', 'Eldama Ravine'],
  },
  {
    code: 31,
    name: 'Laikipia',
    lat: 0.0167,
    lng: 37.0728,
    subCounties: ['Laikipia West', 'Laikipia East', 'Laikipia North'],
  },
  {
    code: 32,
    name: 'Nakuru',
    lat: -0.3031,
    lng: 36.08,
    subCounties: [
      'Molo',
      'Njoro',
      'Naivasha',
      'Gilgil',
      'Kuresoi South',
      'Kuresoi North',
      'Subukia',
      'Rongai',
      'Bahati',
      'Nakuru Town West',
      'Nakuru Town East',
    ],
  },
  {
    code: 33,
    name: 'Narok',
    lat: -1.0783,
    lng: 35.8601,
    subCounties: ['Kilgoris', 'Emurua Dikirr', 'Narok North', 'Narok East', 'Narok South', 'Narok West'],
  },
  {
    code: 34,
    name: 'Kajiado',
    lat: -1.8524,
    lng: 36.7768,
    subCounties: ['Kajiado North', 'Kajiado Central', 'Kajiado East', 'Kajiado West', 'Kajiado South'],
  },
  {
    code: 35,
    name: 'Kericho',
    lat: -0.3689,
    lng: 35.2863,
    subCounties: ['Kipkelion East', 'Kipkelion West', 'Ainamoi', 'Bureti', 'Belgut', 'Sigowet/Soin'],
  },
  {
    code: 36,
    name: 'Bomet',
    lat: -0.7813,
    lng: 35.3416,
    subCounties: ['Sotik', 'Chepalungu', 'Bomet East', 'Bomet Central', 'Konoin'],
  },
  {
    code: 37,
    name: 'Kakamega',
    lat: 0.2827,
    lng: 34.7519,
    subCounties: [
      'Lugari',
      'Likuyani',
      'Malava',
      'Lurambi',
      'Navakholo',
      'Mumias West',
      'Mumias East',
      'Matungu',
      'Butere',
      'Khwisero',
      'Shinyalu',
      'Ikolomani',
    ],
  },
  {
    code: 38,
    name: 'Vihiga',
    lat: 0.0819,
    lng: 34.7228,
    subCounties: ['Vihiga', 'Sabatia', 'Hamisi', 'Luanda', 'Emuhaya'],
  },
  {
    code: 39,
    name: 'Bungoma',
    lat: 0.5635,
    lng: 34.5606,
    subCounties: [
      'Mt. Elgon',
      'Sirisia',
      'Kabuchai',
      'Bumula',
      'Kanduyi',
      'Webuye East',
      'Webuye West',
      'Kimilili',
      'Tongaren',
    ],
  },
  {
    code: 40,
    name: 'Busia',
    lat: 0.4608,
    lng: 34.1115,
    subCounties: ['Teso North', 'Teso South', 'Nambale', 'Matayos', 'Butula', 'Funyula', 'Budalangi'],
  },
  {
    code: 41,
    name: 'Siaya',
    lat: 0.0612,
    lng: 34.2881,
    subCounties: ['Ugenya', 'Ugunja', 'Alego Usonga', 'Gem', 'Bondo', 'Rarieda'],
  },
  {
    code: 42,
    name: 'Kisumu',
    lat: -0.0917,
    lng: 34.768,
    subCounties: ['Kisumu East', 'Kisumu West', 'Kisumu Central', 'Seme', 'Nyando', 'Muhoroni', 'Nyakach'],
  },
  {
    code: 43,
    name: 'Homa Bay',
    lat: -0.5273,
    lng: 34.4571,
    aliases: ['Homabay', 'Homa-Bay'],
    subCounties: [
      'Kasipul',
      'Kabondo Kasipul',
      'Karachuonyo',
      'Rangwe',
      'Homa Bay Town',
      'Ndhiwa',
      'Suba North',
      'Suba South',
    ],
  },
  {
    code: 44,
    name: 'Migori',
    lat: -1.0634,
    lng: 34.4731,
    subCounties: ['Rongo', 'Awendo', 'Suna East', 'Suna West', 'Uriri', 'Nyatike', 'Kuria West', 'Kuria East'],
  },
  {
    code: 45,
    name: 'Kisii',
    lat: -0.6817,
    lng: 34.7667,
    subCounties: [
      'Bonchari',
      'South Mugirango',
      'Bomachoge Borabu',
      'Bobasi',
      'Bomachoge Chache',
      'Nyaribari Masaba',
      'Nyaribari Chache',
      'Kitutu Chache North',
      'Kitutu Chache South',
    ],
  },
  {
    code: 46,
    name: 'Nyamira',
    lat: -0.5633,
    lng: 34.9358,
    subCounties: ['Kitutu Masaba', 'West Mugirango', 'North Mugirango', 'Borabu'],
  },
  {
    code: 47,
    name: 'Nairobi',
    lat: -1.2921,
    lng: 36.8219,
    aliases: ['Nairobi City', 'Nairobi County'],
    subCounties: [
      'Westlands',
      'Dagoretti North',
      'Dagoretti South',
      "Lang'ata",
      'Kibra',
      'Roysambu',
      'Kasarani',
      'Ruaraka',
      'Embakasi South',
      'Embakasi North',
      'Embakasi Central',
      'Embakasi East',
      'Embakasi West',
      'Makadara',
      'Kamukunji',
      'Starehe',
      'Mathare',
    ],
  },
];

export const KENYA_COUNTIES_ALPHABETICAL: readonly KenyaCountyDefinition[] = [...KENYA_COUNTIES].sort(
  (a, b) => a.name.localeCompare(b.name),
);

function normalizeKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/\bcounty\b/g, '')
    .replace(/\bsub[-\s]?county\b/g, '')
    .replace(/\bconstituency\b/g, '')
    .replace(/\btownship\b/g, 'township')
    .replace(/[-_/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const COUNTY_BY_KEY = new Map<string, KenyaCountyDefinition>();
for (const county of KENYA_COUNTIES) {
  COUNTY_BY_KEY.set(normalizeKey(county.name), county);
  for (const alias of county.aliases || []) {
    COUNTY_BY_KEY.set(normalizeKey(alias), county);
  }
}

export function findKenyanCounty(raw: string | null | undefined): KenyaCountyDefinition | null {
  if (!raw) return null;
  const cleaned = normalizeKey(raw);
  if (!cleaned) return null;
  const direct = COUNTY_BY_KEY.get(cleaned);
  if (direct) return direct;
  for (const county of KENYA_COUNTIES) {
    const countyKey = normalizeKey(county.name);
    if (cleaned.includes(countyKey)) return county;
  }
  return null;
}

export function findKenyanSubCounty(
  county: KenyaCountyDefinition,
  rawSubCounty: string | null | undefined,
): string | null {
  if (!rawSubCounty) return null;
  const target = normalizeKey(rawSubCounty);
  if (!target) return null;

  for (const sub of county.subCounties) {
    if (normalizeKey(sub) === target) return sub;
  }

  // Common informal aliases -> canonical sub-counties
  const SUB_ALIASES: Record<string, string> = {
    kibera: 'Kibra',
    kilimani: 'Dagoretti North',
    kawangware: 'Dagoretti North',
    karen: "Lang'ata",
    langata: "Lang'ata",
    parklands: 'Westlands',
    gigiri: 'Westlands',
    runda: 'Westlands',
    eastleigh: 'Kamukunji',
    cbd: 'Starehe',
    thika: 'Thika Town',
    nakuru: 'Nakuru Town East',
    machakos: 'Machakos Town',
    nyeri: 'Nyeri Town',
    homa: 'Homa Bay Town',
    eldoret: 'Soy',
    kisumu: 'Kisumu Central',
    mombasa: 'Mvita',
    garissa: 'Garissa Township',
    naivasha: 'Naivasha',
    kikuyu: 'Kikuyu',
    ruiru: 'Ruiru',
    juja: 'Juja',
    ngong: 'Kajiado North',
    rongai: 'Kajiado North',
    ongata: 'Kajiado North',
    kitengela: 'Kajiado East',
    athi: 'Mavoko',
    mlolongo: 'Mavoko',
    syokimau: 'Mavoko',
  };
  const aliasMatch = SUB_ALIASES[target];
  if (aliasMatch && county.subCounties.includes(aliasMatch)) {
    return aliasMatch;
  }

  for (const sub of county.subCounties) {
    const subKey = normalizeKey(sub);
    if (subKey.includes(target) || target.includes(subKey)) return sub;
  }
  return null;
}

export function formatKenyanLocation(county: string, subCounty?: string | null): string {
  const cleanCounty = county.trim();
  const cleanSub = (subCounty || '').trim();
  if (!cleanCounty) return cleanSub;
  return cleanSub ? `${cleanSub}, ${cleanCounty}` : cleanCounty;
}

export function parseKenyanLocation(raw: string | null | undefined): {
  county: string;
  subCounty: string;
} {
  const text = (raw || '').trim();
  if (!text) return {county: '', subCounty: ''};

  const parts = text
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length >= 2) {
    const lastAsCounty = findKenyanCounty(parts[parts.length - 1]);
    if (lastAsCounty) {
      const candidateSub = parts.slice(0, -1).join(', ');
      const matchedSub = findKenyanSubCounty(lastAsCounty, candidateSub);
      return {
        county: lastAsCounty.name,
        subCounty: matchedSub || '',
      };
    }
    const firstAsCounty = findKenyanCounty(parts[0]);
    if (firstAsCounty) {
      const candidateSub = parts.slice(1).join(', ');
      const matchedSub = findKenyanSubCounty(firstAsCounty, candidateSub);
      return {
        county: firstAsCounty.name,
        subCounty: matchedSub || '',
      };
    }
  }

  const singleCounty = findKenyanCounty(text);
  if (singleCounty) {
    return {county: singleCounty.name, subCounty: ''};
  }

  return {county: '', subCounty: ''};
}

export type KenyanLocationValidationResult =
  | {
      valid: true;
      county: string;
      subCounty: string;
      formatted: string;
    }
  | {
      valid: false;
      error: string;
    };

export function validateKenyanLocationInput(
  input: {county?: string | null; subCounty?: string | null; location?: string | null},
  options?: {requireSubCounty?: boolean},
): KenyanLocationValidationResult {
  const requireSubCounty = options?.requireSubCounty !== false;
  let countyInput = (input.county || '').trim();
  let subCountyInput = (input.subCounty || '').trim();

  if (!countyInput && input.location) {
    const parsed = parseKenyanLocation(input.location);
    countyInput = parsed.county;
    if (!subCountyInput) subCountyInput = parsed.subCounty;
  }

  const matchedCounty = findKenyanCounty(countyInput);
  if (!matchedCounty) {
    return {
      valid: false,
      error: 'Select a valid Kenyan county from the 47 official counties.',
    };
  }

  let matchedSub = '';
  if (subCountyInput) {
    const sub = findKenyanSubCounty(matchedCounty, subCountyInput);
    if (!sub) {
      return {
        valid: false,
        error: `Select a valid sub-county within ${matchedCounty.name} County.`,
      };
    }
    matchedSub = sub;
  } else if (requireSubCounty) {
    return {
      valid: false,
      error: `Select your sub-county within ${matchedCounty.name} County.`,
    };
  }

  return {
    valid: true,
    county: matchedCounty.name,
    subCounty: matchedSub,
    formatted: formatKenyanLocation(matchedCounty.name, matchedSub),
  };
}

export function isCoordinatesInKenya(lat: number, lng: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return lat >= -4.85 && lat <= 5.2 && lng >= 33.85 && lng <= 41.95;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function findNearestKenyanCounty(lat: number, lng: number): KenyaCountyDefinition {
  let best = KENYA_COUNTIES[0]!;
  let bestDist = Infinity;
  for (const county of KENYA_COUNTIES) {
    const d = haversineKm(lat, lng, county.lat, county.lng);
    if (d < bestDist) {
      bestDist = d;
      best = county;
    }
  }
  return best;
}

export function matchNominatimAddressToKenya(address: Record<string, unknown> | undefined): {
  county: KenyaCountyDefinition | null;
  subCounty: string;
} {
  if (!address) return {county: null, subCounty: ''};
  const countyCandidates = [
    address.county,
    address.state,
    address.region,
    address.state_district,
    address.city,
  ]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0);

  let matchedCounty: KenyaCountyDefinition | null = null;
  for (const candidate of countyCandidates) {
    const found = findKenyanCounty(candidate);
    if (found) {
      matchedCounty = found;
      break;
    }
  }

  if (!matchedCounty) return {county: null, subCounty: ''};

  const subCandidates = [
    address.suburb,
    address.city_district,
    address.borough,
    address.municipality,
    address.town,
    address.village,
    address.neighbourhood,
    address.county,
    address.state_district,
  ].filter((v): v is string => typeof v === 'string' && v.trim().length > 0);

  for (const candidate of subCandidates) {
    const sub = findKenyanSubCounty(matchedCounty, candidate);
    if (sub) {
      return {county: matchedCounty, subCounty: sub};
    }
  }

  return {county: matchedCounty, subCounty: ''};
}
