import { auth, db } from "./config.js";

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

import {
  doc,
  setDoc,
  getDoc,
  updateDoc,
  collection,
  addDoc,
  getDocs,
  query,
  where,
  orderBy,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

console.log("[SleepWell] firebase.js loaded.");

// Register
export async function registerUser(name, email, password, age, gender, height, weight, targetSleep) {
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  await setDoc(doc(db, "users", cred.user.uid), {
    uid: cred.user.uid,
    name, email, age, gender, height, weight,
    targetSleep: targetSleep || null,
    sleepScore: 0,
    streak: 0,
    lastLoginDate: "",
    createdAt: serverTimestamp()
  });
  return cred.user;
}

// Login
export async function loginUser(email, password) {
  return await signInWithEmailAndPassword(auth, email, password);
}

// Logout
export async function logoutUser() {
  await signOut(auth);
}

// Auth listener
export function authListener(callback) {
  onAuthStateChanged(auth, callback);
}

// Profile
export async function getUserProfile() {
  if (!auth.currentUser) return null;
  const snap = await getDoc(doc(db, "users", auth.currentUser.uid));
  return snap.exists() ? snap.data() : null;
}

// Sleep duration
export function calculateSleepDuration(bed, wake) {
  const base = "2025-01-01";
  let b = new Date(`${base}T${bed}`);
  let w = new Date(`${base}T${wake}`);
  if (w <= b) w.setDate(w.getDate() + 1);
  const mins = Math.floor((w - b) / 60000);
  return +(mins / 60).toFixed(2);
}

// Score
export function calculateSleepScore(hours) {
  if (hours >= 8) return 100;
  if (hours >= 7) return 90;
  if (hours >= 6) return 80;
  if (hours >= 5) return 65;
  return 50;
}

// Save sleep (legacy: both times at once — kept for compatibility)
export async function saveSleepRecord(bed, wake) {
  if (!auth.currentUser) return;
  const hrs = calculateSleepDuration(bed, wake);
  const score = calculateSleepScore(hrs);

  await addDoc(collection(db, "sleepRecords"), {
    uid: auth.currentUser.uid,
    bedTime: bed,
    wakeTime: wake,
    sleepHours: hrs,
    qualityScore: score,
    status: "complete",
    createdAt: serverTimestamp()
  });

  await updateDoc(doc(db, "users", auth.currentUser.uid), {
    sleepScore: score
  });
}

/* ============================================================
   Two-step sleep flow: log bed time now, log wake time later
============================================================ */

// Step 1: user is going to sleep — creates a "pending" record
export async function startSleepRecord(bedTimeISO) {
  if (!auth.currentUser) return null;

  const docRef = await addDoc(collection(db, "sleepRecords"), {
    uid: auth.currentUser.uid,
    bedTimeISO,
    wakeTimeISO: null,
    sleepHours: null,
    qualityScore: null,
    status: "pending",
    createdAt: serverTimestamp()
  });

  return docRef.id;
}

// Find the most recent pending record (bed time logged, no wake time yet)
export async function getPendingSleepRecord() {
  if (!auth.currentUser) return null;

  const q = query(collection(db, "sleepRecords"),
    where("uid", "==", auth.currentUser.uid),
    where("status", "==", "pending"),
    orderBy("createdAt", "desc"));

  const snap = await getDocs(q);
  if (snap.empty) return null;

  const d = snap.docs[0];
  return { id: d.id, ...d.data() };
}

// Step 2: user woke up — completes the pending record
export async function completeSleepRecord(recordId, wakeTimeISO, bedTimeISO) {
  if (!auth.currentUser) return;

  const bed = new Date(bedTimeISO);
  let wake = new Date(wakeTimeISO);
  if (wake <= bed) wake = new Date(wake.getTime() + 24 * 60 * 60 * 1000);

  const mins = Math.floor((wake - bed) / 60000);
  const hrs = +(mins / 60).toFixed(2);
  const score = calculateSleepScore(hrs);

  await updateDoc(doc(db, "sleepRecords", recordId), {
    wakeTimeISO,
    sleepHours: hrs,
    qualityScore: score,
    status: "complete"
  });

  await updateDoc(doc(db, "users", auth.currentUser.uid), {
    sleepScore: score
  });

  return { hrs, score };
}

// Save stress
export async function saveStress(level) {
  if (!auth.currentUser) return;
  await addDoc(collection(db, "stressRecords"), {
    uid: auth.currentUser.uid,
    level,
    createdAt: serverTimestamp()
  });
}

// Records
export async function getSleepRecords() {
  if (!auth.currentUser) return [];
  const q = query(collection(db, "sleepRecords"),
    where("uid", "==", auth.currentUser.uid),
    orderBy("createdAt", "desc"));
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

export async function getStressRecords() {
  if (!auth.currentUser) return [];
  const q = query(collection(db, "stressRecords"),
    where("uid", "==", auth.currentUser.uid),
    orderBy("createdAt", "desc"));
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}