// Finova — SIEM Dashboard Application Bootstrapper

import { initMockData, startSimulationLoop, onAlertAdded, onSessionUpdated, sessions, updateSessionScore } from './mockData.js';
import { initUI, updateSessionDropdowns, renderActiveView, renderAlertsFeed, currentSessionId, setSelectedSessionId } from './ui.js';

document.addEventListener('DOMContentLoaded', () => {
  // 1. Initialise the mock data layer
  initMockData();
  
  // 2. Initialise the UI selectors and binding event listeners
  initUI();
  
  // 3. Register callbacks for real-time data events
  onSessionUpdated((session) => {
    // Re-render the active view if it is affected by this session update
    renderActiveView();
  });
  
  onAlertAdded((alert) => {
    // Redraw the alerts feed in the sidebar
    renderAlertsFeed();
  });
  
  // 4. Bind the Top Header "Simulate Attack" action button
  const topAttackBtn = document.getElementById('quick-attack-btn');
  topAttackBtn.addEventListener('click', () => {
    // Trigger attack on the current selected session
    const dropdown = document.getElementById('global-session-select');
    const sessionId = dropdown.value;
    
    import('./mockData.js').then(m => {
      m.triggerAttackSimulation(sessionId);
    });
  });

  // 5. Bind the "Add Mock Session" action button in Overview tab
  const addSessionBtn = document.getElementById('add-normal-session-btn');
  addSessionBtn.addEventListener('click', () => {
    const nextNum = sessions.length + 801;
    const names = ["Rajesh Kumar", "Pooja Mehta", "Karan Johar", "Vikram Singh", "Nisha Patel"];
    const locations = ["Chennai, India", "Bangalore, India", "Kolkata, India", "Pune, India", "Delhi, India"];
    const devices = ["MacBook Pro, macOS 14", "iPhone 14, iOS 16", "Windows 11, Chrome 123", "Google Pixel 8, Android 14"];
    
    const newSession = {
      id: `SES-${nextNum}`,
      customerName: names[Math.floor(Math.random() * names.length)],
      accountNo: String(Math.floor(1000000000 + Math.random() * 9000000000)),
      location: locations[Math.floor(Math.random() * locations.length)],
      device: devices[Math.floor(Math.random() * devices.length)],
      ipAddress: `192.168.1.${Math.floor(10 + Math.random() * 200)}`,
      events: [
        { 
          type: "login", 
          timestamp: new Date().toISOString(), 
          deltaReason: "Session initialized from a known device and location." 
        }
      ],
      isAttacked: false,
      attackStep: 0
    };
    
    sessions.push(newSession);
    updateSessionScore(newSession);
    updateSessionDropdowns();
    renderActiveView();
  });
  
  // 6. Draw first view rendering
  updateSessionDropdowns();
  renderActiveView();
  renderAlertsFeed();
  
  // 7. Start real-time activity loop simulation (tick every 4 seconds)
  startSimulationLoop();
});
