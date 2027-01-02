import type {DirectoryService} from './catalog.ts';
import {localizeService} from './localize.ts';

type Language = 'en' | 'sw';

export interface WalkthroughStep {
  id: string;
  phase: string;
  title: string;
  detail: string;
}

export interface ServiceGuidance {
  steps: WalkthroughStep[];
  pitfalls: string[];
  whoMustAttend: string;
}

export function buildServiceGuidance(
  rawService: DirectoryService,
  lang: Language,
  counterLabel?: string,
  floorLabel?: string,
): ServiceGuidance {
  const svc = localizeService(rawService, lang);
  const sw = lang === 'sw';
  const steps: WalkthroughStep[] = [];
  const pitfalls: string[] = [];

  // Step 1: Pre-visit prerequisites
  if (rawService.docTags.includes('Police Abstract')) {
    steps.push({
      id: 'police-abstract',
      phase: sw ? 'Kabla ya safari' : 'Before leaving home',
      title: sw ? 'Pata Police Abstract halisi kwanza' : 'Get an original Police Abstract first',
      detail: sw
        ? 'Ripoti upotevu katika kituo chochote cha polisi au kupitia eCitizen ili upate Police Abstract halisi kabla ya kufika Huduma Centre.'
        : 'Report the loss at any police station or via eCitizen to obtain the original Police Abstract before heading to Huduma Centre.',
    });
    pitfalls.push(
      sw
        ? 'Kufika bila Police Abstract halisi kwa huduma ya kadi au hati iliyopotea.'
        : 'Arriving without an original Police Abstract for a lost document replacement.',
    );
  }

  if (rawService.flags.needsPrebooking) {
    steps.push({
      id: 'prebook',
      phase: sw ? 'Mtandaoni kwanza' : 'Online first',
      title: sw ? 'Jaza fomu au weka miadi kupitia eCitizen' : 'Apply or book your slot on eCitizen',
      detail: sw
        ? 'Fungua ecitizen.go.ke, jaza maombi yako, na uchapishe fomu au risiti ya miadi kabla ya kwenda kaunta.'
        : 'Sign in to ecitizen.go.ke, submit the application, and print or save the confirmation/appointment slip before queuing.',
    });
    pitfalls.push(
      sw
        ? 'Kwenda kaunta kabla ya kukamilisha maombi ya awali kwenye eCitizen.'
        : 'Queuing before completing the required online eCitizen application or appointment slip.',
    );
  }

  // Step 2: Folder & originals
  const folderDetails: string[] = [];
  if (rawService.docTags.includes('Original ID') || rawService.docTags.includes('Birth Certificate')) {
    folderDetails.push(
      sw
        ? 'Beba hati halisi (si fotokopi pekee)'
        : 'Carry original documents (not photocopies alone)',
    );
    pitfalls.push(
      sw
        ? 'Kubeba fotokopi pekee bila kitambulisho au cheti halisi cha kuzaliwa.'
        : 'Bringing only photocopies without the original ID or Birth Certificate for verification.',
    );
  }
  if (rawService.flags.needsPhotocopy) {
    folderDetails.push(
      sw
        ? 'tengeneza fotokopi safi mapema'
        : 'prepare clear photocopies before joining the queue',
    );
    pitfalls.push(
      sw
        ? 'Kutoka kwenye foleni kwenda kutafuta fotokopi za dakika za mwisho.'
        : 'Losing your place in the queue because clear photocopies were not prepared in advance.',
    );
  }
  if (rawService.docTags.includes('Phone / Email')) {
    folderDetails.push(
      sw
        ? 'hakikisha laini yako ya simu iko hewani kwa ujumbe wa OTP'
        : 'keep your registered phone switched on for live OTP SMS codes',
    );
    pitfalls.push(
      sw
        ? 'Kukosa ujumbe wa OTP kwa sababu simu iliyosajiliwa haipo hewani.'
        : 'Missing verification OTP SMS because the registered SIM card is unavailable or switched off.',
    );
  }

  if (folderDetails.length > 0) {
    steps.push({
      id: 'pack',
      phase: sw ? 'Andaa faili' : 'Pack your folder',
      title: sw ? 'Weka nyaraka zote kwenye bahasha moja' : 'Organize all required papers in one folder',
      detail:
        sw
          ? `${folderDetails.join('; ')}. Panga hati kulingana na orodha iliyo hapo juu.`
          : `${folderDetails.join('; ')}. Tick each item in the checklist above before you step out.`,
    });
  }

  // Step 3: Payment step
  if (rawService.feeKind === 'free') {
    steps.push({
      id: 'payment',
      phase: sw ? 'Malipo' : 'Fees & payment',
      title: sw ? 'Huduma hii ni bure — usilipe mtu yeyote' : 'This service is free — pay nothing',
      detail: sw
        ? 'Hakuna ada ya kisheria inayotozwa kwenye kaunta. Ukidaiwa malipo yoyote, ripoti kwa Customer Care au piga 1919.'
        : 'No statutory fee is charged at the counter. If anyone asks for payment or a "facilitation fee," report it at Customer Care or call 1919.',
    });
  } else {
    steps.push({
      id: 'payment',
      phase: sw ? 'Malipo' : 'Fees & payment',
      title: sw
        ? `Malipo ya mtandao pekee: ${svc.fee}`
        : `Cashless payment only: ${svc.fee}`,
      detail: sw
        ? 'Lipa kupitia eCitizen (M-Pesa au benki) pekee na uhifadhi risiti. Kaunta za Huduma hazipokei pesa taslimu.'
        : 'Pay strictly via eCitizen (M-Pesa or bank) and keep your receipt code. Huduma Centre counters do not accept cash.',
    });
    pitfalls.push(
      sw
        ? 'Kubeba pesa taslimu pekee badala ya M-Pesa / risiti ya eCitizen.'
        : 'Bringing only cash instead of M-Pesa balance or a valid eCitizen payment receipt.',
    );
  }

  // Step 4: At the centre & counter
  const locationText = counterLabel
    ? sw
      ? `Nenda moja kwa moja Kaunta ${counterLabel}${floorLabel ? ` (${floorLabel})` : ''}.`
      : `Head straight to Counter ${counterLabel}${floorLabel ? ` (${floorLabel})` : ''}.`
    : sw
      ? 'Uliza meza ya Customer Care mlangoni ikuelekeze kaunta sahihi ya shirika hili.'
      : 'Check with the Customer Care triage desk at the entrance for the exact counter number.';

  steps.push({
    id: 'counter',
    phase: sw ? 'Kituoni' : 'At the centre',
    title: sw ? `Tembelea dawati la ${svc.agencyCode}` : `Report to the ${svc.agencyCode} desk`,
    detail: rawService.flags.needsBiometrics
      ? `${locationText} ${
          sw
            ? 'Mwombaji lazima afike mwenyewe kwa alama za vidole na picha.'
            : 'The applicant must attend in person for biometric enrolment and photo capture.'
        }`
      : locationText,
  });

  if (rawService.flags.needsBiometrics) {
    pitfalls.push(
      sw
        ? 'Kumtuma mwakilishi kufanya alama za vidole au picha kwa niaba yako.'
        : 'Sending a representative or relative for a service that requires your own biometrics/photo.',
    );
  }

  // Step 5: Collection & follow-up
  steps.push({
    id: 'collect',
    phase: sw ? 'Baada ya kuhudumiwa' : 'After serving',
    title: sw
      ? `Hifadhi risiti · Muda wa mkataba: ${svc.timeline}`
      : `Keep your waiting card / receipt · Timeline: ${svc.timeline}`,
    detail: sw
      ? 'Subiri SMS rasmi ya kukusanya hati au ufuatilie kupitia ecitizen.go.ke. Ukicheleweshwa zaidi ya muda wa mkataba, piga 1919.'
      : 'Watch for an official SMS notification or check status on ecitizen.go.ke. If delayed past the Service Charter timeline, escalate via helpline 1919.',
  });

  const whoMustAttend = rawService.flags.needsBiometrics
    ? sw
      ? 'Mwombaji mwenyewe lazima afike (alama za vidole / picha zinahitajika).'
      : 'Applicant must attend in person (biometrics / photo required).'
    : sw
      ? 'Angalia kwenye kaunta kama mwakilishi mwenye barua ya idhini na nakala za ID anaruhusiwa.'
      : 'Confirm at the desk if an authorized representative with a letter and ID copies may submit on your behalf.';

  return {steps, pitfalls, whoMustAttend};
}

export interface CharterFaqItem {
  id: string;
  qEn: string;
  qSw: string;
  aEn: string;
  aSw: string;
}

export const CHARTER_FAQS: CharterFaqItem[] = [
  {
    id: 'cash',
    qEn: 'Can I pay cash at a Huduma Centre counter?',
    qSw: 'Je, ninaweza kulipa pesa taslimu kwenye kaunta ya Huduma Centre?',
    aEn: 'No. Statutory government fees are paid strictly cashless through eCitizen (M-Pesa PayBill, mobile money, or bank transfer). Keep your M-Pesa confirmation SMS or eCitizen receipt ready when called.',
    aSw: 'Hapana. Ada rasmi za serikali hulipwa bila pesa taslimu kupitia eCitizen (M-Pesa, pesa za mtandao, au benki). Hifadhi ujumbe wa uthibitisho wa M-Pesa au risiti ya eCitizen.',
  },
  {
    id: 'proxy',
    qEn: 'Can someone else apply for or collect my ID or passport?',
    qSw: 'Je, mtu mwingine anaweza kuniombea au kunichukulia Kitambulisho au pasipoti?',
    aEn: 'No one can complete biometrics (fingerprints/photos) on your behalf. For collection, most desks require the applicant in person with the waiting card and old document, unless an agency explicitly allows a notarized authorization.',
    aSw: 'Hakuna mtu anayeweza kufanya alama za vidole au picha kwa niaba yako. Wakati wa kuchukua hati, kaunta nyingi zinamtaka mwombaji mwenyewe na kadi ya kusubiri.',
  },
  {
    id: 'lost-abstract',
    qEn: 'What if I lost my ID and do not have a Police Abstract yet?',
    qSw: 'Je, nikikosa Police Abstract kwa Kitambulisho kilichopotea?',
    aEn: 'Visit the nearest police station (or apply via the official police service on eCitizen) first to get an original Police Abstract. Replacing a lost National ID, driving licence, or certificate will not proceed without it.',
    aSw: 'Tembelea kituo cha polisi kilicho karibu (au tumia huduma rasmi ya polisi kwenye eCitizen) kupata Police Abstract halisi kwanza kabla ya kwenda Huduma Centre.',
  },
  {
    id: 'photocopy-otp',
    qEn: 'What if I forgot photocopies or my phone cannot receive OTP SMS?',
    qSw: 'Nifanye nini nikisahau fotokopi au simu yangu haipokei OTP?',
    aEn: 'Prepare clear copies before joining the queue — leaving the line for copies often means restarting at the back. For iTax, eCitizen, or SHA updates, carry the active SIM card registered to your ID so you can read live OTP codes.',
    aSw: 'Tengeneza fotokopi safi kabla ya kuingia foleni ili usipoteze nafasi yako. Kwa iTax, eCitizen au SHA, hakikisha una laini iliyosajiliwa na ID yako kwa ujumbe wa OTP.',
  },
  {
    id: 'brokers',
    qEn: 'How do I know if a fee I am asked to pay is official?',
    qSw: 'Nitajuaje kama ada ninayoombwa ni rasmi?',
    aEn: 'Every official statutory fee is generated inside ecitizen.go.ke with an official invoice number. Never pay brokers, touts, or personal phone numbers outside a counter. If pressured or overcharged, contact Huduma Customer Care or call helpline 1919 immediately.',
    aSw: 'Kila ada rasmi inatengenezwa ndani ya ecitizen.go.ke ikiwa na namba ya ankara. Usilipe madalali au namba binafsi za simu. Ukishurutishwa, wasiliana na Customer Care au piga 1919.',
  },
  {
    id: 'delay',
    qEn: 'What should I do if a system is down or my service exceeds the Charter timeline?',
    qSw: 'Nifanye nini mfumo ukikwama au muda wa mkataba ukipita?',
    aEn: 'Note your waiting/reference number and date of application, then speak to the Centre Manager desk on site or call the national Huduma helpline 1919. You can also check live centre notices on this app before returning.',
    aSw: 'Andika namba yako ya kumbukumbu na tarehe ya maombi, kisha onana na ofisi ya Meneja wa Kituo au piga namba ya Huduma 1919. Angalia matangazo ya kituo kwenye programu hii kabla ya kurudi.',
  },
];

export interface PrerequisiteHint {
  labelEn: string;
  labelSw: string;
  reasonEn: string;
  reasonSw: string;
  /** Optional Huduma service ID to jump straight to */
  serviceId?: string;
}

const PREREQUISITE_MAP: Record<string, PrerequisiteHint[]> = {
  'nrb-new-id': [
    {
      labelEn: 'Birth Certificate',
      labelSw: 'Cheti cha Kuzaliwa',
      reasonEn: 'Required to prove age and citizenship for a first-time National ID.',
      reasonSw: 'Kinahitajika kuthibitisha umri na uraia kwa Kitambulisho cha kwanza.',
      serviceId: 'crs-birth',
    },
  ],
  'nrb-replacement': [
    {
      labelEn: 'Original Police Abstract',
      labelSw: 'Police Abstract Halisi',
      reasonEn: 'Get this from a police station or eCitizen before queuing for a lost ID replacement.',
      reasonSw: 'Ipate kituo cha polisi au eCitizen kabla ya kupanga foleni ya Kitambulisho mbadala.',
    },
  ],
  'ntsa-duplicate-dl': [
    {
      labelEn: 'Original Police Abstract',
      labelSw: 'Police Abstract Halisi',
      reasonEn: 'Required to replace a lost or stolen driving licence.',
      reasonSw: 'Inahitajika kuchukua nakala ya leseni iliyopotea.',
    },
    {
      labelEn: 'Valid National ID',
      labelSw: 'Kitambulisho Halisi',
      reasonEn: 'Ensure your National ID is active and matches your NTSA details.',
      reasonSw: 'Hakikisha Kitambulisho chako kinalingana na taarifa za NTSA.',
      serviceId: 'nrb-replacement',
    },
  ],
  'kra-pin-new': [
    {
      labelEn: 'National ID',
      labelSw: 'Kitambulisho cha Taifa',
      reasonEn: 'You need an active National ID number before registering a personal KRA PIN.',
      reasonSw: 'Unahitaji namba ya Kitambulisho cha Taifa kabla ya kusajili KRA PIN.',
      serviceId: 'nrb-new-id',
    },
  ],
  'kra-tcc': [
    {
      labelEn: 'KRA PIN & Filed Returns',
      labelSw: 'KRA PIN na Marejesho ya Kodi',
      reasonEn: 'File any pending returns on iTax first so your Tax Compliance Certificate is approved.',
      reasonSw: 'Wasilisha marejesho yanayosubiri kwenye iTax kwanza ili upate TCC.',
      serviceId: 'kra-returns',
    },
  ],
  'imm-new-passport': [
    {
      labelEn: 'Birth Certificate & National ID',
      labelSw: 'Cheti cha Kuzaliwa na Kitambulisho',
      reasonEn: 'Carry both originals plus a printed eCitizen passport application.',
      reasonSw: 'Beba hati zote mbili halisi pamoja na fomu iliyochapishwa ya eCitizen.',
      serviceId: 'crs-birth',
    },
  ],
  'imm-renewal': [
    {
      labelEn: 'Current Passport & National ID',
      labelSw: 'Pasipoti ya Sasa na Kitambulisho',
      reasonEn: 'Bring your old passport alongside the eCitizen renewal invoice.',
      reasonSw: 'Leta pasipoti yako ya zamani pamoja na ankara ya eCitizen.',
    },
  ],
  'dci-good-conduct': [
    {
      labelEn: 'National ID & eCitizen Booking',
      labelSw: 'Kitambulisho na Miadi ya eCitizen',
      reasonEn: 'Pay and download your fingerprint form (C24) on eCitizen before visiting DCI.',
      reasonSw: 'Lipa na pakua fomu ya alama za vidole (C24) kwenye eCitizen kabla ya kufika.',
      serviceId: 'nrb-new-id',
    },
  ],
  'nssf-employee': [
    {
      labelEn: 'National ID',
      labelSw: 'Kitambulisho cha Taifa',
      reasonEn: 'Required to register as an NSSF member.',
      reasonSw: 'Kinahitajika kujisajili kama mwanachama wa NSSF.',
      serviceId: 'nrb-new-id',
    },
  ],
  'sha-register': [
    {
      labelEn: 'National ID & Active Phone',
      labelSw: 'Kitambulisho na Simu Inayopokea SMS',
      reasonEn: 'OTP verification is sent to the phone line registered with your ID.',
      reasonSw: 'Ujumbe wa OTP hutumwa kwa laini iliyosajiliwa na Kitambulisho chako.',
    },
  ],
  'helb-clearance': [
    {
      labelEn: 'National ID & KRA PIN',
      labelSw: 'Kitambulisho na KRA PIN',
      reasonEn: 'Commonly required together for job onboarding and tenders.',
      reasonSw: 'Mara nyingi vinahitajika pamoja kwa kazi mpya au zabuni.',
      serviceId: 'kra-pin-new',
    },
  ],
  'brs-name-search': [
    {
      labelEn: 'KRA PIN & eCitizen Account',
      labelSw: 'KRA PIN na Akaunti ya eCitizen',
      reasonEn: 'Required to reserve and register a business name on eCitizen.',
      reasonSw: 'Vinahitajika kuhifadhi na kusajili jina la biashara kwenye eCitizen.',
      serviceId: 'kra-pin-new',
    },
  ],
};

export function getServicePrerequisites(serviceId: string): PrerequisiteHint[] {
  return PREREQUISITE_MAP[serviceId] ?? [];
}

export type DocPrepGroup = 'original' | 'photocopy' | 'digital' | 'other';

export function classifyDocPrepGroup(label: string): DocPrepGroup {
  const lower = label.toLowerCase();
  if (lower.includes('photocopy') || lower.includes('photocopies') || lower.includes('copy') || lower.includes('copies') || lower.includes('nakala') || lower.includes('fotokopi')) {
    return 'photocopy';
  }
  if (
    lower.includes('ecitizen') ||
    lower.includes('itax') ||
    lower.includes('m-pesa') ||
    lower.includes('mpesa') ||
    lower.includes('receipt') ||
    lower.includes('risiti') ||
    lower.includes('phone') ||
    lower.includes('simu') ||
    lower.includes('email') ||
    lower.includes('otp') ||
    lower.includes('portal') ||
    lower.includes('online') ||
    lower.includes('appointment') ||
    lower.includes('invoice') ||
    lower.includes('ankara')
  ) {
    return 'digital';
  }
  if (
    lower.includes('original') ||
    lower.includes('halisi') ||
    lower.includes('national id') ||
    lower.includes('kitambulisho') ||
    lower.includes('birth certificate') ||
    lower.includes('cheti cha kuzaliwa') ||
    lower.includes('passport') ||
    lower.includes('pasipoti') ||
    lower.includes('police abstract') ||
    lower.includes('waiting card')
  ) {
    return 'original';
  }
  return 'other';
}

export function buildMapsDirectionsUrl(centreName: string, location: string): string {
  const query = [centreName, location, 'Kenya'].filter(Boolean).join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

