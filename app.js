const $ = id => document.getElementById(id);

let W = [];
let players = [];
let scores = {};
let current = '';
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
let soundEnabled = true;
let audioContext = null;

try {
  const saved = JSON.parse(localStorage.getItem('vocab-game-v2') || '{}');
  players = Array.isArray(saved.players) ? saved.players : players;
  scores = saved.scores && typeof saved.scores === 'object' ? saved.scores : {};
  current = players.includes(saved.current) ? saved.current : (players[0] || '');
  roomCode = saved.roomCode || new URLSearchParams(location.search).get('room') || '';
} catch (error) {
  console.warn('تعذر قراءة التقدم المحلي السابق:', error);
}

const save = () => localStorage.setItem('vocab-game-v2', JSON.stringify({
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
  if (!('speechSynthesis' in window) || !text) return;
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
  const word = W.find(item => item.id === id);
  if (word) tts(word.en, 'en-US');
}

function speakAll(id) {
  const word = W.find(item => item.id === id);
  if (!word || !('speechSynthesis' in window)) return;
  const sequence = [
    [word.en, 'en-US'],
    [word.ar, 'ar-EG'],
    [word.ex, 'en-US'],
    [word.ex_ar || '', 'ar-EG'],
    [friendlyExplanation(word), 'ar-EG']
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

function friendlyExplanation(word) {
  const original = String(word.explain_ar || '').trim();
  const genericTail = 'دي كلمة بنستخدمها وإحنا بنتكلم عن الموضوع ده في الحياة اليومية.';
  if (original && !original.includes(genericTail)) return original;
  const type = ({
    n: 'اسم بنستخدمه للإشارة إلى شخص أو شيء أو فكرة',
    v: 'فعل يعبّر عن عمل أو حدث',
    adj: 'صفة بتوصف شخصًا أو شيئًا',
    adv: 'كلمة بتوضح طريقة حدوث الفعل أو وقته أو مكانه',
    pron: 'ضمير بيحل محل الاسم',
    prep: 'حرف جر بيوضح العلاقة بين الكلمات',
    conj: 'أداة ربط بتوصل بين الكلمات أو الجمل'
  })[String(word.pos || '').toLowerCase()] || 'كلمة لها استخدام في الكلام اليومي';
  const topic = word.topic_ar || word.topic || 'المواقف اليومية';
  const example = word.ex_ar ? `\n\nفي المثال: «${word.ex_ar}» هتشوف استخدامها داخل جملة كاملة.` : '';
  return `كلمة ${word.en} معناها «${word.ar}». هي ${type}، وهنقابلها كثير وإحنا بنتكلم عن ${topic}. حاول تربط معناها بالموقف الموجود في المثال عشان تفتكرها بسهولة.${example}`;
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
  $('player').value = current;
  stats();
}

function leader() {
  return allScoreRows().sort((a, b) => b.points - a.points)[0]?.name || '';
}

const SECTION_NAMES = [
    'بداية الحكاية',
    'كنز المفردات',
    'خطوة للأمام',
    'عالم المعرفة',
    'أبطال اللغة',
    'مغامرة جديدة',
    'طريق التميز',
    'نجوم الإنجليزية',
    'تحدي العباقرة',
    'قمة المستوى',
    'سر الكلمات',
    'رحلة المحترفين',
    'عقول لامعة',
    'مملكة المعاني',
    'فرسان اللغة',
    'سباق المعرفة',
    'مفاتيح النجاح',
    'أصدقاء الإنجليزية',
    'طاقة الأبطال',
    'مغامرة القمة',
    'كنز التعبيرات',
    'عالم المحادثة',
    'مهارة وثقة',
    'تحدي النجوم',
    'بوابة التفوق',
    'قوة المفردات',
    'رحلة الإتقان',
    'أبطال اليوم',
    'مستوى جديد',
    'طريق البطولة',
    'لغة بلا حدود',
    'صناع النجاح',
    'ذكاء الكلمات',
    'مغامرة الألفاظ',
    'نخبة المتعلمين',
    'سباق الطلاقة',
    'مفردات ذهبية',
    'محطة التميز',
    'تحدي العقول',
    'قمة الأبطال',
    'أسرار الإنجليزية',
    'رحلة الثقة',
    'مفاتيح الطلاقة',
    'أصدقاء الكلمات',
    'مستوى المحترفين',
    'عالم التحديات',
    'فرسان المفردات',
    'طريق الإبداع',
    'مغامرة النخبة',
    'أبطال المعاني',
    'قوة التعبير',
    'تحدي الطلاقة',
    'رحلة الألف كلمة',
    'نجوم المستقبل',
    'مملكة الإنجليزية',
    'سباق الأبطال',
    'كنز المعرفة',
    'مستوى الأساطير',
    'بوابة الاحتراف',
    'أبطال بلا حدود',
    'قمة المفردات',
    'مغامرة النجاح',
    'عالم الإتقان',
    'تحدي القمة',
    'نجوم اللغة',
    'طريق الأساطير',
    'مفاتيح العالم',
    'فرسان الطلاقة',
    'المرحلة الذهبية',
    'أبطال English Champions',
    'الختام الكبير',
    'أسطورة المفردات',
    'قمة الأبطال الكبرى',
    'الإنجاز العظيم',
    'أسطورة الأبطال'
];

function prizeForSection(number) {
  if (number % 10 !== 0) return null;
  const prizes = [
    { icon: '🍫', name: 'تحدي الشوكولاتة الرمزي' },
    { icon: '🧃', name: 'تحدي العصير الرمزي' },
    { icon: '📱', name: 'تحدي كارت الشحن الرمزي' }
  ];
  return prizes[(number / 10 - 1) % prizes.length];
}

function sectionTitle(number) {
  return SECTION_NAMES[number - 1] || `مغامرة الأبطال ${number}`;
}

function dayWords(number) {
  return W.filter(word => word.section === number).slice(0, 20);
}

function show(name) {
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
    const prizeInfo = prizeForSection(number);
    const prize = prizeInfo ? `<div class="prize">🎁 بعد هذا القسم: ${prizeInfo.icon} ${esc(prizeInfo.name)}</div>` : '';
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
  activeDay = number;
  const list = dayWords(number);
  show('lesson');
  $('lessonView').innerHTML = `<div class="box">
    <div class="scoreline"><span class="pill">${esc(sectionTitle(number))}</span><span>شرح ${list.length} كلمة</span></div>
    <h2>🌞 وقت التعلّم — اقرأ واسمع وكرّر</h2>
    <p class="note">اقرأ الكلمة ومعناها والشرح والمثال. استخدم أزرار الصوت للاستماع.</p>
    <div class="lesson-list">${list.map((word, index) => `<article class="word-card">
      <div class="wordrow"><b>${index + 1}. ${esc(word.en)}</b><span>${esc(word.ar)}</span></div>
      <p class="tip">${esc(friendlyExplanation(word))}</p>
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

function startDay(number) {
  activeDay = number;
  quiz = shuffle(dayWords(number));
  qi = 0;
  correct = 0;
  answered = false;
  sessionSaved = false;
  publishLive(true);
  show('study');
  renderQuestion();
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
    <p style="text-align:center">اختار المعنى الصحيح:</p>
    <div class="answers">${options.map(option => `<button data-id="${esc(option.id)}" onclick="answer('${esc(word.id)}','${esc(option.id)}',this)">${esc(option.ar)}</button>`).join('')}</div>
    <p id="feedback" class="note" style="text-align:center;min-height:24px"></p>
    <div class="row">
      <button id="next" class="p" disabled onclick="nextQuestion()">السؤال التالي ←</button>
      <button onclick="show('days')">خروج للأقسام</button>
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
    $('feedback').textContent = `المعنى الصحيح: ${correctWord?.ar || ''}`;
    button.classList.add('wrong');
  }
  $('next').disabled = false;
  stats();
  publishLive(false);
}

function nextQuestion() {
  if (!answered) return;
  qi++;
  answered = false;
  renderQuestion();
}

function playOriginalTune(kind) {
  if (!soundEnabled) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    audioContext = audioContext || new AudioCtx();
    if (audioContext.state === 'suspended') audioContext.resume();
    const happy = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    const comic = [392, 349.23, 311.13, 261.63, 349.23];
    const gentle = [440, 392, 349.23, 392];
    const notes = kind === 'perfect' ? happy : kind === 'comic' ? comic : gentle;
    const startAt = audioContext.currentTime + 0.04;
    notes.forEach((frequency, index) => {
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = kind === 'perfect' ? 'triangle' : 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, startAt + index * 0.19);
      gain.gain.exponentialRampToValueAtTime(0.12, startAt + index * 0.19 + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + index * 0.19 + 0.17);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(startAt + index * 0.19);
      oscillator.stop(startAt + index * 0.19 + 0.18);
    });
  } catch (error) {
    console.warn('تعذر تشغيل المؤثر الصوتي:', error);
  }
}

function replayCelebration() {
  const kind = correct === 20 ? 'perfect' : correct === 0 ? 'gentle' : 'comic';
  playOriginalTune(kind);
  if (correct === 20) tts(`مبروك يا ${current}! جبت الدرجة النهائية عشرين من عشرين.`, 'ar-EG');
  else if (correct === 0) tts(`ولا يهمك يا ${current}، المحاولة القادمة أفضل.`, 'ar-EG');
  else tts(`أحسنت يا ${current}، نتيجتك ${correct} من عشرين. حاول تكسر رقمك المرة القادمة.`, 'ar-EG');
}

function finishDay() {
  const me = localMe();
  me.correct += correct;
  me.points += correct;
  if (!me.days.includes(activeDay)) me.days.push(activeDay);
  save();
  sessionSaved = true;
  stats();
  publishLive(false);
  const prizeInfo = prizeForSection(activeDay);
  const prize = prizeInfo
    ? `<div class="prize-banner"><b>🎁 وصلت لتحدي المكافأة!</b><br>${prizeInfo.icon} ${esc(prizeInfo.name)} — شارة رمزية داخل المنصة فقط.</div>`
    : '';
  const perfect = correct === 20;
  const heading = perfect ? '🏆 مبرووووك يا بطل!' : correct === 0 ? '💪 بداية جديدة!' : '😄 أوووه! فاتتك كام نقطة';
  const message = perfect
    ? `يا ${current}، جبت الدرجة النهائية! تستحق الاحتفال.`
    : correct === 0 ? 'ولا يهمك، راجع الشرح وجرب مرة تانية.' : 'مفيش خاسر هنا؛ دي فرصة تكسر نتيجتك المرة الجاية!';
  $('study').innerHTML = `<div class="celebration">
    <div class="winner">${heading}</div>
    <div class="score-final">${correct} / ${quiz.length}</div>
    <h2>${esc(current)} — ${esc(sectionTitle(activeDay))}</h2>
    <p>${esc(message)}</p>
    <p>جمعت ${correct} نقطة جديدة.</p>
    ${prize}
    <div class="celebrate-actions">
      <button class="p" onclick="replayCelebration()">🔊 إعادة التهنئة والمؤثر</button>
      <button onclick="toggleCelebrationSound(this)">${soundEnabled ? '🔇 كتم الصوت' : '🔊 تشغيل الصوت'}</button>
      <button onclick="show('days')">الرجوع للأقسام</button>
    </div>
  </div>`;
  replayCelebration();
}

function toggleCelebrationSound(button) {
  soundEnabled = !soundEnabled;
  if (!soundEnabled && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  button.textContent = soundEnabled ? '🔇 كتم الصوت' : '🔊 تشغيل الصوت';
  if (soundEnabled) replayCelebration();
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
    <p class="tip">${esc(friendlyExplanation(word))}</p>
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
  const epoch = resetEpoch;
  try {
    if (!window.firebase?.apps?.length) firebase.initializeApp(window.firebaseConfig);
    const credential = await firebase.auth().signInAnonymously();
    if (epoch !== resetEpoch) return; // central reset happened while connecting
    uid = credential.user.uid;
    localStorage.setItem('vocab-player-uid', uid);
    db = firebase.database();

    if (roomRef && roomListener) roomRef.off('value', roomListener);
    roomCode = normalized;
    roomRef = db.ref(`rooms/${roomCode}/players`);
    remotePlayers = {};

    // Register this device's player first; room reads are allowed only after this record exists.
    await roomRef.child(uid).update(livePayload(true));
    if (epoch !== resetEpoch) return;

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
    $('connectionStatus').textContent = '🟢 تم الاتصال وحفظ سجل اللاعب. النتائج ستتحدث لحظيًا.';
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


/* ==========================================================================
   Central reset (admin-triggered).
   - Admin raises the number at  meta/resetVersion  (Firebase Console or tools/admin-reset.js).
   - Clients can only READ it (see database.rules.json); nobody can write it from the site.
   - A device compares it with the number saved locally and, if the central one is newer,
     clears ONLY this game's localStorage keys. It never deletes Firebase data or accounts.
   ========================================================================== */
const RESET_VERSION_KEY = 'vocab-reset-version';
const GAME_STORAGE_KEYS = ['vocab-game-v1', 'vocab-game-v2', 'vocab-player-uid'];
const DEFAULT_CONNECTION_TEXT = $('connectionStatus').textContent;
let resetEpoch = 0;
let resetCheckRunning = false;

function hasLocalGameData() {
  try { return GAME_STORAGE_KEYS.some(key => localStorage.getItem(key) !== null); }
  catch { return false; }
}

function showResetNotice(text) {
  $('resetNoticeText').textContent = text;
  $('resetNotice').hidden = false;
}

function applyCentralReset() {
  resetEpoch++;
  if (roomRef && roomListener) { try { roomRef.off('value', roomListener); } catch {} }
  roomRef = null; roomListener = null; remotePlayers = {};
  GAME_STORAGE_KEYS.forEach(key => { try { localStorage.removeItem(key); } catch {} });
  players = []; scores = {}; current = ''; roomCode = ''; uid = '';
  quiz = []; qi = 0; correct = 0; answered = false; sessionSaved = false; activeDay = 1;
  // Local sign-out only: the anonymous account is NOT deleted, this device just gets a fresh one next time.
  try { if (window.firebase?.apps?.length) firebase.auth().signOut().catch(() => {}); } catch {}
  try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch {}
  try {
    const url = new URL(location.href);
    if (url.searchParams.has('room')) { url.searchParams.delete('room'); history.replaceState(null, '', url); }
  } catch {}
  $('roomCode').value = '';
  $('connectionStatus').textContent = DEFAULT_CONNECTION_TEXT;
  renderLive();
  $('appMain').hidden = true;
  $('entryGate').hidden = false;
  $('entryName').value = '';
  $('entryError').textContent = '';
}

function checkCentralReset() {
  if (resetCheckRunning || !configured() || !window.firebase) return Promise.resolve();
  try {
    if (!firebase.apps.length) firebase.initializeApp(window.firebaseConfig);
  } catch (error) {
    console.warn('تعذر تهيئة Firebase لفحص إعادة الضبط:', error);
    return Promise.resolve();
  }
  resetCheckRunning = true;
  const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 8000));
  return Promise.race([firebase.database().ref('meta/resetVersion').once('value'), timeout])
    .then(snapshot => {
      const remote = Math.floor(Number(snapshot.val()));
      if (!Number.isFinite(remote) || remote < 0) return;
      const stored = Math.floor(Number(localStorage.getItem(RESET_VERSION_KEY))) || 0;
      if (remote <= stored) return;
      const hadData = hasLocalGameData();
      localStorage.setItem(RESET_VERSION_KEY, String(remote)); // saved first => never repeats
      if (hadData) {
        applyCentralReset();
        showResetNotice('🔄 أصدرت الإدارة إعادة ضبط جديدة. تم مسح بيانات اللعبة المحفوظة على هذا الجهاز (الأسماء والنقاط وكود الغرفة)، ويمكنك البدء من جديد.');
      }
    })
    .catch(error => console.warn('تعذر فحص إعادة الضبط المركزي (سيُعاد الفحص عند عودة الاتصال):', error.message))
    .finally(() => { resetCheckRunning = false; });
}

function watchCentralReset() {
  if (!configured() || !window.firebase) return;
  try {
    if (!firebase.apps.length) firebase.initializeApp(window.firebaseConfig);
    // fires on first connection and again after every reconnection
    firebase.database().ref('.info/connected').on('value', snapshot => {
      if (snapshot.val() === true) checkCentralReset();
    });
  } catch (error) {
    console.warn('تعذر تشغيل مراقبة إعادة الضبط:', error);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkCentralReset(); });
}

$('resetNoticeClose').onclick = () => { $('resetNotice').hidden = true; };

function enterWithName(rawName) {
  const name = String(rawName || '').trim().replace(/\s+/g, ' ').slice(0, 32);
  if (name.length < 2) {
    $('entryError').textContent = 'اكتب اسمًا من حرفين على الأقل.';
    return;
  }
  if (!players.includes(name)) players.push(name);
  current = name;
  save();
  $('entryError').textContent = '';
  $('entryGate').hidden = true;
  $('appMain').hidden = false;
  syncPlayers();
  show('days');
}

$('enterApp').onclick = () => enterWithName($('entryName').value);
$('entryName').addEventListener('keydown', event => {
  if (event.key === 'Enter') enterWithName($('entryName').value);
});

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
  const theme = root.dataset.theme || 'dark';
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
    if (current && players.includes(current)) {
      $('entryGate').hidden = true;
      $('appMain').hidden = false;
      syncPlayers();
      show('days');
      renderLive();
      if (roomCode) connectRoom(roomCode);
    } else {
      $('entryGate').hidden = false;
      $('appMain').hidden = true;
      $('entryName').focus();
    }
    watchCentralReset();
  })
  .catch(error => {
    console.error('تعذر تحميل الكلمات:', error);
    $('days').innerHTML = '<div class="box">تعذر تحميل الكلمات. تأكد من رفع ملف words.json بجوار index.html.</div>';
  });
