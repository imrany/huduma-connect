import type {AgencyCategory} from './catalog.ts';

export interface TranslatedService {
  name: string;
  summary: string;
  requirements: string[];
  timeline: string;
  fee: string;
  paymentChannel: string;
  notes?: string;
}

export interface TranslatedAgency {
  name: string;
  agency: string;
  summary: string;
  typicalHours: string;
}

export interface TranslatedCharterRow {
  category: string;
  requirement: string;
  timeline: string;
  fee: string;
  channel: string;
}

export const CATEGORY_SW: Record<AgencyCategory, string> = {
  'Identity & Civil': 'Vitambulisho na Usajili wa Kiraia',
  'Tax & Business': 'Ushuru na Biashara',
  'Transport & Travel': 'Usafiri na Safari',
  'Health & Social': 'Afya na Hifadhi ya Jamii',
  'Clearance & Legal': 'Vibali na Sheria',
  'Land & Assets': 'Ardhi na Mali',
  'Employment & Care': 'Ajira na Huduma kwa Wateja',
};

export const CHARTER_STANDARDS_SW: Record<string, TranslatedCharterRow> = {
  'walk-in': {
    category: 'Maswali ya ana kwa ana',
    requirement: 'Tembelea mapokezi au kaunta yoyote ya Huduma Centre',
    timeline: 'Papo hapo (ndani ya dakika 1)',
    fee: 'Bure',
    channel: 'Ana kwa ana',
  },
  helpline: {
    category: 'Simu (1919)',
    requirement: 'Piga kituo cha mawasiliano cha Huduma kwa simu ya mkononi au ya mezani',
    timeline: 'Ndani ya sekunde 15 (milio 3)',
    fee: 'Bure (gharama za kawaida za mtandao zinaweza kutumika)',
    channel: 'Simu · 1919',
  },
  'digital-inquiry': {
    category: 'Barua pepe, WhatsApp & mitandao',
    requirement: 'Tuma swali kupitia barua pepe, WhatsApp, X, Facebook au Huduma Guide',
    timeline: 'Ndani ya siku 1 ya kazi',
    fee: 'Bure',
    channel: 'Dijitali · Huduma Guide',
  },
  letters: {
    category: 'Barua rasmi',
    requirement: 'Wasilisha barua iliyosainiwa yenye mawasiliano ya kurudisha jibu',
    timeline: 'Ndani ya siku 5 za kazi',
    fee: 'Bure',
    channel: 'Masjala / Posta',
  },
  complaints: {
    category: 'Malalamiko na kero',
    requirement: 'Ripoti ya mdomo au maandishi (taja kaunta, tarehe na maelezo ya tatizo)',
    timeline: 'Kukiri: siku 3 · Kutatuliwa: siku 14 za kazi',
    fee: 'Bure',
    channel: 'Sanduku la maoni / 1919 / Kituo',
  },
  ati: {
    category: 'Maombi ya kupata taarifa',
    requirement: 'Ombi rasmi la maandishi linalotaja taarifa ya umma inayotakiwa',
    timeline: 'Hadi siku 21',
    fee: 'Bure',
    channel: 'Ombi rasmi',
  },
};

export const AGENCIES_SW: Record<string, TranslatedAgency> = {
  nrb: {
    name: 'Idara ya Usajili wa Kitaifa (NRB)',
    agency: 'Idara ya Serikali ya Uhamiaji na Huduma za Raia',
    summary: 'Utoaji, ubadilishaji, marekebisho na uchukuaji wa Vitambulisho vya Kitaifa vya Kenya.',
    typicalHours: 'Jumatatu – Ijumaa, 8:00 AM – 5:00 PM',
  },
  crs: {
    name: 'Huduma za Usajili wa Kiraia (CRS)',
    agency: 'Idara ya Serikali ya Uhamiaji na Huduma za Raia',
    summary: 'Usajili na utoaji wa Vyeti vya Kuzaliwa na Kifo pamoja na marekebisho ya kumbukumbu.',
    typicalHours: 'Jumatatu – Ijumaa, 8:00 AM – 5:00 PM',
  },
  immigration: {
    name: 'Kurugenzi ya Huduma za Uhamiaji',
    agency: 'Idara ya Serikali ya Uhamiaji na Huduma za Raia',
    summary: 'Maombi ya e-Pasipoti, alama za vidole, kuhuisha, kuchukua na vibali vya safari.',
    typicalHours: 'Jumatatu – Ijumaa, 8:00 AM – 5:00 PM',
  },
  kra: {
    name: 'Mamlaka ya Ushuru Kenya (KRA)',
    agency: 'Dawati la Msaada la KRA iTax',
    summary: 'Usajili wa KRA PIN, kurejesha PIN, kubadilisha nywila za iTax, TCC na kuwasilisha mapato.',
    typicalHours: 'Jumatatu – Ijumaa, 8:00 AM – 5:00 PM',
  },
  ntsa: {
    name: 'Mamlaka ya Usafiri na Usalama Barabarani (NTSA)',
    agency: 'Dawati la Huduma la NTSA',
    summary: 'Leseni mahiri za kuendesha (Smart DL), kuhuisha, ukaguzi wa magari na uhamisho wa logbook.',
    typicalHours: 'Jumatatu – Ijumaa, 8:00 AM – 5:00 PM',
  },
  sha: {
    name: 'Mamlaka ya Afya ya Jamii (SHA)',
    agency: 'Wizara ya Afya · SHA / SHIF',
    summary: 'Usajili wa bima ya afya kwa wote, kuongeza tegemezi na ukaguzi wa michango.',
    typicalHours: 'Jumatatu – Ijumaa, 8:00 AM – 5:00 PM',
  },
  nssf: {
    name: 'Hazina ya Taifa ya Hifadhi ya Jamii (NSSF)',
    agency: 'NSSF Kenya',
    summary: 'Usajili wa wafanyakazi na wanachama wa hiari, taarifa za michango na madai ya mafao.',
    typicalHours: 'Jumatatu – Ijumaa, 8:00 AM – 5:00 PM',
  },
  dci: {
    name: 'Kurugenzi ya Upelelezi wa Jinai (DCI)',
    agency: 'Huduma ya Polisi ya Kitaifa · DCI',
    summary: 'Uchukuzi wa alama za vidole kidijitali na mwongozo wa Vyeti vya Maadili (Good Conduct).',
    typicalHours: 'Jumatatu – Ijumaa, 8:00 AM – 5:00 PM',
  },
  helb: {
    name: 'Bodi ya Mikopo ya Elimu ya Juu (HELB)',
    agency: 'Dawati la Wanafunzi na Vibali la HELB',
    summary: 'Mwongozo wa mikopo ya wanafunzi, vyeti vya ukamilishaji, taarifa za malipo na msaada wa akaunti.',
    typicalHours: 'Jumatatu – Ijumaa, 8:00 AM – 5:00 PM',
  },
  brs: {
    name: 'Usajili wa Biashara na Mwanasheria Mkuu',
    agency: 'BRS / Ofisi ya Mwanasheria Mkuu',
    summary: 'Utafutaji wa majina ya biashara, mwongozo wa usajili na maswali ya ndoa za kiraia.',
    typicalHours: 'Jumatatu – Ijumaa, 8:00 AM – 5:00 PM',
  },
  ufaa: {
    name: 'Mamlaka ya Mali za Kifedha Zisizodaiwa (UFAA)',
    agency: 'UFAA Kenya',
    summary: 'Kutafuta na kuwasilisha madai ya akaunti za benki, hisa na gawio lisilodaiwa.',
    typicalHours: 'Jumatatu – Ijumaa, 8:00 AM – 5:00 PM',
  },
  nea: {
    name: 'Mamlaka ya Kitaifa ya Ajira (NEA)',
    agency: 'NEA Kenya',
    summary: 'Usajili wa watafutaji kazi, mwongozo wa taaluma na usajili wa waajiri.',
    typicalHours: 'Jumatatu – Ijumaa, 8:00 AM – 5:00 PM',
  },
  lands: {
    name: 'Wizara ya Ardhi / ArdhiSasa',
    agency: 'Idara ya Serikali ya Ardhi na Mipango ya Miji',
    summary: 'Mwongozo wa ukaguzi rasmi wa ardhi, usajili wa ArdhiSasa na hali ya hati miliki.',
    typicalHours: 'Jumatatu – Ijumaa, 8:00 AM – 5:00 PM',
  },
  'customer-care': {
    name: 'Mapokezi na Huduma kwa Wateja (Huduma)',
    agency: 'Sekretarieti ya Huduma Kenya',
    summary: 'Maswali ya jumla, maelekezo ya kaunta, miadi, malalamiko na taarifa za Mkataba wa Huduma.',
    typicalHours: 'Jumatatu – Ijumaa, 8:00 AM – 5:00 PM',
  },
};

export const SERVICES_SW: Record<string, TranslatedService> = {
  'nrb-new-id': {
    name: 'Maombi ya Kitambulisho cha kwanza',
    summary: 'Usajili kwa raia wa Kenya waliotimiza umri wa miaka 18.',
    requirements: [
      'Cheti halisi cha kuzaliwa (au cheti cha ubatizo / shule kama ushahidi wa ziada)',
      'Nakala za vitambulisho vya wazazi (inapowezekana)',
      'Fomu ya maombi ya kitambulisho (Form 136) inayojazwa kaunta',
      'Uchukuzi wa alama za vidole na picha ana kwa ana',
    ],
    timeline: 'Siku 10 – 21 za kazi',
    fee: 'Bure',
    paymentChannel: 'Bure',
    notes: 'Kadi ya kusubiri (waiting card) hutolewa papo hapo baada ya kuchukuliwa alama za vidole.',
  },
  'nrb-replacement': {
    name: 'Kubadilisha Kitambulisho kilichopotea au kuharibika',
    summary: 'Utoaji wa Kitambulisho mbadala kwa kadi iliyopotea, kuibiwa au kuharibika.',
    requirements: [
      'Police Abstract halisi (lazima kwa kadi iliyopotea au kuibiwa)',
      'Kadi iliyoharibika au fotokopi ya kitambulisho cha awali (ikiwepo)',
      'Nakala ya Cheti cha Kuzaliwa kuthibitisha utambulisho',
      'Risiti ya malipo / ankara ya eCitizen',
    ],
    timeline: 'Siku 10 – 21 za kazi',
    fee: 'Ksh 1,000',
    paymentChannel: 'eCitizen (Bila taslimu)',
    notes: 'Malipo ni ya kidijitali pekee kupitia eCitizen M-Pesa au benki.',
  },
  'nrb-change-particulars': {
    name: 'Marekebisho ya taarifa za Kitambulisho',
    summary: 'Kusahihisha jina, tarehe ya kuzaliwa, mahali pa kuzaliwa au hali ya ndoa.',
    requirements: [
      'Kitambulisho halisi cha sasa',
      'Deed Poll / Kenya Gazette (kwa kubadilisha jina) au Cheti cha Ndoa (kwa jina la mwenzi)',
      'Cheti cha Kuzaliwa kinacholingana na taarifa mpya',
      'Risiti ya malipo ya eCitizen',
    ],
    timeline: 'Siku 14 – 30 za kazi',
    fee: 'Ksh 1,000',
    paymentChannel: 'eCitizen (Bila taslimu)',
  },
  'nrb-collection': {
    name: 'Kuchukua Kitambulisho kilichochapishwa',
    summary: 'Kuchukua Kitambulisho kilicho tayari kwenye kituo cha Huduma ulichoombea.',
    requirements: [
      'Kadi halisi ya kusubiri (waiting card) iliyotolewa wakati wa maombi',
      'Ujumbe wa SMS unaothibitisha kadi iko tayari kwenye kituo hiki',
    ],
    timeline: 'Siku hiyo hiyo (dakika 5 – 15)',
    fee: 'Bure',
    paymentChannel: 'Bure',
  },
  'crs-birth': {
    name: 'Maombi ya Cheti cha Kuzaliwa',
    summary: 'Utoaji wa cheti rasmi kwa uzazi uliosajiliwa (ndani ya miezi 6).',
    requirements: [
      'Barua halisi ya tangazo la kuzaliwa kutoka hospitali, kliniki au Chifu Msaidizi',
      'Nakala za vitambulisho vya wazazi wote (au cha mama inapohusika)',
      'Kadi ya kliniki ya Mama na Mtoto (MCH)',
      'Namba ya maombi na risiti ya malipo ya eCitizen',
    ],
    timeline: 'Siku 3 – 5 za kazi',
    fee: 'Ksh 50 – 500',
    paymentChannel: 'Ada ya kisheria / eCitizen',
    notes: 'Ada rasmi inategemea kama usajili ni wa wakati au uliochelewa.',
  },
  'crs-late-birth': {
    name: 'Usajili wa kuzaliwa uliochelewa (zaidi ya miezi 6)',
    summary: 'Usajili wa uzazi ambao haukurekodiwa ndani ya miezi sita ya kwanza.',
    requirements: [
      'Tangazo la kuzaliwa la hospitali au kadi ya chanjo / ubatizo',
      'Nakala za vitambulisho vya wazazi',
      'Cheti cha shule au barua ya Chifu inayothibitisha taarifa za kuzaliwa',
      'Fomu ya usajili uliochelewa (Form B3) na risiti ya eCitizen',
    ],
    timeline: 'Siku 5 – 14 za kazi',
    fee: 'Ksh 150 – 500',
    paymentChannel: 'Ada ya kisheria / eCitizen',
  },
  'crs-death': {
    name: 'Maombi ya Cheti cha Kifo',
    summary: 'Uthibitisho rasmi wa kifo kilichotokea hospitalini au nyumbani.',
    requirements: [
      'Kibali halisi cha mazishi (Burial Permit) au tangazo la kifo kutoka hospitali',
      'Kitambulisho halisi cha marehemu (hurejeshwa kufutwa)',
      'Nakala ya kitambulisho cha mwombaji / ndugu wa karibu',
      'Barua ya Chifu (kwa vifo vilivyotokea nje ya hospitali)',
      'Risiti ya malipo ya eCitizen',
    ],
    timeline: 'Siku 3 – 5 za kazi',
    fee: 'Ksh 50 – 500',
    paymentChannel: 'Ada ya kisheria / eCitizen',
  },
  'crs-amendment': {
    name: 'Marekebisho / nakala ya cheti',
    summary: 'Kutoa tena cheti kilichopotea au kusahihisha makosa ya uandishi.',
    requirements: [
      'Nakala ya Cheti cha Kuzaliwa / Kifo kilichopo au namba ya usajili',
      'Kitambulisho halisi cha mwombaji',
      'Kiapo (affidavit) au uthibitisho wa maandishi unaounga mkono marekebisho',
      'Risiti ya malipo ya eCitizen',
    ],
    timeline: 'Siku 5 – 10 za kazi',
    fee: 'Ksh 50 – 500',
    paymentChannel: 'Ada ya kisheria / eCitizen',
  },
  'imm-new-passport': {
    name: 'Maombi mapya ya e-Pasipoti & alama za vidole',
    summary: 'Usajili wa kwanza wa e-Pasipoti ya Kenya (baada ya kuweka miadi eCitizen).',
    requirements: [
      'Fomu ya maombi iliyochapishwa kutoka eCitizen (Form 19) & karatasi ya miadi',
      'Ankara na risiti ya malipo ya eCitizen',
      'Kitambulisho halisi cha kitaifa na fotokopi',
      'Cheti halisi cha kuzaliwa na fotokopi',
      'Nakala ya kitambulisho cha mdhamini (recommender) na sehemu yake iliyosainiwa',
      'Nakala za vitambulisho vya wazazi (kwa watoto au uhakiki)',
    ],
    timeline: 'Siku 10 – 21 za kazi',
    fee: 'Kuanzia Ksh 7,500 (kurasa 34)',
    paymentChannel: 'eCitizen (Bila taslimu)',
    notes: 'Ada hutofautiana kulingana na ukubwa wa kijitabu (kurasa 34, 50 au 66) kwenye eCitizen.',
  },
  'imm-renewal': {
    name: 'Kuhuisha au kubadilisha Pasipoti',
    summary: 'Kuhuisha pasipoti iliyoisha muda/kujaa au kubadilisha iliyopotea/kuharibika.',
    requirements: [
      'Fomu iliyochapishwa ya eCitizen na karatasi ya miadi',
      'Pasipoti ya awali halisi (kwa kuhuisha)',
      'Police Abstract na kiapo (kwa pasipoti iliyopotea au kuibiwa)',
      'Kitambulisho halisi na fotokopi',
      'Risiti ya malipo ya eCitizen',
    ],
    timeline: 'Siku 10 – 21 za kazi',
    fee: 'Kulingana na jedwali la eCitizen',
    paymentChannel: 'eCitizen (Bila taslimu)',
  },
  'imm-collection': {
    name: 'Kuchukua e-Pasipoti iliyo tayari',
    summary: 'Kuchukua pasipoti ana kwa ana baada ya kupokea SMS ya uthibitisho.',
    requirements: [
      'Kitambulisho halisi cha kitaifa',
      'Ujumbe wa SMS wa kuchukua na karatasi ya ufuatiliaji ya eCitizen',
      'Pasipoti ya zamani (kama ulihuisha, ili ifutwe)',
    ],
    timeline: 'Siku hiyo hiyo (dakika 10 – 20)',
    fee: 'Bure',
    paymentChannel: 'Bure',
  },
  'imm-temp-permit': {
    name: 'Kibali cha muda / Pasipoti ya Afrika Mashariki',
    summary: 'Mwongozo na usaidizi wa kutoa nyaraka za safari za kanda ya Afrika Mashariki.',
    requirements: [
      'Kitambulisho halisi na fotokopi',
      'Fomu ya maombi na risiti ya malipo ya eCitizen',
      'Cheti cha kuzaliwa (kwa watoto wanaoandamana nawe)',
    ],
    timeline: 'Siku 1 – 3 za kazi',
    fee: 'Kulingana na jedwali la eCitizen',
    paymentChannel: 'eCitizen (Bila taslimu)',
  },
  'kra-pin-new': {
    name: 'Usajili mpya wa KRA PIN',
    summary: 'Usajili wa kwanza wa PIN ya mtu binafsi kwenye mfumo wa iTax.',
    requirements: [
      'Kitambulisho halisi cha kitaifa (au pasipoti kwa wasio raia)',
      'Namba ya simu ya Kenya inayofanya kazi (kwa msimbo wa OTP)',
      'Anwani ya barua pepe inayofanya kazi',
    ],
    timeline: 'Papo hapo – siku 1 ya kazi',
    fee: 'Bure',
    paymentChannel: 'Bure',
  },
  'kra-pin-reset': {
    name: 'Kurejesha PIN & kubadilisha barua pepe / nywila ya iTax',
    summary: 'Kupata cheti cha KRA PIN kilichopotea, kubadilisha barua pepe au kufungua akaunti ya iTax.',
    requirements: [
      'Kitambulisho halisi cha kitaifa',
      'Barua pepe mpya inayofanya kazi (kama unabadilisha barua pepe)',
      'Namba ya simu iliyosajiliwa kwa uthibitisho wa OTP',
    ],
    timeline: 'Papo hapo – siku 1 ya kazi',
    fee: 'Bure',
    paymentChannel: 'Bure',
  },
  'kra-tcc': {
    name: 'Cheti cha Utiifu wa Ushuru (TCC)',
    summary: 'Maombi na ufuatiliaji wa Cheti cha Utiifu wa Ushuru kwa mtu binafsi.',
    requirements: [
      'KRA PIN inayofanya kazi na nywila ya iTax',
      'Kitambulisho halisi cha kitaifa',
      'Ripoti zote za mapato ya mwaka ziwe zimewasilishwa bila madeni',
    ],
    timeline: 'Papo hapo – siku 3 za kazi',
    fee: 'Bure (bila malimbikizo)',
    paymentChannel: 'Bure',
    notes: 'Hakiki kwenye iTax kama kuna ada maalum kwa vibali vya kipekee.',
  },
  'kra-returns': {
    name: 'Kuwasilisha mapato ya sifuri (nil) na ajira',
    summary: 'Usaidizi wa kuwasilisha mapato ya mwaka na kutoa karatasi ya malipo ya PRN.',
    requirements: [
      'KRA PIN na nywila ya iTax',
      'Fomu ya P9 kutoka kwa mwajiri (kwa wafanyakazi wa mshahara)',
      'Kitambulisho halisi cha kitaifa',
    ],
    timeline: 'Siku hiyo hiyo (dakika 10 – 20)',
    fee: 'Bure',
    paymentChannel: 'Bure',
  },
  'ntsa-dl-renewal': {
    name: 'Kuhuisha Leseni & Smart DL (alama za vidole)',
    summary: 'Kuhuisha leseni ya kuendesha gari na usajili wa Smart Driving Licence.',
    requirements: [
      'Kitambulisho halisi cha kitaifa',
      'Leseni ya awali / iliyoisha muda',
      'Akaunti inayofanya kazi ya eCitizen / NTSA na namba ya simu',
      'Risiti ya malipo ya eCitizen (bila taslimu)',
    ],
    timeline: 'Papo hapo (risiti) · Wiki 2 – 4 (kadi ya Smart DL)',
    fee: 'Kulingana na jedwali la eCitizen',
    paymentChannel: 'eCitizen (Bila taslimu)',
  },
  'ntsa-duplicate-dl': {
    name: 'Leseni mbadala ya kuendesha gari',
    summary: 'Kubadilisha leseni iliyopotea, kuibiwa au kuharibika.',
    requirements: [
      'Police Abstract halisi (kwa leseni iliyopotea/kuibiwa)',
      'Kitambulisho halisi cha kitaifa',
      'Nakala ya leseni ya zamani au namba yake (ikiwepo)',
      'Risiti ya malipo ya eCitizen',
    ],
    timeline: 'Siku 1 – 14 za kazi',
    fee: 'Kulingana na jedwali la eCitizen',
    paymentChannel: 'eCitizen (Bila taslimu)',
  },
  'ntsa-vehicle-search': {
    name: 'Ukaguzi wa gari & nakala ya kumbukumbu',
    summary: 'Uthibitisho rasmi wa mmiliki wa gari, chassis na madeni/dhamana.',
    requirements: [
      'Namba ya usajili wa gari (plate)',
      'Kitambulisho cha mwombaji na akaunti ya eCitizen',
      'Risiti ya malipo ya eCitizen',
    ],
    timeline: 'Papo hapo – siku 1 ya kazi',
    fee: 'Ksh 550',
    paymentChannel: 'eCitizen (Bila taslimu)',
  },
  'ntsa-transfer': {
    name: 'Uhamisho wa logbook & miadi ya ukaguzi',
    summary: 'Kubadilisha umiliki wa gari au kupanga ukaguzi rasmi wa NTSA.',
    requirements: [
      'Logbook halisi na Kitambulisho + KRA PIN za muuzaji na mnunuzi',
      'Mkataba wa mauziano / fomu ya uhamisho iliyosainiwa',
      'Akaunti za eCitizen / NTSA TIMS za pande zote mbili',
      'Risiti ya malipo ya eCitizen',
    ],
    timeline: 'Siku 1 – 7 za kazi',
    fee: 'Kulingana na jedwali la eCitizen',
    paymentChannel: 'eCitizen (Bila taslimu)',
  },
  'sha-register': {
    name: 'Usajili mpya wa SHA / SHIF',
    summary: 'Usajili wa mtu binafsi au familia chini ya bima ya afya ya SHIF.',
    requirements: [
      'Kitambulisho halisi (au Cheti cha Kuzaliwa kwa watoto)',
      'Namba ya simu ya Kenya iliyosajiliwa kwa jina lako',
      'Uthibitisho wa alama za vidole kaunta (ikihitajika)',
    ],
    timeline: 'Papo hapo',
    fee: 'Usajili bure',
    paymentChannel: 'Bure',
    notes: 'Michango ya kila mwezi hutumika kulingana na kanuni za SHA baada ya kusajiliwa.',
  },
  'sha-dependents': {
    name: 'Kuongeza au kusasisha tegemezi',
    summary: 'Kusajili mwenzi au watoto chini ya akaunti ya mwanachama mkuu.',
    requirements: [
      'Kitambulisho halisi cha mwanachama mkuu',
      'Kitambulisho cha mwenzi na Cheti cha Ndoa / kiapo',
      'Vyeti vya kuzaliwa vya watoto',
    ],
    timeline: 'Siku hiyo hiyo (dakika 10 – 20)',
    fee: 'Bure',
    paymentChannel: 'Bure',
  },
  'sha-status': {
    name: 'Hali ya michango & maswali ya mafao',
    summary: 'Kukagua taarifa za michango, kuchagua hospitali, malimbikizo na madai.',
    requirements: [
      'Kitambulisho halisi cha kitaifa',
      'Namba ya simu iliyosajiliwa kwa OTP',
    ],
    timeline: 'Papo hapo (dakika 5 – 10)',
    fee: 'Bure',
    paymentChannel: 'Bure',
  },
  'nssf-employee': {
    name: 'Usajili wa mfanyakazi / mwanachama wa hiari',
    summary: 'Utoaji wa namba ya uanachama ya NSSF kwa wafanyakazi au wanaojiajiri.',
    requirements: [
      'Kitambulisho halisi (au pasipoti halali)',
      'Barua ya utambulisho kutoka kwa mwajiri (kwa wafanyakazi rasmi)',
      'Namba ya simu inayofanya kazi na barua pepe',
    ],
    timeline: 'Papo hapo – siku 1 ya kazi',
    fee: 'Usajili bure',
    paymentChannel: 'Bure',
    notes: 'Wanachama wa hiari huanza kuchangia kupitia M-Pesa paybill baada ya kusajiliwa.',
  },
  'nssf-statement': {
    name: 'Taarifa ya michango ya mwanachama',
    summary: 'Kuchapisha na kuhakiki historia ya michango ya NSSF.',
    requirements: [
      'Kitambulisho halisi cha kitaifa',
      'Namba ya uanachama ya NSSF (kama unaikumbuka)',
    ],
    timeline: 'Papo hapo (dakika 5 – 10)',
    fee: 'Bure',
    paymentChannel: 'Bure',
  },
  'nssf-claims': {
    name: 'Kuwasilisha & kuhakiki madai ya mafao',
    summary: 'Uhakiki wa nyaraka na kupokea maombi ya mafao ya uzeeni, ulemavu au urithi.',
    requirements: [
      'Kitambulisho halisi na kadi/namba ya NSSF',
      'Taarifa za benki / fomu ya EFT iliyopigwa muhuri',
      'Barua ya kumaliza kazi kutoka kwa mwajiri (inapohusika)',
      'Vyeti husika (k.m., Cheti cha Kifo kwa madai ya warithi)',
    ],
    timeline: 'Kupokelewa siku hiyo · Usindikaji siku 14 – 30 za kazi',
    fee: 'Bure',
    paymentChannel: 'Bure',
  },
  'dci-good-conduct': {
    name: 'Cheti cha Maadili (Good Conduct)',
    summary: 'Uchukuzi wa alama za vidole baada ya kutuma maombi kwenye eCitizen.',
    requirements: [
      'Fomu ya maombi iliyochapishwa kutoka eCitizen (Form C24)',
      'Ankara / risiti ya malipo iliyochapishwa kutoka eCitizen',
      'Kitambulisho halisi cha kitaifa (pamoja na fotokopi moja safi)',
      'Cheti halisi cha kuzaliwa (kwa walio chini ya miaka 18)',
    ],
    timeline: 'Siku 7 – 14 za kazi (fuatilia kwenye eCitizen)',
    fee: 'Ksh 1,050',
    paymentChannel: 'eCitizen (Bila taslimu)',
    notes: 'Ada inajumuisha gharama ya eCitizen; hakuna pesa taslimu zinazopokelewa kaunta.',
  },
  'dci-renewal': {
    name: 'Kuhuisha / kufuatilia Cheti cha Maadili',
    summary: 'Kukagua maombi yanayosubiri kwenye eCitizen au kuomba tena baada ya muda kuisha.',
    requirements: [
      'Kitambulisho halisi cha kitaifa',
      'Namba ya kumbukumbu ya maombi ya eCitizen',
      'Risiti mpya ya malipo (kwa kuhuisha cheti kilichoisha muda)',
    ],
    timeline: 'Hali: Papo hapo · Kuhuisha: siku 7 – 14 za kazi',
    fee: 'Hali: Bure · Kuhuisha: Ksh 1,050',
    paymentChannel: 'eCitizen (Bila taslimu)',
  },
  'helb-clearance': {
    name: 'Cheti cha Ukamilishaji wa HELB',
    summary: 'Msaada wa kupata cheti cha kibali cha HELB kwa ajira au uteuzi.',
    requirements: [
      'Kitambulisho halisi cha kitaifa',
      'Akaunti ya HELB inayofanya kazi na KRA PIN',
      'Kutokuwa na malimbikizo / ushahidi wa ulipaji au kutonufaika na mkopo',
    ],
    timeline: 'Papo hapo – siku 3 za kazi',
    fee: 'Bure (kwa ambao hawakuchukua mkopo) · Ada za mtandao zinapohusika',
    paymentChannel: 'eCitizen (Bila taslimu)',
  },
  'helb-statement': {
    name: 'Taarifa ya ulipaji mkopo & msaada wa akaunti',
    summary: 'Kukagua salio la mkopo, malipo yaliyofanyika na kufungua akaunti.',
    requirements: [
      'Kitambulisho halisi cha kitaifa',
      'Namba ya akaunti ya HELB au taarifa za chuo kikuu',
      'Namba ya malipo ya M-Pesa / benki (kama unahakiki malipo)',
    ],
    timeline: 'Papo hapo – siku 2 za kazi',
    fee: 'Bure',
    paymentChannel: 'Bure',
  },
  'brs-name-search': {
    name: 'Utafutaji & usajili wa jina la biashara',
    summary: 'Mwongozo wa kuhifadhi na kusajili biashara binafsi au ubia kupitia eCitizen.',
    requirements: [
      'Kitambulisho halisi na KRA PIN za wamiliki',
      'Majina 3 yanayopendekezwa kwa biashara (kwa mpangilio wa kipaumbele)',
      'Barua pepe na namba ya simu zinazofanya kazi',
      'Risiti ya malipo ya eCitizen',
    ],
    timeline: 'Siku 1 – 3 za kazi',
    fee: 'Ksh 950 (usajili wa kawaida wa jina)',
    paymentChannel: 'eCitizen (Bila taslimu)',
  },
  'ag-marriage': {
    name: 'Ilani & maswali ya ndoa ya kiraia',
    summary: 'Taarifa na orodha ya nyaraka za vyeti vya ndoa ya kiraia.',
    requirements: [
      'Vitambulisho halisi / pasipoti za pande zote mbili',
      'Nakala za Vyeti vya Kuzaliwa',
      'Picha 1 ya pasipoti yenye rangi kwa kila mmoja',
      'Cheti cha Kifo / Hati ya Talaka (ikiwa mjane au mtalaka)',
    ],
    timeline: 'Muda wa kisheria wa ilani: siku 21',
    fee: 'Kulingana na jedwali la AG / eCitizen',
    paymentChannel: 'eCitizen (Bila taslimu)',
  },
  'ufaa-search': {
    name: 'Utafutaji wa mali zisizodaiwa',
    summary: 'Kagua kama kuna fedha zisizodaiwa kwa jina lako au la ndugu aliyefariki.',
    requirements: [
      'Kitambulisho halisi cha kitaifa',
      'Majina kamili na namba za zamani za kitambulisho/pasipoti (ikiwepo)',
    ],
    timeline: 'Papo hapo (dakika 5 – 10)',
    fee: 'Bure',
    paymentChannel: 'Bure',
  },
  'ufaa-claim': {
    name: 'Kuwasilisha madai & uhakiki wa nyaraka',
    summary: 'Kuwasilisha nyaraka rasmi za umiliki ili kulipwa fedha zisizodaiwa.',
    requirements: [
      'Kitambulisho halisi na nakala ya KRA PIN',
      'Taarifa za benki zilizopigwa muhuri au uthibitisho wa M-Pesa',
      'Barua ya mirathi (Grant of Probate) & Cheti cha Kifo (kwa madai ya mirathi)',
    ],
    timeline: 'Uhakiki siku hiyo · Malipo kulingana na muda wa kisheria',
    fee: 'Bure',
    paymentChannel: 'Bure',
  },
  'nea-jobseeker': {
    name: 'Usajili wa mtafuta kazi',
    summary: 'Usajili rasmi kwenye mfumo wa taarifa za ajira wa NEA.',
    requirements: [
      'Kitambulisho halisi cha kitaifa',
      'Nakala za vyeti vya elimu na taaluma',
      'Wasifu (CV) uliosasishwa (wa kidijitali au uliochapishwa)',
      'Namba ya simu na barua pepe zinazofanya kazi',
    ],
    timeline: 'Papo hapo – siku hiyo hiyo',
    fee: 'Bure',
    paymentChannel: 'Bure',
  },
  'lands-search': {
    name: 'Ukaguzi rasmi wa ardhi & msaada wa ArdhiSasa',
    summary: 'Kujisajili kwenye ArdhiSasa na kukagua kumbukumbu za shamba au hati miliki.',
    requirements: [
      'Namba ya shamba (Parcel) / nakala ya Hati Miliki',
      'Kitambulisho halisi cha mwombaji na KRA PIN',
      'Namba ya simu iliyounganishwa na eCitizen / ArdhiSasa',
      'Risiti ya malipo ya eCitizen',
    ],
    timeline: 'Siku 1 – 5 za kazi',
    fee: 'Ksh 500 (ukaguzi rasmi)',
    paymentChannel: 'eCitizen (Bila taslimu)',
  },
  'care-inquiry': {
    name: 'Maswali ya jumla & maelekezo ya kaunta',
    summary: 'Mwongozo wa kaunta ipi inashughulikia ombi lako na nyaraka za kubeba.',
    requirements: ['Hakuna nyaraka zinazohitajika — taja tu huduma unayohitaji'],
    timeline: 'Papo hapo (ndani ya dakika 1)',
    fee: 'Bure',
    paymentChannel: 'Bure',
  },
  'care-complaint': {
    name: 'Malalamiko, pongezi & uwasilishaji juu',
    summary: 'Ripoti ucheleweshaji wa huduma, taarifa zinazokosekana au maombi ya ada zisizo rasmi.',
    requirements: [
      'Maelezo ya tatizo, tarehe na kaunta/shirika husika (mawasiliano ya ufuatiliaji ni hiari)',
    ],
    timeline: 'Kukiri: siku 3 · Kutatuliwa: siku 14 za kazi',
    fee: 'Bure',
    paymentChannel: 'Bure',
    notes: 'Pia unaweza kuwasiliana wakati wowote kupitia 1919 au WhatsApp 0747 191919.',
  },
};
