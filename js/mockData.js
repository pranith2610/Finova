// Finova — Mock Real-Time Data Layer and Simulator

import { computeTrustScore, generateNarrativeExplanation } from './lib/trustScore.js';

// Global state arrays
export let sessions = [];
export let alerts = [];
export let incidents = [];

// Event listeners for real-time updates
const alertListeners = [];
const sessionListeners = [];

export function onAlertAdded(callback) {
  alertListeners.push(callback);
}

export function onSessionUpdated(callback) {
  sessionListeners.push(callback);
}

function notifyAlert(alert) {
  alertListeners.forEach(cb => cb(alert));
}

function notifySession(session) {
  sessionListeners.forEach(cb => cb(session));
}

// Initialize Mock Sessions
export function initMockData() {
  sessions = [
    {
      id: "SES-801",
      customerName: "Priya Sharma",
      accountNo: "8827495019",
      location: "Delhi, India",
      device: "Samsung Galaxy S24, Android 14",
      ipAddress: "103.45.201.8",
      events: [
        { type: "login", timestamp: getRelativeTime(-600), deltaReason: "Session initialized from a known device and location." },
        { type: "transaction", timestamp: getRelativeTime(-300), metadata: { amount: 12500 } }
      ],
      isAttacked: false,
      attackStep: 0
    },
    {
      id: "SES-802",
      customerName: "Rahul Verma",
      accountNo: "4492810485",
      location: "Mumbai, India",
      device: "iPhone 15 Pro, iOS 17.4",
      ipAddress: "192.168.1.45",
      events: [
        { type: "login", timestamp: getRelativeTime(-120), deltaReason: "Session initialized from a known device and location." }
      ],
      isAttacked: false,
      attackStep: 0
    },
    {
      id: "SES-803",
      customerName: "Amit Patel",
      accountNo: "9028471049",
      location: "Ahmedabad, India",
      device: "OnePlus 12, OxygenOS 14",
      ipAddress: "115.110.42.16",
      events: [
        { type: "login", timestamp: getRelativeTime(-800), deltaReason: "Session initialized from a known device and location." },
        { type: "transaction", timestamp: getRelativeTime(-500), metadata: { amount: 4500 } },
        { type: "transaction", timestamp: getRelativeTime(-200), metadata: { amount: 8000 } }
      ],
      isAttacked: false,
      attackStep: 0
    },
    {
      id: "SES-804",
      customerName: "Sneha Reddy",
      accountNo: "3391847582",
      location: "Hyderabad, India",
      device: "iPad Air, iPadOS 17",
      ipAddress: "223.189.90.11",
      events: [
        { type: "login", timestamp: getRelativeTime(-400), deltaReason: "Session initialized from a known device and location." }
      ],
      isAttacked: false,
      attackStep: 0
    }
  ];

  // Run initial scoring calculation for each session
  sessions.forEach(s => updateSessionScore(s));

  // Initialize a couple of initial baseline alerts so the page isn't totally blank
  alerts = [
    {
      id: "ALT-101",
      sessionId: "SES-801",
      customerName: "Priya Sharma",
      type: "routine_login",
      severity: "LOW",
      score: 95,
      message: "Normal login pattern detected.",
      timestamp: getRelativeTime(-600)
    }
  ];
}

// Generate an ISO string offset by seconds
function getRelativeTime(offsetSeconds) {
  const d = new Date();
  d.setSeconds(d.getSeconds() + offsetSeconds);
  return d.toISOString();
}

/**
 * Re-computes scores for a session and handles alert/incident generation
 */
export function updateSessionScore(session) {
  const result = computeTrustScore(session.events);
  
  const oldDecision = session.decision;
  const oldScore = session.score;

  session.score = result.score;
  session.decision = result.decision;
  session.history = result.history;
  
  // Check if we should trigger real-time alerts or incidents
  if (oldScore !== undefined && result.score !== oldScore) {
    // Generate low-severity / high-severity alerts based on score drops
    if (result.decision === "CHALLENGE" && oldDecision !== "CHALLENGE" && oldDecision !== "BLOCK") {
      createAlert(session, "SUSPICIOUS_PATTERN", "MEDIUM", `Suspicious activity stack detected. Step-up authorization required. Trust Score: ${result.score}`);
    } else if (result.decision === "BLOCK" && oldDecision !== "BLOCK") {
      createAlert(session, "ACCOUNT_TAKEOVER_ATTEMPT", "CRITICAL", `Block executed for critical risk. Session pattern matches Account Takeover (ATO) behavior. Trust Score: ${result.score}`);
      createIncident(session, result);
    } else if (result.score <= 80 && oldScore > 80 && result.decision === "APPROVE") {
      createAlert(session, "DEVICE_CHANGE", "LOW", `Login detected from unrecognized device. Trust Score dropped to ${result.score}`);
    }
  }
  
  notifySession(session);
}

function createAlert(session, type, severity, message) {
  const alert = {
    id: "ALT-" + Math.floor(100 + Math.random() * 900),
    sessionId: session.id,
    customerName: session.customerName,
    type,
    severity,
    score: session.score,
    message,
    timestamp: new Date().toISOString()
  };
  alerts.unshift(alert);
  notifyAlert(alert);
}

function createIncident(session, engineResult) {
  const incident = {
    id: "INC-" + Math.floor(500 + Math.random() * 500),
    sessionId: session.id,
    customerName: session.customerName,
    accountNo: session.accountNo,
    score: session.score,
    decision: session.decision,
    reason: generateNarrativeExplanation(engineResult, session.customerName),
    timestamp: new Date().toISOString(),
    status: "OPEN"
  };
  incidents.unshift(incident);
}

// Simulator interval loop
let simInterval = null;

export function startSimulationLoop() {
  if (simInterval) return;
  simInterval = setInterval(() => {
    // 1. Progress active attacks step-by-step
    sessions.forEach(session => {
      if (session.isAttacked) {
        progressAttackStep(session);
      }
    });

    // 2. Add occasional normal activity to random non-attacked sessions to keep dashboard alive
    if (Math.random() < 0.25) {
      const normalSessions = sessions.filter(s => !s.isAttacked);
      if (normalSessions.length > 0) {
        const randomSession = normalSessions[Math.floor(Math.random() * normalSessions.length)];
        simulateRandomNormalActivity(randomSession);
      }
    }
  }, 4000); // Check/update simulation every 4 seconds
}

export function stopSimulationLoop() {
  if (simInterval) {
    clearInterval(simInterval);
    simInterval = null;
  }
}

/**
 * Triggers the scripted attack scenario on Rahul's session (or any selected session)
 */
export function triggerAttackSimulation(sessionId) {
  const session = sessions.find(s => s.id === sessionId);
  if (!session) return;

  // Reset session for attack simulation
  session.isAttacked = true;
  session.attackStep = 1;
  session.events = [
    { 
      type: "login", 
      timestamp: new Date().toISOString(), 
      deltaReason: "Session initialized." 
    }
  ];
  
  updateSessionScore(session);
  createAlert(session, "SESSION_RESET", "LOW", `Demo attack sequence started. Session trust reset to baseline.`);
}

/**
 * Executes the next step in the escalating attack script
 */
function progressAttackStep(session) {
  const now = new Date().toISOString();
  
  switch (session.attackStep) {
    case 1:
      // Step 1: Login from new device
      session.events.push({
        type: "new_device_login",
        timestamp: now,
        deltaReason: "device never seen before for this customer"
      });
      session.attackStep = 2;
      break;
      
    case 2:
      // Step 2: Password reset
      session.events.push({
        type: "password_reset",
        timestamp: now,
        deltaReason: "password resets are common during account takeover"
      });
      session.attackStep = 3;
      break;
      
    case 3:
      // Step 3: Add beneficiary
      session.events.push({
        type: "add_beneficiary",
        timestamp: now,
        deltaReason: "fraudsters often add a payee before transferring funds"
      });
      session.attackStep = 4;
      break;
      
    case 4:
      // Step 4: Large transfer attempted
      session.events.push({
        type: "transaction",
        timestamp: now,
        metadata: { amount: 200000 },
        deltaReason: "too many suspicious actions stacked in one session"
      });
      session.isAttacked = false; // Attack scenario completed!
      session.attackStep = 0;
      break;
      
    default:
      session.isAttacked = false;
      session.attackStep = 0;
      return;
  }
  
  updateSessionScore(session);
}

/**
 * Adds typical normal events that keep the score high
 */
function simulateRandomNormalActivity(session) {
  const now = new Date().toISOString();
  const normalAmounts = [1200, 3500, 500, 8500, 15000, 400];
  const selectedAmount = normalAmounts[Math.floor(Math.random() * normalAmounts.length)];
  
  session.events.push({
    type: "transaction",
    timestamp: now,
    metadata: { amount: selectedAmount },
    deltaReason: "Routine payment transaction verified."
  });
  
  // Cap session events to last 10 to prevent infinite array growth
  if (session.events.length > 10) {
    session.events.shift();
  }
  
  updateSessionScore(session);
}

/**
 * AI Chatbot Response Generator (Offline Rules-Based Fallback)
 */
export function queryChatbot(userMessage) {
  const msg = userMessage.toLowerCase().trim();
  
  // 1. Check for specific session queries (e.g. "SES-802" or "Rahul Verma")
  let targetSession = null;
  for (const s of sessions) {
    if (msg.includes(s.id.toLowerCase()) || msg.includes(s.customerName.toLowerCase())) {
      targetSession = s;
      break;
    }
  }
  
  if (targetSession) {
    const result = computeTrustScore(targetSession.events);
    const explanation = generateNarrativeExplanation(result, targetSession.customerName);
    
    return {
      text: `### 🔍 Security Diagnosis: **${targetSession.customerName}** (ID: \`${targetSession.id}\`)\n\n* **Current Trust Score:** \`${result.score}/100\`\n* **Engine Decision:** \`${result.decision}\`\n* **Status:** ${result.score >= 70 ? "✅ Trustworthy Session" : result.score >= 40 ? "⚠️ Suspect (MFA Challenged)" : "🚨 Blocked / Critical ATO Pattern"}\n\n**Incident Explanation:**\n${explanation}\n\n*To view full timelines, check the **AI Fraud Detection** page.*`
    };
  }
  
  // 2. Greetings and Introductions
  if (msg === "hi" || msg === "hello" || msg === "hey" || msg === "greetings" || msg.includes("who are you") || msg.includes("what is your name")) {
    return {
      text: `### 👋 Welcome to SOC Analyst Copilot (Offline Mode)

Hello! I am your internal security assistant. I can inspect active customer sessions, transaction states, and scoring engine rules.

**To ask general questions, please toggle the local Ollama LLM to ON in the "SOC Admin" tab.**

Here are some commands you can type offline:
- *Show all sessions*
- *Show all transactions*
- *Show scoring rules*
- *Show alerts status*
- *Why was Rahul Verma blocked?*`
    };
  }

  // 3. Help Command
  if (msg.includes("help") || msg.includes("what can you do") || msg.includes("commands") || msg.includes("features")) {
    return {
      text: `### 🛠️ Offline Commands Catalog

When local Ollama is offline or disabled, you can use these exact phrases to get live telemetry data:
1. **Sessions List**: *"Show active sessions"* or *"sessions"*
2. **Transaction Audits**: *"Show transactions"* or *"transactions"*
3. **Specific Audits**: *"Explain session SES-802"* or *"Explain Rahul Verma"*
4. **Scoring Parameters**: *"Show scoring rules"* or *"rules"*
5. **Incidents & Alert States**: *"Show alerts"* or *"incidents"*

*💡 Note: Connect a local Ollama model in **SOC Admin** to enable full conversational AI capabilities!*`
    };
  }

  // 4. List Sessions
  if (msg === "sessions" || msg.includes("active sessions") || msg.includes("list sessions") || msg.includes("show sessions")) {
    const list = sessions.map(s => {
      const decisionIcon = s.decision === "APPROVE" ? "🟢" : s.decision === "CHALLENGE" ? "🟡" : "🔴";
      return `- **${s.id}** (${s.customerName}) | Score: \`${s.score}/100\` | Decision: ${decisionIcon} \`${s.decision}\` | Location: \`${s.location}\``;
    }).join('\n');

    return {
      text: `### 🖥️ Live Monitored Customer Sessions\n\n${list}\n\n*Type \`Explain [Session ID]\` to view the step-by-step risk breakdown.*`
    };
  }

  // 5. List Transactions
  if (msg === "transactions" || msg.includes("list transactions") || msg.includes("show transactions") || msg.includes("all transactions") || msg.includes("transaction history")) {
    let allTxns = [];
    sessions.forEach(s => {
      s.events.forEach((evt, idx) => {
        if (evt.type === "transaction") {
          const historyStep = s.history[idx + 1];
          const stepScore = historyStep ? historyStep.scoreAfter : s.score;
          const stepDecision = historyStep ? (stepScore >= 70 ? 'APPROVE' : stepScore >= 40 ? 'CHALLENGE' : 'BLOCK') : s.decision;
          allTxns.push({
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

    if (allTxns.length === 0) {
      return { text: `### 💳 Live Transactions List\n\nNo transaction events recorded yet.` };
    }

    const rows = allTxns.map(t => {
      const decIcon = t.decision === "APPROVE" ? "🟢" : t.decision === "CHALLENGE" ? "🟡" : "🔴";
      return `- **${t.txnId}** | User: **${t.customerName}** (${t.sessionId}) | Amount: \`₹${t.amount.toLocaleString('en-IN')}\` | Score: \`${t.riskScore}\` | ${decIcon} \`${t.decision}\``;
    }).join('\n');

    return {
      text: `### 💳 Live Transactions List\n\n${rows}`
    };
  }
  
  // 6. Active Rules
  if (msg.includes("rules") || msg.includes("parameter") || msg.includes("threshold") || msg === "rules") {
    return {
      text: `### ⚙️ Active Trust Score Engine Parameters\n\n* **Baseline Score:** \`95\`\n* **New Device Login Penalty:** \`-15\`\n* **Password Reset Penalty:** \`-15\`\n* **New Beneficiary Added Penalty:** \`-15\`\n* **Large Transaction Limit:** \`₹2,0,000\`\n* **Large Transaction Penalties (Context Stacked):**\n  * 0 prior warnings: \`-5\`\n  * 1 prior warning: \`-10\`\n  * 2 prior warnings: \`-15\`\n  * 3+ prior warnings: \`-25\`\n\n*Tune these values in real-time under the **Risk Engine** tab.*`
    };
  }
  
  // 7. Alerts and Incidents
  if (msg.includes("alert") || msg.includes("incident") || msg.includes("threat") || msg === "alerts" || msg === "incidents") {
    const criticalAlerts = alerts.filter(a => a.severity === "CRITICAL").length;
    return {
      text: `### 🚨 Real-time Security Alert Center Status\n\n* **Active Alerts:** \`${alerts.length}\`\n* **Critical Alerts:** \`${criticalAlerts}\`\n* **Open Incidents:** \`${incidents.length}\`\n\nThe most recent critical incident involves user **Rahul Verma** (SES-802) who has triggered an auto-block on an attempted transaction of ₹2,0,000. Let me know if you want me to display his session history.`
    };
  }
  
  // 8. General Fallback
  return {
    text: `### 🛰️ Offline Copilot Standby

I couldn't match your query with my basic offline commands list. 

**To use full conversational AI, please connect local Ollama in the "SOC Admin" tab.**

Otherwise, you can ask about:
- *"Show sessions"*
- *"Show transactions"*
- *"Explain SES-802"*
- *"Show scoring rules"*
- *"Show alerts"*`
  };
}
