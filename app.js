(() => {
  "use strict";

  // ==========================================
  // CẤU HÌNH & QUẢN LÝ STORAGE AN TOÀN
  // ==========================================
  const PREFS_STORAGE_KEY = "hsk1_master_prefs_v1";
  const PUNCTUATION_TOKEN_RE =
    /^[\s，。！？、；：“”‘’（）【】《》—\-.,!?;:'"()]+$/;
  const TRAILING_PUNCT_RE =
    /[，。！？、；：“”‘’（）【】《》—\-.,!?;:'"()]+$/g;
  const LETTERS = ["A", "B", "C", "D"];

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
  // TRẠNG THÁI ỨNG DỤNG & CACHE DOM
  // ==========================================
  let curriculum = [];
  let activeSection = "vocab"; // 'vocab' | 'sentence'
  let currentLessonId = "lesson_1";

  let vocabMode = "zh-to-vi"; // 'zh-to-vi' | 'vi-to-zh' | 'listen-to-vi'
  let sentenceMode = "word-order"; // 'word-order' | 'meaning-choice' | 'vi-to-zh'
  let sentenceTypingMode = false;

  let hanziOnlyMode = false;
  let showPinyin = true;
  let showPos = true;
  let enableAudio = true;
  let savedDisplayPrefs = { pinyin: true, pos: true, audio: true };

  function createSessionState(questions = [], isRetry = false) {
    return {
      questions,
      index: 0,
      correct: 0,
      wrong: 0,
      streak: 0,
      maxStreak: 0,
      wrongItems: [],
      answered: false,
      isRetry,
      bankTokens: [], // [{ id, text, pinyin, used }]
      selectedIds: [], // [tokenId, ...]
    };
  }

  let vocabSession = createSessionState();
  let sentenceSession = createSessionState();

  let manageEditingLessonId = null;
  let pendingConfirmAction = null;
  let lastFocusedElement = null;
  let drawerSearchTimer = null;
  let warnedNoZhVoice = false;
  let zhVoice = null;

  const dom = {};

  function cacheDom() {
    const ids = [
      "btn-brand-home",
      "header-subtitle",
      "nav-tab-vocab",
      "nav-badge-vocab",
      "nav-tab-sentence",
      "nav-badge-sentence",
      "btn-open-drawer",
      "btn-drawer-label",
      "toast-container",
      "active-lesson-banner",
      "lesson-selector-bar",
      "controls-toolbar",
      "vocab-modes-group",
      "sentence-modes-group",
      "label-hanzi-only",
      "toggle-hanzi-only",
      "wrap-toggle-pinyin",
      "toggle-pinyin",
      "wrap-toggle-pos",
      "toggle-pos",
      "wrap-toggle-audio",
      "toggle-audio",
      "btn-restart-session",
      "section-vocab-play",
      "vq-index",
      "vq-total",
      "vq-correct",
      "vq-wrong",
      "vq-progress",
      "vq-streak",
      "vq-badge",
      "vq-audio-btn",
      "vq-main",
      "vq-sub",
      "vq-pos",
      "vq-options",
      "vq-feedback",
      "vq-fb-icon",
      "vq-fb-title",
      "vq-fb-desc",
      "vq-next-btn",
      "section-sentence-play",
      "sq-index",
      "sq-total",
      "sq-correct",
      "sq-wrong",
      "sq-progress",
      "sq-streak",
      "sq-badge",
      "btn-toggle-typing",
      "sq-audio-btn",
      "sq-main",
      "sq-sub",
      "sq-builder-area",
      "sq-selected-slots",
      "sq-word-bank",
      "sq-builder-actions",
      "btn-clear-tokens",
      "btn-check-sentence",
      "sq-typing-area",
      "sq-typing-input",
      "btn-check-typed",
      "sq-options-area",
      "sq-feedback",
      "sq-fb-icon",
      "sq-fb-title",
      "sq-fb-desc",
      "sq-next-btn",
      "section-empty",
      "empty-title",
      "empty-desc",
      "btn-empty-manage",
      "section-summary",
      "summary-subtitle",
      "sum-accuracy",
      "sum-score",
      "sum-streak",
      "wrong-review-box",
      "wrong-count-badge",
      "wrong-items-list",
      "btn-retry-wrong",
      "btn-restart-from-summary",
      "drawer-reference",
      "drawer-backdrop",
      "drawer-title",
      "btn-close-drawer",
      "drawer-search",
      "drawer-list",
      "btn-drawer-edit",
      "btn-drawer-done",
      "modal-manage",
      "modal-manage-backdrop",
      "modal-manage-heading",
      "modal-manage-sub",
      "btn-close-manage",
      "manage-select-lesson",
      "btn-new-lesson",
      "btn-delete-lesson",
      "manage-input-title",
      "manage-format-hint",
      "manage-textarea-label",
      "manage-valid-count",
      "manage-textarea",
      "btn-reset-default",
      "btn-export-json",
      "btn-import-json",
      "manage-import-file",
      "btn-cancel-manage",
      "btn-save-manage",
      "modal-confirm",
      "modal-confirm-backdrop",
      "modal-confirm-title",
      "modal-confirm-desc",
      "btn-confirm-cancel",
      "btn-confirm-ok",
    ];
    ids.forEach((id) => {
      dom[id] = document.getElementById(id);
    });
  }

  // ==========================================
  // CHUẨN HÓA & LƯU DỮ LIỆU + TÙY CHỌN
  // ==========================================
  function splitHanziTokensFallback(text) {
    if (text.includes(" ")) {
      return text.split(/\s+/).filter(Boolean);
    }
    return Array.from(text).filter((ch) => ch.trim() !== "");
  }

  function isPunctuationToken(token) {
    return PUNCTUATION_TOKEN_RE.test(String(token || ""));
  }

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

  function serializeCurriculum(list) {
    return list.map((l) => ({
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
      currentLessonId = curriculum[0].id;
    }
  }

  function persistCurriculum() {
    safeWriteStorage(STORAGE_KEY, JSON.stringify(serializeCurriculum(curriculum)));
  }

  function savePreferences() {
    safeWriteStorage(
      PREFS_STORAGE_KEY,
      JSON.stringify({
        activeSection,
        currentLessonId,
        vocabMode,
        sentenceMode,
        hanziOnlyMode,
        showPinyin,
        showPos,
        enableAudio,
        savedDisplayPrefs,
      }),
    );
  }

  function loadPreferences() {
    const raw = safeReadStorage(PREFS_STORAGE_KEY);
    if (!raw) return;
    try {
      const p = JSON.parse(raw);
      if (p.activeSection === "vocab" || p.activeSection === "sentence") {
        activeSection = p.activeSection;
      }
      if (typeof p.currentLessonId === "string" && p.currentLessonId) {
        currentLessonId = p.currentLessonId;
      }
      if (["zh-to-vi", "vi-to-zh", "listen-to-vi"].includes(p.vocabMode)) {
        vocabMode = p.vocabMode;
      }
      if (
        ["word-order", "meaning-choice", "vi-to-zh"].includes(p.sentenceMode)
      ) {
        sentenceMode = p.sentenceMode;
      }
      if (p.savedDisplayPrefs && typeof p.savedDisplayPrefs === "object") {
        savedDisplayPrefs = {
          pinyin: Boolean(p.savedDisplayPrefs.pinyin),
          pos: Boolean(p.savedDisplayPrefs.pos),
          audio: Boolean(p.savedDisplayPrefs.audio),
        };
      }
      hanziOnlyMode = Boolean(p.hanziOnlyMode);
      showPinyin = hanziOnlyMode
        ? false
        : typeof p.showPinyin === "boolean"
          ? p.showPinyin
          : true;
      showPos = hanziOnlyMode
        ? false
        : typeof p.showPos === "boolean"
          ? p.showPos
          : true;
      enableAudio = hanziOnlyMode
        ? false
        : typeof p.enableAudio === "boolean"
          ? p.enableAudio
          : true;
    } catch (e) {}
  }

  function getLessonWords(lessonId) {
    if (lessonId === "ALL") {
      return curriculum.reduce((acc, l) => acc.concat(l.words), []);
    }
    const found = curriculum.find((l) => l.id === lessonId);
    return found ? found.words : [];
  }

  function getLessonSentences(lessonId) {
    if (lessonId === "ALL") {
      return curriculum.reduce((acc, l) => acc.concat(l.sentences), []);
    }
    const found = curriculum.find((l) => l.id === lessonId);
    return found ? found.sentences : [];
  }

  // ==========================================
  // HELPER DÙNG CHUNG CHO CẢ 2 PHÂN HỆ
  // ==========================================
  function pickDistractors(target, lessonPool, allPool, isConflictFn, limit = 3) {
    const candidates = [
      ...shuffleArray(lessonPool.filter((item) => !isConflictFn(item, target))),
      ...shuffleArray(allPool.filter((item) => !isConflictFn(item, target))),
    ];
    const distractors = [];
    for (const item of candidates) {
      if (distractors.length >= limit) break;
      if (!distractors.some((d) => isConflictFn(d, item))) {
        distractors.push(item);
      }
    }
    return distractors;
  }

  function updateProgressHeader(prefix, session) {
    const total = session.questions.length;
    dom[`${prefix}-index`].textContent = session.index + 1;
    dom[`${prefix}-total`].textContent = total;
    dom[`${prefix}-correct`].textContent = session.correct;
    dom[`${prefix}-wrong`].textContent = session.wrong;
    dom[`${prefix}-streak`].textContent = session.streak;
    dom[`${prefix}-progress`].style.width =
      `${Math.max(4, (session.index / total) * 100)}%`;
    dom[`${prefix}-feedback`].classList.add("hidden");
  }

  function applyMcqResultStyles(selector, targetUid, selectedUid, isCorrect) {
    document.querySelectorAll(selector).forEach((btn) => {
      btn.disabled = true;
      const uid = btn.dataset.uid;
      const letter = btn.querySelector(".opt-letter");
      if (uid === targetUid) {
        btn.className = `${selector.slice(1)} w-full text-left p-4 sm:p-5 rounded-2xl bg-emerald-50 border-2 border-emerald-500 flex items-center gap-3.5 shadow-sm`;
        letter.className =
          "opt-letter w-8 h-8 rounded-xl bg-emerald-500 text-white font-bold text-sm flex items-center justify-center shrink-0";
        letter.textContent = "✓";
      } else if (uid === selectedUid && !isCorrect) {
        btn.className = `${selector.slice(1)} w-full text-left p-4 sm:p-5 rounded-2xl bg-rose-50 border-2 border-rose-500 flex items-center gap-3.5 shadow-sm`;
        letter.className =
          "opt-letter w-8 h-8 rounded-xl bg-rose-500 text-white font-bold text-sm flex items-center justify-center shrink-0";
        letter.textContent = "✕";
      } else {
        btn.classList.add("opacity-45");
      }
    });
  }

  function renderFeedbackBanner(
    prefix,
    session,
    isCorrect,
    descText,
    streakPrefix,
  ) {
    const fb = dom[`${prefix}-feedback`];
    const fbIcon = dom[`${prefix}-fb-icon`];
    const fbTitle = dom[`${prefix}-fb-title`];
    const fbDesc = dom[`${prefix}-fb-desc`];
    const nextBtn = dom[`${prefix}-next-btn`];

    fbDesc.textContent = descText;

    if (isCorrect) {
      session.correct++;
      session.streak++;
      session.maxStreak = Math.max(session.maxStreak, session.streak);
      dom[`${prefix}-correct`].textContent = session.correct;
      dom[`${prefix}-streak`].textContent = session.streak;

      fb.className =
        "rounded-2xl p-4 bg-emerald-50 border border-emerald-200 text-emerald-900 flex flex-col sm:flex-row items-center justify-between gap-4";
      fbIcon.className =
        "w-10 h-10 rounded-full bg-emerald-500 text-white font-bold flex items-center justify-center shrink-0";
      fbIcon.textContent = "✓";
      fbTitle.textContent =
        session.streak >= 3
          ? `${streakPrefix}! Chuỗi ${session.streak} câu đúng!`
          : "Chính xác!";
      nextBtn.className =
        "w-full sm:w-auto px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 font-bold text-white shadow-sm flex items-center justify-center gap-2 transition-all shrink-0";
    } else {
      session.wrong++;
      session.streak = 0;
      dom[`${prefix}-wrong`].textContent = session.wrong;
      dom[`${prefix}-streak`].textContent = 0;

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

  // ==========================================
  // CHUYỂN ĐỔI PHÂN HỆ & THANH CHỌN BÀI
  // ==========================================
  function syncSectionTabsUI() {
    const isVocab = activeSection === "vocab";
    dom["nav-tab-vocab"].className = isVocab
      ? "flex-1 sm:flex-initial px-4 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-all bg-white text-indigo-700 shadow-sm flex items-center justify-center gap-1.5"
      : "flex-1 sm:flex-initial px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all text-slate-600 hover:text-slate-900 flex items-center justify-center gap-1.5";
    dom["nav-tab-sentence"].className = !isVocab
      ? "flex-1 sm:flex-initial px-4 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-all bg-white text-indigo-700 shadow-sm flex items-center justify-center gap-1.5"
      : "flex-1 sm:flex-initial px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all text-slate-600 hover:text-slate-900 flex items-center justify-center gap-1.5";

    dom["vocab-modes-group"].classList.toggle("hidden", !isVocab);
    dom["vocab-modes-group"].classList.toggle("flex", isVocab);
    dom["sentence-modes-group"].classList.toggle("hidden", isVocab);
    dom["sentence-modes-group"].classList.toggle("flex", !isVocab);
    dom["wrap-toggle-pos"].classList.toggle("hidden", !isVocab);
    dom["btn-drawer-label"].textContent = isVocab
      ? "Xem bảng từ bài này"
      : "Bảng câu bài này";
  }

  function syncModeTabsUI() {
    document.querySelectorAll(".vmode-tab").forEach((btn) => {
      const isActive = btn.dataset.vmode === vocabMode;
      btn.className = isActive
        ? "vmode-tab flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-all bg-white text-indigo-700 shadow-sm flex items-center justify-center gap-1"
        : "vmode-tab flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all text-slate-600 hover:text-slate-900 flex items-center justify-center gap-1";
    });
    document.querySelectorAll(".smode-tab").forEach((btn) => {
      const isActive = btn.dataset.smode === sentenceMode;
      btn.className = isActive
        ? "smode-tab flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-all bg-white text-indigo-700 shadow-sm"
        : "smode-tab flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all text-slate-600 hover:text-slate-900";
    });
  }

  function switchSection(section) {
    activeSection = section;
    syncSectionTabsUI();
    savePreferences();
    renderLessonSelectorBar();
    restartCurrentSession();
  }

  function renderLessonSelectorBar() {
    const bar = dom["lesson-selector-bar"];
    bar.innerHTML = "";

    const totalWords = getLessonWords("ALL").length;
    const totalSentences = getLessonSentences("ALL").length;

    dom["nav-badge-vocab"].textContent = totalWords;
    dom["nav-badge-sentence"].textContent = totalSentences;
    dom["header-subtitle"].textContent =
      `${curriculum.length} Bài • ${totalWords} Từ vựng & ${totalSentences} Mẫu câu`;

    const isVocab = activeSection === "vocab";
    const totalAll = isVocab ? totalWords : totalSentences;
    const frag = document.createDocumentFragment();

    const allActive = currentLessonId === "ALL";
    const allBtn = document.createElement("button");
    allBtn.type = "button";
    allBtn.dataset.lessonId = "ALL";
    allBtn.className = `px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 border ${
      allActive
        ? "bg-emerald-600 text-white border-emerald-600 shadow-md shadow-emerald-600/20"
        : "bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200/80"
    }`;
    allBtn.innerHTML = `<span>Tất cả</span><span class="px-1.5 py-0.5 rounded-md text-[11px] ${allActive ? "bg-white/25 text-white" : "bg-white text-slate-600"}">${totalAll}</span>`;
    frag.appendChild(allBtn);

    curriculum.forEach((lesson) => {
      const count = isVocab ? lesson.words.length : lesson.sentences.length;
      const active = currentLessonId === lesson.id;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.lessonId = lesson.id;
      btn.className = `px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 border ${
        active
          ? "bg-indigo-600 text-white border-indigo-600 shadow-md shadow-indigo-600/25"
          : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50"
      }`;
      btn.innerHTML = `<span>${escapeHtml(lesson.shortName)}</span><span class="px-1.5 py-0.5 rounded-md text-[11px] ${active ? "bg-white/25 text-white" : "bg-slate-100 text-slate-600"}">${count}</span>`;
      frag.appendChild(btn);
    });

    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.dataset.action = "add";
    addBtn.className =
      "px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/90 transition-all";
    addBtn.textContent = isVocab ? "+ Thêm bài mới" : "+ Thêm câu mới";
    frag.appendChild(addBtn);

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.dataset.action = "manage";
    editBtn.className =
      "px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200 transition-all";
    editBtn.textContent = isVocab
      ? "Quản lý / Sửa từ"
      : "Sửa danh sách câu";
    frag.appendChild(editBtn);

    bar.appendChild(frag);

    const unitText = isVocab ? "từ" : "câu";
    if (currentLessonId === "ALL") {
      dom["active-lesson-banner"].textContent =
        `Tất cả ${curriculum.length} bài (${totalAll} ${unitText})`;
    } else {
      const lObj = curriculum.find((l) => l.id === currentLessonId);
      if (lObj) {
        dom["active-lesson-banner"].textContent =
          `${lObj.title} (${isVocab ? lObj.words.length : lObj.sentences.length} ${unitText})`;
      }
    }
  }

  function selectLesson(lessonId) {
    currentLessonId = lessonId;
    savePreferences();
    renderLessonSelectorBar();
    restartCurrentSession();
  }

  // ==========================================
  // TÙY CHỌN HIỂN THỊ & CHỈ CHỮ HÁN (KHÔNG RESET CÂU)
  // ==========================================
  function syncDisplayControlsUI() {
    dom["toggle-hanzi-only"].checked = hanziOnlyMode;
    dom["toggle-pinyin"].checked = hanziOnlyMode ? false : showPinyin;
    dom["toggle-pos"].checked = hanziOnlyMode ? false : showPos;
    dom["toggle-audio"].checked = hanziOnlyMode ? false : enableAudio;

    dom["toggle-pinyin"].disabled = hanziOnlyMode;
    dom["toggle-pos"].disabled = hanziOnlyMode;
    dom["toggle-audio"].disabled = hanziOnlyMode;

    dom["wrap-toggle-pinyin"].classList.toggle("opacity-40", hanziOnlyMode);
    dom["wrap-toggle-pinyin"].classList.toggle(
      "pointer-events-none",
      hanziOnlyMode,
    );
    dom["wrap-toggle-pos"].classList.toggle("opacity-40", hanziOnlyMode);
    dom["wrap-toggle-pos"].classList.toggle(
      "pointer-events-none",
      hanziOnlyMode,
    );
    dom["wrap-toggle-audio"].classList.toggle("opacity-40", hanziOnlyMode);
    dom["wrap-toggle-audio"].classList.toggle(
      "pointer-events-none",
      hanziOnlyMode,
    );

    dom["label-hanzi-only"].className = hanziOnlyMode
      ? "inline-flex items-center gap-2 cursor-pointer select-none px-2.5 py-1 rounded-xl border border-indigo-600 bg-indigo-600 text-white shadow-sm transition-all"
      : "inline-flex items-center gap-2 cursor-pointer select-none px-2.5 py-1 rounded-xl border border-slate-200 bg-slate-50 hover:border-indigo-300 transition-all";
    dom["label-hanzi-only"].querySelector("span").className = hanziOnlyMode
      ? "text-xs sm:text-sm font-bold text-white"
      : "text-xs sm:text-sm font-bold text-indigo-700";
  }

  function syncActiveQuestionDisplayPrefs() {
    if (
      activeSection === "vocab" &&
      !dom["section-vocab-play"].classList.contains("hidden") &&
      vocabSession.questions.length > 0
    ) {
      applyVocabDisplayPrefs();
    } else if (
      activeSection === "sentence" &&
      !dom["section-sentence-play"].classList.contains("hidden") &&
      sentenceSession.questions.length > 0
    ) {
      applySentenceDisplayPrefs();
    }
  }

  function onHanziOnlyChange(skipSyncQuestion = false) {
    const checked = dom["toggle-hanzi-only"].checked;
    hanziOnlyMode = checked;

    if (checked) {
      savedDisplayPrefs = {
        pinyin: dom["toggle-pinyin"].checked,
        pos: dom["toggle-pos"].checked,
        audio: dom["toggle-audio"].checked,
      };
      showPinyin = false;
      showPos = false;
      enableAudio = false;
      cancelSpeech();

      syncDisplayControlsUI();
      savePreferences();

      if (
        activeSection === "vocab" &&
        vocabMode === "listen-to-vi" &&
        !skipSyncQuestion
      ) {
        setVocabMode("zh-to-vi");
        return;
      }
    } else {
      showPinyin = savedDisplayPrefs.pinyin;
      showPos = savedDisplayPrefs.pos;
      enableAudio = savedDisplayPrefs.audio;
      syncDisplayControlsUI();
      savePreferences();
    }

    if (!skipSyncQuestion) {
      syncActiveQuestionDisplayPrefs();
    }
  }

  function onDisplayPrefChange() {
    if (hanziOnlyMode) return;
    showPinyin = dom["toggle-pinyin"].checked;
    showPos = dom["toggle-pos"].checked;
    enableAudio = dom["toggle-audio"].checked;
    savedDisplayPrefs = { pinyin: showPinyin, pos: showPos, audio: enableAudio };
    savePreferences();
    syncActiveQuestionDisplayPrefs();
  }

  // ==========================================
  // ĐIỀU KHIỂN PHIÊN LUYỆN TẬP CHUNG
  // ==========================================
  function showPlayArea(target) {
    dom["section-vocab-play"].classList.toggle("hidden", target !== "vocab");
    dom["section-sentence-play"].classList.toggle(
      "hidden",
      target !== "sentence",
    );
    dom["section-empty"].classList.toggle("hidden", target !== "empty");
    dom["section-summary"].classList.toggle("hidden", target !== "summary");
    dom["controls-toolbar"].classList.toggle("hidden", target === "summary");
  }

  function showEmptyState(isVocab, count) {
    const unit = isVocab ? "từ vựng" : "mẫu câu";
    const activeLesson = curriculum.find((l) => l.id === currentLessonId);
    const title = activeLesson ? activeLesson.title : "Bài học hiện tại";
    dom["empty-title"].textContent = `${title} chưa đủ ${unit}`;
    dom["empty-desc"].textContent =
      `Hiện có ${count} ${unit}. Cần ít nhất 2 ${unit} để bắt đầu luyện tập.`;
    showPlayArea("empty");
  }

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

  // ==========================================
  // PHÂN HỆ 1: HỌC TỪ VỰNG
  // ==========================================
  function setVocabMode(mode) {
    if (hanziOnlyMode && mode === "listen-to-vi") {
      dom["toggle-hanzi-only"].checked = false;
      onHanziOnlyChange(true);
    }
    vocabMode = mode;
    syncModeTabsUI();
    savePreferences();
    startVocabSession();
  }

  function startVocabSession(customList = null, isRetry = false) {
    const lessonWords = customList || getLessonWords(currentLessonId);
    const allWords = getLessonWords("ALL");

    if (lessonWords.length === 0 || (!isRetry && lessonWords.length < 2)) {
      vocabSession = createSessionState([], isRetry);
      showEmptyState(true, lessonWords.length);
      return;
    }

    const isWordConflict = (a, b) =>
      a.hanzi === b.hanzi || a.meaning === b.meaning;

    const questions = shuffleArray(lessonWords).map((target) => {
      const distractors = pickDistractors(
        target,
        lessonWords,
        allWords,
        isWordConflict,
      );
      return {
        word: target,
        options: shuffleArray([target, ...distractors]),
      };
    });

    vocabSession = createSessionState(questions, isRetry);
    showPlayArea("vocab");
    renderVocabQuestion();
  }

  function formatVocabFeedbackDesc(word) {
    if (hanziOnlyMode) {
      return `${word.hanzi} — ${word.meaning}`;
    }
    const py = word.pinyin ? ` (${word.pinyin})` : "";
    const pos = word.pos ? ` [${word.pos}]` : "";
    return `${word.hanzi}${py}${pos} — ${word.meaning}`;
  }

  function applyVocabDisplayPrefs() {
    const q = vocabSession.questions[vocabSession.index];
    if (!q) return;

    if (vocabMode === "zh-to-vi") {
      dom["vq-badge"].textContent = hanziOnlyMode
        ? "Chế độ Chỉ chữ Hán — Chọn nghĩa tiếng Việt đúng"
        : "Nhìn chữ Hán, chọn nghĩa tiếng Việt đúng";
      dom["vq-audio-btn"].classList.toggle(
        "hidden",
        !enableAudio || hanziOnlyMode,
      );

      if (!hanziOnlyMode && showPinyin && q.word.pinyin) {
        dom["vq-sub"].textContent = q.word.pinyin;
        dom["vq-sub"].className =
          "text-lg sm:text-xl font-semibold text-indigo-600";
        dom["vq-sub"].classList.remove("hidden");
      } else {
        dom["vq-sub"].classList.add("hidden");
      }

      if (!hanziOnlyMode && showPos && q.word.pos) {
        dom["vq-pos"].querySelector("span").textContent = q.word.pos;
        dom["vq-pos"].classList.remove("hidden");
      } else {
        dom["vq-pos"].classList.add("hidden");
      }
    } else if (vocabMode === "vi-to-zh") {
      dom["vq-badge"].textContent = hanziOnlyMode
        ? "Chế độ Chỉ chữ Hán — Chọn đúng mặt chữ Hán"
        : "Nhìn nghĩa tiếng Việt, chọn chữ Hán tương ứng";
      dom["vq-audio-btn"].classList.add("hidden");
      dom["vq-sub"].classList.add("hidden");

      if (!hanziOnlyMode && showPos && q.word.pos) {
        dom["vq-pos"].querySelector("span").textContent =
          `Từ loại: ${q.word.pos}`;
        dom["vq-pos"].classList.remove("hidden");
      } else {
        dom["vq-pos"].classList.add("hidden");
      }
    } else {
      dom["vq-badge"].textContent =
        "Luyện nghe từ vựng — Bấm loa để nghe lại";
      dom["vq-audio-btn"].classList.remove("hidden");
      dom["vq-pos"].classList.add("hidden");
    }

    dom["vq-options"].querySelectorAll(".v-opt-pinyin").forEach((el) => {
      el.classList.toggle("hidden", hanziOnlyMode || !showPinyin);
    });
    dom["vq-options"].querySelectorAll(".v-opt-pos").forEach((el) => {
      el.classList.toggle("hidden", hanziOnlyMode || !showPos);
    });

    if (vocabSession.answered) {
      dom["vq-fb-desc"].textContent = formatVocabFeedbackDesc(q.word);
    }
  }

  function renderVocabQuestion() {
    vocabSession.answered = false;
    const q = vocabSession.questions[vocabSession.index];
    updateProgressHeader("vq", vocabSession);

    const mainEl = dom["vq-main"];
    const subEl = dom["vq-sub"];

    if (vocabMode === "zh-to-vi") {
      mainEl.className =
        "font-chinese text-5xl sm:text-6xl font-bold text-slate-900 tracking-wide mb-2";
      mainEl.textContent = q.word.hanzi;
      if (enableAudio && !hanziOnlyMode) speakMandarin(q.word.hanzi);
    } else if (vocabMode === "vi-to-zh") {
      mainEl.className =
        "text-2xl sm:text-3xl font-extrabold text-slate-900 leading-snug max-w-lg mx-auto";
      mainEl.textContent = q.word.meaning;
    } else {
      mainEl.className = "text-xl sm:text-2xl font-bold text-indigo-600";
      mainEl.textContent = "Đang phát âm thanh...";
      subEl.textContent = "Chọn nghĩa tiếng Việt khớp với từ bạn vừa nghe";
      subEl.className = "text-xs sm:text-sm font-medium text-slate-400 mt-1.5";
      subEl.classList.remove("hidden");
      speakMandarin(q.word.hanzi);
    }

    const optionsBox = dom["vq-options"];
    optionsBox.innerHTML = "";
    const frag = document.createDocumentFragment();

    q.options.forEach((opt, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.uid = opt.uid;
      btn.dataset.index = String(idx);
      btn.className =
        "v-opt-btn group w-full text-left p-4 sm:p-5 rounded-2xl bg-white border-2 border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/30 active:scale-[0.99] transition-all flex items-center gap-3.5 shadow-sm";

      let content = "";
      if (vocabMode === "zh-to-vi" || vocabMode === "listen-to-vi") {
        const posBadge = opt.pos
          ? `<span class="v-opt-pos inline-block px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[11px] font-semibold mr-1.5${hanziOnlyMode || !showPos ? " hidden" : ""}">${escapeHtml(opt.pos)}</span>`
          : "";
        content = `<div class="font-semibold text-sm sm:text-base text-slate-800 leading-snug">${posBadge}${escapeHtml(opt.meaning)}</div>`;
      } else {
        const pySub = opt.pinyin
          ? `<div class="v-opt-pinyin text-xs sm:text-sm font-medium text-slate-500 mt-0.5${hanziOnlyMode || !showPinyin ? " hidden" : ""}">${escapeHtml(opt.pinyin)}</div>`
          : "";
        content = `<div><div class="font-chinese text-2xl sm:text-3xl font-bold text-slate-900">${escapeHtml(opt.hanzi)}</div>${pySub}</div>`;
      }

      btn.innerHTML = `
        <span class="opt-letter w-8 h-8 rounded-xl bg-slate-100 group-hover:bg-indigo-100 text-slate-600 group-hover:text-indigo-700 font-bold text-sm flex items-center justify-center shrink-0 transition-colors">${LETTERS[idx]}</span>
        <div class="flex-1 min-w-0">${content}</div>
      `;
      frag.appendChild(btn);
    });

    optionsBox.appendChild(frag);
    applyVocabDisplayPrefs();
  }

  function handleVocabOptionClick(selected) {
    if (vocabSession.answered) return;
    vocabSession.answered = true;

    const q = vocabSession.questions[vocabSession.index];
    const isCorrect = selected.uid === q.word.uid;

    if (vocabMode === "vi-to-zh" && enableAudio && !hanziOnlyMode) {
      speakMandarin(q.word.hanzi);
    }

    applyMcqResultStyles(".v-opt-btn", q.word.uid, selected.uid, isCorrect);

    if (!isCorrect && !vocabSession.wrongItems.some((w) => w.uid === q.word.uid)) {
      vocabSession.wrongItems.push(q.word);
    }

    renderFeedbackBanner(
      "vq",
      vocabSession,
      isCorrect,
      formatVocabFeedbackDesc(q.word),
      "Tuyệt vời",
    );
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
  // PHÂN HỆ 2: HỌC CÂU
  // ==========================================
  function setSentenceMode(mode) {
    sentenceMode = mode;
    sentenceTypingMode = false;
    syncModeTabsUI();
    savePreferences();
    startSentenceSession();
  }

  function toggleSentenceTypingInput() {
    if (sentenceSession.answered) return;
    sentenceTypingMode = !sentenceTypingMode;
    dom["btn-toggle-typing"].textContent = sentenceTypingMode
      ? "Chuyển sang ghép thẻ từ"
      : "Chuyển sang gõ tay chữ Hán";

    dom["sq-builder-area"].classList.toggle("hidden", sentenceTypingMode);
    dom["sq-typing-area"].classList.toggle("hidden", !sentenceTypingMode);
    if (sentenceTypingMode) {
      dom["sq-typing-input"].value = "";
      dom["sq-typing-input"].disabled = false;
      dom["sq-typing-input"].focus();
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
      sentenceSession = createSessionState([], isRetry);
      showEmptyState(false, lessonSentences.length);
      return;
    }

    const needOptions = sentenceMode === "meaning-choice";
    const isSentenceConflict = (a, b) =>
      a.uid === b.uid || a.meaning === b.meaning;

    const questions = shuffleArray(lessonSentences).map((target) => ({
      sentence: target,
      options: needOptions
        ? shuffleArray([
            target,
            ...pickDistractors(
              target,
              lessonSentences,
              allSentences,
              isSentenceConflict,
            ),
          ])
        : [],
    }));

    sentenceSession = createSessionState(questions, isRetry);
    showPlayArea("sentence");
    renderSentenceQuestion();
  }

  function formatSentenceFeedbackDesc(sentence) {
    if (hanziOnlyMode) {
      return `Đáp án chuẩn: ${sentence.hanzi} — ${sentence.meaning}`;
    }
    const py = sentence.pinyin ? ` (${sentence.pinyin})` : "";
    return `Đáp án chuẩn: ${sentence.hanzi}${py} — ${sentence.meaning}`;
  }

  function applySentenceDisplayPrefs() {
    const q = sentenceSession.questions[sentenceSession.index];
    if (!q) return;

    if (sentenceMode === "meaning-choice") {
      dom["sq-badge"].textContent = hanziOnlyMode
        ? "Chế độ Chỉ chữ Hán — Đọc câu và chọn nghĩa tiếng Việt đúng"
        : "Đọc câu tiếng Trung, chọn nghĩa tiếng Việt tương ứng";
      dom["sq-audio-btn"].classList.toggle(
        "hidden",
        !enableAudio || hanziOnlyMode,
      );

      if (!hanziOnlyMode && showPinyin && q.sentence.pinyin) {
        dom["sq-sub"].textContent = q.sentence.pinyin;
        dom["sq-sub"].classList.remove("hidden");
      } else {
        dom["sq-sub"].classList.add("hidden");
      }
    } else {
      const isTranslateMode = sentenceMode === "vi-to-zh";
      dom["sq-badge"].textContent = isTranslateMode
        ? hanziOnlyMode
          ? "Chế độ Chỉ chữ Hán — Dịch sang tiếng Trung"
          : "Dịch câu tiếng Việt sang tiếng Trung"
        : hanziOnlyMode
          ? "Chế độ Chỉ chữ Hán — Sắp xếp các thẻ từ cho đúng"
          : "Sắp xếp các thẻ từ sau thành câu tiếng Trung hoàn chỉnh";
      dom["sq-audio-btn"].classList.add("hidden");
      dom["sq-sub"].classList.add("hidden");

      const hideChipPinyin = hanziOnlyMode || !showPinyin;
      dom["sq-selected-slots"]
        .querySelectorAll(".chip-pinyin")
        .forEach((el) => el.classList.toggle("hidden", hideChipPinyin));
      dom["sq-word-bank"]
        .querySelectorAll(".chip-pinyin")
        .forEach((el) => el.classList.toggle("hidden", hideChipPinyin));
    }

    if (sentenceSession.answered) {
      dom["sq-fb-desc"].textContent = formatSentenceFeedbackDesc(q.sentence);
    }
  }

  function renderSentenceQuestion() {
    sentenceSession.answered = false;
    const q = sentenceSession.questions[sentenceSession.index];
    updateProgressHeader("sq", sentenceSession);

    dom["btn-toggle-typing"].classList.add("hidden");
    dom["sq-builder-area"].classList.add("hidden");
    dom["sq-typing-area"].classList.add("hidden");
    dom["sq-options-area"].classList.add("hidden");

    if (sentenceMode === "meaning-choice") {
      dom["sq-main"].className =
        "font-chinese text-2xl sm:text-4xl font-bold text-slate-900 leading-relaxed";
      dom["sq-main"].textContent = q.sentence.hanzi;

      if (enableAudio && !hanziOnlyMode) speakMandarin(q.sentence.hanzi);

      dom["sq-options-area"].classList.remove("hidden");
      dom["sq-options-area"].innerHTML = "";
      const frag = document.createDocumentFragment();

      q.options.forEach((opt, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.dataset.uid = opt.uid;
        btn.dataset.index = String(idx);
        btn.className =
          "s-opt-btn group w-full text-left p-4 rounded-2xl bg-white border-2 border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/30 active:scale-[0.99] transition-all flex items-center gap-3.5 shadow-sm";
        btn.innerHTML = `
          <span class="opt-letter w-8 h-8 rounded-xl bg-slate-100 group-hover:bg-indigo-100 text-slate-600 group-hover:text-indigo-700 font-bold text-sm flex items-center justify-center shrink-0 transition-colors">${LETTERS[idx]}</span>
          <div class="font-semibold text-sm sm:text-base text-slate-800 leading-snug">${escapeHtml(opt.meaning)}</div>
        `;
        frag.appendChild(btn);
      });
      dom["sq-options-area"].appendChild(frag);
    } else {
      const isTranslateMode = sentenceMode === "vi-to-zh";
      dom["sq-main"].className =
        "text-xl sm:text-2xl font-extrabold text-slate-900 leading-relaxed max-w-2xl mx-auto";
      dom["sq-main"].textContent = q.sentence.meaning;

      if (isTranslateMode) {
        dom["btn-toggle-typing"].classList.remove("hidden");
        dom["btn-toggle-typing"].textContent = sentenceTypingMode
          ? "Chuyển sang ghép thẻ từ"
          : "Chuyển sang gõ tay chữ Hán";
      } else {
        sentenceTypingMode = false;
      }

      // Lọc bỏ token chỉ là dấu câu để tránh gây nhiễu khi ghép thẻ
      const rawPairs = q.sentence.tokens
        .map((tok, idx) => ({
          text: tok,
          pinyin:
            q.sentence.tokenPinyins && q.sentence.tokenPinyins[idx]
              ? q.sentence.tokenPinyins[idx]
              : "",
        }))
        .filter((pair) => !isPunctuationToken(pair.text));

      const effectivePairs =
        rawPairs.length > 0
          ? rawPairs
          : q.sentence.tokens.map((tok, idx) => ({
              text: tok,
              pinyin:
                q.sentence.tokenPinyins && q.sentence.tokenPinyins[idx]
                  ? q.sentence.tokenPinyins[idx]
                  : "",
            }));

      const rawTokens = effectivePairs.map((pair, idx) => ({
        id: `tok_${idx}`,
        text: pair.text,
        pinyin: pair.pinyin,
        used: false,
      }));

      sentenceSession.bankTokens = shuffleNonIdentical(rawTokens);
      sentenceSession.selectedIds = [];

      renderWordBankOnce();
      syncSentenceSlotsUI();

      if (sentenceTypingMode) {
        dom["sq-typing-area"].classList.remove("hidden");
        dom["sq-typing-input"].value = "";
        dom["sq-typing-input"].disabled = false;
        setTimeout(() => dom["sq-typing-input"].focus(), 50);
      } else {
        dom["sq-builder-area"].classList.remove("hidden");
        dom["sq-builder-actions"].classList.remove("hidden");
      }
    }

    applySentenceDisplayPrefs();
  }

  function renderWordBankOnce() {
    const bankEl = dom["sq-word-bank"];
    bankEl.innerHTML = "";
    const frag = document.createDocumentFragment();
    const hidePy = hanziOnlyMode || !showPinyin;

    sentenceSession.bankTokens.forEach((tokObj) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.dataset.tokId = tokObj.id;
      const pyHtml = tokObj.pinyin
        ? `<span class="chip-pinyin text-[11px] font-semibold text-indigo-600 leading-none mb-0.5${hidePy ? " hidden" : ""}">${escapeHtml(tokObj.pinyin)}</span>`
        : "";
      chip.innerHTML = `${pyHtml}<span class="chip-text font-chinese text-lg sm:text-xl font-bold leading-tight">${escapeHtml(tokObj.text)}</span>`;
      frag.appendChild(chip);
    });
    bankEl.appendChild(frag);
  }

  function syncSentenceSlotsUI() {
    const slotsEl = dom["sq-selected-slots"];
    const bankEl = dom["sq-word-bank"];
    const hidePy = hanziOnlyMode || !showPinyin;

    slotsEl.innerHTML = "";
    if (sentenceSession.selectedIds.length === 0) {
      slotsEl.innerHTML =
        '<span class="text-xs sm:text-sm text-slate-400 font-medium select-none">Bấm vào các thẻ từ bên dưới để ghép câu...</span>';
    } else {
      const frag = document.createDocumentFragment();
      sentenceSession.selectedIds.forEach((tokId) => {
        const tokObj = sentenceSession.bankTokens.find((t) => t.id === tokId);
        if (!tokObj) return;
        const chip = document.createElement("button");
        chip.type = "button";
        chip.dataset.tokId = tokId;
        chip.disabled = sentenceSession.answered;
        chip.className =
          "px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm flex flex-col items-center justify-center transition-all active:scale-95";

        const pyHtml = tokObj.pinyin
          ? `<span class="chip-pinyin text-[11px] font-medium text-indigo-200 leading-none mb-0.5${hidePy ? " hidden" : ""}">${escapeHtml(tokObj.pinyin)}</span>`
          : "";
        chip.innerHTML = `${pyHtml}<span class="font-chinese text-lg sm:text-xl font-bold leading-tight">${escapeHtml(tokObj.text)}</span>`;
        frag.appendChild(chip);
      });
      slotsEl.appendChild(frag);
    }

    bankEl.querySelectorAll("button[data-tok-id]").forEach((chip) => {
      const tokObj = sentenceSession.bankTokens.find(
        (t) => t.id === chip.dataset.tokId,
      );
      if (!tokObj) return;
      chip.disabled = tokObj.used || sentenceSession.answered;
      chip.className = tokObj.used
        ? "px-3.5 py-2 rounded-xl bg-slate-200/70 border border-slate-200 text-transparent select-none cursor-default flex flex-col items-center justify-center"
        : "px-3.5 py-2 rounded-xl bg-white hover:bg-indigo-50 hover:border-indigo-400 text-slate-900 border-2 border-slate-200 shadow-sm flex flex-col items-center justify-center transition-all active:scale-95";
      const pySpan = chip.querySelector(".chip-pinyin");
      if (pySpan) {
        pySpan.classList.toggle("text-transparent", tokObj.used);
        pySpan.classList.toggle("text-indigo-600", !tokObj.used);
        pySpan.classList.toggle("hidden", hidePy);
      }
    });
  }

  function selectTokenFromBank(tokId) {
    if (sentenceSession.answered) return;
    const tokObj = sentenceSession.bankTokens.find((t) => t.id === tokId);
    if (!tokObj || tokObj.used) return;
    tokObj.used = true;
    sentenceSession.selectedIds.push(tokId);
    syncSentenceSlotsUI();
  }

  function removeTokenFromSelection(tokId) {
    if (sentenceSession.answered) return;
    const idx = sentenceSession.selectedIds.indexOf(tokId);
    if (idx === -1) return;
    sentenceSession.selectedIds.splice(idx, 1);
    const tokObj = sentenceSession.bankTokens.find((t) => t.id === tokId);
    if (tokObj) tokObj.used = false;
    syncSentenceSlotsUI();
  }

  function clearSelectedSentenceTokens() {
    if (sentenceSession.answered) return;
    sentenceSession.selectedIds = [];
    sentenceSession.bankTokens.forEach((t) => {
      t.used = false;
    });
    syncSentenceSlotsUI();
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
    const val = dom["sq-typing-input"].value.trim();
    if (!val) {
      showToast("Vui lòng nhập câu tiếng Trung trước khi kiểm tra.", "info");
      return;
    }
    dom["sq-typing-input"].disabled = true;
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

    applyMcqResultStyles(
      ".s-opt-btn",
      q.sentence.uid,
      selected.uid,
      isCorrect,
    );
    finalizeSentenceAnswer(isCorrect);
  }

  function finalizeSentenceAnswer(isCorrect) {
    sentenceSession.answered = true;
    const q = sentenceSession.questions[sentenceSession.index];

    dom["sq-builder-actions"].classList.add("hidden");
    if (!sentenceTypingMode && sentenceMode !== "meaning-choice") {
      syncSentenceSlotsUI();
    }

    if (
      enableAudio &&
      !hanziOnlyMode &&
      sentenceMode !== "meaning-choice"
    ) {
      speakMandarin(q.sentence.hanzi);
    }

    if (
      !isCorrect &&
      !sentenceSession.wrongItems.some((s) => s.uid === q.sentence.uid)
    ) {
      sentenceSession.wrongItems.push(q.sentence);
    }

    renderFeedbackBanner(
      "sq",
      sentenceSession,
      isCorrect,
      formatSentenceFeedbackDesc(q.sentence),
      "Xuất sắc",
    );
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
    const acc = total > 0 ? Math.round((sessionObj.correct / total) * 100) : 0;
    const isVocab = activeSection === "vocab";

    const activeLesson = curriculum.find((l) => l.id === currentLessonId);
    dom["summary-subtitle"].textContent = sessionObj.isRetry
      ? `Ôn tập lại ${total} ${isVocab ? "từ" : "câu"} trả lời sai`
      : currentLessonId === "ALL"
        ? `Tất cả ${curriculum.length} bài (${total} ${isVocab ? "từ" : "câu"})`
        : `${activeLesson.title} (${total} ${isVocab ? "từ" : "câu"})`;

    dom["sum-accuracy"].textContent = `${acc}%`;
    dom["sum-score"].textContent = `${sessionObj.correct}/${total}`;
    dom["sum-streak"].textContent = sessionObj.maxStreak;

    if (sessionObj.wrongItems.length > 0) {
      dom["wrong-review-box"].classList.remove("hidden");
      dom["btn-retry-wrong"].classList.remove("hidden");
      dom["wrong-count-badge"].textContent = sessionObj.wrongItems.length;

      dom["wrong-items-list"].innerHTML = "";
      const frag = document.createDocumentFragment();

      sessionObj.wrongItems.forEach((item) => {
        const row = document.createElement("button");
        row.type = "button";
        row.dataset.hanzi = item.hanzi;
        row.className =
          "w-full text-left flex items-center justify-between gap-3 p-3 rounded-xl bg-rose-50/70 border border-rose-200/70 hover:bg-rose-100/70 transition-colors";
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
        frag.appendChild(row);
      });
      dom["wrong-items-list"].appendChild(frag);
    } else {
      dom["wrong-review-box"].classList.add("hidden");
      dom["btn-retry-wrong"].classList.add("hidden");
    }

    showPlayArea("summary");
  }

  // ==========================================
  // PHÁT ÂM TIẾNG TRUNG (WEB SPEECH API)
  // ==========================================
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

  function cancelSpeech() {
    if (!("speechSynthesis" in window)) return;
    try {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
    } catch (e) {}
  }

  function playCurrentAudio() {
    if (hanziOnlyMode) return;
    if (activeSection === "vocab") {
      const q = vocabSession.questions[vocabSession.index];
      const canPlay =
        vocabMode === "listen-to-vi" ||
        (vocabMode === "zh-to-vi" && enableAudio) ||
        vocabSession.answered;
      if (q && q.word && canPlay) speakMandarin(q.word.hanzi);
    } else {
      const q = sentenceSession.questions[sentenceSession.index];
      const canPlay =
        (sentenceMode === "meaning-choice" && enableAudio) ||
        sentenceSession.answered;
      if (q && q.sentence && canPlay) speakMandarin(q.sentence.hanzi);
    }
  }

  function speakMandarin(text) {
    if (!text || !("speechSynthesis" in window)) return;
    try {
      detectChineseVoice();
      if (
        !zhVoice &&
        !warnedNoZhVoice &&
        window.speechSynthesis.getVoices().length > 0
      ) {
        warnedNoZhVoice = true;
        showToast(
          "Trình duyệt chưa có giọng đọc tiếng Trung (zh-CN); âm thanh có thể không phát.",
          "info",
        );
      }
      cancelSpeech();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = "zh-CN";
      if (zhVoice) utter.voice = zhVoice;
      utter.rate = 0.88;
      window.speechSynthesis.speak(utter);
    } catch (e) {}
  }

  // ==========================================
  // DRAWER BẢNG TỪ VỰNG / BẢNG CÂU
  // ==========================================
  function openReferenceDrawer() {
    lastFocusedElement = document.activeElement;
    const isVocab = activeSection === "vocab";
    const items = isVocab
      ? getLessonWords(currentLessonId)
      : getLessonSentences(currentLessonId);
    const activeLesson = curriculum.find((l) => l.id === currentLessonId);
    const unit = isVocab ? "từ" : "câu";

    dom["drawer-title"].textContent =
      currentLessonId === "ALL"
        ? `Tất cả ${isVocab ? "từ vựng" : "mẫu câu"} (${items.length} ${unit})`
        : `${activeLesson.title} (${items.length} ${unit})`;

    dom["drawer-search"].value = "";
    renderReferenceItems(items);
    dom["drawer-reference"].classList.remove("hidden");
    dom["drawer-reference"].setAttribute("aria-hidden", "false");
    dom["drawer-search"].focus();
  }

  function closeReferenceDrawer() {
    dom["drawer-reference"].classList.add("hidden");
    dom["drawer-reference"].setAttribute("aria-hidden", "true");
    if (lastFocusedElement && typeof lastFocusedElement.focus === "function") {
      lastFocusedElement.focus();
      lastFocusedElement = null;
    }
  }

  function filterReferenceDrawer() {
    const q = dom["drawer-search"].value.trim().toLowerCase();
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
    const box = dom["drawer-list"];
    box.innerHTML = "";
    if (list.length === 0) {
      box.innerHTML =
        '<div class="text-center py-8 text-slate-400 text-sm">Không tìm thấy dữ liệu phù hợp.</div>';
      return;
    }

    const frag = document.createDocumentFragment();
    list.forEach((item, idx) => {
      const row = document.createElement("button");
      row.type = "button";
      row.dataset.hanzi = item.hanzi;
      row.className =
        "w-full text-left flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50 hover:bg-indigo-50/70 border border-slate-200/80 hover:border-indigo-200 transition-all group";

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
      frag.appendChild(row);
    });
    box.appendChild(frag);
  }

  // ==========================================
  // MODAL QUẢN LÝ, XÁC NHẬN & IMPORT / EXPORT
  // ==========================================
  function openManageModal(createNew = false) {
    lastFocusedElement = document.activeElement;
    const isVocab = activeSection === "vocab";
    dom["modal-manage-heading"].textContent = isVocab
      ? "Quản lý Từ vựng & Thêm bài mới"
      : "Quản lý Mẫu câu & Thêm câu mới";
    dom["modal-manage-sub"].textContent = isVocab
      ? "Tạo bài học mới hoặc chỉnh sửa danh sách từ vựng"
      : "Thêm hoặc chỉnh sửa các mẫu câu luyện tập cho từng bài";

    if (isVocab) {
      dom["manage-format-hint"].innerHTML = `
        <strong>Định dạng từ vựng (mỗi từ 1 dòng):</strong><br>
        • 4 cột: <code class="bg-white px-1.5 py-0.5 rounded font-mono">Hán tự | Pinyin | Từ loại | Nghĩa tiếng Việt</code><br>
        • 3 cột: <code class="bg-white px-1.5 py-0.5 rounded font-mono">Hán tự | Pinyin | Nghĩa tiếng Việt</code>
      `;
      dom["manage-textarea-label"].textContent = "Danh sách từ vựng:";
      dom["manage-textarea"].placeholder =
        "你好 | nǐ hǎo | đgt. | xin chào, chào bạn";
    } else {
      dom["manage-format-hint"].innerHTML = `
        <strong>Định dạng mẫu câu (mỗi câu 1 dòng, các từ/cụm từ cách nhau bởi dấu cách):</strong><br>
        • <code class="bg-white px-1.5 py-0.5 rounded font-mono">Các từ cách nhau bởi dấu cách | Pinyin cả câu | Nghĩa tiếng Việt</code><br>
        • Ví dụ: <code class="bg-white px-1.5 py-0.5 rounded font-mono">我 是 中国 人 。 | Wǒ shì Zhōngguó rén. | Tôi là người Trung Quốc.</code>
      `;
      dom["manage-textarea-label"].textContent = "Danh sách mẫu câu:";
      dom["manage-textarea"].placeholder =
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
    dom["modal-manage"].classList.remove("hidden");
    dom["modal-manage"].setAttribute("aria-hidden", "false");
  }

  function closeManageModal() {
    dom["modal-manage"].classList.add("hidden");
    dom["modal-manage"].setAttribute("aria-hidden", "true");
    if (lastFocusedElement && typeof lastFocusedElement.focus === "function") {
      lastFocusedElement.focus();
      lastFocusedElement = null;
    }
  }

  function populateManageSelect() {
    const sel = dom["manage-select-lesson"];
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
    const sel = dom["manage-select-lesson"];
    const draft = sel.querySelector('option[value="__NEW__"]');
    if (draft) draft.remove();
    sel.value = lessonId;

    const lesson = curriculum.find((l) => l.id === lessonId);
    if (!lesson) return;

    dom["manage-input-title"].value = lesson.title;
    dom["manage-textarea"].value =
      activeSection === "vocab"
        ? lesson.words
            .map((w) => `${w.hanzi} | ${w.pinyin} | ${w.pos} | ${w.meaning}`)
            .join("\n")
        : lesson.sentences
            .map((s) => `${s.tokens.join(" ")} | ${s.pinyin} | ${s.meaning}`)
            .join("\n");
    updateManageValidCount();
  }

  function onManageSelectChange() {
    const val = dom["manage-select-lesson"].value;
    if (val && val !== "__NEW__") {
      loadLessonIntoManageModal(val);
    }
  }

  function prepareNewLessonInModal() {
    manageEditingLessonId = "__NEW__";
    const nextNum = curriculum.length + 1;
    const sel = dom["manage-select-lesson"];

    let draft = sel.querySelector('option[value="__NEW__"]');
    if (!draft) {
      draft = document.createElement("option");
      draft.value = "__NEW__";
      sel.appendChild(draft);
    }
    draft.textContent = `+ Bài ${nextNum} (Đang tạo mới...)`;
    sel.value = "__NEW__";

    dom["manage-input-title"].value = `Bài ${nextNum}: Chủ đề mới`;
    dom["manage-textarea"].value = "";
    updateManageValidCount();
    dom["manage-input-title"].focus();
  }

  function parseVocabLines(raw) {
    const out = [];
    (raw || "").split(/\r?\n/).forEach((line) => {
      const clean = line.trim();
      if (!clean || clean.startsWith("//") || clean.startsWith("#")) return;
      const parts = clean.includes("|")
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
        if (hanzi && meaning) out.push({ hanzi, pinyin: "", pos: "", meaning });
      }
    });
    return out;
  }

  function inferTokenPinyins(tokens, sentencePinyin) {
    if (!sentencePinyin) return [];
    const pyWords = sentencePinyin
      .trim()
      .split(/\s+/)
      .map((w) => w.replace(TRAILING_PUNCT_RE, ""))
      .filter((w) => w && w !== "—");
    const nonPunctCount = tokens.filter((t) => !isPunctuationToken(t)).length;
    if (pyWords.length !== nonPunctCount) return [];

    let pyIdx = 0;
    return tokens.map((tok) =>
      isPunctuationToken(tok) ? "" : pyWords[pyIdx++] || "",
    );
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
            tokenPinyins: inferTokenPinyins(tokens, pinyin),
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
    const raw = dom["manage-textarea"].value;
    const list =
      activeSection === "vocab"
        ? parseVocabLines(raw)
        : parseSentenceLines(raw);
    dom["manage-valid-count"].textContent = `Hợp lệ: ${list.length}`;
  }

  function saveManageData() {
    const title = dom["manage-input-title"].value.trim();
    const raw = dom["manage-textarea"].value;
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
          const existingMap = new Map(
            curriculum[idx].sentences.map((oldS) => [
              oldS.tokens.join("\u0000"),
              oldS.tokenPinyins,
            ]),
          );
          curriculum[idx].title = title;
          curriculum[idx].shortName = shortName;
          curriculum[idx].sentences = sentences.map((s, i) => {
            const preservedPy = existingMap.get(s.tokens.join("\u0000"));
            return {
              uid: `${manageEditingLessonId}_s_${i}_${s.hanzi}`,
              ...s,
              tokenPinyins:
                preservedPy && preservedPy.length === s.tokens.length
                  ? preservedPy
                  : s.tokenPinyins,
            };
          });
          currentLessonId = manageEditingLessonId;
        }
      }
    }

    persistCurriculum();
    savePreferences();
    renderLessonSelectorBar();
    closeManageModal();
    restartCurrentSession();
    showToast(`Đã lưu "${title}".`, "success");
  }

  function openConfirmModal(title, desc, onConfirm) {
    pendingConfirmAction = onConfirm;
    dom["modal-confirm-title"].textContent = title;
    dom["modal-confirm-desc"].textContent = desc;
    dom["modal-confirm"].classList.remove("hidden");
    dom["modal-confirm"].setAttribute("aria-hidden", "false");
    dom["btn-confirm-cancel"].focus();
  }

  function closeConfirmModal() {
    pendingConfirmAction = null;
    dom["modal-confirm"].classList.add("hidden");
    dom["modal-confirm"].setAttribute("aria-hidden", "true");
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
    if (idx === -1) return;
    const name = curriculum[idx].title;

    openConfirmModal(
      "Xóa bài học?",
      `Bạn có chắc muốn xóa "${name}"? Toàn bộ từ vựng và mẫu câu trong bài này sẽ bị mất.`,
      () => {
        const curIdx = curriculum.findIndex(
          (l) => l.id === manageEditingLessonId,
        );
        if (curIdx === -1) return;
        curriculum.splice(curIdx, 1);
        if (currentLessonId === manageEditingLessonId) {
          currentLessonId = curriculum[0].id;
        }
        persistCurriculum();
        savePreferences();
        renderLessonSelectorBar();
        populateManageSelect();
        loadLessonIntoManageModal(curriculum[0].id);
        restartCurrentSession();
        showToast(`Đã xóa "${name}".`, "info");
      },
    );
  }

  function resetAllDefaultData() {
    const defaultLessons = DEFAULT_CURRICULUM.length;
    const defaultWords = DEFAULT_CURRICULUM.reduce(
      (sum, l) => sum + l.words.length,
      0,
    );
    const defaultSentences = DEFAULT_CURRICULUM.reduce(
      (sum, l) => sum + l.sentences.length,
      0,
    );
    openConfirmModal(
      "Khôi phục dữ liệu gốc?",
      `Mọi bài học tự thêm và chỉnh sửa cá nhân sẽ bị thay thế bằng bộ dữ liệu HSK 1 mặc định (${defaultLessons} bài, ${defaultWords} từ & ${defaultSentences} câu).`,
      () => {
        safeRemoveStorage(STORAGE_KEY);
        currentLessonId = "lesson_1";
        initAppData();
        savePreferences();
        renderLessonSelectorBar();
        populateManageSelect();
        loadLessonIntoManageModal(curriculum[0].id);
        restartCurrentSession();
        showToast(
          `Đã khôi phục toàn bộ dữ liệu gốc (${defaultWords} từ & ${defaultSentences} câu).`,
          "info",
        );
      },
    );
  }

  function exportCurriculumJson() {
    const payload = JSON.stringify(serializeCurriculum(curriculum), null, 2);
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "hsk1-master-curriculum.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("Đã xuất tệp sao lưu JSON.", "success");
  }

  function importCurriculumJson(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result || ""));
        if (!isValidCurriculum(data)) {
          showToast("Tệp JSON không đúng cấu trúc dữ liệu HSK 1.", "error");
          return;
        }
        curriculum = normalizeCurriculum(data);
        currentLessonId = curriculum[0].id;
        persistCurriculum();
        savePreferences();
        renderLessonSelectorBar();
        populateManageSelect();
        loadLessonIntoManageModal(curriculum[0].id);
        restartCurrentSession();
        showToast(`Đã nhập ${curriculum.length} bài học từ JSON.`, "success");
      } catch (e) {
        showToast("Không thể đọc tệp JSON hợp lệ.", "error");
      } finally {
        dom["manage-import-file"].value = "";
      }
    };
    reader.readAsText(file);
  }

  // ==========================================
  // TIỆN ÍCH CHUNG
  // ==========================================
  function shuffleArray(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function shuffleNonIdentical(arr) {
    if (arr.length <= 1) return [...arr];
    const hasDistinct = new Set(arr.map((x) => x.text)).size > 1;
    let shuffled = shuffleArray(arr);
    if (hasDistinct) {
      let attempts = 0;
      while (
        attempts < 8 &&
        shuffled.every((item, idx) => item.text === arr[idx].text)
      ) {
        shuffled = shuffleArray(arr);
        attempts++;
      }
    }
    return shuffled;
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
    const container = dom["toast-container"];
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

  // ==========================================
  // ĐĂNG KÝ SỰ KIỆN & PHÍM TẮT
  // ==========================================
  function bindEvents() {
    dom["btn-brand-home"].addEventListener("click", () =>
      switchSection("vocab"),
    );
    dom["nav-tab-vocab"].addEventListener("click", () =>
      switchSection("vocab"),
    );
    dom["nav-tab-sentence"].addEventListener("click", () =>
      switchSection("sentence"),
    );
    dom["btn-open-drawer"].addEventListener("click", openReferenceDrawer);

    dom["lesson-selector-bar"].addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (!btn) return;
      if (btn.dataset.lessonId) {
        selectLesson(btn.dataset.lessonId);
      } else if (btn.dataset.action === "add") {
        openManageModal(activeSection === "vocab");
      } else if (btn.dataset.action === "manage") {
        openManageModal(false);
      }
    });

    dom["vocab-modes-group"].addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-vmode]");
      if (btn) setVocabMode(btn.dataset.vmode);
    });
    dom["sentence-modes-group"].addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-smode]");
      if (btn) setSentenceMode(btn.dataset.smode);
    });

    dom["toggle-hanzi-only"].addEventListener("change", () =>
      onHanziOnlyChange(false),
    );
    dom["toggle-pinyin"].addEventListener("change", onDisplayPrefChange);
    dom["toggle-pos"].addEventListener("change", onDisplayPrefChange);
    dom["toggle-audio"].addEventListener("change", onDisplayPrefChange);
    dom["btn-restart-session"].addEventListener("click", restartCurrentSession);

    dom["vq-audio-btn"].addEventListener("click", playCurrentAudio);
    dom["vq-options"].addEventListener("click", (e) => {
      const btn = e.target.closest("button.v-opt-btn");
      if (!btn || btn.disabled) return;
      const idx = parseInt(btn.dataset.index, 10);
      const q = vocabSession.questions[vocabSession.index];
      if (q && q.options[idx]) handleVocabOptionClick(q.options[idx]);
    });
    dom["vq-next-btn"].addEventListener("click", nextVocabQuestion);

    dom["btn-toggle-typing"].addEventListener(
      "click",
      toggleSentenceTypingInput,
    );
    dom["sq-audio-btn"].addEventListener("click", playCurrentAudio);
    dom["sq-selected-slots"].addEventListener("click", (e) => {
      const chip = e.target.closest("button[data-tok-id]");
      if (chip) removeTokenFromSelection(chip.dataset.tokId);
    });
    dom["sq-word-bank"].addEventListener("click", (e) => {
      const chip = e.target.closest("button[data-tok-id]");
      if (chip && !chip.disabled) selectTokenFromBank(chip.dataset.tokId);
    });
    dom["btn-clear-tokens"].addEventListener(
      "click",
      clearSelectedSentenceTokens,
    );
    dom["btn-check-sentence"].addEventListener("click", checkBuiltSentence);
    dom["btn-check-typed"].addEventListener("click", checkTypedSentence);
    dom["sq-options-area"].addEventListener("click", (e) => {
      const btn = e.target.closest("button.s-opt-btn");
      if (!btn || btn.disabled) return;
      const idx = parseInt(btn.dataset.index, 10);
      const q = sentenceSession.questions[sentenceSession.index];
      if (q && q.options[idx]) handleSentenceChoiceClick(q.options[idx]);
    });
    dom["sq-next-btn"].addEventListener("click", nextSentenceQuestion);

    dom["btn-empty-manage"].addEventListener("click", () =>
      openManageModal(false),
    );
    dom["btn-retry-wrong"].addEventListener("click", retryWrongItemsOnly);
    dom["btn-restart-from-summary"].addEventListener(
      "click",
      restartCurrentSession,
    );
    dom["wrong-items-list"].addEventListener("click", (e) => {
      const row = e.target.closest("button[data-hanzi]");
      if (row) speakMandarin(row.dataset.hanzi);
    });

    dom["drawer-backdrop"].addEventListener("click", closeReferenceDrawer);
    dom["btn-close-drawer"].addEventListener("click", closeReferenceDrawer);
    dom["btn-drawer-done"].addEventListener("click", closeReferenceDrawer);
    dom["btn-drawer-edit"].addEventListener("click", () => {
      closeReferenceDrawer();
      openManageModal(false);
    });
    dom["drawer-search"].addEventListener("input", () => {
      clearTimeout(drawerSearchTimer);
      drawerSearchTimer = setTimeout(filterReferenceDrawer, 120);
    });
    dom["drawer-list"].addEventListener("click", (e) => {
      const row = e.target.closest("button[data-hanzi]");
      if (row) speakMandarin(row.dataset.hanzi);
    });

    dom["modal-manage-backdrop"].addEventListener("click", closeManageModal);
    dom["btn-close-manage"].addEventListener("click", closeManageModal);
    dom["btn-cancel-manage"].addEventListener("click", closeManageModal);
    dom["manage-select-lesson"].addEventListener(
      "change",
      onManageSelectChange,
    );
    dom["btn-new-lesson"].addEventListener("click", prepareNewLessonInModal);
    dom["btn-delete-lesson"].addEventListener("click", deleteLessonInModal);
    dom["manage-textarea"].addEventListener("input", updateManageValidCount);
    dom["btn-reset-default"].addEventListener("click", resetAllDefaultData);
    dom["btn-export-json"].addEventListener("click", exportCurriculumJson);
    dom["btn-import-json"].addEventListener("click", () =>
      dom["manage-import-file"].click(),
    );
    dom["manage-import-file"].addEventListener("change", (e) =>
      importCurriculumJson(e.target.files[0]),
    );
    dom["btn-save-manage"].addEventListener("click", saveManageData);

    dom["modal-confirm-backdrop"].addEventListener("click", closeConfirmModal);
    dom["btn-confirm-cancel"].addEventListener("click", closeConfirmModal);
    dom["btn-confirm-ok"].addEventListener("click", () => {
      const action = pendingConfirmAction;
      closeConfirmModal();
      if (typeof action === "function") action();
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (!dom["modal-confirm"].classList.contains("hidden")) {
          closeConfirmModal();
          return;
        }
        if (!dom["modal-manage"].classList.contains("hidden")) {
          closeManageModal();
          return;
        }
        if (!dom["drawer-reference"].classList.contains("hidden")) {
          closeReferenceDrawer();
          return;
        }
      }

      if (!dom["modal-confirm"].classList.contains("hidden")) return;
      if (!dom["modal-manage"].classList.contains("hidden")) return;
      if (!dom["drawer-reference"].classList.contains("hidden")) return;
      if (!dom["section-empty"].classList.contains("hidden")) return;
      if (!dom["section-summary"].classList.contains("hidden")) return;

      const activeTag = document.activeElement
        ? document.activeElement.tagName
        : "";
      const isTextInput =
        activeTag === "INPUT" ||
        activeTag === "TEXTAREA" ||
        activeTag === "SELECT";

      if (activeSection === "vocab") {
        if (["1", "2", "3", "4"].includes(e.key) && !vocabSession.answered) {
          const idx = parseInt(e.key, 10) - 1;
          const btns = dom["vq-options"].querySelectorAll(".v-opt-btn");
          if (btns[idx]) btns[idx].click();
        } else if (e.code === "Space" && !isTextInput) {
          e.preventDefault();
          playCurrentAudio();
        } else if (e.key === "Enter" && vocabSession.answered) {
          e.preventDefault();
          nextVocabQuestion();
        }
      } else if (sentenceMode === "meaning-choice") {
        if (
          ["1", "2", "3", "4"].includes(e.key) &&
          !sentenceSession.answered
        ) {
          const idx = parseInt(e.key, 10) - 1;
          const btns = dom["sq-options-area"].querySelectorAll(".s-opt-btn");
          if (btns[idx]) btns[idx].click();
        } else if (e.code === "Space" && !isTextInput) {
          e.preventDefault();
          playCurrentAudio();
        } else if (e.key === "Enter" && sentenceSession.answered) {
          e.preventDefault();
          nextSentenceQuestion();
        }
      } else {
        if (
          e.key === "Backspace" &&
          !isTextInput &&
          !sentenceSession.answered &&
          sentenceSession.selectedIds.length > 0
        ) {
          e.preventDefault();
          const lastId =
            sentenceSession.selectedIds[sentenceSession.selectedIds.length - 1];
          removeTokenFromSelection(lastId);
        } else if (e.code === "Space" && !isTextInput) {
          e.preventDefault();
          playCurrentAudio();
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
    });
  }

  // ==========================================
  // KHỞI CHẠY ỨNG DỤNG
  // ==========================================
  document.addEventListener("DOMContentLoaded", () => {
    cacheDom();
    loadPreferences();
    initAppData();
    syncDisplayControlsUI();
    syncSectionTabsUI();
    syncModeTabsUI();
    renderLessonSelectorBar();
    bindEvents();
    restartCurrentSession();
  });
})();
