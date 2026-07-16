// Finova — Trust Score Engine Module

import { trustRules } from '../data/trustRules.js';

/**
 * Computes the trust score and history for a session based on its events
 * @param {Array} sessionEvents - List of events in the session
 * @param {Object} [customRules] - Optional custom rules to override defaults
 * @returns {Object} { score, history: [{step, action, scoreBefore, scoreAfter, reason}], decision }
 */
export function computeTrustScore(sessionEvents, customRules = null) {
  const rules = customRules || trustRules;
  const baseline = rules.defaultBaseline;
  
  let score = baseline;
  let riskyActionCount = 0;
  
  const history = [
    {
      step: 0,
      action: "Start",
      scoreBefore: baseline,
      scoreAfter: baseline,
      reason: "baseline trusted session"
    }
  ];
  
  // Sort events by timestamp if available to ensure correct calculation order
  const sortedEvents = [...sessionEvents].sort((a, b) => {
    return new Date(a.timestamp || 0) - new Date(b.timestamp || 0);
  });
  
  sortedEvents.forEach((event, idx) => {
    const action = event.type;
    const scoreBefore = score;
    let scoreAfter = score;
    let reason = "";
    
    // Check event types
    if (action === "new_device_login" || action === "password_reset" || action === "add_beneficiary") {
      const config = rules.events[action];
      const delta = config ? config.baseDelta : -10;
      scoreAfter = Math.max(0, scoreBefore + delta);
      riskyActionCount++;
      reason = event.deltaReason || (config ? config.reason : `Suspicious activity: ${action}`);
      score = scoreAfter;
    } else if (action === "login") {
      const config = rules.events[action];
      const delta = config ? config.baseDelta : 0;
      scoreAfter = Math.min(100, Math.max(0, scoreBefore + delta));
      reason = event.deltaReason || (config ? config.reason : "Session logged in.");
      score = scoreAfter;
    } else if (action === "transaction") {
      const config = rules.events.transaction;
      const amount = event.metadata?.amount || 0;
      
      if (amount >= config.largeThreshold) {
        // Context-aware scoring: large transaction delta depends on prior risky actions count
        const countKey = Math.min(riskyActionCount, 3);
        const delta = config.largeContextualDeltas[countKey] !== undefined 
          ? config.largeContextualDeltas[countKey] 
          : -15;
          
        scoreAfter = Math.max(0, scoreBefore + delta);
        
        if (event.deltaReason) {
          reason = event.deltaReason;
        } else if (riskyActionCount >= 3) {
          reason = config.reasons.largeRisky;
        } else if (riskyActionCount === 0) {
          reason = config.reasons.largeClean;
        } else {
          reason = `Large transfer of ₹${amount.toLocaleString('en-IN')} attempted. Evaluated as elevated risk due to ${riskyActionCount} prior warning sign(s) in this session.`;
        }
        score = scoreAfter;
      } else {
        const delta = config.routineDelta;
        scoreAfter = Math.max(0, scoreBefore + delta);
        reason = event.deltaReason || config.reasons.routine;
        score = scoreAfter;
      }
    } else {
      // Fallback for custom or unrecognized events
      const delta = event.delta || 0;
      scoreAfter = Math.min(100, Math.max(0, scoreBefore + delta));
      reason = event.deltaReason || `Custom event: ${action}`;
      score = scoreAfter;
    }
    
    history.push({
      step: history.length,
      action: formatActionName(action, event.metadata),
      scoreBefore,
      scoreAfter,
      reason
    });
  });
  
  // Make decision based on thresholds
  let decision = "APPROVE";
  if (score < rules.thresholds.approve) {
    decision = "CHALLENGE";
  }
  if (score < rules.thresholds.block) {
    decision = "BLOCK";
  }
  
  return {
    score,
    history,
    decision,
    riskyActionCount
  };
}

/**
 * Format a technical action type to a human readable label
 */
function formatActionName(type, metadata) {
  switch (type) {
    case "login":
      return "Login";
    case "new_device_login":
      return "Login from new/unrecognized device";
    case "password_reset":
      return "Password reset";
    case "add_beneficiary":
      return "New beneficiary added";
    case "transaction":
      if (metadata && metadata.amount) {
        return `Transaction attempted (₹${metadata.amount.toLocaleString('en-IN')})`;
      }
      return "Transaction attempted";
    default:
      return type.replace(/_/g, ' ');
  }
}

/**
 * Generates a narrative analysis explain-why string for a customer session
 * @param {Object} scoreResult - Output from computeTrustScore()
 * @param {string} customerName - Name of the customer
 * @returns {string} Natural language explanation of the decision
 */
export function generateNarrativeExplanation(scoreResult, customerName = "Rahul") {
  const { score, history, decision } = scoreResult;
  
  // Find indicators
  const hasNewDevice = history.some(h => h.action.includes("new/unrecognized device"));
  const hasPasswordReset = history.some(h => h.action.includes("Password reset"));
  const hasNewBeneficiary = history.some(h => h.action.includes("beneficiary added"));
  const txnStep = history.find(h => h.action.includes("Transaction"));
  const txnAmountStr = txnStep ? txnStep.action.match(/₹[\d,]+/)?.[0] || "funds" : "funds";
  
  let explanation = `The security analysis for ${customerName} indicates a `;
  
  if (decision === "APPROVE") {
    explanation += `low-risk, highly trusted session (Trust Score: ${score}/100). `;
    if (txnStep) {
      explanation += `A routine transaction of ${txnAmountStr} was initiated. Since the session was conducted from a verified device and location with no password changes or payee creations, the transaction was auto-approved immediately.`;
    } else {
      explanation += `All activities match the normal login and payment behavior pattern established for this customer.`;
    }
  } else if (decision === "CHALLENGE") {
    explanation += `moderately suspicious session pattern (Trust Score: ${score}/100). `;
    const reasons = [];
    if (hasNewDevice) reasons.push("a login from an unrecognized device");
    if (hasPasswordReset) reasons.push("a recent password reset");
    if (hasNewBeneficiary) reasons.push("adding a new payee");
    
    explanation += `This is primarily due to ${reasons.join(", or ")}. While none of these activities alone confirm fraud, their combination inside a short timeframe warrants verification. As a precaution, we have triggered step-up authentication (Face ID or OTP check) before allowing any transactions to proceed.`;
  } else { // BLOCK
    explanation += `critical risk level (Trust Score: ${score}/100), triggering an automatic block. `;
    
    const narrativeSteps = [];
    if (hasNewDevice) narrativeSteps.push(`first logging in from an unrecognized device never seen before for ${customerName}`);
    if (hasPasswordReset) narrativeSteps.push("performing a critical password reset shortly after");
    if (hasNewBeneficiary) narrativeSteps.push("adding a new transfer payee");
    
    explanation += `The customer session exhibited an escalating attack profile, `;
    if (narrativeSteps.length > 0) {
      explanation += `${narrativeSteps.join(", then ")}, and finally `;
    }
    explanation += `attempting a large transfer of ${txnAmountStr}. `;
    
    explanation += `This represents a classic Account Takeover (ATO) pattern, where a fraudster resets credentials and sets up a beneficiary to quickly drain the account. Because these high-risk indicators stacked rapidly within a single session, the system has blocked the transfer to prevent asset loss and created a high-priority incident for analyst review.`;
  }
  
  return explanation;
}
