import { hydrateIcons } from './ui/icons.js';
import { paraphraseText } from './nlp/paraphraser.js';
import { checkGrammar, applyGrammarFix, applyAllGrammarFixes } from './nlp/grammar.js';
import { summarizeText } from './nlp/summarizer.js';
import { generateCitation } from './nlp/citation.js';
import { analyzeTextStats } from './nlp/stats.js';
import {
  getCurrentSession,
  registerUser,
  signInUser,
  signOutUser,
  requestPasswordReset,
  resetPassword
} from './auth/auth.js';

const STORAGE_KEYS = {
  PREFS: 'quillcraft_prefs_v1',
  HISTORY: 'quillcraft_history_v1',
  BIB: 'quillcraft_bib_v1'
};

const SAMPLES = {
  academic:
    'Although modern digital tools can significantly improve student productivity, many learners still struggle to organize their ideas clearly. In order to write effective academic papers, it is important to use strong evidence and explain complex concepts in a clear way.',
  business:
    "Hi team, I wanted to share a quick update on our Q3 project. At this point in time, we are making good progress and we don't anticipate any big delays. Please check the shared document and tell me if you need anything else.",
  casual:
    "Writing every day doesn't have to be hard. When you start with a simple idea and keep things clear, people actually enjoy reading what you make. It's a really useful habit that helps you think faster and solve problems better.",
  grammar:
    "teh team recieve alot of feedback yesterday. Your welcome to check the report, however its a bit long and there is many repeated words words. in order to improve clarity, we should of started earlier."
};

const DEFAULT_PREFS = {
  name: 'Writer',
  goal: 'Everyday',
  defaultMode: 'standard',
  theme: 'light',
  font: 'medium'
};

const state = {
  tool: 'paraphrase',
  mode: 'standard',
  synonymLevel: 3,
  variationSeed: 0,
  freezeWords: [],
  tokens: [],
  outputText: '',
  grammarIssues: [],
  summaryFormat: 'paragraph',
  summaryLength: 2,
  citeStyle: 'APA',
  sourceType: 'website',
  bibliography: [],
  history: [],
  prefs: { ...DEFAULT_PREFS },
  activeTokenIndex: null
};

// DOM References
const $ = (id) => document.getElementById(id);

function loadStorage() {
  try {
    const savedPrefs = JSON.parse(localStorage.getItem(STORAGE_KEYS.PREFS) || 'null');
    if (savedPrefs) state.prefs = { ...DEFAULT_PREFS, ...savedPrefs };
    state.mode = state.prefs.defaultMode || 'standard';
    state.history = JSON.parse(localStorage.getItem(STORAGE_KEYS.HISTORY) || '[]');
    state.bibliography = JSON.parse(localStorage.getItem(STORAGE_KEYS.BIB) || '[]');
  } catch {
    // ignore storage errors
  }
}

function savePrefs() {
  localStorage.setItem(STORAGE_KEYS.PREFS, JSON.stringify(state.prefs));
}

function saveHistoryItem(tool, input, output) {
  if (!output || !output.trim()) return;
  const entry = {
    id: Date.now(),
    tool,
    mode: tool === 'paraphrase' ? state.mode : tool,
    input: input.slice(0, 400),
    output: output.slice(0, 400),
    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  };
  state.history = [entry, ...state.history].slice(0, 25);
  localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(state.history));
}

function showToast(msg) {
  const toast = $('toast');
  toast.textContent = msg;
  toast.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toast.classList.add('hidden'), 2400);
}

function applyPersonalization() {
  document.documentElement.setAttribute('data-theme', state.prefs.theme);
  document.documentElement.setAttribute('data-font', state.prefs.font);

  const hour = new Date().getHours();
  const timeGreeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const name = state.prefs.name.trim() || 'Writer';
  $('greeting-text').textContent = `${timeGreeting}, ${name}`;
  $('goal-badge').textContent = `${state.prefs.goal} Mode`;
  $('avatar-initials').textContent = name.charAt(0).toUpperCase();

  // Populate modal inputs
  $('pref-name').value = state.prefs.name;
  $('pref-goal').value = state.prefs.goal;
  $('pref-default-mode').value = state.prefs.defaultMode;
  $('pref-theme').value = state.prefs.theme;
  $('pref-font').value = state.prefs.font;
}

function updateInputMetrics() {
  const text = $('input-textarea').value;
  const stats = analyzeTextStats(text);
  $('input-metrics').innerHTML = `
    <span>${stats.words} words</span>
    <span>${stats.chars} chars</span>
    <span>Readability: ${stats.readabilityLabel}${stats.words > 5 ? ` (${stats.readabilityScore})` : ''}</span>
    <span>${stats.readingTime} read</span>
  `;
}

function updateOutputMetrics(text, extra = '') {
  const stats = analyzeTextStats(text);
  $('output-metrics').innerHTML = `
    <span>${stats.words} words</span>
    <span>Tone: ${stats.tone}</span>
    ${extra ? `<span>${extra}</span>` : ''}
  `;
}

function switchTool(tool) {
  state.tool = tool;
  closeSynonymPopover();

  // Update desktop & mobile nav
  document.querySelectorAll('[data-tool]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tool === tool);
  });

  // Show/hide control groups
  document.querySelectorAll('[data-for-tool]').forEach((group) => {
    group.classList.toggle('hidden', group.dataset.forTool !== tool);
  });

  const isCite = tool === 'cite';
  $('text-workspace').classList.toggle('hidden', isCite);
  $('cite-workspace').classList.toggle('hidden', !isCite);
  $('mobile-pane-switch').classList.toggle('hidden', isCite);
  $('mobile-bottom-bar').classList.toggle('hidden', isCite);

  // Tool-specific UI adjustments
  $('freeze-bar').classList.toggle('hidden', tool !== 'paraphrase');
  $('compare-toggle-wrap').classList.toggle('hidden', tool !== 'paraphrase');
  $('btn-rephrase').classList.toggle('hidden', tool !== 'paraphrase');
  $('output-display').classList.toggle('hidden', tool === 'grammar');
  $('grammar-results').classList.toggle('hidden', tool !== 'grammar');
  $('summary-keywords').classList.toggle('hidden', tool !== 'summarize' || $('summary-keywords').children.length === 0);

  const ctaLabels = {
    paraphrase: 'Paraphrase',
    grammar: 'Check Grammar',
    summarize: 'Summarize'
  };
  const titles = {
    paraphrase: 'Paraphrased Output',
    grammar: 'Grammar & Clarity Report',
    summarize: 'Key Summary'
  };

  if (!isCite) {
    $('cta-label-desktop').textContent = ctaLabels[tool];
    $('cta-label-mobile').textContent = ctaLabels[tool];
    $('output-pane-title').textContent = titles[tool];
  }

  // Mobile bottom-bar options button only relevant for paraphrase & summarize
  $('btn-mobile-options').classList.toggle('hidden', tool !== 'paraphrase');
}

function setMobilePane(pane) {
  document.querySelectorAll('.pane-tab').forEach((t) => {
    t.classList.toggle('active', t.dataset.pane === pane);
  });
  $('input-pane').classList.toggle('active-mobile-pane', pane === 'input');
  $('output-pane').classList.toggle('active-mobile-pane', pane === 'output');
  if (pane === 'output') {
    $('output-ready-dot').classList.add('hidden');
  }
}

function setParaphraseMode(mode) {
  state.mode = mode;
  document.querySelectorAll('#mode-pills .mode-pill, #sheet-modes .mode-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });
  $('mobile-mode-chip').textContent = mode.charAt(0).toUpperCase() + mode.slice(1);
}

function runCurrentTool(autoSwitchMobile = true) {
  const input = $('input-textarea').value;
  if (!input.trim()) {
    showToast('Please enter or paste some text first.');
    return;
  }

  if (state.tool === 'paraphrase') {
    const result = paraphraseText(input, {
      mode: state.mode,
      synonymLevel: state.synonymLevel,
      freezeWords: state.freezeWords,
      variationSeed: state.variationSeed
    });
    state.tokens = result.tokens;
    state.outputText = result.text;
    renderParaphraseTokens();
    updateOutputMetrics(result.text, `${result.stats.changedCount} words refined`);
    saveHistoryItem('paraphrase', input, result.text);
  } else if (state.tool === 'grammar') {
    const issues = checkGrammar(input);
    state.grammarIssues = issues;
    renderGrammarResults();
    updateOutputMetrics(input, `${issues.length} issue${issues.length === 1 ? '' : 's'} found`);
  } else if (state.tool === 'summarize') {
    const ratioMap = { 1: 0.25, 2: 0.45, 3: 0.65 };
    const res = summarizeText(input, {
      format: state.summaryFormat,
      ratio: ratioMap[state.summaryLength]
    });
    state.outputText = res.summary;
    $('output-display').textContent = res.summary;
    renderSummaryKeywords(res.keywords);
    updateOutputMetrics(res.summary, `${res.originalSentences} → ${res.keptSentences} sentences`);
    saveHistoryItem('summarize', input, res.summary);
  }

  if (window.innerWidth < 768) {
    if (autoSwitchMobile) {
      setMobilePane('output');
    } else {
      $('output-ready-dot').classList.remove('hidden');
    }
  }
}

function renderParaphraseTokens() {
  const container = $('output-display');
  container.innerHTML = '';
  container.classList.toggle('no-highlights', !$('toggle-highlights').checked);

  state.tokens.forEach((tok, idx) => {
    if (!tok.isWord) {
      container.appendChild(document.createTextNode(tok.text));
      return;
    }

    const span = document.createElement('span');
    span.textContent = tok.text;
    span.className = 'word-token';
    if (tok.changed) span.classList.add('changed');
    if (tok.frozen) span.classList.add('frozen');
    if (tok.alternatives && tok.alternatives.length > 0) {
      span.classList.add('clickable');
      span.title = tok.changed ? `Original: ${tok.original} (click to change)` : 'Click for synonyms';
      span.addEventListener('click', (e) => openSynonymPopover(e, idx));
    }
    container.appendChild(span);
  });
}

function openSynonymPopover(event, tokenIndex) {
  event.stopPropagation();
  const tok = state.tokens[tokenIndex];
  if (!tok) return;

  state.activeTokenIndex = tokenIndex;
  const pop = $('synonym-popover');
  $('pop-original').textContent = tok.original;

  const list = $('pop-list');
  list.innerHTML = '';

  tok.alternatives.forEach((alt) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pop-opt';
    btn.textContent = alt;
    btn.addEventListener('click', () => {
      tok.text = alt;
      tok.changed = alt.toLowerCase() !== tok.original.toLowerCase();
      state.outputText = state.tokens.map((t) => t.text).join('');
      renderParaphraseTokens();
      updateOutputMetrics(state.outputText);
      closeSynonymPopover();
    });
    list.appendChild(btn);
  });

  if (tok.changed) {
    const revertBtn = document.createElement('button');
    revertBtn.type = 'button';
    revertBtn.className = 'pop-opt revert';
    revertBtn.textContent = `Revert to "${tok.original}"`;
    revertBtn.addEventListener('click', () => {
      tok.text = tok.original;
      tok.changed = false;
      state.outputText = state.tokens.map((t) => t.text).join('');
      renderParaphraseTokens();
      updateOutputMetrics(state.outputText);
      closeSynonymPopover();
    });
    list.appendChild(revertBtn);
  }

  pop.classList.remove('hidden');
  const rect = event.target.getBoundingClientRect();
  const left = Math.min(window.innerWidth - 270, Math.max(12, rect.left));
  const top = Math.min(window.innerHeight - 180, rect.bottom + 8);
  pop.style.left = `${left}px`;
  pop.style.top = `${top}px`;
}

function closeSynonymPopover() {
  $('synonym-popover').classList.add('hidden');
  state.activeTokenIndex = null;
}

function renderGrammarResults() {
  const issues = state.grammarIssues;
  const countsEl = $('grammar-counts');
  const listEl = $('grammar-results');
  const fixAllBtn = $('btn-fix-all');

  if (issues.length === 0) {
    countsEl.innerHTML = '<span class="stat-pill">No issues found — your writing looks clean!</span>';
    fixAllBtn.classList.add('hidden');
    listEl.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon" data-icon="check-circle"></div>
        <p>Zero grammar or spelling issues detected!</p>
        <span>Your text is clear and ready to share.</span>
      </div>
    `;
    hydrateIcons();
    return;
  }

  const byCat = issues.reduce((acc, i) => {
    acc[i.category] = (acc[i.category] || 0) + 1;
    return acc;
  }, {});

  countsEl.innerHTML = Object.entries(byCat)
    .map(([cat, count]) => `<span class="stat-pill ${cat.toLowerCase()}">${count} ${cat}</span>`)
    .join('');

  fixAllBtn.classList.remove('hidden');
  listEl.innerHTML = '';

  issues.forEach((issue) => {
    const card = document.createElement('div');
    card.className = `grammar-card ${issue.category}`;
    card.innerHTML = `
      <div class="grammar-card-top">
        <span class="grammar-badge">${issue.category}</span>
        <button type="button" class="btn btn-primary btn-sm">Fix</button>
      </div>
      <div class="grammar-diff">
        <span class="diff-old">${escapeHtml(issue.original)}</span>
        <span>&rarr;</span>
        <span class="diff-new">${escapeHtml(issue.suggestion)}</span>
      </div>
      <p class="grammar-explain">${escapeHtml(issue.explanation)}</p>
    `;
    card.querySelector('button').addEventListener('click', () => {
      const updated = applyGrammarFix($('input-textarea').value, issue);
      $('input-textarea').value = updated;
      updateInputMetrics();
      runCurrentTool(false);
      showToast('Applied fix');
    });
    listEl.appendChild(card);
  });
}

function renderSummaryKeywords(keywords) {
  const kwBox = $('summary-keywords');
  if (!keywords || keywords.length === 0) {
    kwBox.classList.add('hidden');
    kwBox.innerHTML = '';
    return;
  }
  kwBox.classList.remove('hidden');
  kwBox.innerHTML = `<span>Key topics:</span> ${keywords.map((k) => `<span class="kw-chip">${escapeHtml(k)}</span>`).join('')}`;
}

function renderFreezeChips() {
  const box = $('freeze-chips');
  box.innerHTML = '';
  state.freezeWords.forEach((word, idx) => {
    const chip = document.createElement('span');
    chip.className = 'freeze-chip';
    chip.innerHTML = `${escapeHtml(word)} <button type="button" aria-label="Remove">&times;</button>`;
    chip.querySelector('button').addEventListener('click', () => {
      state.freezeWords.splice(idx, 1);
      renderFreezeChips();
    });
    box.appendChild(chip);
  });
}

function updateCitationPreview() {
  const data = {
    style: state.citeStyle,
    sourceType: state.sourceType,
    author: $('cite-author').value,
    year: $('cite-year').value,
    title: $('cite-title').value,
    publisher: $('cite-publisher').value,
    url: $('cite-url').value,
    volume: $('cite-volume').value,
    issue: $('cite-issue').value,
    pages: $('cite-pages').value
  };
  const formatted = generateCitation(data);
  $('cite-preview').innerHTML = formatted.html;
  return formatted;
}

function renderBibliography() {
  const list = $('bib-list');
  $('bib-count').textContent = state.bibliography.length;
  list.innerHTML = '';
  state.bibliography.forEach((item, idx) => {
    const li = document.createElement('li');
    li.className = 'bib-item';
    li.innerHTML = `
      <div>${item.html}</div>
      <div style="display:flex;gap:4px;flex-shrink:0;">
        <button type="button" class="btn-icon-text" title="Copy">Copy</button>
        <button type="button" class="btn-icon-text" title="Delete">&times;</button>
      </div>
    `;
    const [copyBtn, delBtn] = li.querySelectorAll('button');
    copyBtn.addEventListener('click', () => copyText(item.plain));
    delBtn.addEventListener('click', () => {
      state.bibliography.splice(idx, 1);
      localStorage.setItem(STORAGE_KEYS.BIB, JSON.stringify(state.bibliography));
      renderBibliography();
    });
    list.appendChild(li);
  });
}

function renderHistory() {
  const list = $('history-list');
  if (state.history.length === 0) {
    list.innerHTML = '<p style="color:var(--text-muted);text-align:center;padding:24px 0;">No saved history yet. Run Paraphraser or Summarizer to save entries automatically.</p>';
    return;
  }
  list.innerHTML = '';
  state.history.forEach((item) => {
    const div = document.createElement('div');
    div.className = 'history-item';
    div.innerHTML = `
      <div class="history-meta">
        <span><strong>${item.tool.toUpperCase()}</strong> (${item.mode})</span>
        <span>${item.time}</span>
      </div>
      <p class="history-snippet">${escapeHtml(item.output)}</p>
      <div style="display:flex;justify-content:flex-end;gap:8px;">
        <button type="button" class="btn btn-secondary btn-sm">Restore to Editor</button>
      </div>
    `;
    div.querySelector('button').addEventListener('click', () => {
      $('input-textarea').value = item.input;
      updateInputMetrics();
      $('history-modal').classList.add('hidden');
      switchTool(item.tool === 'summarize' ? 'summarize' : 'paraphrase');
      runCurrentTool();
    });
    list.appendChild(div);
  });
}

async function copyText(text) {
  if (!text || !text.trim()) {
    showToast('Nothing to copy yet.');
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    showToast('Copied to clipboard!');
  } catch {
    showToast('Copy failed — please select and copy manually.');
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function initMobileSheetModes() {
  const sheetModes = $('sheet-modes');
  sheetModes.innerHTML = '';
  ['standard', 'fluency', 'formal', 'simple', 'creative', 'expand', 'shorten'].forEach((m) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `mode-pill${state.mode === m ? ' active' : ''}`;
    btn.dataset.mode = m;
    btn.textContent = m.charAt(0).toUpperCase() + m.slice(1);
    btn.addEventListener('click', () => {
      setParaphraseMode(m);
      $('mobile-sheet').classList.add('hidden');
      if ($('input-textarea').value.trim()) runCurrentTool(false);
    });
    sheetModes.appendChild(btn);
  });
}

function bindEvents() {
  // Navigation
  document.querySelectorAll('[data-tool]').forEach((btn) => {
    btn.addEventListener('click', () => switchTool(btn.dataset.tool));
  });

  // Mobile segmented input/output tabs
  document.querySelectorAll('.pane-tab').forEach((tab) => {
    tab.addEventListener('click', () => setMobilePane(tab.dataset.pane));
  });

  // Paraphrase mode pills
  document.querySelectorAll('#mode-pills .mode-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      setParaphraseMode(btn.dataset.mode);
      if ($('input-textarea').value.trim()) runCurrentTool(false);
    });
  });

  // Synonym sliders (sync desktop & mobile)
  const syncSynonyms = (val) => {
    state.synonymLevel = Number(val);
    $('synonym-slider').value = val;
    $('mobile-synonym-slider').value = val;
    $('synonym-level-label').textContent = val;
    $('mobile-syn-val').textContent = val;
  };
  $('synonym-slider').addEventListener('input', (e) => syncSynonyms(e.target.value));
  $('mobile-synonym-slider').addEventListener('input', (e) => syncSynonyms(e.target.value));

  // Summary controls
  document.querySelectorAll('#summary-format-pills .mode-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.summaryFormat = btn.dataset.format;
      document.querySelectorAll('#summary-format-pills .mode-pill').forEach((b) => b.classList.toggle('active', b === btn));
      if ($('input-textarea').value.trim()) runCurrentTool(false);
    });
  });
  $('summary-length-slider').addEventListener('input', (e) => {
    state.summaryLength = Number(e.target.value);
    const labels = { 1: 'Short', 2: 'Medium', 3: 'Long' };
    $('summary-length-label').textContent = labels[state.summaryLength];
  });

  // Primary Run buttons
  $('btn-run-desktop').addEventListener('click', () => runCurrentTool(true));
  $('btn-run-mobile').addEventListener('click', () => runCurrentTool(true));
  $('btn-rephrase').addEventListener('click', () => {
    state.variationSeed++;
    runCurrentTool(false);
  });

  // Input textarea live stats + Cmd/Ctrl+Enter shortcut
  $('input-textarea').addEventListener('input', updateInputMetrics);
  $('input-textarea').addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      runCurrentTool(true);
    }
  });

  // Freeze words input
  $('freeze-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const val = e.target.value.trim();
      if (val && !state.freezeWords.includes(val.toLowerCase())) {
        state.freezeWords.push(val);
        renderFreezeChips();
      }
      e.target.value = '';
    }
  });

  // Paste, Clear, Copy, Export, Use as Input
  $('btn-paste').addEventListener('click', async () => {
    try {
      const txt = await navigator.clipboard.readText();
      $('input-textarea').value = txt;
      updateInputMetrics();
    } catch {
      showToast('Clipboard access blocked — paste with Ctrl/Cmd+V.');
    }
  });
  $('btn-clear').addEventListener('click', () => {
    $('input-textarea').value = '';
    updateInputMetrics();
    $('output-display').innerHTML = `
      <div class="empty-state">
        <div class="empty-icon" data-icon="sparkles"></div>
        <p>Your rewritten text will appear here.</p>
        <span>Click any highlighted word to pick alternative synonyms.</span>
      </div>
    `;
    hydrateIcons();
    state.outputText = '';
    updateOutputMetrics('');
  });
  $('btn-copy-output').addEventListener('click', () => copyText(state.outputText));
  $('btn-export').addEventListener('click', () => {
    if (!state.outputText.trim()) {
      showToast('Generate output before saving.');
      return;
    }
    const blob = new Blob([state.outputText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quillcraft-${state.tool}-${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded .txt file!');
  });
  $('btn-use-as-input').addEventListener('click', () => {
    if (!state.outputText.trim()) return;
    $('input-textarea').value = state.outputText;
    updateInputMetrics();
    setMobilePane('input');
    showToast('Moved output to input.');
  });

  // Toggle highlights
  $('toggle-highlights').addEventListener('change', () => {
    $('output-display').classList.toggle('no-highlights', !$('toggle-highlights').checked);
  });

  // Fix All Grammar
  $('btn-fix-all').addEventListener('click', () => {
    const fixed = applyAllGrammarFixes($('input-textarea').value, state.grammarIssues);
    $('input-textarea').value = fixed;
    updateInputMetrics();
    runCurrentTool(false);
    showToast('All issues fixed!');
  });

  // Sample text dropdown
  $('btn-sample').addEventListener('click', (e) => {
    e.stopPropagation();
    $('sample-menu').classList.toggle('hidden');
  });
  document.querySelectorAll('#sample-menu button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.sample;
      $('input-textarea').value = SAMPLES[key];
      updateInputMetrics();
      $('sample-menu').classList.add('hidden');
      if (key === 'grammar') switchTool('grammar');
      runCurrentTool(false);
    });
  });

  // File upload (.txt/.md)
  $('file-upload').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      $('input-textarea').value = String(reader.result || '');
      updateInputMetrics();
      showToast(`Loaded ${file.name}`);
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  // Theme cycle button
  $('btn-theme-toggle').addEventListener('click', () => {
    const order = ['light', 'warm', 'dark'];
    const next = order[(order.indexOf(state.prefs.theme) + 1) % order.length];
    state.prefs.theme = next;
    savePrefs();
    applyPersonalization();
    showToast(`Theme: ${next.charAt(0).toUpperCase() + next.slice(1)}`);
  });

  // Personalize modal
  const openPersonalize = () => $('personalize-modal').classList.remove('hidden');
  $('btn-personalize-desktop').addEventListener('click', openPersonalize);
  $('btn-personalize-mobile').addEventListener('click', openPersonalize);
  $('close-personalize').addEventListener('click', () => $('personalize-modal').classList.add('hidden'));
  $('personalize-form').addEventListener('submit', (e) => {
    e.preventDefault();
    state.prefs.name = $('pref-name').value.trim() || 'Writer';
    state.prefs.goal = $('pref-goal').value;
    state.prefs.defaultMode = $('pref-default-mode').value;
    state.prefs.theme = $('pref-theme').value;
    state.prefs.font = $('pref-font').value;
    savePrefs();
    applyPersonalization();
    setParaphraseMode(state.prefs.defaultMode);
    $('personalize-modal').classList.add('hidden');
    showToast('Preferences saved!');
  });

  // History modal
  const openHistory = () => {
    renderHistory();
    $('history-modal').classList.remove('hidden');
  };
  $('btn-history-desktop').addEventListener('click', openHistory);
  $('btn-history-mobile').addEventListener('click', openHistory);
  $('close-history').addEventListener('click', () => $('history-modal').classList.add('hidden'));
  $('btn-clear-history').addEventListener('click', () => {
    state.history = [];
    localStorage.removeItem(STORAGE_KEYS.HISTORY);
    renderHistory();
  });

  // Mobile sheet
  $('btn-mobile-options').addEventListener('click', () => $('mobile-sheet').classList.remove('hidden'));
  $('close-mobile-sheet').addEventListener('click', () => $('mobile-sheet').classList.add('hidden'));
  $('mobile-sheet').addEventListener('click', (e) => {
    if (e.target === $('mobile-sheet')) $('mobile-sheet').classList.add('hidden');
  });

  // Citations
  document.querySelectorAll('#cite-style-pills .mode-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.citeStyle = btn.dataset.style;
      document.querySelectorAll('#cite-style-pills .mode-pill').forEach((b) => b.classList.toggle('active', b === btn));
      updateCitationPreview();
    });
  });
  document.querySelectorAll('#source-type-tabs .pill-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.sourceType = btn.dataset.source;
      document.querySelectorAll('#source-type-tabs .pill-tab').forEach((b) => b.classList.toggle('active', b === btn));
      $('journal-fields').classList.toggle('hidden', state.sourceType !== 'journal');
      updateCitationPreview();
    });
  });
  ['cite-author', 'cite-year', 'cite-title', 'cite-publisher', 'cite-url', 'cite-volume', 'cite-issue', 'cite-pages'].forEach((id) => {
    $(id).addEventListener('input', updateCitationPreview);
  });
  $('cite-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const formatted = updateCitationPreview();
    state.bibliography.unshift(formatted);
    localStorage.setItem(STORAGE_KEYS.BIB, JSON.stringify(state.bibliography));
    renderBibliography();
    showToast('Citation added to bibliography!');
  });
  $('btn-copy-cite').addEventListener('click', () => copyText(updateCitationPreview().plain));
  $('btn-copy-all-bib').addEventListener('click', () => {
    const all = state.bibliography.map((b) => b.plain).join('\n\n');
    copyText(all);
  });

  // Global click-outside handlers
  $('pop-close').addEventListener('click', closeSynonymPopover);
  document.addEventListener('click', (e) => {
    if (!$('sample-menu').contains(e.target) && e.target !== $('btn-sample')) {
      $('sample-menu').classList.add('hidden');
    }
    if (!$('synonym-popover').contains(e.target)) {
      closeSynonymPopover();
    }
  });
}

// --- Auth Gate Logic ---
let pendingResetEmail = '';

function showAuthAlert(message, type = 'error') {
  const alertEl = $('auth-alert');
  alertEl.textContent = message;
  alertEl.className = `auth-alert ${type}`;
}

function clearAuthAlert() {
  $('auth-alert').className = 'auth-alert hidden';
  $('auth-alert').textContent = '';
}

function setAuthView(view) {
  clearAuthAlert();
  document.querySelectorAll('#auth-tabs .auth-tab').forEach((t) => {
    t.classList.toggle('active', t.dataset.authView === view);
  });
  $('auth-tabs').classList.toggle('hidden', view === 'forgot');
  $('signin-form').classList.toggle('hidden', view !== 'signin');
  $('signup-form').classList.toggle('hidden', view !== 'signup');
  $('forgot-panel').classList.toggle('hidden', view !== 'forgot');

  if (view === 'forgot') {
    $('forgot-request-form').classList.remove('hidden');
    $('forgot-reset-form').classList.add('hidden');
  }
}

function syncAuthUI() {
  const session = getCurrentSession();
  if (session) {
    $('auth-screen').classList.add('hidden');
    $('app').classList.remove('hidden');
    state.prefs.name = session.name;
    savePrefs();
    applyPersonalization();
  } else {
    $('app').classList.add('hidden');
    $('auth-screen').classList.remove('hidden');
    setAuthView('signin');
  }
}

function bindAuthEvents() {
  document.querySelectorAll('#auth-tabs .auth-tab').forEach((tab) => {
    tab.addEventListener('click', () => setAuthView(tab.dataset.authView));
  });

  $('btn-goto-forgot').addEventListener('click', () => setAuthView('forgot'));
  $('btn-back-signin').addEventListener('click', () => setAuthView('signin'));

  // Sign Up -> prompts user to Sign In (no auto-login)
  $('signup-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAuthAlert();
    const name = $('signup-name').value;
    const email = $('signup-email').value;
    const password = $('signup-password').value;
    const confirm = $('signup-confirm').value;

    if (password !== confirm) {
      showAuthAlert('Passwords do not match. Please re-enter them.');
      return;
    }

    try {
      const created = await registerUser({ name, email, password });
      $('signup-form').reset();
      setAuthView('signin');
      $('signin-email').value = created.email;
      $('signin-password').value = '';
      $('signin-password').focus();
      showAuthAlert('Account created successfully! Please sign in with your email and password.', 'success');
    } catch (err) {
      showAuthAlert(err.message || 'Could not create account.');
    }
  });

  // Sign In
  $('signin-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAuthAlert();
    try {
      const session = await signInUser({
        email: $('signin-email').value,
        password: $('signin-password').value
      });
      $('signin-password').value = '';
      syncAuthUI();
      showToast(`Welcome back, ${session.name}!`);
    } catch (err) {
      showAuthAlert(err.message || 'Sign in failed.');
    }
  });

  // Forgot Password Step 1: Request 6-digit code
  $('forgot-request-form').addEventListener('submit', (e) => {
    e.preventDefault();
    clearAuthAlert();
    try {
      const { email, code } = requestPasswordReset($('forgot-email').value);
      pendingResetEmail = email;
      $('forgot-request-form').classList.add('hidden');
      $('forgot-reset-form').classList.remove('hidden');
      $('reset-code-banner').innerHTML = `Verification code for <strong>${escapeHtml(email)}</strong>: <strong style="font-size:16px;letter-spacing:2px;">${code}</strong>`;
    } catch (err) {
      showAuthAlert(err.message || 'Could not send reset code.');
    }
  });

  // Forgot Password Step 2: Verify code & update password
  $('forgot-reset-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAuthAlert();
    const newPassword = $('reset-new-password').value;
    const confirm = $('reset-confirm-password').value;
    if (newPassword !== confirm) {
      showAuthAlert('New passwords do not match.');
      return;
    }

    try {
      await resetPassword({
        email: pendingResetEmail,
        code: $('reset-code-input').value,
        newPassword
      });
      $('forgot-request-form').reset();
      $('forgot-reset-form').reset();
      setAuthView('signin');
      $('signin-email').value = pendingResetEmail;
      showAuthAlert('Password reset successful! Please sign in with your new password.', 'success');
    } catch (err) {
      showAuthAlert(err.message || 'Password reset failed.');
    }
  });

  // Sign Out (Desktop sidebar + Personalize modal)
  const handleSignOut = () => {
    signOutUser();
    $('personalize-modal').classList.add('hidden');
    syncAuthUI();
    showToast('Signed out.');
  };
  $('btn-signout-desktop').addEventListener('click', handleSignOut);
  $('btn-signout-modal').addEventListener('click', handleSignOut);
}

// Bootstrap
loadStorage();
hydrateIcons();
applyPersonalization();
initMobileSheetModes();
setParaphraseMode(state.mode);
renderBibliography();
updateInputMetrics();
bindEvents();
bindAuthEvents();
syncAuthUI();
