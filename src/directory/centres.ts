export interface HudumaCentrePreset {
  id: string;
  name: string;
  county: string;
  location: string;
  hours: string;
}

export const HUDUMA_CENTRE_PRESETS: readonly HudumaCentrePreset[] = [
  {
    id: 'nairobi-gpo',
    name: 'Huduma Centre Nairobi (GPO)',
    county: 'Nairobi',
    location: 'GPO Building, Kenyatta Avenue, Nairobi CBD',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
  },
  {
    id: 'nairobi-makadara',
    name: 'Huduma Centre Makadara',
    county: 'Nairobi',
    location: 'Jogoo Road, Makadara, Nairobi',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
  },
  {
    id: 'nairobi-kibra',
    name: 'Huduma Centre Kibra',
    county: 'Nairobi',
    location: 'Kibera Drive, Deputy County Commissioner’s Compound',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
  },
  {
    id: 'nairobi-eastleigh',
    name: 'Huduma Centre Eastleigh',
    county: 'Nairobi',
    location: 'Second Avenue, Eastleigh, Nairobi',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
  },
  {
    id: 'nairobi-city-square',
    name: 'Huduma Centre City Square',
    county: 'Nairobi',
    location: 'Haile Selassie Avenue, Nairobi',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
  },
  {
    id: 'mombasa',
    name: 'Huduma Centre Mombasa',
    county: 'Mombasa',
    location: 'GPO Building, Digo Road, Mombasa',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
  },
  {
    id: 'kisumu',
    name: 'Huduma Centre Kisumu',
    county: 'Kisumu',
    location: 'Prosperity House (Former Provincial HQ), Kisumu',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
  },
  {
    id: 'nakuru',
    name: 'Huduma Centre Nakuru',
    county: 'Nakuru',
    location: 'GPO Building, Kenyatta Avenue, Nakuru',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
  },
  {
    id: 'eldoret',
    name: 'Huduma Centre Eldoret',
    county: 'Uasin Gishu',
    location: 'GPO Building, Uganda Road, Eldoret',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
  },
  {
    id: 'kakamega',
    name: 'Huduma Centre Kakamega',
    county: 'Kakamega',
    location: 'Former Provincial HQ, Kakamega',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
  },
  {
    id: 'meru',
    name: 'Huduma Centre Meru',
    county: 'Meru',
    location: 'GPO Building, Moi Avenue, Meru',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
  },
  {
    id: 'nyeri',
    name: 'Huduma Centre Nyeri',
    county: 'Nyeri',
    location: 'GPO Building, Kenyatta Road, Nyeri',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
  },
  {
    id: 'machakos',
    name: 'Huduma Centre Machakos',
    county: 'Machakos',
    location: 'Mwatu wa Ngoma Road, Machakos',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
  },
  {
    id: 'embu',
    name: 'Huduma Centre Embu',
    county: 'Embu',
    location: 'Former Provincial HQ, Embu',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
  },
  {
    id: 'kisii',
    name: 'Huduma Centre Kisii',
    county: 'Kisii',
    location: 'GPO Building, Kisii Town',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
  },
  {
    id: 'thika',
    name: 'Huduma Centre Thika',
    county: 'Kiambu',
    location: 'Kenyatta Highway, Thika',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
  },
  {
    id: 'garissa',
    name: 'Huduma Centre Garissa',
    county: 'Garissa',
    location: 'Former Provincial HQ, Garissa',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
  },
  {
    id: 'bungoma',
    name: 'Huduma Centre Bungoma',
    county: 'Bungoma',
    location: 'Moi Avenue, Bungoma',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
  },
  {
    id: 'kericho',
    name: 'Huduma Centre Kericho',
    county: 'Kericho',
    location: 'GPO Building, Moi Highway, Kericho',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
  },
  {
    id: 'kitale',
    name: 'Huduma Centre Kitale',
    county: 'Trans Nzoia',
    location: 'Kenyatta Street, Kitale',
    hours: 'Mon – Fri, 8:00 AM – 5:00 PM',
  },
];

export function findCentrePresetById(id: string | undefined): HudumaCentrePreset | undefined {
  if (!id) return undefined;
  return HUDUMA_CENTRE_PRESETS.find((c) => c.id === id);
}
