(function () {
  const DATA = window.THAI_EDU_DATA;
  const STORAGE_KEY = "thai_learn_proto_v1";

  const defaultState = {
    lang: "th",
    track: "intl",
    activeView: "home",
    activeSkill: "listening",
    xp: 0,
    progress: { listening: 0, speaking: 0, reading: 0, writing: 0 },
    vocab: []
  };

  let state = loadState();
  let currentSelectedVocab = null;
  let currentTraceChar = "ก";
  let sentenceBuilt = [];
  let mediaRecorder = null;
  let audioChunks = [];
  let isRecording = false;
  let hasDrawnOnCanvas = false;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(defaultState);
      return { ...structuredClone(defaultState), ...JSON.parse(raw) };
    } catch {
      return structuredClone(defaultState);
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function addProgress(skill, deltaProgress, xpGain) {
    state.progress[skill] = Math.min(100, Math.max(state.progress[skill], deltaProgress));
    state.xp += xpGain;
    saveState();
    renderProgressUI();
  }

  function speakThai(text, rate = 1) {
    if (!("speechSynthesis" in window)) {
      alert("Browser does not support Speech Synthesis.");
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "th-TH";
    utter.rate = rate;
    window.speechSynthesis.speak(utter);
  }

  function showFeedback(elId, ok, msg) {
    const el = document.getElementById(elId);
    el.textContent = msg;
    el.className = `feedback-banner show ${ok ? "ok" : "err"}`;
  }

  function clearFeedback(elId) {
    const el = document.getElementById(elId);
    if (el) el.className = "feedback-banner";
  }

  // Navigation & Language
  function switchView(viewName) {
    state.activeView = viewName;
    document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
    document.getElementById(`view-${viewName}`).classList.add("active");

    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === viewName);
    });

    if (viewName === "dashboard") renderDashboard();
    if (viewName === "vocab") renderVocabList();
    if (viewName === "placement") renderPlacementTest();
    if (viewName === "studio") renderStudio();
  }

  function switchSkill(skill) {
    state.activeSkill = skill;
    document.querySelectorAll(".studio-tab").forEach((t) => {
      t.classList.toggle("active", t.dataset.skill === skill);
    });
    document.querySelectorAll(".studio-panel").forEach((p) => {
      p.classList.toggle("active", p.id === `panel-${skill}`);
    });
    if (skill === "writing") {
      setTimeout(drawCanvasGuide, 50);
    }
  }

  function applyI18n() {
    const dict = DATA.ui[state.lang];
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (dict[key]) el.textContent = dict[key];
    });
    document.getElementById("lang-th").classList.toggle("active", state.lang === "th");
    document.getElementById("lang-en").classList.toggle("active", state.lang === "en");

    document.getElementById("track-intl").classList.toggle("active", state.track === "intl");
    document.getElementById("track-thai").classList.toggle("active", state.track === "thai");

    const badge = document.getElementById("active-track-badge");
    badge.textContent =
      state.track === "intl"
        ? state.lang === "th" ? "Track ปัจจุบัน: นักศึกษาต่างชาติ" : "Current Track: International Students"
        : state.lang === "th" ? "Track ปัจจุบัน: นักเรียน/นักศึกษาไทย" : "Current Track: Thai Students";
  }

  function renderProgressUI() {
    document.getElementById("header-xp").textContent = `${state.xp} XP`;
    ["listening", "speaking", "reading", "writing"].forEach((s) => {
      const pct = state.progress[s] || 0;
      const bar = document.getElementById(`home-prog-${s}`);
      const lbl = document.getElementById(`home-pct-${s}`);
      if (bar) bar.style.width = `${pct}%`;
      if (lbl) lbl.textContent = `${pct}%`;
    });
  }

  // Dashboard
  function renderDashboard() {
    document.getElementById("dash-xp").textContent = state.xp;
    const completed = Object.values(state.progress).filter((v) => v >= 50).length;
    document.getElementById("dash-completed").textContent = `${completed} / 4`;
    document.getElementById("dash-vocab").textContent = state.vocab.length;

    const trackInfo = document.getElementById("dash-track-info");
    trackInfo.textContent =
      state.track === "intl"
        ? "Track: International Students (คำอ่านโรมัน + คำแปล EN + คัดตัวอักษร)"
        : "Track: Thai Students (จับใจความวิชาการ + ระดับภาษา + เขียนย่อหน้า)";

    const labels = {
      listening: "🎧 ฟัง (Listening)",
      speaking: "🎙️ พูด (Speaking)",
      reading: "📖 อ่าน (Reading)",
      writing: "✍️ เขียน (Writing)"
    };

    const container = document.getElementById("dash-skill-bars");
    container.innerHTML = Object.keys(labels)
      .map((skill) => {
        const pct = state.progress[skill] || 0;
        return `
          <div class="skill-${skill}" style="margin-bottom:14px;">
            <div style="display:flex;justify-content:space-between;font-weight:700;font-size:0.9rem;margin-bottom:5px;">
              <span>${labels[skill]}</span>
              <span>${pct}%</span>
            </div>
            <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
          </div>
        `;
      })
      .join("");
  }

  // Studio Renderers
  function renderStudio() {
    const lesson = DATA.lessons[state.track];
    renderListening(lesson.listening);
    renderSpeaking(lesson.speaking);
    renderReading(lesson.reading);
    renderWriting(lesson.writing);
    switchSkill(state.activeSkill);
  }

  function renderListening(data) {
    document.getElementById("listen-title").textContent = data.title[state.lang];
    document.getElementById("listen-subtitle").textContent = data.subtitle[state.lang];
    clearFeedback("listen-feedback");

    const showRoman = document.getElementById("toggle-roman").checked;
    const showTrans = document.getElementById("toggle-trans").checked;

    const box = document.getElementById("listen-transcript");
    box.innerHTML = data.lines
      .map(
        (line, idx) => `
        <div class="transcript-line">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <strong>${line.speaker}:</strong>
            <button class="btn btn-secondary btn-sm listen-line-btn" data-line="${idx}">🔊</button>
          </div>
          <div style="font-size:1.05rem;font-weight:600;margin-top:3px;">${line.thai}</div>
          ${showRoman ? `<div class="roman-text">${line.roman}</div>` : ""}
          ${showTrans ? `<div class="trans-text">${line.en}</div>` : ""}
        </div>
      `
      )
      .join("");

    box.querySelectorAll(".listen-line-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const speed = parseFloat(document.getElementById("listen-speed").value);
        speakThai(data.lines[btn.dataset.line].thai, speed);
      });
    });

    document.getElementById("listen-quiz-q").textContent = data.quiz.question[state.lang];
    const opts = document.getElementById("listen-quiz-opts");
    opts.innerHTML = data.quiz.options
      .map(
        (opt, i) => `<button class="quiz-option" data-idx="${i}">${opt[state.lang]}</button>`
      )
      .join("");

    opts.querySelectorAll(".quiz-option").forEach((btn) => {
      btn.addEventListener("click", () => {
        const chosen = data.quiz.options[btn.dataset.idx];
        opts.querySelectorAll(".quiz-option").forEach((b) => b.classList.remove("correct", "wrong"));
        if (chosen.correct) {
          btn.classList.add("correct");
          addProgress("listening", 100, 30);
          showFeedback("listen-feedback", true, "ถูกต้อง! (+30 XP) ทักษะการฟังคืบหน้า 100%");
        } else {
          btn.classList.add("wrong");
          showFeedback("listen-feedback", false, "ยังไม่ถูก ลองฟังบทสนทนาอีกครั้งนะครับ");
        }
      });
    });
  }

  function renderSpeaking(data) {
    document.getElementById("speak-title").textContent = data.title[state.lang];
    document.getElementById("speak-thai").textContent = data.promptThai;
    document.getElementById("speak-roman").textContent = data.promptRoman;
    document.getElementById("speak-en").textContent = data.promptEn;
    document.getElementById("speak-tips").textContent = `💡 ${data.tips[state.lang]}`;
    clearFeedback("speak-feedback");
  }

  function renderReading(data) {
    document.getElementById("read-title").textContent = data.title[state.lang];
    document.getElementById("read-instruction").textContent = data.instruction[state.lang];
    document.getElementById("vocab-popup").style.display = "none";
    clearFeedback("read-feedback");

    const passage = document.getElementById("read-passage");
    passage.innerHTML = data.tokens
      .map((tok, idx) =>
        tok.vocab
          ? `<span class="vocab-word" data-tok="${idx}">${tok.text}</span>`
          : `<span>${tok.text}</span>`
      )
      .join(" ");

    passage.querySelectorAll(".vocab-word").forEach((el) => {
      el.addEventListener("click", () => {
        passage.querySelectorAll(".vocab-word").forEach((w) => w.classList.remove("selected"));
        el.classList.add("selected");
        const v = data.tokens[el.dataset.tok].vocab;
        currentSelectedVocab = v;
        document.getElementById("pop-word").textContent = v.word;
        document.getElementById("pop-roman").textContent = `(${v.roman})`;
        document.getElementById("pop-meaning").textContent = v.meaning;
        document.getElementById("vocab-popup").style.display = "flex";
      });
    });

    document.getElementById("read-quiz-q").textContent = data.quiz.question[state.lang];
    const opts = document.getElementById("read-quiz-opts");
    opts.innerHTML = data.quiz.options
      .map((opt, i) => `<button class="quiz-option" data-idx="${i}">${opt[state.lang]}</button>`)
      .join("");

    opts.querySelectorAll(".quiz-option").forEach((btn) => {
      btn.addEventListener("click", () => {
        const chosen = data.quiz.options[btn.dataset.idx];
        opts.querySelectorAll(".quiz-option").forEach((b) => b.classList.remove("correct", "wrong"));
        if (chosen.correct) {
          btn.classList.add("correct");
          addProgress("reading", 100, 30);
          showFeedback("read-feedback", true, "ยอดเยี่ยม! (+30 XP) ผ่านแบบทดสอบการอ่านแล้ว");
        } else {
          btn.classList.add("wrong");
          showFeedback("read-feedback", false, "ลองอ่านบทความด้านบนอีกครั้งนะครับ");
        }
      });
    });
  }

  function renderWriting(data) {
    document.getElementById("write-title").textContent = data.title[state.lang];
    document.getElementById("write-sentence-prompt").textContent = data.sentencePrompt[state.lang];
    document.getElementById("write-free-prompt").textContent = data.freePrompt[state.lang];
    clearFeedback("canvas-feedback");
    clearFeedback("sentence-feedback");
    clearFeedback("free-write-feedback");

    // Trace char buttons
    currentTraceChar = data.traceChars[0];
    const charBtns = document.getElementById("trace-char-btns");
    charBtns.innerHTML = data.traceChars
      .map(
        (ch, i) =>
          `<button class="btn btn-sm ${i === 0 ? "btn-primary" : "btn-secondary"} trace-sel-btn" data-char="${ch}">${ch}</button>`
      )
      .join("");

    charBtns.querySelectorAll(".trace-sel-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        charBtns.querySelectorAll(".trace-sel-btn").forEach((b) => {
          b.classList.remove("btn-primary");
          b.classList.add("btn-secondary");
        });
        btn.classList.remove("btn-secondary");
        btn.classList.add("btn-primary");
        currentTraceChar = btn.dataset.char;
        drawCanvasGuide();
      });
    });

    drawCanvasGuide();
    initSentenceBuilder(data.sentenceTarget);
  }

  // Writing Canvas
  const canvas = document.getElementById("writing-canvas");
  const ctx = canvas.getContext("2d");
  let drawing = false;

  function drawCanvasGuide() {
    hasDrawnOnCanvas = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Grid lines
    ctx.strokeStyle = "#eef2f7";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, canvas.height / 2);
    ctx.lineTo(canvas.width, canvas.height / 2);
    ctx.moveTo(canvas.width / 2, 0);
    ctx.lineTo(canvas.width / 2, canvas.height);
    ctx.stroke();

    // Faint Thai guide character
    ctx.fillStyle = "#e2e8f0";
    ctx.font = currentTraceChar.length > 2 ? "bold 86px 'Noto Sans Thai', sans-serif" : "bold 150px 'Noto Sans Thai', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(currentTraceChar, canvas.width / 2, canvas.height / 2 + 8);
  }

  function getCanvasPos(e) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY
    };
  }

  canvas.addEventListener("pointerdown", (e) => {
    drawing = true;
    hasDrawnOnCanvas = true;
    const pos = getCanvasPos(e);
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!drawing) return;
    const pos = getCanvasPos(e);
    ctx.strokeStyle = "#2541b2";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
  });

  window.addEventListener("pointerup", () => {
    drawing = false;
  });

  // Sentence Builder
  function initSentenceBuilder(targetWords) {
    sentenceBuilt = [];
    const shuffled = [...targetWords].sort(() => Math.random() - 0.5);
    renderSentenceTiles(shuffled);
  }

  function renderSentenceTiles(bankWords) {
    const answerEl = document.getElementById("sentence-answer");
    const bankEl = document.getElementById("sentence-bank");

    answerEl.innerHTML = sentenceBuilt.length
      ? sentenceBuilt.map((w, i) => `<button class="word-tile" data-ans-idx="${i}">${w}</button>`).join("")
      : `<span style="color:var(--text-muted);font-size:0.86rem;">คลิกคำด้านล่างเพื่อเรียงประโยค...</span>`;

    bankEl.innerHTML = bankWords
      .map((w, i) => `<button class="word-tile" data-bank-idx="${i}">${w}</button>`)
      .join("");

    bankEl.querySelectorAll(".word-tile").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.bankIdx);
        sentenceBuilt.push(bankWords[idx]);
        bankWords.splice(idx, 1);
        renderSentenceTiles(bankWords);
      });
    });

    answerEl.querySelectorAll(".word-tile").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.ansIdx);
        bankWords.push(sentenceBuilt[idx]);
        sentenceBuilt.splice(idx, 1);
        renderSentenceTiles(bankWords);
      });
    });
  }

  // Vocabulary Flashcards
  function renderVocabList() {
    const list = document.getElementById("vocab-list");
    if (!state.vocab.length) {
      list.innerHTML = `<div class="card" style="grid-column:1/-1;color:var(--text-muted);">${DATA.ui[state.lang].vocabEmpty}</div>`;
      return;
    }
    list.innerHTML = state.vocab
      .map(
        (v, idx) => `
        <div class="flashcard-item">
          <div style="font-size:1.3rem;font-weight:800;">${v.word}</div>
          <div class="roman-text" style="margin:4px 0;">${v.roman}</div>
          <div style="font-size:0.9rem;color:var(--text-muted);margin-bottom:12px;">${v.meaning}</div>
          <div style="display:flex;gap:8px;">
            <button class="btn btn-secondary btn-sm vocab-speak" data-word="${v.word}">🔊 ฟัง</button>
            <button class="btn btn-secondary btn-sm vocab-del" data-idx="${idx}">ลบ</button>
          </div>
        </div>
      `
      )
      .join("");

    list.querySelectorAll(".vocab-speak").forEach((b) =>
      b.addEventListener("click", () => speakThai(b.dataset.word))
    );
    list.querySelectorAll(".vocab-del").forEach((b) =>
      b.addEventListener("click", () => {
        state.vocab.splice(Number(b.dataset.idx), 1);
        saveState();
        renderVocabList();
      })
    );
  }

  // Placement Test
  function renderPlacementTest() {
    const body = document.getElementById("placement-body");
    clearFeedback("placement-result");
    let scores = { intl: 0, thai: 0 };

    body.innerHTML = DATA.placementQuestions
      .map(
        (item, qIdx) => `
        <div style="margin-bottom:18px;">
          <div style="font-weight:700;margin-bottom:8px;">${item.q[state.lang]}</div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${item.options
              .map(
                (opt, oIdx) => `
                <button class="quiz-option placement-opt" data-q="${qIdx}" data-track="${opt.track}" data-o="${oIdx}">
                  ${opt.label[state.lang]}
                </button>`
              )
              .join("")}
          </div>
        </div>
      `
      )
      .join("");

    body.querySelectorAll(".placement-opt").forEach((btn) => {
      btn.addEventListener("click", () => {
        const qIdx = btn.dataset.q;
        body.querySelectorAll(`.placement-opt[data-q="${qIdx}"]`).forEach((b) => b.classList.remove("correct"));
        btn.classList.add("correct");
        scores[btn.dataset.track] += 1;

        const answered = body.querySelectorAll(".placement-opt.correct").length;
        if (answered === DATA.placementQuestions.length) {
          const recommended = scores.thai > scores.intl ? "thai" : "intl";
          state.track = recommended;
          saveState();
          applyI18n();
          showFeedback(
            "placement-result",
            true,
            recommended === "thai"
              ? "ผลประเมิน: แนะนำ Track นักเรียน/นักศึกษาไทย (ปรับ Track ให้อัตโนมัติแล้ว)"
              : "Result: Recommended International Students Track (Applied automatically)"
          );
        }
      });
    });
  }

  // Event Bindings
  document.getElementById("brand-btn").addEventListener("click", () => switchView("home"));
  document.querySelectorAll(".nav-btn").forEach((btn) =>
    btn.addEventListener("click", () => switchView(btn.dataset.view))
  );

  document.getElementById("lang-th").addEventListener("click", () => {
    state.lang = "th";
    saveState();
    applyI18n();
    renderStudio();
  });

  document.getElementById("lang-en").addEventListener("click", () => {
    state.lang = "en";
    saveState();
    applyI18n();
    renderStudio();
  });

  document.getElementById("track-intl").addEventListener("click", () => {
    state.track = "intl";
    saveState();
    applyI18n();
    renderStudio();
  });

  document.getElementById("track-thai").addEventListener("click", () => {
    state.track = "thai";
    saveState();
    applyI18n();
    renderStudio();
  });

  document.getElementById("hero-start-btn").addEventListener("click", () => switchView("studio"));
  document.getElementById("hero-placement-btn").addEventListener("click", () => switchView("placement"));
  document.getElementById("dash-open-placement").addEventListener("click", () => switchView("placement"));

  document.querySelectorAll(".skill-card").forEach((card) => {
    card.addEventListener("click", () => {
      state.activeSkill = card.dataset.openSkill;
      switchView("studio");
    });
  });

  document.querySelectorAll(".studio-tab").forEach((tab) => {
    tab.addEventListener("click", () => switchSkill(tab.dataset.skill));
  });

  // Listening controls
  document.getElementById("listen-play-btn").addEventListener("click", () => {
    const lines = DATA.lessons[state.track].listening.lines;
    const speed = parseFloat(document.getElementById("listen-speed").value);
    const fullText = lines.map((l) => l.thai).join(" ... ");
    speakThai(fullText, speed);
  });
  document.getElementById("listen-stop-btn").addEventListener("click", () => {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  });
  document.getElementById("toggle-roman").addEventListener("change", () =>
    renderListening(DATA.lessons[state.track].listening)
  );
  document.getElementById("toggle-trans").addEventListener("change", () =>
    renderListening(DATA.lessons[state.track].listening)
  );

  // Speaking controls
  document.getElementById("speak-model-btn").addEventListener("click", () => {
    speakThai(DATA.lessons[state.track].speaking.promptThai, 0.95);
  });

  document.getElementById("speak-rec-btn").addEventListener("click", async () => {
    const btn = document.getElementById("speak-rec-btn");
    const dot = document.getElementById("rec-dot");
    const status = document.getElementById("rec-status");
    const playback = document.getElementById("speak-playback");

    if (!isRecording) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        status.textContent = "เบราว์เซอร์ไม่รองรับไมโครโฟน (โหมดจำลองพร้อมใช้งาน)";
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaRecorder = new MediaRecorder(stream);
        audioChunks = [];
        mediaRecorder.ondataavailable = (e) => audioChunks.push(e.data);
        mediaRecorder.onstop = () => {
          const blob = new Blob(audioChunks, { type: "audio/webm" });
          playback.src = URL.createObjectURL(blob);
          playback.style.display = "block";
          stream.getTracks().forEach((t) => t.stop());
        };
        mediaRecorder.start();
        isRecording = true;
        dot.classList.add("recording");
        btn.textContent = "⏹ หยุดอัดเสียง";
        status.textContent = "กำลังบันทึกเสียง...";
      } catch {
        status.textContent = "ไม่สามารถเข้าถึงไมโครโฟนได้ (กรุณาอนุญาตสิทธิ์ไมค์)";
      }
    } else {
      mediaRecorder.stop();
      isRecording = false;
      dot.classList.remove("recording");
      btn.textContent = "🎙️ อัดเสียงใหม่";
      status.textContent = "บันทึกเสียงเรียบร้อย กดเล่นเพื่อฟังเทียบได้เลย";
    }
  });

  document.getElementById("speak-complete-btn").addEventListener("click", () => {
    addProgress("speaking", 100, 25);
    showFeedback("speak-feedback", true, "บันทึกการฝึกพูดสำเร็จ! (+25 XP)");
  });

  // Reading vocab popup
  document.getElementById("pop-speak-btn").addEventListener("click", () => {
    if (currentSelectedVocab) speakThai(currentSelectedVocab.word);
  });

  document.getElementById("pop-save-btn").addEventListener("click", () => {
    if (!currentSelectedVocab) return;
    const exists = state.vocab.some((v) => v.word === currentSelectedVocab.word);
    if (!exists) {
      state.vocab.push(currentSelectedVocab);
      state.xp += 10;
      saveState();
      renderProgressUI();
    }
    document.getElementById("pop-save-btn").textContent = "✓ บันทึกแล้ว";
    setTimeout(() => {
      document.getElementById("pop-save-btn").textContent = "+ บันทึก Flashcard";
    }, 1200);
  });

  // Writing controls
  document.getElementById("canvas-clear-btn").addEventListener("click", () => {
    drawCanvasGuide();
    clearFeedback("canvas-feedback");
  });

  document.getElementById("canvas-done-btn").addEventListener("click", () => {
    if (!hasDrawnOnCanvas) {
      showFeedback("canvas-feedback", false, "กรุณาลองเขียนตัวอักษรบนกระดานก่อนกดตรวจนะครับ");
      return;
    }
    addProgress("writing", Math.max(state.progress.writing, 50), 15);
    showFeedback("canvas-feedback", true, `เยี่ยมมาก! ฝึกเขียน '${currentTraceChar}' สำเร็จ (+15 XP)`);
  });

  document.getElementById("sentence-reset-btn").addEventListener("click", () => {
    initSentenceBuilder(DATA.lessons[state.track].writing.sentenceTarget);
    clearFeedback("sentence-feedback");
  });

  document.getElementById("sentence-check-btn").addEventListener("click", () => {
    const target = DATA.lessons[state.track].writing.sentenceTarget.join(" ");
    const actual = sentenceBuilt.join(" ");
    if (actual === target) {
      addProgress("writing", 100, 20);
      showFeedback("sentence-feedback", true, "เรียงประโยคถูกต้อง! (+20 XP)");
    } else {
      showFeedback("sentence-feedback", false, "ลำดับคำยังไม่ถูกต้อง ลองสลับตำแหน่งดูนะครับ");
    }
  });

  document.getElementById("free-write-input").addEventListener("input", (e) => {
    document.getElementById("free-write-count").textContent = `${e.target.value.length} ตัวอักษร`;
  });

  document.getElementById("free-write-submit").addEventListener("click", () => {
    const txt = document.getElementById("free-write-input").value.trim();
    if (txt.length < 5) {
      showFeedback("free-write-feedback", false, "กรุณาพิมพ์อย่างน้อย 5 ตัวอักษร");
      return;
    }
    addProgress("writing", 100, 20);
    showFeedback("free-write-feedback", true, "ส่งงานเขียนเรียบร้อย! (+20 XP)");
  });

  document.getElementById("reset-progress-btn").addEventListener("click", () => {
    state = structuredClone(defaultState);
    saveState();
    applyI18n();
    renderProgressUI();
    renderDashboard();
  });

  // Initial render
  applyI18n();
  renderProgressUI();
  renderStudio();
})();
