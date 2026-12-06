#!/usr/bin/env node
/**
 * English Champions — central reset (ADMIN ONLY, run on your own computer).
 *
 * Raises  meta/resetVersion  in Realtime Database by 1 (or sets it to a number you pass).
 * Every device that opens the site / reconnects afterwards clears ITS OWN local game data once.
 * This script does NOT delete rooms, players, or Authentication accounts.
 *
 * Setup (once, on your computer — not in the repository):
 *   npm install firebase-admin
 *   Firebase Console → Project settings → Service accounts → Generate new private key
 *   Save the JSON file OUTSIDE this project folder and NEVER commit or upload it.
 *
 * Run:
 *   GOOGLE_APPLICATION_CREDENTIALS=/safe/path/key.json node tools/admin-reset.js          # +1
 *   GOOGLE_APPLICATION_CREDENTIALS=/safe/path/key.json node tools/admin-reset.js 7        # set to 7
 *   (Windows PowerShell:  $env:GOOGLE_APPLICATION_CREDENTIALS="C:\safe\key.json"; node tools/admin-reset.js)
 */
const admin = require('firebase-admin');

const DATABASE_URL = process.env.FIREBASE_DATABASE_URL ||
  'https://jihad-abdullah-english-default-rtdb.europe-west1.firebasedatabase.app';

if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  console.error('Set GOOGLE_APPLICATION_CREDENTIALS to the path of your service-account JSON (kept outside the repo).');
  process.exit(1);
}

admin.initializeApp({ credential: admin.credential.applicationDefault(), databaseURL: DATABASE_URL });

const requested = process.argv[2];
const ref = admin.database().ref('meta/resetVersion');

(async () => {
  let next;
  if (requested !== undefined) {
    next = Number(requested);
    if (!Number.isInteger(next) || next < 0) throw new Error('The version must be a non-negative integer.');
    await ref.set(next);
  } else {
    const result = await ref.transaction(current => (Number.isInteger(current) ? current : 0) + 1);
    next = result.snapshot.val();
  }
  console.log(`Central reset version is now ${next}. Devices reset the next time they open the site or reconnect.`);
  process.exit(0);
})().catch(error => { console.error('Failed:', error.message); process.exit(1); });
