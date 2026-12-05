/* ==========================================================================
   Smart Bus - Optional Firebase Configuration Bridge
   ==========================================================================
   INSTRUCTIONS FOR PHASE 2 / FIREBASE DEPLOYMENT:
   1. Create a free Firebase project (Spark plan) with Firestore & Auth enabled.
   2. Copy this file to `js/firebase-config.js` (or edit below) and paste your
      Firebase Web App configuration object.
   3. Note: Never commit private Admin SDK / service-account JSON keys to the
      frontend. Protect all reads/writes with `firestore.rules`.
   4. Leave `window.SMARTBUS_FIREBASE_CONFIG = null` to run in Demo Mode
      (localStorage + same-browser real-time sync).
   ========================================================================== */

window.SMARTBUS_FIREBASE_CONFIG = null;

/*
Example Firebase Web Config (uncomment and fill with your project values):

window.SMARTBUS_FIREBASE_CONFIG = {
  apiKey: "YOUR_FIREBASE_WEB_API_KEY",
  authDomain: "your-project.firebaseapp.com",
  projectId: "your-project-id",
  storageBucket: "your-project.appspot.com",
  messagingSenderId: "1234567890",
  appId: "1:1234567890:web:abcdef123456"
};
*/
