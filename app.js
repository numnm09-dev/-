const $ = id => document.getElementById(id);

let W = [];
let players = ['جهاد', 'عبدالله'];
let scores = {};
let current = 'جهاد';
let activeDay = 1;
let quiz = [];
let qi = 0;
let correct = 0;
let answered = false;
let mode = 'days';

let roomCode = '';
let db = null;
let roomRef = null;
let roomListener = null;
let remotePlayers = {};
let sessionSaved = false;
let uid = localStorage.getItem('vocab-player-uid') || '';
// Room challenges use a restricted exam UI. This is client-side deterrence,
// not a substitute for server-authoritative grading.
let examMode = false;
let examDisqualified = false;
let examViolationReason = '';
let examStartedAt = 0;
let examStateKey = '';
let examExitKey = '';
let examListenersInstalled = false;
let examExitAttemptPending = false;
let roomExamCompleted = false;

try {
  const saved = JSON.parse(localStorage.getItem('vocab-game-v1') || '{}');
  players = Array.isArray(saved.players) && saved.players.length ? saved.players : players;
  scores = saved.scores && typeof saved.scores === 'object' ? saved.scores : {};
  current = players.includes(saved.current) ? saved.current : players[0];
  roomCode = saved.roomCode || new URLSearchParams(location.search).get('room') || '';
} catch (error) {
  console.warn('تعذر قراءة التقدم المحلي السابق:', error);
}

const save = () => localStorage.setItem('vocab-game-v1', JSON.stringify({
  players, scores, current, roomCode
}));

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[ch]));

function shuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function tts(text, language) {
  if ((examMode && !sessionSaved) || (roomRef && !roomExamCompleted) || !('speechSynthesis' in window) || !text) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = language;
  utterance.rate = 0.9;
  const voices = window.speechSynthesis.getVoices()
    .filter(voice => voice.lang.toLowerCase().startsWith(language.split('-')[0]));
  const voice = voices.find(v => v.lang.toLowerCase() === language.toLowerCase()) || voices[0];
  if (voice) utterance.voice = voice;
  window.speechSynthesis.speak(utterance);
}

function say(id) {
  if ((examMode && !sessionSaved) || (roomRef && !roomExamCompleted)) return;
  const word = W.find(item => item.id === id);
  if (word) tts(word.en, 'en-US');
}

function speakAll(id) {
  if ((examMode && !sessionSaved) || (roomRef && !roomExamCompleted)) return;
  const word = W.find(item => item.id === id);
  if (!word || !('speechSynthesis' in window)) return;
  const sequence = [
    [word.en, 'en-US'],
    [word.ar, 'ar-EG'],
    [word.ex, 'en-US'],
    [word.ex_ar || '', 'ar-EG'],
    [word.explain_ar || '', 'ar-EG']
  ].filter(([text]) => text);
  window.speechSynthesis.cancel();
  let index = 0;
  const playNext = () => {
    if (index >= sequence.length) return;
    const [text, language] = sequence[index++];
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = language;
    utterance.rate = 0.88;
    utterance.onend = playNext;
    window.speechSynthesis.speak(utterance);
  };
  playNext();
}

function localMe() {
  if (!scores[current] || typeof scores[current] !== 'object') {
    scores[current] = { points: 0, correct: 0, days: [] };
  }
  const me = scores[current];
  me.points = Number(me.points) || 0;
  me.correct = Number(me.correct) || 0;
  if (!Array.isArray(me.days)) me.days = [];
  return me;
}

function stats() {
  const me = localMe();
  $('s1').textContent = W.length;
  $('s2').textContent = me.correct;
  $('s3').textContent = me.points;
}

function syncPlayers() {
  $('player').innerHTML = players.map(name =>
    `<option value="${esc(name)}" ${name === current ? 'selected' : ''}>${esc(name)}</option>`
  ).join('');
  stats();
}

function leader() {
  return allScoreRows().sort((a, b) => b.points - a.points)[0]?.name || '';
}

function sectionTitle(number) {
  if (number === 1) return 'يوم جهاد';
  if (number === 2) return 'يوم عبدالله';
  if (number === 3) return leader() ? `يوم ${leader()}` : 'يوم بطل التحدي';
  if (number === 5) return 'كأس الشوكولاتة الرمزي 🍫';
  if (number === 10) return 'كأس كارت الأبطال الرمزي 📱';
  return W.find(word => word.section === number)?.section_name || `مغامرة الكلمات ${number} 🌈`;
}

function dayWords(number) {
  return W.filter(word => word.section === number).slice(0, 20);
}

function show(name) {
  if (roomRef && !roomExamCompleted && ['lesson', 'list'].includes(name)) {
    $('connectionStatus').textContent = 'الغرفة في وضع الامتحان: الشرح وقائمة الكلمات غير متاحين حتى تسليم المحاولة.';
    return;
  }
  if (examMode && !sessionSaved && name !== 'study') {
    disqualifyExam('محاولة مغادرة شاشة الامتحان');
    return;
  }
  mode = name;
  const ids = {
    days: 'days',
    lesson: 'lessonView',
    study: 'study',
    board: 'board',
    list: 'list'
  };
  Object.values(ids).forEach(id => { $(id).hidden = true; });
  $(ids[name]).hidden = false;

  $('t1').className = name === 'days' ? 'p' : '';
  $('t2').className = name === 'board' ? 'p' : '';
  $('t3').className = name === 'list' ? 'p' : '';

  if (name === 'days') renderDays();
  if (name === 'board') renderBoard();
  if (name === 'list') renderList();
}

function renderDays() {
  $('sectionGrid').innerHTML = Array.from({ length: 75 }, (_, index) => {
    const number = index + 1;
    const done = (localMe().days || []).includes(number);
    const count = dayWords(number).length;
    const prize = number === 5
      ? '<div class="prize">🍫 شارة كأس الشوكولاتة</div>'
      : number === 10 ? '<div class="prize">📱 شارة كارت الأبطال</div>' : '';
    return `<article class="box day-card">
      <div class="pill">القسم ${number} · ${count} كلمة</div>
      <h3>${esc(sectionTitle(number))}</h3>
      <p>${done ? '✅ أنهيت تحدي القسم' : 'الصبح شرح ومذاكرة — بالليل تحدي'}</p>
      ${prize}
      <div class="progress"><span style="width:${done ? 100 : 0}%"></span></div>
      <div class="day-actions">
        <button onclick="startLesson(${number})">🌞 شرح الصبح</button>
        <button class="p" onclick="startDay(${number})">🌙 تحدي الليل</button>
      </div>
    </article>`;
  }).join('');
}

function startLesson(number) {
  if ((examMode && !sessionSaved) || (roomRef && !roomExamCompleted)) {
    $('connectionStatus').textContent = 'الشرح غير متاح أثناء وجودك في غرفة الامتحان.';
    return;
  }
  activeDay = number;
  const list = dayWords(number);
  show('lesson');
  $('lessonView').innerHTML = `<div class="box">
    <div class="scoreline"><span class="pill">${esc(sectionTitle(number))}</span><span>شرح ${list.length} كلمة</span></div>
    <h2>🌞 وقت التعلّم — اقرأ واسمع وكرّر</h2>
    <p class="note">اقرأ الكلمة ومعناها والشرح والمثال. استخدم أزرار الصوت للاستماع.</p>
    <div class="lesson-list">${list.map((word, index) => `<article class="word-card">
      <div class="wordrow"><b>${index + 1}. ${esc(word.en)}</b><span>${esc(word.ar)}</span></div>
      <p class="tip">${esc(word.explain_ar || '')}</p>
      <p class="ex">${esc(word.ex || '')}</p>
      <p class="exar">${esc(word.ex_ar || '')}</p>
      <div class="row">
        <button onclick="say('${esc(word.id)}')">🔊 نطق الكلمة</button>
        <button onclick="speakAll('${esc(word.id)}')">🎧 اسمع الشرح والمثال</button>
      </div>
    </article>`).join('')}</div>
    <div class="row">
      <button class="p" onclick="startDay(${number})">🌙 أنا جاهز للتحدي</button>
      <button onclick="show('days')">رجوع للأقسام</button>
    </div>
  </div>`;
}

function examKeyFor(number) {
  return roomCode ? `vocab-exam-${roomCode}-${uid || 'guest'}` : '';
}

function beginRoomExam(number) {
  examMode = Boolean(roomRef && uid);
  examDisqualified = false;
  examViolationReason = '';
  examStartedAt = Date.now();
  examStateKey = examMode ? examKeyFor(number) : '';
  examExitKey = examStateKey ? `${examStateKey}-exit` : '';

  if (!examMode) return true;
  roomExamCompleted = false;
  try {
    const previous = JSON.parse(localStorage.getItem(examStateKey) || 'null');
    if (previous && previous.status === 'submitted') {
      $('connectionStatus').textContent = 'هذه المحاولة اكتملت بالفعل على هذا الجهاز ولا يمكن إعادتها.';
      return false;
    }
    if (previous && ['in_progress', 'disqualified'].includes(previous.status)) {
      $('connectionStatus').textContent = 'توجد محاولة امتحان سابقة غير مكتملة. استعدناها كحالة مقفلة؛ لن تبدأ محاولة جديدة.';
      examDisqualified = true;
      examViolationReason = 'محاولة سابقة غير مكتملة أو مغادرة غير مكتملة';
      activeDay = Number(previous.day) || number;
    }
    if (examExitKey && localStorage.getItem(examExitKey) === '1') {
      examDisqualified = true;
      examViolationReason = 'تم رصد محاولة مغادرة الصفحة أثناء الامتحان';
      localStorage.removeItem(examExitKey);
    }
    localStorage.setItem(examStateKey, JSON.stringify({
      status: 'in_progress', roomCode, uid, day: number, startedAt: examStartedAt,
      disqualified: examDisqualified, violation: examViolationReason
    }));
  } catch (error) {
    console.warn('تعذر حفظ حالة الامتحان محليًا:', error);
  }
  installExamGuards();
  return true;
}

function persistExamState(status = 'in_progress') {
  if (!examMode || !examStateKey) return;
  try {
    localStorage.setItem(examStateKey, JSON.stringify({
      status, roomCode, uid, day: activeDay, startedAt: examStartedAt,
      updatedAt: Date.now(), disqualified: examDisqualified,
      violation: examViolationReason, question: qi, correct: examDisqualified ? 0 : correct
    }));
  } catch (error) {
    console.warn('تعذر حفظ حالة الامتحان:', error);
  }
}

function disqualifyExam(reason) {
  if (!examMode || sessionSaved || examDisqualified) return;
  examDisqualified = true;
  examViolationReason = reason || 'مخالفة قواعد الامتحان';
  correct = 0;
  persistExamState('disqualified');
  if (mode === 'study' && quiz.length) finishDay();
}

function installExamGuards() {
  if (examListenersInstalled) return;
  examListenersInstalled = true;
  const style = document.createElement('style');
  style.id = 'secure-exam-style';
  style.textContent = `body.exam-active #study, body.exam-active #study * { -webkit-user-select:none !important; user-select:none !important; } body.exam-active #study input, body.exam-active #study textarea { user-select:text !important; }`;
  document.head.appendChild(style);

  document.addEventListener('copy', event => {
    if (examMode && !sessionSaved && mode === 'study') {
      event.preventDefault();
      disqualifyExam('محاولة نسخ محتوى الامتحان');
    }
  }, true);
  document.addEventListener('contextmenu', event => {
    if (examMode && !sessionSaved && mode === 'study') event.preventDefault();
  }, true);
  document.addEventListener('keydown', event => {
    if (examMode && !sessionSaved && mode === 'study' &&
        (event.ctrlKey || event.metaKey) && ['c', 'x'].includes(event.key.toLowerCase())) {
      event.preventDefault();
      disqualifyExam('محاولة استخدام اختصار النسخ أو القص أثناء الامتحان');
    }
  }, true);
  window.addEventListener('beforeunload', event => {
    if (examMode && !sessionSaved && mode === 'study') {
      try { localStorage.setItem(examExitKey, '1'); examExitAttemptPending = true; } catch (_) {}
      event.preventDefault();
      event.returnValue = '';
    }
  });
  history.pushState({ secureExam: true }, '', location.href);
  window.addEventListener('popstate', () => {
    if (examMode && !sessionSaved && mode === 'study') {
      history.pushState({ secureExam: true }, '', location.href);
      disqualifyExam('محاولة الرجوع للخلف أثناء الامتحان');
    }
  });
  window.addEventListener('focus', () => {
    // If the browser's leave-page confirmation was cancelled, clear the marker.
    if (examExitAttemptPending && examExitKey) {
      try { localStorage.removeItem(examExitKey); } catch (_) {}
      examExitAttemptPending = false;
    }
  });
  document.body.classList.add('exam-active');
}

function startDay(number) {
  activeDay = number;
  if (roomRef && !beginRoomExam(number)) return;
  if (!roomRef) {
    examMode = false;
    examDisqualified = false;
    examViolationReason = '';
    document.body.classList.remove('exam-active');
  }
  quiz = shuffle(dayWords(activeDay));
  qi = 0;
  correct = 0;
  answered = false;
  sessionSaved = false;
  persistExamState();
  publishLive(true);
  show('study');
  if (examDisqualified) finishDay();
  else renderQuestion();
}

function renderQuestion() {
  const host = $('study');
  if (qi >= quiz.length) {
    finishDay();
    return;
  }
  const word = quiz[qi];
  const options = shuffle([word, ...shuffle(W.filter(item => item.id !== word.id)).slice(0, 3)]);
  host.innerHTML = `<div class="box">
    <div class="scoreline">
      <span class="pill">${esc(sectionTitle(activeDay))}</span>
      <span>السؤال ${qi + 1} من ${quiz.length}</span>
      <span>صح: ${correct}</span>
    </div>
    <div class="progress"><span style="width:${qi / Math.max(quiz.length, 1) * 100}%"></span></div>
    <div class="question">${esc(word.en)}</div>
    ${examMode ? '<p class="note" style="text-align:center">🔒 وضع الامتحان: النطق والشرح والنسخ معطّلة.</p>' : `<div class="row"><button onclick="say('${esc(word.id)}')">🔊 اسمع الكلمة</button><button onclick="speakAll('${esc(word.id)}')">🎭 اسمع الشرح</button></div>`}
    <p style="text-align:center">اختار المعنى الصحيح:</p>
    <div class="answers">${options.map(option => `<button data-id="${esc(option.id)}" onclick="answer('${esc(word.id)}','${esc(option.id)}',this)">${esc(option.ar)}</button>`).join('')}</div>
    <p id="feedback" class="note" style="text-align:center;min-height:24px"></p>
    <div class="row">
      <button id="next" class="p" disabled onclick="nextQuestion()">السؤال التالي ←</button>
      ${examMode ? '<span class="note">لا تغلق الصفحة حتى تسليم الامتحان</span>' : `<button onclick="show('days')">خروج للأقسام</button>`}
    </div>
  </div>`;
}

function answer(correctId, chosenId, button) {
  if (answered) return;
  answered = true;
  const buttons = [...document.querySelectorAll('.answers button')];
  buttons.forEach(item => {
    item.disabled = true;
    if (item.dataset.id === correctId) item.classList.add('correct');
  });
  const isCorrect = chosenId === correctId;
  if (isCorrect) {
    correct++;
    $('feedback').textContent = 'إجابة صحيحة! أحسنت 🌟';
  } else {
    const correctWord = W.find(word => word.id === correctId);
    $('feedback').textContent = examMode ? 'إجابة غير صحيحة.' : `المعنى الصحيح: ${correctWord?.ar || ''}`;
    button.classList.add('wrong');
  }
  $('next').disabled = false;
  persistExamState();
  stats();
  publishLive(false);
}

function nextQuestion() {
  if (!answered) return;
  qi++;
  answered = false;
  renderQuestion();
}

function finishDay() {
  if (sessionSaved) return;
  const me = localMe();
  const finalCorrect = examDisqualified ? 0 : correct;
  me.correct += finalCorrect;
  me.points += finalCorrect;
  if (!me.days.includes(activeDay)) me.days.push(activeDay);
  save();
  sessionSaved = true;
  if (examMode) {
    persistExamState('submitted');
    roomExamCompleted = true;
  }
  stats();
  publishLive(false);
  const reward = activeDay === 5
    ? '🍫 حصلت على شارة كأس الشوكولاتة!'
    : activeDay === 10 ? '📱 حصلت على شارة كارت الأبطال!' : '';
  $('study').innerHTML = `<div class="box cardx">
    <div class="winner">${correct >= 16 ? '🏆 أداء بطل!' : correct >= 10 ? '👏 شغل جميل!' : '💪 كمل تدريب وهتتحسن!'}</div>
    <h2>${esc(current)} خلص ${esc(sectionTitle(activeDay))}</h2>
    <div class="question">${finalCorrect} / ${quiz.length}</div>
    <p>${examDisqualified ? `تم اعتماد صفر بسبب مخالفة: ${esc(examViolationReason)}.` : `جمعت ${finalCorrect} نقطة جديدة.`}</p>
    <p class="prize">${examDisqualified ? 'تم إغلاق محاولة الامتحان.' : reward}</p>
    <button class="p" onclick="leaveFinishedExam()">الرجوع للأقسام</button>
    ${examMode ? '' : `<button onclick="startDay(${activeDay})">إعادة التحدي</button>`}
  </div>`;
}

function leaveFinishedExam() {
  examMode = false;
  document.body.classList.remove('exam-active');
  show('days');
}

function allScoreRows() {
  if (roomRef) {
    return Object.entries(remotePlayers).map(([playerUid, player]) => ({
      uid: playerUid,
      name: player?.name || 'لاعب',
      points: Number(player?.points) || 0,
      correct: Number(player?.correct) || 0,
      roundCorrect: Number(player?.roundCorrect) || 0,
      roundTotal: Number(player?.roundTotal) || 0,
      days: Number(player?.days) || 0
    }));
  }
  return Object.entries(scores).map(([name, score]) => ({
    uid: `local:${name}`,
    name,
    points: Number(score?.points) || 0,
    correct: Number(score?.correct) || 0,
    roundCorrect: 0,
    roundTotal: 0,
    days: Array.isArray(score?.days) ? score.days.length : 0
  }));
}

function renderLive() {
  const rows = allScoreRows().sort((a, b) =>
    (b.points - a.points) || (b.roundCorrect - a.roundCorrect)
  );
  $('liveRoomLabel').textContent = roomCode ? `الغرفة ${roomCode}` : 'نتائج هذا الجهاز';
  $('liveBar').innerHTML = rows.length
    ? rows.map((player, index) => `<div class="liveplayer ${player.uid === uid ? 'me' : ''}">
        <b>${index === 0 ? '👑 ' : ''}${esc(player.name)}</b>
        <span>${player.points} نقطة</span>
        <small>الجولة: ${player.roundCorrect}/${player.roundTotal}</small>
      </div>`).join('')
    : '<span class="note">ابدأوا التحدي لعرض النتائج هنا.</span>';
}

function renderBoard() {
  const rows = allScoreRows().sort((a, b) => b.points - a.points);
  $('leaderboard').innerHTML = rows.map((player, index) =>
    `<div class="box wordrow">
      <span class="rank">${index + 1}.</span>
      <b>${esc(player.name)}</b>
      <span>${player.points} نقطة · ${player.days} أقسام</span>
      <small>الجولة الحالية ${player.roundCorrect}/${player.roundTotal}</small>
    </div>`
  ).join('') || '<div class="box">لسه مفيش نقاط. ابدأوا التحدي!</div>';
}

function renderList() {
  const topics = [...new Map(W.map(word => [word.topic, word.topic_ar]))];
  $('tp').innerHTML = '<option value="">كل المواضيع</option>' +
    topics.map(([english, arabic]) => `<option value="${esc(english)}">${esc(arabic || english)}</option>`).join('');
  const query = $('q').value.trim().toLowerCase();
  const topic = $('tp').value;
  $('ls').innerHTML = W.filter(word =>
    (!topic || word.topic === topic) &&
    (!query || word.en.toLowerCase().includes(query) || word.ar.includes(query))
  ).slice(0, 100).map(word => `<div class="box">
    <div class="wordrow"><b>${esc(word.en)}</b><span>${esc(word.ar)}</span></div>
    <p class="ex">${esc(word.ex || '')}</p>
    <p class="exar">${esc(word.ex_ar || '')}</p>
    <p class="tip">${esc(word.explain_ar || '')}</p>
    <div class="row">
      <button onclick="say('${esc(word.id)}')">🔊 نطق</button>
      <button onclick="speakAll('${esc(word.id)}')">🎭 شرح بالصوت</button>
    </div>
  </div>`).join('') || '<div class="box">مفيش نتائج.</div>';
}

function configured() {
  const config = window.firebaseConfig;
  return Boolean(config && config.apiKey && config.projectId && config.databaseURL &&
    config.apiKey !== 'YOUR_API_KEY');
}

function makeRoomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  if (window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
    return [...bytes].map(byte => alphabet[byte % alphabet.length]).join('');
  }
  return Array.from({ length: 8 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
}

function livePayload(reset = false) {
  const me = localMe();
  const unsavedCorrect = sessionSaved ? 0 : correct;
  return {
    uid,
    name: current,
    points: me.points + unsavedCorrect,
    correct: me.correct + unsavedCorrect,
    roundCorrect: reset ? 0 : correct,
    roundTotal: reset ? 0 : Math.min(quiz.length || 20, qi + (answered ? 1 : 0)),
    days: me.days.length,
    updatedAt: Date.now()
  };
}

function publishLive(reset = false) {
  if (!roomRef || !uid) {
    renderLive();
    return;
  }
  const payload = livePayload(reset);
  roomRef.child(uid).update(payload).catch(error => {
    console.error('فشل تحديث نتيجة اللاعب:', error);
    $('connectionStatus').textContent = 'الاتصال موجود لكن تعذر حفظ النتيجة. راجع قواعد قاعدة البيانات.';
  });
}

async function connectRoom(code) {
  if (!configured()) {
    $('connectionStatus').textContent = 'إعدادات Firebase غير مكتملة في config.js.';
    return;
  }
  const normalized = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-Z0-9]{6,12}$/.test(normalized)) {
    $('connectionStatus').textContent = 'كود الغرفة لازم يكون من 6 إلى 12 حرفًا أو رقمًا.';
    return;
  }

  $('connectionStatus').textContent = '⏳ جاري الاتصال بالغرفة والتحقق من الحفظ...';
  try {
    if (!window.firebase?.apps?.length) firebase.initializeApp(window.firebaseConfig);
    const credential = await firebase.auth().signInAnonymously();
    uid = credential.user.uid;
    localStorage.setItem('vocab-player-uid', uid);
    db = firebase.database();

    if (roomRef && roomListener) roomRef.off('value', roomListener);
    roomCode = normalized;
    roomExamCompleted = false;
    try {
      const priorExam = JSON.parse(localStorage.getItem(examKeyFor(1)) || 'null');
      roomExamCompleted = Boolean(priorExam && priorExam.status === 'submitted');
    } catch (_) {}
    roomRef = db.ref(`rooms/${roomCode}/players`);
    remotePlayers = {};

    // Register this device's player first; room reads are allowed only after this record exists.
    await roomRef.child(uid).update(livePayload(true));

    roomListener = snapshot => {
      remotePlayers = snapshot.val() || {};
      renderLive();
      if (mode === 'board') renderBoard();
    };
    roomRef.on('value', roomListener, error => {
      console.error('خطأ قراءة الغرفة:', error);
      $('connectionStatus').textContent = 'تعذر قراءة الغرفة. تأكد من الكود وقواعد Firebase.';
    });

    $('roomCode').value = roomCode;
    $('connectionStatus').textContent = '🟢 تم الاتصال وحفظ سجل اللاعب. الغرفة تعمل بوضع الامتحان عند بدء التحدي.';
    if (mode === 'study' && !sessionSaved) startDay(activeDay);
    else if (mode === 'lesson' || mode === 'list') show('days');
    save();
    renderLive();
  } catch (error) {
    console.error('Firebase room connection failed:', error);
    roomRef = null;
    roomListener = null;
    remotePlayers = {};
    $('connectionStatus').textContent =
      'تعذر الاتصال أو حفظ سجل اللاعب. راجع الإنترنت وإعدادات Firebase وقواعد قاعدة البيانات.';
    renderLive();
  }
}

$('player').onchange = event => {
  current = event.target.value;
  save();
  stats();
  renderDays();
  publishLive(true);
};

$('addPlayer').onclick = () => {
  const name = $('newPlayer').value.trim().slice(0, 32);
  if (!name) return;
  if (!players.includes(name)) players.push(name);
  current = name;
  $('newPlayer').value = '';
  save();
  syncPlayers();
  renderDays();
  publishLive(true);
};

$('createRoom').onclick = () => {
  const code = makeRoomCode();
  $('roomCode').value = code;
  connectRoom(code);
};

$('joinRoom').onclick = () => connectRoom($('roomCode').value.trim());

$('copyRoom').onclick = async () => {
  if (!roomCode) {
    $('connectionStatus').textContent = 'أنشئ غرفة أو انضم إلى غرفة أولًا.';
    return;
  }
  try {
    await navigator.clipboard.writeText(roomCode);
    $('connectionStatus').textContent = 'تم نسخ كود الغرفة. شاركه مع الشخص الذي تريد اللعب معه فقط.';
  } catch {
    $('connectionStatus').textContent = `انسخ الكود يدويًا: ${roomCode}`;
  }
};

$('t1').onclick = () => show('days');
$('t2').onclick = () => show('board');
$('t3').onclick = () => show('list');
$('q').oninput = renderList;
$('tp').onchange = renderList;
$('th').onclick = () => {
  const root = document.documentElement;
  const theme = root.dataset.theme ||
    (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  root.dataset.theme = theme === 'dark' ? 'light' : 'dark';
};

fetch('words.json')
  .then(response => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  })
  .then(words => {
    if (!Array.isArray(words) || words.length !== 1500) {
      throw new Error('ملف الكلمات لا يحتوي على 1500 مدخل بالضبط.');
    }
    if (words.some((word, index) => word.section !== Math.floor(index / 20) + 1)) {
      throw new Error('ترتيب الأقسام في ملف الكلمات غير صحيح.');
    }
    W = words;
    syncPlayers();
    show('days');
    renderLive();
    if (roomCode) connectRoom(roomCode);
  })
  .catch(error => {
    console.error('تعذر تحميل الكلمات:', error);
    $('days').innerHTML = '<div class="box">تعذر تحميل الكلمات. تأكد من رفع ملف words.json بجوار index.html.</div>';
  });
