// ==========================================
function safeReadStorage(key) {
  try {
    return window.localStorage.getItem(key);
  } catch (e) {
    return null;
  }
}
function safeWriteStorage(key, val) {
  try {
    window.localStorage.setItem(key, val);
  } catch (e) {}
}
function safeRemoveStorage(key) {
  try {
    window.localStorage.removeItem(key);
  } catch (e) {}
}

// ==========================================
// TRẠNG THÁI TOÀN CỤC CỦA ỨNG DỤNG
// ==========================================
let curriculum = [];
let activeSection = "vocab"; // 'vocab' | 'sentence'
let currentLessonId = "lesson_1";

// Chế độ từng phân hệ
let vocabMode = "zh-to-vi"; // 'zh-to-vi' | 'vi-to-zh' | 'listen-to-vi'
let sentenceMode = "word-order"; // 'word-order' | 'meaning-choice' | 'vi-to-zh'
let sentenceTypingMode = false;

// Tùy chọn hiển thị
let hanziOnlyMode = false;
let showPinyin = true;
let showPos = true;
let enableAudio = true;
let savedDisplayPrefs = { pinyin: true, pos: true, audio: true };

// State phiên làm bài Từ vựng
let vocabSession = {
  questions: [],
  index: 0,
  correct: 0,
  wrong: 0,
  streak: 0,
  maxStreak: 0,
  wrongItems: [],
  answered: false,
  isRetry: false,
};

// State phiên làm bài Học câu
let sentenceSession = {
  questions: [],
  index: 0,
  correct: 0,
  wrong: 0,
  streak: 0,
  maxStreak: 0,
  wrongItems: [],
  answered: false,
  isRetry: false,
  bankTokens: [], // [{ id, text, pinyin, used }]
  selectedIds: [], // [tokenId, ...]
};

let manageEditingLessonId = null;

// ==========================================
// KHỞI TẠO & CHUẨN HÓA DỮ LIỆU
// ==========================================
function normalizeCurriculum(rawList) {
  if (!Array.isArray(rawList) || rawList.length === 0) {
    throw new Error("Curriculum data is not a non-empty array.");
  }
  return rawList.map((lesson) => ({
    id: lesson.id,
    shortName:
      typeof lesson.shortName === "string" && lesson.shortName.trim()
        ? lesson.shortName
        : lesson.title.split(":")[0].trim(),
    title: lesson.title,
    words: (lesson.words || []).map((w, idx) => ({
      uid: `${lesson.id}_w_${idx}_${w.hanzi}`,
      hanzi: w.hanzi,
      pinyin: w.pinyin || "",
      pos: w.pos || "",
      meaning: w.meaning,
    })),
    sentences: (lesson.sentences || []).map((s, idx) => {
      const tokens =
        Array.isArray(s.tokens) && s.tokens.length > 0
          ? s.tokens
          : splitHanziTokensFallback(s.hanzi || "");
      const fullHanzi = tokens.join("");
      return {
        uid: `${lesson.id}_s_${idx}_${fullHanzi}`,
        tokens,
        tokenPinyins: Array.isArray(s.tokenPinyins) ? s.tokenPinyins : [],
        hanzi: fullHanzi,
        pinyin: s.pinyin || "",
        meaning: s.meaning,
      };
    }),
  }));
}

function isValidCurriculum(rawList) {
  if (!Array.isArray(rawList) || rawList.length === 0) return false;

  return rawList.every((lesson) => {
    if (!lesson || typeof lesson !== "object") return false;
    if (typeof lesson.id !== "string" || !lesson.id.trim()) return false;
    if (typeof lesson.title !== "string" || !lesson.title.trim())
      return false;
    if (!Array.isArray(lesson.words) || !Array.isArray(lesson.sentences))
      return false;

    const validWords = lesson.words.every(
      (word) =>
        word &&
        typeof word.hanzi === "string" &&
        word.hanzi.trim() &&
        typeof word.meaning === "string",
    );
    const validSentences = lesson.sentences.every(
      (sentence) =>
        sentence &&
        ((typeof sentence.hanzi === "string" && sentence.hanzi.trim()) ||
          (Array.isArray(sentence.tokens) &&
            sentence.tokens.length > 0 &&
            sentence.tokens.every(
              (token) => typeof token === "string" && token.trim(),
            ))) &&
        typeof sentence.meaning === "string",
    );

    return validWords && validSentences;
  });
}

function splitHanziTokensFallback(text) {
  if (text.includes(" ")) {
    return text.split(/\s+/).filter(Boolean);
  }
  return Array.from(text).filter((ch) => ch.trim() !== "");
}

function initAppData() {
  const raw = safeReadStorage(STORAGE_KEY);
  let parsed = null;
  if (raw) {
    try {
      const data = JSON.parse(raw);
      if (isValidCurriculum(data)) {
        parsed = data;
      }
    } catch (e) {
      parsed = null;
    }
  }
  if (!parsed) {
    parsed = JSON.parse(JSON.stringify(DEFAULT_CURRICULUM));
    safeWriteStorage(STORAGE_KEY, JSON.stringify(parsed));
  }
  curriculum = normalizeCurriculum(parsed);
  if (
    currentLessonId !== "ALL" &&
    !curriculum.some((l) => l.id === currentLessonId)
  ) {
    currentLessonId = "lesson_1";
  }
}

function persistCurriculum() {
  const serializable = curriculum.map((l) => ({
    id: l.id,
    shortName: l.shortName,
    title: l.title,
    words: l.words.map(({ hanzi, pinyin, pos, meaning }) => ({
      hanzi,
      pinyin,
      pos,
      meaning,
    })),
    sentences: l.sentences.map(
      ({ tokens, tokenPinyins, pinyin, meaning }) => ({
        tokens,
        tokenPinyins,
        pinyin,
        meaning,
      }),
    ),
  }));
  safeWriteStorage(STORAGE_KEY, JSON.stringify(serializable));
}

function getLessonWords(lessonId) {
  if (lessonId === "ALL")
    return curriculum.reduce((acc, l) => acc.concat(l.words), []);
  const found = curriculum.find((l) => l.id === lessonId);
  return found ? found.words : [];
}

function getLessonSentences(lessonId) {
  if (lessonId === "ALL")
    return curriculum.reduce((acc, l) => acc.concat(l.sentences), []);
  const found = curriculum.find((l) => l.id === lessonId);
  return found ? found.sentences : [];
}

// ==========================================
// CHUYỂN ĐỔI PHÂN HỆ (HỌC TỪ VỰNG <-> HỌC CÂU)
// ==========================================
function switchSection(section) {
  activeSection = section;

  const tabVocab = document.getElementById("nav-tab-vocab");
  const tabSentence = document.getElementById("nav-tab-sentence");
  const vocabModes = document.getElementById("vocab-modes-group");
  const sentenceModes = document.getElementById("sentence-modes-group");
  const wrapPos = document.getElementById("wrap-toggle-pos");
  const drawerBtnLabel = document.getElementById("btn-drawer-label");

  if (section === "vocab") {
    tabVocab.className =
      "flex-1 sm:flex-initial px-4 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-all bg-white text-indigo-700 shadow-sm flex items-center justify-center gap-1.5";
    tabSentence.className =
      "flex-1 sm:flex-initial px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all text-slate-600 hover:text-slate-900 flex items-center justify-center gap-1.5";
    vocabModes.classList.remove("hidden");
    vocabModes.classList.add("flex");
    sentenceModes.classList.add("hidden");
    sentenceModes.classList.remove("flex");
    wrapPos.classList.remove("hidden");
    drawerBtnLabel.textContent = "Xem bảng từ bài này";
  } else {
    tabSentence.className =
      "flex-1 sm:flex-initial px-4 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-all bg-white text-indigo-700 shadow-sm flex items-center justify-center gap-1.5";
    tabVocab.className =
      "flex-1 sm:flex-initial px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all text-slate-600 hover:text-slate-900 flex items-center justify-center gap-1.5";
    sentenceModes.classList.remove("hidden");
    sentenceModes.classList.add("flex");
    vocabModes.classList.add("hidden");
    vocabModes.classList.remove("flex");
    wrapPos.classList.add("hidden");
    drawerBtnLabel.textContent = "Bảng câu bài này";
  }

  renderLessonSelectorBar();
  restartCurrentSession();
}

// ==========================================
// RENDER THANH CHỌN BÀI HỌC (LESSON SELECTOR BAR)
// ==========================================
function renderLessonSelectorBar() {
  const bar = document.getElementById("lesson-selector-bar");
  bar.innerHTML = "";

  const totalWords = getLessonWords("ALL").length;
  const totalSentences = getLessonSentences("ALL").length;

  document.getElementById("nav-badge-vocab").textContent = totalWords;
  document.getElementById("nav-badge-sentence").textContent =
    totalSentences;
  document.getElementById("header-subtitle").textContent =
    `${curriculum.length} Bài • ${totalWords} Từ vựng & ${totalSentences} Mẫu câu`;

  const isVocab = activeSection === "vocab";
  const totalAll = isVocab ? totalWords : totalSentences;

  // 1. Nút Tất cả
  const allActive = currentLessonId === "ALL";
  const allBtn = document.createElement("button");
  allBtn.type = "button";
  allBtn.className = `px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 border ${
    allActive
      ? "bg-emerald-600 text-white border-emerald-600 shadow-md shadow-emerald-600/20"
      : "bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200/80"
  }`;
  allBtn.innerHTML = `<span>Tất cả</span><span class="px-1.5 py-0.5 rounded-md text-[11px] ${allActive ? "bg-white/25 text-white" : "bg-white text-slate-600"}">${totalAll}</span>`;
  allBtn.addEventListener("click", () => selectLesson("ALL"));
  bar.appendChild(allBtn);

  // 2. Các nút Bài 1..8
  curriculum.forEach((lesson) => {
    const count = isVocab ? lesson.words.length : lesson.sentences.length;
    const active = currentLessonId === lesson.id;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 border ${
      active
        ? "bg-indigo-600 text-white border-indigo-600 shadow-md shadow-indigo-600/25"
        : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50"
    }`;
    btn.innerHTML = `<span>${escapeHtml(lesson.shortName)}</span><span class="px-1.5 py-0.5 rounded-md text-[11px] ${active ? "bg-white/25 text-white" : "bg-slate-100 text-slate-600"}">${count}</span>`;
    btn.addEventListener("click", () => selectLesson(lesson.id));
    bar.appendChild(btn);
  });

  // 3. Nút + Thêm bài mới / + Thêm câu
  const addBtn = document.createElement("button");
  addBtn.type = "button";
  addBtn.className =
    "px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/90 transition-all";
  addBtn.textContent = isVocab ? "+ Thêm bài mới" : "+ Thêm câu mới";
  addBtn.addEventListener("click", () => openManageModal(isVocab));
  bar.appendChild(addBtn);

  // 4. Nút Quản lý / Sửa
  const editBtn = document.createElement("button");
  editBtn.type = "button";
  editBtn.className =
    "px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200 transition-all";
  editBtn.textContent = isVocab
    ? "Quản lý / Sửa từ"
    : "Sửa danh sách câu";
  editBtn.addEventListener("click", () => openManageModal(false));
  bar.appendChild(editBtn);

  // Cập nhật banner
  const banner = document.getElementById("active-lesson-banner");
  const unitText = isVocab ? "từ" : "câu";
  if (currentLessonId === "ALL") {
    banner.textContent = `Tất cả ${curriculum.length} bài (${totalAll} ${unitText})`;
  } else {
    const lObj = curriculum.find((l) => l.id === currentLessonId);
    if (lObj) {
      banner.textContent = `${lObj.title} (${isVocab ? lObj.words.length : lObj.sentences.length} ${unitText})`;
    }
  }
}

function selectLesson(lessonId) {
  currentLessonId = lessonId;
  renderLessonSelectorBar();
  restartCurrentSession();
}

// ==========================================
// TÙY CHỌN HIỂN THỊ & CHỈ CHỮ HÁN
// ==========================================
function onHanziOnlyChange(skipReRender = false) {
  const checked = document.getElementById("toggle-hanzi-only").checked;
  hanziOnlyMode = checked;

  const labelPill = document.getElementById("label-hanzi-only");
  const pinyinCb = document.getElementById("toggle-pinyin");
  const posCb = document.getElementById("toggle-pos");
  const audioCb = document.getElementById("toggle-audio");

  const wrapPinyin = document.getElementById("wrap-toggle-pinyin");
  const wrapPos = document.getElementById("wrap-toggle-pos");
  const wrapAudio = document.getElementById("wrap-toggle-audio");

  if (checked) {
    savedDisplayPrefs = {
      pinyin: pinyinCb.checked,
      pos: posCb.checked,
      audio: audioCb.checked,
    };
    pinyinCb.checked = false;
    posCb.checked = false;
    audioCb.checked = false;
    pinyinCb.disabled = true;
    posCb.disabled = true;
    audioCb.disabled = true;

    wrapPinyin.classList.add("opacity-40", "pointer-events-none");
    wrapPos.classList.add("opacity-40", "pointer-events-none");
    wrapAudio.classList.add("opacity-40", "pointer-events-none");

    labelPill.className =
      "inline-flex items-center gap-2 cursor-pointer select-none px-2.5 py-1 rounded-xl border border-indigo-600 bg-indigo-600 text-white shadow-sm transition-all";
    labelPill.querySelector("span").className =
      "text-xs sm:text-sm font-bold text-white";

    showPinyin = false;
    showPos = false;
    enableAudio = false;

    if ("speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch (e) {}
    }

    if (
      activeSection === "vocab" &&
      vocabMode === "listen-to-vi" &&
      !skipReRender
    ) {
      setVocabMode("zh-to-vi");
      return;
    }
  } else {
    pinyinCb.disabled = false;
    posCb.disabled = false;
    audioCb.disabled = false;
    pinyinCb.checked = savedDisplayPrefs.pinyin;
    posCb.checked = savedDisplayPrefs.pos;
    audioCb.checked = savedDisplayPrefs.audio;

    wrapPinyin.classList.remove("opacity-40", "pointer-events-none");
    wrapPos.classList.remove("opacity-40", "pointer-events-none");
    wrapAudio.classList.remove("opacity-40", "pointer-events-none");

    labelPill.className =
      "inline-flex items-center gap-2 cursor-pointer select-none px-2.5 py-1 rounded-xl border border-slate-200 bg-slate-50 hover:border-indigo-300 transition-all";
    labelPill.querySelector("span").className =
      "text-xs sm:text-sm font-bold text-indigo-700";

    showPinyin = pinyinCb.checked;
    showPos = posCb.checked;
    enableAudio = audioCb.checked;
  }

  if (!skipReRender) {
    if (
      activeSection === "vocab" &&
      !document
        .getElementById("section-vocab-play")
        .classList.contains("hidden")
    ) {
      renderVocabQuestion();
    } else if (
      activeSection === "sentence" &&
      !document
        .getElementById("section-sentence-play")
        .classList.contains("hidden")
    ) {
      renderSentenceQuestion();
    }
  }
}

function onDisplayPrefChange() {
  if (hanziOnlyMode) return;
  showPinyin = document.getElementById("toggle-pinyin").checked;
  showPos = document.getElementById("toggle-pos").checked;
  enableAudio = document.getElementById("toggle-audio").checked;

  if (
    activeSection === "vocab" &&
    !document
      .getElementById("section-vocab-play")
      .classList.contains("hidden")
  ) {
    renderVocabQuestion();
  } else if (
    activeSection === "sentence" &&
    !document
      .getElementById("section-sentence-play")
      .classList.contains("hidden")
  ) {
    renderSentenceQuestion();
  }
}

// ==========================================
// ĐIỀU KHIỂN PHIÊN LUYỆN TẬP CHUNG
// ==========================================
function restartCurrentSession() {
  if (activeSection === "vocab") {
    startVocabSession();
  } else {
    startSentenceSession();
  }
}

function retryWrongItemsOnly() {
  if (activeSection === "vocab") {
    if (vocabSession.wrongItems.length === 0) return;
    startVocabSession([...vocabSession.wrongItems], true);
  } else {
    if (sentenceSession.wrongItems.length === 0) return;
    startSentenceSession([...sentenceSession.wrongItems], true);
  }
}

function showPlayArea(target) {
  document
    .getElementById("section-vocab-play")
    .classList.toggle("hidden", target !== "vocab");
  document
    .getElementById("section-sentence-play")
    .classList.toggle("hidden", target !== "sentence");
  document
    .getElementById("section-summary")
    .classList.toggle("hidden", target !== "summary");
  document
    .getElementById("controls-toolbar")
    .classList.toggle("hidden", target === "summary");
}

// ==========================================
// LOGIC PHÂN HỆ 1: HỌC TỪ VỰNG
// ==========================================
function setVocabMode(mode) {
  if (hanziOnlyMode && mode === "listen-to-vi") {
    document.getElementById("toggle-hanzi-only").checked = false;
    onHanziOnlyChange(true);
  }
  vocabMode = mode;
  document.querySelectorAll(".vmode-tab").forEach((btn) => {
    btn.className =
      "vmode-tab flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all text-slate-600 hover:text-slate-900 flex items-center justify-center gap-1";
  });
  const activeBtn = document.getElementById(`vmode-${mode}`);
  if (activeBtn) {
    activeBtn.className =
      "vmode-tab flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-all bg-white text-indigo-700 shadow-sm flex items-center justify-center gap-1";
  }
  startVocabSession();
}

function startVocabSession(customList = null, isRetry = false) {
  const lessonWords = customList || getLessonWords(currentLessonId);
  const allWords = getLessonWords("ALL");

  if (lessonWords.length === 0 || (!isRetry && lessonWords.length < 2)) {
    showToast("Cần ít nhất 2 từ vựng để bắt đầu luyện tập.", "error");
    return;
  }

  const questions = shuffleArray([...lessonWords]).map((target) => {
    const samePool = shuffleArray(
      lessonWords.filter(
        (w) => w.hanzi !== target.hanzi && w.meaning !== target.meaning,
      ),
    );
    const globalPool = shuffleArray(
      allWords.filter(
        (w) => w.hanzi !== target.hanzi && w.meaning !== target.meaning,
      ),
    );
    const candidates = [...samePool, ...globalPool];
    const distractors = [];
    for (const item of candidates) {
      if (distractors.length >= 3) break;
      if (
        !distractors.some(
          (d) => d.meaning === item.meaning || d.hanzi === item.hanzi,
        )
      ) {
        distractors.push(item);
      }
    }
    return {
      word: target,
      options: shuffleArray([target, ...distractors]),
    };
  });

  vocabSession = {
    questions,
    index: 0,
    correct: 0,
    wrong: 0,
    streak: 0,
    maxStreak: 0,
    wrongItems: [],
    answered: false,
    isRetry,
  };

  showPlayArea("vocab");
  renderVocabQuestion();
}

function renderVocabQuestion() {
  vocabSession.answered = false;
  const q = vocabSession.questions[vocabSession.index];
  const total = vocabSession.questions.length;

  document.getElementById("vq-index").textContent =
    vocabSession.index + 1;
  document.getElementById("vq-total").textContent = total;
  document.getElementById("vq-correct").textContent =
    vocabSession.correct;
  document.getElementById("vq-wrong").textContent = vocabSession.wrong;
  document.getElementById("vq-streak").textContent = vocabSession.streak;
  document.getElementById("vq-progress").style.width =
    `${Math.max(4, (vocabSession.index / total) * 100)}%`;

  document.getElementById("vq-feedback").classList.add("hidden");

  const badge = document.getElementById("vq-badge");
  const audioBtn = document.getElementById("vq-audio-btn");
  const mainEl = document.getElementById("vq-main");
  const subEl = document.getElementById("vq-sub");
  const posEl = document.getElementById("vq-pos");
  posEl.classList.add("hidden");

  if (vocabMode === "zh-to-vi") {
    badge.textContent = hanziOnlyMode
      ? "Chế độ Chỉ chữ Hán — Chọn nghĩa tiếng Việt đúng"
      : "Nhìn chữ Hán, chọn nghĩa tiếng Việt đúng";
    audioBtn.classList.toggle("hidden", !enableAudio || hanziOnlyMode);
    mainEl.className =
      "font-chinese text-5xl sm:text-6xl font-bold text-slate-900 tracking-wide mb-2";
    mainEl.textContent = q.word.hanzi;

    if (!hanziOnlyMode && showPinyin && q.word.pinyin) {
      subEl.textContent = q.word.pinyin;
      subEl.className =
        "text-lg sm:text-xl font-semibold text-indigo-600";
      subEl.classList.remove("hidden");
    } else {
      subEl.classList.add("hidden");
    }

    if (!hanziOnlyMode && showPos && q.word.pos) {
      posEl.querySelector("span").textContent = q.word.pos;
      posEl.classList.remove("hidden");
    }

    if (enableAudio && !hanziOnlyMode) speakMandarin(q.word.hanzi);
  } else if (vocabMode === "vi-to-zh") {
    badge.textContent = hanziOnlyMode
      ? "Chế độ Chỉ chữ Hán — Chọn đúng mặt chữ Hán"
      : "Nhìn nghĩa tiếng Việt, chọn chữ Hán tương ứng";
    audioBtn.classList.add("hidden");
    mainEl.className =
      "text-2xl sm:text-3xl font-extrabold text-slate-900 leading-snug max-w-lg mx-auto";
    mainEl.textContent = q.word.meaning;
    subEl.classList.add("hidden");

    if (!hanziOnlyMode && showPos && q.word.pos) {
      posEl.querySelector("span").textContent = `Từ loại: ${q.word.pos}`;
      posEl.classList.remove("hidden");
    }
  } else {
    badge.textContent = "Luyện nghe từ vựng — Bấm loa để nghe lại";
    audioBtn.classList.remove("hidden");
    mainEl.className = "text-xl sm:text-2xl font-bold text-indigo-600";
    mainEl.textContent = "Đang phát âm thanh...";
    subEl.textContent = "Chọn nghĩa tiếng Việt khớp với từ bạn vừa nghe";
    subEl.className =
      "text-xs sm:text-sm font-medium text-slate-400 mt-1.5";
    subEl.classList.remove("hidden");

    speakMandarin(q.word.hanzi);
  }

  const optionsBox = document.getElementById("vq-options");
  optionsBox.innerHTML = "";
  const letters = ["A", "B", "C", "D"];

  q.options.forEach((opt, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.uid = opt.uid;
    btn.className =
      "v-opt-btn group w-full text-left p-4 sm:p-5 rounded-2xl bg-white border-2 border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/30 active:scale-[0.99] transition-all flex items-center gap-3.5 shadow-sm";
    btn.addEventListener("click", () => handleVocabOptionClick(opt));

    let content = "";
    if (vocabMode === "zh-to-vi" || vocabMode === "listen-to-vi") {
      const posBadge =
        !hanziOnlyMode && showPos && opt.pos
          ? `<span class="inline-block px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[11px] font-semibold mr-1.5">${escapeHtml(opt.pos)}</span>`
          : "";
      content = `<div class="font-semibold text-sm sm:text-base text-slate-800 leading-snug">${posBadge}${escapeHtml(opt.meaning)}</div>`;
    } else {
      const pySub =
        !hanziOnlyMode && showPinyin && opt.pinyin
          ? `<div class="text-xs sm:text-sm font-medium text-slate-500 mt-0.5">${escapeHtml(opt.pinyin)}</div>`
          : "";
      content = `<div><div class="font-chinese text-2xl sm:text-3xl font-bold text-slate-900">${escapeHtml(opt.hanzi)}</div>${pySub}</div>`;
    }

    btn.innerHTML = `
              <span class="opt-letter w-8 h-8 rounded-xl bg-slate-100 group-hover:bg-indigo-100 text-slate-600 group-hover:text-indigo-700 font-bold text-sm flex items-center justify-center shrink-0 transition-colors">${letters[idx]}</span>
              <div class="flex-1 min-w-0">${content}</div>
          `;
    optionsBox.appendChild(btn);
  });
}

function handleVocabOptionClick(selected) {
  if (vocabSession.answered) return;
  vocabSession.answered = true;

  const q = vocabSession.questions[vocabSession.index];
  const isCorrect = selected.uid === q.word.uid;

  if (vocabMode === "vi-to-zh" && enableAudio && !hanziOnlyMode) {
    speakMandarin(q.word.hanzi);
  }

  document.querySelectorAll(".v-opt-btn").forEach((btn) => {
    btn.disabled = true;
    const uid = btn.dataset.uid;
    const letter = btn.querySelector(".opt-letter");
    if (uid === q.word.uid) {
      btn.className =
        "v-opt-btn w-full text-left p-4 sm:p-5 rounded-2xl bg-emerald-50 border-2 border-emerald-500 flex items-center gap-3.5 shadow-sm";
      letter.className =
        "opt-letter w-8 h-8 rounded-xl bg-emerald-500 text-white font-bold text-sm flex items-center justify-center shrink-0";
      letter.textContent = "✓";
    } else if (uid === selected.uid && !isCorrect) {
      btn.className =
        "v-opt-btn w-full text-left p-4 sm:p-5 rounded-2xl bg-rose-50 border-2 border-rose-500 flex items-center gap-3.5 shadow-sm";
      letter.className =
        "opt-letter w-8 h-8 rounded-xl bg-rose-500 text-white font-bold text-sm flex items-center justify-center shrink-0";
      letter.textContent = "✕";
    } else {
      btn.classList.add("opacity-45");
    }
  });

  const fb = document.getElementById("vq-feedback");
  const fbIcon = document.getElementById("vq-fb-icon");
  const fbTitle = document.getElementById("vq-fb-title");
  const fbDesc = document.getElementById("vq-fb-desc");
  const nextBtn = document.getElementById("vq-next-btn");

  if (hanziOnlyMode) {
    fbDesc.textContent = `${q.word.hanzi} — ${q.word.meaning}`;
  } else {
    const py = q.word.pinyin ? ` (${q.word.pinyin})` : "";
    const pos = q.word.pos ? ` [${q.word.pos}]` : "";
    fbDesc.textContent = `${q.word.hanzi}${py}${pos} — ${q.word.meaning}`;
  }

  if (isCorrect) {
    vocabSession.correct++;
    vocabSession.streak++;
    vocabSession.maxStreak = Math.max(
      vocabSession.maxStreak,
      vocabSession.streak,
    );
    document.getElementById("vq-correct").textContent =
      vocabSession.correct;
    document.getElementById("vq-streak").textContent =
      vocabSession.streak;

    fb.className =
      "rounded-2xl p-4 bg-emerald-50 border border-emerald-200 text-emerald-900 flex flex-col sm:flex-row items-center justify-between gap-4";
    fbIcon.className =
      "w-10 h-10 rounded-full bg-emerald-500 text-white font-bold flex items-center justify-center shrink-0";
    fbIcon.textContent = "✓";
    fbTitle.textContent =
      vocabSession.streak >= 3
        ? `Tuyệt vời! Chuỗi ${vocabSession.streak} câu đúng!`
        : "Chính xác!";
    nextBtn.className =
      "w-full sm:w-auto px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 font-bold text-white shadow-sm flex items-center justify-center gap-2 transition-all shrink-0";
  } else {
    vocabSession.wrong++;
    vocabSession.streak = 0;
    document.getElementById("vq-wrong").textContent = vocabSession.wrong;
    document.getElementById("vq-streak").textContent = 0;

    if (!vocabSession.wrongItems.some((w) => w.uid === q.word.uid)) {
      vocabSession.wrongItems.push(q.word);
    }

    fb.className =
      "rounded-2xl p-4 bg-rose-50 border border-rose-200 text-rose-900 flex flex-col sm:flex-row items-center justify-between gap-4";
    fbIcon.className =
      "w-10 h-10 rounded-full bg-rose-500 text-white font-bold flex items-center justify-center shrink-0";
    fbIcon.textContent = "✕";
    fbTitle.textContent = "Chưa chính xác!";
    nextBtn.className =
      "w-full sm:w-auto px-6 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 font-bold text-white shadow-sm flex items-center justify-center gap-2 transition-all shrink-0";
  }

  fb.classList.remove("hidden");
}

function nextVocabQuestion() {
  if (vocabSession.index + 1 < vocabSession.questions.length) {
    vocabSession.index++;
    renderVocabQuestion();
  } else {
    renderSummary(vocabSession);
  }
}

// ==========================================
// LOGIC PHÂN HỆ 2: HỌC CÂU (WORD ORDER, TRẮC NGHIỆM, DỊCH)
// ==========================================
function setSentenceMode(mode) {
  sentenceMode = mode;
  sentenceTypingMode = false;
  document.querySelectorAll(".smode-tab").forEach((btn) => {
    btn.className =
      "smode-tab flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all text-slate-600 hover:text-slate-900";
  });
  const activeBtn = document.getElementById(`smode-${mode}`);
  if (activeBtn) {
    activeBtn.className =
      "smode-tab flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-all bg-white text-indigo-700 shadow-sm";
  }
  startSentenceSession();
}

function toggleSentenceTypingInput() {
  if (sentenceSession.answered) return;
  sentenceTypingMode = !sentenceTypingMode;
  const btn = document.getElementById("btn-toggle-typing");
  btn.textContent = sentenceTypingMode
    ? "Chuyển sang ghép thẻ từ"
    : "Chuyển sang gõ tay chữ Hán";

  document
    .getElementById("sq-builder-area")
    .classList.toggle("hidden", sentenceTypingMode);
  document
    .getElementById("sq-typing-area")
    .classList.toggle("hidden", !sentenceTypingMode);
  if (sentenceTypingMode) {
    const inp = document.getElementById("sq-typing-input");
    inp.value = "";
    inp.focus();
  }
}

function startSentenceSession(customList = null, isRetry = false) {
  const lessonSentences =
    customList || getLessonSentences(currentLessonId);
  const allSentences = getLessonSentences("ALL");

  if (
    lessonSentences.length === 0 ||
    (!isRetry && lessonSentences.length < 2)
  ) {
    showToast(
      "Cần ít nhất 2 mẫu câu trong bài để bắt đầu luyện tập.",
      "error",
    );
    return;
  }

  const questions = shuffleArray([...lessonSentences]).map((target) => {
    const samePool = shuffleArray(
      lessonSentences.filter((s) => s.uid !== target.uid),
    );
    const globalPool = shuffleArray(
      allSentences.filter((s) => s.uid !== target.uid),
    );
    const candidates = [...samePool, ...globalPool];
    const distractors = [];
    for (const item of candidates) {
      if (distractors.length >= 3) break;
      if (!distractors.some((d) => d.meaning === item.meaning)) {
        distractors.push(item);
      }
    }
    return {
      sentence: target,
      options: shuffleArray([target, ...distractors]),
    };
  });

  sentenceSession = {
    questions,
    index: 0,
    correct: 0,
    wrong: 0,
    streak: 0,
    maxStreak: 0,
    wrongItems: [],
    answered: false,
    isRetry,
    bankTokens: [],
    selectedIds: [],
  };

  showPlayArea("sentence");
  renderSentenceQuestion();
}

function renderSentenceQuestion() {
  sentenceSession.answered = false;
  const q = sentenceSession.questions[sentenceSession.index];
  const total = sentenceSession.questions.length;

  document.getElementById("sq-index").textContent =
    sentenceSession.index + 1;
  document.getElementById("sq-total").textContent = total;
  document.getElementById("sq-correct").textContent =
    sentenceSession.correct;
  document.getElementById("sq-wrong").textContent = sentenceSession.wrong;
  document.getElementById("sq-streak").textContent =
    sentenceSession.streak;
  document.getElementById("sq-progress").style.width =
    `${Math.max(4, (sentenceSession.index / total) * 100)}%`;

  document.getElementById("sq-feedback").classList.add("hidden");

  const badge = document.getElementById("sq-badge");
  const audioBtn = document.getElementById("sq-audio-btn");
  const mainEl = document.getElementById("sq-main");
  const subEl = document.getElementById("sq-sub");
  const toggleTypingBtn = document.getElementById("btn-toggle-typing");

  const builderArea = document.getElementById("sq-builder-area");
  const typingArea = document.getElementById("sq-typing-area");
  const optionsArea = document.getElementById("sq-options-area");

  toggleTypingBtn.classList.add("hidden");
  builderArea.classList.add("hidden");
  typingArea.classList.add("hidden");
  optionsArea.classList.add("hidden");

  if (sentenceMode === "meaning-choice") {
    // Chế độ Chọn nghĩa câu (Trắc nghiệm)
    badge.textContent = hanziOnlyMode
      ? "Chế độ Chỉ chữ Hán — Đọc câu và chọn nghĩa tiếng Việt đúng"
      : "Đọc câu tiếng Trung, chọn nghĩa tiếng Việt tương ứng";
    audioBtn.classList.toggle("hidden", !enableAudio || hanziOnlyMode);
    mainEl.className =
      "font-chinese text-2xl sm:text-4xl font-bold text-slate-900 leading-relaxed";
    mainEl.textContent = q.sentence.hanzi;

    if (!hanziOnlyMode && showPinyin && q.sentence.pinyin) {
      subEl.textContent = q.sentence.pinyin;
      subEl.classList.remove("hidden");
    } else {
      subEl.classList.add("hidden");
    }

    if (enableAudio && !hanziOnlyMode) speakMandarin(q.sentence.hanzi);

    optionsArea.classList.remove("hidden");
    optionsArea.innerHTML = "";
    const letters = ["A", "B", "C", "D"];

    q.options.forEach((opt, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.uid = opt.uid;
      btn.className =
        "s-opt-btn group w-full text-left p-4 rounded-2xl bg-white border-2 border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/30 active:scale-[0.99] transition-all flex items-center gap-3.5 shadow-sm";
      btn.addEventListener("click", () => handleSentenceChoiceClick(opt));
      btn.innerHTML = `
                  <span class="opt-letter w-8 h-8 rounded-xl bg-slate-100 group-hover:bg-indigo-100 text-slate-600 group-hover:text-indigo-700 font-bold text-sm flex items-center justify-center shrink-0 transition-colors">${letters[idx]}</span>
                  <div class="font-semibold text-sm sm:text-base text-slate-800 leading-snug">${escapeHtml(opt.meaning)}</div>
              `;
      optionsArea.appendChild(btn);
    });
  } else {
    // Chế độ Sắp xếp từ (word-order) hoặc Dịch Việt -> Trung (vi-to-zh)
    const isTranslateMode = sentenceMode === "vi-to-zh";
    badge.textContent = isTranslateMode
      ? hanziOnlyMode
        ? "Chế độ Chỉ chữ Hán — Dịch sang tiếng Trung"
        : "Dịch câu tiếng Việt sang tiếng Trung"
      : hanziOnlyMode
        ? "Chế độ Chỉ chữ Hán — Sắp xếp các thẻ từ cho đúng"
        : "Sắp xếp các thẻ từ sau thành câu tiếng Trung hoàn chỉnh";

    audioBtn.classList.add("hidden");
    mainEl.className =
      "text-xl sm:text-2xl font-extrabold text-slate-900 leading-relaxed max-w-2xl mx-auto";
    mainEl.textContent = q.sentence.meaning;
    subEl.classList.add("hidden");

    if (isTranslateMode) {
      toggleTypingBtn.classList.remove("hidden");
      toggleTypingBtn.textContent = sentenceTypingMode
        ? "Chuyển sang ghép thẻ từ"
        : "Chuyển sang gõ tay chữ Hán";
    } else {
      sentenceTypingMode = false;
    }

    // Chuẩn bị mảng thẻ từ xáo trộn
    const rawTokens = q.sentence.tokens.map((tok, idx) => ({
      id: `tok_${idx}_${tok}`,
      text: tok,
      pinyin:
        q.sentence.tokenPinyins && q.sentence.tokenPinyins[idx]
          ? q.sentence.tokenPinyins[idx]
          : "",
      used: false,
    }));
    sentenceSession.bankTokens = shuffleArray(rawTokens);
    sentenceSession.selectedIds = [];

    if (sentenceTypingMode) {
      typingArea.classList.remove("hidden");
      const inp = document.getElementById("sq-typing-input");
      inp.value = "";
      inp.disabled = false;
      setTimeout(() => inp.focus(), 50);
    } else {
      builderArea.classList.remove("hidden");
      document
        .getElementById("sq-builder-actions")
        .classList.remove("hidden");
      renderSentenceTokenSlots();
    }
  }
}

function renderSentenceTokenSlots() {
  const slotsEl = document.getElementById("sq-selected-slots");
  const bankEl = document.getElementById("sq-word-bank");

  // 1. Render các thẻ đã chọn ở khung trên
  slotsEl.innerHTML = "";
  if (sentenceSession.selectedIds.length === 0) {
    slotsEl.innerHTML =
      '<span class="text-xs sm:text-sm text-slate-400 font-medium select-none">Bấm vào các thẻ từ bên dưới để ghép câu...</span>';
  } else {
    sentenceSession.selectedIds.forEach((tokId) => {
      const tokObj = sentenceSession.bankTokens.find(
        (t) => t.id === tokId,
      );
      if (!tokObj) return;
      const chip = document.createElement("button");
      chip.type = "button";
      chip.disabled = sentenceSession.answered;
      chip.className =
        "px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm flex flex-col items-center justify-center transition-all active:scale-95";
      chip.addEventListener("click", () =>
        removeTokenFromSelection(tokId),
      );

      const pyHtml =
        !hanziOnlyMode && showPinyin && tokObj.pinyin
          ? `<span class="text-[11px] font-medium text-indigo-200 leading-none mb-0.5">${escapeHtml(tokObj.pinyin)}</span>`
          : "";
      chip.innerHTML = `${pyHtml}<span class="font-chinese text-lg sm:text-xl font-bold leading-tight">${escapeHtml(tokObj.text)}</span>`;
      slotsEl.appendChild(chip);
    });
  }

  // 2. Render ngân hàng thẻ từ xáo trộn bên dưới
  bankEl.innerHTML = "";
  sentenceSession.bankTokens.forEach((tokObj) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.disabled = tokObj.used || sentenceSession.answered;

    if (tokObj.used) {
      chip.className =
        "px-3.5 py-2 rounded-xl bg-slate-200/70 border border-slate-200 text-transparent select-none cursor-default flex flex-col items-center justify-center";
    } else {
      chip.className =
        "px-3.5 py-2 rounded-xl bg-white hover:bg-indigo-50 hover:border-indigo-400 text-slate-900 border-2 border-slate-200 shadow-sm flex flex-col items-center justify-center transition-all active:scale-95";
      chip.addEventListener("click", () =>
        selectTokenFromBank(tokObj.id),
      );
    }

    const pyHtml =
      !hanziOnlyMode && showPinyin && tokObj.pinyin
        ? `<span class="text-[11px] font-semibold ${tokObj.used ? "text-transparent" : "text-indigo-600"} leading-none mb-0.5">${escapeHtml(tokObj.pinyin)}</span>`
        : "";
    chip.innerHTML = `${pyHtml}<span class="font-chinese text-lg sm:text-xl font-bold leading-tight">${escapeHtml(tokObj.text)}</span>`;
    bankEl.appendChild(chip);
  });
}

function selectTokenFromBank(tokId) {
  if (sentenceSession.answered) return;
  const tokObj = sentenceSession.bankTokens.find((t) => t.id === tokId);
  if (!tokObj || tokObj.used) return;
  tokObj.used = true;
  sentenceSession.selectedIds.push(tokId);
  renderSentenceTokenSlots();
}

function removeTokenFromSelection(tokId) {
  if (sentenceSession.answered) return;
  const idx = sentenceSession.selectedIds.indexOf(tokId);
  if (idx === -1) return;
  sentenceSession.selectedIds.splice(idx, 1);
  const tokObj = sentenceSession.bankTokens.find((t) => t.id === tokId);
  if (tokObj) tokObj.used = false;
  renderSentenceTokenSlots();
}

function clearSelectedSentenceTokens() {
  if (sentenceSession.answered) return;
  sentenceSession.selectedIds = [];
  sentenceSession.bankTokens.forEach((t) => {
    t.used = false;
  });
  renderSentenceTokenSlots();
}

function stripPunctuationAndSpaces(str) {
  return String(str || "")
    .replace(/[\s，。！？、；：“”‘’（）【】《》—\-.,!?;:'"()]/g, "")
    .trim();
}

function checkBuiltSentence() {
  if (sentenceSession.answered) return;
  if (sentenceSession.selectedIds.length === 0) {
    showToast(
      "Hãy chọn các thẻ từ để ghép thành câu trước khi kiểm tra.",
      "info",
    );
    return;
  }
  const q = sentenceSession.questions[sentenceSession.index];
  const userBuilt = sentenceSession.selectedIds
    .map((id) => {
      const t = sentenceSession.bankTokens.find((item) => item.id === id);
      return t ? t.text : "";
    })
    .join("");

  const isCorrect =
    stripPunctuationAndSpaces(userBuilt) ===
    stripPunctuationAndSpaces(q.sentence.hanzi);
  finalizeSentenceAnswer(isCorrect);
}

function checkTypedSentence() {
  if (sentenceSession.answered) return;
  const inp = document.getElementById("sq-typing-input");
  const val = inp.value.trim();
  if (!val) {
    showToast(
      "Vui lòng nhập câu tiếng Trung trước khi kiểm tra.",
      "info",
    );
    return;
  }
  inp.disabled = true;
  const q = sentenceSession.questions[sentenceSession.index];
  const isCorrect =
    stripPunctuationAndSpaces(val) ===
    stripPunctuationAndSpaces(q.sentence.hanzi);
  finalizeSentenceAnswer(isCorrect);
}

function handleSentenceChoiceClick(selected) {
  if (sentenceSession.answered) return;
  const q = sentenceSession.questions[sentenceSession.index];
  const isCorrect = selected.uid === q.sentence.uid;

  document.querySelectorAll(".s-opt-btn").forEach((btn) => {
    btn.disabled = true;
    const uid = btn.dataset.uid;
    const letter = btn.querySelector(".opt-letter");
    if (uid === q.sentence.uid) {
      btn.className =
        "s-opt-btn w-full text-left p-4 rounded-2xl bg-emerald-50 border-2 border-emerald-500 flex items-center gap-3.5 shadow-sm";
      letter.className =
        "opt-letter w-8 h-8 rounded-xl bg-emerald-500 text-white font-bold text-sm flex items-center justify-center shrink-0";
      letter.textContent = "✓";
    } else if (uid === selected.uid && !isCorrect) {
      btn.className =
        "s-opt-btn w-full text-left p-4 rounded-2xl bg-rose-50 border-2 border-rose-500 flex items-center gap-3.5 shadow-sm";
      letter.className =
        "opt-letter w-8 h-8 rounded-xl bg-rose-500 text-white font-bold text-sm flex items-center justify-center shrink-0";
      letter.textContent = "✕";
    } else {
      btn.classList.add("opacity-45");
    }
  });

  finalizeSentenceAnswer(isCorrect);
}

function finalizeSentenceAnswer(isCorrect) {
  sentenceSession.answered = true;
  const q = sentenceSession.questions[sentenceSession.index];

  document.getElementById("sq-builder-actions").classList.add("hidden");
  if (!sentenceTypingMode && sentenceMode !== "meaning-choice") {
    renderSentenceTokenSlots();
  }

  if (
    enableAudio &&
    !hanziOnlyMode &&
    sentenceMode !== "meaning-choice"
  ) {
    speakMandarin(q.sentence.hanzi);
  }

  const fb = document.getElementById("sq-feedback");
  const fbIcon = document.getElementById("sq-fb-icon");
  const fbTitle = document.getElementById("sq-fb-title");
  const fbDesc = document.getElementById("sq-fb-desc");
  const nextBtn = document.getElementById("sq-next-btn");

  if (hanziOnlyMode) {
    fbDesc.textContent = `Đáp án chuẩn: ${q.sentence.hanzi} — ${q.sentence.meaning}`;
  } else {
    const py = q.sentence.pinyin ? ` (${q.sentence.pinyin})` : "";
    fbDesc.textContent = `Đáp án chuẩn: ${q.sentence.hanzi}${py} — ${q.sentence.meaning}`;
  }

  if (isCorrect) {
    sentenceSession.correct++;
    sentenceSession.streak++;
    sentenceSession.maxStreak = Math.max(
      sentenceSession.maxStreak,
      sentenceSession.streak,
    );
    document.getElementById("sq-correct").textContent =
      sentenceSession.correct;
    document.getElementById("sq-streak").textContent =
      sentenceSession.streak;

    fb.className =
      "rounded-2xl p-4 bg-emerald-50 border border-emerald-200 text-emerald-900 flex flex-col sm:flex-row items-center justify-between gap-4";
    fbIcon.className =
      "w-10 h-10 rounded-full bg-emerald-500 text-white font-bold flex items-center justify-center shrink-0";
    fbIcon.textContent = "✓";
    fbTitle.textContent =
      sentenceSession.streak >= 3
        ? `Xuất sắc! Chuỗi ${sentenceSession.streak} câu đúng!`
        : "Chính xác!";
    nextBtn.className =
      "w-full sm:w-auto px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 font-bold text-white shadow-sm flex items-center justify-center gap-2 transition-all shrink-0";
  } else {
    sentenceSession.wrong++;
    sentenceSession.streak = 0;
    document.getElementById("sq-wrong").textContent =
      sentenceSession.wrong;
    document.getElementById("sq-streak").textContent = 0;

    if (
      !sentenceSession.wrongItems.some((s) => s.uid === q.sentence.uid)
    ) {
      sentenceSession.wrongItems.push(q.sentence);
    }

    fb.className =
      "rounded-2xl p-4 bg-rose-50 border border-rose-200 text-rose-900 flex flex-col sm:flex-row items-center justify-between gap-4";
    fbIcon.className =
      "w-10 h-10 rounded-full bg-rose-500 text-white font-bold flex items-center justify-center shrink-0";
    fbIcon.textContent = "✕";
    fbTitle.textContent = "Chưa chính xác!";
    nextBtn.className =
      "w-full sm:w-auto px-6 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 font-bold text-white shadow-sm flex items-center justify-center gap-2 transition-all shrink-0";
  }

  fb.classList.remove("hidden");
}

function nextSentenceQuestion() {
  if (sentenceSession.index + 1 < sentenceSession.questions.length) {
    sentenceSession.index++;
    renderSentenceQuestion();
  } else {
    renderSummary(sentenceSession);
  }
}

// ==========================================
// MÀN HÌNH TỔNG KẾT CHUNG
// ==========================================
function renderSummary(sessionObj) {
  const total = sessionObj.questions.length;
  const acc = Math.round((sessionObj.correct / total) * 100);
  const isVocab = activeSection === "vocab";

  const activeLesson = curriculum.find((l) => l.id === currentLessonId);
  document.getElementById("summary-subtitle").textContent =
    sessionObj.isRetry
      ? `Ôn tập lại ${total} ${isVocab ? "từ" : "câu"} trả lời sai`
      : currentLessonId === "ALL"
        ? `Tất cả ${curriculum.length} bài (${total} ${isVocab ? "từ" : "câu"})`
        : `${activeLesson.title} (${total} ${isVocab ? "từ" : "câu"})`;

  document.getElementById("sum-accuracy").textContent = `${acc}%`;
  document.getElementById("sum-score").textContent =
    `${sessionObj.correct}/${total}`;
  document.getElementById("sum-streak").textContent =
    sessionObj.maxStreak;

  const wrongBox = document.getElementById("wrong-review-box");
  const wrongList = document.getElementById("wrong-items-list");
  const retryBtn = document.getElementById("btn-retry-wrong");

  if (sessionObj.wrongItems.length > 0) {
    wrongBox.classList.remove("hidden");
    retryBtn.classList.remove("hidden");
    document.getElementById("wrong-count-badge").textContent =
      sessionObj.wrongItems.length;

    wrongList.innerHTML = "";
    sessionObj.wrongItems.forEach((item) => {
      const row = document.createElement("div");
      row.className =
        "flex items-center justify-between gap-3 p-3 rounded-xl bg-rose-50/70 border border-rose-200/70 cursor-pointer hover:bg-rose-100/70 transition-colors";
      row.addEventListener("click", () => speakMandarin(item.hanzi));
      const pyText =
        !hanziOnlyMode && item.pinyin
          ? `<span class="text-sm font-semibold text-rose-600 mr-2">${escapeHtml(item.pinyin)}</span>`
          : "";
      row.innerHTML = `
                  <div class="min-w-0">
                      <span class="font-chinese font-bold text-lg text-slate-900 mr-2">${escapeHtml(item.hanzi)}</span>
                      ${pyText}
                      <span class="text-sm text-slate-700">— ${escapeHtml(item.meaning)}</span>
                  </div>
                  <span class="text-xs font-bold text-rose-600 px-2 py-1 rounded bg-white border border-rose-200 shrink-0">Nghe</span>
              `;
      wrongList.appendChild(row);
    });
  } else {
    wrongBox.classList.add("hidden");
    retryBtn.classList.add("hidden");
  }

  showPlayArea("summary");
}

// ==========================================
// PHÁT ÂM TIẾNG TRUNG (WEB SPEECH API ZH-CN)
// ==========================================
let zhVoice = null;
function detectChineseVoice() {
  if (!("speechSynthesis" in window)) return;
  const voices = window.speechSynthesis.getVoices();
  if (voices && voices.length > 0) {
    zhVoice =
      voices.find((v) => v.lang === "zh-CN") ||
      voices.find((v) => v.lang.toLowerCase().includes("zh")) ||
      null;
  }
}
if ("speechSynthesis" in window) {
  detectChineseVoice();
  window.speechSynthesis.onvoiceschanged = detectChineseVoice;
}

function playCurrentAudio() {
  if (hanziOnlyMode) return;
  if (activeSection === "vocab") {
    const q = vocabSession.questions[vocabSession.index];
    if (q && q.word) speakMandarin(q.word.hanzi);
  } else {
    const q = sentenceSession.questions[sentenceSession.index];
    if (q && q.sentence) speakMandarin(q.sentence.hanzi);
  }
}

function speakMandarin(text) {
  if (!text || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "zh-CN";
    if (zhVoice) utter.voice = zhVoice;
    utter.rate = 0.88;
    window.speechSynthesis.speak(utter);
  } catch (e) {}
}

// ==========================================
// DRAWER BẢNG TỪ VỰNG / BẢNG CÂU BÀI ĐANG CHỌN
// ==========================================
function openReferenceDrawer() {
  const isVocab = activeSection === "vocab";
  const items = isVocab
    ? getLessonWords(currentLessonId)
    : getLessonSentences(currentLessonId);
  const activeLesson = curriculum.find((l) => l.id === currentLessonId);
  const unit = isVocab ? "từ" : "câu";

  document.getElementById("drawer-title").textContent =
    currentLessonId === "ALL"
      ? `Tất cả ${isVocab ? "từ vựng" : "mẫu câu"} (${items.length} ${unit})`
      : `${activeLesson.title} (${items.length} ${unit})`;

  document.getElementById("drawer-search").value = "";
  renderReferenceItems(items);
  document.getElementById("drawer-reference").classList.remove("hidden");
}

function closeReferenceDrawer() {
  document.getElementById("drawer-reference").classList.add("hidden");
}

function filterReferenceDrawer() {
  const q = document
    .getElementById("drawer-search")
    .value.trim()
    .toLowerCase();
  const isVocab = activeSection === "vocab";
  const items = isVocab
    ? getLessonWords(currentLessonId)
    : getLessonSentences(currentLessonId);
  if (!q) {
    renderReferenceItems(items);
    return;
  }
  const filtered = items.filter(
    (it) =>
      it.hanzi.toLowerCase().includes(q) ||
      (it.pinyin && it.pinyin.toLowerCase().includes(q)) ||
      it.meaning.toLowerCase().includes(q),
  );
  renderReferenceItems(filtered);
}

function renderReferenceItems(list) {
  const box = document.getElementById("drawer-list");
  box.innerHTML = "";
  if (list.length === 0) {
    box.innerHTML =
      '<div class="text-center py-8 text-slate-400 text-sm">Không tìm thấy dữ liệu phù hợp.</div>';
    return;
  }

  list.forEach((item, idx) => {
    const row = document.createElement("div");
    row.className =
      "flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50 hover:bg-indigo-50/70 border border-slate-200/80 hover:border-indigo-200 cursor-pointer transition-all group";
    row.addEventListener("click", () => speakMandarin(item.hanzi));

    const posBadge =
      activeSection === "vocab" && item.pos
        ? `<span class="inline-block px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-600 text-[11px] font-semibold mr-1.5">${escapeHtml(item.pos)}</span>`
        : "";

    row.innerHTML = `
              <div class="flex items-center gap-3 min-w-0">
                  <span class="w-6 h-6 rounded-lg bg-white border border-slate-200 text-slate-400 text-xs font-bold flex items-center justify-center shrink-0">${idx + 1}</span>
                  <div class="min-w-0">
                      <div class="flex flex-wrap items-baseline gap-2">
                          <span class="font-chinese font-bold text-lg sm:text-xl text-slate-900 group-hover:text-indigo-700">${escapeHtml(item.hanzi)}</span>
                          <span class="text-xs sm:text-sm font-semibold text-indigo-600">${escapeHtml(item.pinyin)}</span>
                      </div>
                      <div class="text-xs sm:text-sm text-slate-600 mt-0.5">${posBadge}${escapeHtml(item.meaning)}</div>
                  </div>
              </div>
              <span class="px-2.5 py-1.5 rounded-xl bg-white group-hover:bg-indigo-600 text-slate-500 group-hover:text-white border border-slate-200 group-hover:border-indigo-600 text-xs font-bold shrink-0 transition-colors">
                  Nghe
              </span>
          `;
    box.appendChild(row);
  });
}

// ==========================================
// MODAL QUẢN LÝ & THÊM BÀI MỚI / THÊM CÂU MỚI
// ==========================================
function openManageModal(createNew = false) {
  const isVocab = activeSection === "vocab";
  document.getElementById("modal-manage-heading").textContent = isVocab
    ? "Quản lý Từ vựng & Thêm bài mới"
    : "Quản lý Mẫu câu & Thêm câu mới";
  document.getElementById("modal-manage-sub").textContent = isVocab
    ? "Tạo bài học mới (Bài 9, Bài 10...) hoặc chỉnh sửa từ vựng"
    : "Thêm hoặc chỉnh sửa các mẫu câu luyện tập cho từng bài";

  const hintEl = document.getElementById("manage-format-hint");
  if (isVocab) {
    hintEl.innerHTML = `
              <strong>Định dạng từ vựng (mỗi từ 1 dòng):</strong><br>
              • 4 cột: <code class="bg-white px-1.5 py-0.5 rounded font-mono">Hán tự | Pinyin | Từ loại | Nghĩa tiếng Việt</code><br>
              • 3 cột: <code class="bg-white px-1.5 py-0.5 rounded font-mono">Hán tự | Pinyin | Nghĩa tiếng Việt</code>
          `;
    document.getElementById("manage-textarea-label").textContent =
      "Danh sách từ vựng:";
    document.getElementById("manage-textarea").placeholder =
      "你好 | nǐ hǎo | đgt. | xin chào, chào bạn";
  } else {
    hintEl.innerHTML = `
              <strong>Định dạng mẫu câu (mỗi câu 1 dòng, các từ/cụm từ cách nhau bởi dấu cách):</strong><br>
              • <code class="bg-white px-1.5 py-0.5 rounded font-mono">Các từ cách nhau bởi dấu cách | Pinyin cả câu | Nghĩa tiếng Việt</code><br>
              • Ví dụ: <code class="bg-white px-1.5 py-0.5 rounded font-mono">我 是 中国 人 。 | Wǒ shì Zhōngguó rén. | Tôi là người Trung Quốc.</code>
          `;
    document.getElementById("manage-textarea-label").textContent =
      "Danh sách mẫu câu:";
    document.getElementById("manage-textarea").placeholder =
      "我 是 中国 人 。 | Wǒ shì Zhōngguó rén. | Tôi là người Trung Quốc.";
  }

  populateManageSelect();
  if (createNew && isVocab) {
    prepareNewLessonInModal();
  } else {
    const targetId =
      currentLessonId !== "ALL" ? currentLessonId : curriculum[0].id;
    loadLessonIntoManageModal(targetId);
  }
  document.getElementById("modal-manage").classList.remove("hidden");
}

function closeManageModal() {
  document.getElementById("modal-manage").classList.add("hidden");
}

function populateManageSelect() {
  const sel = document.getElementById("manage-select-lesson");
  sel.innerHTML = "";
  const isVocab = activeSection === "vocab";
  curriculum.forEach((l) => {
    const opt = document.createElement("option");
    opt.value = l.id;
    const count = isVocab ? l.words.length : l.sentences.length;
    opt.textContent = `${l.title} (${count} ${isVocab ? "từ" : "câu"})`;
    sel.appendChild(opt);
  });
}

function loadLessonIntoManageModal(lessonId) {
  manageEditingLessonId = lessonId;
  const sel = document.getElementById("manage-select-lesson");
  sel.value = lessonId;

  const lesson = curriculum.find((l) => l.id === lessonId);
  if (!lesson) return;

  document.getElementById("manage-input-title").value = lesson.title;
  const ta = document.getElementById("manage-textarea");

  if (activeSection === "vocab") {
    ta.value = lesson.words
      .map((w) => `${w.hanzi} | ${w.pinyin} | ${w.pos} | ${w.meaning}`)
      .join("\n");
  } else {
    ta.value = lesson.sentences
      .map((s) => `${s.tokens.join(" ")} | ${s.pinyin} | ${s.meaning}`)
      .join("\n");
  }
  updateManageValidCount();
}

function onManageSelectChange() {
  const val = document.getElementById("manage-select-lesson").value;
  if (val && val !== "__NEW__") {
    loadLessonIntoManageModal(val);
  }
}

function prepareNewLessonInModal() {
  manageEditingLessonId = "__NEW__";
  const nextNum = curriculum.length + 1;
  const sel = document.getElementById("manage-select-lesson");

  let draft = sel.querySelector('option[value="__NEW__"]');
  if (!draft) {
    draft = document.createElement("option");
    draft.value = "__NEW__";
    sel.appendChild(draft);
  }
  draft.textContent = `+ Bài ${nextNum} (Đang tạo mới...)`;
  sel.value = "__NEW__";

  document.getElementById("manage-input-title").value =
    `Bài ${nextNum}: Chủ đề mới`;
  document.getElementById("manage-textarea").value = "";
  updateManageValidCount();
  document.getElementById("manage-input-title").focus();
}

function parseVocabLines(raw) {
  const out = [];
  (raw || "").split(/\r?\n/).forEach((line) => {
    const clean = line.trim();
    if (!clean || clean.startsWith("//") || clean.startsWith("#")) return;
    let parts = clean.includes("|")
      ? clean.split("|").map((s) => s.trim())
      : clean.includes(" - ")
        ? clean.split(" - ").map((s) => s.trim())
        : clean.split("\t").map((s) => s.trim());

    if (parts.length >= 4) {
      const [hanzi, pinyin, pos, ...rest] = parts;
      const meaning = rest.join(" | ");
      if (hanzi && meaning) out.push({ hanzi, pinyin, pos, meaning });
    } else if (parts.length === 3) {
      const [hanzi, pinyin, meaning] = parts;
      if (hanzi && meaning) out.push({ hanzi, pinyin, pos: "", meaning });
    } else if (parts.length === 2) {
      const [hanzi, meaning] = parts;
      if (hanzi && meaning)
        out.push({ hanzi, pinyin: "", pos: "", meaning });
    }
  });
  return out;
}

function parseSentenceLines(raw) {
  const out = [];
  (raw || "").split(/\r?\n/).forEach((line) => {
    const clean = line.trim();
    if (!clean || clean.startsWith("//") || clean.startsWith("#")) return;
    const parts = clean.split("|").map((s) => s.trim());
    if (parts.length >= 3) {
      const [rawTokens, pinyin, ...rest] = parts;
      const meaning = rest.join(" | ");
      const tokens = rawTokens.includes(" ")
        ? rawTokens.split(/\s+/).filter(Boolean)
        : Array.from(rawTokens).filter((c) => c.trim() !== "");
      if (tokens.length >= 2 && meaning) {
        out.push({
          tokens,
          tokenPinyins: [],
          hanzi: tokens.join(""),
          pinyin,
          meaning,
        });
      }
    }
  });
  return out;
}

function updateManageValidCount() {
  const raw = document.getElementById("manage-textarea").value;
  const list =
    activeSection === "vocab"
      ? parseVocabLines(raw)
      : parseSentenceLines(raw);
  document.getElementById("manage-valid-count").textContent =
    `Hợp lệ: ${list.length}`;
}

function saveManageData() {
  const title = document
    .getElementById("manage-input-title")
    .value.trim();
  const raw = document.getElementById("manage-textarea").value;
  const isVocab = activeSection === "vocab";

  if (!title) {
    showToast("Vui lòng nhập tên bài học.", "error");
    return;
  }

  const shortName = title.includes(":")
    ? title.split(":")[0].trim()
    : title.slice(0, 14);

  if (isVocab) {
    const words = parseVocabLines(raw);
    if (words.length < 2) {
      showToast("Cần ít nhất 2 từ vựng hợp lệ.", "error");
      return;
    }
    if (manageEditingLessonId === "__NEW__") {
      const newId = "lesson_custom_" + Date.now();
      curriculum.push({
        id: newId,
        shortName,
        title,
        words: words.map((w, i) => ({
          uid: `${newId}_w_${i}_${w.hanzi}`,
          ...w,
        })),
        sentences: [],
      });
      currentLessonId = newId;
    } else {
      const idx = curriculum.findIndex(
        (l) => l.id === manageEditingLessonId,
      );
      if (idx !== -1) {
        curriculum[idx].title = title;
        curriculum[idx].shortName = shortName;
        curriculum[idx].words = words.map((w, i) => ({
          uid: `${manageEditingLessonId}_w_${i}_${w.hanzi}`,
          ...w,
        }));
        currentLessonId = manageEditingLessonId;
      }
    }
  } else {
    const sentences = parseSentenceLines(raw);
    if (sentences.length < 2) {
      showToast(
        "Cần ít nhất 2 mẫu câu hợp lệ (đúng định dạng 3 cột phân cách bởi |).",
        "error",
      );
      return;
    }
    if (manageEditingLessonId === "__NEW__") {
      const newId = "lesson_custom_" + Date.now();
      curriculum.push({
        id: newId,
        shortName,
        title,
        words: [],
        sentences: sentences.map((s, i) => ({
          uid: `${newId}_s_${i}_${s.hanzi}`,
          ...s,
        })),
      });
      currentLessonId = newId;
    } else {
      const idx = curriculum.findIndex(
        (l) => l.id === manageEditingLessonId,
      );
      if (idx !== -1) {
        curriculum[idx].title = title;
        curriculum[idx].shortName = shortName;
        curriculum[idx].sentences = sentences.map((s, i) => ({
          uid: `${manageEditingLessonId}_s_${i}_${s.hanzi}`,
          ...s,
        }));
        currentLessonId = manageEditingLessonId;
      }
    }
  }

  persistCurriculum();
  renderLessonSelectorBar();
  closeManageModal();
  restartCurrentSession();
  showToast(`Đã lưu "${title}".`, "success");
}

function deleteLessonInModal() {
  if (curriculum.length <= 1) {
    showToast("Không thể xóa bài học cuối cùng.", "error");
    return;
  }
  if (manageEditingLessonId === "__NEW__") {
    loadLessonIntoManageModal(curriculum[0].id);
    return;
  }
  const idx = curriculum.findIndex((l) => l.id === manageEditingLessonId);
  if (idx !== -1) {
    const name = curriculum[idx].title;
    curriculum.splice(idx, 1);
    if (currentLessonId === manageEditingLessonId) {
      currentLessonId = curriculum[0].id;
    }
    persistCurriculum();
    renderLessonSelectorBar();
    populateManageSelect();
    loadLessonIntoManageModal(curriculum[0].id);
    restartCurrentSession();
    showToast(`Đã xóa "${name}".`, "info");
  }
}

function resetAllDefaultData() {
  safeRemoveStorage(STORAGE_KEY);
  currentLessonId = "lesson_1";
  initAppData();
  renderLessonSelectorBar();
  populateManageSelect();
  loadLessonIntoManageModal("lesson_1");
  restartCurrentSession();
  showToast(
    "Đã khôi phục toàn bộ dữ liệu gốc (167 từ & 40 câu).",
    "info",
  );
}

// ==========================================
// TIỆN ÍCH CHUNG & PHÍM TẮT BÀN PHÍM
// ==========================================
function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function showToast(msg, type = "info") {
  const container = document.getElementById("toast-container");
  const el = document.createElement("div");
  const colors = {
    success: "bg-emerald-600 text-white",
    error: "bg-rose-600 text-white",
    info: "bg-slate-800 text-white",
  };
  el.className = `${colors[type] || colors.info} px-4 py-3 rounded-2xl shadow-lg text-xs sm:text-sm font-semibold transition-all duration-300 translate-y-2 opacity-0 pointer-events-auto`;
  el.textContent = msg;
  container.appendChild(el);
  requestAnimationFrame(() =>
    el.classList.remove("translate-y-2", "opacity-0"),
  );
  setTimeout(() => {
    el.classList.add("opacity-0", "translate-y-2");
    setTimeout(() => el.remove(), 300);
  }, 3000);
}

document.addEventListener("keydown", (e) => {
  if (
    !document.getElementById("modal-manage").classList.contains("hidden")
  )
    return;
  if (
    !document
      .getElementById("drawer-reference")
      .classList.contains("hidden")
  )
    return;
  if (
    !document
      .getElementById("section-summary")
      .classList.contains("hidden")
  )
    return;

  const isTypingField =
    document.activeElement && document.activeElement.tagName === "INPUT";

  if (activeSection === "vocab") {
    if (["1", "2", "3", "4"].includes(e.key) && !vocabSession.answered) {
      const idx = parseInt(e.key, 10) - 1;
      const btns = document.querySelectorAll(".v-opt-btn");
      if (btns[idx]) btns[idx].click();
    } else if (e.code === "Space") {
      e.preventDefault();
      if (!hanziOnlyMode) playCurrentAudio();
    } else if (e.key === "Enter" && vocabSession.answered) {
      e.preventDefault();
      nextVocabQuestion();
    }
  } else {
    if (sentenceMode === "meaning-choice") {
      if (
        ["1", "2", "3", "4"].includes(e.key) &&
        !sentenceSession.answered
      ) {
        const idx = parseInt(e.key, 10) - 1;
        const btns = document.querySelectorAll(".s-opt-btn");
        if (btns[idx]) btns[idx].click();
      } else if (e.code === "Space") {
        e.preventDefault();
        if (!hanziOnlyMode) playCurrentAudio();
      } else if (e.key === "Enter" && sentenceSession.answered) {
        e.preventDefault();
        nextSentenceQuestion();
      }
    } else {
      if (
        e.key === "Backspace" &&
        !isTypingField &&
        !sentenceSession.answered &&
        sentenceSession.selectedIds.length > 0
      ) {
        e.preventDefault();
        const lastId =
          sentenceSession.selectedIds[
            sentenceSession.selectedIds.length - 1
          ];
        removeTokenFromSelection(lastId);
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (!sentenceSession.answered) {
          if (sentenceTypingMode) checkTypedSentence();
          else checkBuiltSentence();
        } else {
          nextSentenceQuestion();
        }
      }
    }
  }
});

// ==========================================
// KHỞI CHẠY ỨNG DỤNG
// ==========================================
document.addEventListener("DOMContentLoaded", () => {
  initAppData();
  renderLessonSelectorBar();
  startVocabSession();
});