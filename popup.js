// ============================================================
// PRISM Popup Dashboard Logic - With Professional Icons
// ============================================================

console.log("Prism Dashboard Loaded");

const state = {
  analytics: null,
  recentEvents: [],
  currentTab: 'overview'
};

// ============================================================
// AUTHENTICATION CHECK
// ============================================================
async function checkAuth() {
  const stored = await chrome.storage.sync.get(['firebaseToken', 'userEmail', 'userName']);
  
  if (!stored.firebaseToken) {
    console.log('No authentication token, redirecting to login');
    window.location.href = 'auth.html';
    return false;
  }
  
  const userNameElement = document.getElementById('user-name');
  if (userNameElement) {
    userNameElement.innerHTML = `<i class="fas fa-user"></i> ${stored.userName || stored.userEmail}`;
  }
  
  console.log('User authenticated:', stored.userEmail);
  return true;
}

// ============================================================
// SIGN OUT
// ============================================================
async function signOut() {
  if (confirm('Are you sure you want to sign out?')) {
    await chrome.storage.sync.remove(['firebaseToken', 'userEmail', 'userName', 'userId', 'userRole', 'refreshToken', 'authProvider', 'photoUrl']);
    console.log('Signed out successfully');
    window.location.href = 'auth.html';
  }
}

// ============================================================
// TAB SWITCHING
// ============================================================
function initTabs() {
  const tabs = document.querySelectorAll('.tab');
  
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const tabName = tab.dataset.tab;
      switchTab(tabName);
    });
  });
}

function switchTab(tabName) {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelector(`[data-tab="${tabName}"]`).classList.add('active');
  
  document.querySelectorAll('.tab-content').forEach(c => c.style.display = 'none');
  document.getElementById(`${tabName}-tab`).style.display = 'block';
  
  state.currentTab = tabName;
  
  if (tabName === 'events') {
    loadEvents();
  }
}

// ============================================================
// DATA LOADING
// ============================================================
async function loadAnalytics() {
  try {
    chrome.runtime.sendMessage({ type: "GET_ANALYTICS" }, (response) => {
      if (chrome.runtime.lastError) {
        console.error("Failed to load analytics:", chrome.runtime.lastError);
        showError("overview-tab", "Failed to load analytics");
        return;
      }
      
      state.analytics = response;
      renderOverview(response);
      renderInsights(response);
      updateLastUpdated();
    });
  } catch (err) {
    console.error("Error loading analytics:", err);
    showError("overview-tab", "Error loading analytics");
  }
}

async function loadEvents() {
  try {
    chrome.runtime.sendMessage({ type: "GET_RECENT_EVENTS", limit: 50 }, (response) => {
      if (chrome.runtime.lastError) {
        console.error("Failed to load events:", chrome.runtime.lastError);
        return;
      }
      
      state.recentEvents = response;
      renderEvents(response);
    });
  } catch (err) {
    console.error("Error loading events:", err);
  }
}

// ============================================================
// OVERVIEW TAB RENDERING
// ============================================================
function renderOverview(analytics) {
  const container = document.getElementById('overview-tab');
  
  const html = `
    <!-- AI Dependency Score -->
    <div class="metric-card ${getScoreClass(100 - analytics.aiDependency.score)}">
      <h3><i class="fas fa-robot"></i> AI Dependency Score</h3>
      <div class="metric-value">${analytics.aiDependency.score}</div>
      <div class="metric-label">${analytics.aiDependency.interpretation}</div>
      
      <div class="progress-bar">
        <div class="progress-fill" style="width: ${analytics.aiDependency.score}%"></div>
      </div>
      
      <div class="breakdown">
        <div class="breakdown-item">
          <span><i class="fas fa-comment-dots"></i> Prompt Frequency</span>
          <span class="breakdown-value">${analytics.aiDependency.breakdown.promptFrequency}%</span>
        </div>
        <div class="breakdown-item">
          <span><i class="fas fa-code"></i> AI Code Ratio</span>
          <span class="breakdown-value">${analytics.aiDependency.breakdown.aiCodeRatio}%</span>
        </div>
        <div class="breakdown-item">
          <span><i class="fas fa-copy"></i> Copy Ratio</span>
          <span class="breakdown-value">${analytics.aiDependency.breakdown.copyRatio}%</span>
        </div>
        <div class="breakdown-item">
          <span><i class="fas fa-edit"></i> Edit Rate</span>
          <span class="breakdown-value">${analytics.aiDependency.breakdown.editRate}%</span>
        </div>
      </div>
    </div>
    
    <!-- Skill Stability Score -->
    <div class="metric-card ${getScoreClass(analytics.skillStability.score)}">
      <h3><i class="fas fa-chart-line"></i> Skill Stability Score</h3>
      <div class="metric-value">${analytics.skillStability.score}</div>
      <div class="metric-label">${analytics.skillStability.interpretation}</div>
      
      <div class="progress-bar">
        <div class="progress-fill" style="width: ${analytics.skillStability.score}%"></div>
      </div>
      
      <div class="breakdown">
        <div class="breakdown-item">
          <span><i class="fas fa-exclamation-triangle"></i> Struggle Rate</span>
          <span class="breakdown-value">${analytics.skillStability.breakdown.struggleRate}%</span>
        </div>
        <div class="breakdown-item">
          <span><i class="fas fa-bug"></i> Debugging Skill</span>
          <span class="breakdown-value">${analytics.skillStability.breakdown.debuggingSkill}</span>
        </div>
        <div class="breakdown-item">
          <span><i class="fas fa-arrow-trend-up"></i> Error Trend</span>
          <span class="breakdown-value">${analytics.skillStability.breakdown.errorTrend}</span>
        </div>
        <div class="breakdown-item">
          <span><i class="fas fa-times-circle"></i> Total Errors</span>
          <span class="breakdown-value">${analytics.skillStability.rawMetrics.totalErrors}</span>
        </div>
      </div>
    </div>
    
    <!-- Bloom's Taxonomy -->
    <div class="metric-card">
      <h3><i class="fas fa-layer-group"></i> Bloom's Taxonomy Level</h3>
      <div class="metric-value" style="font-size: 20px; text-transform: capitalize;">
        ${analytics.bloomsTaxonomy.level}
      </div>
      <div class="metric-label">${analytics.bloomsTaxonomy.interpretation}</div>
      
      <span class="bloom-level bloom-${analytics.bloomsTaxonomy.level}">
        ${analytics.bloomsTaxonomy.confidence}% Confidence
      </span>
      
      <div class="breakdown">
        <div class="breakdown-item">
          <span>Creating</span>
          <span class="breakdown-value">${analytics.bloomsTaxonomy.distribution.creating}%</span>
        </div>
        <div class="breakdown-item">
          <span>Evaluating</span>
          <span class="breakdown-value">${analytics.bloomsTaxonomy.distribution.evaluating}%</span>
        </div>
        <div class="breakdown-item">
          <span>Analyzing</span>
          <span class="breakdown-value">${analytics.bloomsTaxonomy.distribution.analyzing}%</span>
        </div>
        <div class="breakdown-item">
          <span>Applying</span>
          <span class="breakdown-value">${analytics.bloomsTaxonomy.distribution.applying}%</span>
        </div>
        <div class="breakdown-item">
          <span>Understanding</span>
          <span class="breakdown-value">${analytics.bloomsTaxonomy.distribution.understanding}%</span>
        </div>
        <div class="breakdown-item">
          <span>Remembering</span>
          <span class="breakdown-value">${analytics.bloomsTaxonomy.distribution.remembering}%</span>
        </div>
      </div>
    </div>
    
    <!-- Overall Level -->
    <div class="metric-card" style="border-left-color: #8b5cf6;">
      <h3><i class="fas fa-award"></i> Overall Learning Level</h3>
      <div class="metric-value" style="font-size: 24px;">
        ${analytics.summary.overallLevel}
      </div>
    </div>
  `;
  
  container.innerHTML = html;
}

function getScoreClass(score) {
  if (score >= 70) return 'score-high';
  if (score >= 40) return 'score-medium';
  return 'score-low';
}

// ============================================================
// EVENTS TAB RENDERING
// ============================================================
function renderEvents(events) {
  const container = document.getElementById('event-list');
  
  if (events.length === 0) {
    container.innerHTML = '<li class="event-item"><i class="fas fa-info-circle"></i> No events recorded yet. Start using AI tools to see activity!</li>';
    return;
  }
  
  const html = events
    .reverse()
    .slice(0, 30)
    .map(event => {
      const timeAgo = formatTimeAgo(event.timestamp);
      return `
        <li class="event-item">
          <div class="event-type">${formatEventType(event.type)}</div>
          <div class="event-time"><i class="far fa-clock"></i> ${timeAgo}</div>
          <div class="event-details">${formatEventDetails(event)}</div>
        </li>
      `;
    })
    .join('');
  
  container.innerHTML = html;
}

function formatEventType(type) {
  const icons = {
    'PROMPT_CAPTURED': '<i class="fas fa-comment-dots"></i> Prompt Sent',
    'AI_RESPONSE_CAPTURED': '<i class="fas fa-robot"></i> AI Response',
    'PASTE_CAPTURED': '<i class="fas fa-paste"></i> Code Pasted',
    'CODE_COPIED': '<i class="fas fa-copy"></i> Code Copied',
    'ERROR_DETECTED': '<i class="fas fa-exclamation-circle"></i> Error Detected',
    'STRUGGLE_SIGNAL': '<i class="fas fa-exclamation-triangle"></i> Struggle Signal',
    'SESSION_START': '<i class="fas fa-play-circle"></i> Session Started',
    'SESSION_END': '<i class="fas fa-stop-circle"></i> Session Ended'
  };
  
  return icons[type] || `<i class="fas fa-circle"></i> ${type}`;
}

function formatEventDetails(event) {
  switch (event.type) {
    case 'PROMPT_CAPTURED':
      return `${event.wordCount} words • ${event.hasCode ? 'Contains code' : 'Text only'}`;
    
    case 'AI_RESPONSE_CAPTURED':
      return `${event.codeBlockCount} code blocks • ${event.textLength} chars`;
    
    case 'PASTE_CAPTURED':
      return `${event.lines} lines • ${event.isCode ? 'Code' : 'Text'}`;
    
    case 'ERROR_DETECTED':
      return `${event.message?.substring(0, 60)}...`;
    
    case 'STRUGGLE_SIGNAL':
      return `${event.indicator.replace('_', ' ')}`;
    
    case 'SESSION_START':
      return `On ${event.site}`;
    
    default:
      return event.url ? new URL(event.url).hostname : 'Unknown';
  }
}

function formatTimeAgo(timestamp) {
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

// ============================================================
// INSIGHTS TAB RENDERING
// ============================================================
function renderInsights(analytics) {
  const container = document.getElementById('insights-tab');
  
  const insightsHTML = analytics.summary.keyInsights
    .map(insight => `<div class="insight-box"><i class="fas fa-lightbulb"></i> ${insight}</div>`)
    .join('');
  
  const recommendationsHTML = analytics.summary.recommendations
    .map(rec => `<div class="recommendation"><i class="fas fa-check-circle"></i> ${rec}</div>`)
    .join('');
  
  const html = `
    <h3 style="margin-bottom: 15px; font-size: 16px;"><i class="fas fa-brain"></i> Key Insights</h3>
    ${insightsHTML || '<p style="color: #888; font-size: 13px;"><i class="fas fa-info-circle"></i> Not enough data yet. Keep using AI tools!</p>'}
    
    <h3 style="margin: 20px 0 15px; font-size: 16px;"><i class="fas fa-tasks"></i> Recommendations</h3>
    ${recommendationsHTML || '<p style="color: #888; font-size: 13px;"><i class="fas fa-info-circle"></i> No recommendations at this time.</p>'}
    
    <h3 style="margin: 20px 0 15px; font-size: 16px;"><i class="fas fa-comments"></i> Prompt Behavior</h3>
    <div class="metric-card">
      <div class="breakdown-item">
        <span><i class="fas fa-text-width"></i> Average Prompt Length</span>
        <span class="breakdown-value">${analytics.promptBehavior.avgLength} chars</span>
      </div>
      <div class="breakdown-item">
        <span><i class="fas fa-font"></i> Average Word Count</span>
        <span class="breakdown-value">${analytics.promptBehavior.avgWordCount} words</span>
      </div>
      <div class="breakdown-item">
        <span><i class="fas fa-redo"></i> Repetition Rate</span>
        <span class="breakdown-value">${analytics.promptBehavior.repetitionRate}%</span>
      </div>
      <div class="breakdown-item">
        <span><i class="fas fa-wrench"></i> Refinement Rate</span>
        <span class="breakdown-value">${analytics.promptBehavior.refinementRate}%</span>
      </div>
      <div class="breakdown-item">
        <span><i class="fas fa-star"></i> Clarity Score</span>
        <span class="breakdown-value">${analytics.promptBehavior.clarityScore}/100</span>
      </div>
    </div>
    
    <p style="margin-top: 15px; font-size: 12px; color: #666; line-height: 1.6;">
      ${analytics.promptBehavior.interpretation}
    </p>
  `;
  
  container.innerHTML = html;
}

// ============================================================
// UTILITY FUNCTIONS
// ============================================================
function showError(containerId, message) {
  const container = document.getElementById(containerId);
  container.innerHTML = `
    <div style="text-align: center; padding: 40px; color: #ef4444;">
      <p style="font-size: 14px; font-weight: 600;"><i class="fas fa-exclamation-triangle"></i> ${message}</p>
      <p style="font-size: 12px; margin-top: 10px; color: #888;">Please try again later</p>
    </div>
  `;
}

function updateLastUpdated() {
  const now = new Date();
  const timeString = now.toLocaleTimeString('en-US', { 
    hour: '2-digit', 
    minute: '2-digit' 
  });
  document.getElementById('last-updated').textContent = timeString;
}

// ============================================================
// INITIALIZATION
// ============================================================
document.addEventListener('DOMContentLoaded', async () => {
  console.log("Initializing Prism Dashboard");
  
  const isAuthenticated = await checkAuth();
  if (!isAuthenticated) {
    return;
  }
  
  const signOutBtn = document.getElementById('signout-btn');
  if (signOutBtn) {
    signOutBtn.addEventListener('click', signOut);
  }
  
  initTabs();
  loadAnalytics();
  
  setInterval(() => {
    if (state.currentTab === 'overview' || state.currentTab === 'insights') {
      loadAnalytics();
    } else if (state.currentTab === 'events') {
      loadEvents();
    }
  }, 30000);
});