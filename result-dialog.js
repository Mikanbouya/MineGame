
import {
    canRematch,
    remainingRematchTime
} from "./game.js?v=4";


// ========================================
// 勝敗結果ダイアログ
// ========================================

export function createResultDialog({
    onFinish,
    onRematch,
    onNextMatch
} = {}) {

    let lastResultKey = "";
    let currentResultKey = "";
    let processing = false;
    let generation = 0;

    let rematchTimer = null;
    let currentState = null;
    let currentUid = "";
    let currentMode = "friends";
    let rematchExpired = false;


    // ====================================
    // ダイアログ生成
    // ====================================

    const dialog =
        document.createElement("dialog");

    dialog.id = "matchResultDialog";

    dialog.className = "result-dialog";

    dialog.setAttribute(
        "aria-labelledby",
        "resultDialogTitle"
    );

    dialog.setAttribute(
        "aria-describedby",
        "resultDialogReason"
    );

    dialog.innerHTML = `

        <div class="result-dialog-header">

            <div class="result-dialog-label">
                MATCH COMPLETE
            </div>

            <h2
                id="resultDialogTitle"
                class="result-dialog-title"
            >
                VICTORY
            </h2>

        </div>

        <div class="result-dialog-body">

            <h3
                id="resultDialogSubtitle"
                class="result-dialog-subtitle"
            ></h3>

            <p
                id="resultDialogReason"
                class="result-dialog-reason"
            ></p>

            <div class="result-dialog-scores">

                <div
                    id="resultMyPlayer"
                    class="result-dialog-player"
                >

                    <div class="result-dialog-player-label">
                        YOU
                    </div>

                    <div
                        id="resultMyName"
                        class="result-dialog-player-name"
                    ></div>

                    <div
                        id="resultMyScore"
                        class="result-dialog-score"
                    ></div>

                    <div
                        id="resultMyOutcome"
                        class="result-dialog-outcome"
                    ></div>

                </div>

                <div
                    id="resultEnemyPlayer"
                    class="result-dialog-player"
                >

                    <div class="result-dialog-player-label">
                        OPPONENT
                    </div>

                    <div
                        id="resultEnemyName"
                        class="result-dialog-player-name"
                    ></div>

                    <div
                        id="resultEnemyScore"
                        class="result-dialog-score"
                    ></div>

                    <div
                        id="resultEnemyOutcome"
                        class="result-dialog-outcome"
                    ></div>

                </div>

            </div>

            <div class="result-dialog-actions">

                <button
                    id="resultRematch"
                    type="button"
                    class="result-dialog-button"
                >
                    再戦
                </button>

                <button
                    id="resultNextMatch"
                    type="button"
                    class="result-dialog-button"
                >
                    次の対戦
                </button>

                <button
                    id="resultFinish"
                    type="button"
                    class="
                        result-dialog-button
                        result-dialog-finish
                    "
                    autofocus
                >
                    マッチ終了
                </button>

            </div>

            <div
                id="resultDialogMessage"
                class="result-dialog-message"
                role="status"
                hidden
            ></div>

        </div>

    `;

    document.body.appendChild(dialog);


    // ====================================
    // 要素取得
    // ====================================

    const $ = id =>
        dialog.querySelector("#" + id);

    const title =
        $("resultDialogTitle");

    const subtitle =
        $("resultDialogSubtitle");

    const reason =
        $("resultDialogReason");

    const rematchButton =
        $("resultRematch");

    const nextMatchButton =
        $("resultNextMatch");

    const finishButton =
        $("resultFinish");

    const message =
        $("resultDialogMessage");


    // ====================================
    // スコア表示
    // ====================================

    function formatScore(value) {

        if (
            value === undefined ||
            value === null
        ) {

            return "未挑戦";
        }

        if (value === 9) {

            return "GOAL";
        }

        return value + " / 9";
    }


    // ====================================
    // 勝敗判定
    // ====================================

    function getOutcome(state, playerUid) {

        if (!state.winner) {

            return "draw";
        }

        return state.winner === playerUid
            ? "win"
            : "lose";
    }


    // ====================================
    // 勝敗理由
    // ====================================

    function getReason(state, uid) {

        const outcome =
            getOutcome(state, uid);


        // 途中退出

        if (
            state.forfeitedUid ||
            state.defeatReason === "forfeit"
        ) {

            return outcome === "win"
                ? "相手の途中退出により、あなたの勝利です。"
                : "途中退出により敗北しました。";
        }


        // 時間切れ

        if (state.defeatReason === "timeout") {

            return outcome === "win"
                ? "相手が2回時間切れになりました。"
                : "2回の時間切れにより敗北しました。";
        }


        // 通常決着

        if (outcome === "win") {

            return "相手より遠くまで到達しました。";
        }

        if (outcome === "lose") {

            return "相手の到達距離があなたを上回りました。";
        }

        return "両者の到達距離が同じでした。";
    }


    // ====================================
    // プレイヤー情報表示
    // ====================================

    function renderPlayer({
        prefix,
        playerUid,
        profile,
        state
    }) {

        const outcome =
            getOutcome(state, playerUid);

        const results =
            state.results || {};

        $(prefix + "Player").dataset.outcome =
            outcome;

        $(prefix + "Name").textContent =
            profile?.name || "PLAYER";

        $(prefix + "Score").textContent =
            formatScore(results[playerUid]);

        $(prefix + "Outcome").textContent =
            outcome.toUpperCase();
    }


    // ====================================
    // メッセージ表示
    // ====================================

    function setMessage(text = "") {

        message.textContent = text;

        message.hidden = !text;
    }


    // ====================================
    // 再戦投票状態
    // ====================================

    function getVotes(state, uid) {

        if (!state) {

            return {
                myVote: "",
                enemyVote: ""
            };
        }

        const isMineSide =
            state.mineUid === uid;

        return {

            myVote: isMineSide
                ? state.mineVote
                : state.moveVote,

            enemyVote: isMineSide
                ? state.moveVote
                : state.mineVote
        };
    }


    // ====================================
    // 再戦タイマー停止
    // ====================================

    function stopRematchTimer() {

        if (rematchTimer !== null) {

            clearInterval(rematchTimer);

            rematchTimer = null;
        }
    }


    // ====================================
    // 再戦ボタン非表示
    // ====================================

    function hideRematchButton() {

        rematchButton.hidden = true;

        rematchButton.disabled = true;

        // CSSによる表示の上書きを防止

        rematchButton.style.display =
            "none";
    }


    // ====================================
    // 再戦ボタン表示
    // ====================================

    function showRematchButton() {

        rematchButton.hidden = false;

        rematchButton.style.removeProperty(
            "display"
        );
    }


    // ====================================
    // 再戦カウントダウン更新
    // ====================================

    function updateRematchCountdown() {

        const state = currentState;

        if (
            !state ||
            state.phase !== "over" ||
            state.departedUid ||
            typeof onRematch !== "function"
        ) {

            hideRematchButton();

            stopRematchTimer();

            return;
        }

        const remaining =
            remainingRematchTime(state);

        const seconds =
            Math.ceil(remaining / 1000);


        // 受付終了

        if (
            remaining <= 0 ||
            !canRematch(state)
        ) {

            hideRematchButton();

            stopRematchTimer();

            if (
                remaining <= 0 &&
                !rematchExpired
            ) {

                rematchExpired = true;

                if (
                    Number(state.rematchDeadline) > 0
                ) {

                    setMessage(
                        "再戦の受付時間が終了しました。"
                    );
                }
            }

            return;
        }


        // 再戦受付中

        const { myVote } =
            getVotes(state, currentUid);

        showRematchButton();

        rematchButton.dataset.voted =
            String(Boolean(myVote));

        rematchButton.disabled =
            processing ||
            Boolean(myVote);


        // 投票済みでも残り時間を表示

        rematchButton.textContent =
            myVote
                ? `再戦待機中 (${seconds})`
                : `再戦 (${seconds})`;


        // 残り3秒で強調表示

        if (seconds <= 3) {

            rematchButton.style.borderColor =
                "#e76565";

            rematchButton.style.color =
                "#ff8b8b";

        } else {

            rematchButton.style.removeProperty(
                "border-color"
            );

            rematchButton.style.removeProperty(
                "color"
            );
        }
    }


    // ====================================
    // 再戦タイマー開始
    // ====================================

    function startRematchTimer() {

        stopRematchTimer();

        updateRematchCountdown();

        if (
            !currentState ||
            !dialog.open ||
            rematchButton.hidden ||
            !canRematch(currentState)
        ) {

            return;
        }

        rematchTimer = setInterval(
            () => {

                if (!dialog.open) {

                    stopRematchTimer();

                    return;
                }

                updateRematchCountdown();
            },
            100
        );
    }


    // ====================================
    // ボタンの操作状態
    // ====================================

    function setProcessing(value) {

        processing = value;

        finishButton.disabled = value;

        nextMatchButton.disabled = value;

        rematchButton.disabled =
            value ||
            rematchButton.hidden ||
            rematchButton.dataset.voted === "true" ||
            !canRematch(currentState);
    }


    // ====================================
    // 再戦状態の同期
    // ====================================

    function updateActions(state, uid, mode) {

        currentState = state;

        currentUid = uid;

        currentMode = mode;

        const departed =
            Boolean(state.departedUid);

        const {
            myVote,
            enemyVote
        } = getVotes(state, uid);


        // オンライン対戦のみ次の対戦を表示
        // 途中退出時はマッチ終了だけ表示

        nextMatchButton.hidden =
            mode !== "online" ||
            departed ||
            typeof onNextMatch !== "function";

        nextMatchButton.disabled =
            processing;

        finishButton.disabled =
            processing;

        rematchButton.dataset.voted =
            String(Boolean(myVote));


        // 相手が退出した場合

        if (departed) {

            hideRematchButton();

            stopRematchTimer();

            setMessage(
                state.forfeitedUid
                    ? ""
                    : "相手が退出しました。"
            );

            return;
        }


        // 再戦受付時間終了

        if (
            remainingRematchTime(state) <= 0
        ) {

            hideRematchButton();

            stopRematchTimer();

            rematchExpired = true;

            setMessage(
                Number(state.rematchDeadline) > 0
                    ? "再戦の受付時間が終了しました。"
                    : ""
            );

            return;
        }


        // 再戦投票状態の表示

        if (myVote) {

            setMessage(
                "相手の再戦選択を待っています..."
            );

        } else if (enemyVote) {

            setMessage(
                "相手が再戦を希望しています。"
            );

        } else {

            setMessage("");
        }

        updateRematchCountdown();

        if (
            dialog.open &&
            rematchTimer === null &&
            !rematchButton.hidden
        ) {

            startRematchTimer();
        }
    }


    // ====================================
    // 結果画面を表示
    // ====================================

    function show({
        state,
        uid,
        roomId,
        mode = "friends",
        me,
        opponent,
        exitLocked = false
    }) {

        if (
            !state ||
            !uid ||
            !roomId ||
            state.phase !== "over" ||
            exitLocked
        ) {

            return false;
        }

        const opponentUid =
            state.mineUid === uid
                ? state.moveUid
                : state.mineUid;

        if (!opponentUid) {

            return false;
        }

        const key = [
            roomId,
            state.match
        ].join(":");


        // 表示中は情報だけ更新する

        if (
            dialog.open &&
            currentResultKey === key
        ) {

            renderPlayer({
                prefix: "resultMy",
                playerUid: uid,
                profile: me,
                state
            });

            renderPlayer({
                prefix: "resultEnemy",
                playerUid: opponentUid,
                profile: opponent,
                state
            });

            reason.textContent =
                getReason(state, uid);

            updateActions(
                state,
                uid,
                mode
            );

            return true;
        }


        // 同じ試合で演出を繰り返さない

        if (lastResultKey === key) {

            return false;
        }

        if (dialog.open) {

            close();
        }


        // 新しい結果画面の初期化

        stopRematchTimer();

        rematchExpired = false;

        currentState = state;

        currentUid = uid;

        currentMode = mode;

        rematchButton.style.removeProperty(
            "border-color"
        );

        rematchButton.style.removeProperty(
            "color"
        );

        const outcome =
            getOutcome(state, uid);

        dialog.dataset.result =
            outcome;


        // 勝利

        if (outcome === "win") {

            title.textContent =
                "VICTORY";

            subtitle.textContent =
                "あなたの勝利";


        // 敗北

        } else if (outcome === "lose") {

            title.textContent =
                "DEFEAT";

            subtitle.textContent =
                "あなたの敗北";


        // 引き分け

        } else {

            title.textContent =
                "DRAW";

            subtitle.textContent =
                "引き分け";
        }

        reason.textContent =
            getReason(state, uid);

        renderPlayer({
            prefix: "resultMy",
            playerUid: uid,
            profile: me,
            state
        });

        renderPlayer({
            prefix: "resultEnemy",
            playerUid: opponentUid,
            profile: opponent,
            state
        });

        updateActions(
            state,
            uid,
            mode
        );

        try {

            dialog.showModal();

            currentResultKey = key;

            lastResultKey = key;

            finishButton.focus();


            // 勝敗画面表示後に
            // 再戦カウントダウンを開始

            startRematchTimer();

            return true;

        } catch (error) {

            stopRematchTimer();

            currentState = null;

            currentUid = "";

            currentMode = "friends";

            console.error(
                "Result dialog error:",
                error
            );

            return false;
        }
    }


    // ====================================
    // 結果画面を閉じる
    // ====================================

    function close() {

        generation++;

        stopRematchTimer();

        currentResultKey = "";

        currentState = null;

        currentUid = "";

        currentMode = "friends";

        rematchExpired = false;

        if (dialog.open) {

            dialog.close();
        }

        rematchButton.dataset.voted =
            "false";

        rematchButton.textContent =
            "再戦";

        rematchButton.style.removeProperty(
            "border-color"
        );

        rematchButton.style.removeProperty(
            "color"
        );

        hideRematchButton();

        setProcessing(false);

        setMessage("");
    }


    // ====================================
    // ボタン処理
    // ====================================

    async function executeAction(
        action,
        closeOnSuccess
    ) {

        if (
            processing ||
            !dialog.open ||
            typeof action !== "function"
        ) {

            return;
        }

        const currentGeneration =
            generation;

        setProcessing(true);

        try {

            const success =
                await action();


            // 処理中にルームが変わった場合

            if (
                generation !== currentGeneration
            ) {

                return;
            }

            if (success === false) {

                if (
                    action === onRematch &&
                    !canRematch(currentState)
                ) {

                    updateRematchCountdown();

                    if (
                        currentState?.departedUid
                    ) {

                        setMessage(
                            "相手が退出しました。"
                        );

                    } else {

                        setMessage(
                            "再戦の受付時間が終了しました。"
                        );
                    }

                } else {

                    setMessage(
                        "処理できませんでした。もう一度お試しください。"
                    );
                }

                return;
            }

            if (closeOnSuccess) {

                close();
            }

        } catch (error) {

            if (
                generation === currentGeneration
            ) {

                setMessage(
                    error?.message ||
                    "通信エラーが発生しました。"
                );
            }

        } finally {

            if (
                generation === currentGeneration
            ) {

                setProcessing(false);

                updateRematchCountdown();
            }
        }
    }


    // ====================================
    // マッチ終了
    // ====================================

    finishButton.addEventListener(
        "click",
        () => {

            executeAction(
                onFinish,
                true
            );
        }
    );


    // ====================================
    // 再戦
    // ====================================

    rematchButton.addEventListener(
        "click",
        () => {

            if (
                processing ||
                rematchButton.hidden ||
                rematchButton.disabled ||
                rematchButton.dataset.voted === "true"
            ) {

                return;
            }


            // クリック時にも期限を確認

            if (!canRematch(currentState)) {

                updateRematchCountdown();

                return;
            }

            executeAction(
                onRematch,
                false
            );
        }
    );


    // ====================================
    // 次の対戦
    // ====================================

    nextMatchButton.addEventListener(
        "click",
        () => {

            executeAction(
                onNextMatch,
                true
            );
        }
    );


    // ====================================
    // ESCキーによる閉鎖を禁止
    // ====================================

    dialog.addEventListener(
        "cancel",
        event => {

            event.preventDefault();
        }
    );


    // ====================================
    // タブ復帰時の時間同期
    // ====================================

    document.addEventListener(
        "visibilitychange",
        () => {

            if (
                !document.hidden &&
                dialog.open
            ) {

                updateRematchCountdown();

                if (
                    rematchTimer === null &&
                    !rematchButton.hidden
                ) {

                    startRematchTimer();
                }
            }
        }
    );


    // ====================================
    // ゲーム状態との同期
    // ====================================

    function syncState(options = {}) {

        const { state } = options;

        if (
            !state ||
            state.phase !== "over"
        ) {

            if (dialog.open) {

                close();

            } else {

                stopRematchTimer();

                currentState = null;
            }

            return;
        }

        show(options);
    }


    // ====================================
    // 初期化
    // ====================================

    function reset() {

        close();

        lastResultKey = "";
    }


    // ====================================
    // 外部公開
    // ====================================

    return {

        show,

        close,

        reset,

        syncState,

        setMessage,

        get isOpen() {

            return dialog.open;
        }
    };
}
