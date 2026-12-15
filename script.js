
import {
    db,
    runTransaction,
    connectFirebase
} from "./firebase.js?v=1";

import { createMatchmaking } from "./matchmaking.js?v=2";
import { createChat } from "./chat.js?v=1";
import { createProfileSync } from "./profile-sync.js?v=1";
import { createRoomManager } from "./room.js?v=2";
import { createExitDialog } from "./exit-dialog.js?v=1";
import { createResultDialog } from "./result-dialog.js?v=1";

import {
    MAX_STAMINA,
    initialState,
    isExitLocked,
    currentTurn,
    canMove,
    toggleMine,
    movePlayer,
    confirmMines,
    endMove,
    advancePhase,
    voteRematch,
    handleTimeout,
    sameTimedPhase
} from "./game.js?v=2";

import {
    createTimer,
    serverNow,
    isTimeExpired
} from "./timer.js?v=1";

const $ = id => document.getElementById(id);

let uid;
let state;
let matchmaking;

let selectedMines = [];
let phaseTimer;
let warningTimer;
let busy = false;
let lastWarningKey = "";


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
        getPlayerProfile(playerUid)
});


// ========================================
// タイマー連携
// ========================================

const timer = createTimer({

    getState: () => state,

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

    // Firebase再試行時も同じ乱数列を使用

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
        制限時間を超過しました
    </div>

    <div style="
        font-size: 12px;
        line-height: 1.8;
        color: #d5c5c5;
    ">
        今回は自動操作でターンを進行します。<br>
        次の時間切れで敗北となります。
    </div>
`;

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

    timeoutWarning.hidden = false;

    warningTimer = setTimeout(
        hideTimeoutWarning,
        3000
    );
}


// ========================================
// Firebase接続
// ========================================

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

    $("lobbyMessage").textContent =
        "接続完了！";

    $("create").disabled = false;
    $("join").disabled = false;
    $("playOnline").disabled = false;

} catch (error) {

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

        $("lobbyMessage").textContent =
            "6桁の番号を入力してください";

        return;
    }

    busy = true;

    $("lobbyMessage").textContent =
        "参加中...";

    try {

        await room.joinFriend(id);

        startRoom();

    } catch (error) {

        console.error("Join error:", error);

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

    $("lobby").hidden = true;
    $("game").hidden = false;

    exitDialog.reset();
    resultDialog.reset();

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
// 結果表示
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
        return "未挑戦";
    }

    if (value === 9) return "GOAL";

    return value + " / 9";
}


function showResults() {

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
        state.phase === "over"
            ? "MATCH RESULT"
            : "ROUND RESULT";

    resultPanel.appendChild(heading);

    // 時間切れ・途中退出による決着

    if (
        state.phase === "over" &&
        (
            state.defeatReason === "timeout" ||
            state.defeatReason === "forfeit"
        )
    ) {

        const reason =
            document.createElement("div");

        reason.style.cssText = `
            color: #f0787e;
            font-size: 12px;
            letter-spacing: 1px;
            margin-bottom: 14px;
        `;

        reason.textContent =
            state.defeatReason === "timeout"
                ? "TIMEOUT — 時間切れによる決着"
                : "FORFEIT — 途中退出による決着";

        resultPanel.appendChild(reason);
    }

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

        if (state.phase === "over") {

            const outcome =
                document.createElement("div");

            const isDraw =
                !state.winner;

            const isWinner =
                state.winner === player.uid;

            outcome.textContent =
                isDraw
                    ? "DRAW"
                    : isWinner
                        ? "WIN"
                        : "LOSE";

            const outcomeColor =
                isDraw
                    ? "#c6bbc3"
                    : isWinner
                        ? "#edc15f"
                        : "#df747c";

            outcome.style.cssText = `
                color: ${outcomeColor};
                font-size: 13px;
                font-weight: bold;
                letter-spacing: 2px;
                margin-top: 10px;
            `;

            box.appendChild(outcome);
        }

        scores.appendChild(box);
    }

    resultPanel.appendChild(scores);
}


// ========================================
// 勝敗ダイアログとの同期
// ========================================

function syncDialogs() {

    if (!state) return;

    // 試合終了時は旧退出通知を使用しない

    if (state.phase === "over") {

        // 退出確認中に決着した場合も閉じる

        if (
            exitDialog.isConfirmOpen ||
            exitDialog.isVictoryOpen
        ) {
            exitDialog.reset();
        }

        // 自分から退出処理を実行中の場合は
        // 勝敗画面を開かずタイトル復帰を優先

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

    // 再戦開始時は勝敗画面を閉じる

    resultDialog.syncState({ state });

    // 通常対戦中は既存の退出確認を使用

    exitDialog.syncState(
        state,
        uid,
        room.id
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
        selectedMines.length !== 2 ||
        expired;

    $("end").hidden =
        !isMoveSide() ||
        state.phase !== "move" ||
        Boolean(state.departedUid);

    $("end").disabled =
        !state.moved || expired;

    $("restart").hidden =
        state.phase !== "over" ||
        Boolean(state.departedUid);

    $("nextMatch").hidden =
        room.mode !== "online" ||
        (
            state.phase !== "over" &&
            !state.departedUid
        );

    const myVote =
        isMineSide()
            ? state.mineVote
            : state.moveVote;

    const exitLocked =
        isExitLocked(state);

    $("restart").disabled =
        Boolean(myVote) || exitLocked;

    $("leave").disabled = exitLocked;

    $("nextMatch").disabled = exitLocked;


    // ====================================
    // 相手の退出
    // ====================================

    if (state.departedUid) {

        $("phase").textContent =
            "対戦終了";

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


    // ====================================
    // 状態表示
    // ====================================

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

        if (
            state.defeatReason === "timeout"
        ) {

            $("status").textContent =
                state.winner === uid
                    ? "相手が2回時間切れになりました"
                    : "2回の時間切れによる敗北";
        }

        showResults();

        if (!exitLocked) {

            showRematchStatus();
        }
    }
}


// ========================================
// Firebase更新
// ========================================

async function changeGame(update) {

    if (busy || !room.gameRef) return false;

    busy = true;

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

        selectedMines = toggleMine(
            state,
            selectedMines,
            x,
            y
        );

        render();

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
        selectedMines.length !== 2 ||
        isTimeExpired(state) ||
        isDialogOpen()
    ) return;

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
        isTimeExpired(state) ||
        isDialogOpen()
    ) return;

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

                    // 爆発演出終了後に再描画
                    // 勝敗ダイアログも表示する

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

            // 通信遅延などで進行できなかった
            // 場合は再試行する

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
// 再戦表示
// ========================================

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


// ========================================
// 再戦投票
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

    const myVote =
        isMineSide()
            ? state.mineVote
            : state.moveVote;

    if (myVote) return false;

    const expectedMatch = state.match;

    return await changeGame(s => {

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
                "対戦状態が変わりました。"
            );
        }

        // タイトル画面に戻る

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
                "対戦状態が変わりました。"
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
        busy ||
        chat.busy ||
        !state ||
        isExitLocked(state) ||
        isDialogOpen()
    ) return;

    // 試合終了後はそのままタイトルへ戻る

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


    // 確認中に対戦状態が変わっていないか確認

    if (
        !state ||
        busy ||
        chat.busy ||
        room.id !== expectedRoomId ||
        room.gameRef !== expectedGameRef ||
        state.match !== expectedMatch ||
        isExitLocked(state) ||
        exitDialog.isVictoryOpen ||
        resultDialog.isOpen
    ) return;


    // 確認中に試合が終了した場合は
    // 途中退出として扱わない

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

    $("role").textContent =
        isMineSide()
            ? "あなたは地雷側"
            : "あなたは移動側";
}


// ========================================
// 描画処理の統合
// ========================================

function render() {

    if (!state) return;

    renderBoard();

    watchMatchProfiles();

    updateModernUI();

    updateRoomInfo();

    // プロフィール描画後に
    // タイマーを中央へ再配置

    timer.render();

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
// Firebase接続後の初回保存
// ========================================

if (uid && window.MineProfile) {

    saveMyProfile();
}
