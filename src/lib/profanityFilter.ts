export type ModerationCategory =
  | 'profanity'
  | 'hate_or_slur'
  | 'harassment_or_threat'
  | 'sexual_explicit'
  | 'evasion';

export interface ProfanityCheckResult {
  allowed: boolean;
  reason: string | null;
  category: ModerationCategory | null;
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

export function checkTextAppropriateness(
  rawText: string,
  options?: {fieldLabel?: string; isPersonName?: boolean},
): ProfanityCheckResult {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return {allowed: true, reason: null, category: null};
  }

  const isPersonName = Boolean(options?.isPersonName);
  const trimmed = rawText.slice(0, MAX_CHECK_LENGTH);
  const normalized = normalizeUnicodeAndHomoglyphs(trimmed);
  const withoutUrls = normalized.replace(/https?:\/\/\S+/gi, ' ');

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
): ProfanityCheckResult {
  for (const field of fields) {
    if (typeof field.value !== 'string' || !field.value.trim()) continue;
    const result = checkTextAppropriateness(field.value, {
      fieldLabel: field.label,
      isPersonName: field.isPersonName,
    });
    if (!result.allowed) {
      return result;
    }
  }
  return {allowed: true, reason: null, category: null};
}
