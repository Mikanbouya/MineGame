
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

export function serverNow() {
  return Date.now() + serverOffset;
}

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

export function createTimer({
  getState,
  onTimeout,
  onError
}) {

  let interval = null;
  let processing = false;
  let generation = 0;

  let lastSeconds = null;
  let lastTurnKey = "";

  const element = document.createElement("div");

  element.id = "turnTimer";
  element.hidden = true;

  element.innerHTML = `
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
          <span class="timer-digit">3</span>
          <span class="timer-digit">0</span>
        </div>

        <div class="timer-label">
          SECONDS
        </div>

      </div>

    </div>
  `;

  const progress = element.querySelector(
    ".timer-progress"
  );

  const digits = [
    ...element.querySelectorAll(".timer-digit")
  ];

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

  function updateDigits(seconds, animate) {

    const next = String(seconds).padStart(2, "0");

    const previous = lastSeconds === null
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

      oldNumber.className = "timer-digit-out";
      oldNumber.textContent = previous[index];

      const newNumber =
        document.createElement("span");

      newNumber.className = "timer-digit-in";
      newNumber.textContent = next[index];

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

    if (!active) {

      element.classList.remove(
        "timer-warning",
        "timer-danger",
        "timer-shake"
      );

      lastSeconds = null;
      lastTurnKey = "";

      return;
    }

    const turnKey = [
      state.match,
      state.round,
      state.turn,
      state.phase,
      state.deadline
    ].join(":");

    const newTurn = turnKey !== lastTurnKey;

    const remaining = Math.min(
      TURN_TIME,
      remainingTime(state)
    );

    const seconds = Math.ceil(
      remaining / 1000
    );

    const percentage =
      remaining / TURN_TIME * 100;

    if (newTurn) {

      progress.style.transition = "none";

      lastSeconds = null;
      lastTurnKey = turnKey;

    } else {

      progress.style.removeProperty("transition");

    }

    progress.setAttribute(
      "stroke-dashoffset",
      String(100 - percentage)
    );

    if (
      seconds !== lastSeconds ||
      newTurn
    ) {

      updateDigits(
        seconds,
        !newTurn
      );

      element.setAttribute(
        "aria-label",
        `残り${seconds}秒`
      );
    }

    element.classList.toggle(
      "timer-warning",
      seconds <= 10 && seconds > 5
    );

    element.classList.toggle(
      "timer-danger",
      seconds <= 5
    );

    element.classList.toggle(
      "timer-shake",
      seconds <= 5 && seconds > 0
    );
  }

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

    const currentGeneration = generation;

    processing = true;

    try {

      await onTimeout(expected);

    } catch (error) {

      onError?.(error.message);

    } finally {

      if (generation === currentGeneration) {
        processing = false;
      }
    }
  }

  function start() {

    if (interval !== null) {
      render();
      return;
    }

    interval = setInterval(tick, 100);

    tick();
  }

  function stop() {

    generation++;

    if (interval !== null) {
      clearInterval(interval);
    }

    interval = null;
    processing = false;

    lastSeconds = null;
    lastTurnKey = "";

    element.hidden = true;

    element.classList.remove(
      "timer-warning",
      "timer-danger",
      "timer-shake"
    );

    document
      .getElementById("matchProfiles")
      ?.classList.remove("has-turn-timer");
  }

  return {
    start,
    stop,
    render
  };
}
