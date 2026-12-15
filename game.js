
import {
    serverNow,
    createDeadline,
    isTimeExpired
} from "./timer.js?v=2";

export const MAX_STAMINA = 5;
export const MAX_TIMEOUTS = 2;
export const REMATCH_TIME = 10000;


// ========================================
// 初期状態
// ========================================

export function initialState(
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

        turnStartX: 3,
        turnStartY: 0,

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

        rematchDeadline: 0,

        departedUid: "",
        forfeitedUid: "",

        phaseUntil: 0,

        deadline: moveUid
            ? createDeadline()
            : 0,

        timeouts: {},

        lastTimeoutUid: "",
        lastTimeoutAt: 0,
        lastTimeoutCount: 0,

        defeatReason: ""
    };
}


// ========================================
// タイマー開始
// ========================================

export function startTimedPhase(s, phase) {

    s.phase = phase;
    s.phaseUntil = 0;
    s.deadline = createDeadline();

    s.rematchDeadline = 0;

    return s;
}


// ========================================
// 退出制限
// ========================================

export function isExitLocked(s) {

    if (!s || s.departedUid) return false;

    if (
        s.phase === "explosion" ||
        s.phase === "roundEnd"
    ) return true;

    if (
        s.phase === "over" &&
        s.phaseUntil > serverNow()
    ) return true;

    return false;
}


// ========================================
// 再戦受付開始
// ========================================

function startRematchWindow(s) {

    if (
        !s ||
        s.phase !== "over" ||
        s.departedUid ||
        !s.mineUid ||
        !s.moveUid
    ) {

        if (s) {
            s.rematchDeadline = 0;
        }

        return s;
    }

    // 爆発演出終了後から10秒間

    const startAt = Math.max(
        serverNow(),
        Number(s.phaseUntil) || 0
    );

    s.rematchDeadline =
        startAt + REMATCH_TIME;

    return s;
}


// ========================================
// 再戦残り時間
// ========================================

export function remainingRematchTime(s) {

    if (
        !s ||
        s.phase !== "over" ||
        s.departedUid ||
        !s.mineUid ||
        !s.moveUid
    ) return 0;

    const deadline =
        Number(s.rematchDeadline);

    if (
        !Number.isFinite(deadline) ||
        deadline <= 0
    ) return 0;

    const now = serverNow();

    const startAt =
        deadline - REMATCH_TIME;

    return Math.max(
        0,
        deadline - Math.max(now, startAt)
    );
}


// ========================================
// 再戦可能判定
// ========================================

export function canRematch(s) {

    if (
        !s ||
        s.phase !== "over" ||
        s.departedUid ||
        !s.mineUid ||
        !s.moveUid ||
        isExitLocked(s)
    ) return false;

    const deadline =
        Number(s.rematchDeadline);

    if (
        !Number.isFinite(deadline) ||
        deadline <= 0
    ) return false;

    const now = serverNow();

    const startAt =
        deadline - REMATCH_TIME;

    return (
        now >= startAt &&
        now < deadline
    );
}


// ========================================
// 同一ターン判定
// ========================================

export function sameTurn(s, expected) {

    return Boolean(
        s &&
        expected &&
        !s.departedUid &&
        s.match === expected.match &&
        s.round === expected.round &&
        s.turn === expected.turn
    );
}


// ========================================
// 現在のターン情報
// ========================================

export function currentTurn(s) {

    return {
        match: s.match,
        round: s.round,
        turn: s.turn,
        phase: s.phase,
        deadline: s.deadline || 0
    };
}


// ========================================
// 同一フェーズ判定
// ========================================

export function sameTimedPhase(s, expected) {

    return Boolean(
        sameTurn(s, expected) &&
        s.phase === expected.phase &&
        s.deadline === expected.deadline &&
        s.deadline > 0
    );
}


// ========================================
// 手動操作可能判定
// ========================================

function canOperate(s, expected) {

    return (
        sameTimedPhase(s, expected) &&
        !isTimeExpired(s)
    );
}


// ========================================
// ターン開始位置判定
// ========================================

function hasTurnStart(s) {

    return (
        Number.isInteger(s.turnStartX) &&
        Number.isInteger(s.turnStartY)
    );
}

function isTurnStart(s, x, y) {

    if (!hasTurnStart(s)) return false;

    return (
        x === s.turnStartX &&
        y === s.turnStartY
    );
}


// ========================================
// 移動完了可能判定
// ========================================

export function canEndMove(s) {

    if (
        !s ||
        s.phase !== "move" ||
        s.departedUid ||
        !s.moved
    ) return false;

    // 旧バージョンの対戦データとの互換性

    if (!hasTurnStart(s)) {

        return Boolean(s.moved);
    }

    return !isTurnStart(
        s,
        s.playerX,
        s.playerY
    );
}


// ========================================
// 移動可能判定
// ========================================

export function canMove(s, x, y) {

    if (!s) return false;

    if (
        !Number.isInteger(x) ||
        !Number.isInteger(y)
    ) return false;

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

    if (s.stamina < cost) return false;

    const remaining = s.stamina - cost;

    // スタミナを使い切って
    // 開始位置に戻ることは禁止

    if (
        remaining === 0 &&
        isTurnStart(s, x, y)
    ) return false;

    return true;
}


// ========================================
// 地雷設置可能判定
// ========================================

export function canPlaceMine(s, x, y) {

    if (
        !Number.isInteger(x) ||
        !Number.isInteger(y)
    ) return false;

    if (
        x < 0 ||
        x > 7 ||
        y < 1 ||
        y > 8
    ) return false;

    if (
        x === s.playerX &&
        y === s.playerY
    ) return false;

    return true;
}


// ========================================
// 地雷選択
// ========================================

export function toggleMine(s, selected, x, y) {

    if (
        !s ||
        s.phase !== "mine" ||
        s.departedUid ||
        !s.deadline ||
        isTimeExpired(s)
    ) {

        return selected;
    }

    if (!canPlaceMine(s, x, y)) {

        return selected;
    }

    const index = selected.findIndex(
        m => m.x === x && m.y === y
    );

    if (index !== -1) {

        return selected.filter(
            (_, i) => i !== index
        );
    }

    if (selected.length >= 2) {

        return selected;
    }

    return [
        ...selected,
        { x, y }
    ];
}


// ========================================
// ラウンド終了
// ========================================

export function finishRound(s, winner) {

    s.results ||= {};

    s.results[s.moveUid] =
        s.playerY === 9
            ? 9
            : s.safeY ?? 0;

    s.roundWinner = winner;

    s.mineVote = "";
    s.moveVote = "";

    s.deadline = 0;
    s.rematchDeadline = 0;

    if (s.round === 1) {

        s.phase = "roundEnd";
        s.phaseUntil = serverNow() + 3000;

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
                ? serverNow() + 3000
                : 0;

        // 最終結果が確定したら
        // 再戦受付期限を設定する

        startRematchWindow(s);
    }

    return s;
}


// ========================================
// ターン終了
// ========================================

export function finishTurn(s) {

    // 開始位置のまま終了することは禁止

    if (!canEndMove(s)) return;

    s.deadline = 0;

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
    s.phaseUntil = serverNow() + 1500;

    return s;
}


// ========================================
// 内部移動処理
// ========================================

function applyMove(s, x, y) {

    const cost =
        y !== s.playerY ? 2 : 1;

    s.stamina -= cost;

    s.playerX = x;
    s.playerY = y;

    // 開始位置に戻った場合は
    // 移動完了できない状態に戻す

    s.moved = !isTurnStart(s, x, y);

    if (y === 9) {

        s.safeY = 9;

        return finishRound(s, s.moveUid);
    }

    if (s.stamina === 0) {

        return finishTurn(s);
    }

    return s;
}


// ========================================
// プレイヤー移動
// ========================================

export function movePlayer(
    s,
    uid,
    x,
    y,
    expected
) {

    if (
        !canOperate(s, expected) ||
        s.phase !== "move" ||
        s.moveUid !== uid ||
        !canMove(s, x, y)
    ) return;

    return applyMove(s, x, y);
}


// ========================================
// 内部地雷確定処理
// ========================================

function applyMines(s, mines) {

    s.mines = mines.map(
        m => ({
            x: m.x,
            y: m.y
        })
    );

    s.stamina = MAX_STAMINA;
    s.moved = false;

    // 移動ターン開始時の座標を記録

    s.turnStartX = s.playerX;
    s.turnStartY = s.playerY;

    return startTimedPhase(s, "move");
}


// ========================================
// 地雷設置完了
// ========================================

export function confirmMines(
    s,
    uid,
    mines,
    expected
) {

    if (
        !canOperate(s, expected) ||
        s.mineUid !== uid ||
        s.phase !== "mine"
    ) return;

    if (
        !Array.isArray(mines) ||
        mines.length !== 2
    ) return;

    const invalid = mines.some(
        m =>
            !m ||
            !canPlaceMine(s, m.x, m.y)
    );

    if (invalid) return;

    if (
        mines[0].x === mines[1].x &&
        mines[0].y === mines[1].y
    ) return;

    return applyMines(s, mines);
}


// ========================================
// 手動ターン終了
// ========================================

export function endMove(
    s,
    uid,
    expected
) {

    if (
        !canOperate(s, expected) ||
        s.moveUid !== uid ||
        s.phase !== "move" ||
        !canEndMove(s)
    ) return;

    return finishTurn(s);
}


// ========================================
// ランダム地雷設置
// ========================================

function completeRandomMines(
    s,
    selected = [],
    random = Math.random
) {

    const mines = [];

    if (Array.isArray(selected)) {

        for (const mine of selected) {

            if (mines.length >= 2) break;

            if (
                !mine ||
                !canPlaceMine(s, mine.x, mine.y)
            ) continue;

            const duplicate = mines.some(
                m =>
                    m.x === mine.x &&
                    m.y === mine.y
            );

            if (!duplicate) {

                mines.push({
                    x: mine.x,
                    y: mine.y
                });
            }
        }
    }

    const candidates = [];

    for (let y = 1; y <= 8; y++) {

        for (let x = 0; x < 8; x++) {

            if (!canPlaceMine(s, x, y)) {
                continue;
            }

            const duplicate = mines.some(
                m =>
                    m.x === x &&
                    m.y === y
            );

            if (!duplicate) {

                candidates.push({ x, y });
            }
        }
    }

    while (
        mines.length < 2 &&
        candidates.length > 0
    ) {

        const index = Math.floor(
            random() * candidates.length
        );

        const mine = candidates.splice(
            index,
            1
        )[0];

        mines.push(mine);
    }

    return mines;
}


// ========================================
// ランダム移動
// ========================================

function getRandomMove(
    s,
    random = Math.random
) {

    const candidates = [

        {
            x: s.playerX,
            y: s.playerY + 1
        },

        {
            x: s.playerX,
            y: s.playerY - 1
        },

        {
            x: s.playerX + 1,
            y: s.playerY
        },

        {
            x: s.playerX - 1,
            y: s.playerY
        }

    ].filter(
        m =>
            canMove(s, m.x, m.y) &&
            !isTurnStart(s, m.x, m.y)
    );

    if (candidates.length === 0) {

        return null;
    }

    const index = Math.floor(
        random() * candidates.length
    );

    return candidates[index];
}


// ========================================
// 時間切れによる試合敗北
// ========================================

function finishTimeoutDefeat(s, loserUid) {

    s.results ||= {};

    s.results[s.moveUid] =
        s.safeY ?? 0;

    s.winner =
        loserUid === s.mineUid
            ? s.moveUid
            : s.mineUid;

    s.roundWinner = "";

    s.defeatReason = "timeout";

    s.phase = "over";
    s.phaseUntil = 0;

    s.deadline = 0;

    s.mines = [];

    s.mineVote = "";
    s.moveVote = "";

    // 時間切れで終了した場合も
    // 10秒間の再戦受付を開始する

    return startRematchWindow(s);
}


// ========================================
// 時間切れ処理
// ========================================

export function handleTimeout(
    s,
    expected,
    selectedMines = [],
    random = Math.random
) {

    // 同じ時間切れを二重処理しない

    if (
        !sameTimedPhase(s, expected) ||
        !isTimeExpired(s)
    ) return;

    if (
        s.phase !== "mine" &&
        s.phase !== "move"
    ) return;

    const timeoutUid =
        s.phase === "mine"
            ? s.mineUid
            : s.moveUid;

    if (!timeoutUid) return;

    s.timeouts ||= {};

    const count =
        (Number(s.timeouts[timeoutUid]) || 0) + 1;

    s.timeouts[timeoutUid] = count;

    s.lastTimeoutUid = timeoutUid;
    s.lastTimeoutAt = serverNow();
    s.lastTimeoutCount = count;


    // 2回目の時間切れで試合敗北

    if (count >= MAX_TIMEOUTS) {

        return finishTimeoutDefeat(
            s,
            timeoutUid
        );
    }


    // 地雷設置中の時間切れ

    if (s.phase === "mine") {

        const mines = completeRandomMines(
            s,
            selectedMines,
            random
        );

        return applyMines(s, mines);
    }


    // 移動中の時間切れ

    if (s.phase === "move") {

        // 開始位置以外にいれば終了

        if (canEndMove(s)) {

            return finishTurn(s);
        }

        // 一度も移動していない場合
        // または開始位置に戻っている場合
        // ランダムに1マス移動する

        const move = getRandomMove(
            s,
            random
        );

        if (!move) {

            // 異常な対戦データの場合も
            // 開始位置での終了は認めない

            return finishTimeoutDefeat(
                s,
                timeoutUid
            );
        }

        s = applyMove(
            s,
            move.x,
            move.y
        );

        // ゴールやスタミナ切れの場合は
        // 既にフェーズが進んでいる

        if (s.phase !== "move") {

            return s;
        }

        return finishTurn(s);
    }
}


// ========================================
// 自動フェーズ進行
// ========================================

export function advancePhase(s, expected) {

    if (
        !sameTurn(s, expected) ||
        s.phase !== expected.phase
    ) return;

    if (
        s.phaseUntil &&
        serverNow() < s.phaseUntil
    ) return;


    // 爆発演出終了

    if (s.phase === "explosion") {

        s.mines = [];
        s.stamina = MAX_STAMINA;
        s.moved = false;

        s.turnStartX = s.playerX;
        s.turnStartY = s.playerY;

        s.turn++;

        return startTimedPhase(
            s,
            "mine"
        );
    }


    // 役割交代

    if (s.phase === "roundEnd") {

        const oldMineUid = s.mineUid;

        s.mineUid = s.moveUid;
        s.moveUid = oldMineUid;

        s.round = 2;
        s.turn = 1;

        s.playerX = 3;
        s.playerY = 0;
        s.safeY = 0;

        s.turnStartX = 3;
        s.turnStartY = 0;

        s.stamina = MAX_STAMINA;

        s.mines = [];
        s.moved = false;

        s.roundWinner = "";

        // 時間切れ回数はリセットしない

        return startTimedPhase(
            s,
            "mine"
        );
    }
}


// ========================================
// 再戦投票
// ========================================

export function voteRematch(
    s,
    uid,
    expectedMatch,
    mode = "friends"
) {

    if (
        !s ||
        s.departedUid ||
        s.phase !== "over" ||
        s.match !== expectedMatch ||
        isExitLocked(s)
    ) return;

    // 再戦受付期限を過ぎた場合は拒否

    if (!canRematch(s)) return;

    if (s.mineUid === uid) {

        // 二重投票を防止

        if (s.mineVote) return;

        s.mineVote = "rematch";

    } else if (s.moveUid === uid) {

        // 二重投票を防止

        if (s.moveVote) return;

        s.moveVote = "rematch";

    } else {

        return;
    }

    if (s.mineVote && s.moveVote) {

        // 両者の投票が揃った時点でも
        // 再戦受付期限を確認する

        if (!canRematch(s)) return;

        // 新しい試合では
        // 時間切れ回数・再戦期限もリセット

        return initialState(
            s.mineUid,
            s.moveUid,
            s.match + 1,
            s.mode || mode
        );
    }

    return s;
}
