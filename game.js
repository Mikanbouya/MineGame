export const MAX_STAMINA = 5;

// 初期状態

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

// 退出制限

export function isExitLocked(s) {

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

// 同一ターン判定

export function sameTurn(s, expected) {

    return (
        s &&
        !s.departedUid &&
        s.match === expected.match &&
        s.round === expected.round &&
        s.turn === expected.turn
    );
}

// 現在のターン情報

export function currentTurn(s) {

    return {
        match: s.match,
        round: s.round,
        turn: s.turn
    };
}

// 移動可能判定

export function canMove(s, x, y) {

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

// 地雷設置可能判定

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

// 地雷選択

export function toggleMine(s, selected, x, y) {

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

// ラウンド終了

export function finishRound(s, winner) {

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

export function finishTurn(s) {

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

// プレイヤー移動

export function movePlayer(
    s,
    uid,
    x,
    y,
    expected
) {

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
}

// 地雷設置完了

export function confirmMines(
    s,
    uid,
    mines,
    expected
) {

    if (
        !sameTurn(s, expected) ||
        s.mineUid !== uid ||
        s.phase !== "mine"
    ) return;

    if (
        !Array.isArray(mines) ||
        mines.length !== 2
    ) return;

    const invalid = mines.some(
        m => !canPlaceMine(s, m.x, m.y)
    );

    if (invalid) return;

    if (
        mines[0].x === mines[1].x &&
        mines[0].y === mines[1].y
    ) return;

    s.mines = mines.map(
        m => ({
            x: m.x,
            y: m.y
        })
    );

    s.phase = "move";
    s.stamina = MAX_STAMINA;
    s.moved = false;

    return s;
}

// 手動ターン終了

export function endMove(
    s,
    uid,
    expected
) {

    if (
        !sameTurn(s, expected) ||
        s.moveUid !== uid ||
        s.phase !== "move" ||
        !s.moved
    ) return;

    return finishTurn(s);
}

// 自動フェーズ進行

export function advancePhase(s, expected) {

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
}

// 再戦投票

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
            s.mode || mode
        );
    }

    return s;
}