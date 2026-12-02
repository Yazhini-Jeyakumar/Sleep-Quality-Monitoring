console.log("[SleepWell] script.js starting…");

/* ============================================================
   Small helpers
============================================================ */

function $(id){ return document.getElementById(id); }
function hide(el){ if(el) el.classList.add("hidden"); }
function show(el){ if(el) el.classList.remove("hidden"); }

function showToast(message){
  let toast = document.querySelector(".toast");
  if(!toast){
    toast = document.createElement("div");
    toast.className = "toast";
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(()=> toast.classList.remove("show"), 2500);
}

function friendlyError(err){
  const code = err && err.code ? err.code : "";
  const map = {
    "auth/invalid-credential": "Wrong email or password.",
    "auth/invalid-email": "Please enter a valid email address.",
    "auth/email-already-in-use": "This email is already registered. Try logging in.",
    "auth/weak-password": "Password must be at least 6 characters.",
    "auth/network-request-failed": "No internet connection (or Firebase is blocked on this network).",
    "auth/too-many-requests": "Too many attempts. Please wait a minute and try again.",
    "permission-denied": "Database permission denied. Check your Firestore rules.",
    "unavailable": "Cannot reach the database. Check your internet connection."
  };
  return map[code] || (err && err.message ? err.message.replace("Firebase:", "").trim() : "Something went wrong.");
}

/* ============================================================
   STEP 1: Screen navigation — wired first, with zero
   dependency on Firebase, so the UI always responds even if
   Firebase fails to load or throws.
============================================================ */

const splash = $("splash");
const loginSection = $("loginSection");
const signupSection = $("signupSection");
const app = $("app");

$("startBtn")?.addEventListener("click", ()=>{
  hide(splash);
  show(loginSection);
});

$("showSignup")?.addEventListener("click", (e)=>{
  e.preventDefault();
  hide(loginSection);
  show(signupSection);
});

$("showLogin")?.addEventListener("click", (e)=>{
  e.preventDefault();
  hide(signupSection);
  show(loginSection);
});

document.querySelectorAll("nav ul li[data-page]").forEach(item=>{
  item.addEventListener("click", ()=>{
    const target = item.getAttribute("data-page");
    document.querySelectorAll(".page").forEach(page=> hide(page));
    const targetPage = $(target);
    show(targetPage);
    targetPage.classList.add("fade");

    if(target === "reports") renderWeeklyReport();
    if(target === "profile") renderProfile();
    if(target === "sleep") refreshSleepCard();
  });
});

console.log("[SleepWell] Navigation listeners attached.");
/* ============================================================
   STEP 2: Load Firebase functions dynamically. If this import
   fails for any reason, the error is logged clearly instead of
   silently killing the rest of the file.
============================================================ */

let firebaseFns = null;

try{
  firebaseFns = await import("./firebase.js");
  console.log("[SleepWell] firebase.js imported successfully.");
}catch(err){
  console.error("[SleepWell] FAILED to import firebase.js:", err);
  showToast("Could not connect to backend. Check console for details.");
}

const {
  registerUser,
  loginUser,
  logoutUser,
  authListener,
  getUserProfile,
  saveStress,
  getSleepRecords,
  getStressRecords,
  startSleepRecord,
  getPendingSleepRecord,
  completeSleepRecord
} = firebaseFns || {};

/* ============================================================
   Signup
============================================================ */

$("signupBtn")?.addEventListener("click", async ()=>{
  if(!registerUser) return showToast("Backend not available.");

  const name = $("name").value.trim();
  const age = $("age").value;
  const gender = $("gender").value;
  const height = $("height").value;
  const weight = $("weight").value;
  const targetSleep = $("targetSleep").value;
  const email = $("signupEmail").value.trim();
  const password = $("signupPassword").value;

  if(!name || !email || !password){
    showToast("Please fill in name, email and password");
    return;
  }

  try{
    $("signupBtn").disabled = true;
    await registerUser(name, email, password, age, gender, height, weight, targetSleep);
    showToast("Account created!");
    // The auth listener fires BEFORE the profile document is written, so the
    // first dashboard load has no name. Reload now that the profile exists.
    await loadDashboard();
  }catch(err){
    console.error("[SleepWell] Signup error:", err);
    showToast(friendlyError(err));
  }finally{
    $("signupBtn").disabled = false;
  }
});

/* ============================================================
   Login
============================================================ */

$("loginBtn")?.addEventListener("click", async ()=>{
  if(!loginUser) return showToast("Backend not available.");

  const email = $("loginEmail").value.trim();
  const password = $("loginPassword").value;

  if(!email || !password){
    showToast("Please enter email and password");
    return;
  }

  try{
    $("loginBtn").disabled = true;
    await loginUser(email, password);
  }catch(err){
    console.error("[SleepWell] Login error:", err);
    showToast(friendlyError(err));
  }finally{
    $("loginBtn").disabled = false;
  }
});
/* ============================================================
   Logout
============================================================ */

$("logoutBtn")?.addEventListener("click", async ()=>{
  if(!logoutUser) return;
  await logoutUser();
  hide(app);
  show(loginSection);
});

/* ============================================================
   Auth state -> load app
============================================================ */

if(authListener){
  authListener(async (user)=>{
    if(user){
      hide(splash);
      hide(loginSection);
      hide(signupSection);
      show(app);
      await loadDashboard();
    }else{
      hide(app);
    }
  });
}

/* ============================================================
   Dashboard
============================================================ */

function greetingByTime(){
  const hour = new Date().getHours();
  if(hour < 12) return "Good Morning";
  if(hour < 18) return "Good Afternoon";
  return "Good Evening";
}

async function loadDashboard(){
  if(!getUserProfile) return;

  console.log("[SleepWell] loadDashboard: starting…");

  $("sleepHours").textContent = "Loading…";
  $("sleepScore").textContent = "…";
  $("streak").textContent = "🔥 Loading…";
  $("stressLevel").textContent = "…";

  try{
    const profile = await getUserProfile();
    $("greeting").textContent = profile
      ? `${greetingByTime()}, ${profile.name}`
      : greetingByTime();

    const allSleepRecords = await getSleepRecords();
    console.log("[SleepWell] loadDashboard: got", allSleepRecords.length, "sleep records");

    const sleepRecords = allSleepRecords.filter(r => r.status === "complete");

    let stressRecords = [];
    try{
      stressRecords = await getStressRecords();
    }catch(stressErr){
      console.error("[SleepWell] loadDashboard: getStressRecords failed:", stressErr);
    }

    if(sleepRecords.length){
      const latest = sleepRecords[0];
      $("sleepHours").textContent = `${latest.sleepHours} Hours`;
      $("sleepScore").textContent = `${latest.qualityScore}%`;
    }else{
      $("sleepHours").textContent = "0 Hours";
      $("sleepScore").textContent = "0%";
    }

    $("streak").textContent = `🔥 ${calculateStreak(sleepRecords)} Days`;

    if(stressRecords.length){
      $("stressLevel").textContent = stressLabel(stressRecords[0].level);
    }else{
      $("stressLevel").textContent = "Low 😊";
    }

    $("tip").textContent = pickTip(sleepRecords, stressRecords);

    console.log("[SleepWell] loadDashboard: done.");
  }catch(err){
    console.error("[SleepWell] loadDashboard FAILED:", err);
    showToast(friendlyError(err));
    $("sleepHours").textContent = "—";
    $("sleepScore").textContent = "—";
    $("streak").textContent = "🔥 — Days";
  }
}

function stressLabel(level){
  if(level === "High") return "High 😟";
  if(level === "Moderate") return "Moderate 😐";
  return "Low 😊";
}

function calculateStreak(sleepRecords){
  if(!sleepRecords.length) return 0;

  const days = sleepRecords
    .map(r => {
      if(r.wakeTimeISO) return new Date(r.wakeTimeISO);
      if(r.createdAt && r.createdAt.toDate) return r.createdAt.toDate();
      return null;
    })
    .filter(Boolean)
    .map(d => d.toDateString());

  const uniqueDays = [...new Set(days)];
  console.log("[SleepWell] calculateStreak: distinct sleep days =", uniqueDays);

  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);

  // A streak counts as "alive" if the most recent sleep was today OR yesterday
  // (so it doesn't look broken before you've logged today's sleep yet)
  const mostRecent = uniqueDays[0];
  const isAlive = mostRecent === today.toDateString() || mostRecent === yesterday.toDateString();

  if(!isAlive){
    console.log("[SleepWell] calculateStreak: streak broken, most recent day was", mostRecent);
    return 0;
  }

  let streak = 0;
  let cursor = new Date(mostRecent);

  for(let i = 0; i < uniqueDays.length; i++){
    if(uniqueDays.includes(cursor.toDateString())){
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    }else{
      break;
    }
  }

  console.log("[SleepWell] calculateStreak: final streak =", streak);
  return streak;
}

function pickTip(sleepRecords, stressRecords){
  const tips = [
    "Sleep at the same time every night.",
    "Avoid screens before bedtime.",
    "Keep your room cool and dark.",
    "Limit caffeine after 2 PM.",
    "Try a 5-minute breathing exercise before bed."
  ];

  if(stressRecords.length && stressRecords[0].level === "High"){
    return "Feeling stressed? Try the Breathing Exercise in Relax before bed.";
  }
  if(sleepRecords.length && sleepRecords[0].sleepHours < 6){
    return "You slept less than 6 hours — try winding down 30 minutes earlier tonight.";
  }
  return tips[Math.floor(Math.random() * tips.length)];
}

/* ============================================================
   Sleep tracker — two-step flow (bed time now, wake time later)
============================================================ */

let currentPendingRecord = null;

function toDatetimeLocalValue(date){
  const pad = n => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

async function refreshSleepCard(){
  if(!getPendingSleepRecord) return;

  currentPendingRecord = await getPendingSleepRecord();
  const goingCard = $("goingToSleepCard");
  const wakingCard = $("wakingUpCard");

  if(currentPendingRecord){
    hide(goingCard);
    show(wakingCard);
    $("wakeTimeInput").value = toDatetimeLocalValue(new Date());
  }else{
    show(goingCard);
    hide(wakingCard);
    $("bedTimeInput").value = toDatetimeLocalValue(new Date());
  }
}

$("saveBedTime")?.addEventListener("click", async ()=>{
  if(!startSleepRecord) return showToast("Backend not available.");

  const bedValue = $("bedTimeInput").value;
  if(!bedValue){
    showToast("Please set your bed time");
    return;
  }

  const bedISO = new Date(bedValue).toISOString();

  // Instant UI update — don't wait for the network round trip
  $("saveBedTime").disabled = true;
  hide($("goingToSleepCard"));
  show($("wakingUpCard"));
  $("wakeTimeInput").value = toDatetimeLocalValue(new Date());
  showToast("Bed time logged. Sleep well! 🌙");

  try{
    const newId = await startSleepRecord(bedISO);
    currentPendingRecord = { id: newId, bedTimeISO: bedISO, status: "pending" };
  }catch(err){
    console.error("[SleepWell] Save bed time error:", err);
    showToast(friendlyError(err));
    // Roll back the optimistic UI change
    show($("goingToSleepCard"));
    hide($("wakingUpCard"));
  }finally{
    $("saveBedTime").disabled = false;
  }
});

$("saveWakeTime")?.addEventListener("click", async ()=>{
  if(!completeSleepRecord) return showToast("Backend not available.");
  if(!currentPendingRecord || !currentPendingRecord.id) return showToast("Still saving your bed time — try again in a moment.");

  const wakeValue = $("wakeTimeInput").value;
  if(!wakeValue){
    showToast("Please set your wake time");
    return;
  }

  const wakeISO = new Date(wakeValue).toISOString();
  const recordId = currentPendingRecord.id;
  const bedISO = currentPendingRecord.bedTimeISO;

  if(new Date(wakeISO) <= new Date(bedISO)){
    showToast("Wake time must be after your bed time.");
    return;
  }

  $("saveWakeTime").disabled = true;

  try{
    await completeSleepRecord(recordId, wakeISO, bedISO);
    show($("goingToSleepCard"));
    hide($("wakingUpCard"));
    $("bedTimeInput").value = toDatetimeLocalValue(new Date());
    currentPendingRecord = null;
    showToast("Sleep record saved!");
    // Refresh dashboard numbers in the background — no need to block the UI on this
    loadDashboard();
  }catch(err){
    console.error("[SleepWell] Save wake time error:", err);
    showToast(friendlyError(err));
  }finally{
    $("saveWakeTime").disabled = false;
  }
});

/* ============================================================
   Stress assessment
============================================================ */

document.querySelectorAll(".stressBtn").forEach(btn=>{
  btn.addEventListener("click", async ()=>{
    if(!saveStress) return showToast("Backend not available.");

    document.querySelectorAll(".stressBtn").forEach(b=> b.classList.remove("active"));
    btn.classList.add("active");

    const text = btn.textContent.trim();
    let level = "Low";
    if(text.includes("Moderate")) level = "Moderate";
    if(text.includes("High")) level = "High";

    try{
      await saveStress(level);
      showToast(`Stress level saved: ${level}`);
      loadDashboard();
    }catch(err){
      console.error("[SleepWell] Save stress error:", err);
      showToast("Could not save stress level");
    }
  });
});

/* ============================================================
   Reports (Chart.js)
============================================================ */

let sleepChartInstance = null;

async function renderWeeklyReport(){
  if(!getSleepRecords) return;

  const allRecords = await getSleepRecords();
  const records = allRecords.filter(r => r.status === "complete");
  const last7 = records.slice(0, 7).reverse();

  const labels = last7.map(r=>{
    const d = r.wakeTimeISO ? new Date(r.wakeTimeISO)
      : (r.createdAt && r.createdAt.toDate ? r.createdAt.toDate() : new Date());
    return d.toLocaleDateString(undefined, { weekday: "short" });
  });
  const hours = last7.map(r => r.sleepHours);

  const canvas = $("sleepChart");
  if(!canvas || typeof Chart === "undefined") return;
  const ctx = canvas.getContext("2d");

  if(sleepChartInstance){
    sleepChartInstance.destroy();
  }

  sleepChartInstance = new Chart(ctx, {
    type: "bar",
    data: {
      labels: labels.length ? labels : ["No data"],
      datasets: [{
        label: "Sleep Hours",
        data: hours.length ? hours : [0],
        backgroundColor: "rgba(255,255,255,0.85)",
        borderRadius: 8
      }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { labels: { color: "#fff" } }
      },
      scales: {
        x: { ticks: { color: "#fff" }, grid: { color: "rgba(255,255,255,.15)" } },
        y: { ticks: { color: "#fff" }, grid: { color: "rgba(255,255,255,.15)" }, beginAtZero: true }
      }
    }
  });
}

$("downloadPDF")?.addEventListener("click", ()=>{
  window.print();
});

/* ============================================================
   Relax: Meditation timer (5 minutes, with pulsing circle)
============================================================ */

let meditationCountdownInterval = null;
let meditationPulseInterval = null;
let meditationRunning = false;

function stopMeditation(){
  clearInterval(meditationCountdownInterval);
  clearInterval(meditationPulseInterval);
  meditationRunning = false;
  $("meditationBtn").textContent = "Start";
  hide($("meditationCircleWrap"));
  show($("meditationStatus"));
}

$("meditationBtn")?.addEventListener("click", ()=>{
  const btn = $("meditationBtn");
  const wrap = $("meditationCircleWrap");
  const circle = $("meditationCircle");
  const timerEl = $("meditationTimer");
  const statusEl = $("meditationStatus");

  if(meditationRunning){
    stopMeditation();
    return;
  }

  meditationRunning = true;
  btn.textContent = "Stop";
  show(wrap);
  hide(statusEl);

  let secondsLeft = 5 * 60;
  let pulseState = "expand";
  circle.className = "breathing-circle expand";

  const updateTimer = ()=>{
    const m = Math.floor(secondsLeft / 60);
    const s = secondsLeft % 60;
    timerEl.textContent = `${m}:${String(s).padStart(2,"0")}`;
  };
  updateTimer();

  meditationPulseInterval = setInterval(()=>{
    pulseState = pulseState === "expand" ? "contract" : "expand";
    circle.className = `breathing-circle ${pulseState}`;
  }, 4000);

  meditationCountdownInterval = setInterval(()=>{
    secondsLeft--;
    updateTimer();

    if(secondsLeft <= 0){
      stopMeditation();
      showToast("Meditation complete. Well done! 🧘");
    }
  }, 1000);
});

/* ============================================================
   Relax: 4-7-8 Breathing Exercise
============================================================ */

let breathingRunning = false;
let breathingTimeouts = [];

function clearBreathingTimeouts(){
  breathingTimeouts.forEach(t => clearTimeout(t));
  breathingTimeouts = [];
}

$("breathingBtn")?.addEventListener("click", ()=>{
  const btn = $("breathingBtn");
  const wrap = $("breathingCircleWrap");
  const circle = $("breathingCircle");
  const phaseEl = $("breathingPhase");
  const statusEl = $("breathingStatus");

  if(breathingRunning){
    clearBreathingTimeouts();
    breathingRunning = false;
    btn.textContent = "Start";
    hide(wrap);
    show(statusEl);
    return;
  }

  breathingRunning = true;
  btn.textContent = "Stop";
  show(wrap);
  hide(statusEl);

  function cycle(){
    if(!breathingRunning) return;

    // Inhale 4s
    phaseEl.textContent = "Breathe In";
    circle.className = "breathing-circle expand";
    breathingTimeouts.push(setTimeout(()=>{
      if(!breathingRunning) return;
      // Hold 7s
      phaseEl.textContent = "Hold";
      breathingTimeouts.push(setTimeout(()=>{
        if(!breathingRunning) return;
        // Exhale 8s
        phaseEl.textContent = "Breathe Out";
        circle.className = "breathing-circle contract";
        breathingTimeouts.push(setTimeout(()=>{
          if(!breathingRunning) return;
          cycle();
        }, 8000));
      }, 7000));
    }, 4000));
  }

  cycle();
});

/* ============================================================
   Relax: Ambient / calming sound generator (Web Audio API)
   No external files needed — all sound is synthesized live.
============================================================ */

let audioCtx = null;
let activeSoundNodes = [];
let soundPlaying = false;

function stopAmbientSound(){
  activeSoundNodes.forEach(node => {
    try{ node.stop && node.stop(); }catch(e){}
    try{ node.disconnect && node.disconnect(); }catch(e){}
  });
  activeSoundNodes = [];
  soundPlaying = false;
}

function makeNoiseBuffer(ctx){
  const bufferSize = 2 * ctx.sampleRate;
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for(let i = 0; i < bufferSize; i++){
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function playRain(ctx){
  const noise = ctx.createBufferSource();
  noise.buffer = makeNoiseBuffer(ctx);
  noise.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.value = 800;

  const gain = ctx.createGain();
  gain.gain.value = 0.12;

  noise.connect(filter).connect(gain).connect(ctx.destination);
  noise.start();
  return [noise, filter, gain];
}

function playOcean(ctx){
  const noise = ctx.createBufferSource();
  noise.buffer = makeNoiseBuffer(ctx);
  noise.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 400;

  const gain = ctx.createGain();
  gain.gain.value = 0.18;

  // Slow volume swell to mimic waves
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.15;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 0.08;
  lfo.connect(lfoGain).connect(gain.gain);
  lfo.start();

  noise.connect(filter).connect(gain).connect(ctx.destination);
  noise.start();
  return [noise, filter, gain, lfo, lfoGain];
}

function playForest(ctx){
  const noise = ctx.createBufferSource();
  noise.buffer = makeNoiseBuffer(ctx);
  noise.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 1200;
  filter.Q.value = 0.6;

  const gain = ctx.createGain();
  gain.gain.value = 0.08;

  noise.connect(filter).connect(gain).connect(ctx.destination);
  noise.start();
  return [noise, filter, gain];
}

function playCalmTone(ctx){
  const osc1 = ctx.createOscillator();
  osc1.type = "sine";
  osc1.frequency.value = 174; // calming low frequency

  const osc2 = ctx.createOscillator();
  osc2.type = "sine";
  osc2.frequency.value = 174 * 1.5;

  const gain = ctx.createGain();
  gain.gain.value = 0.06;

  osc1.connect(gain);
  osc2.connect(gain);
  gain.connect(ctx.destination);

  osc1.start();
  osc2.start();
  return [osc1, osc2, gain];
}

$("musicToggleBtn")?.addEventListener("click", ()=>{
  const btn = $("musicToggleBtn");
  const select = $("musicSelect");

  if(soundPlaying){
    stopAmbientSound();
    btn.textContent = "Play";
    return;
  }

  if(!audioCtx){
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if(audioCtx.state === "suspended"){
    audioCtx.resume();
  }

  const choice = select.value;
  let nodes = [];

  if(choice === "rain") nodes = playRain(audioCtx);
  else if(choice === "ocean") nodes = playOcean(audioCtx);
  else if(choice === "forest") nodes = playForest(audioCtx);
  else nodes = playCalmTone(audioCtx);

  activeSoundNodes = nodes;
  soundPlaying = true;
  btn.textContent = "Stop";
});

$("musicSelect")?.addEventListener("change", ()=>{
  if(soundPlaying){
    stopAmbientSound();
    $("musicToggleBtn").textContent = "Play";
  }
});

/* ============================================================
   Relax: Free breathing circle (standalone, loops until stopped)
============================================================ */

let freeBreathingRunning = false;
let freeBreathingTimeouts = [];

function clearFreeBreathingTimeouts(){
  freeBreathingTimeouts.forEach(t => clearTimeout(t));
  freeBreathingTimeouts = [];
}

$("freeBreathingBtn")?.addEventListener("click", ()=>{
  const btn = $("freeBreathingBtn");
  const circle = $("freeBreathingCircle");

  if(freeBreathingRunning){
    clearFreeBreathingTimeouts();
    freeBreathingRunning = false;
    btn.textContent = "Start";
    circle.className = "breathing-circle";
    return;
  }

  freeBreathingRunning = true;
  btn.textContent = "Stop";

  function cycle(){
    if(!freeBreathingRunning) return;
    circle.className = "breathing-circle expand";
    freeBreathingTimeouts.push(setTimeout(()=>{
      if(!freeBreathingRunning) return;
      circle.className = "breathing-circle contract";
      freeBreathingTimeouts.push(setTimeout(()=>{
        if(!freeBreathingRunning) return;
        cycle();
      }, 4000));
    }, 4000));
  }

  cycle();
});

/* ============================================================
   Profile
============================================================ */

async function renderProfile(){
  if(!getUserProfile) return;

  const profile = await getUserProfile();
  if(!profile) return;

  $("profileName").textContent = profile.name || "-";
  $("profileEmail").textContent = profile.email || "-";
  $("profileAge").textContent = profile.age || "-";
  $("profileHeight").textContent = profile.height ? `${profile.height} cm` : "-";
  $("profileWeight").textContent = profile.weight ? `${profile.weight} kg` : "-";
  $("profileTarget").textContent = profile.targetSleep || "-";
}

console.log("[SleepWell] script.js finished loading.");