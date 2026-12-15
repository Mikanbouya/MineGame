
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

  function tr(ja, en) {

    return getLanguage() === "ja"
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

      <div class="timer-turn-indicator"></div>

      <div id="timerTurnLabel">
        YOUR TURN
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
          SECONDS
        </div>

      </div>

    </div>

    <div
      id="timerTurnDescription"
      class="timer-turn-description"
    >
      ${tr(
        "あなたのターン",
        "Your turn"
      )}
    </div>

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
  // ターン表示
  // ====================================

  function updateTurnDisplay(state, owner) {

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

    if (selfActive) {

      turnLabel.textContent =
        "YOUR TURN";

      turnDescription.textContent = tr(
        "あなたのターン",
        "Your turn"
      );

    } else if (opponentActive) {

      turnLabel.textContent =
        "OPPONENT TURN";

      turnDescription.textContent = tr(
        "相手のターン",
        "Opponent's turn"
      );

    } else {

      turnLabel.textContent =
        "TURN TIMER";

      turnDescription.textContent = tr(
        "制限時間",
        "Time limit"
      );
    }


    // 秒数ラベル

    secondsLabel.textContent = tr(
      "秒",
      "SECONDS"
    );


    // 地雷設置・移動フェーズ

    if (state.phase === "mine") {

      phaseLabel.textContent = tr(
        "地雷設置",
        "PLACE MINES"
      );

    } else if (state.phase === "move") {

      phaseLabel.textContent = tr(
        "移動",
        "MOVEMENT"
      );

    } else {

      phaseLabel.textContent = "";
    }


    // ターン切り替え演出

    if (owner !== lastOwner) {

      element.classList.remove(
        "timer-turn-changed"
      );

      // アニメーションを再起動

      void element.offsetWidth;

      element.classList.add(
        "timer-turn-changed"
      );

      lastOwner = owner;
    }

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

    digits.forEach((digit, index) => {

      if (
        !animate ||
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

      newNumber.addEventListener(
        "animationend",
        () => {

          if (newNumber.parentElement === digit) {

            digit.textContent = next[index];
          }
        },
        { once: true }
      );
    });

    lastSeconds = seconds;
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

      element.removeAttribute("aria-label");

      clearProfileHighlights();

      lastSeconds = null;
      lastTurnKey = "";
      lastOwner = "";
      lastLanguage = "";

      return;
    }


    // 現在の言語

    const language =
      getLanguage();

    const languageChanged =
      language !== lastLanguage;


    // 現在の操作プレイヤー

    const owner =
      getTurnOwner(state);

    const ownerChanged =
      owner !== lastOwner;

    updateTurnDisplay(
      state,
      owner
    );


    // ターン識別

    const turnKey = [
      state.match,
      state.round,
      state.turn,
      state.phase,
      state.deadline
    ].join(":");

    const newTurn =
      turnKey !== lastTurnKey;


    // 残り時間

    const remaining = Math.min(
      TURN_TIME,
      remainingTime(state)
    );

    const seconds = Math.ceil(
      remaining / 1000
    );

    const percentage =
      remaining / TURN_TIME * 100;


    // 新しいターン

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


    // 読み上げ用ラベル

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


    // 残り10秒：警告

    element.classList.toggle(
      "timer-warning",
      seconds <= 10 && seconds > 5
    );


    // 残り5秒：危険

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

      onError?.(error.message);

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

    lastSeconds = null;
    lastTurnKey = "";
    lastOwner = "";
    lastLanguage = "";

    element.hidden = true;

    element.dataset.owner = "";

    delete element.dataset.seconds;

    element.removeAttribute("aria-label");

    element.classList.remove(
      "timer-warning",
      "timer-danger",
      "timer-shake",
      "timer-self",
      "timer-opponent",
      "timer-turn-changed"
    );

    clearProfileHighlights();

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
