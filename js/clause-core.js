// ClauseCheck — pure contract-clause extraction core.
//
// Pattern-based extraction only: labelled headings, keyword sentences and
// regex/heuristic parsers for dates, amounts and notice periods. This is
// NOT an LLM, makes no network calls, and is not legal advice. The same
// module runs in the browser and under `node --test`.

export const DISCLAIMER =
  'Not legal advice — first-pass extraction only, have a lawyer review.';

export const MIN_INPUT_CHARS = 200;
export const MAX_INPUT_CHARS = 200000;

// ---------------------------------------------------------------------------
// Clause catalogue: what we look for, how much its absence matters, and a
// plain-English explanation shown for every clause.
// ---------------------------------------------------------------------------

export const CLAUSE_DEFINITIONS = [
  {
    id: 'parties', label: 'Parties', severity: 'high',
    expectedFor: ['msa', 'nda', 'saas', 'general'],
    means: 'Who is legally bound by the contract. Check the exact legal names match the companies you think you are contracting with — a trading name or the wrong group entity can make enforcement painful.',
  },
  {
    id: 'effective_date', label: 'Effective date', severity: 'medium',
    expectedFor: ['msa', 'nda', 'saas', 'general'],
    means: 'When the contract starts to bite. Term, renewal and notice deadlines are usually counted from this date, so an unclear start date makes every other deadline uncertain.',
  },
  {
    id: 'term', label: 'Term / duration', severity: 'medium',
    expectedFor: ['msa', 'nda', 'saas', 'general'],
    means: 'How long the contract runs before it expires or renews. A long initial term with no exit is a lock-in; check it against how quickly you might want to switch.',
  },
  {
    id: 'renewal', label: 'Renewal', severity: 'medium',
    expectedFor: ['msa', 'saas', 'general'],
    means: 'What happens at the end of the term. Auto-renewal with a short opt-out window is the classic trap: miss a 15-day window and you are locked in (and billed) for another full term.',
  },
  {
    id: 'termination', label: 'Termination', severity: 'high',
    expectedFor: ['msa', 'nda', 'saas', 'general'],
    means: 'How either side can end the contract early — for convenience (no fault, with notice) or for cause (serious breach, usually with a chance to cure). One-sided or immediate termination rights are a red flag.',
  },
  {
    id: 'payment', label: 'Payment terms', severity: 'medium',
    expectedFor: ['msa', 'saas', 'general'],
    means: 'What you pay, how often, and how quickly invoices must be settled (e.g. Net 30 = pay within 30 days). Short payment windows and uncapped annual increases squeeze cash flow.',
  },
  {
    id: 'liability_cap', label: 'Liability cap', severity: 'high',
    expectedFor: ['msa', 'saas', 'general'],
    means: 'The maximum amount a party can be liable for if things go wrong. No cap — or an explicitly uncapped liability — means worst-case exposure is unlimited, which is rarely proportionate to the contract value.',
  },
  {
    id: 'indemnity', label: 'Indemnity', severity: 'high',
    expectedFor: ['msa', 'saas', 'general'],
    means: 'A promise to cover the other party’s losses for specified claims (often third-party claims). An uncapped, one-way indemnity for “all claims of any kind” can dwarf the fees you are paying.',
  },
  {
    id: 'confidentiality', label: 'Confidentiality period', severity: 'medium',
    expectedFor: ['msa', 'nda', 'saas', 'general'],
    means: 'How long confidential information must be kept secret, including after the contract ends. Too short may expose sensitive material; indefinite obligations for ordinary business information are unusually strict.',
  },
  {
    id: 'governing_law', label: 'Governing law / jurisdiction', severity: 'medium',
    expectedFor: ['msa', 'nda', 'saas', 'general'],
    means: 'Which country/state’s law interprets the contract and where disputes are heard. If it is missing, or points to a far-away forum, resolving a dispute gets slower and more expensive.',
  },
  {
    id: 'notice', label: 'Notice clause', severity: 'low',
    expectedFor: ['msa', 'nda', 'saas', 'general'],
    means: 'How formal notices (termination, non-renewal, breach) must be sent and when they count as received. Sending a termination notice the wrong way can make it legally ineffective.',
  },
  {
    id: 'ip_ownership', label: 'IP ownership', severity: 'medium',
    expectedFor: ['msa', 'saas', 'general'],
    means: 'Who owns the data, deliverables, feedback and anything created during the contract. Watch for clauses where the vendor owns your data or everything you create using the service.',
  },
  {
    id: 'data_protection', label: 'Data protection', severity: 'medium',
    expectedFor: ['msa', 'saas', 'general'],
    means: 'How personal data is handled: which privacy law applies, who controls the data, and how quickly a breach must be reported to you. Silence here is a compliance risk if personal data is involved.',
  },
];

const definitionOf = (id) => CLAUSE_DEFINITIONS.find((d) => d.id === id);

// ---------------------------------------------------------------------------
// Parsing primitives: word numbers, durations, dates, money
// ---------------------------------------------------------------------------

const WORD_NUMBERS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
  seventy: 70, eighty: 80, ninety: 90, hundred: 100,
};

export function parseWordNumber(raw) {
  if (raw == null) return null;
  const s = String(raw).trim().toLowerCase().replace(/-/g, ' ');
  if (/^\d+$/.test(s)) return Number(s);
  const parts = s.split(/\s+/).filter(Boolean);
  if (!parts.length || parts.some((p) => !(p in WORD_NUMBERS))) return null;
  // Handles "thirty", "seventy two", "one hundred".
  let total = 0;
  for (const part of parts) {
    if (part === 'hundred') total = (total || 1) * 100;
    else total += WORD_NUMBERS[part];
  }
  return total;
}

const UNIT_DAYS = { hour: 1 / 24, day: 1, week: 7, month: 30, year: 365 };

/**
 * Find the first duration in text: "thirty (30) days", "15 days",
 * "twelve (12) months", "seventy-two (72) hours", "three years".
 * Returns { value, unit, days (approx), raw } or null.
 */
export function parseDuration(text) {
  if (!text) return null;
  const s = String(text);
  let m = s.match(/([a-z]+(?:[-\s][a-z]+)?)\s*\(\s*(\d+)\s*\)\s*(hours?|days?|weeks?|months?|years?)\b/i);
  if (m) return durationResult(Number(m[2]), m[3], m[0]);
  m = s.match(/\b(\d+)\s*(hours?|days?|weeks?|months?|years?)\b/i);
  if (m) return durationResult(Number(m[1]), m[2], m[0]);
  m = s.match(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[-\s](one|two|three|four|five|six|seven|eight|nine))?\s+(hours?|days?|weeks?|months?|years?)\b/i);
  if (m) {
    const value = parseWordNumber(m[2] ? `${m[1]} ${m[2]}` : m[1]);
    if (value != null) return durationResult(value, m[3], m[0]);
  }
  return null;
}

function durationResult(value, unitRaw, raw) {
  const unit = unitRaw.toLowerCase().replace(/s$/, '');
  return { value, unit, days: Math.round(value * UNIT_DAYS[unit] * 100) / 100, raw: raw.trim() };
}

/** Notice window in days mentioned in a sentence, or null. */
export function extractNoticeDays(text) {
  if (!text) return null;
  const s = String(text);
  // Prefer a duration explicitly tied to notice / before / within wording.
  const tied = s.match(/(?:at least|within|on|after|before|prior to)?\s*([a-z]+(?:[-\s][a-z]+)?\s*\(\s*\d+\s*\)\s*days?|\d+\s*days?)\s*(?:'|’)?\s*(?:prior\s+)?(?:written\s+)?(?:notice|before|after|of)/i);
  if (tied) {
    const d = parseDuration(tied[1]);
    if (d) return d.value;
  }
  const d = parseDuration(s);
  return d && d.unit === 'day' ? d.value : null;
}

const MONTHS = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7,
  sep: 8, sept: 8, oct: 9, nov: 10, dec: 11,
};

/** Parse "1 January 2027", "January 1, 2027", ISO and DD/MM/YYYY -> ISO or null. */
export function parseDate(raw) {
  if (!raw) return null;
  const s = String(raw).trim().replace(/,/g, ' ').replace(/\s+/g, ' ');
  let y; let m; let d; let match;
  if ((match = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) {
    [, y, m, d] = match.map(Number); m -= 1;
  } else if ((match = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/))) {
    [, d, m, y] = match.map(Number); m -= 1; // Indian convention DD/MM/YYYY
  } else if ((match = s.match(/^(\d{1,2})(?:st|nd|rd|th)? ([A-Za-z]+) (\d{4})$/))) {
    d = Number(match[1]); y = Number(match[3]);
    m = MONTHS[match[2].slice(0, 4).toLowerCase()] ?? MONTHS[match[2].slice(0, 3).toLowerCase()];
  } else if ((match = s.match(/^([A-Za-z]+) (\d{1,2})(?:st|nd|rd|th)? (\d{4})$/))) {
    d = Number(match[2]); y = Number(match[3]);
    m = MONTHS[match[1].slice(0, 4).toLowerCase()] ?? MONTHS[match[1].slice(0, 3).toLowerCase()];
  } else return null;
  if (m == null || m < 0 || m > 11 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

const DATE_IN_TEXT = /(\d{1,2}(?:st|nd|rd|th)?\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4}|(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}|\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{4})/i;

export function findDate(text) {
  const m = String(text || '').match(DATE_IN_TEXT);
  return m ? parseDate(m[1]) : null;
}

const CURRENCY_SYMBOLS = { '₹': 'INR', rs: 'INR', inr: 'INR', $: 'USD', usd: 'USD', '€': 'EUR', eur: 'EUR', '£': 'GBP', gbp: 'GBP' };
const MULTIPLIERS = { k: 1e3, thousand: 1e3, lakh: 1e5, million: 1e6, crore: 1e7, billion: 1e9 };

/** Parse one money amount: "USD 120,000", "₹50,00,000", "$1.5 million", "Rs. 2 lakh". */
export function parseMoneyAmount(raw) {
  if (raw == null) return null;
  const s = String(raw).trim();
  const m = s.match(/(₹|Rs\.?|INR|USD|EUR|GBP|\$|€|£)?\s*([\d,]+(?:\.\d+)?)\s*(lakh|crore|million|billion|thousand|k)?\b/i);
  if (!m || !/[\d]/.test(m[2])) return null;
  const value = Number(m[2].replace(/,/g, '')) * (m[3] ? MULTIPLIERS[m[3].toLowerCase()] : 1);
  if (!Number.isFinite(value)) return null;
  const currency = m[1] ? CURRENCY_SYMBOLS[m[1].toLowerCase().replace('.', '')] || m[1].toUpperCase() : null;
  return { value, currency, raw: m[0].trim() };
}

/** All distinct money amounts in text, in order of appearance. */
export function findAmounts(text) {
  const s = String(text || '');
  const found = [];
  const seen = new Set();
  const re = /(₹|Rs\.?|INR|USD|EUR|GBP|\$|€|£)\s*([\d,]+(?:\.\d+)?)\s*(lakh|crore|million|billion|thousand|k)?\b/gi;
  let m;
  while ((m = re.exec(s)) !== null) {
    const parsed = parseMoneyAmount(m[0]);
    if (!parsed) continue;
    const key = `${parsed.currency}:${parsed.value}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({ ...parsed, formatted: formatAmount(parsed) });
  }
  return found;
}

export function formatAmount(amount) {
  if (!amount) return '—';
  const n = amount.value.toLocaleString(amount.currency === 'INR' ? 'en-IN' : 'en-US', {
    maximumFractionDigits: Number.isInteger(amount.value) ? 0 : 2,
  });
  return amount.currency ? `${amount.currency} ${n}` : n;
}

// ---------------------------------------------------------------------------
// Sentence handling
// ---------------------------------------------------------------------------

/** Split contract text into sentences, protecting Pvt./Ltd./Inc. etc. */
export function splitSentences(text) {
  const protectedText = String(text || '')
    .replace(/\b(Pvt|Ltd|Inc|Corp|Co|No|Rs|approx|e\.g|i\.e)\./gi, '$1\u0001')
    .replace(/\s+/g, ' ')
    .trim();
  if (!protectedText) return [];
  return protectedText
    .split(/(?<=[.;])\s+(?=[A-Z0-9(“"])/)
    .map((s) => s.replace(/\u0001/g, '.').trim())
    // Drop numbered section headings ("4." + "Fees and Payment.") — they carry
    // no clause content and would otherwise hijack keyword context windows.
    .filter((s) => s && !/^\d{1,2}\.$/.test(s) && !isHeadingSentence(s));
}

/** Short title-case fragment like "Limitation of Liability." — a heading, not a clause. */
function isHeadingSentence(s) {
  if (!/^[A-Z][A-Za-z&/' -]{2,55}\.$/.test(s)) return false;
  const words = s.slice(0, -1).split(/\s+/);
  if (words.length > 6) return false;
  return words.every((w) => /^[A-Z]/.test(w) || ['of', 'and', 'the', 'for', 'to'].includes(w.toLowerCase()));
}

function findSentence(sentences, pattern) {
  return sentences.find((s) => pattern.test(s)) || null;
}

/** Sentence matching pattern plus the following sentence (for cap/uncapped context). */
function findContext(sentences, pattern) {
  const i = sentences.findIndex((s) => pattern.test(s));
  if (i === -1) return null;
  return { sentence: sentences[i], context: sentences.slice(i, i + 3).join(' ').trim() };
}

const quote = (s, max = 420) => {
  if (!s) return null;
  const clean = s.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
};

export function detectDocumentType(text) {
  const s = String(text || '').toLowerCase();
  if (/non-?disclosure|confidentiality agreement|\bnda\b/.test(s.slice(0, 600))) return 'nda';
  if (/master services agreement|\bmsa\b/.test(s.slice(0, 600))) return 'msa';
  if (/saas|software as a service|subscription terms|terms of service/.test(s.slice(0, 600))) return 'saas';
  return 'general';
}

export const DOCUMENT_TYPE_LABELS = {
  msa: 'Master Services Agreement',
  nda: 'Non-Disclosure Agreement',
  saas: 'SaaS / subscription terms',
  general: 'General contract',
};

// ---------------------------------------------------------------------------
// Individual clause extractors. Each returns null when absent, else
// { value, details, quote, confidence, unusual?, unusualReason? }.
// ---------------------------------------------------------------------------

function extractParties(text, sentences) {
  const flat = text.replace(/\s+/g, ' ');
  let m = flat.match(/between\s+(.+?)\s*\(\s*["“]([^"”]+)["”]\s*\)\s+and\s+(.+?)\s*\(\s*["“]([^"”]+)["”]\s*\)/i);
  if (m) {
    const parties = [
      { name: m[1].replace(/^by and\s+/i, '').trim(), role: m[2].trim() },
      { name: m[3].trim(), role: m[4].trim() },
    ];
    return {
      value: parties.map((p) => `${p.name} (“${p.role}”)`).join(' and '),
      details: { parties },
      quote: quote(findSentence(sentences, /between/i) || m[0]),
      confidence: 0.95,
    };
  }
  m = flat.match(/between\s+([A-Z][A-Za-z0-9&.,' -]{2,80}?)\s+and\s+([A-Z][A-Za-z0-9&.,' -]{2,80}?)(?:\.|;|,?\s+(?:dated|effective|as of)\b)/);
  if (m) {
    const parties = [{ name: m[1].trim(), role: null }, { name: m[2].trim(), role: null }];
    return {
      value: parties.map((p) => p.name).join(' and '),
      details: { parties },
      quote: quote(findSentence(sentences, /between/i) || m[0]),
      confidence: 0.7,
    };
  }
  return null;
}

function extractEffectiveDate(sentences) {
  const hit = findSentence(sentences, /effective date|effective as of|commencement date|dated as of/i);
  if (!hit) return null;
  const iso = findDate(hit);
  if (!iso) {
    return { value: 'Mentioned, but no readable date found', details: { date: null }, quote: quote(hit), confidence: 0.45 };
  }
  return { value: iso, details: { date: iso }, quote: quote(hit), confidence: 0.92 };
}

function extractTerm(sentences) {
  const hit = findSentence(sentences, /initial term|term of (?:this|these)|shall remain in effect for|duration of (?:this|these)/i);
  if (!hit) return null;
  const d = parseDuration(hit);
  return {
    value: d ? `${d.value} ${d.unit}${d.value === 1 ? '' : 's'}` : 'Stated (duration not parsed)',
    details: { duration: d },
    quote: quote(hit),
    confidence: d ? 0.9 : 0.6,
    unusual: Boolean(d && d.days > 5 * 365),
    unusualReason: d && d.days > 5 * 365 ? 'Initial term longer than five years — a long lock-in.' : undefined,
  };
}

function extractRenewal(sentences) {
  const hit = findSentence(sentences, /renew/i);
  if (!hit) return null;
  const context = findContext(sentences, /renew/i)?.context || hit;
  const auto = /automatically renew|auto-?renew|renew automatically/i.test(context);
  const manual = /does not automatically renew|not automatically renew|only by (?:a )?(?:signed )?written|renew(?:al)? only/i.test(context);
  const noticeDays = extractNoticeDays(context);
  const rawPeriod = parseDuration(context.replace(/at least[^.]*?(?:days?|months?)/i, ''));
  const period = rawPeriod && rawPeriod.unit !== 'day' ? rawPeriod : null;
  const type = auto && !manual ? 'auto' : manual ? 'manual' : 'stated';
  const shortNotice = type === 'auto' && noticeDays != null && noticeDays <= 30;
  return {
    value: [
      type === 'auto' ? 'Automatic renewal' : type === 'manual' ? 'Manual renewal only' : 'Renewal mentioned',
      period && period.unit !== 'day' ? `for ${period.value} ${period.unit}${period.value === 1 ? '' : 's'} at a time` : null,
      noticeDays != null ? `${noticeDays} days’ notice window` : null,
    ].filter(Boolean).join(' · '),
    details: { type, noticeDays, period },
    quote: quote(context),
    confidence: 0.88,
    unusual: shortNotice,
    unusualReason: shortNotice
      ? `Auto-renews unless you opt out at least ${noticeDays} days before renewal — a short window that is easy to miss.`
      : undefined,
  };
}

function extractTermination(sentences) {
  const hits = sentences.filter((s) => /terminat/i.test(s));
  if (!hits.length) return null;
  const convenience = hits.find((s) => /for convenience|without cause/i.test(s));
  const cause = hits.find((s) => /for cause|material(?:ly)? breach|cure/i.test(s));
  const withoutNotice = hits.find((s) => /without notice|immediately.*(?:for any reason|at any time)|terminate at any time/i.test(s));
  const convenienceDays = convenience ? extractNoticeDays(convenience) : null;
  const cureDays = cause ? extractNoticeDays(cause) : null;
  const parts = [];
  if (convenience) parts.push(`for convenience${convenienceDays != null ? ` on ${convenienceDays} days’ notice` : ''}`);
  if (cause) parts.push(`for cause / material breach${cureDays != null ? ` with ${cureDays} days to cure` : ''}`);
  if (withoutNotice) parts.push('one party may terminate immediately without notice');
  if (!parts.length) parts.push('termination mentioned (grounds not parsed)');
  return {
    value: parts.join(' · '),
    details: {
      convenienceDays, cureDays,
      hasConvenience: Boolean(convenience), hasCause: Boolean(cause),
      withoutNotice: Boolean(withoutNotice),
    },
    quote: quote([withoutNotice, convenience, cause].filter(Boolean).join(' ') || hits[0]),
    confidence: convenience || cause ? 0.88 : 0.6,
    unusual: Boolean(withoutNotice),
    unusualReason: withoutNotice
      ? 'A party can terminate immediately and without notice — check whether that right is one-sided and what happens to prepaid fees.'
      : undefined,
  };
}

function extractPayment(sentences) {
  const hit = findSentence(sentences, /net\s*\d+|payable within|fees of|subscription fees|invoices? (?:are|is) payable/i);
  if (!hit) return null;
  const context = findContext(sentences, /fees|payable|net\s*\d+/i)?.context || hit;
  const netMatch = context.match(/net\s*(\d+)/i);
  const within = context.match(/within\s+([a-z]+(?:[-\s][a-z]+)?\s*\(\s*\d+\s*\)\s*days?|\d+\s*days?)/i);
  const netDays = netMatch ? Number(netMatch[1]) : within ? extractNoticeDays(within[0]) : null;
  const amounts = findAmounts(context);
  const increase = (sentences.find((s) => /increase/i.test(s) && /%/.test(s)) || context).match(/increase[^.]*?(\d+(?:\.\d+)?)\s*%/i);
  const parts = [];
  if (amounts.length) parts.push(amounts.map((a) => a.formatted).join(', '));
  if (/per year|annually|annual/i.test(context)) parts.push('per year');
  else if (/per month|monthly/i.test(context)) parts.push('per month');
  if (netDays != null) parts.push(`Net ${netDays} (pay within ${netDays} days)`);
  return {
    value: parts.join(' · ') || 'Payment terms mentioned',
    details: { netDays, amounts, feeIncreasePct: increase ? Number(increase[1]) : null },
    quote: quote(context),
    confidence: netDays != null || amounts.length ? 0.9 : 0.6,
    unusual: Boolean((netDays != null && netDays > 60) || (increase && Number(increase[1]) > 10)),
    unusualReason: netDays != null && netDays > 60
      ? `Payment window of ${netDays} days is long — confirm this is intentional.`
      : increase && Number(increase[1]) > 10
        ? `Fees may rise by up to ${increase[1]}% at renewal — above a typical 5–10% cap.`
        : undefined,
  };
}

function extractLiability(sentences) {
  const hit = findContext(sentences, /liabilit/i);
  if (!hit) return null;
  const { context } = hit;
  const uncapped = /uncapped|unlimited liability|liability[^.]*without (?:any )?limitation|no (?:cap|limit)(?:ation)? on (?:its |either party's )?liability/i.test(context);
  const amounts = findAmounts(context);
  const multiple = context.match(/(\d+(?:\.\d+)?)\s*(?:x|times)\s+(?:the\s+)?(?:fees|amounts paid)/i);
  const monthsFees = context.match(/fees paid[^.]*?(?:preceding|previous|prior)\s+(\d+)\s+months/i);
  if (uncapped) {
    return {
      value: 'Uncapped / unlimited liability',
      details: { uncapped: true, capAmount: null, multiple: null },
      quote: quote(context), confidence: 0.9,
      unusual: true,
      unusualReason: 'Liability is explicitly uncapped — worst-case exposure is unlimited.',
    };
  }
  if (amounts.length || multiple || monthsFees) {
    const cap = amounts.length ? formatAmount(amounts[0]) : null;
    return {
      value: [
        cap ? `Capped at ${cap}` : null,
        multiple ? `${multiple[1]}× fees paid` : null,
        monthsFees ? `fees paid in the preceding ${monthsFees[1]} months` : null,
      ].filter(Boolean).join(' · '),
      details: { uncapped: false, capAmount: amounts[0] || null, multiple: multiple ? Number(multiple[1]) : null, monthsFees: monthsFees ? Number(monthsFees[1]) : null },
      quote: quote(context), confidence: 0.9,
    };
  }
  return {
    value: 'Liability mentioned, but no cap amount or multiple found',
    details: { uncapped: false, capAmount: null, multiple: null },
    quote: quote(context), confidence: 0.55,
    unusual: true,
    unusualReason: 'Liability is discussed but no clear cap was found — a lawyer should confirm the actual limit.',
  };
}

function extractIndemnity(sentences) {
  const hit = findContext(sentences, /indemnif/i);
  if (!hit) return null;
  const { context } = hit;
  const uncapped = /uncapped|unlimited|not subject to any (?:cap|limitation)|without limitation|all claims[^.]*of any kind/i.test(context);
  return {
    value: uncapped ? 'Indemnity present — uncapped / unlimited' : 'Indemnity present (no uncapped wording found)',
    details: { uncapped },
    quote: quote(context),
    confidence: 0.88,
    unusual: uncapped,
    unusualReason: uncapped
      ? 'The indemnity is uncapped — it is not limited by any liability cap, so exposure could far exceed the contract value.'
      : undefined,
  };
}

function extractConfidentiality(sentences) {
  const hit = findContext(sentences, /confidential/i);
  if (!hit) return null;
  // Prefer a sentence that ties confidentiality to a survival period.
  const periodSentence = sentences.find((s) => /confidential/i.test(s) && /(?:survive|period|for)\b[^.]*?(?:years?|months?)/i.test(s) && parseDuration(s));
  const indefinite = /indefinite|in perpetuity|perpetual confidentiality/i.test(hit.context);
  const d = periodSentence ? parseDuration(periodSentence) : null;
  return {
    value: indefinite
      ? 'Confidentiality obligation is indefinite / perpetual'
      : d ? `Confidential for ${d.value} ${d.unit}${d.value === 1 ? '' : 's'}` : 'Confidentiality obligation stated (period not parsed)',
    details: { period: d, indefinite },
    quote: quote(periodSentence || hit.sentence),
    confidence: d || indefinite ? 0.88 : 0.6,
    unusual: Boolean(indefinite || (d && d.days > 5 * 365)),
    unusualReason: indefinite
      ? 'Confidentiality never expires — unusual for ordinary business information.'
      : d && d.days > 5 * 365
        ? 'Confidentiality period exceeds five years — longer than typical for commercial contracts.'
        : undefined,
  };
}

function extractGoverningLaw(sentences) {
  const found = findContext(sentences, /governed by|governing law|jurisdiction/i);
  if (!found) return null;
  const hit = found.context;
  const law = hit.match(/governed by the laws of ([^.;]+)/i) || hit.match(/laws of ([^.;]+?) shall govern/i);
  const courts = hit.match(/courts (?:in|of) ([^.;]+?)(?: shall| will| have|$)/i);
  const parts = [];
  if (law) parts.push(`Laws of ${law[1].trim()}`);
  if (courts) parts.push(`courts in ${courts[1].trim()}`);
  return {
    value: parts.join(' · ') || 'Governing law / jurisdiction mentioned',
    details: { law: law ? law[1].trim() : null, jurisdiction: courts ? courts[1].trim() : null },
    quote: quote(hit),
    confidence: law ? 0.92 : 0.65,
  };
}

function extractNotice(sentences) {
  const hit = sentences.find((s) => /\bnotices?\b/i.test(s) && /in writing|by email|deemed|sent to|delivered/i.test(s));
  if (!hit) return null;
  const methods = [];
  if (/email/i.test(hit)) methods.push('email');
  if (/courier/i.test(hit)) methods.push('courier');
  if (/registered post|registered mail/i.test(hit)) methods.push('registered post');
  if (/in writing/i.test(hit) && !methods.length) methods.push('in writing');
  const deemed = /deemed (?:received|given|served)/i.test(hit);
  return {
    value: [
      methods.length ? `Written notice by ${methods.join(' + ')}` : 'Notice procedure stated',
      deemed ? 'deemed-received rule included' : null,
    ].filter(Boolean).join(' · '),
    details: { methods, deemedReceived: deemed },
    quote: quote(hit),
    confidence: 0.85,
  };
}

function extractIp(sentences) {
  const hits = sentences.filter((s) => /intellectual property|ownership|owns?\b|licen[cs]e/i.test(s));
  if (!hits.length) return null;
  const grab = hits.find((s) => /(?:provider|vendor|company|we) owns all (?:feedback|usage data|customer data|data|rights)|assigns all rights/i.test(s));
  const customerOwns = hits.find((s) => /customer owns|you own|client owns/i.test(s));
  const parts = [];
  if (customerOwns) parts.push('customer owns its data/materials');
  if (grab) parts.push('provider owns all feedback/usage data');
  if (!parts.length) parts.push('IP ownership / licence terms stated');
  return {
    value: parts.join(' · '),
    details: { providerOwnsAll: Boolean(grab), customerOwnsData: Boolean(customerOwns) },
    quote: quote([grab, customerOwns].filter(Boolean).join(' ') || hits[0]),
    confidence: 0.82,
    unusual: Boolean(grab),
    unusualReason: grab
      ? 'The provider owns all feedback/usage data (and derivative works) — check you are not giving away rights in your own data or ideas.'
      : undefined,
  };
}

function extractDataProtection(sentences) {
  const hit = findContext(sentences, /personal data|data protection|gdpr|dpdp|privacy law/i);
  if (!hit) return null;
  const { context } = hit;
  const laws = [];
  if (/digital personal data protection|dpdp/i.test(context)) laws.push('India DPDP Act');
  if (/gdpr|general data protection regulation/i.test(context)) laws.push('GDPR');
  if (/ccpa|cpra/i.test(context)) laws.push('CCPA/CPRA');
  const breach = context.match(/breach[^.]*?\(?(\d+)\)?\s*hours/i) || context.match(/\(?(\d+)\)?\s*hours[^.]*?breach/i);
  const sell = /sell (?:your |customer )?personal data|share personal data for marketing/i.test(context);
  return {
    value: [
      laws.length ? laws.join(' + ') : 'Personal-data handling mentioned',
      breach ? `breach notification within ${breach[1]} hours` : 'no breach-notification window found',
    ].join(' · '),
    details: { laws, breachNoticeHours: breach ? Number(breach[1]) : null },
    quote: quote(context),
    confidence: laws.length || breach ? 0.88 : 0.6,
    unusual: sell,
    unusualReason: sell ? 'The text appears to allow selling/sharing personal data — verify carefully.' : undefined,
  };
}

const EXTRACTORS = {
  parties: (text, sentences) => extractParties(text, sentences),
  effective_date: (_text, sentences) => extractEffectiveDate(sentences),
  term: (_text, sentences) => extractTerm(sentences),
  renewal: (_text, sentences) => extractRenewal(sentences),
  termination: (_text, sentences) => extractTermination(sentences),
  payment: (_text, sentences) => extractPayment(sentences),
  liability_cap: (_text, sentences) => extractLiability(sentences),
  indemnity: (_text, sentences) => extractIndemnity(sentences),
  confidentiality: (_text, sentences) => extractConfidentiality(sentences),
  governing_law: (_text, sentences) => extractGoverningLaw(sentences),
  notice: (_text, sentences) => extractNotice(sentences),
  ip_ownership: (_text, sentences) => extractIp(sentences),
  data_protection: (_text, sentences) => extractDataProtection(sentences),
};

// ---------------------------------------------------------------------------
// Risk scoring — documented heuristic, not a legal judgement.
//   Missing expected clause:  high 12 · medium 6 · low 3
//   Unusual clause:           high 15 · medium 8 · low 4
//   Specific aggravators:     uncapped liability +10 · uncapped indemnity +8
//                             auto-renewal opt-out ≤ 30 days +8
//                             termination without notice +8 · Net > 60 +5
// Total is capped at 100. Bands: <20 Low · <40 Moderate · <65 Elevated · ≥65 High.
// ---------------------------------------------------------------------------

export const RISK_WEIGHTS = {
  missing: { high: 12, medium: 6, low: 3 },
  unusual: { high: 15, medium: 8, low: 4 },
};

export function riskBand(score) {
  if (score < 20) return 'Low';
  if (score < 40) return 'Moderate';
  if (score < 65) return 'Elevated';
  return 'High';
}

export function scoreRisk(clauses) {
  const breakdown = [];
  const add = (label, points) => { if (points > 0) breakdown.push({ label, points }); };
  const byId = Object.fromEntries(clauses.map((c) => [c.id, c]));

  for (const clause of clauses) {
    if (!clause.expected) continue;
    if (clause.status === 'missing') {
      add(`Missing ${clause.label.toLowerCase()} clause (${clause.severity} severity)`, RISK_WEIGHTS.missing[clause.severity]);
    } else if (clause.status === 'unusual') {
      add(`Unusual ${clause.label.toLowerCase()} clause (${clause.severity} severity)`, RISK_WEIGHTS.unusual[clause.severity]);
    }
  }
  if (byId.liability_cap?.details?.uncapped) add('Aggravator: uncapped liability', 10);
  if (byId.indemnity?.details?.uncapped) add('Aggravator: uncapped indemnity', 8);
  const renewal = byId.renewal?.details;
  if (renewal?.type === 'auto' && renewal.noticeDays != null && renewal.noticeDays <= 30) {
    add(`Aggravator: auto-renewal with only ${renewal.noticeDays} days to opt out`, 8);
  }
  if (byId.termination?.details?.withoutNotice) add('Aggravator: termination without notice', 8);
  const netDays = byId.payment?.details?.netDays;
  if (netDays != null && netDays > 60) add(`Aggravator: slow payment terms (Net ${netDays})`, 5);

  const raw = breakdown.reduce((sum, b) => sum + b.points, 0);
  const score = Math.min(100, raw);
  return { score, band: riskBand(score), breakdown, capped: raw > 100 };
}

// ---------------------------------------------------------------------------
// Main analysis
// ---------------------------------------------------------------------------

export function analyzeContract(text) {
  const raw = typeof text === 'string' ? text : '';
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Paste contract text or load a sample contract first — the input is empty.', clauses: [], keyFacts: null, risk: null };
  }
  if (trimmed.length < MIN_INPUT_CHARS) {
    return { ok: false, error: `That text is only ${trimmed.length} characters — too short to be a contract. Paste the full contract text (at least ${MIN_INPUT_CHARS} characters).`, clauses: [], keyFacts: null, risk: null };
  }
  if (trimmed.length > MAX_INPUT_CHARS) {
    return { ok: false, error: `That text is ${trimmed.length.toLocaleString('en-US')} characters, over the ${MAX_INPUT_CHARS.toLocaleString('en-US')}-character limit for in-browser analysis. Paste the relevant sections instead.`, clauses: [], keyFacts: null, risk: null };
  }

  const documentType = detectDocumentType(trimmed);
  const sentences = splitSentences(trimmed);

  const clauses = CLAUSE_DEFINITIONS.map((def) => {
    const expected = def.expectedFor.includes(documentType);
    const found = EXTRACTORS[def.id](trimmed, sentences);
    if (!found) {
      return {
        id: def.id, label: def.label, severity: def.severity, expected,
        status: expected ? 'missing' : 'not_applicable',
        value: expected ? 'Not found in the text' : 'Not expected for this document type',
        details: {}, quote: null, confidence: 0,
        explanation: def.means,
        finding: expected
          ? `No ${def.label.toLowerCase()} clause was found. ${def.severity === 'high' ? 'This is a high-severity gap — raise it before signing.' : 'Confirm whether this is intentional or covered in another document.'}`
          : `Not expected in a ${DOCUMENT_TYPE_LABELS[documentType]}, so its absence is not scored.`,
      };
    }
    const status = found.unusual ? 'unusual' : 'present';
    return {
      id: def.id, label: def.label, severity: def.severity, expected,
      status,
      value: found.value,
      details: found.details || {},
      quote: found.quote || null,
      confidence: found.confidence,
      explanation: def.means,
      finding: found.unusualReason || 'Found and looks conventional on a first pass — still have a lawyer confirm the wording.',
    };
  });

  const byId = Object.fromEntries(clauses.map((c) => [c.id, c]));
  const keyFacts = {
    documentType,
    documentTypeLabel: DOCUMENT_TYPE_LABELS[documentType],
    parties: byId.parties.details.parties || [],
    effectiveDate: byId.effective_date.details.date || null,
    term: byId.term.status === 'present' || byId.term.status === 'unusual' ? byId.term.value : null,
    renewal: byId.renewal.details.type || null,
    amounts: findAmounts(trimmed),
    noticeDays: {
      renewalOptOut: byId.renewal.details.noticeDays ?? null,
      terminationForConvenience: byId.termination.details.convenienceDays ?? null,
      curePeriod: byId.termination.details.cureDays ?? null,
      paymentNet: byId.payment.details.netDays ?? null,
    },
    governingLaw: byId.governing_law.details.law || null,
    liabilityCap: ['present', 'unusual'].includes(byId.liability_cap.status) ? byId.liability_cap.value : null,
  };

  const risk = scoreRisk(clauses);
  const stats = {
    expected: clauses.filter((c) => c.expected).length,
    present: clauses.filter((c) => c.status === 'present').length,
    missing: clauses.filter((c) => c.status === 'missing').length,
    unusual: clauses.filter((c) => c.status === 'unusual').length,
    characters: trimmed.length,
    sentences: sentences.length,
  };

  return { ok: true, error: null, documentType, clauses, checklist: clauses, keyFacts, risk, stats };
}

/** Search/filter clause cards by free text and/or status. */
export function filterClauses(clauses, { query = '', status = 'all' } = {}) {
  const q = query.trim().toLowerCase();
  return (clauses || []).filter((c) => {
    if (status !== 'all' && c.status !== status) return false;
    if (!q) return true;
    return [c.label, c.value, c.finding, c.explanation, c.quote || '']
      .join(' ').toLowerCase().includes(q);
  });
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

export function toJSONExport(analysis, meta = {}) {
  return {
    tool: 'ClauseCheck',
    disclaimer: DISCLAIMER,
    method: 'Pattern-based extraction (regex + heuristics) in the browser — not an LLM, not legal advice.',
    exportedAt: meta.exportedAt || null,
    sourceName: meta.sourceName || 'Pasted contract text',
    documentType: analysis?.documentType || null,
    keyFacts: analysis?.keyFacts || null,
    risk: analysis?.risk || null,
    stats: analysis?.stats || null,
    clauses: (analysis?.clauses || []).map((c) => ({
      id: c.id, label: c.label, status: c.status, severity: c.severity,
      expected: c.expected, value: c.value, confidence: c.confidence,
      quote: c.quote, finding: c.finding, explanation: c.explanation,
      details: c.details,
    })),
  };
}

export function toMarkdownMemo(analysis, meta = {}) {
  const name = meta.sourceName || 'Pasted contract text';
  if (!analysis?.ok) return `# ClauseCheck review memo — ${name}\n\n> ${DISCLAIMER}\n\nNo analysis available.\n`;
  const { keyFacts, risk, clauses, stats } = analysis;
  const lines = [
    `# ClauseCheck review memo — ${name}`,
    '',
    `> **${DISCLAIMER}** Pattern-based extraction in the browser (regex + heuristics, not an LLM). Verify every point against the signed contract.`,
    '',
    `**Document type (detected):** ${keyFacts.documentTypeLabel}`,
    `**Risk score:** ${risk.score}/100 (${risk.band}) — heuristic only, see breakdown below.`,
    `**Checklist:** ${stats.present} present · ${stats.unusual} unusual · ${stats.missing} missing (of ${stats.expected} expected clauses)`,
    '',
    '## Key facts',
    '',
    `- **Parties:** ${keyFacts.parties.length ? keyFacts.parties.map((p) => p.role ? `${p.name} (“${p.role}”)` : p.name).join(' and ') : 'Not found'}`,
    `- **Effective date:** ${keyFacts.effectiveDate || 'Not found'}`,
    `- **Term:** ${keyFacts.term || 'Not found'}`,
    `- **Amounts mentioned:** ${keyFacts.amounts.length ? keyFacts.amounts.map((a) => a.formatted).join(', ') : 'None found'}`,
    `- **Notice days:** renewal opt-out ${keyFacts.noticeDays.renewalOptOut ?? '—'} · termination for convenience ${keyFacts.noticeDays.terminationForConvenience ?? '—'} · cure period ${keyFacts.noticeDays.curePeriod ?? '—'} · payment Net ${keyFacts.noticeDays.paymentNet ?? '—'}`,
    `- **Governing law:** ${keyFacts.governingLaw || 'Not found'}`,
    `- **Liability cap:** ${keyFacts.liabilityCap || 'Not found'}`,
    '',
    '## Risk breakdown',
    '',
    ...(risk.breakdown.length
      ? risk.breakdown.map((b) => `- +${b.points} — ${b.label}`)
      : ['- No risk points: every expected clause was found and none looked unusual.']),
    '',
    '## Clause checklist',
    '',
    '| Clause | Status | Severity | Extracted value | Confidence |',
    '| --- | --- | --- | --- | --- |',
    ...clauses.map((c) => `| ${c.label} | ${c.status.replace('_', ' ')} | ${c.severity} | ${String(c.value).replace(/\|/g, '\\|')} | ${c.confidence ? `${Math.round(c.confidence * 100)}%` : '—'} |`),
    '',
    '## Findings in detail',
    '',
  ];
  for (const c of clauses) {
    lines.push(`### ${c.label} — ${c.status.replace('_', ' ')} (${c.severity} severity)`, '');
    lines.push(`- **Value:** ${c.value}`);
    lines.push(`- **Finding:** ${c.finding}`);
    lines.push(`- **What this means:** ${c.explanation}`);
    if (c.quote) lines.push(`- **Source quote:** “${c.quote}”`);
    lines.push('');
  }
  lines.push('---', '', `Generated by ClauseCheck. ${DISCLAIMER}`);
  return `${lines.join('\n')}\n`;
}

export { definitionOf };
