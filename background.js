// ============================================================
// PRISM Background Service Worker
// Analytics Engine + Event Logger + Storage Manager
// FIXED FOR MANIFEST V3 - NO IMPORTS
// ============================================================

console.log("🟢 Prism Background Service Worker Started");

// ============================================================
// FIREBASE CONFIGURATION (Inline - no imports needed)
// ============================================================
const FIREBASE_CONFIG = {
  // TODO: Replace with YOUR Firebase config
projectId: "prism-extension-7acb4",
  functionsBaseUrl: "https://us-central1-prism-extension-7acb4.cloudfunctions.net"
};

// ============================================================
// STORAGE MANAGER
// ============================================================
const StorageManager = {
  // In-memory cache for fast access
  cache: {
    events: [],
    sessions: {},
    analytics: {},
    userProfile: {}
  },
  
  maxEventsInMemory: 1000,
  
  async init() {
    try {
      // Load from chrome.storage.local on startup
      const stored = await chrome.storage.local.get(['events', 'sessions', 'analytics', 'userProfile']);
      
      this.cache.events = stored.events || [];
      this.cache.sessions = stored.sessions || {};
      this.cache.analytics = stored.analytics || {};
      this.cache.userProfile = stored.userProfile || this.createDefaultProfile();
      
      console.log("📦 Storage initialized:", {
        events: this.cache.events.length,
        sessions: Object.keys(this.cache.sessions).length
      });
    } catch (error) {
      console.error("❌ Storage init error:", error);
    }
  },
  
  createDefaultProfile() {
    return {
      userId: `user_${Date.now()}`,
      createdAt: Date.now(),
      totalSessions: 0,
      totalPrompts: 0,
      totalPastes: 0,
      totalErrors: 0
    };
  },
  
  async addEvent(event) {
    event.id = `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    this.cache.events.push(event);
    
    // Trim old events if exceeding limit
    if (this.cache.events.length > this.maxEventsInMemory) {
      this.cache.events = this.cache.events.slice(-this.maxEventsInMemory);
    }
    
    // Persist to chrome.storage (debounced in production)
    await this.persist();
    
    return event;
  },
  
  async updateSession(sessionId, data) {
    if (!this.cache.sessions[sessionId]) {
      this.cache.sessions[sessionId] = { id: sessionId, events: [] };
    }
    
    Object.assign(this.cache.sessions[sessionId], data);
    await this.persist();
  },
  
  async updateAnalytics(analytics) {
    this.cache.analytics = { ...this.cache.analytics, ...analytics };
    this.cache.analytics.lastUpdated = Date.now();
    await this.persist();
  },
  
  async persist() {
    try {
      // Persist to chrome.storage.local
      await chrome.storage.local.set({
        events: this.cache.events,
        sessions: this.cache.sessions,
        analytics: this.cache.analytics,
        userProfile: this.cache.userProfile
      });
    } catch (error) {
      console.error("❌ Persist error:", error);
    }
  },
  
  getRecentEvents(limit = 50) {
    return this.cache.events.slice(-limit);
  },
  
  getEventsByType(type, limit = 100) {
    return this.cache.events
      .filter(e => e.type === type)
      .slice(-limit);
  },
  
  getEventsInTimeRange(startTime, endTime) {
    return this.cache.events.filter(e => 
      e.timestamp >= startTime && e.timestamp <= endTime
    );
  },
  
  async clearOldData(daysToKeep = 30) {
    const cutoff = Date.now() - (daysToKeep * 24 * 60 * 60 * 1000);
    this.cache.events = this.cache.events.filter(e => e.timestamp > cutoff);
    await this.persist();
  }
};

// ============================================================
// ANALYTICS ENGINE
// ============================================================
const AnalyticsEngine = {
  
  // AI DEPENDENCY SCORE
  calculateAIDependencyScore() {
    const recentEvents = StorageManager.getEventsInTimeRange(
      Date.now() - (7 * 24 * 60 * 60 * 1000),
      Date.now()
    );
    
    const prompts = recentEvents.filter(e => e.type === "PROMPT_CAPTURED");
    const aiResponses = recentEvents.filter(e => e.type === "AI_RESPONSE_CAPTURED");
    const pastes = recentEvents.filter(e => e.type === "PASTE_CAPTURED");
    const copies = recentEvents.filter(e => e.type === "CODE_COPIED");
    
    const totalPrompts = prompts.length;
    const totalAICodeGenerated = aiResponses.reduce((sum, r) => sum + (r.totalCodeLength || 0), 0);
    const totalCodePasted = pastes.filter(p => p.isCode).reduce((sum, p) => sum + p.length, 0);
    const totalCodeCopied = copies.filter(c => c.isCode).reduce((sum, c) => sum + c.length, 0);
    
    const promptFrequency = Math.min(totalPrompts / 50, 1) * 100;
    const aiCodeRatio = totalAICodeGenerated / Math.max(totalAICodeGenerated + totalCodePasted, 1);
    const copyRatio = totalCodeCopied / Math.max(totalCodeCopied + 1000, 1);
    
    const editBehavior = this.calculateEditBehavior(recentEvents);
    
    const dependencyScore = (
      promptFrequency * 0.3 +
      aiCodeRatio * 100 * 0.4 +
      copyRatio * 100 * 0.2 +
      (100 - editBehavior.editRate) * 0.1
    );
    
    return {
      score: Math.round(dependencyScore),
      breakdown: {
        promptFrequency: Math.round(promptFrequency),
        aiCodeRatio: Math.round(aiCodeRatio * 100),
        copyRatio: Math.round(copyRatio * 100),
        editRate: editBehavior.editRate
      },
      interpretation: this.interpretDependencyScore(dependencyScore),
      rawMetrics: {
        totalPrompts,
        totalAICodeGenerated,
        totalCodePasted,
        totalCodeCopied
      }
    };
  },
  
  calculateEditBehavior(events) {
    const pastes = events.filter(e => e.type === "PASTE_CAPTURED" && e.isCode);
    const struggles = events.filter(e => e.type === "STRUGGLE_SIGNAL");
    
    let editsDetected = 0;
    
    pastes.forEach(paste => {
      const followingStruggles = struggles.filter(s => 
        s.timestamp > paste.timestamp && 
        s.timestamp < paste.timestamp + 60000
      );
      
      if (followingStruggles.length > 0) editsDetected++;
    });
    
    const editRate = pastes.length > 0 ? (editsDetected / pastes.length) * 100 : 50;
    
    return {
      editRate: Math.round(editRate),
      editsDetected,
      totalPastes: pastes.length
    };
  },
  
  interpretDependencyScore(score) {
    if (score >= 80) return "Very High - Student heavily relies on AI for most code";
    if (score >= 60) return "High - Significant AI usage, limited original work";
    if (score >= 40) return "Moderate - Balanced AI assistance with own work";
    if (score >= 20) return "Low - Minimal AI dependency, mostly self-directed";
    return "Very Low - Highly independent learner";
  },
  
  // SKILL STABILITY SCORE
  calculateSkillStabilityScore() {
    const recentEvents = StorageManager.getEventsInTimeRange(
      Date.now() - (7 * 24 * 60 * 60 * 1000),
      Date.now()
    );
    
    const errors = recentEvents.filter(e => 
      e.type === "ERROR_DETECTED" || e.type === "CONSOLE_ERROR"
    );
    
    const struggles = recentEvents.filter(e => e.type === "STRUGGLE_SIGNAL");
    const prompts = recentEvents.filter(e => e.type === "PROMPT_CAPTURED");
    
    const errorTrend = this.calculateTrend(errors);
    const struggleRate = struggles.length / Math.max(prompts.length, 1);
    const debuggingSkill = this.calculateDebuggingSkill(errors, prompts);
    const errorPatterns = this.analyzeErrorPatterns(errors);
    
    const stabilityScore = (
      (100 - Math.min(struggleRate * 200, 100)) * 0.3 +
      debuggingSkill * 0.4 +
      (100 - errorPatterns.repetitiveErrorRate) * 0.2 +
      (errorTrend.improving ? 80 : 50) * 0.1
    );
    
    return {
      score: Math.round(stabilityScore),
      breakdown: {
        struggleRate: Math.round(struggleRate * 100),
        debuggingSkill: Math.round(debuggingSkill),
        errorTrend: errorTrend.improving ? "Improving" : "Stable/Worsening",
        repetitiveErrors: errorPatterns.repetitiveErrorRate
      },
      interpretation: this.interpretStabilityScore(stabilityScore),
      rawMetrics: {
        totalErrors: errors.length,
        totalStruggles: struggles.length,
        errorTypes: errorPatterns.types
      }
    };
  },
  
  calculateTrend(events) {
    if (events.length < 10) return { improving: false, slope: 0 };
    
    const midpoint = Math.floor(events.length / 2);
    const firstHalf = events.slice(0, midpoint).length;
    const secondHalf = events.slice(midpoint).length;
    
    return {
      improving: secondHalf < firstHalf,
      slope: firstHalf - secondHalf
    };
  },
  
  calculateDebuggingSkill(errors, prompts) {
    let debugAttempts = 0;
    
    errors.forEach(error => {
      const followingPrompts = prompts.filter(p => 
        p.timestamp > error.timestamp &&
        p.timestamp < error.timestamp + 300000 &&
        p.contextClues?.isDebugging
      );
      
      if (followingPrompts.length > 0) debugAttempts++;
    });
    
    const debugSkill = errors.length > 0 ? (debugAttempts / errors.length) * 100 : 75;
    return Math.round(debugSkill);
  },
  
  analyzeErrorPatterns(errors) {
    const errorMessages = errors.map(e => e.message || e.reason || "");
    const uniqueErrors = new Set(errorMessages);
    
    const repetitiveErrorRate = errorMessages.length > 0 
      ? ((errorMessages.length - uniqueErrors.size) / errorMessages.length) * 100 
      : 0;
    
    return {
      repetitiveErrorRate: Math.round(repetitiveErrorRate),
      types: uniqueErrors.size
    };
  },
  
  interpretStabilityScore(score) {
    if (score >= 80) return "Excellent - Strong, stable coding skills";
    if (score >= 60) return "Good - Competent with occasional struggles";
    if (score >= 40) return "Developing - Frequent struggles, improving";
    if (score >= 20) return "Weak - High struggle rate, needs support";
    return "Very Weak - Significant difficulties detected";
  },
  
  // BLOOM'S TAXONOMY
  estimateBloomsTaxonomy() {
    const recentPrompts = StorageManager.getEventsByType("PROMPT_CAPTURED", 100);
    
    if (recentPrompts.length === 0) {
      return { level: "Unknown", confidence: 0, distribution: {} };
    }
    
    const classifications = recentPrompts.map(p => this.classifyPromptBloom(p.prompt));
    
    const distribution = {
      remembering: 0,
      understanding: 0,
      applying: 0,
      analyzing: 0,
      evaluating: 0,
      creating: 0
    };
    
    classifications.forEach(c => {
      if (distribution.hasOwnProperty(c.level)) {
        distribution[c.level]++;
      }
    });
    
    const total = classifications.length;
    const percentages = {};
    Object.keys(distribution).forEach(level => {
      percentages[level] = Math.round((distribution[level] / total) * 100);
    });
    
    const dominantLevel = Object.keys(distribution).reduce((a, b) => 
      distribution[a] > distribution[b] ? a : b
    );
    
    return {
      level: dominantLevel,
      confidence: percentages[dominantLevel],
      distribution: percentages,
      interpretation: this.interpretBloomsLevel(dominantLevel),
      samplePrompts: []
    };
  },
  
  classifyPromptBloom(prompt) {
    const lower = prompt.toLowerCase();
    
    const patterns = {
      remembering: /what is|define|list|name|identify|recall/,
      understanding: /explain|describe|summarize|interpret|compare|why|how does/,
      applying: /use|apply|implement|solve|demonstrate|execute|run|calculate/,
      analyzing: /analyze|examine|investigate|compare.*contrast|differentiate|debug/,
      evaluating: /evaluate|assess|critique|judge|justify|argue|defend/,
      creating: /create|design|develop|generate|build|construct|invent|compose/
    };
    
    for (const [level, pattern] of Object.entries(patterns)) {
      if (pattern.test(lower)) {
        return { level, confidence: 70 };
      }
    }
    
    if (/```|function|class|def |import/.test(prompt)) {
      return { level: "applying", confidence: 50 };
    }
    
    return { level: "understanding", confidence: 30 };
  },
  
  interpretBloomsLevel(level) {
    const interpretations = {
      remembering: "Basic recall - Student focusing on memorization",
      understanding: "Comprehension - Student seeking explanations",
      applying: "Application - Student implementing solutions",
      analyzing: "Analysis - Student debugging and investigating",
      evaluating: "Evaluation - Student critiquing and comparing",
      creating: "Creation - Student designing original solutions"
    };
    
    return interpretations[level] || "Unknown learning level";
  },
  
  // PROMPT BEHAVIOR
  analyzePromptBehavior() {
    const prompts = StorageManager.getEventsByType("PROMPT_CAPTURED", 200);
    
    if (prompts.length === 0) {
      return { quality: "No data", patterns: {} };
    }
    
    const avgLength = prompts.reduce((sum, p) => sum + (p.length || 0), 0) / prompts.length;
    const avgWordCount = prompts.reduce((sum, p) => sum + (p.wordCount || 0), 0) / prompts.length;
    
    const promptTexts = prompts.map(p => (p.prompt || "").toLowerCase());
    const uniquePrompts = new Set(promptTexts);
    const repetitionRate = ((promptTexts.length - uniquePrompts.size) / promptTexts.length) * 100;
    
    const clarityScore = this.calculateClarityScore(prompts);
    
    return {
      avgLength: Math.round(avgLength),
      avgWordCount: Math.round(avgWordCount),
      repetitionRate: Math.round(repetitionRate),
      refinementRate: 0,
      clarityScore: Math.round(clarityScore),
      patterns: {
        hasQuestions: prompts.filter(p => p.hasQuestion).length,
        hasCode: prompts.filter(p => p.hasCode).length,
        isDebugging: prompts.filter(p => p.contextClues?.isDebugging).length
      },
      interpretation: this.interpretPromptQuality(clarityScore, repetitionRate)
    };
  },
  
  calculateClarityScore(prompts) {
    let claritySum = 0;
    
    prompts.forEach(p => {
      let score = 50;
      
      if ((p.length || 0) > 200) score += 20;
      else if ((p.length || 0) < 50) score -= 20;
      
      if (p.hasQuestion) score += 10;
      if (p.hasCode) score += 10;
      if (p.contextClues?.hasContext) score += 10;
      
      claritySum += Math.max(0, Math.min(100, score));
    });
    
    return claritySum / prompts.length;
  },
  
  interpretPromptQuality(clarity, repetition) {
    if (clarity >= 70 && repetition < 20) {
      return "Excellent - Clear, varied prompts showing strong problem-solving";
    } else if (clarity >= 50 && repetition < 40) {
      return "Good - Adequate prompt quality with room for improvement";
    } else if (repetition > 50) {
      return "Poor - High repetition suggests unclear communication";
    } else {
      return "Fair - Prompts lack clarity and detail";
    }
  },
  
  // FULL REPORT
  generateFullReport() {
    const report = {
      generatedAt: Date.now(),
      generatedAtReadable: new Date().toISOString(),
      
      aiDependency: this.calculateAIDependencyScore(),
      skillStability: this.calculateSkillStabilityScore(),
      bloomsTaxonomy: this.estimateBloomsTaxonomy(),
      promptBehavior: this.analyzePromptBehavior(),
      
      summary: {}
    };
    
    const scores = [
      100 - report.aiDependency.score,
      report.skillStability.score,
      report.bloomsTaxonomy.confidence
    ];
    
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
    
    let overallLevel = "Novice";
    if (avg >= 75) overallLevel = "Advanced";
    else if (avg >= 50) overallLevel = "Intermediate";
    else if (avg >= 25) overallLevel = "Beginner";
    
    report.summary = {
      overallLevel,
      keyInsights: [],
      recommendations: []
    };
    
    return report;
  }
};

// ============================================================
// FIREBASE BACKEND SYNC
// ============================================================
const BackendSync = {
  endpoint: `${FIREBASE_CONFIG.functionsBaseUrl}/sync`,
  enabled: true,
  
  async sync() {
    if (!this.enabled) {
      console.log("🔌 Backend sync disabled");
      return;
    }
    
    const authToken = await this.getAuthToken();
    if (!authToken) {
      console.log("⚠️ No auth token, skipping sync");
      return;
    }
    
    const data = {
      events: StorageManager.getRecentEvents(100),
      analytics: StorageManager.cache.analytics,
      timestamp: Date.now()
    };
    
    try {
      const response = await fetch(this.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${authToken}`
        },
        body: JSON.stringify(data)
      });
      
      const result = await response.json();
      
      if (response.ok && result.success) {
        console.log("✅ Firebase sync successful:", result.synced);
      } else {
        console.error("❌ Firebase sync failed:", result.error);
      }
    } catch (err) {
      console.error("❌ Firebase sync error:", err);
    }
  },
  
  async getAuthToken() {
    try {
      const stored = await chrome.storage.sync.get('firebaseToken');
      return stored.firebaseToken || null;
    } catch (error) {
      console.error("❌ Error getting auth token:", error);
      return null;
    }
  }
};

// Periodic sync (every 5 minutes)
setInterval(() => {
  if (BackendSync.enabled) {
    BackendSync.sync();
  }
}, 5 * 60 * 1000);

// ============================================================
// MESSAGE HANDLER
// ============================================================
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log("📨 Message received:", message.type);
  
  // Handle async operations properly
  (async () => {
    try {
      // Store event
      await StorageManager.addEvent(message);
      
      // Update analytics on key events
      const analyticsEvents = ["PROMPT_CAPTURED", "AI_RESPONSE_CAPTURED", "ERROR_DETECTED"];
      if (analyticsEvents.includes(message.type)) {
        updateAnalytics();
      }
      
      // Handle specific messages
      switch (message.type) {
        case "GET_ANALYTICS":
          sendResponse(AnalyticsEngine.generateFullReport());
          break;
          
        case "GET_RECENT_EVENTS":
          sendResponse(StorageManager.getRecentEvents(message.limit || 50));
          break;
          
        case "CLEAR_DATA":
          await StorageManager.clearOldData();
          sendResponse({ success: true });
          break;
          
        default:
          sendResponse({ received: true });
      }
    } catch (error) {
      console.error("❌ Message handler error:", error);
      sendResponse({ error: error.message });
    }
  })();
  
  return true; // Keep channel open for async response
});

// ============================================================
// ANALYTICS UPDATE (Debounced)
// ============================================================
let analyticsUpdateTimeout;
function updateAnalytics() {
  clearTimeout(analyticsUpdateTimeout);
  analyticsUpdateTimeout = setTimeout(async () => {
    try {
      const analytics = AnalyticsEngine.generateFullReport();
      await StorageManager.updateAnalytics(analytics);
      console.log("📊 Analytics updated");
    } catch (error) {
      console.error("❌ Analytics update error:", error);
    }
  }, 5000);
}

// ============================================================
// INITIALIZATION
// ============================================================
chrome.runtime.onInstalled.addListener(() => {
  console.log("🟢 Prism Extension Installed");
  StorageManager.init();
});

// Initialize on startup
StorageManager.init();