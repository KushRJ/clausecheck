import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseWordNumber, parseDuration, extractNoticeDays, parseDate, findDate,
  parseMoneyAmount, findAmounts, splitSentences, detectDocumentType,
  analyzeContract, filterClauses, scoreRisk, riskBand,
  toJSONExport, toMarkdownMemo, DISCLAIMER,
} from '../js/clause-core.js';
import { SAMPLE_CONTRACTS } from '../js/sample-data.js';

const sample = (id) => SAMPLE_CONTRACTS.find((s) => s.id === id);
const analyze = (id) => analyzeContract(sample(id).text);
const clause = (analysis, id) => analysis.clauses.find((c) => c.id === id);

// --- parsing primitives ----------------------------------------------------

test('parseWordNumber handles words, compounds and digits', () => {
  assert.equal(parseWordNumber('thirty'), 30);
  assert.equal(parseWordNumber('seventy-two'), 72);
  assert.equal(parseWordNumber('ninety'), 90);
  assert.equal(parseWordNumber('12'), 12);
  assert.equal(parseWordNumber('banana'), null);
});

test('parseDuration handles parenthesised, numeric and word durations', () => {
  assert.deepEqual(
    (({ value, unit }) => ({ value, unit }))(parseDuration('on ninety (90) days’ notice')),
    { value: 90, unit: 'day' },
  );
  assert.equal(parseDuration('within 72 hours').value, 72);
  assert.equal(parseDuration('twelve (12) months').unit, 'month');
  assert.equal(parseDuration('for three years').value, 3);
  assert.equal(parseDuration('no duration here'), null);
});

test('extractNoticeDays finds notice windows in contract phrasing', () => {
  assert.equal(extractNoticeDays('terminate on ninety (90) days’ prior written notice'), 90);
  assert.equal(extractNoticeDays('notice of non-renewal at least fifteen (15) days before expiry'), 15);
  assert.equal(extractNoticeDays('fails to cure within thirty (30) days after receiving written notice'), 30);
  assert.equal(extractNoticeDays('no numbers at all'), null);
});

test('parseDate / findDate handle contract date formats and reject junk', () => {
  assert.equal(parseDate('1 January 2027'), '2027-01-01');
  assert.equal(parseDate('February 15, 2027'), '2027-02-15');
  assert.equal(parseDate('2027-02-10'), '2027-02-10');
  assert.equal(parseDate('31/02/2027'), null);
  assert.equal(findDate('The Effective Date is 10 February 2027.'), '2027-02-10');
  assert.equal(findDate('no date in this sentence'), null);
});

test('parseMoneyAmount handles currencies, Indian grouping and multipliers', () => {
  assert.deepEqual(
    (({ value, currency }) => ({ value, currency }))(parseMoneyAmount('USD 120,000')),
    { value: 120000, currency: 'USD' },
  );
  assert.equal(parseMoneyAmount('₹50,00,000').value, 5000000);
  assert.equal(parseMoneyAmount('$1.5 million').value, 1500000);
  assert.equal(parseMoneyAmount('Rs. 2 lakh').value, 200000);
  assert.equal(parseMoneyAmount('not money'), null);
});

test('findAmounts returns distinct amounts in order', () => {
  const amounts = findAmounts('Fees of USD 48,000 per year, capped at USD 250,000, fees again USD 48,000.');
  assert.deepEqual(amounts.map((a) => a.formatted), ['USD 48,000', 'USD 250,000']);
});

test('splitSentences protects Pvt. Ltd. and drops section headings', () => {
  const sentences = splitSentences('4. Fees and Payment. Customer is Acme Pvt. Ltd. and pays Net 30. Provider is Beta Inc. and invoices monthly.');
  assert.ok(sentences.some((s) => s.includes('Acme Pvt. Ltd.')));
  assert.ok(!sentences.some((s) => s === 'Fees and Payment.'));
  assert.ok(!sentences.some((s) => s === '4.'));
});

test('detectDocumentType classifies the three samples', () => {
  assert.equal(detectDocumentType(sample('vendor-msa').text), 'msa');
  assert.equal(detectDocumentType(sample('nda').text), 'nda');
  assert.equal(detectDocumentType(sample('saas-terms').text), 'saas');
  assert.equal(detectDocumentType('Some random agreement about widgets.'), 'general');
});

// --- extraction on the complete MSA ----------------------------------------

test('MSA: parties, effective date and term extracted with quotes', () => {
  const a = analyze('vendor-msa');
  const parties = clause(a, 'parties');
  assert.equal(parties.status, 'present');
  assert.deepEqual(parties.details.parties.map((p) => p.name),
    ['Northwind Retail Pvt. Ltd.', 'CloudServe Technologies Inc.']);
  assert.deepEqual(parties.details.parties.map((p) => p.role), ['Customer', 'Provider']);
  assert.ok(parties.quote.includes('Northwind'));
  assert.ok(parties.confidence >= 0.9);
  assert.equal(clause(a, 'effective_date').details.date, '2027-01-01');
  assert.equal(clause(a, 'term').value, '3 years');
});

test('MSA: manual renewal with 60-day window is present, not unusual', () => {
  const renewal = clause(analyze('vendor-msa'), 'renewal');
  assert.equal(renewal.status, 'present');
  assert.equal(renewal.details.type, 'manual');
  assert.equal(renewal.details.noticeDays, 60);
});

test('MSA: termination for convenience and cause with notice/cure days', () => {
  const termination = clause(analyze('vendor-msa'), 'termination');
  assert.equal(termination.status, 'present');
  assert.equal(termination.details.convenienceDays, 90);
  assert.equal(termination.details.cureDays, 30);
  assert.equal(termination.details.withoutNotice, false);
});

test('MSA: payment terms (amount, yearly, Net 30)', () => {
  const payment = clause(analyze('vendor-msa'), 'payment');
  assert.equal(payment.status, 'present');
  assert.equal(payment.details.netDays, 30);
  assert.equal(payment.details.amounts[0].value, 120000);
  assert.match(payment.value, /Net 30/);
});

test('MSA: liability cap amount and non-uncapped indemnity', () => {
  const a = analyze('vendor-msa');
  const liability = clause(a, 'liability_cap');
  assert.equal(liability.status, 'present');
  assert.equal(liability.details.uncapped, false);
  assert.equal(liability.details.capAmount.value, 250000);
  const indemnity = clause(a, 'indemnity');
  assert.equal(indemnity.status, 'present');
  assert.equal(indemnity.details.uncapped, false);
});

test('MSA: confidentiality period, governing law, notice, IP, data protection', () => {
  const a = analyze('vendor-msa');
  assert.match(clause(a, 'confidentiality').value, /3 years/);
  const law = clause(a, 'governing_law');
  assert.equal(law.details.law, 'India');
  assert.match(law.details.jurisdiction, /Bengaluru/);
  assert.deepEqual(clause(a, 'notice').details.methods, ['email', 'courier']);
  assert.equal(clause(a, 'ip_ownership').status, 'present');
  assert.equal(clause(a, 'ip_ownership').details.customerOwnsData, true);
  const dp = clause(a, 'data_protection');
  assert.deepEqual(dp.details.laws, ['India DPDP Act', 'GDPR']);
  assert.equal(dp.details.breachNoticeHours, 72);
});

test('MSA: every expected clause present, risk score 0 (Low)', () => {
  const a = analyze('vendor-msa');
  assert.equal(a.stats.missing, 0);
  assert.equal(a.stats.unusual, 0);
  assert.equal(a.stats.present, 13);
  assert.equal(a.risk.score, 0);
  assert.equal(a.risk.band, 'Low');
  assert.deepEqual(a.risk.breakdown, []);
});

test('every clause carries a plain-English explanation', () => {
  for (const c of analyze('vendor-msa').clauses) {
    assert.ok(c.explanation.length > 40, `${c.id} explanation too short`);
    assert.ok(['high', 'medium', 'low'].includes(c.severity));
  }
});

// --- NDA: document-type-aware expectations ---------------------------------

test('NDA: only NDA-relevant clauses expected; rest not applicable, risk 0', () => {
  const a = analyze('nda');
  assert.equal(a.documentType, 'nda');
  assert.equal(a.stats.expected, 7);
  assert.equal(clause(a, 'payment').status, 'not_applicable');
  assert.equal(clause(a, 'liability_cap').status, 'not_applicable');
  assert.equal(clause(a, 'confidentiality').status, 'present');
  assert.equal(clause(a, 'governing_law').details.law, 'India');
  assert.equal(a.risk.score, 0);
});

// --- SaaS: the deliberately risky sample ------------------------------------

test('SaaS: missing liability cap and governing law detected as missing', () => {
  const a = analyze('saas-terms');
  const liability = clause(a, 'liability_cap');
  assert.equal(liability.status, 'missing');
  assert.equal(liability.severity, 'high');
  assert.equal(liability.quote, null);
  const law = clause(a, 'governing_law');
  assert.equal(law.status, 'missing');
  assert.equal(a.keyFacts.governingLaw, null);
  assert.equal(a.keyFacts.liabilityCap, null);
});

test('SaaS: auto-renewal with 15-day opt-out is unusual', () => {
  const renewal = clause(analyze('saas-terms'), 'renewal');
  assert.equal(renewal.status, 'unusual');
  assert.equal(renewal.details.type, 'auto');
  assert.equal(renewal.details.noticeDays, 15);
  assert.match(renewal.finding, /15 days/);
});

test('SaaS: uncapped indemnity and immediate termination are unusual', () => {
  const a = analyze('saas-terms');
  const indemnity = clause(a, 'indemnity');
  assert.equal(indemnity.status, 'unusual');
  assert.equal(indemnity.details.uncapped, true);
  const termination = clause(a, 'termination');
  assert.equal(termination.status, 'unusual');
  assert.equal(termination.details.withoutNotice, true);
  assert.equal(clause(a, 'ip_ownership').status, 'unusual');
});

test('SaaS: payment Net 15 with 15% renewal increase flagged', () => {
  const payment = clause(analyze('saas-terms'), 'payment');
  assert.equal(payment.details.netDays, 15);
  assert.equal(payment.details.feeIncreasePct, 15);
  assert.equal(payment.status, 'unusual');
});

test('risk ordering: SaaS far riskier than MSA and NDA, breakdown explains why', () => {
  const msa = analyze('vendor-msa');
  const nda = analyze('nda');
  const saas = analyze('saas-terms');
  assert.ok(saas.risk.score > msa.risk.score);
  assert.ok(saas.risk.score > nda.risk.score);
  assert.equal(saas.risk.band, 'High');
  assert.ok(saas.risk.score >= 65 && saas.risk.score <= 100);
  const labels = saas.risk.breakdown.map((b) => b.label).join(' | ');
  assert.match(labels, /Missing liability cap/);
  assert.match(labels, /Missing governing law/);
  assert.match(labels, /uncapped indemnity/);
  assert.match(labels, /auto-renewal with only 15 days/);
  const sum = saas.risk.breakdown.reduce((s, b) => s + b.points, 0);
  assert.equal(Math.min(100, sum), saas.risk.score);
});

// --- synthetic clauses -------------------------------------------------------

const wrap = (body) => `SERVICES AGREEMENT\n\nThis Agreement is entered into by and between Example Pvt. Ltd. ("Customer") and Vendor Inc. ("Provider"). The Effective Date is 1 March 2027. ${body} All notices must be in writing and sent by email. This Agreement is governed by the laws of India.`;

test('uncapped liability wording is detected and aggravated in risk score', () => {
  const a = analyzeContract(wrap(
    'The initial term shall be one (1) year. Fees are USD 10,000 per year, payable Net 30. '
    + 'Each party’s liability under this Agreement shall be unlimited and uncapped. '
    + 'Each party shall indemnify the other against third-party claims. '
    + 'Confidential Information must be kept confidential for two (2) years. '
    + 'Either party may terminate for convenience on thirty (30) days’ notice. '
    + 'Customer owns its data. Provider will process personal data under the GDPR.',
  ));
  const liability = clause(a, 'liability_cap');
  assert.equal(liability.status, 'unusual');
  assert.equal(liability.details.uncapped, true);
  assert.ok(a.risk.breakdown.some((b) => /uncapped liability/.test(b.label) && b.points === 10));
});

test('liability cap as a multiple of fees is extracted', () => {
  const a = analyzeContract(wrap(
    'The initial term shall be one (1) year. Provider’s aggregate liability shall not exceed 2x the fees paid in the preceding 12 months. '
    + 'Either party may terminate for convenience on thirty (30) days’ notice.',
  ));
  const liability = clause(a, 'liability_cap');
  assert.equal(liability.status, 'present');
  assert.equal(liability.details.multiple, 2);
  assert.match(liability.value, /2× fees/);
});

test('auto-renewal with a generous 90-day opt-out is not unusual', () => {
  const a = analyzeContract(wrap(
    'The initial term shall be one (1) year. This Agreement will automatically renew for successive one (1) year periods unless either party gives notice at least ninety (90) days before renewal. '
    + 'Either party may terminate for convenience on thirty (30) days’ notice.',
  ));
  const renewal = clause(a, 'renewal');
  assert.equal(renewal.details.type, 'auto');
  assert.equal(renewal.details.noticeDays, 90);
  assert.equal(renewal.status, 'present');
});

test('key facts strip data: parties, dates, amounts, notice days', () => {
  const a = analyze('vendor-msa');
  assert.equal(a.keyFacts.parties.length, 2);
  assert.equal(a.keyFacts.effectiveDate, '2027-01-01');
  assert.deepEqual(a.keyFacts.amounts.map((x) => x.formatted), ['USD 120,000', 'USD 250,000']);
  assert.equal(a.keyFacts.noticeDays.renewalOptOut, 60);
  assert.equal(a.keyFacts.noticeDays.terminationForConvenience, 90);
  assert.equal(a.keyFacts.noticeDays.paymentNet, 30);
  assert.equal(a.keyFacts.governingLaw, 'India');
});

// --- validation, filtering, scoring bands, export ---------------------------

test('empty, whitespace, too-short and oversize inputs fail with friendly errors', () => {
  for (const bad of ['', '   \n  ', null, undefined]) {
    const a = analyzeContract(bad);
    assert.equal(a.ok, false);
    assert.match(a.error, /empty/i);
    assert.deepEqual(a.clauses, []);
  }
  const short = analyzeContract('A very short contract.');
  assert.equal(short.ok, false);
  assert.match(short.error, /too short/i);
  const huge = analyzeContract('x'.repeat(200001));
  assert.equal(huge.ok, false);
  assert.match(huge.error, /limit/i);
});

test('filterClauses searches text and filters by status', () => {
  const a = analyze('saas-terms');
  assert.deepEqual(
    filterClauses(a.clauses, { status: 'missing' }).map((c) => c.id).sort(),
    ['governing_law', 'liability_cap'],
  );
  assert.ok(filterClauses(a.clauses, { query: 'indemnity' }).some((c) => c.id === 'indemnity'));
  assert.equal(filterClauses(a.clauses, { query: 'zzz-no-match' }).length, 0);
  assert.equal(filterClauses(a.clauses).length, a.clauses.length);
});

test('riskBand thresholds and scoreRisk cap at 100', () => {
  assert.equal(riskBand(0), 'Low');
  assert.equal(riskBand(19), 'Low');
  assert.equal(riskBand(20), 'Moderate');
  assert.equal(riskBand(40), 'Elevated');
  assert.equal(riskBand(65), 'High');
  const everythingBad = analyzeContract(wrap('Nothing else is agreed in this document at all.'));
  assert.ok(everythingBad.risk.score <= 100);
  assert.ok(scoreRisk(everythingBad.clauses).score <= 100);
});

test('JSON export shape carries disclaimer, risk, key facts and clauses', () => {
  const out = toJSONExport(analyze('saas-terms'), { sourceName: 'SaaS sample', exportedAt: '2027-01-01T00:00:00Z' });
  assert.equal(out.tool, 'ClauseCheck');
  assert.equal(out.disclaimer, DISCLAIMER);
  assert.match(out.method, /not an LLM/i);
  assert.equal(out.sourceName, 'SaaS sample');
  assert.equal(out.risk.band, 'High');
  assert.equal(out.clauses.length, 13);
  const liability = out.clauses.find((c) => c.id === 'liability_cap');
  assert.equal(liability.status, 'missing');
  assert.ok('quote' in liability && 'confidence' in liability && 'explanation' in liability);
  assert.ok(Array.isArray(out.keyFacts.amounts));
});

test('Markdown memo contains disclaimer, key facts, breakdown and checklist', () => {
  const memo = toMarkdownMemo(analyze('saas-terms'), { sourceName: 'SaaS sample' });
  assert.match(memo, /# ClauseCheck review memo — SaaS sample/);
  assert.ok(memo.includes(DISCLAIMER));
  assert.match(memo, /Risk score:\*\* \d+\/100 \(High\)/);
  assert.match(memo, /## Key facts/);
  assert.match(memo, /BrightCart Inc\./);
  assert.match(memo, /Missing liability cap/);
  assert.match(memo, /\| Liability cap \| missing \| high \|/);
  assert.match(memo, /What this means:/);
  assert.match(memo, /Source quote:/);
});
