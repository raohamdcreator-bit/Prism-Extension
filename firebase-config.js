// ============================================================
// FIREBASE CONFIGURATION FOR EXTENSION
// ============================================================

// Replace with YOUR Firebase config from console
const firebaseConfig = {
  apiKey: "AIzaSyBH3V4Lhb8eha4N-9ZNM8K7BiyJQ98ZpPs",
  authDomain: "prism-extension-7acb4.firebaseapp.com",
  projectId: "prism-extension-7acb4",
  storageBucket: "prism-extension-7acb4.firebasestorage.app",
  messagingSenderId: "579181375476",
  appId: "1:579181375476:web:206cd4d67cea7bf62953a1",
  measurementId: "G-44P5B28PF9"
};

// Cloud Functions URLs (replace with your actual URLs)
const FUNCTIONS_BASE_URL = "https://us-central1-prism-analytics.cloudfunctions.net";

const FIREBASE_ENDPOINTS = {
  sync: `${FUNCTIONS_BASE_URL}/sync`,
  getAnalytics: `${FUNCTIONS_BASE_URL}/getAnalytics`,
  getUser: `${FUNCTIONS_BASE_URL}/getUser`,
  getClassAnalytics: `${FUNCTIONS_BASE_URL}/getClassAnalytics`
};

// Export for use in background.js
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { firebaseConfig, FIREBASE_ENDPOINTS };
}