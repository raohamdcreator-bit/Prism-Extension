// ============================================================
// PRISM Content Script - Enhanced Monitoring
// Tracks: prompts, AI responses, typing, pasting, errors, struggle signals
// ============================================================

console.log("🔵 Prism Enhanced Content Script Loaded");

// ============================================================
// CONFIGURATION & STATE
// ============================================================
const CONFIG = {
  TYPING_PAUSE_THRESHOLD: 2000, // ms of inactivity = end of typing session
  STRUGGLE_INDICATORS: {
    rapidBackspace: 5, // backspaces in 3 seconds
    longPause: 10000, // 10s pause while typing
    errorThreshold: 3 // errors in 5 minutes
  },
  AI_RESPONSE_DELAY: 1000, // wait for AI response to render
  CODE_BLOCK_SELECTORS: {
    chatgpt: 'pre code, .code-block, [class*="code"]',
    claude: 'pre code, [class*="code-block"]',
    generic: 'pre, code, .hljs, [class*="highlight"]'
  }
};

const state = {
  currentSession: null,
  lastTypingTime: null,
  typingBuffer: "",
  backspaceCount: 0,
  lastBackspaceTime: null,
  pasteCount: 0,
  errorCount: 0,
  lastPromptTime: null,
  isMonitoring: true
};

// ============================================================
// SITE DETECTION
// ============================================================
function detectSite() {
  const hostname = window.location.hostname;
  
  if (hostname.includes('chat.openai.com')) return 'chatgpt';
  if (hostname.includes('claude.ai')) return 'claude';
  if (hostname.includes('gemini.google.com')) return 'gemini';
  if (hostname.includes('perplexity.ai')) return 'perplexity';
  if (hostname.includes('replit.com')) return 'replit';
  if (hostname.includes('codepen.io')) return 'codepen';
  if (hostname.includes('stackblitz.com')) return 'stackblitz';
  if (hostname.includes('github.dev')) return 'github-dev';
  
  return 'generic';
}

const CURRENT_SITE = detectSite();

// ============================================================
// MESSAGE SENDER (with error handling)
// ============================================================
function sendToBackground(message) {
  try {
    chrome.runtime.sendMessage({
      ...message,
      timestamp: Date.now(),
      url: window.location.href,
      site: CURRENT_SITE
    }, (response) => {
      if (chrome.runtime.lastError) {
        console.warn("Prism: Message send failed", chrome.runtime.lastError);
      }
    });
  } catch (err) {
    console.error("Prism: Failed to send message:", err);
  }
}

// ============================================================
// PROMPT DETECTION
// ============================================================
function getPromptInputElement() {
  // Site-specific selectors
  const selectors = {
    chatgpt: 'textarea[id*="prompt"], #prompt-textarea, textarea[placeholder*="Message"]',
    claude: 'div[contenteditable="true"], textarea',
    gemini: 'textarea, div[contenteditable="true"]',
    generic: 'textarea, div[contenteditable="true"]'
  };
  
  const selector = selectors[CURRENT_SITE] || selectors.generic;
  return document.querySelector(selector);
}

function capturePrompt() {
  const promptBox = getPromptInputElement();
  if (!promptBox) return null;
  
  const prompt = promptBox.value || promptBox.textContent || "";
  if (prompt.trim().length === 0) return null;
  
  const promptData = {
    type: "PROMPT_CAPTURED",
    prompt: prompt.trim(),
    length: prompt.length,
    wordCount: prompt.split(/\s+/).length,
    hasCode: /```|`/.test(prompt),
    hasQuestion: /\?/.test(prompt),
    contextClues: extractPromptContext(prompt)
  };
  
  sendToBackground(promptData);
  state.lastPromptTime = Date.now();
  
  // Schedule AI response capture
  setTimeout(captureAIResponse, CONFIG.AI_RESPONSE_DELAY);
  
  return promptData;
}

function extractPromptContext(prompt) {
  const lower = prompt.toLowerCase();
  return {
    isDebugging: /debug|error|fix|wrong|issue|problem|doesn't work/.test(lower),
    isExplaining: /explain|what is|how does|why/.test(lower),
    isGenerating: /create|generate|write|make|build/.test(lower),
    isRefining: /improve|better|optimize|refactor/.test(lower),
    isQuestion: /\?/.test(prompt),
    hasContext: prompt.length > 200
  };
}

// ============================================================
// AI RESPONSE DETECTION
// ============================================================
function captureAIResponse() {
  const codeBlocks = findCodeBlocksInResponse();
  const textContent = extractLatestResponseText();
  
  if (!textContent && codeBlocks.length === 0) return;
  
  sendToBackground({
    type: "AI_RESPONSE_CAPTURED",
    text: textContent,
    textLength: textContent?.length || 0,
    codeBlocks: codeBlocks,
    codeBlockCount: codeBlocks.length,
    totalCodeLength: codeBlocks.reduce((sum, block) => sum + block.code.length, 0),
    hasExplanation: textContent && textContent.length > 100,
    timeSincePrompt: state.lastPromptTime ? Date.now() - state.lastPromptTime : null
  });
}

function findCodeBlocksInResponse() {
  const selector = CONFIG.CODE_BLOCK_SELECTORS[CURRENT_SITE] || CONFIG.CODE_BLOCK_SELECTORS.generic;
  const codeElements = document.querySelectorAll(selector);
  
  const blocks = [];
  codeElements.forEach((el, index) => {
    const code = el.textContent.trim();
    if (code.length > 10) { // Filter out tiny snippets
      blocks.push({
        code: code,
        language: detectLanguage(el, code),
        length: code.length,
        lines: code.split('\n').length,
        index: index
      });
    }
  });
  
  // Return only new code blocks (simple heuristic: last 3)
  return blocks.slice(-3);
}

function extractLatestResponseText() {
  // This is site-specific and approximate
  const messageContainers = document.querySAll('div[data-message-author-role="assistant"], .assistant-message, [class*="assistant"], [class*="response"]');
  
  if (messageContainers.length === 0) return null;
  
  const lastMessage = messageContainers[messageContainers.length - 1];
  return lastMessage?.textContent?.trim() || null;
}

function detectLanguage(element, code) {
  // Check class names for language hints
  const className = element.className || "";
  const languageMatch = className.match(/language-(\w+)|lang-(\w+)|(\w+)-code/);
  if (languageMatch) return languageMatch[1] || languageMatch[2] || languageMatch[3];
  
  // Simple heuristic detection
  if (/function|const|let|var|=>/.test(code)) return 'javascript';
  if (/def |import |print\(/.test(code)) return 'python';
  if (/<\w+>|<\/\w+>/.test(code)) return 'html';
  if (/public class|private void/.test(code)) return 'java';
  
  return 'unknown';
}

// ============================================================
// PASTE DETECTION
// ============================================================
document.addEventListener("paste", (event) => {
  const pastedText = event.clipboardData.getData('text');
  
  if (pastedText.trim().length === 0) return;
  
  state.pasteCount++;
  
  const pasteData = {
    type: "PASTE_CAPTURED",
    code: pastedText,
    length: pastedText.length,
    lines: pastedText.split('\n').length,
    isCode: isLikelyCode(pastedText),
    hasUrl: /https?:\/\//.test(pastedText),
    targetElement: event.target.tagName,
    sessionPasteCount: state.pasteCount
  };
  
  sendToBackground(pasteData);
});

function isLikelyCode(text) {
  const codeIndicators = [
    /function\s+\w+\s*\(/,
    /const\s+\w+\s*=/,
    /class\s+\w+/,
    /import\s+.*from/,
    /def\s+\w+\s*\(/,
    /<\w+[^>]*>/,
    /\{\s*\n.*\n\s*\}/,
    /;$/m
  ];
  
  return codeIndicators.some(pattern => pattern.test(text));
}

// ============================================================
// TYPING PATTERN DETECTION
// ============================================================
function startTypingMonitor() {
  document.addEventListener("keydown", handleKeyDown);
  document.addEventListener("keyup", handleKeyUp);
}

function handleKeyDown(e) {
  const now = Date.now();
  
  // Track Enter for prompt submission
  if (e.key === "Enter" && !e.shiftKey) {
    const promptBox = getPromptInputElement();
    if (promptBox && document.activeElement === promptBox) {
      capturePrompt();
    }
    return;
  }
  
  // Track backspace patterns (struggle indicator)
  if (e.key === "Backspace") {
    if (state.lastBackspaceTime && (now - state.lastBackspaceTime) < 3000) {
      state.backspaceCount++;
      
      if (state.backspaceCount >= CONFIG.STRUGGLE_INDICATORS.rapidBackspace) {
        sendToBackground({
          type: "STRUGGLE_SIGNAL",
          indicator: "rapid_backspace",
          count: state.backspaceCount
        });
        state.backspaceCount = 0;
      }
    } else {
      state.backspaceCount = 1;
    }
    state.lastBackspaceTime = now;
  }
  
  // Track typing patterns
  if (e.key.length === 1 || e.key === "Backspace") {
    if (state.lastTypingTime && (now - state.lastTypingTime) > CONFIG.STRUGGLE_INDICATORS.longPause) {
      sendToBackground({
        type: "STRUGGLE_SIGNAL",
        indicator: "long_pause",
        duration: now - state.lastTypingTime
      });
    }
    state.lastTypingTime = now;
  }
}

function handleKeyUp(e) {
  // Track actual content being typed (not captured in real-time for privacy)
  // We only track typing patterns, not keylogged content
}

// ============================================================
// ERROR DETECTION
// ============================================================
function setupErrorMonitoring() {
  // JavaScript runtime errors
  window.addEventListener("error", (event) => {
    state.errorCount++;
    
    sendToBackground({
      type: "ERROR_DETECTED",
      message: event.message,
      filename: event.filename,
      line: event.lineno,
      column: event.colno,
      stack: event.error?.stack?.substring(0, 500), // Limit stack trace
      sessionErrorCount: state.errorCount
    });
  });
  
  // Unhandled promise rejections
  window.addEventListener("unhandledrejection", (event) => {
    sendToBackground({
      type: "ERROR_DETECTED",
      message: "Unhandled Promise Rejection",
      reason: String(event.reason).substring(0, 500)
    });
  });
  
  // Console.error interception (for coding sites)
  const originalError = console.error;
  console.error = function(...args) {
    sendToBackground({
      type: "CONSOLE_ERROR",
      message: args.map(a => String(a)).join(" ").substring(0, 500)
    });
    originalError.apply(console, args);
  };
}

// ============================================================
// CODE COPY DETECTION
// ============================================================
document.addEventListener("copy", (event) => {
  const copiedText = window.getSelection().toString();
  
  if (copiedText.trim().length === 0) return;
  
  const copyData = {
    type: "CODE_COPIED",
    content: copiedText,
    length: copiedText.length,
    isCode: isLikelyCode(copiedText),
    fromCodeBlock: isSelectionInCodeBlock()
  };
  
  sendToBackground(copyData);
});

function isSelectionInCodeBlock() {
  const selection = window.getSelection();
  if (!selection.rangeCount) return false;
  
  let node = selection.getRangeAt(0).commonAncestorContainer;
  
  while (node && node !== document.body) {
    if (node.tagName === "PRE" || node.tagName === "CODE") return true;
    node = node.parentNode;
  }
  
  return false;
}

// ============================================================
// SESSION MANAGEMENT
// ============================================================
function initSession() {
  state.currentSession = {
    id: `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    startTime: Date.now(),
    site: CURRENT_SITE,
    url: window.location.href
  };
  
  sendToBackground({
    type: "SESSION_START",
    session: state.currentSession
  });
}

function endSession() {
  if (!state.currentSession) return;
  
  sendToBackground({
    type: "SESSION_END",
    session: state.currentSession,
    duration: Date.now() - state.currentSession.startTime,
    stats: {
      pasteCount: state.pasteCount,
      errorCount: state.errorCount
    }
  });
}

// ============================================================
// INITIALIZATION
// ============================================================
function init() {
  console.log(`🔵 Prism monitoring ${CURRENT_SITE}`);
  
  initSession();
  startTypingMonitor();
  setupErrorMonitoring();
  
  // Cleanup on page unload
  window.addEventListener("beforeunload", endSession);
}

// Start monitoring
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}

// ============================================================
// VISIBILITY CHANGE (pause monitoring when tab inactive)
// ============================================================
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    sendToBackground({ type: "TAB_HIDDEN" });
  } else {
    sendToBackground({ type: "TAB_VISIBLE" });
  }
});