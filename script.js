import {
    db,
    ref,
    set,
    get,
    onValue,
    runTransaction,
    connectFirebase
} from "./firebase.js?v=1";

import { createMatchmaking } from "./matchmaking.js?v=2";
import { createChat } from "./chat.js?v=1";

const $ = id => document.getElementById(id);
const MAX_STAMINA = 5;

let uid;
let roomId;
let gameRef;
let state;
let matchmaking;
let gameMode = "friends";

let selectedMines = [];
let phaseTimer;
let busy = false;
let stopGame;

const profileCache = new Map();
const profileListeners = new Map();

let profileSyncError = "";
let profileSaveQueue = Promise.resolve();

// チャット連携

const chat = createChat({
    getUid: () => uid,
    getState: () => state,
    getRoomId: () => roomId,
    getPlayerProfile: playerUid =>
        getPlayerProfile(playerUid)
});

// Firebase接続

$("create").disabled = true;
$("join").disabled = true;
$("playOnline").disabled = true;

try {

    uid = await connectFirebase();

    matchmaking = createMatchmaking({
        db,
        uid,
        onMatched: startOnlineRoom
    });

    $("lobbyMessage").textContent = "接続完了！";

    $("create").disabled = false;
    $("join").disabled = false;
    $("playOnline").disabled = false;

} catch (error) {

    $("lobbyMessage").textContent = error.message;
    $("titleMessage").textContent = error.message;
}

// 初期状態

function initialState(
    mineUid,
    moveUid = "",
    match = 1,
    mode = "friends"
) {

    return {
        mineUid,
        moveUid,
        mode,

        playerX: 3,
        playerY: 0,
        safeY: 0,

        stamina: MAX_STAMINA,
        mines: [],
        moved: false,

        turn: 1,
        round: 1,
        match,

        phase: moveUid ? "mine" : "waiting",

        winner: "",
        roundWinner: "",

        results: {},

        mineVote: "",
        moveVote: "",

        departedUid: "",
        forfeitedUid: "",

        phaseUntil: 0
    };
}

// オンライン対戦

$("playOnline").onclick = () => {

    if (!matchmaking || busy) return;

    $("titleMessage").textContent = "";

    matchmaking.start();
};

async function startOnlineRoom(assignment) {

    if (
        assignment.mineUid !== uid &&
        assignment.moveUid !== uid
    ) {
        throw new Error("Invalid match");
    }

    gameMode = "online";
    roomId = assignment.roomId;

    await set(
        ref(db, `rooms/${roomId}/members/${uid}`),
        true
    );

    gameRef = ref(db, `rooms/${roomId}/game`);

    const result = await runTransaction(
        gameRef,
        current => {

            if (current) {

                if (
                    current.mineUid !== assignment.mineUid ||
                    current.moveUid !== assignment.moveUid
                ) return;

                return current;
            }

            return initialState(
                assignment.mineUid,
                assignment.moveUid,
                1,
                "online"
            );
        },
        { applyLocally: false }
    );

    if (!result.committed) {
        throw new Error("ルーム作成失敗");
    }

    document.body.classList.remove("title-active");

    startRoom();
}

// フレンドルーム作成

$("create").onclick = async () => {

    if (busy) return;

    busy = true;
    gameMode = "friends";

    try {

        roomId = String(
            Math.floor(100000 + Math.random() * 900000)
        );

        await set(
            ref(db, `rooms/${roomId}/members/${uid}`),
            true
        );

        gameRef = ref(db, `rooms/${roomId}/game`);

        const result = await runTransaction(
            gameRef,
            current => {

                if (current !== null) return;

                return initialState(uid);
            },
            { applyLocally: false }
        );

        if (!result.committed) {

            throw new Error(
                "ルーム番号が重複しました。再作成してください。"
            );
        }

        startRoom();

    } catch (error) {

        $("lobbyMessage").textContent = error.message;

    } finally {

        busy = false;
    }
};

// フレンドルーム参加

$("join").onclick = async () => {

    if (busy) return;

    roomId = $("roomInput").value.trim();

    if (!/^\d{6}$/.test(roomId)) {

        $("lobbyMessage").textContent =
            "6桁の番号を入力してください";

        return;
    }

    busy = true;
    gameMode = "friends";

    let unsubscribe = null;

    $("lobbyMessage").textContent = "参加中...";

    try {

        await set(
            ref(db, `rooms/${roomId}/members/${uid}`),
            true
        );

        gameRef = ref(db, `rooms/${roomId}/game`);

        // 初期データを同期してから参加する

        const snapshot = await new Promise(
            (resolve, reject) => {

                unsubscribe = onValue(
                    gameRef,
                    resolve,
                    reject
                );
            }
        );

        if (!snapshot.exists()) {

            throw new Error(
                "ルームが存在しません"
            );
        }

        if (snapshot.val().safeY === undefined) {

            throw new Error(
                "古いルームです。新しいルームを作成してください。"
            );
        }

        const result = await runTransaction(
            gameRef,
            s => {

                if (!s) return;
                if (s.departedUid) return;

                if (
                    s.mineUid === uid ||
                    s.moveUid === uid
                ) return s;

                if (s.moveUid) return;

                s.moveUid = uid;
                s.phase = "mine";

                return s;
            },
            { applyLocally: false }
        );

        if (!result.committed) {

            const latest = await get(gameRef);
            const s = latest.val();

            console.log("参加失敗時の状態:", s);

            if (!s) {

                throw new Error(
                    "ルームが存在しません"
                );
            }

            if (s.departedUid) {

                throw new Error(
                    "作成者が退出済みです"
                );
            }

            if (s.moveUid) {

                throw new Error(
                    "ルームが満員です"
                );
            }

            throw new Error(
                "ルームの同期に失敗しました"
            );
        }

        startRoom();

    } catch (error) {

        console.error("Join error:", error);

        $("lobbyMessage").textContent =
            error.message;

    } finally {

        if (unsubscribe) unsubscribe();

        busy = false;
    }
};

// 対戦開始

function startRoom() {

    $("lobby").hidden = true;
    $("game").hidden = false;

    $("roomInfo").textContent =
        gameMode === "online"
            ? "ONLINE MATCH"
            : "ROOM : " + roomId;

    if (stopGame) stopGame();

    stopGame = onValue(
        gameRef,
        snapshot => {

            const next = snapshot.val();

            if (!next) return;

            if (
                !state ||
                state.turn !== next.turn ||
                state.round !== next.round ||
                state.match !== next.match ||
                state.phase !== next.phase ||
                state.mineUid !== next.mineUid
            ) {

                selectedMines = [];
            }

            state = next;

            render();
            handlePhaseTimer();

            if (!chat.active) {

                chat.start();
            }
        },
        error => {

            $("message").textContent =
                error.message;
        }
    );
}

// プレイヤー判定

function isMineSide() {

    return state && state.mineUid === uid;
}

function isMoveSide() {

    return state && state.moveUid === uid;
}

function opponentUid() {

    if (!state) return "";

    return isMineSide()
        ? state.moveUid
        : state.mineUid;
}

// 退出制限

function isExitLocked(s) {

    if (!s || s.departedUid) return false;

    if (
        s.phase === "explosion" ||
        s.phase === "roundEnd"
    ) return true;

    if (
        s.phase === "over" &&
        s.phaseUntil > Date.now()
    ) return true;

    return false;
}

// 結果表示

const resultPanel = document.createElement("div");

resultPanel.id = "resultPanel";
resultPanel.hidden = true;

resultPanel.style.cssText = `
    background: #202632;
    border: 1px solid #62505b;
    border-radius: 10px;
    padding: 15px;
    margin: 15px auto;
    max-width: 440px;
`;

$("message").before(resultPanel);

function distanceText(value) {

    if (value === undefined || value === null) {

        return "未挑戦";
    }

    if (value === 9) return "GOAL";

    return value + " / 9";
}

function showResults() {

    resultPanel.hidden = false;
    resultPanel.innerHTML = "";

    const results = state.results || {};

    const heading = document.createElement("h3");

    heading.style.cssText = `
        color: #edc15f;
        margin: 0 0 15px;
        letter-spacing: 2px;
    `;

    heading.textContent =
        state.phase === "over"
            ? "MATCH RESULT"
            : "ROUND RESULT";

    resultPanel.appendChild(heading);

    const scores = document.createElement("div");

    scores.style.cssText = `
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 10px;
    `;

    const players = [
        {
            name: getPlayerProfile(uid).name,
            value: results[uid],
            color: "#edc15f"
        },
        {
            name: getPlayerProfile(opponentUid()).name,
            value: results[opponentUid()],
            color: "#8ed6ff"
        }
    ];

    for (const player of players) {

        const box = document.createElement("div");

        box.style.cssText = `
            background: #11151d;
            padding: 15px 8px;
            border-radius: 6px;
        `;

        const name = document.createElement("div");

        name.textContent = player.name;

        const score = document.createElement("div");

        score.textContent =
            distanceText(player.value);

        score.style.cssText = `
            color: ${player.color};
            font-size: 25px;
            font-weight: bold;
            margin-top: 8px;
        `;

        box.appendChild(name);
        box.appendChild(score);

        scores.appendChild(box);
    }

    resultPanel.appendChild(scores);
}

// 盤面描画

function renderBoard() {

    if (!state) return;

    const board = $("board");

    board.innerHTML = "";

    const mines = state.mines || [];

    $("role").textContent =
        isMineSide()
            ? "あなたは地雷側"
            : "あなたは移動側";

    $("turn").textContent =
        "ROUND " + state.round + " / 2"
        + "　｜　TURN " + state.turn;

    $("message").textContent = "";
    $("rematchMessage").textContent = "";

    resultPanel.hidden = true;

    const revealMines = [
        "explosion",
        "roundEnd",
        "over"
    ].includes(state.phase);

    for (let y = 9; y >= 0; y--) {

        for (let x = 0; x < 8; x++) {

            const cell = document.createElement("div");

            cell.className = "cell";

            const column = String.fromCharCode(65 + x);

            cell.title =
                column +
                (y === 0 ? "S" : y === 9 ? "G" : y);

            if (y === 0) {

                cell.classList.add("start");
            }

            if (y === 9) {

                cell.classList.add("goal");
            }

            const actualMine = mines.some(
                m => m.x === x && m.y === y
            );

            const selected = selectedMines.some(
                m => m.x === x && m.y === y
            );

            const visibleMine =
                (isMineSide() && actualMine) ||
                (isMineSide() && selected) ||
                (actualMine && revealMines);

            if (visibleMine) {

                cell.classList.add("mine");
                cell.textContent = "💣";
            }

            if (
                actualMine &&
                state.phase === "explosion"
            ) {

                cell.classList.add("explosion");
                cell.textContent = "💥";
            }

            if (
                actualMine &&
                revealMines &&
                state.roundWinner === state.mineUid
            ) {

                cell.textContent = "💥";

                if (isExitLocked(state)) {

                    cell.classList.add("explosion");
                }
            }

            if (
                x === state.playerX &&
                y === state.playerY
            ) {

                cell.classList.add("player");
                cell.textContent = "●";

                if (actualMine && revealMines) {

                    cell.textContent = "💥";

                    if (isExitLocked(state)) {

                        cell.classList.add("explosion");
                    }
                }
            }

            if (
                isMoveSide() &&
                state.phase === "move" &&
                !state.departedUid &&
                canMove(state, x, y)
            ) {

                cell.classList.add("movable");
            }

            cell.onclick = () => clickCell(x, y);

            board.appendChild(cell);
        }
    }

    // 操作ボタン

    $("confirm").hidden =
        !isMineSide() ||
        state.phase !== "mine" ||
        Boolean(state.departedUid);

    $("confirm").disabled =
        selectedMines.length !== 2;

    $("end").hidden =
        !isMoveSide() ||
        state.phase !== "move" ||
        Boolean(state.departedUid);

    $("end").disabled = !state.moved;

    $("restart").hidden =
        state.phase !== "over" ||
        Boolean(state.departedUid);

    $("nextMatch").hidden =
        gameMode !== "online" ||
        (
            state.phase !== "over" &&
            !state.departedUid
        );

    const myVote =
        isMineSide()
            ? state.mineVote
            : state.moveVote;

    const exitLocked = isExitLocked(state);

    $("restart").disabled =
        Boolean(myVote) || exitLocked;

    $("leave").disabled = exitLocked;
    $("nextMatch").disabled = exitLocked;

    // 相手の退出

    if (state.departedUid) {

        $("phase").textContent = "対戦終了";
        $("status").textContent = "";

        if (state.forfeitedUid) {

            if (state.forfeitedUid === uid) {

                $("message").textContent =
                    "途中退出による敗北";

            } else {

                $("message").textContent =
                    "🏆 あなたの勝利！";

                $("status").textContent =
                    "相手が途中退出しました";
            }

        } else {

            $("message").textContent =
                state.departedUid === uid
                    ? "退出しました"
                    : "相手が退出しました";

            if (state.phase === "over") {

                $("status").textContent =
                    !state.winner
                        ? "引き分け"
                        : state.winner === uid
                            ? "あなたの勝利"
                            : "あなたの敗北";
            }
        }

        if (state.phase === "over") {

            showResults();
        }

        return;
    }

    // 状態表示

    if (state.phase === "waiting") {

        $("phase").textContent =
            "友達の参加待ち";

        $("status").textContent =
            "ルーム番号を友達に教えてください";

    } else if (state.phase === "mine") {

        $("phase").textContent =
            isMineSide()
                ? "地雷を2個設置してください"
                : "相手が地雷を設置中...";

        $("status").textContent =
            isMineSide()
                ? selectedMines.length + " / 2"
                : "待機中";

    } else if (state.phase === "move") {

        $("phase").textContent =
            isMoveSide()
                ? "あなたの移動ターン"
                : "相手が移動中...";

        $("status").textContent =
            "スタミナ：" +
            (state.stamina / 2).toFixed(1);

    } else if (state.phase === "explosion") {

        $("phase").textContent =
            "💥 地雷爆発！";

        $("status").textContent = "";

    } else if (state.phase === "roundEnd") {

        $("phase").textContent =
            "ROUND 1 COMPLETE";

        $("status").textContent =
            "まもなく役割を交代します...";

        $("message").textContent =
            state.roundWinner === uid
                ? "ラウンド勝利！"
                : "ラウンド終了";

        showResults();

    } else if (state.phase === "over") {

        $("phase").textContent =
            "MATCH COMPLETE";

        $("status").textContent =
            exitLocked
                ? "爆発演出中..."
                : "";

        $("message").textContent =
            !state.winner
                ? "引き分け！"
                : state.winner === uid
                    ? "🏆 あなたの勝利！"
                    : "あなたの敗北...";

        showResults();

        if (!exitLocked) {

            showRematchStatus();
        }
    }
}

// 移動可能判定

function canMove(s, x, y) {

    if (
        x < 0 ||
        x > 7 ||
        y < 0 ||
        y > 9
    ) return false;

    const dx = Math.abs(x - s.playerX);
    const dy = Math.abs(y - s.playerY);

    if (dx + dy !== 1) return false;

    const cost = dy === 1 ? 2 : 1;

    return s.stamina >= cost;
}

// Firebase更新

async function changeGame(update) {

    if (busy || !gameRef) return;

    busy = true;

    try {

        await runTransaction(
            gameRef,
            s => {

                if (!s || s.departedUid) return;

                return update(s);
            },
            { applyLocally: false }
        );

    } catch (error) {

        $("message").textContent =
            error.message;

    } finally {

        busy = false;
    }
}

function sameTurn(s, expected) {

    return (
        s &&
        !s.departedUid &&
        s.match === expected.match &&
        s.round === expected.round &&
        s.turn === expected.turn
    );
}

function currentTurn() {

    return {
        match: state.match,
        round: state.round,
        turn: state.turn
    };
}

// ラウンド終了

function finishRound(s, winner) {

    s.results ||= {};

    s.results[s.moveUid] =
        s.playerY === 9
            ? 9
            : s.safeY ?? 0;

    s.roundWinner = winner;

    s.mineVote = "";
    s.moveVote = "";

    if (s.round === 1) {

        s.phase = "roundEnd";
        s.phaseUntil = Date.now() + 3000;

    } else {

        const mineScore =
            s.results[s.mineUid] ?? 0;

        const moveScore =
            s.results[s.moveUid] ?? 0;

        s.winner =
            mineScore > moveScore
                ? s.mineUid
                : moveScore > mineScore
                    ? s.moveUid
                    : "";

        s.phase = "over";

        s.phaseUntil =
            winner === s.mineUid
                ? Date.now() + 3000
                : 0;
    }

    return s;
}

// ターン終了

function finishTurn(s) {

    const hit = (s.mines || []).some(
        m =>
            m.x === s.playerX &&
            m.y === s.playerY
    );

    // 爆死したターンは得点に含めない

    if (hit) {

        return finishRound(s, s.mineUid);
    }

    s.safeY = s.playerY;

    s.phase = "explosion";
    s.phaseUntil = Date.now() + 1500;

    return s;
}

// マスクリック

function clickCell(x, y) {

    if (
        !state ||
        busy ||
        state.departedUid
    ) return;

    if (
        state.phase === "mine" &&
        isMineSide()
    ) {

        if (y === 0 || y === 9) return;

        if (
            x === state.playerX &&
            y === state.playerY
        ) return;

        const index = selectedMines.findIndex(
            m => m.x === x && m.y === y
        );

        if (index !== -1) {

            selectedMines.splice(index, 1);

        } else if (selectedMines.length < 2) {

            selectedMines.push({ x, y });
        }

        render();

    } else if (
        state.phase === "move" &&
        isMoveSide()
    ) {

        const expected = currentTurn();

        changeGame(s => {

            if (
                !sameTurn(s, expected) ||
                s.phase !== "move" ||
                s.moveUid !== uid ||
                !canMove(s, x, y)
            ) return;

            const cost =
                y !== s.playerY ? 2 : 1;

            s.stamina -= cost;

            s.playerX = x;
            s.playerY = y;

            s.moved = true;

            if (y === 9) {

                s.safeY = 9;

                return finishRound(s, s.moveUid);
            }

            if (s.stamina === 0) {

                return finishTurn(s);
            }

            return s;
        });
    }
}

// 地雷設置完了

$("confirm").onclick = () => {

    if (
        !state ||
        selectedMines.length !== 2
    ) return;

    const mines = selectedMines.map(
        m => ({ ...m })
    );

    const expected = currentTurn();

    changeGame(s => {

        if (
            !sameTurn(s, expected) ||
            s.mineUid !== uid ||
            s.phase !== "mine"
        ) return;

        const invalid = mines.some(m =>
            m.x < 0 ||
            m.x > 7 ||
            m.y < 1 ||
            m.y > 8 ||
            (
                m.x === s.playerX &&
                m.y === s.playerY
            )
        );

        if (invalid) return;

        s.mines = mines;

        s.phase = "move";
        s.stamina = MAX_STAMINA;
        s.moved = false;

        return s;
    });
};

// 手動ターン終了

$("end").onclick = () => {

    if (!state) return;

    const expected = currentTurn();

    changeGame(s => {

        if (
            !sameTurn(s, expected) ||
            s.moveUid !== uid ||
            s.phase !== "move" ||
            !s.moved
        ) return;

        return finishTurn(s);
    });
};

// 自動進行

function handlePhaseTimer() {

    clearTimeout(phaseTimer);

    if (!state || state.departedUid) return;

    if (state.phase === "over") {

        if (state.phaseUntil > Date.now()) {

            phaseTimer = setTimeout(() => {

                if (state && state.phase === "over") {

                    render();
                }

            }, state.phaseUntil - Date.now() + 50);
        }

        return;
    }

    if (
        state.phase !== "explosion" &&
        state.phase !== "roundEnd"
    ) return;

    const expected = {
        ...currentTurn(),
        phase: state.phase
    };

    const currentGameRef = gameRef;

    const delay = Math.max(
        0,
        (state.phaseUntil || Date.now()) -
        Date.now()
    );

    phaseTimer = setTimeout(async () => {

        try {

            await runTransaction(
                currentGameRef,
                s => {

                    if (
                        !sameTurn(s, expected) ||
                        s.phase !== expected.phase
                    ) return;

                    if (s.phase === "explosion") {

                        s.mines = [];
                        s.stamina = MAX_STAMINA;
                        s.moved = false;

                        s.turn++;
                        s.phase = "mine";
                        s.phaseUntil = 0;

                        return s;
                    }

                    if (s.phase === "roundEnd") {

                        const oldMineUid = s.mineUid;

                        s.mineUid = s.moveUid;
                        s.moveUid = oldMineUid;

                        s.round = 2;
                        s.turn = 1;

                        s.playerX = 3;
                        s.playerY = 0;
                        s.safeY = 0;

                        s.stamina = MAX_STAMINA;

                        s.mines = [];
                        s.moved = false;

                        s.phase = "mine";
                        s.roundWinner = "";
                        s.phaseUntil = 0;

                        return s;
                    }
                },
                { applyLocally: false }
            );

        } catch (error) {

            $("message").textContent =
                error.message;
        }

    }, delay);
}

// 再戦

function showRematchStatus() {

    const myVote =
        isMineSide()
            ? state.mineVote
            : state.moveVote;

    const enemyVote =
        isMineSide()
            ? state.moveVote
            : state.mineVote;

    if (myVote) {

        $("rematchMessage").textContent =
            "相手の再戦選択を待っています...";

    } else if (enemyVote) {

        $("rematchMessage").textContent =
            "相手が再戦を希望しています";

    } else {

        $("rematchMessage").textContent =
            "再戦するか選択してください";
    }
}

$("restart").onclick = () => {

    if (
        !state ||
        state.phase !== "over" ||
        state.departedUid ||
        isExitLocked(state)
    ) return;

    const expectedMatch = state.match;

    changeGame(s => {

        if (
            !s ||
            s.phase !== "over" ||
            s.match !== expectedMatch ||
            isExitLocked(s)
        ) return;

        if (s.mineUid === uid) {

            s.mineVote = "rematch";

        } else if (s.moveUid === uid) {

            s.moveVote = "rematch";

        } else {

            return;
        }

        if (s.mineVote && s.moveVote) {

            return initialState(
                s.mineUid,
                s.moveUid,
                s.match + 1,
                s.mode || gameMode
            );
        }

        return s;
    });
};

// ルーム退出通知

async function notifyDeparture(
    expectedMatch,
    allowForfeit = false
) {

    if (!gameRef || !state) return false;

    const result = await runTransaction(
        gameRef,
        s => {

            if (!s) return;

            if (
                s.mineUid !== uid &&
                s.moveUid !== uid
            ) return;

            if (s.match !== expectedMatch) return;

            if (s.departedUid) return s;

            if (isExitLocked(s)) return;

            const inProgress =
                s.phase !== "over" &&
                s.phase !== "waiting";

            if (inProgress && !allowForfeit) return;

            s.departedUid = uid;

            if (inProgress) {

                s.forfeitedUid = uid;

                s.winner =
                    s.mineUid === uid
                        ? s.moveUid
                        : s.mineUid;

                s.results ||= {};

                s.results[s.moveUid] =
                    s.safeY ?? 0;

                s.phase = "over";
                s.phaseUntil = 0;

                s.mineVote = "";
                s.moveVote = "";
            }

            return s;
        },
        { applyLocally: false }
    );

    return result.committed;
}

// ルーム情報リセット

function resetRoom() {

    chat.reset();

    stopProfileListeners();

    if (stopGame) stopGame();

    clearTimeout(phaseTimer);

    stopGame = null;
    gameRef = null;

    state = null;
    roomId = null;

    selectedMines = [];

    $("message").textContent = "";
    $("rematchMessage").textContent = "";

    $("leave").disabled = false;
    $("restart").disabled = false;
    $("nextMatch").disabled = false;

    resultPanel.hidden = true;

    $("game").hidden = true;
    $("lobby").hidden = false;

    document.body.classList.add("title-active");

    if (
        window.MineGameUI &&
        window.MineProfile
    ) {

        MineGameUI.renderProfiles(
            MineProfile.get(),
            {
                name: "WAITING...",
                skin: "pawn"
            }
        );

        MineGameUI.renderStamina(5);
    }
}

// 次の相手と対戦

$("nextMatch").onclick = async () => {

    if (
        busy ||
        chat.busy ||
        !state ||
        gameMode !== "online" ||
        isExitLocked(state)
    ) return;

    if (
        state.phase !== "over" &&
        !state.departedUid
    ) return;

    busy = true;

    const previousOpponent = opponentUid();
    const expectedMatch = state.match;

    try {

        const success = await notifyDeparture(
            expectedMatch,
            false
        );

        if (!success) {

            $("message").textContent =
                "対戦状態が変わりました";

            return;
        }

        resetRoom();

        matchmaking.start({
            excludeOpponent: previousOpponent
        });

    } catch (error) {

        $("message").textContent =
            error.message;

    } finally {

        busy = false;
    }
};

// 退出

$("leave").onclick = async () => {

    if (
        busy ||
        chat.busy ||
        !state ||
        isExitLocked(state)
    ) return;

    const expectedMatch = state.match;

    const inProgress =
        state.phase !== "over" &&
        state.phase !== "waiting" &&
        !state.departedUid;

    if (inProgress) {

        const confirmed = window.confirm(
            "試合途中で退出すると敗北になります。\n" +
            "本当に退出しますか？"
        );

        if (!confirmed) return;
    }

    busy = true;

    try {

        const success = await notifyDeparture(
            expectedMatch,
            inProgress
        );

        if (!success) {

            $("message").textContent =
                "現在は退出できません";

            return;
        }

        resetRoom();

    } catch (error) {

        $("message").textContent =
            error.message;

    } finally {

        busy = false;
    }
};

// プロフィール保存

function saveMyProfile() {

    if (!uid || !window.MineProfile) {

        return Promise.resolve();
    }

    const profile = MineProfile.get();

    profileCache.set(uid, profile);

    profileSaveQueue = profileSaveQueue
        .catch(() => {})
        .then(async () => {

            await set(
                ref(db, `profiles/${uid}`),
                {
                    name: profile.name,
                    skin: profile.skin
                }
            );

            profileSyncError = "";

        })
        .catch(error => {

            console.error(
                "Profile save error:",
                error
            );

            profileSyncError =
                "プロフィールの同期に失敗しました";

            $("titleMessage").textContent =
                profileSyncError;
        });

    return profileSaveQueue;
}

// プロフィール取得

function getPlayerProfile(playerUid) {

    if (!playerUid) {

        return {
            name: "WAITING...",
            skin: "pawn"
        };
    }

    if (
        playerUid === uid &&
        window.MineProfile
    ) {

        return MineProfile.get();
    }

    return profileCache.get(playerUid) || {
        name: "PLAYER",
        skin: "pawn"
    };
}

// プロフィール監視解除

function stopProfileListeners() {

    for (
        const unsubscribe of
        profileListeners.values()
    ) {

        unsubscribe();
    }

    profileListeners.clear();
    profileCache.clear();
}

// 対戦相手のプロフィール監視

function watchMatchProfiles() {

    if (
        !state ||
        !uid ||
        !window.MineProfile
    ) return;

    const players = new Set(
        [
            state.mineUid,
            state.moveUid
        ].filter(Boolean)
    );

    for (const [
        playerUid,
        unsubscribe
    ] of profileListeners) {

        if (!players.has(playerUid)) {

            unsubscribe();

            profileListeners.delete(playerUid);
            profileCache.delete(playerUid);
        }
    }

    for (const playerUid of players) {

        if (playerUid === uid) continue;

        if (
            profileListeners.has(playerUid)
        ) continue;

        const unsubscribe = onValue(
            ref(
                db,
                `profiles/${playerUid}`
            ),
            snapshot => {

                profileCache.set(
                    playerUid,
                    MineProfile.normalize(
                        snapshot.val()
                    )
                );

                if (
                    state &&
                    (
                        state.mineUid === playerUid ||
                        state.moveUid === playerUid
                    )
                ) {

                    render();

                    if (chat.active) {

                        chat.render();
                    }
                }
            },
            error => {

                console.error(
                    "Profile read error:",
                    error
                );
            }
        );

        profileListeners.set(
            playerUid,
            unsubscribe
        );
    }
}

// 新UI描画

function updateModernUI() {

    if (
        !state ||
        !window.MineGameUI ||
        !window.MineProfile
    ) return;

    const me = getPlayerProfile(uid);

    const opponent = getPlayerProfile(
        opponentUid()
    );

    const runner = getPlayerProfile(
        state.moveUid
    );

    MineGameUI.render({
        me,
        opponent,
        runnerSkin: runner.skin,
        stamina: state.stamina,
        phase: state.phase,
        departed: Boolean(state.departedUid)
    });

    const resultArea =
        document.querySelector(".result-area");

    if (
        resultArea &&
        resultPanel.parentElement !== resultArea
    ) {

        resultArea.prepend(resultPanel);
    }

    $("role").textContent =
        isMineSide()
            ? "あなたは地雷側"
            : "あなたは移動側";
}

// 描画処理の統合

function render() {

    if (!state) return;

    renderBoard();

    watchMatchProfiles();

    updateModernUI();
}

// プロフィール変更イベント

window.addEventListener(
    "mine-profile-change",
    async () => {

        await saveMyProfile();

        if (state) {

            render();

            if (chat.active) {

                chat.render();
            }

        } else if (
            window.MineGameUI &&
            window.MineProfile
        ) {

            MineGameUI.renderProfiles(
                MineProfile.get()
            );
        }
    }
);

// Firebase接続後の初回保存

if (uid && window.MineProfile) {

    saveMyProfile();
}
