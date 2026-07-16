// Finova — Ollama Local LLM Service Module

/**
 * Checks connection to local Ollama API
 * @param {string} host - Ollama Host URL
 * @returns {Promise<boolean>}
 */
export async function checkOllamaConnection(host) {
  try {
    const cleanHost = host.replace(/\/$/, '');
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2000);
    
    const response = await fetch(`${cleanHost}/api/tags`, { signal: controller.signal });
    clearTimeout(timeoutId);
    return response.ok;
  } catch (e) {
    return false;
  }
}

/**
 * Fetches all downloaded local models from Ollama API
 * @param {string} host - Ollama Host URL
 * @returns {Promise<Array>} List of models
 */
export async function fetchLocalModels(host) {
  const cleanHost = host.replace(/\/$/, '');
  const response = await fetch(`${cleanHost}/api/tags`);
  if (!response.ok) {
    throw new Error(`HTTP error ${response.status}`);
  }
  const data = await response.json();
  return data.models || [];
}

/**
 * Compiles active dashboard telemetry & rules into a system instruction context prompt
 * @param {Array} sessions - Live monitored customer sessions
 * @param {Array} alerts - Current alert feed
 * @param {Array} incidents - Open incidents log
 * @param {Object} rules - Current scoring engine parameters
 * @returns {string} System prompt
 */
export function buildSystemPrompt(sessions, alerts, incidents, rules) {
  const rulesStr = `
- Baseline Score: ${rules.defaultBaseline}
- Unrecognized Device Penalty: ${rules.events.new_device_login?.baseDelta || -15}
- Password Reset Penalty: ${rules.events.password_reset?.baseDelta || -15}
- New Beneficiary Penalty: ${rules.events.add_beneficiary?.baseDelta || -15}
- Large Transaction Threshold: ₹${(rules.events.transaction?.largeThreshold || 200000).toLocaleString('en-IN')}
- Large Transaction Penalty (0 anomalies stacked): ${rules.events.transaction?.largeContextualDeltas?.[0] || -5}
- Large Transaction Penalty (3+ anomalies stacked): ${rules.events.transaction?.largeContextualDeltas?.[3] || -25}
- Approve Threshold (Score >= X is Approved): ${rules.thresholds?.approve || 70}
- Block Threshold (Score < X is Blocked): ${rules.thresholds?.block || 40}
`;

  const sessionsList = sessions.map(s => {
    const eventTimeline = s.events.map(e => {
      const type = e.type;
      const time = new Date(e.timestamp).toLocaleTimeString();
      const amountStr = e.metadata && e.metadata.amount ? ` (Amount: ₹${e.metadata.amount.toLocaleString('en-IN')})` : '';
      return `[${time}] ${type}${amountStr} - Context: ${e.deltaReason || 'N/A'}`;
    }).join('\n    ');

    return `* Session ID: ${s.id}
  Customer Name: ${s.customerName}
  Account Number: ${s.accountNo}
  Device / OS: ${s.device}
  Location: ${s.location}
  IP Address: ${s.ipAddress}
  Current Trust Score: ${s.score}/100
  System Decision: ${s.decision}
  Is Under Attack: ${s.isAttacked} (Step: ${s.attackStep})
  Event Timeline:
    ${eventTimeline}
`;
  }).join('\n');

  // Compile all transaction events across all sessions
  let allTxns = [];
  sessions.forEach(s => {
    s.events.forEach((evt, idx) => {
      if (evt.type === "transaction") {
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
          decision: stepDecision,
          ip: s.ipAddress,
          location: s.location
        });
      }
    });
  });

  // Sort transaction rows by newest timestamp first
  allTxns.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

  const txnsList = allTxns.map(t => {
    return `- [${new Date(t.timestamp).toLocaleTimeString()}] ${t.txnId}: ₹${t.amount.toLocaleString('en-IN')} by ${t.customerName} (${t.sessionId}) | Score: ${t.riskScore}/100 | Decision: ${t.decision} | Location: ${t.location} (${t.ip})`;
  }).join('\n');

  const alertsList = alerts.slice(0, 10).map(a => {
    return `- [${new Date(a.timestamp).toLocaleTimeString()}] [${a.severity}] ${a.type} for ${a.customerName} (${a.sessionId}): ${a.message}`;
  }).join('\n');

  const incidentsList = incidents.slice(0, 5).map(inc => {
    return `- [${inc.id}] [${inc.status}] Customer: ${inc.customerName} (${inc.sessionId}) - Score: ${inc.score} - Reason: ${inc.reason}`;
  }).join('\n');

  return `You are the Finova SOC Analyst Copilot, an advanced internal security assistant reserved exclusively for bank security employees and Security Operations Center (SOC) managers.
You have administrative security clearance to investigate and audit all transactions, alerts, sessions, and engine parameters.

### ACTIVE PARAMETERS (RULES TUNER):
${rulesStr}

### MONITORED CUSTOMER SESSIONS:
${sessionsList || 'No active sessions monitored.'}

### ALL CUSTOMER TRANSACTIONS:
${txnsList || 'No transaction events recorded.'}

### RECENT ALERTS (ALERTS FEED):
${alertsList || 'No recent alerts.'}

### OPEN SECURITY INCIDENTS:
${incidentsList || 'No security incidents open.'}

INSTRUCTIONS:
1. Provide a professional, concise, and analytical explanation of security risks.
2. You have administrative clearance to search and inspect every transaction (e.g. TXN-802091). Answer employee questions about transaction details, amounts, locations, and decisions.
3. Directly refer to specific Session IDs (e.g. SES-802), Customer Names, Trust Scores, and events when asked.
4. If a session is blocked, explain the specific pattern (e.g., Account Takeover: device change -> password reset -> beneficiary added -> large transaction).
5. Use clean Markdown formatting. Use list items, bold labels, and inline code block wrappers (\`\`) for scores and IDs.
6. Keep answers short and actionable. Avoid fluff.
`;
}

/**
 * Streams a chat completion response from Ollama's API
 * @param {string} host - Ollama Host URL
 * @param {string} model - Ollama Model Name
 * @param {Array} messages - Chat context list (system, user, assistant messages)
 * @param {Function} onChunk - Callback triggered when a new token chunk arrives
 * @param {Function} onError - Callback triggered on error
 * @returns {Promise<void>}
 */
export async function streamOllamaChat(host, model, messages, onChunk, onError) {
  try {
    const cleanHost = host.replace(/\/$/, '');
    const url = `${cleanHost}/api/chat`;
    
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: model,
        messages: messages,
        stream: true
      })
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`HTTP ${response.status}: ${errText || 'Failed to start chat session'}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      
      // Save the last incomplete line back to the buffer
      buffer = lines.pop();

      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const parsed = JSON.parse(line);
          if (parsed.message && parsed.message.content) {
            onChunk(parsed.message.content);
          }
          if (parsed.done) {
            return;
          }
        } catch (e) {
          console.warn("Error parsing Ollama stream line JSON:", e, line);
        }
      }
    }

    // Process remaining buffer
    if (buffer.trim()) {
      try {
        const parsed = JSON.parse(buffer);
        if (parsed.message && parsed.message.content) {
          onChunk(parsed.message.content);
        }
      } catch (e) {
        console.warn("Error parsing final Ollama stream line JSON:", e);
      }
    }

  } catch (error) {
    onError(error);
  }
}
