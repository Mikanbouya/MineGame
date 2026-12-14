import {
    db,
    runTransaction,
    connectFirebase
} from "./firebase.js?v=1";

import { createMatchmaking } from "./matchmaking.js?v=2";
import { createChat } from "./chat.js?v=1";
import { createProfileSync } from "./profile-sync.js?v=1";
import { createRoomManager } from "./room.js?v=1";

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
    voteRematch
} from "./game.js?v=1";

const $ = id => document.getElementById(id);

let uid;
let state;
let matchmaking;

let selectedMines = [];
let phaseTimer;
let busy = false;

// ルーム管理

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

        if (!chat.active) {

            chat.start();
        }
    },

    onError: message => {

        $("message").textContent = message;
    }
});

// プロフィール同期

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

// チャット連携

const chat = createChat({

    getUid: () => uid,

    getState: () => state,

    getRoomId: () => room.id,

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

// オンライン対戦

$("playOnline").onclick = () => {

    if (!matchmaking || busy) return;

    $("titleMessage").textContent = "";

    matchmaking.start();
};

async function startOnlineRoom(assignment) {

    await room.startOnline(assignment);

    document.body.classList.remove("title-active");

    startRoom();
}

// フレンドルーム作成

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

// フレンドルーム参加

$("join").onclick = async () => {

    if (busy) return;

    const id = $("roomInput").value.trim();

    if (!/^\d{6}$/.test(id)) {

        $("lobbyMessage").textContent =
            "6桁の番号を入力してください";

        return;
    }

    busy = true;

    $("lobbyMessage").textContent = "参加中...";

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

// 対戦開始

function startRoom() {

    $("lobby").hidden = true;
    $("game").hidden = false;

    $("roomInfo").textContent =
        room.mode === "online"
            ? "ONLINE MATCH"
            : "ROOM : " + room.id;

    room.watch();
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
        room.mode !== "online" ||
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

// Firebase更新

async function changeGame(update) {

    if (busy || !room.gameRef) return;

    busy = true;

    try {

        await runTransaction(
            room.gameRef,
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

        const expected = currentTurn(state);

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

// 地雷設置完了

$("confirm").onclick = () => {

    if (
        !state ||
        selectedMines.length !== 2
    ) return;

    const mines = selectedMines.map(
        m => ({ ...m })
    );

    const expected = currentTurn(state);

    changeGame(s => {

        return confirmMines(
            s,
            uid,
            mines,
            expected
        );
    });
};

// 手動ターン終了

$("end").onclick = () => {

    if (!state) return;

    const expected = currentTurn(state);

    changeGame(s => {

        return endMove(
            s,
            uid,
            expected
        );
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
        ...currentTurn(state),
        phase: state.phase
    };

    const currentGameRef = room.gameRef;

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
        }

    }, delay);
}

// 再戦表示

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

// 再戦投票

$("restart").onclick = () => {

    if (
        !state ||
        state.phase !== "over" ||
        state.departedUid ||
        isExitLocked(state)
    ) return;

    const expectedMatch = state.match;

    changeGame(s => {

        return voteRematch(
            s,
            uid,
            expectedMatch,
            room.mode
        );
    });
};

// ルーム情報リセット

function resetRoom() {

    chat.reset();

    stopProfileListeners();

    room.reset();

    clearTimeout(phaseTimer);

    state = null;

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

        MineGameUI.renderStamina(
            MAX_STAMINA
        );
    }
}

// 次の相手と対戦

$("nextMatch").onclick = async () => {

    if (
        busy ||
        chat.busy ||
        !state ||
        room.mode !== "online" ||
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

        const success = await room.notifyDeparture(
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

        const success = await room.notifyDeparture(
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
