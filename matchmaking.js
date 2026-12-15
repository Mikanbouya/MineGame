
import {
    ref,
    runTransaction
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

export function createMatchmaking({
    db,
    uid,
    onMatched,
    getLanguage = () =>
        window.MineLanguage?.get?.()
        ?? (
            document.documentElement.lang === "ja"
                ? "ja"
                : "en"
        )
}) {

    const $ = id => document.getElementById(id);

    const queueRef = ref(db, "matchmaking");

    const LEASE_TIME = 15000;
    const ASSIGNMENT_TIME = 120000;
    const POLL_INTERVAL = 2000;
    const REMATCH_WAIT = 10000;

    let searching = false;
    let processing = false;
    let cancelling = false;

    let pollTimer = null;
    let clockTimer = null;

    let startedAt = 0;
    let lastOpponent = "";
    let searchId = "";

    // =========================
    // 共通言語管理
    // =========================

    let statusJa = "";
    let statusEn = "";

    function japanese() {

        return getLanguage() === "ja";
    }

    function tr(ja, en) {

        return japanese() ? ja : en;
    }

    function setStatus(ja, en) {

        statusJa = ja;

        statusEn = en;

        $("matchmakingStatus").textContent =
            tr(statusJa, statusEn);
    }

    function updateLanguage() {

        $("matchmakingHeading").textContent =
            tr(
                "オンライン対戦",
                "PLAY ONLINE"
            );

        $("matchmakingCancel").textContent =
            tr(
                "キャンセル",
                "CANCEL"
            );

        $("matchmakingStatus").textContent =
            tr(statusJa, statusEn);
    }

    // =========================
    // 検索時間
    // =========================

    function updateClock() {

        const seconds = Math.floor(
            (Date.now() - startedAt) / 1000
        );

        const minutes = Math.floor(seconds / 60);

        $("matchmakingTime").textContent =
            String(minutes).padStart(2, "0") +
            ":" +
            String(seconds % 60).padStart(2, "0");
    }

    function stopTimers() {

        clearInterval(clockTimer);

        clearTimeout(pollTimer);

        clockTimer = null;

        pollTimer = null;
    }

    // =========================
    // 検索画面を閉じる
    // =========================

    function closeScreen() {

        searching = false;

        stopTimers();

        $("matchmakingScreen").hidden = true;
    }

    // =========================
    // 期限切れデータの削除
    // =========================

    function cleanQueue(queue, now) {

        queue.waiting ||= {};

        queue.assignments ||= {};

        for (const [id, player] of
            Object.entries(queue.waiting)) {

            if (!player || player.expiresAt <= now) {

                delete queue.waiting[id];
            }
        }

        for (const [id, assignment] of
            Object.entries(queue.assignments)) {

            if (!assignment || assignment.expiresAt <= now) {

                delete queue.assignments[id];
            }
        }

        return queue;
    }

    // =========================
    // マッチング成立
    // =========================

    async function acceptMatch(assignment) {

        if (!searching) return;

        searching = false;

        stopTimers();

        $("matchmakingCancel").disabled = true;

        setStatus(
            "対戦相手が見つかりました！",
            "OPPONENT FOUND!"
        );

        lastOpponent =
            assignment.mineUid === uid
                ? assignment.moveUid
                : assignment.mineUid;

        try {

            await onMatched(assignment);

            await runTransaction(

                queueRef,

                queue => {

                    if (!queue) return;

                    const current =
                        queue.assignments?.[uid];

                    if (
                        current?.roomId ===
                        assignment.roomId
                    ) {

                        delete queue.assignments[uid];
                    }

                    return queue;
                },

                { applyLocally: false }

            ).catch(console.error);

            closeScreen();

        } catch (error) {

            setStatus(
                "対戦開始に失敗しました",
                "FAILED TO START MATCH"
            );

            $("matchmakingCancel").disabled = false;

            console.error(error);
        }
    }

    // =========================
    // 対戦相手の検索
    // =========================

    async function poll() {

        if (
            !searching ||
            processing ||
            cancelling
        ) return;

        processing = true;

        const now = Date.now();

        const roomId =
            "online_" + crypto.randomUUID();

        const randomRole = Math.random() < 0.5;

        const currentSearchId = searchId;

        try {

            const result = await runTransaction(

                queueRef,

                current => {

                    const queue = cleanQueue(
                        current || {},
                        now
                    );

                    const existing =
                        queue.assignments[uid];

                    if (existing) {

                        return queue;
                    }

                    queue.waiting[uid] = {

                        uid,

                        searchId: currentSearchId,

                        joinedAt:
                            queue.waiting[uid]
                                ?.joinedAt || now,

                        expiresAt:
                            now + LEASE_TIME,

                        lastOpponent
                    };

                    // 自分以外の待機プレイヤー

                    const candidates =
                        Object.values(queue.waiting)

                        .filter(player =>
                            player.uid !== uid &&
                            !queue.assignments[player.uid]
                        )

                        .sort((a, b) =>
                            a.joinedAt - b.joinedAt
                        );

                    // 直前の対戦相手以外を優先

                    const preferred =
                        candidates.filter(player =>
                            player.uid !== lastOpponent &&
                            player.lastOpponent !== uid
                        );

                    // 10秒経過後は同じ相手も許可

                    const fallback =
                        candidates.filter(player => {

                            const myWaiting =
                                queue.waiting[uid];

                            const myReady =
                                player.uid !== lastOpponent ||
                                now - myWaiting.joinedAt
                                    >= REMATCH_WAIT;

                            const enemyReady =
                                player.lastOpponent !== uid ||
                                now - player.joinedAt
                                    >= REMATCH_WAIT;

                            return myReady && enemyReady;
                        });

                    const opponent =
                        preferred[0] || fallback[0];

                    if (!opponent) {

                        return queue;
                    }

                    const mineUid = randomRole
                        ? uid
                        : opponent.uid;

                    const moveUid = randomRole
                        ? opponent.uid
                        : uid;

                    const assignment = {

                        roomId,

                        mineUid,

                        moveUid,

                        expiresAt:
                            now + ASSIGNMENT_TIME
                    };

                    queue.assignments[uid] = {

                        ...assignment,

                        searchId: currentSearchId
                    };

                    queue.assignments[opponent.uid] = {

                        ...assignment,

                        searchId: opponent.searchId
                    };

                    delete queue.waiting[uid];

                    delete queue.waiting[opponent.uid];

                    return queue;
                },

                { applyLocally: false }
            );

            const assignment =
                result.snapshot.val()
                    ?.assignments?.[uid];

            if (
                assignment &&
                assignment.searchId === currentSearchId
            ) {

                await acceptMatch(assignment);

                return;
            }

            setStatus(
                "対戦相手を検索中...",
                "SEARCHING FOR OPPONENT..."
            );

        } catch (error) {

            setStatus(
                "接続を確認中...",
                "CHECKING CONNECTION..."
            );

            console.error(error);

        } finally {

            processing = false;

            if (searching && !cancelling) {

                pollTimer = setTimeout(

                    poll,

                    POLL_INTERVAL
                );
            }
        }
    }

    // =========================
    // 検索開始
    // =========================

    async function start({
        excludeOpponent = ""
    } = {}) {

        if (searching || processing) return;

        searching = true;

        cancelling = false;

        searchId = crypto.randomUUID();

        lastOpponent = excludeOpponent;

        startedAt = Date.now();

        $("matchmakingScreen").hidden = false;

        $("matchmakingCancel").disabled = false;

        setStatus(
            "対戦相手を検索中...",
            "SEARCHING FOR OPPONENT..."
        );

        updateLanguage();

        updateClock();

        clockTimer = setInterval(

            updateClock,

            1000
        );

        try {

            await runTransaction(

                queueRef,

                current => {

                    const queue = cleanQueue(
                        current || {},
                        Date.now()
                    );

                    delete queue.waiting[uid];

                    delete queue.assignments[uid];

                    return queue;
                },

                { applyLocally: false }
            );

            if (searching && !cancelling) {

                poll();
            }

        } catch (error) {

            setStatus(
                "接続エラー",
                "CONNECTION ERROR"
            );

            console.error(error);

            if (searching && !cancelling) {

                pollTimer = setTimeout(

                    poll,

                    POLL_INTERVAL
                );
            }
        }
    }

    // =========================
    // 検索キャンセル
    // =========================

    async function cancel() {

        if (cancelling) return;

        cancelling = true;

        $("matchmakingCancel").disabled = true;

        clearTimeout(pollTimer);

        try {

            const result = await runTransaction(

                queueRef,

                queue => {

                    if (!queue) return {};

                    const assignment =
                        queue.assignments?.[uid];

                    if (
                        assignment &&
                        assignment.searchId === searchId &&
                        searching
                    ) {

                        return queue;
                    }

                    if (
                        queue.waiting?.[uid]?.searchId
                        === searchId
                    ) {

                        delete queue.waiting[uid];
                    }

                    if (
                        queue.assignments?.[uid]?.searchId
                        === searchId
                    ) {

                        delete queue.assignments[uid];
                    }

                    return queue;
                },

                { applyLocally: false }
            );

            const assignment =
                result.snapshot.val()
                    ?.assignments?.[uid];

            if (
                assignment &&
                assignment.searchId === searchId &&
                searching
            ) {

                await acceptMatch(assignment);

                return;
            }

            closeScreen();

        } catch (error) {

            setStatus(
                "キャンセルに失敗しました",
                "CANCEL FAILED"
            );

            $("matchmakingCancel").disabled = false;

            console.error(error);

        } finally {

            cancelling = false;

            if (searching && !processing) {

                clearTimeout(pollTimer);

                pollTimer = setTimeout(

                    poll,

                    POLL_INTERVAL
                );
            }
        }
    }

    // =========================
    // キャンセルボタン
    // =========================

    $("matchmakingCancel").onclick = cancel;

    // =========================
    // 言語変更イベント
    // =========================

    window.addEventListener(

        "mine-language-change",

        updateLanguage
    );

    // =========================
    // 初期言語を反映
    // =========================

    setStatus(
        "対戦相手を検索中...",
        "SEARCHING FOR OPPONENT..."
    );

    updateLanguage();

    // =========================
    // 外部公開
    // =========================

    return {

        start,

        cancel,

        updateLanguage
    };
}
