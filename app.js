/**
 * Christmas Family Bingo Caller Core Logic & UI Controller
 */
(function (root) {
  const COLUMNS = [
    { letter: "B", min: 1, max: 15 },
    { letter: "I", min: 16, max: 30 },
    { letter: "N", min: 31, max: 45 },
    { letter: "G", min: 46, max: 60 },
    { letter: "O", min: 61, max: 75 },
  ];

  const STORAGE_KEY = "family_bingo_caller_v1";

  function getBingoLetter(num) {
    if (!Number.isInteger(num) || num < 1 || num > 75) {
      throw new RangeError(`Invalid Bingo number: ${num}`);
    }
    const col = COLUMNS.find((c) => num >= c.min && num <= c.max);
    return col.letter;
  }

  function createShuffledDeck(rng = Math.random) {
    const deck = Array.from({ length: 75 }, (_, i) => i + 1);
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
  }

  function createInitialState(rng = Math.random) {
    return {
      deck: createShuffledDeck(rng),
      history: [],
      voiceMode: "yue",
      sfxEnabled: true,
    };
  }

  function drawNextFromState(state) {
    if (!state.deck || state.deck.length === 0) {
      return { number: null, state };
    }
    const nextDeck = state.deck.slice();
    const number = nextDeck.pop();
    const nextHistory = state.history.concat(number);
    return {
      number,
      state: {
        ...state,
        deck: nextDeck,
        history: nextHistory,
      },
    };
  }

  function undoFromState(state) {
    if (!state.history || state.history.length === 0) {
      return { removed: null, state };
    }
    const nextHistory = state.history.slice(0, -1);
    const removed = state.history[state.history.length - 1];
    const nextDeck = state.deck.concat(removed);
    return {
      removed,
      state: {
        ...state,
        deck: nextDeck,
        history: nextHistory,
      },
    };
  }

  function parseCandidateNumbers(rawText) {
    if (!rawText || typeof rawText !== "string") return [];
    const tokens = rawText.match(/\d+/g) || [];
    const seen = new Set();
    const valid = [];
    for (const tok of tokens) {
      const n = Number.parseInt(tok, 10);
      if (n >= 1 && n <= 75 && !seen.has(n)) {
        seen.add(n);
        valid.push(n);
      }
    }
    return valid;
  }

  function verifyCandidateNumbers(candidates, history) {
    const calledSet = new Set(history);
    const results = candidates.map((num) => ({
      number: num,
      letter: getBingoLetter(num),
      isCalled: calledSet.has(num),
    }));
    const allValid = results.length > 0 && results.every((r) => r.isCalled);
    return { results, allValid };
  }

  const BingoCore = {
    COLUMNS,
    getBingoLetter,
    createShuffledDeck,
    createInitialState,
    drawNextFromState,
    undoFromState,
    parseCandidateNumbers,
    verifyCandidateNumbers,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = BingoCore;
  }

  // Browser UI Controller
  if (typeof document === "undefined") return;

  let state = loadState();
  let drawCooldown = false;
  let verifySelected = new Set();

  // DOM Elements
  const drawnCountEl = document.getElementById("drawn-count");
  const musicToggleBtn = document.getElementById("music-toggle-btn");
  const musicLabelEl = document.getElementById("music-label");
  const voiceModeSelect = document.getElementById("voice-mode-select");
  const sfxToggleBtn = document.getElementById("sfx-toggle-btn");
  const sfxIconEl = document.getElementById("sfx-icon");
  const undoBtn = document.getElementById("undo-btn");
  const newGameBtn = document.getElementById("new-game-btn");

  const currentBallEl = document.getElementById("current-ball");
  const currentLetterEl = document.getElementById("current-letter");
  const currentNumberEl = document.getElementById("current-number");
  const statusMessageEl = document.getElementById("status-message");
  const recentListEl = document.getElementById("recent-list");
  const drawBtn = document.getElementById("draw-btn");
  const verifyBtn = document.getElementById("verify-btn");
  const trackingBoardEl = document.getElementById("tracking-board");

  // Verify Modal DOM
  const verifyModal = document.getElementById("verify-modal");
  const closeVerifyBtn = document.getElementById("close-verify-btn");
  const verifyCancelBtn = document.getElementById("verify-cancel-btn");
  const verifyTextInput = document.getElementById("verify-text-input");
  const clearVerifyBtn = document.getElementById("clear-verify-btn");
  const verifyResultsEl = document.getElementById("verify-results");
  const verifyMiniBoardEl = document.getElementById("verify-mini-board");
  const verifyVerdictEl = document.getElementById("verify-verdict");
  const celebrateBtn = document.getElementById("celebrate-btn");

  // Reset Modal DOM
  const resetModal = document.getElementById("reset-modal");
  const resetDrawnCountEl = document.getElementById("reset-drawn-count");
  const resetCancelBtn = document.getElementById("reset-cancel-btn");
  const resetConfirmBtn = document.getElementById("reset-confirm-btn");

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createInitialState();
      const parsed = JSON.parse(raw);
      if (
        Array.isArray(parsed.deck) &&
        Array.isArray(parsed.history) &&
        parsed.deck.length + parsed.history.length === 75
      ) {
        return {
          deck: parsed.deck,
          history: parsed.history,
          voiceMode: parsed.voiceMode || "yue",
          sfxEnabled: typeof parsed.sfxEnabled === "boolean" ? parsed.sfxEnabled : true,
        };
      }
    } catch {
      // Fallback to fresh game
    }
    return createInitialState();
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }

  function buildTrackingBoard() {
    trackingBoardEl.innerHTML = "";
    COLUMNS.forEach((col) => {
      const row = document.createElement("div");
      row.className = "board-row";

      const header = document.createElement("div");
      header.className = `row-header col-${col.letter}`;
      header.textContent = col.letter;
      row.appendChild(header);

      for (let n = col.min; n <= col.max; n++) {
        const cell = document.createElement("div");
        cell.className = `board-cell col-${col.letter}`;
        cell.dataset.number = String(n);
        cell.textContent = String(n);
        row.appendChild(cell);
      }
      trackingBoardEl.appendChild(row);
    });
  }

  function buildVerifyMiniBoard() {
    verifyMiniBoardEl.innerHTML = "";
    COLUMNS.forEach((col) => {
      const row = document.createElement("div");
      row.className = "verify-mini-row";

      const head = document.createElement("div");
      head.className = `verify-mini-head col-${col.letter}`;
      head.textContent = col.letter;
      row.appendChild(head);

      for (let n = col.min; n <= col.max; n++) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "verify-mini-btn";
        btn.dataset.number = String(n);
        btn.textContent = String(n);
        btn.addEventListener("click", () => {
          if (verifySelected.has(n)) {
            verifySelected.delete(n);
          } else {
            verifySelected.add(n);
          }
          syncVerifyInputFromSet();
          renderVerifyState();
        });
        row.appendChild(btn);
      }
      verifyMiniBoardEl.appendChild(row);
    });
  }

  function syncVerifyInputFromSet() {
    const sorted = Array.from(verifySelected).sort((a, b) => a - b);
    verifyTextInput.value = sorted.join(" ");
  }

  function renderVerifyState() {
    const nums = Array.from(verifySelected).sort((a, b) => a - b);
    const { results, allValid } = verifyCandidateNumbers(nums, state.history);

    const btns = verifyMiniBoardEl.querySelectorAll(".verify-mini-btn");
    btns.forEach((btn) => {
      const n = Number(btn.dataset.number);
      btn.classList.toggle("selected", verifySelected.has(n));
    });

    if (results.length === 0) {
      verifyResultsEl.innerHTML =
        '<span class="verify-placeholder">揀選或輸入號碼後，呢度會即時顯示已開／未開狀態</span>';
      verifyVerdictEl.textContent = "";
      verifyVerdictEl.className = "verify-verdict";
      celebrateBtn.disabled = true;
      return;
    }

    verifyResultsEl.innerHTML = "";
    results.forEach((item) => {
      const chip = document.createElement("span");
      chip.className = `verify-chip ${item.isCalled ? "ok" : "miss"}`;
      chip.textContent = `${item.isCalled ? "✅" : "❌"} ${item.letter} ${item.number}`;
      verifyResultsEl.appendChild(chip);
    });

    if (allValid) {
      verifyVerdictEl.textContent = `全部 ${results.length} 個號碼都已開出！Merry Christmas & Bingo！`;
      verifyVerdictEl.className = "verify-verdict valid";
      celebrateBtn.disabled = false;
    } else {
      const missingCount = results.filter((r) => !r.isCalled).length;
      verifyVerdictEl.textContent = `仲有 ${missingCount} 個號碼未開出，未 Bingo 住呀！`;
      verifyVerdictEl.className = "verify-verdict invalid";
      celebrateBtn.disabled = true;
    }
  }

  function renderUI(animateBall = false) {
    const totalDrawn = state.history.length;
    const latest = totalDrawn > 0 ? state.history[totalDrawn - 1] : null;
    const calledSet = new Set(state.history);

    drawnCountEl.textContent = String(totalDrawn);
    voiceModeSelect.value = state.voiceMode;

    sfxToggleBtn.setAttribute("aria-pressed", String(state.sfxEnabled));
    sfxIconEl.textContent = state.sfxEnabled ? "🔔" : "🔇";
    sfxToggleBtn.querySelector(".btn-label").textContent = state.sfxEnabled ? "音效開" : "音效關";

    undoBtn.disabled = totalDrawn === 0;
    verifyBtn.disabled = totalDrawn === 0;
    drawBtn.disabled = state.deck.length === 0;

    if (state.deck.length === 0) {
      drawBtn.querySelector(".draw-btn-text").textContent = "🎄 75 個號碼已全部開出！";
    } else {
      drawBtn.querySelector(".draw-btn-text").textContent = "🎁 抽下一個號碼";
    }

    currentBallEl.className = "bingo-ball";
    if (latest === null) {
      currentBallEl.classList.add("ball-idle");
      currentLetterEl.textContent = "XMAS";
      currentNumberEl.textContent = "?";
      statusMessageEl.textContent = "🎅 Merry Christmas！準備好就撳下面抽波啦！";
    } else {
      const letter = getBingoLetter(latest);
      currentBallEl.classList.add(`ball-${letter}`);
      currentLetterEl.textContent = letter;
      currentNumberEl.textContent = String(latest);
      statusMessageEl.textContent =
        state.deck.length === 0
          ? `🎄 最後一球：${letter} ${latest}（全部開完！）`
          : `🎄 最新開出：${letter} ${latest}（仲餘 ${state.deck.length} 球）`;

      if (animateBall) {
        void currentBallEl.offsetWidth;
        currentBallEl.classList.add("pop-anim");
      }
    }

    const recentNumbers = state.history.slice(-6, -1).reverse();
    recentListEl.innerHTML = "";
    if (recentNumbers.length === 0) {
      const empty = document.createElement("span");
      empty.className = "recent-empty";
      empty.textContent = totalDrawn === 1 ? "暫時只開咗 1 球" : "未有號碼";
      recentListEl.appendChild(empty);
    } else {
      recentNumbers.forEach((n) => {
        const l = getBingoLetter(n);
        const mini = document.createElement("div");
        mini.className = `mini-ball col-${l}`;
        mini.innerHTML = `<small>${l}</small><span>${n}</span>`;
        recentListEl.appendChild(mini);
      });
    }

    const cells = trackingBoardEl.querySelectorAll(".board-cell");
    cells.forEach((cell) => {
      const n = Number(cell.dataset.number);
      const isCalled = calledSet.has(n);
      const isLatest = n === latest;
      cell.classList.toggle("called", isCalled);
      cell.classList.toggle("latest", isLatest);
    });
  }

  function handleDraw() {
    if (drawCooldown || state.deck.length === 0) return;
    drawCooldown = true;
    setTimeout(() => {
      drawCooldown = false;
    }, 380);

    if (root.BingoAudio) {
      root.BingoAudio.unlock();
    }

    const result = drawNextFromState(state);
    if (result.number === null) return;
    state = result.state;
    saveState();
    renderUI(true);

    const letter = getBingoLetter(result.number);
    if (root.BingoAudio) {
      root.BingoAudio.playDrawChime(state.sfxEnabled);
      root.BingoAudio.speakNumber(letter, result.number, state.voiceMode);
    }
  }

  function handleUndo() {
    if (state.history.length === 0) return;
    const result = undoFromState(state);
    state = result.state;
    saveState();
    renderUI(false);
  }

  function openVerifyModal() {
    verifySelected.clear();
    verifyTextInput.value = "";
    renderVerifyState();
    verifyModal.hidden = false;
  }

  function closeVerifyModal() {
    verifyModal.hidden = true;
  }

  function openResetModal() {
    if (state.history.length === 0) {
      state = createInitialState(Math.random);
      saveState();
      renderUI(false);
      return;
    }
    resetDrawnCountEl.textContent = String(state.history.length);
    resetModal.hidden = false;
  }

  function closeResetModal() {
    resetModal.hidden = true;
  }

  // Gentle Falling Snowflakes
  function startSnowfall() {
    const canvas = document.getElementById("snow-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener("resize", resize);

    const flakes = Array.from({ length: 42 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: 2 + Math.random() * 3.5,
      vy: 0.45 + Math.random() * 0.9,
      vx: (Math.random() - 0.5) * 0.4,
      alpha: 0.35 + Math.random() * 0.45,
    }));

    function tickSnow() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const f of flakes) {
        f.x += f.vx;
        f.y += f.vy;
        if (f.y > canvas.height + 8) {
          f.y = -8;
          f.x = Math.random() * canvas.width;
        }
        if (f.x > canvas.width + 8) f.x = -8;
        if (f.x < -8) f.x = canvas.width + 8;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${f.alpha})`;
        ctx.shadowColor = "rgba(180, 210, 235, 0.5)";
        ctx.shadowBlur = 4;
        ctx.fill();
      }
      requestAnimationFrame(tickSnow);
    }
    requestAnimationFrame(tickSnow);
  }

  // Christmas Confetti Celebration
  function launchConfetti() {
    const canvas = document.getElementById("confetti-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const colors = ["#D92D3A", "#0E8A5D", "#F59E0B", "#FFFFFF", "#38BDF8", "#FDE047"];
    const particles = Array.from({ length: 140 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * -canvas.height * 0.6,
      w: 8 + Math.random() * 8,
      h: 6 + Math.random() * 6,
      vx: (Math.random() - 0.5) * 5,
      vy: 3 + Math.random() * 5,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.2,
      color: colors[Math.floor(Math.random() * colors.length)],
    }));

    let frame = 0;
    function tick() {
      frame++;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let active = 0;
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.08;
        p.rot += p.vRot;
        if (p.y < canvas.height + 30) active++;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      if (active > 0 && frame < 220) {
        requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
    requestAnimationFrame(tick);
  }

  // Event Listeners
  drawBtn.addEventListener("click", handleDraw);
  undoBtn.addEventListener("click", handleUndo);
  verifyBtn.addEventListener("click", openVerifyModal);
  newGameBtn.addEventListener("click", openResetModal);

  if (musicToggleBtn) {
    musicToggleBtn.addEventListener("click", () => {
      if (!root.BingoAudio) return;
      if (root.BingoAudio.isMusicPlaying()) {
        root.BingoAudio.stopMusic();
        musicToggleBtn.setAttribute("aria-pressed", "false");
        musicToggleBtn.classList.remove("music-on");
        musicLabelEl.textContent = "聖誕歌關";
      } else {
        root.BingoAudio.startMusic(0);
        musicToggleBtn.setAttribute("aria-pressed", "true");
        musicToggleBtn.classList.add("music-on");
        musicLabelEl.textContent = "聖誕歌開";
      }
    });
  }

  voiceModeSelect.addEventListener("change", (e) => {
    if (root.BingoAudio) root.BingoAudio.unlock();
    state.voiceMode = e.target.value;
    saveState();
  });

  sfxToggleBtn.addEventListener("click", () => {
    if (root.BingoAudio) root.BingoAudio.unlock();
    state.sfxEnabled = !state.sfxEnabled;
    saveState();
    renderUI(false);
  });

  closeVerifyBtn.addEventListener("click", closeVerifyModal);
  verifyCancelBtn.addEventListener("click", closeVerifyModal);
  verifyModal.addEventListener("click", (e) => {
    if (e.target === verifyModal) closeVerifyModal();
  });

  clearVerifyBtn.addEventListener("click", () => {
    verifySelected.clear();
    verifyTextInput.value = "";
    renderVerifyState();
  });

  verifyTextInput.addEventListener("input", () => {
    const parsed = parseCandidateNumbers(verifyTextInput.value);
    verifySelected = new Set(parsed);
    renderVerifyState();
  });

  celebrateBtn.addEventListener("click", () => {
    closeVerifyModal();
    if (root.BingoAudio) {
      root.BingoAudio.unlock();
      root.BingoAudio.playCelebrateFanfare(state.sfxEnabled);
    }
    launchConfetti();
    statusMessageEl.textContent = "🎅 恭喜中獎！Merry Christmas & Bingo！";
  });

  resetCancelBtn.addEventListener("click", closeResetModal);
  resetModal.addEventListener("click", (e) => {
    if (e.target === resetModal) closeResetModal();
  });
  resetConfirmBtn.addEventListener("click", () => {
    const { voiceMode, sfxEnabled } = state;
    state = { ...createInitialState(), voiceMode, sfxEnabled };
    saveState();
    closeResetModal();
    renderUI(false);
  });

  // Register Service Worker for Offline PWA Support
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  // Initialize
  buildTrackingBoard();
  buildVerifyMiniBoard();
  renderUI(false);
  startSnowfall();
})(typeof window !== "undefined" ? window : globalThis);
