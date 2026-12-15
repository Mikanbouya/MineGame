
import {
    db,
    runTransaction,
    connectFirebase
} from "./firebase.js?v=1";

import { createMatchmaking } from "./matchmaking.js?v=3";
import { createChat } from "./chat.js?v=5";
import { createProfileSync } from "./profile-sync.js?v=2";
import { createRoomManager } from "./room.js?v=4";
import { createExitDialog } from "./exit-dialog.js?v=2";
import { createResultDialog } from "./result-dialog.js?v=3";
import { createBoardComment } from "./board-comment.js?v=1";

import {
    MAX_STAMINA,
    initialState,
    isExitLocked,
    currentTurn,
    canMove,
    canEndMove,
    canRematch,
    toggleMine,
    movePlayer,
    confirmMines,
    endMove,
    advancePhase,
    voteRematch,
    handleTimeout,
    sameTimedPhase
} from "./game.js?v=5";

import {
    createTimer,
    serverNow,
    isTimeExpired
} from "./timer.js?v=3";

const $ = id => document.getElementById(id);

let uid;
let state;
let matchmaking;

let selectedMines = [];
let phaseTimer;
let warningTimer;
let busy = false;
let lastWarningKey = "";

let exitBlockedUntil = 0;
let exitGuardTimer = null;


// ========================================
// 共通言語管理
// ========================================

function getLanguage() {

    return window.MineLanguage?.get()
        ?? (document.documentElement.lang === "ja"
            ? "ja"
            : "en");
}

function tr(ja, en) {

    return getLanguage() === "ja"
        ? ja
        : en;
}

function updateStaticLanguage() {

    const labels = {

        create: tr(
            "ルーム作成",
            "Create Room"
        ),

        join: tr(
            "参加",
            "Join Room"
        ),

        backToTitle: tr(
            "タイトルに戻る",
            "Back to Title"
        ),

        confirm: tr(
            "地雷設置完了",
            "Confirm Mines"
        ),

        end: tr(
            "移動完了",
            "End Turn"
        ),

        restart: tr(
            "再戦",
            "Rematch"
        ),

        nextMatch: tr(
            "次の対戦",
            "Next Match"
        ),

        leave: tr(
            "退出",
            "Leave"
        )
    };

    for (const [id, text] of Object.entries(labels)) {

        const element = $(id);

        if (element) {

            element.textContent = text;
        }
    }

    if ($("roomInput")) {

        $("roomInput").placeholder = tr(
            "6桁のルーム番号",
            "6-digit room code"
        );
    }
}

let lobbyStatus = "";

function setLobbyStatus(status) {

    lobbyStatus = status;

    updateLobbyStatus();
}

function updateLobbyStatus() {

    if (lobbyStatus === "connected") {

        $("lobbyMessage").textContent = tr(
            "接続完了！",
            "Connected!"
        );

    } else if (lobbyStatus === "invalidRoom") {

        $("lobbyMessage").textContent = tr(
            "6桁の番号を入力してください",
            "Enter a 6-digit room code."
        );

    } else if (lobbyStatus === "joining") {

        $("lobbyMessage").textContent = tr(
            "参加中...",
            "Joining..."
        );
    }
}


// ========================================
// 盤面コメント
// ========================================

const boardComment = createBoardComment({

    getLanguage
});


// ========================================
// 誤退出防止
// ========================================

function guardExit() {

    exitBlockedUntil = performance.now() + 1200;

    $("leave").disabled = true;

    clearTimeout(exitGuardTimer);

    exitGuardTimer = setTimeout(() => {

        if (state) {

            $("leave").disabled =
                isExitLocked(state) ||
                exitGuardActive();
        }

    }, 1250);
}

function exitGuardActive() {

    return performance.now() < exitBlockedUntil;
}

function resetExitGuard() {

    clearTimeout(exitGuardTimer);

    exitGuardTimer = null;

    exitBlockedUntil = 0;
}


// ========================================
// ダイアログ
// ========================================

const exitDialog = createExitDialog();

const resultDialog = createResultDialog({

    onFinish: finishMatch,

    onRematch: requestRematch,

    onNextMatch: startNextMatch
});


// ========================================
// ルーム管理
// ========================================

const room = createRoomManager({

    getUid: () => uid,

    initialState,

    isExitLocked,

    onState: next => {

        if (
            state &&
            state.phase !== next.phase &&
            (
                (
                    state.phase === "mine" &&
                    state.mineUid === uid
                ) ||
                (
                    state.phase === "move" &&
                    state.moveUid === uid
                )
            )
        ) {

            guardExit();
        }

        if (
            !state ||
            state.turn !== next.turn ||
            state.round !== next.round ||
            state.match !== next.match ||
            state.phase !== next.phase ||
            state.mineUid !== next.mineUid
        ) {

            selectedMines = [];

            boardComment.clear();
        }

        if (next.departedUid) {

            boardComment.clear();
        }

        state = next;

        render();

        handlePhaseTimer();

        checkTimeoutWarning();

        if (!chat.active) {

            chat.start();
        }
    },

    onError: message => {

        $("message").textContent = message;

        if (resultDialog.isOpen) {

            resultDialog.setMessage(message);
        }
    }
});


// ========================================
// プロフィール同期
// ========================================

const {
    saveMyProfile,
    getPlayerProfile,
    stopProfileListeners,
    watchMatchProfiles
} = createProfileSync({

    getUid: () => uid,

    getState: () => state,

    onUpdate: () => {

        render();

        if (chat.active) {

            chat.render();
        }
    },

    onError: message => {

        $("titleMessage").textContent = message;
    }
});


// ========================================
// チャット連携
// ========================================

const chat = createChat({

    getUid: () => uid,

    getState: () => state,

    getRoomId: () => room.id,

    getPlayerProfile: playerUid =>
        getPlayerProfile(playerUid),

    getLanguage,

    onMessage: message => {

        if (
            !state ||
            state.departedUid
        ) return;

        if (
            state.phase !== "mine" &&
            state.phase !== "move"
        ) return;

        boardComment.show({

            x: message.x,

            y: message.y,

            text: message.text,

            type: "chat",

            duration: 2000
        });
    },

    onMuteChange: muted => {

        if (muted) {

            boardComment.clear();
        }
    }
});


// ========================================
// タイマー連携
// ========================================

const timer = createTimer({

    getState: () => state,

    getUid: () => uid,

    onTimeout: processTimeout,

    onError: message => {

        if (state) {

            $("message").textContent = message;
        }
    }
});


// ========================================
// 時間切れ処理
// ========================================

async function processTimeout(expected) {

    if (
        !state ||
        !room.gameRef ||
        !sameTimedPhase(state, expected) ||
        !isTimeExpired(state)
    ) return;

    const timeoutUid =
        state.phase === "mine"
            ? state.mineUid
            : state.moveUid;

    const isMyTimeout =
        timeoutUid === uid;

    // 操作側の端末を優先する
    // 相手側は2秒後に予備処理を行う

    if (
        !isMyTimeout &&
        serverNow() < expected.deadline + 2000
    ) return;

    const currentGameRef = room.gameRef;

    const mines =
        isMyTimeout && state.phase === "mine"
            ? selectedMines.map(m => ({ ...m }))
            : [];

    const seed =
        Math.floor(Math.random() * 4294967296);

    await runTransaction(

        currentGameRef,

        s => {

            if (
                !s ||
                s.departedUid ||
                !sameTimedPhase(s, expected)
            ) return;

            if (
                s.mineUid !== uid &&
                s.moveUid !== uid
            ) return;

            let randomState = seed;

            const random = () => {

                randomState = (
                    Math.imul(
                        1664525,
                        randomState
                    ) + 1013904223
                ) >>> 0;

                return randomState / 4294967296;
            };

            return handleTimeout(

                s,

                expected,

                mines,

                random
            );
        },

        { applyLocally: false }
    );
}


// ========================================
// TIMEOUT警告
// ========================================

const timeoutWarning =
    document.createElement("div");

timeoutWarning.id = "timeoutWarning";

timeoutWarning.hidden = true;

timeoutWarning.setAttribute(
    "role",
    "status"
);

timeoutWarning.style.cssText = `
    position: fixed;
    top: 24px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 9999;

    width: min(420px, calc(100vw - 32px));
    box-sizing: border-box;

    padding: 18px 22px;

    background: #29191e;
    border: 1px solid #a64b53;
    border-left: 4px solid #ed646b;
    border-radius: 10px;

    color: #f0e4df;
    text-align: left;

    box-shadow: 0 10px 35px #0008;

    pointer-events: none;
`;

function updateTimeoutWarningLanguage() {

    timeoutWarning.innerHTML = `
        <div style="
            color: #f0787e;
            font-size: 12px;
            font-weight: bold;
            letter-spacing: 3px;
            margin-bottom: 8px;
        ">
            TIMEOUT
        </div>

        <div style="
            font-size: 16px;
            font-weight: bold;
            margin-bottom: 8px;
        ">
            ${tr(
                "制限時間を超過しました",
                "Time limit exceeded"
            )}
        </div>

        <div style="
            font-size: 12px;
            line-height: 1.8;
            color: #d5c5c5;
        ">
            ${tr(
                "今回は自動操作でターンを進行します。",
                "Your turn will be completed automatically."
            )}
            <br>
            ${tr(
                "次の時間切れで敗北となります。",
                "You will lose the match if you time out again."
            )}
        </div>
    `;
}

updateTimeoutWarningLanguage();

document.body.appendChild(timeoutWarning);

function hideTimeoutWarning() {

    clearTimeout(warningTimer);

    timeoutWarning.hidden = true;
}

function checkTimeoutWarning() {

    if (
        !state ||
        state.departedUid ||
        state.phase === "over"
    ) {

        hideTimeoutWarning();

        return;
    }

    if (
        state.lastTimeoutUid !== uid ||
        state.lastTimeoutCount !== 1 ||
        !state.lastTimeoutAt
    ) return;

    const warningKey = [

        room.id,

        state.match,

        state.lastTimeoutUid,

        state.lastTimeoutAt

    ].join(":");

    if (lastWarningKey === warningKey) return;

    lastWarningKey = warningKey;

    const elapsed =
        serverNow() - state.lastTimeoutAt;

    if (elapsed > 3000) return;

    clearTimeout(warningTimer);

    updateTimeoutWarningLanguage();

    timeoutWarning.hidden = false;

    warningTimer = setTimeout(

        hideTimeoutWarning,

        3000
    );
}


// ========================================
// Firebase接続
// ========================================

updateStaticLanguage();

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

    setLobbyStatus("connected");

    $("create").disabled = false;

    $("join").disabled = false;

    $("playOnline").disabled = false;

} catch (error) {

    lobbyStatus = "";

    $("lobbyMessage").textContent =
        error.message;

    $("titleMessage").textContent =
        error.message;
}


// ========================================
// オンライン対戦
// ========================================

$("playOnline").onclick = () => {

    if (!matchmaking || busy) return;

    $("titleMessage").textContent = "";

    matchmaking.start();
};

async function startOnlineRoom(assignment) {

    await room.startOnline(assignment);

    document.body.classList.remove(
        "title-active"
    );

    startRoom();
}


// ========================================
// フレンドルーム作成
// ========================================

$("create").onclick = async () => {

    if (busy) return;

    busy = true;

    try {

        await room.createFriend();

        startRoom();

    } catch (error) {

        lobbyStatus = "";

        $("lobbyMessage").textContent =
            error.message;

    } finally {

        busy = false;
    }
};


// ========================================
// フレンドルーム参加
// ========================================

$("join").onclick = async () => {

    if (busy) return;

    const id = $("roomInput").value.trim();

    if (!/^\d{6}$/.test(id)) {

        setLobbyStatus("invalidRoom");

        return;
    }

    busy = true;

    setLobbyStatus("joining");

    try {

        await room.joinFriend(id);

        startRoom();

    } catch (error) {

        console.error("Join error:", error);

        lobbyStatus = "";

        $("lobbyMessage").textContent =
            error.message;

    } finally {

        busy = false;
    }
};


// ========================================
// 対戦開始
// ========================================

function startRoom() {

    resetExitGuard();

    boardComment.clear();

    $("lobby").hidden = true;

    $("game").hidden = false;

    exitDialog.reset();

    resultDialog.reset();

    updateStaticLanguage();

    $("roomInfo").hidden =
        room.mode === "online";

    $("roomInfo").textContent =
        room.mode === "friends"
            ? "ROOM : " + room.id
            : "";

    lastWarningKey = "";

    hideTimeoutWarning();

    room.watch();

    timer.start();
}


// ========================================
// ルーム情報表示
// ========================================

function updateRoomInfo() {

    if (!state) return;

    const showRoomNumber =
        room.mode === "friends" &&
        state.phase === "waiting" &&
        !state.departedUid;

    $("roomInfo").hidden =
        !showRoomNumber;

    $("roomInfo").textContent =
        showRoomNumber
            ? "ROOM : " + room.id
            : "";
}


// ========================================
// プレイヤー判定
// ========================================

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


// ========================================
// 第1ラウンド結果表示
// ========================================

const resultPanel =
    document.createElement("div");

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

    if (
        value === undefined ||
        value === null
    ) {

        return tr(
            "未挑戦",
            "Not played"
        );
    }

    if (value === 9) return "GOAL";

    return value + " / 9";
}

function showResults() {

    if (
        !state ||
        state.phase !== "roundEnd" ||
        state.departedUid
    ) {

        resultPanel.hidden = true;

        return;
    }

    resultPanel.hidden = false;

    resultPanel.innerHTML = "";

    const results = state.results || {};

    const heading =
        document.createElement("h3");

    heading.style.cssText = `
        color: #edc15f;
        margin: 0 0 15px;
        letter-spacing: 2px;
    `;

    heading.textContent =
        "ROUND RESULT";

    resultPanel.appendChild(heading);

    const scores =
        document.createElement("div");

    scores.style.cssText = `
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 10px;
    `;

    const players = [

        {
            uid: uid,

            name: getPlayerProfile(uid).name,

            value: results[uid],

            color: "#edc15f"
        },

        {
            uid: opponentUid(),

            name: getPlayerProfile(
                opponentUid()
            ).name,

            value: results[opponentUid()],

            color: "#8ed6ff"
        }
    ];

    for (const player of players) {

        const box =
            document.createElement("div");

        box.style.cssText = `
            background: #11151d;
            padding: 15px 8px;
            border-radius: 6px;
        `;

        const name =
            document.createElement("div");

        name.textContent = player.name;

        const score =
            document.createElement("div");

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


// ========================================
// 勝敗ダイアログとの同期
// ========================================

function syncDialogs() {

    if (!state) return;

    if (state.phase === "over") {

        resultPanel.hidden = true;

        $("message").textContent = "";

        $("rematchMessage").textContent = "";

        if (
            exitDialog.isConfirmOpen ||
            exitDialog.isVictoryOpen
        ) {

            exitDialog.reset();
        }

        if (state.departedUid === uid) {

            resultDialog.close();

            return;
        }

        hideTimeoutWarning();

        resultDialog.syncState({

            state,

            uid,

            roomId: room.id,

            mode: room.mode,

            me: getPlayerProfile(uid),

            opponent: getPlayerProfile(
                opponentUid()
            ),

            exitLocked: isExitLocked(state)
        });

        return;
    }

    resultDialog.syncState({ state });

    exitDialog.syncState(

        state,

        uid,

        room.id
    );
}


// ========================================
// 役割表示
// ========================================

function updateRoleText() {

    if (!state) return;

    $("role").textContent =
        isMineSide()
            ? tr(
                "あなたは地雷側",
                "You are the Mine Layer"
            )
            : tr(
                "あなたは移動側",
                "You are the Mover"
            );
}


// ========================================
// 盤面描画
// ========================================

function renderBoard() {

    if (!state) return;

    const board = $("board");

    board.innerHTML = "";

    const mines = state.mines || [];

    const expired = isTimeExpired(state);

    updateRoleText();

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

            const cell =
                document.createElement("div");

            cell.className = "cell";

            const column =
                String.fromCharCode(65 + x);

            cell.title =
                column +
                (
                    y === 0
                        ? "S"
                        : y === 9
                            ? "G"
                            : y
                );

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

                    cell.classList.add(
                        "explosion"
                    );
                }
            }

            if (
                x === state.playerX &&
                y === state.playerY
            ) {

                cell.classList.add("player");

                cell.textContent = "●";

                if (
                    actualMine &&
                    revealMines
                ) {

                    cell.textContent = "💥";

                    if (isExitLocked(state)) {

                        cell.classList.add(
                            "explosion"
                        );
                    }
                }
            }

            if (
                isMoveSide() &&
                state.phase === "move" &&
                !state.departedUid &&
                !expired &&
                canMove(state, x, y)
            ) {

                cell.classList.add("movable");
            }

            cell.onclick =
                () => clickCell(x, y);

            board.appendChild(cell);
        }
    }

    // ====================================
    // 操作ボタン
    // ====================================

    $("confirm").hidden =
        !isMineSide() ||
        state.phase !== "mine" ||
        Boolean(state.departedUid);

    $("confirm").disabled =
        busy ||
        selectedMines.length !== 2 ||
        expired;

    $("end").hidden =
        !isMoveSide() ||
        state.phase !== "move" ||
        Boolean(state.departedUid);

    $("end").disabled =
        busy ||
        !canEndMove(state) ||
        expired;

    // 最終結果の操作は
    // 勝敗ダイアログに統一する

    $("restart").hidden = true;

    $("nextMatch").hidden =
        room.mode !== "online" ||
        !state.departedUid ||
        state.phase === "over";

    const exitLocked =
        isExitLocked(state);

    $("restart").disabled = true;

    $("leave").disabled =
        exitLocked ||
        exitGuardActive();

    $("nextMatch").disabled =
        exitLocked;

    // ====================================
    // 相手の退出
    // ====================================

    if (state.departedUid) {

        $("phase").textContent = tr(

            "対戦終了",

            "Match Ended"
        );

        $("status").textContent = "";

        if (state.phase === "over") {

            return;
        }

        $("message").textContent =
            state.departedUid === uid
                ? tr(
                    "退出しました",
                    "You left the match."
                )
                : tr(
                    "相手が退出しました",
                    "Your opponent left the match."
                );

        return;
    }

    // ====================================
    // 状態表示
    // ====================================

    if (state.phase === "waiting") {

        $("phase").textContent = tr(

            "友達の参加待ち",

            "Waiting for a friend"
        );

        $("status").textContent = tr(

            "ルーム番号を友達に教えてください",

            "Share the room code with your friend."
        );

    } else if (state.phase === "mine") {

        $("phase").textContent =
            isMineSide()
                ? tr(
                    "地雷を2個設置してください",
                    "Place 2 mines"
                )
                : tr(
                    "相手が地雷を設置中...",
                    "Opponent is placing mines..."
                );

        $("status").textContent =
            isMineSide()
                ? selectedMines.length + " / 2"
                : tr(
                    "待機中",
                    "Waiting..."
                );

    } else if (state.phase === "move") {

        $("phase").textContent =
            isMoveSide()
                ? tr(
                    "あなたの移動ターン",
                    "Your movement turn"
                )
                : tr(
                    "相手が移動中...",
                    "Opponent is moving..."
                );

        // スタミナは最大5のまま表示する

        $("status").textContent =
            tr(
                "スタミナ：",
                "Stamina: "
            ) +
            state.stamina;

    } else if (state.phase === "explosion") {

        $("phase").textContent = tr(

            "💥 地雷爆発！",

            "💥 Mine exploded!"
        );

        $("status").textContent = "";

    } else if (state.phase === "roundEnd") {

        $("phase").textContent =
            "ROUND 1 COMPLETE";

        $("status").textContent = tr(

            "まもなく役割を交代します...",

            "Switching roles shortly..."
        );

        $("message").textContent =
            state.roundWinner === uid
                ? tr(
                    "ラウンド勝利！",
                    "Round won!"
                )
                : tr(
                    "ラウンド終了",
                    "Round complete"
                );

        showResults();

    } else if (state.phase === "over") {

        $("phase").textContent =
            exitLocked
                ? tr(
                    "💥 地雷爆発！",
                    "💥 Mine exploded!"
                )
                : "MATCH COMPLETE";

        $("status").textContent =
            exitLocked
                ? tr(
                    "爆発演出中...",
                    "Explosion in progress..."
                )
                : "";

        $("message").textContent = "";

        $("rematchMessage").textContent = "";

        resultPanel.hidden = true;
    }
}


// ========================================
// Firebase更新
// ========================================

async function changeGame(update) {

    if (busy || !room.gameRef) return false;

    busy = true;

    $("confirm").disabled = true;

    $("end").disabled = true;

    try {

        const result = await runTransaction(

            room.gameRef,

            s => {

                if (!s || s.departedUid) return;

                return update(s);
            },

            { applyLocally: false }
        );

        return result.committed;

    } catch (error) {

        $("message").textContent =
            error.message;

        if (resultDialog.isOpen) {

            resultDialog.setMessage(
                error.message
            );
        }

        return false;

    } finally {

        busy = false;

        if (state) {

            $("confirm").disabled =
                !isMineSide() ||
                state.phase !== "mine" ||
                selectedMines.length !== 2 ||
                Boolean(state.departedUid) ||
                isTimeExpired(state);

            $("end").disabled =
                !isMoveSide() ||
                state.phase !== "move" ||
                !canEndMove(state) ||
                Boolean(state.departedUid) ||
                isTimeExpired(state);
        }
    }
}


// ========================================
// ダイアログ表示中の操作制限
// ========================================

function isDialogOpen() {

    return (

        exitDialog.isConfirmOpen ||

        exitDialog.isVictoryOpen ||

        resultDialog.isOpen
    );
}


// ========================================
// マスクリック
// ========================================

function clickCell(x, y) {

    if (
        !state ||
        busy ||
        state.departedUid ||
        isTimeExpired(state) ||
        isDialogOpen()
    ) return;

    if (
        state.phase === "mine" &&
        isMineSide()
    ) {

        const wasSelected =
            selectedMines.some(

                m => m.x === x && m.y === y
            );

        selectedMines = toggleMine(

            state,

            selectedMines,

            x,

            y
        );

        const isSelected =
            selectedMines.some(

                m => m.x === x && m.y === y
            );

        render();

        // 地雷設置コメントは自分の端末だけに表示

        if (!wasSelected && isSelected) {

            boardComment.showMine(x, y);

        } else if (wasSelected && !isSelected) {

            boardComment.showMineRemoved(x, y);
        }

    } else if (
        state.phase === "move" &&
        isMoveSide()
    ) {

        const expected =
            currentTurn(state);

        changeGame(s => {

            return movePlayer(

                s,

                uid,

                x,

                y,

                expected
            );
        });
    }
}


// ========================================
// 地雷設置完了
// ========================================

$("confirm").onclick = () => {

    if (
        !state ||
        busy ||
        !isMineSide() ||
        state.phase !== "mine" ||
        state.departedUid ||
        selectedMines.length !== 2 ||
        isTimeExpired(state) ||
        isDialogOpen()
    ) return;

    guardExit();

    $("confirm").disabled = true;

    const mines = selectedMines.map(

        m => ({ ...m })
    );

    const expected =
        currentTurn(state);

    changeGame(s => {

        return confirmMines(

            s,

            uid,

            mines,

            expected
        );
    });
};


// ========================================
// 手動ターン終了
// ========================================

$("end").onclick = () => {

    if (
        !state ||
        busy ||
        !isMoveSide() ||
        state.phase !== "move" ||
        state.departedUid ||
        !canEndMove(state) ||
        isTimeExpired(state) ||
        isDialogOpen()
    ) return;

    guardExit();

    $("end").disabled = true;

    const expected =
        currentTurn(state);

    changeGame(s => {

        return endMove(

            s,

            uid,

            expected
        );
    });
};


// ========================================
// 自動フェーズ進行
// ========================================

function handlePhaseTimer() {

    clearTimeout(phaseTimer);

    if (!state || state.departedUid) return;

    if (state.phase === "over") {

        if (state.phaseUntil > serverNow()) {

            phaseTimer = setTimeout(() => {

                if (
                    state &&
                    state.phase === "over"
                ) {

                    // 爆発演出終了後に勝敗画面を表示

                    render();

                    if (isExitLocked(state)) {

                        handlePhaseTimer();
                    }
                }

            }, state.phaseUntil - serverNow() + 50);
        }

        return;
    }

    if (
        state.phase !== "explosion" &&
        state.phase !== "roundEnd"
    ) return;

    const expected =
        currentTurn(state);

    const currentGameRef =
        room.gameRef;

    if (!currentGameRef) return;

    const delay = Math.max(

        0,

        (state.phaseUntil || serverNow()) -
        serverNow()

    ) + 50;

    phaseTimer = setTimeout(async () => {

        if (
            !state ||
            room.gameRef !== currentGameRef
        ) return;

        try {

            await runTransaction(

                currentGameRef,

                s => {

                    return advancePhase(

                        s,

                        expected
                    );
                },

                { applyLocally: false }
            );

        } catch (error) {

            $("message").textContent =
                error.message;

        } finally {

            if (
                state &&
                room.gameRef === currentGameRef &&
                !state.departedUid &&
                state.match === expected.match &&
                state.round === expected.round &&
                state.turn === expected.turn &&
                state.phase === expected.phase
            ) {

                clearTimeout(phaseTimer);

                phaseTimer = setTimeout(

                    handlePhaseTimer,

                    500
                );
            }
        }

    }, delay);
}


// ========================================
// 再戦投票（10秒制限）
// ========================================

async function requestRematch() {

    if (
        busy ||
        !state ||
        state.phase !== "over" ||
        state.departedUid ||
        isExitLocked(state) ||
        exitDialog.isConfirmOpen ||
        exitDialog.isVictoryOpen
    ) return false;

    if (!canRematch(state)) {

        if (resultDialog.isOpen) {

            resultDialog.setMessage(

                tr(
                    "再戦の受付時間が終了しました。",
                    "The rematch request has expired."
                )
            );
        }

        return false;
    }

    const myVote =
        isMineSide()
            ? state.mineVote
            : state.moveVote;

    if (myVote) return false;

    const expectedMatch = state.match;

    return await changeGame(s => {

        // Firebase更新時にも期限を確認

        if (!canRematch(s)) return;

        return voteRematch(

            s,

            uid,

            expectedMatch,

            room.mode
        );
    });
}

$("restart").onclick = () => {

    if (isDialogOpen()) return;

    requestRematch();
};


// ========================================
// ルーム情報リセット
// ========================================

function resetRoom() {

    resetExitGuard();

    boardComment.clear();

    timer.stop();

    exitDialog.reset();

    resultDialog.reset();

    hideTimeoutWarning();

    lastWarningKey = "";

    chat.reset();

    stopProfileListeners();

    room.reset();

    clearTimeout(phaseTimer);

    state = null;

    selectedMines = [];

    $("message").textContent = "";

    $("rematchMessage").textContent = "";

    $("roomInfo").textContent = "";

    $("roomInfo").hidden = true;

    $("leave").disabled = false;

    $("restart").disabled = false;

    $("nextMatch").disabled = false;

    resultPanel.hidden = true;

    $("game").hidden = true;

    $("lobby").hidden = false;

    $("titleScreen").hidden = false;

    $("matchmakingScreen").hidden = true;

    $("tutorialScreen").hidden = true;

    document.body.classList.add(
        "title-active"
    );

    if (uid) {

        setLobbyStatus("connected");
    }

    updateStaticLanguage();

    if (
        window.MineGameUI &&
        window.MineProfile
    ) {

        MineGameUI.renderProfiles(

            MineProfile.get(),

            {
                name: tr(
                    "参加待ち...",
                    "WAITING..."
                ),

                skin: "pawn"
            }
        );

        MineGameUI.renderStamina(
            MAX_STAMINA
        );
    }
}


// ========================================
// マッチ終了
// ========================================

async function finishMatch() {

    if (
        busy ||
        chat.busy ||
        !state ||
        state.phase !== "over" ||
        isExitLocked(state)
    ) return false;

    busy = true;

    const expectedMatch =
        state.match;

    try {

        const success =
            await room.notifyDeparture(

                expectedMatch,

                false
            );

        if (!success) {

            throw new Error(

                tr(
                    "対戦状態が変わりました。",
                    "The match state has changed."
                )
            );
        }

        resetRoom();

        return true;

    } catch (error) {

        $("message").textContent =
            error.message;

        if (resultDialog.isOpen) {

            resultDialog.setMessage(
                error.message
            );
        }

        return false;

    } finally {

        busy = false;
    }
}


// ========================================
// 次の相手と対戦
// ========================================

async function startNextMatch() {

    if (
        busy ||
        chat.busy ||
        !state ||
        !matchmaking ||
        room.mode !== "online" ||
        isExitLocked(state) ||
        exitDialog.isConfirmOpen ||
        exitDialog.isVictoryOpen
    ) return false;

    if (
        state.phase !== "over" &&
        !state.departedUid
    ) return false;

    busy = true;

    const previousOpponent =
        opponentUid();

    const expectedMatch =
        state.match;

    try {

        const success =
            await room.notifyDeparture(

                expectedMatch,

                false
            );

        if (!success) {

            throw new Error(

                tr(
                    "対戦状態が変わりました。",
                    "The match state has changed."
                )
            );
        }

        resetRoom();

        matchmaking.start({

            excludeOpponent: previousOpponent
        });

        return true;

    } catch (error) {

        $("message").textContent =
            error.message;

        if (resultDialog.isOpen) {

            resultDialog.setMessage(
                error.message
            );
        }

        return false;

    } finally {

        busy = false;
    }
}

$("nextMatch").onclick = () => {

    if (isDialogOpen()) return;

    startNextMatch();
};


// ========================================
// 退出
// ========================================

$("leave").onclick = async () => {

    if (
        exitGuardActive() ||
        busy ||
        chat.busy ||
        !state ||
        isExitLocked(state) ||
        isDialogOpen()
    ) return;

    if (state.phase === "over") {

        await finishMatch();

        return;
    }

    const expectedMatch =
        state.match;

    const expectedRoomId =
        room.id;

    const expectedGameRef =
        room.gameRef;

    const inProgress =
        state.phase !== "over" &&
        state.phase !== "waiting" &&
        !state.departedUid;

    // 試合途中の場合のみ退出確認

    if (inProgress) {

        const confirmed =
            await exitDialog.confirmExit();

        if (!confirmed) return;
    }

    // 確認中に状態が変わっていないか確認

    if (
        !state ||
        busy ||
        chat.busy ||
        exitGuardActive() ||
        room.id !== expectedRoomId ||
        room.gameRef !== expectedGameRef ||
        state.match !== expectedMatch ||
        isExitLocked(state) ||
        exitDialog.isVictoryOpen ||
        resultDialog.isOpen
    ) return;

    const stillInProgress =
        state.phase !== "over" &&
        state.phase !== "waiting" &&
        !state.departedUid;

    if (stillInProgress && !inProgress) {

        return;
    }

    busy = true;

    try {

        const success =
            await room.notifyDeparture(

                expectedMatch,

                stillInProgress
            );

        if (!success) {

            $("message").textContent = tr(

                "現在は退出できません",

                "You cannot leave the match right now."
            );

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


// ========================================
// 新UI描画
// ========================================

function updateModernUI() {

    if (
        !state ||
        !window.MineGameUI ||
        !window.MineProfile
    ) return;

    const me =
        getPlayerProfile(uid);

    const opponent =
        getPlayerProfile(
            opponentUid()
        );

    const runner =
        getPlayerProfile(
            state.moveUid
        );

    MineGameUI.render({

        me,

        opponent,

        runnerSkin: runner.skin,

        stamina: state.stamina,

        phase: state.phase,

        departed:
            Boolean(state.departedUid)
    });

    const resultArea =
        document.querySelector(".result-area");

    if (
        resultArea &&
        resultPanel.parentElement !== resultArea
    ) {

        resultArea.prepend(resultPanel);
    }

    updateRoleText();
}


// ========================================
// 描画処理の統合
// ========================================

function render() {

    if (!state) return;

    updateStaticLanguage();

    renderBoard();

    watchMatchProfiles();

    updateModernUI();

    updateRoomInfo();

    // 盤面再描画後にコメントを復元

    boardComment.render();

    // プロフィール描画後にタイマーを更新

    timer.render();

    // チャット操作状態の同期

    chat.updateSendButtons();

    // 勝敗・退出ダイアログを同期

    syncDialogs();
}


// ========================================
// プロフィール変更イベント
// ========================================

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


// ========================================
// 言語変更イベント
// ========================================

function updateGameLanguage() {

    updateStaticLanguage();

    updateLobbyStatus();

    updateTimeoutWarningLanguage();

    boardComment.clear();

    chat.updateLanguage();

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

            MineProfile.get(),

            {
                name: tr(
                    "参加待ち...",
                    "WAITING..."
                ),

                skin: "pawn"
            }
        );
    }
}

window.addEventListener(

    "mine-language-change",

    updateGameLanguage
);


// ========================================
// 初期言語を反映
// ========================================

updateGameLanguage();


// ========================================
// Firebase接続後の初回保存
// ========================================

if (uid && window.MineProfile) {

    saveMyProfile();
}
