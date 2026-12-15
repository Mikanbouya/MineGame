
import {
    db,
    ref,
    set,
    get,
    onValue,
    runTransaction
} from "./firebase.js?v=1";

import {
    startTimedPhase
} from "./game.js?v=2";

export function createRoomManager({
    getUid,
    initialState,
    isExitLocked,
    onState,
    onError,
    getLanguage = () =>
        window.MineLanguage?.get?.()
        ?? (
            document.documentElement.lang === "ja"
                ? "ja"
                : "en"
        )
}) {

    let roomId = null;
    let gameRef = null;
    let unsubscribe = null;
    let mode = "friends";


    // ========================================
    // 共通言語管理
    // ========================================

    function tr(ja, en) {

        return getLanguage() === "ja"
            ? ja
            : en;
    }


    // ========================================
    // ルーム接続
    // ========================================

    async function connectRoom(id, roomMode) {

        const uid = getUid();

        if (!uid) {

            throw new Error(
                tr(
                    "Firebase未接続",
                    "Not connected to Firebase."
                )
            );
        }

        roomId = id;
        mode = roomMode;

        await set(
            ref(db, `rooms/${roomId}/members/${uid}`),
            true
        );

        gameRef = ref(
            db,
            `rooms/${roomId}/game`
        );
    }


    // ========================================
    // オンライン対戦
    // ========================================

    async function startOnline(assignment) {

        const uid = getUid();

        if (
            assignment.mineUid !== uid &&
            assignment.moveUid !== uid
        ) {

            throw new Error(
                tr(
                    "無効な対戦情報です",
                    "Invalid match."
                )
            );
        }

        await connectRoom(
            assignment.roomId,
            "online"
        );

        const result = await runTransaction(
            gameRef,
            current => {

                if (current) {

                    if (
                        current.mineUid !== assignment.mineUid ||
                        current.moveUid !== assignment.moveUid
                    ) return;

                    // 既に作成済みなら
                    // タイマーをリセットしない

                    return current;
                }

                // 初期状態でタイマー開始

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

            throw new Error(
                tr(
                    "ルーム作成失敗",
                    "Failed to create room."
                )
            );
        }

        return roomId;
    }


    // ========================================
    // フレンドルーム作成
    // ========================================

    async function createFriend() {

        const uid = getUid();

        const id = String(
            Math.floor(
                100000 + Math.random() * 900000
            )
        );

        await connectRoom(id, "friends");

        const result = await runTransaction(
            gameRef,
            current => {

                if (current !== null) return;

                // 相手が参加するまでは
                // タイマーを開始しない

                return initialState(uid);
            },
            { applyLocally: false }
        );

        if (!result.committed) {

            throw new Error(
                tr(
                    "ルーム番号が重複しました。再作成してください。",
                    "This room code is already in use. Please create a new room."
                )
            );
        }

        return roomId;
    }


    // ========================================
    // フレンドルーム参加
    // ========================================

    async function joinFriend(id) {

        const uid = getUid();

        id = String(id).trim();

        if (!/^\d{6}$/.test(id)) {

            throw new Error(
                tr(
                    "6桁の番号を入力してください",
                    "Enter a 6-digit room code."
                )
            );
        }

        let stopInitialSync = null;

        try {

            await connectRoom(id, "friends");

            // 初期データを同期してから参加

            const snapshot = await new Promise(
                (resolve, reject) => {

                    stopInitialSync = onValue(
                        gameRef,
                        resolve,
                        reject
                    );
                }
            );

            if (!snapshot.exists()) {

                throw new Error(
                    tr(
                        "ルームが存在しません",
                        "Room not found."
                    )
                );
            }

            const initial = snapshot.val();

            // タイマー未対応の古いルームを拒否

            if (
                initial.safeY === undefined ||
                initial.deadline === undefined
            ) {

                throw new Error(
                    tr(
                        "古いルームです。新しいルームを作成してください。",
                        "This room is outdated. Please create a new room."
                    )
                );
            }

            const result = await runTransaction(
                gameRef,
                s => {

                    if (!s) return;
                    if (s.departedUid) return;

                    if (
                        s.safeY === undefined ||
                        s.deadline === undefined
                    ) return;

                    // 既に参加している場合は
                    // タイマーをリセットしない

                    if (
                        s.mineUid === uid ||
                        s.moveUid === uid
                    ) return s;

                    if (s.moveUid) return;

                    if (s.phase !== "waiting") return;

                    s.moveUid = uid;

                    // 相手が参加した瞬間に
                    // 地雷設置の制限時間を開始

                    return startTimedPhase(
                        s,
                        "mine"
                    );
                },
                { applyLocally: false }
            );

            if (!result.committed) {

                const latest = await get(gameRef);
                const s = latest.val();

                console.log(
                    "参加失敗時の状態:",
                    s
                );

                if (!s) {

                    throw new Error(
                        tr(
                            "ルームが存在しません",
                            "Room not found."
                        )
                    );
                }

                if (s.departedUid) {

                    throw new Error(
                        tr(
                            "作成者が退出済みです",
                            "The room host has already left."
                        )
                    );
                }

                if (
                    s.safeY === undefined ||
                    s.deadline === undefined
                ) {

                    throw new Error(
                        tr(
                            "古いルームです。新しいルームを作成してください。",
                            "This room is outdated. Please create a new room."
                        )
                    );
                }

                if (s.moveUid) {

                    throw new Error(
                        tr(
                            "ルームが満員です",
                            "The room is full."
                        )
                    );
                }

                throw new Error(
                    tr(
                        "ルームの同期に失敗しました",
                        "Failed to synchronize the room."
                    )
                );
            }

            return roomId;

        } finally {

            if (stopInitialSync) {

                stopInitialSync();
            }
        }
    }


    // ========================================
    // ルーム監視解除
    // ========================================

    function stopWatching() {

        if (unsubscribe) {

            unsubscribe();
            unsubscribe = null;
        }
    }


    // ========================================
    // ルーム監視開始
    // ========================================

    function watch() {

        stopWatching();

        if (!gameRef) return;

        unsubscribe = onValue(
            gameRef,
            snapshot => {

                const next = snapshot.val();

                if (!next) return;

                onState?.(next);
            },
            error => {

                onError?.(error.message);
            }
        );
    }


    // ========================================
    // 退出通知
    // ========================================

    async function notifyDeparture(
        expectedMatch,
        allowForfeit = false
    ) {

        const uid = getUid();

        if (!gameRef || !uid) return false;

        const result = await runTransaction(
            gameRef,
            s => {

                if (!s) return;

                if (
                    s.mineUid !== uid &&
                    s.moveUid !== uid
                ) return;

                if (
                    s.match !== expectedMatch
                ) return;

                if (s.departedUid) return s;

                if (isExitLocked(s)) return;

                const inProgress =
                    s.phase !== "over" &&
                    s.phase !== "waiting";

                if (
                    inProgress &&
                    !allowForfeit
                ) return;

                s.departedUid = uid;

                // 退出時はタイマー停止

                s.deadline = 0;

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

                    s.defeatReason = "forfeit";

                    s.mineVote = "";
                    s.moveVote = "";
                }

                return s;
            },
            { applyLocally: false }
        );

        return result.committed;
    }


    // ========================================
    // ルーム情報リセット
    // ========================================

    function reset() {

        stopWatching();

        roomId = null;
        gameRef = null;
        mode = "friends";
    }


    // ========================================
    // 外部公開
    // ========================================

    return {

        startOnline,
        createFriend,
        joinFriend,
        watch,
        stopWatching,
        notifyDeparture,
        reset,

        get id() {

            return roomId;
        },

        get gameRef() {

            return gameRef;
        },

        get mode() {

            return mode;
        }
    };
}
