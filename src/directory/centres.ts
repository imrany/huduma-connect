export interface HudumaCentrePreset {
  id: string;
  name: string;
  county: string;
  location: string;
  hours: string;
  lat: number;
  lng: number;
}

export interface NearestCentreMatch {
  centre: HudumaCentrePreset;
  distanceKm: number;
}

export const HUDUMA_CENTRE_PRESETS: readonly HudumaCentrePreset[] = [
  {
    id: 'nairobi-gpo',
    name: 'Huduma Centre Nairobi (GPO)',
    county: 'Nairobi',
    location: 'GPO Building, Kenyatta Avenue, Nairobi CBD',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    lat: -1.28606,
    lng: 36.81905,
  },
  {
    id: 'nairobi-makadara',
    name: 'Huduma Centre Makadara',
    county: 'Nairobi',
    location: 'Jogoo Road, Makadara, Nairobi',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    lat: -1.29433,
    lng: 36.86181,
  },
  {
    id: 'nairobi-kibra',
    name: 'Huduma Centre Kibra',
    county: 'Nairobi',
    location: 'Kibera Drive, Deputy County Commissioner’s Compound',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    lat: -1.30651,
    lng: 36.78804,
  },
  {
    id: 'nairobi-eastleigh',
    name: 'Huduma Centre Eastleigh',
    county: 'Nairobi',
    location: 'Second Avenue, Eastleigh, Nairobi',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    lat: -1.2667,
    lng: 36.85,
  },
  {
    id: 'nairobi-city-square',
    name: 'Huduma Centre City Square',
    county: 'Nairobi',
    location: 'Haile Selassie Avenue, Nairobi',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    lat: -1.29098,
    lng: 36.82517,
  },
  {
    id: 'mombasa',
    name: 'Huduma Centre Mombasa',
    county: 'Mombasa',
    location: 'GPO Building, Digo Road, Mombasa',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    lat: -4.0547,
    lng: 39.6636,
  },
  {
    id: 'kisumu',
    name: 'Huduma Centre Kisumu',
    county: 'Kisumu',
    location: 'Prosperity House (Former Provincial HQ), Kisumu',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    lat: -0.1022,
    lng: 34.7617,
  },
  {
    id: 'nakuru',
    name: 'Huduma Centre Nakuru',
    county: 'Nakuru',
    location: 'GPO Building, Kenyatta Avenue, Nakuru',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    lat: -0.3072,
    lng: 36.0723,
  },
  {
    id: 'eldoret',
    name: 'Huduma Centre Eldoret',
    county: 'Uasin Gishu',
    location: 'GPO Building, Uganda Road, Eldoret',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    lat: 0.5204,
    lng: 35.27,
  },
  {
    id: 'kakamega',
    name: 'Huduma Centre Kakamega',
    county: 'Kakamega',
    location: 'Former Provincial HQ, Kakamega',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    lat: 0.2842,
    lng: 34.7523,
  },
  {
    id: 'meru',
    name: 'Huduma Centre Meru',
    county: 'Meru',
    location: 'GPO Building, Moi Avenue, Meru',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    lat: 0.0463,
    lng: 37.6559,
  },
  {
    id: 'nyeri',
    name: 'Huduma Centre Nyeri',
    county: 'Nyeri',
    location: 'GPO Building, Kenyatta Road, Nyeri',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    lat: -0.4201,
    lng: 36.9476,
  },
  {
    id: 'machakos',
    name: 'Huduma Centre Machakos',
    county: 'Machakos',
    location: 'Mwatu wa Ngoma Road, Machakos',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    lat: -1.5167,
    lng: 37.2667,
  },
  {
    id: 'embu',
    name: 'Huduma Centre Embu',
    county: 'Embu',
    location: 'Former Provincial HQ, Embu',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    lat: -0.5333,
    lng: 37.45,
  },
  {
    id: 'kisii',
    name: 'Huduma Centre Kisii',
    county: 'Kisii',
    location: 'GPO Building, Kisii Town',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    lat: -0.6698,
    lng: 34.7675,
  },
  {
    id: 'thika',
    name: 'Huduma Centre Thika',
    county: 'Kiambu',
    location: 'Kenyatta Highway, Thika',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    lat: -1.05,
    lng: 37.0833,
  },
  {
    id: 'garissa',
    name: 'Huduma Centre Garissa',
    county: 'Garissa',
    location: 'Former Provincial HQ, Garissa',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    lat: -0.4569,
    lng: 39.6583,
  },
  {
    id: 'bungoma',
    name: 'Huduma Centre Bungoma',
    county: 'Bungoma',
    location: 'Moi Avenue, Bungoma',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    lat: 0.5666,
    lng: 34.5666,
  },
  {
    id: 'kericho',
    name: 'Huduma Centre Kericho',
    county: 'Kericho',
    location: 'GPO Building, Moi Highway, Kericho',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    lat: -0.3666,
    lng: 35.2819,
  },
  {
    id: 'kitale',
    name: 'Huduma Centre Kitale',
    county: 'Trans Nzoia',
    location: 'Kenyatta Street, Kitale',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    lat: 1.0167,
    lng: 35.0,
  },
];

export function findCentrePresetById(id: string | undefined): HudumaCentrePreset | undefined {
  if (!id) return undefined;
  return HUDUMA_CENTRE_PRESETS.find((c) => c.id === id);
}

const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Computes approximate straight-line (Haversine) distance in kilometers between two coordinates.
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export function formatDistanceKm(km: number): string {
  if (km < 1) {
    return `${Math.max(0.1, Math.round(km * 10) / 10).toFixed(1)} km`;
  }
  if (km < 10) {
    return `${km.toFixed(1)} km`;
  }
  return `${Math.round(km)} km`;
}

export function findNearestCentres(
  lat: number,
  lng: number,
  limit = 3,
): NearestCentreMatch[] {
  return HUDUMA_CENTRE_PRESETS.map((centre) => ({
    centre,
    distanceKm: haversineDistanceKm(lat, lng, centre.lat, centre.lng),
  }))
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, limit);
}
