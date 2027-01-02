export interface CharterStandard {
  id: string;
  category: string;
  requirement: string;
  timeline: string;
  fee: string;
  channel: string;
}

export interface CharterServiceItem {
  id: string;
  name: string;
  summary: string;
  requirements: string[];
  timeline: string;
  fee: string;
  paymentChannel: 'Free' | 'eCitizen (Cashless)' | 'Statutory / eCitizen' | 'Employer / Statutory';
  notes?: string;
  keywords: string[];
}

export interface CharterDepartment {
  id: string;
  code: string;
  name: string;
  agency: string;
  summary: string;
  typicalHours: string;
  matchKeywords: string[];
  services: CharterServiceItem[];
}

export interface ResolvedServiceRequirement {
  serviceName: string;
  requirements: string[];
  timeline: string;
  fee: string;
  paymentChannel: CharterServiceItem['paymentChannel'];
  summary?: string;
  notes?: string;
  matchedFromCharter: boolean;
  agencyCode?: string;
  agencyName?: string;
}

export const HUDUMA_CONTACT_CHANNELS = {
  helpline: '1919',
  whatsapp: '0747 191919',
  portal: 'https://www.ecitizen.go.ke',
  website: 'https://www.hudumakenya.go.ke',
  hours: 'Monday – Friday, 8:00 AM – 5:00 PM (excluding public holidays)',
} as const;

/**
 * Official Huduma Kenya Service Delivery Charter standards for
 * citizen inquiries, correspondence, complaints, and information requests.
 */
export const HUDUMA_CHARTER_STANDARDS: readonly CharterStandard[] = [
  {
    id: 'walk-in',
    category: 'Walk-in inquiries',
    requirement: 'Visit any Huduma Centre reception or service counter',
    timeline: 'Immediate (within 1 minute)',
    fee: 'Free',
    channel: 'In person',
  },
  {
    id: 'helpline',
    category: 'Phone calls (1919)',
    requirement: 'Call the Huduma Contact Centre via mobile or landline',
    timeline: 'Within 15 seconds (3 rings)',
    fee: 'Free (standard carrier rates may apply)',
    channel: 'Phone · 1919',
  },
  {
    id: 'digital-inquiry',
    category: 'Email & social channels',
    requirement: 'Submit an inquiry via official Huduma Kenya email, WhatsApp, or social accounts',
    timeline: 'Within 1 working day',
    fee: 'Free',
    channel: 'Official digital channels',
  },
  {
    id: 'letters',
    category: 'Written correspondence',
    requirement: 'Submit a signed formal letter with return contact details',
    timeline: 'Within 5 working days',
    fee: 'Free',
    channel: 'Registry / Mail',
  },
  {
    id: 'complaints',
    category: 'Complaints & grievances',
    requirement: 'Verbal or written report (with counter, date, and issue details)',
    timeline: 'Acknowledged in 3 days · Resolved in 14 working days',
    fee: 'Free',
    channel: 'Customer Care desk / 1919',
  },
  {
    id: 'ati',
    category: 'Access to information requests',
    requirement: 'Formal written request specifying the public record sought',
    timeline: 'Up to 21 days',
    fee: 'Free',
    channel: 'Formal request',
  },
];

/**
 * Huduma Kenya departments and counter services with per-service requirements,
 * Service Delivery Charter turnaround timelines, and official fee structures.
 */
export const HUDUMA_CHARTER_DEPARTMENTS: readonly CharterDepartment[] = [
  {
    id: 'nrb',
    code: 'NRB',
    name: 'National Registration Bureau',
    agency: 'State Department for Immigration & Citizen Services',
    summary: 'Issuance, replacement, updates, and collection of Kenyan National Identity Cards.',
    typicalHours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    matchKeywords: ['nrb', 'national registration', 'national id', 'id card', 'identity', 'maisha'],
    services: [
      {
        id: 'nrb-new-id',
        name: 'First-time National ID application',
        summary: 'Registration for Kenyan citizens who have attained 18 years of age.',
        requirements: [
          'Original Birth Certificate (or baptism/school leaving certificate as supporting proof)',
          'Copies of parents’ National ID cards (where available)',
          'Completed ID application form (Form 136) filled at the counter',
          'In-person biometric fingerprint and passport photo capture',
        ],
        timeline: '10 – 21 working days',
        fee: 'Free',
        paymentChannel: 'Free',
        notes: 'A waiting card is issued immediately after biometrics.',
        keywords: ['first', 'new', 'initial', '18', 'maisha', 'new id', 'apply'],
      },
      {
        id: 'nrb-replacement',
        name: 'Replacement of lost or damaged ID',
        summary: 'Duplicate National ID issuance for lost, stolen, mutilated, or defaced cards.',
        requirements: [
          'Original Police Abstract (mandatory for lost or stolen ID)',
          'Damaged card or photocopy of previous ID (if available)',
          'Birth Certificate copy for identity confirmation',
          'eCitizen payment receipt / invoice confirmation',
        ],
        timeline: '10 – 21 working days',
        fee: 'Ksh 1,000',
        paymentChannel: 'eCitizen (Cashless)',
        notes: 'Strictly cashless payment via eCitizen M-Pesa/bank channels.',
        keywords: ['replace', 'replacement', 'lost', 'duplicate', 'damaged', 'defaced', 'stolen'],
      },
      {
        id: 'nrb-change-particulars',
        name: 'Change of particulars / correction',
        summary: 'Correction of name, date of birth, place of birth, or marital status on ID records.',
        requirements: [
          'Current original National ID card',
          'Deed Poll / Kenya Gazette notice (for legal name change) or Marriage Certificate (for spouse name)',
          'Supporting Birth Certificate matching corrected details',
          'eCitizen payment receipt',
        ],
        timeline: '14 – 30 working days',
        fee: 'Ksh 1,000',
        paymentChannel: 'eCitizen (Cashless)',
        keywords: ['change', 'particulars', 'correction', 'name', 'amend', 'marital', 'update'],
      },
      {
        id: 'nrb-collection',
        name: 'Collection of processed National ID',
        summary: 'Pickup of printed National Identity Cards at the issuing Huduma Centre.',
        requirements: [
          'Original waiting card issued during application',
          'SMS collection notification (confirming card is ready at this centre)',
        ],
        timeline: 'Same day (5 – 15 minutes)',
        fee: 'Free',
        paymentChannel: 'Free',
        keywords: ['collect', 'collection', 'pickup', 'pick up', 'ready', 'status'],
      },
    ],
  },
  {
    id: 'crs',
    code: 'CRS',
    name: 'Civil Registration Services',
    agency: 'State Department for Immigration & Citizen Services',
    summary: 'Registration and issuance of Birth and Death Certificates and record amendments.',
    typicalHours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    matchKeywords: ['crs', 'civil registration', 'birth certificate', 'death certificate', 'births', 'deaths'],
    services: [
      {
        id: 'crs-birth',
        name: 'Birth Certificate application',
        summary: 'Issuance of an official certificate for a registered birth (within 6 months).',
        requirements: [
          'Original Birth Notification issued by hospital, clinic, or Assistant Chief',
          'Copies of both parents’ National ID cards (or mother’s ID where applicable)',
          'Maternal / Child Health (MCH) clinic card',
          'eCitizen application reference and payment receipt',
        ],
        timeline: '3 – 5 working days',
        fee: 'Ksh 50 – 500',
        paymentChannel: 'Statutory / eCitizen',
        notes: 'Exact statutory fee depends on timely vs. late registration category.',
        keywords: ['birth', 'new birth', 'birth cert', 'birth certificate'],
      },
      {
        id: 'crs-late-birth',
        name: 'Late Birth Registration (over 6 months)',
        summary: 'Registration for births not recorded within the first six months.',
        requirements: [
          'Hospital Birth Notification or baptism/immunisation clinic card',
          'Parents’ National ID copies',
          'School leaving certificate or letter from Chief confirming birth details',
          'Completed Late Registration form (Form B3) & eCitizen receipt',
        ],
        timeline: '5 – 14 working days',
        fee: 'Ksh 150 – 500',
        paymentChannel: 'Statutory / eCitizen',
        keywords: ['late birth', 'late registration', 'b3', 'delayed'],
      },
      {
        id: 'crs-death',
        name: 'Death Certificate application',
        summary: 'Official certification of a death recorded in a health facility or community.',
        requirements: [
          'Original Burial Permit or hospital death notification',
          'Original National ID of the deceased (surrendered for cancellation)',
          'Copy of the next-of-kin / applicant’s National ID card',
          'Chief’s letter (for deaths occurring outside a health facility)',
          'eCitizen payment receipt',
        ],
        timeline: '3 – 5 working days',
        fee: 'Ksh 50 – 500',
        paymentChannel: 'Statutory / eCitizen',
        keywords: ['death', 'death cert', 'death certificate', 'burial'],
      },
      {
        id: 'crs-amendment',
        name: 'Correction / duplicate certificate',
        summary: 'Re-issuance of lost certificates or correction of clerical errors.',
        requirements: [
          'Copy of existing Birth/Death Certificate or entry number',
          'Applicant’s original National ID card',
          'Sworn affidavit / documentary proof supporting any amendment',
          'eCitizen payment receipt',
        ],
        timeline: '5 – 10 working days',
        fee: 'Ksh 50 – 500',
        paymentChannel: 'Statutory / eCitizen',
        keywords: ['correction', 'amend', 'duplicate', 'reprint', 'lost birth'],
      },
    ],
  },
  {
    id: 'immigration',
    code: 'IMM',
    name: 'Directorate of Immigration Services',
    agency: 'State Department for Immigration & Citizen Services',
    summary: 'e-Passport applications, biometric enrolment, renewals, collections, and travel permits.',
    typicalHours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    matchKeywords: ['immigration', 'passport', 'e-passport', 'travel permit', 'visa'],
    services: [
      {
        id: 'imm-new-passport',
        name: 'New e-Passport application & biometrics',
        summary: 'First-time biometric Kenyan e-Passport enrolment (after eCitizen booking).',
        requirements: [
          'Printed eCitizen passport application form (Form 19) & appointment slip',
          'eCitizen payment invoice and receipt',
          'Original and photocopy of National ID card',
          'Original and photocopy of Birth Certificate',
          'Copy of recommender’s National ID and signed recommender section',
          'Copy of parents’ National ID cards (for minors or verification)',
        ],
        timeline: '10 – 21 working days',
        fee: 'From Ksh 7,500 (34-page)',
        paymentChannel: 'eCitizen (Cashless)',
        notes: 'Fees vary by booklet size (34, 50, or 66 pages) as billed on eCitizen.',
        keywords: ['new passport', 'e-passport', 'passport application', 'biometric', 'first passport'],
      },
      {
        id: 'imm-renewal',
        name: 'Passport renewal or replacement',
        summary: 'Renewal of expired/full passport or replacement of lost/mutilated passport.',
        requirements: [
          'Printed eCitizen renewal form & appointment booking slip',
          'Previous original passport (for expired/full renewal)',
          'Police Abstract & sworn affidavit (for lost or stolen passport)',
          'Original and photocopy of National ID card',
          'eCitizen payment receipt',
        ],
        timeline: '10 – 21 working days',
        fee: 'Per eCitizen schedule',
        paymentChannel: 'eCitizen (Cashless)',
        keywords: ['renewal', 'renew', 'expired', 'full passport', 'lost passport', 'replace passport'],
      },
      {
        id: 'imm-collection',
        name: 'Collection of ready e-Passport',
        summary: 'In-person collection after receiving SMS notification.',
        requirements: [
          'Original National ID card',
          'SMS collection notification and eCitizen tracking slip',
          'Old passport (if renewing, presented for cancellation)',
        ],
        timeline: 'Same day (10 – 20 minutes)',
        fee: 'Free',
        paymentChannel: 'Free',
        keywords: ['collect', 'collection', 'pickup', 'ready passport'],
      },
      {
        id: 'imm-temp-permit',
        name: 'Temporary Permit / EA travel pass',
        summary: 'Guidance and issuance support for regional East African travel documents.',
        requirements: [
          'Original and photocopy of National ID card',
          'eCitizen application form & payment receipt',
          'Birth Certificate (for accompanying minors)',
        ],
        timeline: '1 – 3 working days',
        fee: 'Per eCitizen schedule',
        paymentChannel: 'eCitizen (Cashless)',
        keywords: ['temporary', 'permit', 'east african', 'travel pass'],
      },
    ],
  },
  {
    id: 'kra',
    code: 'KRA',
    name: 'Kenya Revenue Authority',
    agency: 'KRA iTax Support Desk',
    summary: 'KRA PIN registration, retrieval, iTax resets, Tax Compliance Certificates, and return filing.',
    typicalHours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    matchKeywords: ['kra', 'kenya revenue', 'itax', 'tax', 'pin', 'tcc', 'compliance'],
    services: [
      {
        id: 'kra-pin-new',
        name: 'New KRA PIN registration',
        summary: 'First-time individual PIN registration on the iTax portal.',
        requirements: [
          'Original National ID card (or passport for non-citizens)',
          'Active Kenyan mobile phone number (for OTP verification)',
          'Valid personal email address',
        ],
        timeline: 'Instant – 1 working day',
        fee: 'Free',
        paymentChannel: 'Free',
        keywords: ['pin registration', 'new pin', 'kra pin', 'register pin'],
      },
      {
        id: 'kra-pin-reset',
        name: 'PIN retrieval & iTax email / password reset',
        summary: 'Recovery of lost KRA PIN certificate, email update, or locked iTax login.',
        requirements: [
          'Original National ID card',
          'New active email address (if changing registered email)',
          'Active registered mobile number for OTP confirmation',
        ],
        timeline: 'Instant – 1 working day',
        fee: 'Free',
        paymentChannel: 'Free',
        keywords: ['reset', 'password', 'email', 'retrieval', 'retrieve', 'itax', 'lost pin'],
      },
      {
        id: 'kra-tcc',
        name: 'Tax Compliance Certificate (TCC)',
        summary: 'Application and status follow-up for individual Tax Compliance Certificates.',
        requirements: [
          'Active KRA PIN and iTax access',
          'Original National ID card',
          'All prior annual returns filed with no outstanding penalties or arrears',
        ],
        timeline: 'Instant – 3 working days',
        fee: 'Free (no arrears required)',
        paymentChannel: 'Free',
        notes: 'Confirm current statutory charges on iTax if special clearances apply.',
        keywords: ['tcc', 'tax compliance', 'compliance certificate', 'clearance'],
      },
      {
        id: 'kra-returns',
        name: 'Filing nil & employment income returns',
        summary: 'Assisted submission of annual tax returns and PRN payment slip generation.',
        requirements: [
          'KRA PIN and iTax password',
          'P9 form from employer (for salaried employees)',
          'Original National ID card',
        ],
        timeline: 'Same day (10 – 20 minutes)',
        fee: 'Free',
        paymentChannel: 'Free',
        keywords: ['return', 'nil return', 'p9', 'filing', 'prn', 'payment slip'],
      },
    ],
  },
  {
    id: 'ntsa',
    code: 'NTSA',
    name: 'National Transport & Safety Authority',
    agency: 'NTSA Service Desk',
    summary: 'Smart driving licences, renewals, vehicle searches, logbook transfers, and inspections.',
    typicalHours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    matchKeywords: ['ntsa', 'transport', 'driving licence', 'driving license', 'logbook', 'smart dl', 'vehicle'],
    services: [
      {
        id: 'ntsa-dl-renewal',
        name: 'Driving Licence renewal & Smart DL biometrics',
        summary: 'Renewal of driving licence and enrolment/collection of Smart Driving Licence.',
        requirements: [
          'Original National ID card',
          'Previous / expired Driving Licence (for renewal)',
          'Active eCitizen / NTSA portal account & mobile number',
          'eCitizen payment receipt (paid cashless via portal)',
        ],
        timeline: 'Instant (renewal slip) · 2 – 4 weeks (Smart DL card)',
        fee: 'Per eCitizen schedule',
        paymentChannel: 'eCitizen (Cashless)',
        keywords: ['dl', 'driving', 'smart', 'licence', 'license', 'renewal', 'biometric'],
      },
      {
        id: 'ntsa-duplicate-dl',
        name: 'Duplicate Driving Licence',
        summary: 'Replacement of a lost, stolen, or damaged driving licence.',
        requirements: [
          'Original Police Abstract (for lost/stolen DL)',
          'Original National ID card',
          'Copy of old DL or licence number (if available)',
          'eCitizen payment receipt',
        ],
        timeline: '1 – 14 working days',
        fee: 'Per eCitizen schedule',
        paymentChannel: 'eCitizen (Cashless)',
        keywords: ['duplicate', 'lost dl', 'replace dl'],
      },
      {
        id: 'ntsa-vehicle-search',
        name: 'Motor vehicle search & copy of records',
        summary: 'Official verification of vehicle ownership, chassis, and encumbrances.',
        requirements: [
          'Vehicle registration number plate',
          'Applicant’s National ID & active eCitizen account',
          'eCitizen payment receipt',
        ],
        timeline: 'Instant – 1 working day',
        fee: 'Ksh 550',
        paymentChannel: 'eCitizen (Cashless)',
        keywords: ['search', 'copy of records', 'motor vehicle', 'chassis', 'verification'],
      },
      {
        id: 'ntsa-transfer',
        name: 'Logbook transfer & inspection booking',
        summary: 'Transfer of motor vehicle ownership or scheduling statutory inspections.',
        requirements: [
          'Original logbook and seller/buyer National ID & KRA PIN details',
          'Signed sale agreement / transfer form',
          'Active eCitizen / NTSA TIMS accounts for both parties',
          'eCitizen payment receipt',
        ],
        timeline: '1 – 7 working days',
        fee: 'Per eCitizen schedule',
        paymentChannel: 'eCitizen (Cashless)',
        keywords: ['logbook', 'transfer', 'inspection', 'tims', 'ownership'],
      },
    ],
  },
  {
    id: 'sha',
    code: 'SHA',
    name: 'Social Health Authority',
    agency: 'Ministry of Health · SHA / SHIF',
    summary: 'Universal health coverage registration, dependent management, and contribution inquiries.',
    typicalHours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    matchKeywords: ['sha', 'shif', 'nhif', 'social health', 'health insurance', 'medical'],
    services: [
      {
        id: 'sha-register',
        name: 'New SHA / SHIF member registration',
        summary: 'Individual or household registration under the Social Health Insurance Fund.',
        requirements: [
          'Original National ID card (or Birth Certificate for minors)',
          'Active Kenyan mobile phone number registered in your name',
          'Biometric confirmation at the counter (if required)',
        ],
        timeline: 'Instant (same visit)',
        fee: 'Free registration',
        paymentChannel: 'Free',
        notes: 'Statutory monthly contributions apply per SHA regulations after registration.',
        keywords: ['register', 'registration', 'new member', 'shif', 'sha', 'nhif', 'enrol'],
      },
      {
        id: 'sha-dependents',
        name: 'Adding or updating dependents',
        summary: 'Registering spouse or children under a principal household account.',
        requirements: [
          'Principal member’s original National ID card',
          'Spouse’s National ID card & Marriage Certificate / affidavit',
          'Children’s Birth Certificates or Birth Notifications',
        ],
        timeline: 'Same day (10 – 20 minutes)',
        fee: 'Free',
        paymentChannel: 'Free',
        keywords: ['dependent', 'spouse', 'child', 'family', 'add'],
      },
      {
        id: 'sha-status',
        name: 'Contribution status & benefit inquiries',
        summary: 'Statement checks, facility selection, arrears review, and claims guidance.',
        requirements: [
          'Original National ID card',
          'Registered mobile number for OTP verification',
        ],
        timeline: 'Immediate (5 – 10 minutes)',
        fee: 'Free',
        paymentChannel: 'Free',
        keywords: ['status', 'contribution', 'benefit', 'claim', 'statement', 'hospital', 'facility'],
      },
    ],
  },
  {
    id: 'nssf',
    code: 'NSSF',
    name: 'National Social Security Fund',
    agency: 'NSSF Kenya',
    summary: 'Employee and voluntary member registration, statements, and benefit claim verification.',
    typicalHours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    matchKeywords: ['nssf', 'social security', 'pension', 'retirement'],
    services: [
      {
        id: 'nssf-employee',
        name: 'Employee / voluntary member registration',
        summary: 'Issuance of an NSSF membership number for formal or self-employed members.',
        requirements: [
          'Original National ID card (or valid passport)',
          'Employer introduction letter (for formal employees)',
          'Active Kenyan mobile phone number and email address',
        ],
        timeline: 'Instant – 1 working day',
        fee: 'Free registration',
        paymentChannel: 'Free',
        notes: 'Voluntary members begin statutory/flexible contributions via M-Pesa paybill after signup.',
        keywords: ['register', 'registration', 'member', 'employee', 'voluntary', 'card'],
      },
      {
        id: 'nssf-statement',
        name: 'Member statement & contribution check',
        summary: 'Printing and verification of member contribution histories.',
        requirements: [
          'Original National ID card',
          'NSSF membership number (if known)',
        ],
        timeline: 'Immediate (5 – 10 minutes)',
        fee: 'Free',
        paymentChannel: 'Free',
        keywords: ['statement', 'balance', 'contribution', 'print', 'history'],
      },
      {
        id: 'nssf-claims',
        name: 'Benefit claims submission & verification',
        summary: 'Document verification and intake for age, invalidity, or survivor benefits.',
        requirements: [
          'Original National ID card and NSSF membership card/number',
          'Bank details / stamped bank slip or EFT form',
          'Employer exit letter (where applicable)',
          'Supporting certificates (e.g., Death Certificate for survivor claims)',
        ],
        timeline: 'Intake same day · Processing 14 – 30 working days',
        fee: 'Free',
        paymentChannel: 'Free',
        keywords: ['claim', 'benefit', 'pension', 'withdrawal', 'retire', 'survivor'],
      },
    ],
  },
  {
    id: 'dci',
    code: 'DCI',
    name: 'Directorate of Criminal Investigations',
    agency: 'National Police Service · DCI',
    summary: 'Digital fingerprinting and processing guidance for Police Clearance Certificates.',
    typicalHours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    matchKeywords: ['dci', 'good conduct', 'police clearance', 'fingerprint', 'criminal investigations'],
    services: [
      {
        id: 'dci-good-conduct',
        name: 'Police Clearance Certificate (Good Conduct)',
        summary: 'Live digital fingerprint capture after submitting application on eCitizen.',
        requirements: [
          'Printed eCitizen Police Clearance application form (Form C24)',
          'Printed eCitizen payment invoice / receipt confirmation',
          'Original National ID card (plus one clear photocopy)',
          'Original Birth Certificate (for applicants under 18 years, if applicable)',
        ],
        timeline: '7 – 14 working days (tracked on eCitizen)',
        fee: 'Ksh 1,050',
        paymentChannel: 'eCitizen (Cashless)',
        notes: 'Fee includes statutory eCitizen convenience charge; no cash accepted at the desk.',
        keywords: ['good conduct', 'police clearance', 'clearance', 'fingerprint', 'pcc', 'c24'],
      },
      {
        id: 'dci-renewal',
        name: 'Renewal / status follow-up',
        summary: 'Checking pending eCitizen clearance applications or re-applying after expiry.',
        requirements: [
          'Original National ID card',
          'eCitizen application reference number',
          'New payment receipt (for expired certificate renewal)',
        ],
        timeline: 'Status: Immediate · Renewal: 7 – 14 working days',
        fee: 'Status: Free · Renewal: Ksh 1,050',
        paymentChannel: 'eCitizen (Cashless)',
        keywords: ['renew', 'renewal', 'status', 'follow up', 'pending', 'track'],
      },
    ],
  },
  {
    id: 'helb',
    code: 'HELB',
    name: 'Higher Education Loans Board',
    agency: 'HELB Student & Clearance Desk',
    summary: 'Student loan guidance, clearance certificates, repayment statements, and account updates.',
    typicalHours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    matchKeywords: ['helb', 'higher education', 'student loan', 'loan clearance'],
    services: [
      {
        id: 'helb-clearance',
        name: 'HELB Compliance / Clearance Certificate',
        summary: 'Issuance support for loan clearance certificates required for employment/appointments.',
        requirements: [
          'Original National ID card',
          'Active HELB portal account & KRA PIN',
          'Zero arrears / proof of active repayment or non-beneficiary status',
        ],
        timeline: 'Instant – 3 working days',
        fee: 'Free (non-beneficiary) · Portal fees if applicable',
        paymentChannel: 'eCitizen (Cashless)',
        keywords: ['clearance', 'compliance', 'certificate'],
      },
      {
        id: 'helb-statement',
        name: 'Loan repayment statement & portal support',
        summary: 'Repayment balance checks, payment allocation, and account unlock assistance.',
        requirements: [
          'Original National ID card',
          'HELB account number or university admission details',
          'M-Pesa / bank payment reference (if reconciling a payment)',
        ],
        timeline: 'Immediate – 2 working days',
        fee: 'Free',
        paymentChannel: 'Free',
        keywords: ['statement', 'repayment', 'balance', 'loan', 'application', 'unlock'],
      },
    ],
  },
  {
    id: 'brs',
    code: 'BRS / AG',
    name: 'Business Registration & Attorney General',
    agency: 'BRS / Office of the Attorney General',
    summary: 'Business name searches, registration guidance, and civil marriage inquiries.',
    typicalHours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    matchKeywords: ['brs', 'business', 'attorney general', 'ag', 'marriage', 'company', 'registration'],
    services: [
      {
        id: 'brs-name-search',
        name: 'Business name search & registration',
        summary: 'Guidance on reserving and registering sole proprietorships or partnerships via eCitizen.',
        requirements: [
          'Original National ID card & KRA PIN of proprietor(s)',
          '3 proposed business names (in order of preference)',
          'Active email address and mobile phone number',
          'eCitizen payment receipt',
        ],
        timeline: '1 – 3 working days',
        fee: 'Ksh 950 (standard name registration)',
        paymentChannel: 'eCitizen (Cashless)',
        keywords: ['business', 'name search', 'register business', 'company', 'sole'],
      },
      {
        id: 'ag-marriage',
        name: 'Civil marriage notice & inquiries',
        summary: 'Information and filing checklist for civil marriage certificates and searches.',
        requirements: [
          'Original National ID cards / passports of both parties',
          'Copy of Birth Certificates',
          '1 coloured passport-size photo each',
          'Death Certificate / Divorce Decree (if widowed or divorced)',
        ],
        timeline: '21-day statutory notice period',
        fee: 'Per AG / eCitizen schedule',
        paymentChannel: 'eCitizen (Cashless)',
        keywords: ['marriage', 'civil marriage', 'wedding', 'ag', 'attorney'],
      },
    ],
  },
  {
    id: 'ufaa',
    code: 'UFAA',
    name: 'Unclaimed Financial Assets Authority',
    agency: 'UFAA Kenya',
    summary: 'Searching and filing claims for unclaimed bank balances, shares, and dividends.',
    typicalHours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    matchKeywords: ['ufaa', 'unclaimed', 'assets', 'dividend'],
    services: [
      {
        id: 'ufaa-search',
        name: 'Unclaimed asset search',
        summary: 'Check whether unclaimed funds exist in your name or a deceased relative’s name.',
        requirements: [
          'Original National ID card',
          'Full name(s) and previous ID/passport numbers (if searching for another record)',
        ],
        timeline: 'Immediate (5 – 10 minutes)',
        fee: 'Free',
        paymentChannel: 'Free',
        keywords: ['search', 'check', 'unclaimed', 'asset'],
      },
      {
        id: 'ufaa-claim',
        name: 'Claim filing & document verification',
        summary: 'Submission of official ownership documents for payout processing.',
        requirements: [
          'Original National ID card & KRA PIN copy',
          'Stamped bank details or M-Pesa confirmation',
          'Grant of Probate / Letters of Administration & Death Certificate (for estate claims)',
        ],
        timeline: 'Verification same day · Payout per statutory SLA',
        fee: 'Free',
        paymentChannel: 'Free',
        keywords: ['claim', 'payout', 'verify', 'estate'],
      },
    ],
  },
  {
    id: 'nea',
    code: 'NEA',
    name: 'National Employment Authority',
    agency: 'NEA Kenya',
    summary: 'Job seeker registration, career placement guidance, and employer registration.',
    typicalHours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    matchKeywords: ['nea', 'employment', 'job', 'career', 'labour'],
    services: [
      {
        id: 'nea-jobseeker',
        name: 'Job seeker registration',
        summary: 'Official registration on the NEA Integrated Management Information System.',
        requirements: [
          'Original National ID card',
          'Copies of academic & professional certificates',
          'Updated CV (digital or printed copy)',
          'Active phone number and email address',
        ],
        timeline: 'Instant – same day',
        fee: 'Free',
        paymentChannel: 'Free',
        keywords: ['job', 'register', 'seeker', 'cv', 'employment'],
      },
    ],
  },
  {
    id: 'lands',
    code: 'LANDS',
    name: 'Ministry of Lands / ArdhiSasa',
    agency: 'State Department for Lands & Physical Planning',
    summary: 'Official land search guidance, ArdhiSasa onboarding, and title status inquiries.',
    typicalHours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    matchKeywords: ['land', 'lands', 'ardhisasa', 'title deed', 'stamp duty', 'parcel'],
    services: [
      {
        id: 'lands-search',
        name: 'Official land search & ArdhiSasa support',
        summary: 'Onboarding onto ArdhiSasa and checking parcel/title registration records.',
        requirements: [
          'Parcel number / Title Deed copy',
          'Applicant’s original National ID card & KRA PIN',
          'Active mobile number linked to eCitizen / ArdhiSasa',
          'eCitizen payment receipt',
        ],
        timeline: '1 – 5 working days',
        fee: 'Ksh 500 (official search)',
        paymentChannel: 'eCitizen (Cashless)',
        keywords: ['search', 'title', 'parcel', 'ardhisasa', 'land'],
      },
    ],
  },
  {
    id: 'customer-care',
    code: 'CARE',
    name: 'Huduma Customer Care & Reception',
    agency: 'Huduma Kenya Secretariat',
    summary: 'General inquiries, counter routing, appointment help, complaints, and charter info.',
    typicalHours: 'Mon – Fri, 8:00 AM – 5:00 PM',
    matchKeywords: ['huduma', 'customer care', 'reception', 'general', 'information', 'help desk', 'complaints'],
    services: [
      {
        id: 'care-inquiry',
        name: 'General inquiry & counter routing',
        summary: 'Guidance on which counter handles your request and what documents to carry.',
        requirements: [
          'No documents required — just state the service you need',
        ],
        timeline: 'Immediate (within 1 minute)',
        fee: 'Free',
        paymentChannel: 'Free',
        keywords: ['inquiry', 'general', 'counter', 'directions', 'help', 'info'],
      },
      {
        id: 'care-complaint',
        name: 'Complaints, compliments & escalation',
        summary: 'Report service delays, missing information, or unauthorized fee requests.',
        requirements: [
          'Description of the issue, date, and counter/agency involved (optional contact for follow-up)',
        ],
        timeline: 'Ack: 3 days · Resolution: 14 working days',
        fee: 'Free',
        paymentChannel: 'Free',
        notes: 'Also reachable anytime via 1919 or WhatsApp 0747 191919.',
        keywords: ['complaint', 'feedback', 'grievance', 'escalate', 'report', 'compliment'],
      },
    ],
  },
];

const DEFAULT_REQUIREMENTS = [
  'Original National ID card (or valid passport for non-citizens)',
  'Active Kenyan mobile phone number for OTP/SMS updates',
  'eCitizen application slip or payment receipt (if statutory fees apply)',
  'Confirm any extra supporting documents at Customer Care or helpline 1919 before visiting',
];

function normalizeText(value?: string | null): string {
  return (value || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Matches a database department/counter against the official Huduma Kenya Service Charter catalog.
 */
export function matchCharterDepartment(input: {
  name?: string | null;
  shortCode?: string | null;
  slug?: string | null;
  description?: string | null;
}): CharterDepartment | null {
  const codeNorm = normalizeText(input.shortCode);
  const nameNorm = normalizeText(input.name);
  const slugNorm = normalizeText(input.slug);
  const descNorm = normalizeText(input.description);

  // 1. Exact short code match first
  if (codeNorm) {
    const exactCode = HUDUMA_CHARTER_DEPARTMENTS.find(
      (d) =>
        normalizeText(d.code) === codeNorm ||
        d.code
          .toLowerCase()
          .split('/')
          .map((s) => s.trim())
          .includes(codeNorm),
    );
    if (exactCode) return exactCode;
  }

  // 2. Strong keyword scoring on name, slug, then description
  let best: {dept: CharterDepartment; score: number} | null = null;
  for (const dept of HUDUMA_CHARTER_DEPARTMENTS) {
    let score = 0;
    if (nameNorm && normalizeText(dept.name) === nameNorm) score += 20;
    for (const kw of dept.matchKeywords) {
      const k = normalizeText(kw);
      if (!k) continue;
      if (nameNorm.includes(k)) score += 6 + Math.min(k.length / 4, 4);
      else if (slugNorm.includes(k)) score += 4;
      else if (descNorm.includes(k)) score += 1.5;
    }
    if (score >= 4 && (!best || score > best.score)) {
      best = {dept, score};
    }
  }

  return best?.dept ?? null;
}

/**
 * Finds the best matching charter service for a given free-text service name.
 */
export function findCharterService(
  serviceName: string,
  deptHint?: CharterDepartment | null,
): {service: CharterServiceItem; dept: CharterDepartment} | null {
  const norm = normalizeText(serviceName);
  if (!norm) return null;

  const pools = deptHint
    ? [deptHint, ...HUDUMA_CHARTER_DEPARTMENTS.filter((d) => d.id !== deptHint.id)]
    : [...HUDUMA_CHARTER_DEPARTMENTS];

  let best: {service: CharterServiceItem; dept: CharterDepartment; score: number} | null = null;

  for (let pIdx = 0; pIdx < pools.length; pIdx += 1) {
    const dept = pools[pIdx];
    const deptBonus = deptHint && pIdx === 0 ? 5 : 0;

    for (const svc of dept.services) {
      const svcNorm = normalizeText(svc.name);
      let score = 0;

      if (svcNorm === norm) score += 30;
      else if (svcNorm.includes(norm) || norm.includes(svcNorm)) score += 12;

      for (const kw of svc.keywords) {
        const k = normalizeText(kw);
        if (k && norm.includes(k)) {
          score += 5 + Math.min(k.length / 3, 3);
        }
      }

      // Token overlap
      const normWords = new Set(norm.split(' ').filter((w) => w.length >= 3));
      const svcWords = svcNorm.split(' ').filter((w) => w.length >= 3);
      for (const w of svcWords) {
        if (normWords.has(w)) score += 2.5;
      }

      if (score >= 5) {
        const total = score + deptBonus;
        if (!best || total > best.score) {
          best = {service: svc, dept, score: total};
        }
      }
    }
  }

  return best ? {service: best.service, dept: best.dept} : null;
}

/**
 * Resolves requirements, timeline, and fee for every service string listed at a counter.
 * Falls back gracefully to standard Huduma Kenya baseline requirements so no service
 * is ever shown without actionable guidance.
 */
export function resolveDepartmentServiceRequirements(
  deptInput: {
    name?: string | null;
    shortCode?: string | null;
    slug?: string | null;
    description?: string | null;
  },
  customServices: string[],
): {
  matchedDept: CharterDepartment | null;
  entries: ResolvedServiceRequirement[];
} {
  const matchedDept = matchCharterDepartment(deptInput);

  if (customServices.length === 0) {
    if (matchedDept) {
      return {
        matchedDept,
        entries: matchedDept.services.map((s) => ({
          serviceName: s.name,
          requirements: s.requirements,
          timeline: s.timeline,
          fee: s.fee,
          paymentChannel: s.paymentChannel,
          summary: s.summary,
          notes: s.notes,
          matchedFromCharter: true,
          agencyCode: matchedDept.code,
          agencyName: matchedDept.name,
        })),
      };
    }
    return {matchedDept: null, entries: []};
  }

  const entries: ResolvedServiceRequirement[] = customServices.map((rawName) => {
    const match = findCharterService(rawName, matchedDept);
    if (match) {
      return {
        serviceName: rawName,
        requirements: match.service.requirements,
        timeline: match.service.timeline,
        fee: match.service.fee,
        paymentChannel: match.service.paymentChannel,
        summary: match.service.summary,
        notes: match.service.notes,
        matchedFromCharter: true,
        agencyCode: match.dept.code,
        agencyName: match.dept.name,
      };
    }
    return {
      serviceName: rawName,
      requirements: DEFAULT_REQUIREMENTS,
      timeline: 'Within 1 working day (inquiry) · Per MDA SLA',
      fee: 'Confirm via eCitizen / counter',
      paymentChannel: 'Statutory / eCitizen',
      notes: 'Huduma Centres are cashless for statutory fees. Ask this desk before traveling.',
      matchedFromCharter: false,
      agencyCode: matchedDept?.code,
      agencyName: matchedDept?.name,
    };
  });

  return {matchedDept, entries};
}

/**
 * Core BETA & Huduma Mandate framing used on the /proposal page.
 */
export const BETA_PROPOSAL_PILLARS = [
  {
    id: 'services',
    title: 'Citizen Services & Access',
    description:
      'Brings pre-visit guidance, requirements, and private desk inquiries straight to ordinary citizens’ phones before they spend fare queuing.',
  },
  {
    id: 'digital-superhighway',
    title: 'Digital Superhighway & e-Government',
    description:
      'Connects physical Huduma Counters to an offline-ready PWA synced with Kenya’s cashless eCitizen standards and Service Charter timelines.',
  },
  {
    id: 'inclusion',
    title: 'Bottom-Up Inclusion',
    description:
      'Built for low-bandwidth devices, voice notes/calls for non-text users, and zero app-store friction via scannable counter QR codes.',
  },
  {
    id: 'transparency',
    title: 'Accountability & Zero Middlemen',
    description:
      'Every inquiry runs in a tracked, audited 1-to-1 channel with official department identities, clear statutory fees, and escalation to 1919.',
  },
] as const;
