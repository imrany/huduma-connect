export type ModerationCategory =
  | 'profanity'
  | 'hate_or_slur'
  | 'harassment_or_threat'
  | 'sexual_explicit'
  | 'evasion'
  | 'profanity_link'
  | 'suspicious_link';

export interface ProfanityCheckResult {
  allowed: boolean;
  reason: string | null;
  category: ModerationCategory | null;
}

export interface TextModerationOptions {
  fieldLabel?: string;
  isPersonName?: boolean;
  allowHost?: string;
}

export interface UrlSafetyOptions {
  fieldLabel?: string;
  allowHost?: string;
}

const MAX_CHECK_LENGTH = 12000;

const HOMOGLYPH_MAP: Record<string, string> = {
  '\u0430': 'a',
  '\u0435': 'e',
  '\u043e': 'o',
  '\u0440': 'p',
  '\u0441': 'c',
  '\u0445': 'x',
  '\u0443': 'y',
  '\u0456': 'i',
  '\u043a': 'k',
  '\u043c': 'm',
  '\u0442': 't',
  '\u0432': 'b',
  '\u03b1': 'a',
  '\u03b5': 'e',
  '\u03bf': 'o',
  '\u03c1': 'p',
  '\u03b9': 'i',
  '\u0192': 'f',
  '\u0444': 'f',
};

const LEET_MAP: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '!': 'i',
  '|': 'i',
  '3': 'e',
  '4': 'a',
  '@': 'a',
  '5': 's',
  '$': 's',
  '7': 't',
  '+': 't',
  '8': 'b',
  '9': 'g',
  '6': 'g',
};

// Safe civic, English, and Kenyan place/person terms that should never trigger false positives.
const SAFE_WORDS = new Set([
  'analyst',
  'analysis',
  'assess',
  'assessed',
  'assessing',
  'assessment',
  'assign',
  'assigned',
  'assignment',
  'assist',
  'assistance',
  'assistant',
  'associate',
  'assumed',
  'assumption',
  'bass',
  'brass',
  'breast',
  'breastfeeding',
  'butter',
  'button',
  'bypass',
  'cassette',
  'chancellor',
  'circumstance',
  'class',
  'classes',
  'classic',
  'classified',
  'classify',
  'classroom',
  'cocktail',
  'cockpit',
  'compass',
  'compassion',
  'concentration',
  'cumberland',
  'dickens',
  'discuss',
  'discussion',
  'document',
  'embarrass',
  'embassy',
  'glass',
  'glasses',
  'grape',
  'grass',
  'harass',
  'harassed',
  'harassing',
  'harassment',
  'hassan',
  'hello',
  'kajiado',
  'kakamega',
  'kamau',
  'kariuki',
  'kilifi',
  'kiprop',
  'kisii',
  'kisumu',
  'kitui',
  'kwale',
  'kumaon',
  'machakos',
  'malindi',
  'mandera',
  'marsabit',
  'mass',
  'massage',
  'massive',
  'mombasa',
  'mutua',
  'mwangi',
  'nairobi',
  'nakuru',
  'njoroge',
  'nyamira',
  'nyandarua',
  'nyeri',
  'ochieng',
  'okoth',
  'otieno',
  'pass',
  'passage',
  'passed',
  'passenger',
  'passing',
  'passion',
  'passport',
  'passports',
  'password',
  'passwords',
  'penal',
  'penalty',
  'scrap',
  'scrape',
  'scrapbook',
  'scunthorpe',
  'sex',
  'sexual',
  'shell',
  'shutter',
  'siaya',
  'therapist',
  'therapy',
  'tithe',
  'title',
  'titles',
  'tusk',
  'tusker',
  'wajir',
  'wambui',
  'wanjiku',
]);

// Words that can legitimately be personal/place surnames in some regions, checked only in non-name fields.
const NON_NAME_ONLY_BLOCKED_WORDS = new Set(['kuma', 'fala', 'bwege']);

// Severe explicit profanity & slurs (whole-token matched after normalization).
const BLOCKED_WORDS = new Set([
  'fuck',
  'fucker',
  'fuckers',
  'fucking',
  'fucked',
  'fucks',
  'fuckwit',
  'fuckface',
  'fuckoff',
  'motherfuck',
  'motherfucker',
  'motherfuckers',
  'motherfucking',
  'mofo',
  'fuk',
  'fuker',
  'fuking',
  'fvck',
  'phuck',
  'phuk',
  'stfu',
  'gtfo',
  'shit',
  'shits',
  'shitty',
  'shitting',
  'bullshit',
  'horseshit',
  'dipshit',
  'shithead',
  'shitface',
  'shithole',
  'bitch',
  'bitches',
  'bitching',
  'bitchy',
  'sonofabitch',
  'asshole',
  'assholes',
  'arsehole',
  'arseholes',
  'asswipe',
  'dumbass',
  'jackass',
  'fatass',
  'smartass',
  'cunt',
  'cunts',
  'cock',
  'cocks',
  'cocksucker',
  'cocksuckers',
  'dickhead',
  'dickheads',
  'dickface',
  'pussy',
  'pussies',
  'whore',
  'whores',
  'slut',
  'sluts',
  'slutty',
  'bastard',
  'bastards',
  'wanker',
  'wankers',
  'twat',
  'twats',
  'douchebag',
  'douchebags',
  'scumbag',
  'scumbags',
  'blowjob',
  'handjob',
  'rimjob',
  'jizz',
  'cumshot',
  'porn',
  'porno',
  'pornography',
  'kys',

  // Severe hate & ableist slurs
  'nigger',
  'niggers',
  'nigga',
  'niggas',
  'faggot',
  'faggots',
  'fag',
  'fags',
  'dyke',
  'tranny',
  'kike',
  'spic',
  'chink',
  'wetback',
  'retard',
  'retards',
  'retarded',

  // Kenyan Swahili / Sheng severe vulgarities & personal slurs
  'kumamako',
  'kumanyoko',
  'kuma',
  'mkundu',
  'mikundu',
  'mboro',
  'mboo',
  'tomba',
  'kutomba',
  'firwa',
  'kufirwa',
  'malaya',
  'pumbavu',
  'mpumbavu',
  'wapumbavu',
  'shenzi',
  'mshenzi',
  'washenzi',
  'mjinga',
  'wajinga',
  'fala',
  'mafala',
  'bwege',
  'mabwege',
  'msenge',
  'wasenge',
]);

const BLOCKED_SKELETONS = new Set(
  Array.from(BLOCKED_WORDS)
    .filter((w) => w.length >= 4)
    .map((w) => collapseRepeatedChars(w)),
);

const MASKED_PROFANITY_PATTERNS: RegExp[] = [
  /\bf[\W_]*(?:[\*#@!$x]+[\W_]*c|u[\W_]*[\*#@!$x]+|[\*#@!$x]{2,})[\W_]*k(?:er|ing|ed|s)?\b/i,
  /\bs[\W_]*h[\W_]*[\*#@!$1i]+[\W_]*t(?:ty|ting|s|head)?\b/i,
  /\bb[\W_]*[\*#@!$1i]+[\W_]*t[\W_]*c[\W_]*h(?:es|ing|y)?\b/i,
  /\ba[\W_]*[\*#@!$s]{2}[\W_]*h[\W_]*o[\W_]*l[\W_]*e(?:s)?\b/i,
  /\bc[\W_]*[\*#@!$u]+[\W_]*n[\W_]*t(?:s)?\b/i,
  /\bp[\W_]*[\*#@!$u]+[\W_]*s[\W_]*s[\W_]*y\b/i,
  /\bd[\W_]*[\*#@!$1]+[\W_]*c[\W_]*k(?:head|face)?\b/i,
  /\bw[\W_]*h[\W_]*[\*#@!$0o]+[\W_]*r[\W_]*e(?:s)?\b/i,
  /\bn[\W_]*[\*#@!$1i]+[\W_]*g[\W_]*g[\W_]*[ae3]r?s?\b/i,
];

interface ContextRule {
  category: ModerationCategory;
  pattern: RegExp;
  reason: string;
}

const CONTEXT_RULES: ContextRule[] = [
  {
    category: 'harassment_or_threat',
    pattern:
      /\b(?:you\s+are|youre|you're|u\s+r|ur|u\s+are|they\s+are|they're|theyre|shut\s+up\s+you|such\s+a|all\s+of\s+you\s+are|(?:these|those)\s+(?:officers|staff|citizens|people|workers|admins|managers)\s+are|this\s+(?:officer|desk|person|user|citizen|admin|manager)\s+is)\s+(?:so\s+|a\s+|an\s+|totally\s+|completely\s+|very\s+)?(?:stupid|dumb|idiot|idiotic|idiots|moron|morons|imbecile|braindead|brain\s+dead|worthless|useless|pathetic|disgusting|trash|garbage|scum|vermin|parasite|loser|losers|clown|clowns|fool|fools|foolish|dimwit|incompetent\s+fool|dog|dogs|pig|pigs|monkey|monkeys|ape|apes|baboon|baboons|cockroach|cockroaches|insect|rat|rats|animal|animals|donkey|goat|prick)\b/i,
    reason: 'contains insulting or dehumanizing language directed at a person or group.',
  },
  {
    category: 'harassment_or_threat',
    pattern:
      /\b(?:wewe\s+ni|nyinyi\s+ni|wote\s+ni|huyu\s+ni)\s+(?:mbwa|ng'?ombe|ngombe|takataka|nyani|punda|mnyama|mwendawazimu|jinga)\b/i,
    reason: 'contains insulting or abusive Swahili/Sheng language.',
  },
  {
    category: 'harassment_or_threat',
    pattern: /\b(?:takataka|mbwa|ng'?ombe|ngombe|nyani)\s+(?:wewe|nyinyi|kabisa)\b/i,
    reason: 'contains insulting or dehumanizing language.',
  },
  {
    category: 'harassment_or_threat',
    pattern: /\b(?:fuck\s+off|piss\s+off|screw\s+you|go\s+to\s+hell|eat\s+shit)\b/i,
    reason: 'contains abusive language.',
  },
  {
    category: 'harassment_or_threat',
    pattern:
      /\b(?:go\s+kill\s+yourself|kill\s+yourself|end\s+your\s+life|go\s+die|hope\s+you\s+die|wish\s+you\s+were\s+dead|drop\s+dead)\b/i,
    reason: 'contains threats or language encouraging harm.',
  },
  {
    category: 'harassment_or_threat',
    pattern:
      /\b(?:i|we|they)\s+(?:will|'ll|am\s+going\s+to|are\s+going\s+to|gonna|should|must)\s+(?:kill|murder|shoot|stab|slaughter|behead|hang|lynch|strangle|beat\s+up|attack|assault|bomb|blow\s+up|burn\s+down)\s+(?:you|u|him|her|them|everyone|everybody|this\s+(?:office|centre|center|building|desk|place)|the\s+(?:staff|officers|citizens|centre|center))\b/i,
    reason: 'contains threatening or violent intent.',
  },
  {
    category: 'harassment_or_threat',
    pattern:
      /\b(?:bomb\s+the\s+(?:centre|center|office|building)|shoot\s+up\s+the|burn\s+this\s+(?:office|centre|center|building|place)\s+down|nitakuua|tutawaua|tutakuchapa|tutachoma\s+(?:hii|ofisi|kituo))\b/i,
    reason: 'contains threatening or violent intent.',
  },
  {
    category: 'hate_or_slur',
    pattern:
      /\b(?:all|those|these)\s+(?:people|tribes|citizens|officers|immigrants|refugees|women|men|muslims|christians)\s+(?:are\s+(?:criminals|thieves|animals|dogs|vermin|trash|garbage|scum|terrorists|cockroaches|subhuman|useless)|must\s+die|should\s+die|get\s+out\s+of\s+(?:kenya|here))\b/i,
    reason: 'contains hateful or dehumanizing generalizations.',
  },
  {
    category: 'hate_or_slur',
    pattern: /\bgo\s+back\s+to\s+your\s+(?:village|tribe|country)\b/i,
    reason: 'contains discriminatory or harassing context.',
  },
  {
    category: 'sexual_explicit',
    pattern:
      /\b(?:send\s+(?:me\s+)?(?:your\s+)?nudes|show\s+(?:me\s+)?your\s+(?:boobs|tits|dick|cock|pussy|naked\s+body)|have\s+sex\s+with\s+me|sleep\s+with\s+me\s+for|sexual\s+favou?rs)\b/i,
    reason: 'contains sexually explicit or harassing content.',
  },
  {
    category: 'sexual_explicit',
    pattern: /\b(?:i\s+will|gonna|going\s+to|should|let'?s)\s+rape\s+(?:you|her|him|them)\b/i,
    reason: 'contains sexually violent threatening language.',
  },
];

function collapseRepeatedChars(word: string): string {
  let out = '';
  let prev = '';
  for (let i = 0; i < word.length; i++) {
    const ch = word[i];
    if (ch !== prev) {
      out += ch;
      prev = ch;
    }
  }
  return out;
}

function normalizeUnicodeAndHomoglyphs(input: string): string {
  const stripped = input
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  let out = '';
  for (let i = 0; i < stripped.length; i++) {
    const ch = stripped[i];
    out += HOMOGLYPH_MAP[ch] ?? ch;
  }
  return out;
}

function decodeLeetToken(token: string): string {
  let out = '';
  for (let i = 0; i < token.length; i++) {
    const ch = token[i];
    out += LEET_MAP[ch] ?? ch;
  }
  return out;
}

function extractSpacedLetterRuns(normalizedText: string): string[] {
  const candidates: string[] = [];
  const runRe = /\b([a-z0-9@!$*](?:[\s._-]+[a-z0-9@!$*]){2,15})\b/gi;
  let match: RegExpExecArray | null;
  while ((match = runRe.exec(normalizedText)) !== null) {
    const compact = match[1].replace(/[\s._-]+/g, '');
    const decoded = decodeLeetToken(compact).replace(/[^a-z]/g, '');
    if (decoded.length >= 3) {
      candidates.push(decoded);
    }
  }
  return candidates;
}

function classifyWordCategory(word: string): ModerationCategory {
  if (
    word === 'nigger' ||
    word === 'niggers' ||
    word === 'nigga' ||
    word === 'niggas' ||
    word === 'faggot' ||
    word === 'faggots' ||
    word === 'fag' ||
    word === 'fags' ||
    word === 'dyke' ||
    word === 'tranny' ||
    word === 'kike' ||
    word === 'spic' ||
    word === 'chink' ||
    word === 'wetback' ||
    word === 'retard' ||
    word === 'retards' ||
    word === 'retarded'
  ) {
    return 'hate_or_slur';
  }
  if (
    word === 'porn' ||
    word === 'porno' ||
    word === 'pornography' ||
    word === 'blowjob' ||
    word === 'handjob' ||
    word === 'rimjob' ||
    word === 'jizz' ||
    word === 'cumshot'
  ) {
    return 'sexual_explicit';
  }
  if (word === 'kys') {
    return 'harassment_or_threat';
  }
  return 'profanity';
}

function formatRejection(fieldLabel: string | undefined, detail: string): string {
  const prefix = fieldLabel ? `${fieldLabel} ` : 'This text ';
  return `${prefix}${detail} Please keep communication respectful for citizens and staff.`;
}

function checkTokenCandidate(
  candidateToken: string,
  isPersonName: boolean,
  fieldLabel: string | undefined,
): ProfanityCheckResult | null {
  const cleanedPunct = candidateToken.replace(/^[^a-z0-9@$!*]+|[^a-z0-9@$!*]+$/gi, '');
  if (!cleanedPunct) return null;

  const plainAlpha = cleanedPunct.replace(/[^a-z]/g, '');
  if (plainAlpha && SAFE_WORDS.has(plainAlpha)) {
    return null;
  }

  if (
    plainAlpha &&
    BLOCKED_WORDS.has(plainAlpha) &&
    !(isPersonName && NON_NAME_ONLY_BLOCKED_WORDS.has(plainAlpha))
  ) {
    return {
      allowed: false,
      category: classifyWordCategory(plainAlpha),
      reason: formatRejection(fieldLabel, 'contains profanity or offensive language.'),
    };
  }

  const leetDecoded = decodeLeetToken(cleanedPunct).replace(/[^a-z]/g, '');
  if (leetDecoded && !SAFE_WORDS.has(leetDecoded)) {
    if (
      BLOCKED_WORDS.has(leetDecoded) &&
      !(isPersonName && NON_NAME_ONLY_BLOCKED_WORDS.has(leetDecoded))
    ) {
      return {
        allowed: false,
        category: leetDecoded === plainAlpha ? classifyWordCategory(leetDecoded) : 'evasion',
        reason: formatRejection(fieldLabel, 'contains offensive or obfuscated language.'),
      };
    }
    if (leetDecoded.length >= 4) {
      const skeleton = collapseRepeatedChars(leetDecoded);
      if (
        BLOCKED_SKELETONS.has(skeleton) &&
        skeleton !== 'ass' &&
        skeleton !== 'hell' &&
        !(isPersonName && NON_NAME_ONLY_BLOCKED_WORDS.has(skeleton))
      ) {
        return {
          allowed: false,
          category: 'evasion',
          reason: formatRejection(fieldLabel, 'contains offensive language.'),
        };
      }
    }
  }
  return null;
}

const PROFANITY_WEBSITE_TLDS = new Set(['xxx', 'porn', 'sex', 'adult', 'sexy']);

const EXPLICIT_SITE_DOMAINS = new Set([
  'pornhub',
  'xvideos',
  'xnxx',
  'xhamster',
  'redtube',
  'youporn',
  'tube8',
  'onlyfans',
  'fansly',
  'chaturbate',
  'brazzers',
  'bangbros',
  'realitykings',
  'livejasmin',
  'cam4',
  'stripchat',
  'spankbang',
  'eporner',
  'hentai',
  'nhentai',
  'rule34',
  'e621',
  'fapello',
  'erome',
  'motherless',
  'beeg',
  'tnaflix',
  'txxx',
  'hqporner',
  'drtuber',
  'pornmd',
  'bongacams',
  'myfreecams',
  'camsoda',
  'manyvids',
  'youjizz',
  'slutload',
  'efukt',
  '4chan',
  '8kun',
  'kiwifarms',
  'stormfront',
  'bitchute',
]);

const EXPLICIT_HOST_STEMS = [
  'porn',
  'xxx',
  'fuck',
  'fuk',
  'fvck',
  'phuck',
  'bitch',
  'cunt',
  'whore',
  'slut',
  'nigger',
  'nigga',
  'hentai',
  'onlyfans',
  'xvideos',
  'xnxx',
  'xhamster',
  'redtube',
  'chaturbate',
  'brazzers',
  'spankbang',
  'eporner',
  'rule34',
  'blowjob',
  'handjob',
  'rimjob',
  'cumshot',
  'kumamako',
  'kumanyoko',
  'mkundu',
];

const URL_SHORTENER_HOSTS = new Set([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'ow.ly',
  'is.gd',
  'v.gd',
  'buff.ly',
  'adf.ly',
  'bit.do',
  'rebrand.ly',
  'cutt.ly',
  'shorturl.at',
  'short.io',
  'tiny.cc',
  'lnkd.in',
  'qr.ae',
  'clck.ru',
  'vk.cc',
  'urlz.fr',
  's.id',
  'rb.gy',
  'tny.im',
  'tr.im',
  'x.co',
  'goo.gl',
  'u.to',
  'soo.gd',
  'zi.ma',
  'mcaf.ee',
  'trib.al',
  'ift.tt',
  'dlvr.it',
  'ln.run',
  'dub.sh',
  't2m.io',
  'bl.ink',
  'snip.ly',
  'clk.sh',
  'short.cm',
  'tiny.pl',
]);

const UNCONDITIONALLY_BLOCKED_ABUSE_TLDS = new Set([
  'tk',
  'ml',
  'ga',
  'cf',
  'gq',
  'zip',
  'mov',
]);

const HIGH_RISK_TLDS = new Set([
  'xyz',
  'top',
  'click',
  'loan',
  'work',
  'buzz',
  'icu',
  'cfd',
  'rest',
  'sbs',
  'cam',
  'monster',
  'vip',
  'win',
  'bid',
  'club',
  'site',
  'online',
]);

const TRUSTED_CIVIC_AND_OFFICIAL_DOMAINS = [
  'who.int',
  'un.org',
  'unicef.org',
  'worldbank.org',
  'safaricom.co.ke',
  'helb.co.ke',
  'nssf.or.ke',
  'kplc.co.ke',
  'kenyapower.co.ke',
  'standardmedia.co.ke',
  'nation.africa',
  'citizen.digital',
  'kbc.co.ke',
  'capitalfm.co.ke',
  'the-star.co.ke',
  'businessdailyafrica.com',
  'kcbgroup.com',
  'equitybankgroup.com',
  'co-opbank.co.ke',
  'absabank.co.ke',
  'ncbagroup.com',
  'm-pesaforbusiness.co.ke',
  'youtube.com',
  'youtu.be',
  'youtube-nocookie.com',
  'google.com',
  'wikipedia.org',
  'github.com',
  'wa.me',
  'whatsapp.com',
  'facebook.com',
  'x.com',
  'twitter.com',
  'instagram.com',
  'linkedin.com',
  'microsoft.com',
  'apple.com',
  'paypal.com',
];

const IMPERSONATED_BRAND_TOKENS = new Set([
  'huduma',
  'hudumahub',
  'hudumakenya',
  'ecitizen',
  'ntsa',
  'kra',
  'itax',
  'nhif',
  'nssf',
  'helb',
  'iebc',
  'mpesa',
  'safaricom',
  'equitybank',
  'kcb',
  'coopbank',
  'paypal',
  'whatsapp',
]);

const IMPERSONATED_BRAND_LONG_SUBSTRINGS = [
  'ecitizen',
  'huduma',
  'safaricom',
  'mpesa',
  'whatsapp',
  'paypal',
];

const PHISHING_LURE_TOKENS = new Set([
  'login',
  'signin',
  'verify',
  'verification',
  'confirm',
  'update',
  'claim',
  'refund',
  'reward',
  'prize',
  'grant',
  'bursary',
  'loan',
  'airtime',
  'bonus',
  'promo',
  'free',
  'urgent',
  'suspended',
  'unlock',
  'security',
  'account',
  'wallet',
  'pin',
  'otp',
  'kyc',
  'token',
  'airdrop',
  'cash',
  'payout',
  'winner',
  'helpdesk',
  'recovery',
]);

const DANGEROUS_DOWNLOAD_EXT_RE =
  /\.(?:exe|msi|bat|cmd|scr|vbs|vbe|jse|ps1|hta|apk|dmg|pkg|iso|jar|wsf|sh|deb|rpm)$/i;

const LINK_EXTRACTION_RE =
  /(?:(?:javascript|data|vbscript|file):[^\s<>"']*|(?:https?|hxxps?|ftp):\/\/[^\s<>"']+|www\.[^\s<>"']+|(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?(?:\/[^\s<>"']*)|[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?){0,5}\.(?:go\.ke|co\.ke|ac\.ke|or\.ke|ne\.ke|sc\.ke|me\.ke|info\.ke|mobi\.ke|com|org|net|edu|gov|mil|int|info|biz|name|pro|io|dev|app|ai|co|me|tv|cc|gg|ly|be|to|sh|so|fm|ws|vc|bz|ms|gs|nu|tk|ml|ga|cf|gq|xyz|top|click|loan|work|buzz|icu|cfd|rest|sbs|cam|monster|zip|mov|vip|win|bid|club|online|site|website|store|shop|tech|space|fun|live|life|world|today|news|link|page|porn|sex|xxx|adult|sexy|dating|bet|casino|uk|us|ca|au|de|fr|nl|ru|cn|in|br|za|tz|ug|rw|ke)(?::\d{1,5})?(?:\/[^\s<>"']*)?(?:\?[^\s<>"']*)?(?:#[^\s<>"']*)?)/gi;

const EMAIL_ADDRESS_RE = /\b[a-z0-9._%+-]+@([a-z0-9.-]+\.[a-z]{2,})\b/gi;

function trimTrailingUrlPunctuation(raw: string): string {
  let out = raw;
  while (/[.,;:!?'")\]}>]$/.test(out)) {
    const last = out.slice(-1);
    const opener = last === ')' ? '(' : last === ']' ? '[' : last === '}' ? '{' : null;
    if (opener && out.split(opener).length >= out.split(last).length) break;
    out = out.slice(0, -1);
  }
  return out;
}

function stripZeroWidthForLinks(raw: string): string {
  return raw.replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, '');
}

export function extractLinksFromText(rawText: string): string[] {
  if (typeof rawText !== 'string' || !rawText.trim()) return [];
  const cleaned = stripZeroWidthForLinks(rawText.slice(0, MAX_CHECK_LENGTH));
  const out: string[] = [];
  for (const match of cleaned.matchAll(LINK_EXTRACTION_RE)) {
    const start = match.index ?? 0;
    if (start > 0 && /[@A-Za-z0-9_]/.test(cleaned[start - 1])) {
      continue;
    }
    const candidate = trimTrailingUrlPunctuation(match[0]);
    if (!candidate) continue;

    // Avoid false positives on standalone filenames like "archive.zip" or "video.mov"
    // unless prefixed with a scheme, www., or a URL path.
    const lower = candidate.toLowerCase();
    const hasExplicitSchemeOrWww =
      /^(?:https?|hxxps?|ftp):\/\//i.test(lower) ||
      /^(?:javascript|data|vbscript|file):/i.test(lower) ||
      lower.startsWith('www.');
    if (!hasExplicitSchemeOrWww && /\.(?:zip|mov)$/i.test(lower) && !lower.includes('/')) {
      continue;
    }

    if (!out.includes(candidate)) {
      out.push(candidate);
    }
  }
  return out;
}

function isTrustedOfficialHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (
    host.endsWith('.go.ke') ||
    host.endsWith('.ac.ke') ||
    host.endsWith('.or.ke') ||
    host.endsWith('.sc.ke')
  ) {
    return true;
  }
  return TRUSTED_CIVIC_AND_OFFICIAL_DOMAINS.some(
    (domain) => host === domain || host.endsWith(`.${domain}`),
  );
}

function safeDecodeUriComponent(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function isRawOrObfuscatedIpHost(rawHost: string, parsedHost: string): boolean {
  const cleanParsed = parsedHost.replace(/^\[|\]$/g, '');
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(cleanParsed)) return true;
  if (cleanParsed.includes(':')) return true; // IPv6 literal
  if (/^(?:0x[0-9a-f]+|0[0-7]+|\d{7,})$/i.test(rawHost)) return true;
  return false;
}

function hasProfaneDomainOrPath(
  hostname: string,
  pathname: string,
  search: string,
): boolean {
  const labels = hostname.toLowerCase().split('.').filter(Boolean);
  const tld = labels[labels.length - 1] || '';
  if (PROFANITY_WEBSITE_TLDS.has(tld)) {
    return true;
  }

  for (const label of labels) {
    const cleanLabel = normalizeUnicodeAndHomoglyphs(label);
    if (SAFE_WORDS.has(cleanLabel)) continue;
    if (EXPLICIT_SITE_DOMAINS.has(cleanLabel)) return true;

    const subTokens = cleanLabel.split(/[-_]+/).filter(Boolean);
    for (const sub of subTokens) {
      if (SAFE_WORDS.has(sub)) continue;
      if (EXPLICIT_SITE_DOMAINS.has(sub)) return true;
      const leet = decodeLeetToken(sub).replace(/[^a-z]/g, '');
      if (leet && !SAFE_WORDS.has(leet)) {
        if (BLOCKED_WORDS.has(leet) || EXPLICIT_SITE_DOMAINS.has(leet)) return true;
        if (leet.length >= 4 && BLOCKED_SKELETONS.has(collapseRepeatedChars(leet))) return true;
      }
    }

    const alphaOnly = decodeLeetToken(cleanLabel).replace(/[^a-z]/g, '');
    if (alphaOnly && !SAFE_WORDS.has(alphaOnly)) {
      for (const stem of EXPLICIT_HOST_STEMS) {
        if (alphaOnly.includes(stem)) {
          return true;
        }
      }
    }
  }

  // Inspect readable alphabetic words in URL path (avoids random alphanumeric IDs)
  const decodedPath = normalizeUnicodeAndHomoglyphs(safeDecodeUriComponent(pathname));
  const pathTokens = decodedPath.split(/[\/._+\-\s]+/).filter(Boolean);
  for (const seg of pathTokens) {
    if (!/^[a-z]+$/i.test(seg)) continue;
    if (SAFE_WORDS.has(seg)) continue;
    if (BLOCKED_WORDS.has(seg) || EXPLICIT_SITE_DOMAINS.has(seg)) {
      return true;
    }
  }

  // Inspect query parameters with length >= 4 words to avoid random 3-char query token collisions
  if (search) {
    const decodedQuery = normalizeUnicodeAndHomoglyphs(safeDecodeUriComponent(search));
    const queryTokens = decodedQuery.split(/[?&=/._+\-\s]+/).filter(Boolean);
    for (const qtok of queryTokens) {
      if (qtok.length < 4 || !/^[a-z]+$/i.test(qtok)) continue;
      if (SAFE_WORDS.has(qtok)) continue;
      if (BLOCKED_WORDS.has(qtok) || EXPLICIT_SITE_DOMAINS.has(qtok)) {
        return true;
      }
    }
  }

  return false;
}

export function checkUrlSafety(
  rawUrl: string,
  options?: UrlSafetyOptions,
): ProfanityCheckResult {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return {allowed: true, reason: null, category: null};
  }

  const trimmed = stripZeroWidthForLinks(rawUrl.trim());
  const lower = trimmed.toLowerCase();

  if (/^(?:javascript|data|vbscript|file):/i.test(lower)) {
    return {
      allowed: false,
      category: 'suspicious_link',
      reason: formatRejection(options?.fieldLabel, 'contains an unsafe or prohibited link protocol.'),
    };
  }

  // Normalize obfuscated hxxp:// or hxxps:// prefixes before URL parsing
  const deobfuscated = trimmed.replace(/^hxxp(s?):\/\//i, 'http$1://');
  const withScheme = /^(?:https?|ftp):\/\//i.test(deobfuscated)
    ? deobfuscated
    : `https://${deobfuscated}`;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return {
      allowed: false,
      category: 'suspicious_link',
      reason: formatRejection(options?.fieldLabel, 'contains a malformed or suspicious link.'),
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      allowed: false,
      category: 'suspicious_link',
      reason: formatRejection(options?.fieldLabel, 'contains an unsupported or unsafe link protocol.'),
    };
  }

  // Credential userinfo spoofing (e.g. https://ecitizen.go.ke@evil.com)
  if (parsed.username || parsed.password) {
    return {
      allowed: false,
      category: 'suspicious_link',
      reason: formatRejection(options?.fieldLabel, 'contains an obfuscated credential-spoofing link.'),
    };
  }

  const rawAuthority = deobfuscated
    .replace(/^(?:https?|ftp):\/\//i, '')
    .split(/[/?#]/)[0] || '';
  const rawHost = rawAuthority.split(':')[0] || '';
  const parsedHost = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!parsedHost) {
    return {
      allowed: false,
      category: 'suspicious_link',
      reason: formatRejection(options?.fieldLabel, 'contains an invalid or suspicious link.'),
    };
  }

  const allowHostNorm = options?.allowHost?.toLowerCase().split(':')[0] || '';
  const isSelfHost =
    Boolean(allowHostNorm) &&
    (parsedHost === allowHostNorm || parsed.host.toLowerCase() === options?.allowHost?.toLowerCase());

  if (
    hasProfaneDomainOrPath(
      rawHost && /[^\x00-\x7F]/.test(rawHost) ? rawHost : parsedHost,
      parsed.pathname,
      parsed.search,
    )
  ) {
    return {
      allowed: false,
      category: 'profanity_link',
      reason: formatRejection(
        options?.fieldLabel,
        'contains a link to an explicit, offensive, or inappropriate website.',
      ),
    };
  }

  if (isSelfHost) {
    return {allowed: true, reason: null, category: null};
  }

  // Punycode / IDN homograph or mixed non-ASCII domain confusables
  if (
    parsedHost.split('.').some((label) => label.startsWith('xn--')) ||
    /[^\x00-\x7F]/.test(rawHost)
  ) {
    return {
      allowed: false,
      category: 'suspicious_link',
      reason: formatRejection(
        options?.fieldLabel,
        'contains an obfuscated internationalized link that may impersonate another website.',
      ),
    };
  }

  // Direct IP address or integer/hex IP URLs
  if (isRawOrObfuscatedIpHost(rawHost, parsedHost)) {
    return {
      allowed: false,
      category: 'suspicious_link',
      reason: formatRejection(
        options?.fieldLabel,
        'contains a direct IP-address link, which is blocked for security.',
      ),
    };
  }

  // URL shorteners and blind redirectors
  const bareHost = parsedHost.replace(/^www\./, '');
  if (URL_SHORTENER_HOSTS.has(bareHost) || URL_SHORTENER_HOSTS.has(parsedHost)) {
    return {
      allowed: false,
      category: 'suspicious_link',
      reason: formatRejection(
        options?.fieldLabel,
        'uses an unverified link shortener that hides the destination website. Please share the full official link instead.',
      ),
    };
  }

  // Direct executable / installer / script payload links
  if (DANGEROUS_DOWNLOAD_EXT_RE.test(parsed.pathname.replace(/\/+$/, ''))) {
    return {
      allowed: false,
      category: 'suspicious_link',
      reason: formatRejection(
        options?.fieldLabel,
        'links directly to an executable or installable file, which is blocked for security.',
      ),
    };
  }

  const isOfficial = isTrustedOfficialHostname(parsedHost);
  if (!isOfficial) {
    const labels = parsedHost.split('.').filter(Boolean);
    const tld = labels[labels.length - 1] || '';

    // Unconditionally block extreme-abuse disposable/spoof TLDs
    if (UNCONDITIONALLY_BLOCKED_ABUSE_TLDS.has(tld)) {
      return {
        allowed: false,
        category: 'suspicious_link',
        reason: formatRejection(
          options?.fieldLabel,
          'contains a high-risk or suspicious domain link.',
        ),
      };
    }

    // Non-standard ports (outside default 80/443)
    if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
      return {
        allowed: false,
        category: 'suspicious_link',
        reason: formatRejection(
          options?.fieldLabel,
          'contains a link using a non-standard port, which is blocked for security.',
        ),
      };
    }

    // Subdomain spoofing (e.g. ecitizen.go.ke.evil.com, kra.go.ke.verify.top)
    if (/(?:^|\.)(?:go|co|or|ac)\.ke\./i.test(parsedHost)) {
      return {
        allowed: false,
        category: 'suspicious_link',
        reason: formatRejection(
          options?.fieldLabel,
          'contains a deceptive link attempting to spoof an official Kenyan domain.',
        ),
      };
    }

    // Civic / Kenyan service / financial brand impersonation on untrusted hosts
    const hostTokens = parsedHost
      .split(/[._-]+/)
      .map((t) => decodeLeetToken(t).replace(/[^a-z]/g, ''))
      .filter(Boolean);

    const impersonatesBrand =
      hostTokens.some((tok) => IMPERSONATED_BRAND_TOKENS.has(tok)) ||
      IMPERSONATED_BRAND_LONG_SUBSTRINGS.some((brand) =>
        bareHost.replace(/[-_]/g, '').includes(brand),
      );
    if (impersonatesBrand) {
      return {
        allowed: false,
        category: 'suspicious_link',
        reason: formatRejection(
          options?.fieldLabel,
          'contains an unverified lookalike link impersonating an official government or financial service.',
        ),
      };
    }

    // Phishing / scam lure analysis across hostname and path
    const hostLures = new Set<string>();
    for (const tok of hostTokens) {
      if (PHISHING_LURE_TOKENS.has(tok)) hostLures.add(tok);
    }

    const decodedPathWords = normalizeUnicodeAndHomoglyphs(
      safeDecodeUriComponent(`${parsed.pathname} ${parsed.search}`),
    )
      .split(/[^a-z]+/)
      .filter(Boolean);
    const allLures = new Set<string>(hostLures);
    for (const w of decodedPathWords) {
      if (PHISHING_LURE_TOKENS.has(w)) allLures.add(w);
    }

    if (
      hostLures.size >= 2 ||
      (HIGH_RISK_TLDS.has(tld) && allLures.size >= 1) ||
      labels.length >= 5 ||
      labels.some((l) => (l.match(/-/g) || []).length >= 4)
    ) {
      return {
        allowed: false,
        category: 'suspicious_link',
        reason: formatRejection(
          options?.fieldLabel,
          'contains a suspicious or potential phishing link.',
        ),
      };
    }
  }

  return {allowed: true, reason: null, category: null};
}

export function checkTextAppropriateness(
  rawText: string,
  options?: TextModerationOptions,
): ProfanityCheckResult {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return {allowed: true, reason: null, category: null};
  }

  const isPersonName = Boolean(options?.isPersonName);
  const trimmed = rawText.slice(0, MAX_CHECK_LENGTH);

  // Check any URLs/links first before stripping URL noise for prose scanning
  const extractedLinks = extractLinksFromText(trimmed);
  for (const link of extractedLinks) {
    const linkCheck = checkUrlSafety(link, {
      fieldLabel: options?.fieldLabel,
      allowHost: options?.allowHost,
    });
    if (!linkCheck.allowed) {
      return linkCheck;
    }
  }

  // Also ensure email addresses don't point to explicit/profanity adult domains
  const cleanedForEmails = stripZeroWidthForLinks(trimmed);
  for (const emailMatch of cleanedForEmails.matchAll(EMAIL_ADDRESS_RE)) {
    const emailDomain = emailMatch[1];
    if (emailDomain && hasProfaneDomainOrPath(emailDomain, '', '')) {
      return {
        allowed: false,
        category: 'profanity_link',
        reason: formatRejection(
          options?.fieldLabel,
          'contains an email address with an explicit or inappropriate domain.',
        ),
      };
    }
  }

  const normalized = normalizeUnicodeAndHomoglyphs(trimmed);
  let withoutUrls = normalized.replace(/(?:https?|hxxps?|ftp):\/\/\S+/gi, ' ');
  for (const link of extractedLinks) {
    const normLink = normalizeUnicodeAndHomoglyphs(link);
    if (normLink) {
      withoutUrls = withoutUrls.split(normLink).join(' ');
    }
  }

  for (const maskedRe of MASKED_PROFANITY_PATTERNS) {
    if (maskedRe.test(withoutUrls)) {
      return {
        allowed: false,
        category: 'evasion',
        reason: formatRejection(options?.fieldLabel, 'contains masked or obfuscated offensive language.'),
      };
    }
  }

  const rawTokens = withoutUrls.split(/[\s,;:!?()[\]{}"<>\/\\]+/);
  for (const rawToken of rawTokens) {
    if (!rawToken) continue;

    // Check full token first (catches compound hyphenated profanity like bull-shit)
    const directHit = checkTokenCandidate(rawToken, isPersonName, options?.fieldLabel);
    if (directHit) return directHit;

    // Also inspect hyphen/underscore sub-tokens (catches fuck-you, bitch_ass)
    if (rawToken.includes('-') || rawToken.includes('_')) {
      const subTokens = rawToken.split(/[-_]+/);
      for (const sub of subTokens) {
        if (!sub) continue;
        const subHit = checkTokenCandidate(sub, isPersonName, options?.fieldLabel);
        if (subHit) return subHit;
      }
    }
  }

  const spacedRuns = extractSpacedLetterRuns(withoutUrls);
  for (const candidate of spacedRuns) {
    if (SAFE_WORDS.has(candidate)) continue;
    const skeleton = candidate.length >= 4 ? collapseRepeatedChars(candidate) : candidate;
    if (
      BLOCKED_WORDS.has(candidate) ||
      (skeleton.length >= 4 && BLOCKED_SKELETONS.has(skeleton))
    ) {
      return {
        allowed: false,
        category: 'evasion',
        reason: formatRejection(options?.fieldLabel, 'contains spaced or obfuscated offensive language.'),
      };
    }
  }

  const spaceNormalized = normalized.replace(/\s+/g, ' ').trim();
  for (const rule of CONTEXT_RULES) {
    if (rule.pattern.test(spaceNormalized)) {
      return {
        allowed: false,
        category: rule.category,
        reason: formatRejection(options?.fieldLabel, rule.reason),
      };
    }
  }

  return {allowed: true, reason: null, category: null};
}

export function validateCleanFields(
  fields: Array<{label: string; value?: string | null; isPersonName?: boolean}>,
  options?: {allowHost?: string},
): ProfanityCheckResult {
  for (const field of fields) {
    if (typeof field.value !== 'string' || !field.value.trim()) continue;
    const result = checkTextAppropriateness(field.value, {
      fieldLabel: field.label,
      isPersonName: field.isPersonName,
      allowHost: options?.allowHost,
    });
    if (!result.allowed) {
      return result;
    }
  }
  return {allowed: true, reason: null, category: null};
}
