# Finova — Trust Score Engine SIEM Dashboard

Finova is a premium real-time Security Information and Event Management (SIEM) dashboard designed for banking Security Operations Centers (SOC) and bank analysts to monitor customer sessions, tune real-time risk scoring, and investigate security threats.

This dashboard features a local AI assistant powered by **Ollama** that has full administrative access to live session data, scoring parameters, open incidents, and transaction histories, enabling analysts to run deep forensic queries locally.

---

## Technical Stack & Architecture

- **Frontend**: Pure Vanilla JS, Semantic HTML5, and Modern CSS Grid/Flexbox with vibrant dark-themed glassmorphism elements.
- **Scoring Engine**: Evaluates session behavior (device change, location, IP, activity sequence) against active customizable risk parameters to compute a real-time **Trust Score** (0-100).
- **Local AI Integration**: Connects to a local **Ollama** instance via standard browser streams. The system prompt incorporates full contextual states including all transaction data, user sessions, active scoring rules, and alerts feed.

---

## Key Features

### 1. Security Overview (Dashboard)
- **Live Metrics**: Monitor Monitored Sessions, Blocked Rate, Open Security Incidents, and average System Trust Score.
- **Active Alerts**: Real-time alerts feed detailing anomalies (e.g. rapid location drift, unauthorized device access, OTP step-up failures).
- **Telemetry Charts**: Interactive visualization of score timelines and active risk levels.

### 2. Custom Risk Engine Tuner
- **Baseline Scoring**: Configure the default starting trust score for fresh sessions.
- **Penalty Calibration**: Adjust score deductions for actions like unrecognized device login, password changes, or adding a new beneficiary.
- **Contextual Decays**: Customize penalties based on the density of events or prior anomalous actions.
- **Action Thresholds**: Dynamically adjust thresholds for **Approve**, **Challenge (MFA)**, and **Block**.

### 3. SOC Analyst Copilot (Ollama LLM)
- Built **exclusively for internal bank employees and analysts** (clients do not see or use the copilot).
- **Full Transaction Visibility**: The LLM system context contains all recorded transactions across the system (IDs, amounts, session parameters, IP, locations).
- **Streaming Responses**: Real-time token-by-token generation.
- **Safe Fallback**: Automatically degrades to a fast rules-based local mock copilot if Ollama is disabled or offline.

### 4. SOC Admin View
- **Configuration Panel**: Test host URL connections, scan for downloaded local models, and select active models.
- **Live Toggle**: Enable/disable Ollama LLM execution on the fly.
- **Status Dot**: Dynamic feedback (🟢 Connected / 🔴 Error / ⚫ Disconnected).

---

## How to Set Up & Run Ollama (Local AI)

To power the analyst copilot with local LLMs, perform the following steps:

### Step 1: Install Ollama
Download and run the installer for your OS from [ollama.ai](https://ollama.ai).

### Step 2: Launch Ollama with CORS Enabled
The browser requires cross-origin permissions to query the local API server directly. 

**On Windows (Command Prompt):**
```cmd
set OLLAMA_ORIGINS=*
ollama serve
```

**On macOS/Linux:**
```bash
OLLAMA_ORIGINS="*" ollama serve
```

### Step 3: Download a Model
Download a standard lightweight model (e.g., Llama 3/3.1/3.2, Mistral, or Gemma2):
```bash
ollama pull llama3.2
```

### Step 4: Configure and Activate in the Dashboard
1. Open the dashboard (e.g., via Python HTTP server on [http://localhost:8000](http://localhost:8000)).
2. Navigate to the **SOC Admin** tab in the sidebar menu.
3. Verify the **Ollama API Host** (defaults to `http://localhost:11434`).
4. Click **Test & Refresh Models**.
5. Select `llama3.2` (or your pulled model) from the **Active LLM Model** dropdown.
6. Toggle **Enable Ollama Copilot** ON.

---

## Example Analyst Prompts

Because the copilot is designed for security professionals and has full visibility into transaction tables, you can ask questions like:
- *"List recent transactions by Rahul Verma and analyze their risk profile."*
- *"Identify any transaction that exceeded the large transaction threshold."*
- *"Why was session SES-802 flagged and eventually blocked? Detail the timeline."*
- *"Give me a summary of all critical alerts in the feed."*
- *"Suggest rule tuner edits based on the high number of password reset penalties."*

---

## Directory Structure

```
├── index.html          # Main HTML structure with modular tab viewports
├── styles.css          # Glassmorphism theme, layouts, alerts, and components
├── js/
│   ├── ui.js           # UI controller, event bindings, tab switching, and streaming
│   ├── ollama.js       # Connection checks, model fetching, and system prompt builder
│   ├── mockData.js     # State management, default alert feeds, session timelines
│   ├── data/
│   │   └── trustRules.js   # Score engine parameters structure
│   └── lib/
│       └── trustScore.js   # Scoring algorithms and narrative report generator
```
