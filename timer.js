/* ========================================
   MINE MIND
   timer.js v4
======================================== */

import {
  db,
  ref,
  onValue
} from "./firebase.js?v=1";

export const TURN_TIME = 45000;

let serverOffset = 0;

onValue(
  ref(db, ".info/serverTimeOffset"),
  snapshot => {
    serverOffset = Number(snapshot.val()) || 0;
  }
);


// ========================================
// サーバー時刻
// ========================================

export function serverNow() {
  return Date.now() + serverOffset;
}


// ========================================
// タイマー対象フェーズ
// ========================================

export function isTimedPhase(state) {
  return Boolean(
    state &&
    !state.departedUid &&
    (
      state.phase === "mine" ||
      state.phase === "move"
    )
  );
}


export function createDeadline() {
  return serverNow() + TURN_TIME;
}


export function remainingTime(state) {

  if (!isTimedPhase(state) || !state.deadline) {
    return 0;
  }

  return Math.max(
    0,
    state.deadline - serverNow()
  );
}


export function isTimeExpired(state) {

  return Boolean(
    isTimedPhase(state) &&
    state.deadline &&
    serverNow() >= state.deadline
  );
}


// ========================================
// タイマー生成
// ========================================

export function createTimer({

  getState,
  getUid,

  getLanguage = () => {
    return window.MineLanguage?.get?.()
      ?? (
        document.documentElement.lang === "ja"
          ? "ja"
          : "en"
      );
  },

  onTimeout,
  onError

}) {

  let interval = null;
  let processing = false;
  let generation = 0;

  let lastSeconds = null;
  let lastTurnKey = "";
  let lastOwner = "";
  let lastLanguage = "";


  // ====================================
  // 共通言語管理
  // ====================================

  function currentLanguage() {

    return window.MineLanguage?.get?.()
      ?? getLanguage();
  }

  function tr(ja, en) {

    return currentLanguage() === "ja"
      ? ja
      : en;
  }


  // ====================================
  // タイマーHTML
  // ====================================

  const element = document.createElement("div");

  element.id = "turnTimer";
  element.hidden = true;

  element.innerHTML = `

    <div class="timer-turn-heading">

      <div
        class="timer-turn-indicator"
        aria-hidden="true"
      ></div>

      <div id="timerTurnLabel">
        ${tr("制限時間", "TURN TIMER")}
      </div>

    </div>

    <div class="timer-face">

      <svg
        class="timer-svg"
        viewBox="0 0 100 100"
        aria-hidden="true"
      >

        <circle
          class="timer-track"
          cx="50"
          cy="50"
          r="44"
        />

        <circle
          class="timer-progress"
          cx="50"
          cy="50"
          r="44"
          pathLength="100"
          stroke-dasharray="100 100"
          stroke-dashoffset="0"
        />

      </svg>

      <div class="timer-content">

        <div id="timerValue">

          <span class="timer-digit">4</span>
          <span class="timer-digit">5</span>

        </div>

        <div class="timer-label">
          ${tr("秒", "SECONDS")}
        </div>

      </div>

    </div>

    <div
      id="timerTurnDescription"
      class="timer-turn-description"
    ></div>

    <div
      id="timerPhaseLabel"
      class="timer-phase-label"
    ></div>

  `;


  // ====================================
  // 要素取得
  // ====================================

  const progress = element.querySelector(
    ".timer-progress"
  );

  const digits = [
    ...element.querySelectorAll(".timer-digit")
  ];

  const turnLabel = element.querySelector(
    "#timerTurnLabel"
  );

  const turnDescription = element.querySelector(
    "#timerTurnDescription"
  );

  const phaseLabel = element.querySelector(
    "#timerPhaseLabel"
  );

  const secondsLabel = element.querySelector(
    ".timer-label"
  );


  // ====================================
  // タイマー配置
  // ====================================

  function mount() {

    const profiles =
      document.getElementById("matchProfiles");

    if (!profiles) return;

    const cards =
      profiles.querySelectorAll(".profile-card");

    if (cards.length < 2) return;

    profiles.classList.add("has-turn-timer");

    if (
      element.parentElement !== profiles ||
      element.previousElementSibling !== cards[0]
    ) {

      cards[0].after(element);
    }
  }


  // ====================================
  // 操作中プレイヤーの判定
  // ====================================

  function getTurnOwner(state) {

    if (!isTimedPhase(state)) {
      return "";
    }

    const myUid = getUid?.();

    if (!myUid) {
      return "";
    }

    const activeUid =
      state.phase === "mine"
        ? state.mineUid
        : state.moveUid;

    if (!activeUid) {
      return "";
    }

    return activeUid === myUid
      ? "self"
      : "opponent";
  }


  // ====================================
  // プロフィール強調の解除
  // ====================================

  function clearProfileHighlights() {

    const profiles =
      document.getElementById("matchProfiles");

    if (!profiles) return;

    const cards =
      profiles.querySelectorAll(".profile-card");

    cards.forEach(card => {

      card.classList.remove(
        "profile-turn-active",
        "profile-turn-inactive",
        "profile-turn-self",
        "profile-turn-opponent"
      );
    });

    profiles.classList.remove(
      "turn-owner-self",
      "turn-owner-opponent"
    );
  }


  // ====================================
  // 操作中プロフィールを強調
  // ====================================

  function updateProfileHighlights(owner) {

    const profiles =
      document.getElementById("matchProfiles");

    if (!profiles) return;

    const cards =
      profiles.querySelectorAll(".profile-card");

    if (cards.length < 2) return;

    const selfActive = owner === "self";

    const opponentActive = owner === "opponent";

    profiles.classList.toggle(
      "turn-owner-self",
      selfActive
    );

    profiles.classList.toggle(
      "turn-owner-opponent",
      opponentActive
    );


    // 左側：自分

    cards[0].classList.toggle(
      "profile-turn-active",
      selfActive
    );

    cards[0].classList.toggle(
      "profile-turn-inactive",
      opponentActive
    );

    cards[0].classList.toggle(
      "profile-turn-self",
      selfActive
    );

    cards[0].classList.remove(
      "profile-turn-opponent"
    );


    // 右側：相手

    cards[1].classList.toggle(
      "profile-turn-active",
      opponentActive
    );

    cards[1].classList.toggle(
      "profile-turn-inactive",
      selfActive
    );

    cards[1].classList.toggle(
      "profile-turn-opponent",
      opponentActive
    );

    cards[1].classList.remove(
      "profile-turn-self"
    );
  }


  // ====================================
  // テキスト更新
  // ====================================

  function setText(target, text) {

    if (target.textContent !== text) {

      target.textContent = text;
    }
  }


  // ====================================
  // ターン表示
  // ====================================

  function updateTurnDisplay(
    state,
    owner,
    newTurn
  ) {

    const selfActive = owner === "self";

    const opponentActive = owner === "opponent";

    element.classList.toggle(
      "timer-self",
      selfActive
    );

    element.classList.toggle(
      "timer-opponent",
      opponentActive
    );

    element.dataset.owner = owner;

    element.dataset.phase = state.phase;


    // ==================================
    // 自分のターン
    // ==================================

    if (selfActive) {

      setText(
        turnLabel,
        tr(
          "あなたのターン",
          "YOUR TURN"
        )
      );

      if (state.phase === "mine") {

        setText(
          turnDescription,
          tr(
            "地雷を2個設置してください",
            "Place two mines"
          )
        );

      } else {

        setText(
          turnDescription,
          tr(
            "キャラクターを移動してください",
            "Move your character"
          )
        );
      }


    // ==================================
    // 相手のターン
    // ==================================

    } else if (opponentActive) {

      setText(
        turnLabel,
        tr(
          "相手のターン",
          "OPPONENT'S TURN"
        )
      );

      if (state.phase === "mine") {

        setText(
          turnDescription,
          tr(
            "相手が地雷を設置中",
            "Opponent is placing mines"
          )
        );

      } else {

        setText(
          turnDescription,
          tr(
            "相手が移動中",
            "Opponent is moving"
          )
        );
      }


    // ==================================
    // その他
    // ==================================

    } else {

      setText(
        turnLabel,
        tr(
          "制限時間",
          "TURN TIMER"
        )
      );

      setText(
        turnDescription,
        ""
      );
    }


    // 秒数ラベル

    setText(
      secondsLabel,
      tr(
        "秒",
        "SECONDS"
      )
    );


    // 地雷設置・移動フェーズ

    if (state.phase === "mine") {

      setText(
        phaseLabel,
        tr(
          "地雷設置",
          "PLACE MINES"
        )
      );

    } else if (state.phase === "move") {

      setText(
        phaseLabel,
        tr(
          "移動",
          "MOVEMENT"
        )
      );

    } else {

      setText(
        phaseLabel,
        ""
      );
    }


    // ==================================
    // ターン切り替え演出
    // ==================================

    if (
      newTurn ||
      owner !== lastOwner
    ) {

      element.classList.remove(
        "timer-turn-changed"
      );

      // アニメーションを再起動

      void element.offsetWidth;

      if (owner) {

        element.classList.add(
          "timer-turn-changed"
        );
      }
    }

    lastOwner = owner;

    updateProfileHighlights(owner);
  }


  // ====================================
  // 数字の切り替えアニメーション
  // ====================================

  function updateDigits(seconds, animate) {

    const next =
      String(seconds).padStart(2, "0");

    const previous =
      lastSeconds === null
        ? next
        : String(lastSeconds).padStart(2, "0");

    const reducedMotion =
      window.matchMedia?.(
        "(prefers-reduced-motion: reduce)"
      )?.matches;

    digits.forEach((digit, index) => {

      if (
        !animate ||
        reducedMotion ||
        lastSeconds === null
      ) {

        digit.textContent = next[index];

        return;
      }

      if (previous[index] === next[index]) {
        return;
      }

      const oldNumber =
        document.createElement("span");

      oldNumber.className =
        "timer-digit-out";

      oldNumber.textContent =
        previous[index];

      const newNumber =
        document.createElement("span");

      newNumber.className =
        "timer-digit-in";

      newNumber.textContent =
        next[index];

      digit.replaceChildren(
        oldNumber,
        newNumber
      );

      const finishAnimation = () => {

        if (newNumber.parentElement === digit) {

          digit.textContent = next[index];
        }
      };

      newNumber.addEventListener(
        "animationend",
        finishAnimation,
        { once: true }
      );

      // アニメーションが中断された場合の保険

      setTimeout(
        finishAnimation,
        700
      );
    });

    lastSeconds = seconds;
  }


  // ====================================
  // タイマー表示状態の初期化
  // ====================================

  function clearDisplay() {

    element.classList.remove(
      "timer-warning",
      "timer-danger",
      "timer-shake",
      "timer-self",
      "timer-opponent",
      "timer-turn-changed"
    );

    element.dataset.owner = "";

    delete element.dataset.seconds;

    delete element.dataset.phase;

    element.removeAttribute("aria-label");

    clearProfileHighlights();

    lastSeconds = null;
    lastTurnKey = "";
    lastOwner = "";
    lastLanguage = "";
  }


  // ====================================
  // タイマー描画
  // ====================================

  function render() {

    const state = getState();

    mount();

    const active = Boolean(
      isTimedPhase(state) &&
      state.deadline
    );

    element.hidden = !active;

    const profiles =
      document.getElementById("matchProfiles");

    profiles?.classList.toggle(
      "has-turn-timer",
      active
    );


    // タイマー非表示時

    if (!active) {

      clearDisplay();

      return;
    }


    // ==================================
    // 現在の言語
    // ==================================

    const language =
      currentLanguage();

    const languageChanged =
      language !== lastLanguage;


    // ==================================
    // 現在の操作プレイヤー
    // ==================================

    const owner =
      getTurnOwner(state);

    const ownerChanged =
      owner !== lastOwner;


    // ==================================
    // ターン識別
    // ==================================

    const turnKey = [
      state.match,
      state.round,
      state.turn,
      state.phase,
      state.deadline
    ].join(":");

    const newTurn =
      turnKey !== lastTurnKey;


    // ターン表示更新

    updateTurnDisplay(
      state,
      owner,
      newTurn
    );


    // ==================================
    // 残り時間
    // ==================================

    const remaining = Math.min(
      TURN_TIME,
      remainingTime(state)
    );

    const seconds = Math.ceil(
      remaining / 1000
    );

    const percentage =
      remaining / TURN_TIME * 100;


    // ==================================
    // 新しいターン
    // ==================================

    if (newTurn) {

      progress.style.transition = "none";

      lastSeconds = null;
      lastTurnKey = turnKey;

    } else {

      progress.style.removeProperty(
        "transition"
      );
    }


    // 円形ゲージ

    progress.setAttribute(
      "stroke-dashoffset",
      String(100 - percentage)
    );


    // 数字表示

    if (
      seconds !== lastSeconds ||
      newTurn
    ) {

      updateDigits(
        seconds,
        !newTurn
      );
    }


    // ==================================
    // 読み上げ用ラベル
    // ==================================

    if (
      newTurn ||
      ownerChanged ||
      languageChanged ||
      element.dataset.seconds !== String(seconds)
    ) {

      const ownerText =
        owner === "self"
          ? tr(
              "あなたのターン",
              "Your turn"
            )
          : owner === "opponent"
            ? tr(
                "相手のターン",
                "Opponent's turn"
              )
            : tr(
                "制限時間",
                "Time limit"
              );

      element.setAttribute(
        "aria-label",
        tr(
          `${ownerText}、残り${seconds}秒`,
          `${ownerText}, ${seconds} ${
            seconds === 1
              ? "second"
              : "seconds"
          } remaining`
        )
      );

      element.dataset.seconds =
        String(seconds);
    }

    lastLanguage = language;


    // ==================================
    // 残り10秒：警告
    // ==================================

    element.classList.toggle(
      "timer-warning",
      seconds <= 10 && seconds > 5
    );


    // ==================================
    // 残り5秒：危険
    // ==================================

    element.classList.toggle(
      "timer-danger",
      seconds <= 5
    );


    // 振動演出

    element.classList.toggle(
      "timer-shake",
      seconds <= 5 && seconds > 0
    );
  }


  // ====================================
  // 時間切れ監視
  // ====================================

  async function tick() {

    render();

    const state = getState();

    if (
      processing ||
      !isTimeExpired(state)
    ) {

      return;
    }

    const expected = {

      match: state.match,

      round: state.round,

      turn: state.turn,

      phase: state.phase,

      deadline: state.deadline
    };

    const currentGeneration =
      generation;

    processing = true;

    try {

      await onTimeout(expected);

    } catch (error) {

      if (
        generation === currentGeneration
      ) {

        onError?.(error.message);
      }

    } finally {

      if (
        generation === currentGeneration
      ) {

        processing = false;
      }
    }
  }


  // ====================================
  // タイマー開始
  // ====================================

  function start() {

    if (interval !== null) {

      render();

      return;
    }

    interval = setInterval(
      tick,
      100
    );

    tick();
  }


  // ====================================
  // タイマー停止
  // ====================================

  function stop() {

    generation++;

    if (interval !== null) {

      clearInterval(interval);
    }

    interval = null;
    processing = false;

    element.hidden = true;

    clearDisplay();

    document
      .getElementById("matchProfiles")
      ?.classList.remove("has-turn-timer");
  }


  // ====================================
  // 外部公開
  // ====================================

  return {
    start,
    stop,
    render
  };
}
