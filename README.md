# ClauseCheck

**Contract clause extraction and a missing-clause risk checklist, in your browser.**
Paste a contract (or load one of three bundled fictional samples) and ClauseCheck extracts
parties, effective date, term, renewal, termination, payment terms, liability cap, indemnity,
confidentiality period, governing law/jurisdiction, notice clause, IP ownership and data
protection — each with a confidence score and the exact source quote. A checklist flags expected
clauses that are **present / missing / unusual** with severity and a plain-English
“What this means” explanation, a documented heuristic produces a risk score with a full
breakdown, and you can export a Markdown review memo or JSON.

> **⚠ Not legal advice — first-pass extraction only, have a lawyer review.**
> ClauseCheck is a triage aid. It surfaces clauses and gaps; it does not interpret legal
> effect, and a clause it calls “present” may still be unenforceable or one-sided.

> **Pattern-based extraction in your browser — no server, no API keys.** Everything runs
> client-side in vanilla JavaScript. Your contract never leaves the tab.

Part of [Kush Jain's portfolio](https://kushrj.github.io) — Data Scientist working on
production GenAI (LLM document/ticket triage, RAG chatbots, reporting automation).
ClauseCheck is the zero-cost, static-site distillation of a contract-review pipeline:
extract → checklist → risk triage → review memo, with the OCR/LLM layers honestly swapped
for deterministic patterns so it can run anywhere for free.

## The problem

The expensive contract mistakes are usually quiet ones: a liability cap that simply isn't
there, an auto-renewal you can only escape in a 15-day window, an indemnity that is
explicitly uncapped, no governing law at all. A full legal review catches these, but it is
slow and costly to run on every vendor MSA, NDA and SaaS click-through. The production
pattern is triage first: extract the clauses that carry the risk, show the source text for
each one, flag what is missing or unusual, and route human attention to exactly those
points. ClauseCheck implements that first pass — and labels its own limits honestly.

## Features

- **Bring your own contract** — paste contract text or upload a `.txt` / `.md` file; or
  explore the three bundled fictional samples (embedded in JS, so they load instantly,
  including from `file://`):
  - **Vendor MSA (complete)** — every expected clause present, capped liability
    (USD 250,000), manual renewal, Net 30 → risk **0/100 (Low)**.
  - **NDA (short)** — only the 7 clauses an NDA needs are expected, so it is not
    penalised for having no payment terms → risk **0/100 (Low)**.
  - **SaaS terms (deliberately risky)** — no liability cap, no governing law,
    auto-renewal with a 15-day opt-out, uncapped indemnity, immediate termination
    without notice, provider owns all feedback/usage data → risk **96/100 (High)**.
- **13 clause types extracted** — parties (with roles), effective date, term/duration,
  renewal (auto/manual + notice window), termination (for convenience/cause + notice and
  cure days), payment terms (Net days, amounts/fees, renewal increases), liability cap
  (amount, multiple of fees, or “uncapped”), indemnity (incl. uncapped detection),
  confidentiality period, governing law/jurisdiction, notice clause, IP ownership, and
  data protection (DPDP/GDPR/CCPA mentions, breach-notification window).
- **Confidence + provenance** — every clause shows a confidence score (how it was found)
  and expands to the exact source quote, so a human can verify each extraction in seconds.
- **Checklist with severity + plain English** — present / missing / unusual /
  not-applicable per clause, high/medium/low severity, a finding (“Auto-renews unless you
  opt out at least 15 days before renewal…”) and a “What this means” explanation for
  non-lawyers. Expected clauses depend on the detected document type (MSA / NDA / SaaS /
  general).
- **Key facts strip** — document type, parties, effective date, term, every amount
  mentioned, all notice-day windows (renewal opt-out, termination, cure, payment Net),
  governing law and liability cap at a glance.
- **Risk score with breakdown** — a documented heuristic (below), never a black box:
  every point is itemised.
- **Search & filter** — free-text search across clause labels, values, findings and source
  quotes, plus a status filter.
- **Export** — a Markdown **review memo** (disclaimer, key facts, risk breakdown,
  checklist table, per-clause findings with source quotes) and structured **JSON**
  (clauses with status/severity/confidence/quote/details, key facts, risk).
- **Production polish** — input validation with friendly errors (empty, too-short or
  oversize text; wrong file type; oversize file), empty states, responsive layout,
  keyboard-accessible controls with labels, focus styles and `aria-live` status regions,
  and semantic HTML throughout. Prominent “not legal advice” disclaimer in the hero, the
  results status and the “How it works” section.

## Risk-score heuristic (documented, not a legal judgement)

| Finding | Points |
| --- | --- |
| Missing expected clause | high severity **12** · medium **6** · low **3** |
| Unusual clause | high **15** · medium **8** · low **4** |
| Aggravator: uncapped liability | **+10** |
| Aggravator: uncapped indemnity | **+8** |
| Aggravator: auto-renewal opt-out window ≤ 30 days | **+8** |
| Aggravator: termination without notice | **+8** |
| Aggravator: slow payment terms (Net > 60) | **+5** |

Total capped at 100. Bands: **<20 Low · <40 Moderate · <65 Elevated · ≥65 High**.
The SaaS sample scores 96: missing liability cap (12) + missing governing law (6) +
unusual renewal (8) + unusual termination (15) + unusual payment increase (8) +
unusual uncapped indemnity (15) + unusual IP grab (8) + aggravators for the uncapped
indemnity (8), 15-day auto-renewal opt-out (8) and termination without notice (8).
The weights are deliberately simple and visible in `js/clause-core.js` (`RISK_WEIGHTS`)
so a legal team could retune them; they are a triage signal, not a measure of legal risk.

## Honest technique notes

| Piece | Technique | Limitation |
| --- | --- | --- |
| Clause extraction | Keyword-sentence search + dedicated parsers per clause type; numbered headings are stripped so they can't hijack context windows | Unusual wording can be missed — “missing” means “not found by these patterns”, not “definitely absent” |
| Parties | `between X (“Role”) and Y (“Role”)` pattern, with a looser fallback | Signature-block-only party lists and multi-party (3+) contracts are only partially handled |
| Dates / amounts / durations | Parsers for `1 January 2027`, `USD 120,000`, `₹50,00,000`, `$1.5 million`, `thirty (30) days`, `seventy-two (72) hours` | Spelled-out amounts (“one lakh rupees”) and relative dates (“30 days after go-live”) are not resolved |
| Unusual detection | Explicit wording checks: uncapped/unlimited, auto-renew + short window, terminate without notice, owns-all-feedback, fee increase >10%, confidentiality >5 years/indefinite | Subtly one-sided drafting without trigger words will read as “present” |
| Document type | Title/opening keywords (MSA / NDA / SaaS / general) decide which clauses are expected | A hybrid document (e.g. MSA + DPA schedule) gets one type's checklist |
| Confidence | Deterministic heuristic based on how the value was found | Not a calibrated probability — a triage signal |
| Overall | **Pattern-based extraction — not an LLM, no OCR** | Input must already be text; scanned PDFs/images are out of scope for the static demo. Cross-references (“subject to Section 9”), defined terms and schedules are not resolved |

## Architecture

Pure logic is separated from DOM code so extraction, checklist and risk scoring are
unit-testable in Node with no browser and no build step.

```mermaid
flowchart LR
    subgraph Input
        A[Paste contract text] --> P
        B[Upload .txt/.md] --> P
        C[Bundled fictional samples<br/>embedded in JS] --> P
    end
    subgraph Core["js/clause-core.js — pure, tested"]
        P[analyzeContract<br/>detect type · split sentences] --> E[13 clause extractors<br/>value · quote · confidence]
        E --> K[Checklist<br/>present / missing / unusual<br/>severity + plain English]
        K --> R[scoreRisk<br/>documented heuristic<br/>+ breakdown]
        E --> F[keyFacts<br/>parties · dates · amounts · notice days]
        R --> X[toMarkdownMemo / toJSONExport]
        K --> S[filterClauses<br/>search + status]
    end
    subgraph UI["Browser UI"]
        APP[js/app.js<br/>DOM wiring, state, download export] --> DOM[Key facts · risk panel<br/>checklist · clause cards]
    end
    Core --> APP
```

```
clausecheck/
├── index.html                  # semantic page shell, prominent disclaimer
├── css/styles.css              # dark portfolio theme, violet accent variation
├── js/
│   ├── clause-core.js          # pure logic: parsing, extraction, checklist, risk, export
│   ├── sample-data.js          # 3 bundled fictional contracts (embedded, no fetch)
│   └── app.js                  # DOM wiring, state, search/filter, download export
├── tests/
│   └── clause-core.test.js     # node --test unit tests
├── package.json                # type: module; test/start scripts; zero dependencies
└── LICENSE                     # MIT
```

## Run locally

No build step and no dependencies. ES modules just need to be served over HTTP
(a local server is the reliable route; the embedded samples also work from `file://`
in browsers that allow module scripts there):

```bash
git clone https://github.com/KushRJ/clausecheck.git
cd clausecheck
python3 -m http.server 8000
# then open localhost:8000 in your browser
```

## Tests

```bash
node --test
```

31 tests cover word-number/duration/notice-days parsing, date and money parsing
(incl. Indian grouping and lakh/million multipliers), sentence splitting with
`Pvt. Ltd.` protection and heading stripping, document-type detection, extraction of
every clause type from the MSA sample (parties/roles, dates, manual renewal,
termination notice/cure days, Net 30, liability cap amount, confidentiality period,
governing law + jurisdiction, notice methods, IP, DPDP/GDPR + 72-hour breach window),
NDA expectations (not-applicable clauses, risk 0), missing-clause detection on the SaaS
sample (liability cap, governing law), unusual detection (15-day auto-renewal, uncapped
indemnity, termination without notice, 15% fee increase), synthetic uncapped-liability
and multiple-of-fees cap clauses, risk ordering (SaaS ≫ MSA = NDA) with breakdown
arithmetic, key-facts shape, empty/too-short/oversize input validation, search/filter,
risk bands, and the JSON/Markdown export shapes (including the disclaimer).

## Deploy to GitHub Pages

This is a plain static site — GitHub Pages serves the repository root directly from the
branch. No build step and no GitHub Actions workflow are needed or used:

1. Push this repository to GitHub (e.g. `KushRJ/clausecheck`).
2. In the repository, go to **Settings → Pages**.
3. Under **Build and deployment → Source**, choose **Deploy from a branch**.
4. Select branch **`main`** and folder **`/ (root)`**, then **Save**.
5. The site appears at `https://kushrj.github.io/clausecheck/` within a minute or two.

## Privacy

All processing happens client-side in your browser tab — important for contracts, which
are often confidential. There are no network calls, no analytics, no storage and no API
keys; uploaded files are read with the browser File API and never transmitted. Closing
the tab discards everything. The bundled sample contracts are entirely fictional
(invented parties, amounts and terms) and must not be used as legal templates.

## Limitations

- **Not legal advice.** First-pass extraction only — have a lawyer review before signing,
  renewing or terminating anything based on this output.
- Text in, clauses out: no OCR, so scanned contracts/PDFs must be converted to text first.
- Pattern-based extraction: novel wording degrades to “missing” or lower confidence
  rather than failing silently — but those points need the human pass the checklist
  is designed to direct.
- Defined terms, cross-references, schedules/annexures, amendments and side letters are
  not resolved; paste the full current text for the most reliable result.
- The risk score is a transparent heuristic with hand-set weights, not a calibrated or
  legally validated measure. A low score does not mean a contract is safe to sign.
- Single-document analysis only: no comparison against your playbook, previous version,
  or the counterparty's other contracts.

## Roadmap — the production upgrade path

1. **OCR + layout understanding** — Azure Document Intelligence (or AWS Textract /
   Google Document AI) to turn scanned PDFs into text with section structure, feeding
   the same checklist/risk layer.
2. **LLM extraction layer** — schema-constrained LLM extraction (JSON mode / function
   calling) per clause type, with this pattern-based extractor as a deterministic
   cross-check; disagreements and low-confidence fields route to human review. This
   mirrors the LLM triage/extraction systems this demo is distilled from.
3. **Playbook comparison** — encode your organisation's standard positions (acceptable
   cap multiples, maximum auto-renewal windows, required governing law) and diff each
   contract against them, with redline suggestions for deviations.
4. **Defined-terms & cross-reference resolution** — build a definitions map and resolve
   “subject to Section 9”-style references before scoring, so caps and carve-outs are
   read in context.
5. **Human-in-the-loop at scale** — persisted review queue with assignment, lawyer
   sign-off, correction analytics feeding back into extraction rules/prompts, and an
   audit trail per contract.
6. **Obligation tracking** — push extracted renewal/notice/payment deadlines into a
   calendar/reminder system so opt-out windows are never missed, and store contracts in
   a searchable repository with clause-level search across the portfolio.

## License

MIT — see [LICENSE](LICENSE).
