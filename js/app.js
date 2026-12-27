// ClauseCheck — DOM wiring. All analysis lives in clause-core.js (pure,
// tested); this file only renders results and handles input/export.
// No network calls: pasted/uploaded contracts never leave this tab.

import {
  analyzeContract, filterClauses, toJSONExport, toMarkdownMemo, DISCLAIMER,
} from './clause-core.js';
import { SAMPLE_CONTRACTS } from './sample-data.js';

const $ = (id) => document.getElementById(id);
const els = {
  sampleButtons: $('sample-buttons'),
  text: $('contract-text'),
  file: $('contract-file'),
  analyze: $('analyze'),
  clear: $('clear'),
  error: $('error-box'),
  inputStatus: $('input-status'),
  results: $('results-panel'),
  resultsStatus: $('results-status'),
  empty: $('empty-state'),
  keyFacts: $('key-facts'),
  risk: $('risk-panel'),
  checklist: $('checklist'),
  search: $('clause-search'),
  statusFilter: $('clause-status'),
  filterStatus: $('filter-status'),
  cards: $('clause-cards'),
  noCards: $('no-cards'),
  exportMd: $('export-md'),
  exportJson: $('export-json'),
};

let currentAnalysis = null;
let currentSourceName = '';

const esc = (value) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const STATUS_LABELS = {
  present: 'Present', missing: 'Missing', unusual: 'Unusual', not_applicable: 'Not applicable',
};

function showError(message) {
  els.error.textContent = message;
  els.error.hidden = !message;
}

function setSamplePressed(id) {
  els.sampleButtons.querySelectorAll('button').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.sampleId === id));
  });
}

function renderSampleButtons() {
  els.sampleButtons.innerHTML = SAMPLE_CONTRACTS.map((s) => `
    <button type="button" class="sample-btn" data-sample-id="${esc(s.id)}" aria-pressed="false">
      <span class="sample-name">${esc(s.name)}</span>
      <span class="sample-blurb">${esc(s.blurb)}</span>
    </button>`).join('');
  els.sampleButtons.querySelectorAll('button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sample = SAMPLE_CONTRACTS.find((s) => s.id === btn.dataset.sampleId);
      if (!sample) return;
      els.text.value = sample.text;
      setSamplePressed(sample.id);
      runAnalysis(sample.text, `${sample.name} (fictional sample)`);
    });
  });
}

function keyFactCards(analysis) {
  const f = analysis.keyFacts;
  const parties = f.parties.length
    ? f.parties.map((p) => (p.role ? `${p.name} (“${p.role}”)` : p.name)).join(' and ')
    : 'Not found';
  const notice = [
    f.noticeDays.renewalOptOut != null ? `renewal opt-out ${f.noticeDays.renewalOptOut}d` : null,
    f.noticeDays.terminationForConvenience != null ? `termination ${f.noticeDays.terminationForConvenience}d` : null,
    f.noticeDays.curePeriod != null ? `cure ${f.noticeDays.curePeriod}d` : null,
    f.noticeDays.paymentNet != null ? `payment Net ${f.noticeDays.paymentNet}` : null,
  ].filter(Boolean).join(' · ') || 'None found';
  const cards = [
    ['Document type', f.documentTypeLabel, 'Detected from the title/opening'],
    ['Parties', parties, ''],
    ['Effective date', f.effectiveDate || 'Not found', f.term ? `Term: ${f.term}` : ''],
    ['Amounts mentioned', f.amounts.length ? f.amounts.map((a) => a.formatted).join(', ') : 'None found', ''],
    ['Notice days', notice, ''],
    ['Governing law', f.governingLaw || 'Not found', f.liabilityCap ? `Liability: ${f.liabilityCap}` : 'Liability cap: not found'],
  ];
  return cards.map(([label, value, note], i) => `
    <article class="kpi${i === 0 ? ' kpi-accent' : ''}">
      <p class="kpi-label">${esc(label)}</p>
      <p class="kpi-value">${esc(value)}</p>
      ${note ? `<p class="kpi-note">${esc(note)}</p>` : ''}
    </article>`).join('');
}

function renderRisk(analysis) {
  const { risk } = analysis;
  const breakdown = risk.breakdown.length
    ? `<ul class="breakdown">${risk.breakdown.map((b) => `
        <li><span>${esc(b.label)}</span><span class="points">+${b.points}</span></li>`).join('')}
      </ul>`
    : '<p class="muted">No risk points: every expected clause was found and none looked unusual.</p>';
  return `
    <div class="risk-card">
      <div class="risk-score">
        <span class="score">${risk.score}</span><span class="of">/ 100 · ${esc(risk.band)} risk</span>
        <span class="status ${risk.score >= 65 ? 'status-missing' : risk.score >= 40 ? 'status-unusual' : 'status-present'}">${esc(risk.band)}</span>
      </div>
      <div class="risk-meter" role="img" aria-label="Risk score ${risk.score} out of 100, ${esc(risk.band)}">
        <div class="risk-fill" style="width:${risk.score}%"></div>
      </div>
      <p class="muted">Heuristic: missing clauses 12/6/3 and unusual clauses 15/8/4 points
      (high/medium/low severity), plus aggravators (uncapped liability +10, uncapped indemnity +8,
      auto-renewal opt-out ≤30 days +8, termination without notice +8, Net &gt;60 +5), capped at 100.</p>
      ${breakdown}
    </div>`;
}

function renderChecklist(analysis) {
  return analysis.clauses.map((c) => `
    <li class="check-item">
      <span class="check-label">${esc(c.label)}</span>
      <span class="spacer"></span>
      ${(c.status === 'missing' || c.status === 'unusual')
        ? `<span class="severity severity-${esc(c.severity)}">${esc(c.severity)} severity</span>` : ''}
      <span class="status status-${esc(c.status)}">${esc(STATUS_LABELS[c.status])}</span>
      <span class="check-value">${esc(c.value)}</span>
    </li>`).join('');
}

function renderCards() {
  if (!currentAnalysis?.ok) return;
  const visible = filterClauses(currentAnalysis.clauses, {
    query: els.search.value,
    status: els.statusFilter.value,
  });
  els.filterStatus.textContent = `Showing ${visible.length} of ${currentAnalysis.clauses.length} clauses.`;
  els.noCards.hidden = visible.length > 0;
  els.cards.innerHTML = visible.map((c) => {
    const pct = Math.round(c.confidence * 100);
    return `
    <article class="clause-card status-card-${esc(c.status)}">
      <div class="card-head">
        <h4>${esc(c.label)}</h4>
        <span class="status status-${esc(c.status)}">${esc(STATUS_LABELS[c.status])}</span>
        ${(c.status === 'missing' || c.status === 'unusual')
          ? `<span class="severity severity-${esc(c.severity)}">${esc(c.severity)} severity</span>` : ''}
      </div>
      <p class="card-value">${esc(c.value)}</p>
      <p class="card-finding">${esc(c.finding)}</p>
      <p class="card-means"><strong>What this means:</strong> ${esc(c.explanation)}</p>
      ${c.confidence > 0 ? `
      <div class="conf">
        <span>Confidence</span>
        <span class="conf-bar" role="img" aria-label="Extraction confidence ${pct} percent">
          <span class="conf-fill${pct < 75 ? ' low' : ''}" style="width:${pct}%;display:block"></span>
        </span>
        <span>${pct}%</span>
      </div>` : ''}
      ${c.quote ? `
      <details>
        <summary>Source text</summary>
        <blockquote class="source">“${esc(c.quote)}”</blockquote>
      </details>` : ''}
    </article>`;
  }).join('');
}

function runAnalysis(text, sourceName) {
  const analysis = analyzeContract(text);
  if (!analysis.ok) {
    showError(analysis.error);
    els.inputStatus.textContent = 'Analysis failed — see the error below.';
    return;
  }
  showError('');
  currentAnalysis = analysis;
  currentSourceName = sourceName;
  els.results.hidden = false;
  els.empty.hidden = true;
  const { stats, risk } = analysis;
  els.inputStatus.textContent = `Analysed ${sourceName} locally in your browser.`;
  els.resultsStatus.textContent =
    `${sourceName}: ${stats.present} present, ${stats.unusual} unusual, ${stats.missing} missing ` +
    `of ${stats.expected} expected clauses · risk ${risk.score}/100 (${risk.band}). ${DISCLAIMER}`;
  els.keyFacts.innerHTML = keyFactCards(analysis);
  els.risk.innerHTML = renderRisk(analysis);
  els.checklist.innerHTML = renderChecklist(analysis);
  renderCards();
}

function download(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

els.analyze.addEventListener('click', () => {
  setSamplePressed('');
  runAnalysis(els.text.value, 'Pasted contract text');
});

els.clear.addEventListener('click', () => {
  els.text.value = '';
  els.file.value = '';
  setSamplePressed('');
  showError('');
  currentAnalysis = null;
  currentSourceName = '';
  els.results.hidden = true;
  els.empty.hidden = false;
  els.inputStatus.textContent = 'Cleared. Load a sample, paste text, or upload a file.';
  els.text.focus();
});

els.file.addEventListener('change', async () => {
  const file = els.file.files?.[0];
  if (!file) return;
  if (!/\.(txt|md)$/i.test(file.name)) {
    showError(`“${file.name}” is not a .txt or .md file. Convert the contract to plain text first — ClauseCheck has no PDF/OCR layer.`);
    return;
  }
  if (file.size > 1024 * 1024) {
    showError(`“${file.name}” is ${(file.size / 1024 / 1024).toFixed(1)} MB — over the 1 MB limit for in-browser analysis.`);
    return;
  }
  try {
    const text = await file.text();
    els.text.value = text;
    setSamplePressed('');
    runAnalysis(text, file.name);
  } catch {
    showError(`Could not read “${file.name}” in the browser. Try pasting the contract text instead.`);
  }
});

els.search.addEventListener('input', renderCards);
els.statusFilter.addEventListener('change', renderCards);

els.exportMd.addEventListener('click', () => {
  if (!currentAnalysis?.ok) { showError('Analyse a contract before exporting a memo.'); return; }
  download('clausecheck-review-memo.md',
    toMarkdownMemo(currentAnalysis, { sourceName: currentSourceName }),
    'text/markdown;charset=utf-8');
});

els.exportJson.addEventListener('click', () => {
  if (!currentAnalysis?.ok) { showError('Analyse a contract before exporting JSON.'); return; }
  download('clausecheck-analysis.json',
    `${JSON.stringify(toJSONExport(currentAnalysis, {
      sourceName: currentSourceName,
      exportedAt: new Date().toISOString(),
    }), null, 2)}\n`,
    'application/json;charset=utf-8');
});

// Instant sample on load (embedded data — works from file:// too).
renderSampleButtons();
const first = SAMPLE_CONTRACTS[0];
els.text.value = first.text;
setSamplePressed(first.id);
runAnalysis(first.text, `${first.name} (fictional sample)`);
