// Copy to firebase-config.js (gitignored) for local development of the Schedule page.
// In production, GitHub Actions writes firebase-config.js from the FIREBASE_WEB_CONFIG secret.
window.FIREBASE_CONFIG = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT.firebaseapp.com",
  projectId: "YOUR_PROJECT",
  storageBucket: "YOUR_PROJECT.firebasestorage.app",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID",
};
