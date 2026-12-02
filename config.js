// Firebase SDK Imports
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { initializeFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Firebase Configuration
const firebaseConfig = {
  apiKey: "AIzaSyAtzAW4ILJ7ZkqoQO8N67m8GSeNUaXoUj8",
  authDomain: "sleepwell-dbf0b.firebaseapp.com",
  projectId: "sleepwell-dbf0b",
  storageBucket: "sleepwell-dbf0b.firebasestorage.app",
  messagingSenderId: "727599102872",
  appId: "1:727599102872:web:0c10861f4482018edcc9ed",
  measurementId: "G-LQQSMVHCGS"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Services
const auth = getAuth(app);
// Auto-detect long polling: fixes "client is offline" / no-data problems on
// college Wi-Fi, proxies, VPNs and some ad-blockers that block WebSockets/streaming.
const db = initializeFirestore(app, {
  experimentalAutoDetectLongPolling: true
});

console.log("[SleepWell] config.js loaded, Firebase initialized.");

// Export
export { auth, db };