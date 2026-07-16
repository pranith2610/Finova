// Finova — SIEM Dashboard UI Renderer

import { updateSessionScore, sessions, alerts, incidents, queryChatbot } from './mockData.js';
import { generateNarrativeExplanation, computeTrustScore } from './lib/trustScore.js';
import { trustRules } from './data/trustRules.js';
import { checkOllamaConnection, fetchLocalModels, buildSystemPrompt, streamOllamaChat } from './ollama.js';

// Currently selected session ID
export let currentSessionId = "SES-802"; // Start with Rahul Verma as default

export function setSelectedSessionId(id) {
  currentSessionId = id;
}

// Custom rules override object
export let customRules = JSON.parse(JSON.stringify(trustRules));

// Ollama LLM config variables
let ollamaEnabled = false;
let ollamaHost = "http://localhost:11434";
let ollamaModel = "llama3";
let chatHistory = [];

/**
 * Initializes UI event bindings
 */
export function initUI() {
  // 1. Sidebar Tab Switching
  const navItems = document.querySelectorAll('.nav-item');
  navItems.forEach(item => {
    item.addEventListener('click', (e) => {
      const tab = e.currentTarget.getAttribute('data-tab');
      switchTab(tab);
    });
  });

  // 2. Global Session Selector dropdown
  const sessionDropdown = document.getElementById('global-session-select');
  sessionDropdown.addEventListener('change', (e) => {
    currentSessionId = e.target.value;
    updateSessionDropdowns();
    renderActiveView();
  });

  // 3. Rule Tuner Sliders
  setupTunerSliders();

  // 4. Chatbot Widget Toggle & Send
  const chatbotToggle = document.getElementById('chatbot-toggle');
  const chatbotPanel = document.getElementById('chatbot-panel');
  chatbotToggle.addEventListener('click', () => {
    chatbotPanel.classList.toggle('open');
    chatbotToggle.classList.toggle('open');
  });

  const chatInput = document.getElementById('chatbot-input');
  const chatSendBtn = document.getElementById('chatbot-send-btn');
  
  const sendMessage = async () => {
    const text = chatInput.value.trim();
    if (!text) return;
    
    appendChatBubble("user", text);
    chatInput.value = "";
    
    if (ollamaEnabled) {
      const container = document.getElementById('chatbot-message-container');
      const bubble = document.createElement('div');
      bubble.className = "chat-bubble bot";
      bubble.innerHTML = '<span class="status-text" style="opacity: 0.6;"><i class="ph ph-sparkle" style="animation: spin 2s linear infinite;"></i> AI is thinking...</span>';
      container.appendChild(bubble);
      container.scrollTop = container.scrollHeight;
      
      chatHistory.push({ role: 'user', content: text });
      
      const sysPrompt = buildSystemPrompt(sessions, alerts, incidents, customRules);
      const messages = [
        { role: 'system', content: sysPrompt },
        ...chatHistory.slice(-10)
      ];
      
      let completeText = "";
      let hasStarted = false;
      
      await streamOllamaChat(
        ollamaHost,
        ollamaModel,
        messages,
        (chunk) => {
          if (!hasStarted) {
            bubble.innerHTML = "";
            hasStarted = true;
          }
          completeText += chunk;
          
          let html = completeText
            .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
            .replace(/\*(.*?)\*/g, '<em>$1</em>')
            .replace(/`([^`]+)`/g, '<code style="background-color:rgba(255,255,255,0.06); padding:2px 4px; border-radius:4px; font-family:monospace;">$1</code>')
            .replace(/\n/g, '<br>')
            .replace(/- (.*?)(\n|$)/g, '<li>$1</li>');
            
          if (html.includes('<li>')) {
            html = html.replace(/(<li>.*?<\/li>)/g, '<ul>$1</ul>');
          }
          bubble.innerHTML = html;
          container.scrollTop = container.scrollHeight;
        },
        (err) => {
          console.error("Ollama streaming error:", err);
          bubble.innerHTML = `<span style="color:var(--color-danger);"><i class="ph ph-warning-octagon"></i> <strong>Connection Error:</strong> Could not reach local Ollama instance at <code>${ollamaHost}</code>.<br><br>Make sure Ollama is running and CORS is enabled:<br>1. Run <code>SET OLLAMA_ORIGINS=*</code> in Command Prompt / Terminal<br>2. Restart Ollama and try again.</span>`;
          container.scrollTop = container.scrollHeight;
        }
      );
      
      if (completeText) {
        chatHistory.push({ role: 'assistant', content: completeText });
      }
    } else {
      // Simulate thinking delay
      setTimeout(() => {
        const reply = queryChatbot(text);
        appendChatBubble("bot", reply.text);
      }, 400);
    }
  };

  chatSendBtn.addEventListener('click', sendMessage);
  chatInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') sendMessage();
  });

  // 5. Reset Rules button
  document.getElementById('reset-rules-btn').addEventListener('click', () => {
    customRules = JSON.parse(JSON.stringify(trustRules));
    syncSlidersToRules();
    recalculateAllSessions();
    renderActiveView();
  });

  // 6. Initialize Ollama Config
  setupOllamaConfig();
}

/**
 * Switch tabs on the sidebar
 */
function switchTab(tabId) {
  // Update nav item active classes
  const navItems = document.querySelectorAll('.nav-item');
  navItems.forEach(item => {
    if (item.getAttribute('data-tab') === tabId) {
      item.classList.add('active');
    } else {
      item.classList.remove('active');
    }
  });

  // Update viewport panel visibility
  const panels = document.querySelectorAll('.viewport-panel');
  panels.forEach(panel => {
    if (panel.id === `${tabId}-view`) {
      panel.classList.add('active');
    } else {
      panel.classList.remove('active');
    }
  });

  // Update header text
  const titles = {
    'dashboard': 'Security Overview',
    'risk-engine': 'Scoring & Risk Engine Analyzer',
    'ai-fraud': 'AI Fraud Pattern Analyst',
    'transactions': 'Transaction Monitoring Feed',
    'incidents': 'Incident Response Log',
    'soc-admin': 'SOC Admin — AI Engine Configuration'
  };
  document.getElementById('current-tab-title').textContent = titles[tabId] || 'Dashboard';

  renderActiveView();
}

/**
 * Re-computes scores for all active sessions using customRules
 */
function recalculateAllSessions() {
  sessions.forEach(s => {
    const result = computeTrustScore(s.events, customRules);
    s.score = result.score;
    s.decision = result.decision;
    s.history = result.history;
  });
}

/**
 * Sets up listeners and links HTML sliders to calculations
 */
function setupTunerSliders() {
  const configs = [
    { id: 'baseline', path: 'defaultBaseline' },
    { id: 'device', path: 'events.new_device_login.baseDelta' },
    { id: 'password', path: 'events.password_reset.baseDelta' },
    { id: 'beneficiary', path: 'events.add_beneficiary.baseDelta' },
    { id: 'threshold', path: 'events.transaction.largeThreshold' },
    { id: 'large-0', path: 'events.transaction.largeContextualDeltas.0' },
    { id: 'large-3', path: 'events.transaction.largeContextualDeltas.3' },
    { id: 'challenge', path: 'thresholds.approve' }
  ];

  configs.forEach(cfg => {
    const slider = document.getElementById(`slider-rule-${cfg.id}`);
    const display = document.getElementById(`val-rule-${cfg.id}`);
    
    if (!slider || !display) return;
    
    slider.addEventListener('input', (e) => {
      const val = parseInt(e.target.value);
      display.textContent = val.toLocaleString('en-IN');
      
      // Update custom rules nested property
      setNestedProperty(customRules, cfg.path, val);
      
      // Sync dependent properties
      if (cfg.id === 'challenge') {
        customRules.thresholds.block = val - 30; // Auto set block limit 30 points below challenge
      }
      
      // Recalculate trust scores live!
      recalculateAllSessions();
      renderActiveView();
    });
  });

  syncSlidersToRules();
}

// Helper to write to nested object properties using string paths
function setNestedProperty(obj, path, value) {
  const parts = path.split('.');
  let current = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    current = current[parts[i]];
  }
  current[parts[parts.length - 1]] = value;
}

// Helper to read nested object properties
function getNestedProperty(obj, path) {
  return path.split('.').reduce((acc, part) => acc && acc[part], obj);
}

function syncSlidersToRules() {
  const configs = [
    { id: 'baseline', path: 'defaultBaseline' },
    { id: 'device', path: 'events.new_device_login.baseDelta' },
    { id: 'password', path: 'events.password_reset.baseDelta' },
    { id: 'beneficiary', path: 'events.add_beneficiary.baseDelta' },
    { id: 'threshold', path: 'events.transaction.largeThreshold' },
    { id: 'large-0', path: 'events.transaction.largeContextualDeltas.0' },
    { id: 'large-3', path: 'events.transaction.largeContextualDeltas.3' },
    { id: 'challenge', path: 'thresholds.approve' }
  ];

  configs.forEach(cfg => {
    const slider = document.getElementById(`slider-rule-${cfg.id}`);
    const display = document.getElementById(`val-rule-${cfg.id}`);
    
    if (!slider || !display) return;
    
    const value = getNestedProperty(customRules, cfg.path);
    slider.value = value;
    display.textContent = value.toLocaleString('en-IN');
  });
}

/**
 * Populates and matches the active session select boxes
 */
export function updateSessionDropdowns() {
  const dropdown = document.getElementById('global-session-select');
  if (!dropdown) return;
  
  const currentVal = dropdown.value;
  dropdown.innerHTML = "";
  
  sessions.forEach(s => {
    const opt = document.createElement('option');
    opt.value = s.id;
    opt.textContent = `${s.customerName} (${s.id})`;
    dropdown.appendChild(opt);
  });
  
  if (currentVal && sessions.some(s => s.id === currentVal)) {
    dropdown.value = currentVal;
  } else {
    dropdown.value = currentSessionId;
  }
}

/**
 * Triggers re-rendering of the currently active view tab
 */
export function renderActiveView() {
  const activeTab = document.querySelector('.nav-item.active').getAttribute('data-tab');
  
  // Always update global stats summary boxes
  updateStatsSummary();
  
  switch (activeTab) {
    case 'dashboard':
      renderDashboard();
      break;
    case 'risk-engine':
      renderRiskEngine();
      break;
    case 'ai-fraud':
      renderAIFraudDetection();
      break;
    case 'transactions':
      renderTransactionsTable();
      break;
    case 'incidents':
      renderIncidentsLog();
      break;
  }
}

/**
 * Updates top statistics numbers card values
 */
function updateStatsSummary() {
  document.getElementById('stats-active-sessions').textContent = sessions.length;
  
  const avg = Math.round(sessions.reduce((sum, s) => sum + s.score, 0) / sessions.length);
  document.getElementById('stats-avg-score').textContent = avg;
  
  const warnings = alerts.filter(a => a.severity === "MEDIUM").length;
  document.getElementById('stats-warnings').textContent = warnings;
  
  const blocks = sessions.filter(s => s.decision === "BLOCK").length;
  document.getElementById('stats-blocks').textContent = blocks;
  
  document.getElementById('alerts-count-badge').textContent = alerts.length;
}

/**
 * 1. Overview Tab Renderer
 */
function renderDashboard() {
  const tbody = document.getElementById('active-sessions-table-body');
  tbody.innerHTML = "";
  
  sessions.forEach(s => {
    const tr = document.createElement('tr');
    
    // Severity highlight
    let statusClass = "approve";
    let statusText = "Approved";
    if (s.decision === "CHALLENGE") {
      statusClass = "challenge";
      statusText = "Challenge (MFA)";
    } else if (s.decision === "BLOCK") {
      statusClass = "block";
      statusText = "Blocked";
    }

    tr.innerHTML = `
      <td style="font-family: monospace; font-weight: bold; color: var(--color-primary);">${s.id}</td>
      <td style="font-weight: 500;">${s.customerName}</td>
      <td style="font-size: 0.8rem; color: var(--text-muted);">${s.device}</td>
      <td>${s.location}</td>
      <td style="font-family: monospace; font-size: 0.8rem;">${s.ipAddress}</td>
      <td>
        <div class="table-risk-bar-container">
          <div class="table-risk-bar-bg">
            <div class="table-risk-bar-fg" style="width: ${s.score}%; background-color: var(--color-${statusClass === 'approve' ? 'success' : statusClass === 'challenge' ? 'warning' : 'danger'});"></div>
          </div>
          <span class="table-risk-score">${s.score}</span>
        </div>
      </td>
      <td>
        <span class="status-badge ${statusClass}">${statusText}</span>
      </td>
      <td>
        <button class="btn btn-sm inspect-session-btn" data-id="${s.id}" style="padding: 6px 12px; font-size: 0.8rem;">
          Inspect
        </button>
      </td>
    `;
    
    tbody.appendChild(tr);
  });

  // Bind click handlers to "Inspect" buttons
  const inspectBtns = tbody.querySelectorAll('.inspect-session-btn');
  inspectBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
      const id = e.currentTarget.getAttribute('data-id');
      currentSessionId = id;
      document.getElementById('global-session-select').value = id;
      switchTab('risk-engine');
    });
  });
}

/**
 * 2. Risk Engine Tab Renderer
 */
function renderRiskEngine() {
  const session = sessions.find(s => s.id === currentSessionId) || sessions[0];
  if (!session) return;
  
  // Set headers
  document.getElementById('risk-session-id').textContent = session.id;
  document.getElementById('risk-session-owner').textContent = session.customerName;
  document.getElementById('risk-session-device').textContent = session.device;
  document.getElementById('risk-session-network').textContent = `${session.ipAddress} (${session.location})`;
  
  // Set Gauge Score
  document.getElementById('gauge-score-value').textContent = session.score;
  
  // Compute Circumference Offset (Radius is 95, Circumference is 596.9)
  const ring = document.getElementById('gauge-ring');
  const offset = 596.9 * (1 - session.score / 100);
  ring.style.strokeDashoffset = offset;
  
  // Adjust color and text indicator based on decision
  const badge = document.getElementById('gauge-decision-badge');
  badge.className = "score-badge";
  
  if (session.decision === "APPROVE") {
    ring.style.stroke = "var(--color-success)";
    ring.style.filter = "drop-shadow(var(--glow-green))";
    badge.classList.add("trusted");
    badge.textContent = "Auto-Approved";
  } else if (session.decision === "CHALLENGE") {
    ring.style.stroke = "var(--color-warning)";
    ring.style.filter = "drop-shadow(var(--glow-orange))";
    badge.classList.add("challenged");
    badge.textContent = "Step-Up Auth (MFA)";
  } else { // BLOCK
    ring.style.stroke = "var(--color-danger)";
    ring.style.filter = "drop-shadow(var(--glow-red))";
    badge.classList.add("blocked");
    badge.textContent = "Blocked";
  }
  
  // Populate timeline decay list
  const timeline = document.getElementById('risk-timeline-container');
  timeline.innerHTML = "";
  
  session.history.forEach((h, idx) => {
    const item = document.createElement('div');
    item.className = "timeline-item";
    
    // Style marker color
    let styleClass = "trusted";
    if (h.scoreAfter < 70 && h.scoreAfter >= 40) {
      styleClass = "challenged";
    } else if (h.scoreAfter < 40) {
      styleClass = "blocked";
    }
    item.classList.add(styleClass);
    if (idx === session.history.length - 1) {
      item.classList.add("active");
    }
    
    const delta = h.scoreAfter - h.scoreBefore;
    let deltaText = "stable";
    let deltaClass = "score-stable";
    
    if (delta < 0) {
      deltaText = `${delta}`;
      deltaClass = "score-down";
    }
    
    item.innerHTML = `
      <div class="timeline-marker"></div>
      <div class="timeline-header">
        <span class="timeline-action">${h.action}</span>
        <span class="timeline-score-change ${deltaClass}">
          Score: ${h.scoreBefore} → ${h.scoreAfter} (${deltaText})
        </span>
      </div>
      <p class="timeline-desc">${h.reason}</p>
    `;
    
    timeline.appendChild(item);
  });

  // Re-bind click event to custom simulate button
  const simBtn = document.getElementById('risk-simulate-attack-btn');
  // Clear old event listener to prevent duplicate triggers
  const newSimBtn = simBtn.cloneNode(true);
  simBtn.parentNode.replaceChild(newSimBtn, simBtn);
  
  newSimBtn.addEventListener('click', () => {
    // Start simulation loop for live visual demonstration
    import('./mockData.js').then(m => {
      m.triggerAttackSimulation(session.id);
    });
  });
}

/**
 * 3. AI Fraud Detection Tab Renderer
 */
function renderAIFraudDetection() {
  const session = sessions.find(s => s.id === currentSessionId) || sessions[0];
  if (!session) return;
  
  // Fraud Probability is the inverse of the Trust Score
  const fraudProb = 100 - session.score;
  const probVal = document.getElementById('ai-fraud-prob');
  probVal.textContent = `${fraudProb}%`;
  
  probVal.className = "ai-meta-value";
  if (fraudProb < 30) probVal.classList.add('green');
  else if (fraudProb < 60) probVal.classList.add('orange');
  else probVal.classList.add('red');
  
  // AI Confidence based on complexity of events
  const scoreResult = computeTrustScore(session.events, customRules);
  const confidence = session.events.length === 0 ? 98 : Math.min(99, 92 + (session.events.length * 2));
  document.getElementById('ai-confidence').textContent = `${confidence}%`;
  
  // Narrative Explain Why report
  const explanation = generateNarrativeExplanation(scoreResult, session.customerName);
  document.getElementById('ai-explanation-text').innerHTML = explanation.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  
  // Decisions cards
  const decisionCard = document.getElementById('ai-decision-card');
  const decisionVal = document.getElementById('ai-decision-val');
  const recAction = document.getElementById('ai-rec-action-text');
  
  decisionCard.className = "ai-action-box";
  decisionVal.textContent = session.decision;
  
  if (session.decision === "APPROVE") {
    decisionCard.classList.add('approve');
    recAction.textContent = "Auto-approve transaction. Session profile is clean and conforms to historical trusted activities.";
  } else if (session.decision === "CHALLENGE") {
    decisionCard.classList.add('challenge');
    recAction.textContent = "Request Out-Of-Band Authentication (MFA). Freeze transaction processing until Face ID verification completes.";
  } else { // BLOCK
    decisionCard.classList.add('block');
    recAction.textContent = "Halt transaction immediately. Suspend customer online banking access. Create priority incident record and alert fraud desk.";
  }
}

/**
 * 4. Transactions Monitoring Table Tab Renderer
 */
function renderTransactionsTable() {
  const tbody = document.getElementById('transactions-table-body');
  tbody.innerHTML = "";
  
  let allTxns = [];
  
  // Gather transaction events across all active sessions
  sessions.forEach(s => {
    s.events.forEach((evt, idx) => {
      if (evt.type === "transaction") {
        // Find what the trust score was AT THIS SPECIFIC STEP in the history
        // The step index corresponds to idx + 1 (since index 0 in history is 'Start')
        const historyStep = s.history[idx + 1];
        const stepScore = historyStep ? historyStep.scoreAfter : s.score;
        const stepDecision = historyStep ? (stepScore >= 70 ? 'APPROVE' : stepScore >= 40 ? 'CHALLENGE' : 'BLOCK') : s.decision;
        
        allTxns.push({
          timestamp: evt.timestamp,
          txnId: `TXN-${s.id.split('-')[1]}${idx}91`,
          sessionId: s.id,
          customerName: s.customerName,
          amount: evt.metadata?.amount || 0,
          riskScore: stepScore,
          decision: stepDecision
        });
      }
    });
  });
  
  // Sort transaction rows by newest timestamp first
  allTxns.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  
  if (allTxns.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty-feed-text" style="text-align:center;">No transaction events recorded.</td></tr>`;
    return;
  }
  
  allTxns.forEach(t => {
    const tr = document.createElement('tr');
    
    let decisionClass = "approve";
    let statusText = "Success";
    if (t.decision === "CHALLENGE") {
      decisionClass = "challenge";
      statusText = "Challenged";
    } else if (t.decision === "BLOCK") {
      decisionClass = "block";
      statusText = "Blocked";
    }
    
    tr.innerHTML = `
      <td style="font-size:0.8rem; color:var(--text-muted);">${new Date(t.timestamp).toLocaleTimeString()}</td>
      <td style="font-family: monospace; font-weight: 500;">${t.txnId}</td>
      <td style="font-family: monospace; color: var(--color-primary);">${t.sessionId}</td>
      <td>${t.customerName}</td>
      <td style="font-weight: 600;">₹${t.amount.toLocaleString('en-IN')}</td>
      <td>
        <div class="table-risk-bar-container">
          <div class="table-risk-bar-bg">
            <div class="table-risk-bar-fg" style="width: ${t.riskScore}%; background-color: var(--color-${decisionClass === 'approve' ? 'success' : decisionClass === 'challenge' ? 'warning' : 'danger'});"></div>
          </div>
          <span class="table-risk-score">${t.riskScore}</span>
        </div>
      </td>
      <td>
        <span class="status-badge ${decisionClass}">${t.decision}</span>
      </td>
      <td style="font-weight:500; color: var(--color-${decisionClass === 'approve' ? 'success' : decisionClass === 'challenge' ? 'warning' : 'danger'});">${statusText}</td>
    `;
    tbody.appendChild(tr);
  });
}

/**
 * 5. Incident Reports Tab Renderer
 */
function renderIncidentsLog() {
  const container = document.getElementById('incidents-container');
  container.innerHTML = "";
  
  if (incidents.length === 0) {
    container.innerHTML = `<p class="empty-feed-text">No security incidents open. The system is operating securely.</p>`;
    return;
  }
  
  incidents.forEach(inc => {
    const card = document.createElement('div');
    card.className = "incident-card";
    
    card.innerHTML = `
      <div class="incident-card-header">
        <span class="incident-id">${inc.id}</span>
        <span class="status-badge block" style="padding:4px 12px; border-radius:4px;">${inc.status}</span>
      </div>
      
      <div class="incident-meta">
        <span><strong>Customer:</strong> ${inc.customerName} (${inc.sessionId})</span>
        <span><strong>Account No:</strong> ${inc.accountNo}</span>
        <span><strong>Alert Time:</strong> ${new Date(inc.timestamp).toLocaleTimeString()}</span>
        <span><strong>Trust Score:</strong> <span class="score-down" style="font-weight:bold;">${inc.score}</span></span>
      </div>
      
      <p class="incident-reason">${inc.reason}</p>
    `;
    
    container.appendChild(card);
  });
}

/**
 * 6. Live Alerts Sidebar Feed Renderer
 */
export function renderAlertsFeed() {
  const container = document.getElementById('alerts-feed-container');
  container.innerHTML = "";
  
  if (alerts.length === 0) {
    container.innerHTML = `<p class="empty-feed-text">Listening for risk indicators...</p>`;
    return;
  }
  
  alerts.forEach(a => {
    const card = document.createElement('div');
    
    let severityClass = "low";
    if (a.severity === "MEDIUM") severityClass = "medium";
    else if (a.severity === "CRITICAL") severityClass = "critical";
    
    card.className = `feed-alert-card ${severityClass}`;
    
    card.innerHTML = `
      <div class="feed-alert-header">
        <span class="feed-alert-type">${a.type.replace(/_/g, ' ')}</span>
        <span class="feed-alert-time">${new Date(a.timestamp).toLocaleTimeString()}</span>
      </div>
      <p class="feed-alert-msg">${a.message}</p>
      <div class="feed-alert-footer">
        <span>Owner: ${a.customerName}</span>
        <span>Score: <span class="feed-alert-score">${a.score}</span></span>
      </div>
    `;
    
    container.appendChild(card);
  });
}

/**
 * Append chat bubbles inside AI Chatbot
 */
function appendChatBubble(sender, text) {
  const container = document.getElementById('chatbot-message-container');
  const bubble = document.createElement('div');
  bubble.className = `chat-bubble ${sender}`;
  
  // Simple markdown-to-html conversion for clean list rendering
  let html = text;
  if (sender === "bot") {
    html = text
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code style="background-color:rgba(255,255,255,0.06); padding:2px 4px; border-radius:4px; font-family:monospace;">$1</code>')
      .replace(/\n\n/g, '<br><br>')
      .replace(/- (.*?)(\n|$)/g, '<li>$1</li>');
      
    if (html.includes('<li>')) {
      // wrap list items in ul if present
      html = html.replace(/(<li>.*?<\/li>)/g, '<ul>$1</ul>');
    }
  }
  
  bubble.innerHTML = html;
  container.appendChild(bubble);
  container.scrollTop = container.scrollHeight;
}

/**
 * Sets up Ollama configuration panel interactions and checks status
 */
async function setupOllamaConfig() {
  const toggle = document.getElementById('ollama-toggle');
  const hostInput = document.getElementById('ollama-host');
  const modelSelect = document.getElementById('ollama-model');
  const refreshBtn = document.getElementById('ollama-refresh-btn');
  const indicator = document.getElementById('ollama-status-indicator');
  const toggleHint = document.getElementById('ollama-toggle-hint');

  // Load saved settings
  ollamaEnabled = localStorage.getItem('ollama_enabled') === 'true';
  ollamaHost = localStorage.getItem('ollama_host') || 'http://localhost:11434';
  ollamaModel = localStorage.getItem('ollama_model') || 'llama3';

  toggle.checked = ollamaEnabled;
  hostInput.value = ollamaHost;
  updateToggleHint();

  // Auto-connect if enabled on load
  if (ollamaEnabled) {
    verifyAndRefreshOllama();
  }

  toggle.addEventListener('change', (e) => {
    ollamaEnabled = e.target.checked;
    localStorage.setItem('ollama_enabled', ollamaEnabled);
    updateToggleHint();
    if (ollamaEnabled) {
      verifyAndRefreshOllama();
    } else {
      updateIndicator('disconnected', 'Disconnected');
    }
  });

  hostInput.addEventListener('change', (e) => {
    ollamaHost = e.target.value.trim();
    localStorage.setItem('ollama_host', ollamaHost);
    if (ollamaEnabled) {
      verifyAndRefreshOllama();
    }
  });

  modelSelect.addEventListener('change', (e) => {
    ollamaModel = e.target.value;
    localStorage.setItem('ollama_model', ollamaModel);
  });

  refreshBtn.addEventListener('click', () => {
    verifyAndRefreshOllama();
  });

  async function verifyAndRefreshOllama() {
    updateIndicator('disconnected', 'Connecting...');
    const isConnected = await checkOllamaConnection(ollamaHost);
    if (isConnected) {
      updateIndicator('connected', 'Connected');
      try {
        const models = await fetchLocalModels(ollamaHost);
        modelSelect.innerHTML = "";
        if (models.length === 0) {
          const opt = document.createElement('option');
          opt.value = "";
          opt.textContent = "No models found — run 'ollama pull <model>'";
          modelSelect.appendChild(opt);
        } else {
          models.forEach(m => {
            const opt = document.createElement('option');
            opt.value = m.name;
            opt.textContent = m.name;
            if (m.name === ollamaModel || m.name.split(':')[0] === ollamaModel) {
              opt.selected = true;
            }
            modelSelect.appendChild(opt);
          });
          ollamaModel = modelSelect.value;
          localStorage.setItem('ollama_model', ollamaModel);
        }
      } catch (e) {
        console.error(e);
        updateIndicator('error', 'Failed to fetch models');
      }
    } else {
      updateIndicator('error', 'Host unreachable — ensure Ollama is running with CORS enabled');
    }
  }

  function updateToggleHint() {
    if (toggleHint) {
      toggleHint.textContent = ollamaEnabled
        ? '✅ AI Copilot is powered by local Ollama LLM'
        : 'AI Copilot is using rule-based mock responses';
    }
  }

  function updateIndicator(status, text) {
    const dot = indicator.querySelector('.status-dot');
    const txt = indicator.querySelector('.status-text');
    dot.className = `status-dot ${status}`;
    txt.textContent = text;
  }
}
