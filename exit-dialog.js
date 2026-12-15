
/* =========================
   退出ダイアログ管理
========================= */

export function createExitDialog({
    getLanguage = () =>
        window.MineLanguage?.get?.() ??
        (
            document.documentElement.lang === "ja"
                ? "ja"
                : "en"
        )
} = {}) {

    let pendingResolve = null;

    let lastVictoryKey = "";


    /* =========================
       共通言語管理
    ========================= */

    function tr(ja, en) {

        return getLanguage() === "ja"
            ? ja
            : en;
    }


    /* =========================
       退出確認画面
    ========================= */

    const confirmDialog =
        document.createElement("dialog");

    confirmDialog.id = "exitConfirmDialog";

    confirmDialog.className = "exit-dialog";

    confirmDialog.setAttribute(
        "aria-labelledby",
        "exitConfirmTitle"
    );

    confirmDialog.setAttribute(
        "aria-describedby",
        "exitConfirmDescription"
    );

    confirmDialog.innerHTML = `

        <h2
            id="exitConfirmTitle"
            class="exit-dialog-title"
        >
            ${tr(
                "対戦から退出しますか？",
                "Leave the match?"
            )}
        </h2>

        <p
            id="exitConfirmDescription"
            class="exit-dialog-description"
        >
            ${tr(
                "途中退出は敗北として扱われます。",
                "Leaving the match early will count as a defeat."
            )}
        </p>

        <div class="exit-dialog-actions">

            <button
                type="button"
                class="
                    exit-dialog-button
                    exit-dialog-cancel
                "
                autofocus
            >
                ${tr(
                    "対戦に戻る",
                    "Return to Match"
                )}
            </button>

            <button
                type="button"
                class="
                    exit-dialog-button
                    exit-dialog-confirm
                "
            >
                ${tr(
                    "退出する",
                    "Leave Match"
                )}
            </button>

        </div>

    `;

    document.body.appendChild(
        confirmDialog
    );


    /* =========================
       相手の途中退出・勝利通知
    ========================= */

    const victoryDialog =
        document.createElement("dialog");

    victoryDialog.id = "exitVictoryDialog";

    victoryDialog.className =
        "exit-dialog exit-dialog-victory";

    victoryDialog.setAttribute(
        "aria-labelledby",
        "exitVictoryTitle"
    );

    victoryDialog.setAttribute(
        "aria-describedby",
        "exitVictoryDescription"
    );

    victoryDialog.innerHTML = `

        <h2
            id="exitVictoryTitle"
            class="exit-dialog-title"
        >
            ${tr(
                "相手が退出しました",
                "Opponent Left"
            )}
        </h2>

        <p
            id="exitVictoryDescription"
            class="exit-dialog-description"
        >
            ${tr(
                "相手の途中退出により、あなたの勝利です。",
                "You won because your opponent left the match."
            )}
        </p>

        <div class="exit-dialog-actions">

            <button
                type="button"
                class="
                    exit-dialog-button
                    exit-dialog-finish
                "
                autofocus
            >
                ${tr(
                    "マッチ終了",
                    "Finish Match"
                )}
            </button>

        </div>

    `;

    document.body.appendChild(
        victoryDialog
    );


    /* =========================
       ボタン取得
    ========================= */

    const cancelButton =
        confirmDialog.querySelector(
            ".exit-dialog-cancel"
        );

    const confirmButton =
        confirmDialog.querySelector(
            ".exit-dialog-confirm"
        );

    const finishButton =
        victoryDialog.querySelector(
            ".exit-dialog-finish"
        );


    /* =========================
       テキスト要素取得
    ========================= */

    const confirmTitle =
        confirmDialog.querySelector(
            "#exitConfirmTitle"
        );

    const confirmDescription =
        confirmDialog.querySelector(
            "#exitConfirmDescription"
        );

    const victoryTitle =
        victoryDialog.querySelector(
            "#exitVictoryTitle"
        );

    const victoryDescription =
        victoryDialog.querySelector(
            "#exitVictoryDescription"
        );


    /* =========================
       言語更新
    ========================= */

    function updateLanguage() {

        confirmTitle.textContent = tr(

            "対戦から退出しますか？",

            "Leave the match?"
        );

        confirmDescription.textContent = tr(

            "途中退出は敗北として扱われます。",

            "Leaving the match early will count as a defeat."
        );

        cancelButton.textContent = tr(

            "対戦に戻る",

            "Return to Match"
        );

        confirmButton.textContent = tr(

            "退出する",

            "Leave Match"
        );

        victoryTitle.textContent = tr(

            "相手が退出しました",

            "Opponent Left"
        );

        victoryDescription.textContent = tr(

            "相手の途中退出により、あなたの勝利です。",

            "You won because your opponent left the match."
        );

        finishButton.textContent = tr(

            "マッチ終了",

            "Finish Match"
        );
    }


    /* =========================
       退出確認を終了
    ========================= */

    function resolveConfirm(result) {

        const resolve = pendingResolve;

        pendingResolve = null;

        if (confirmDialog.open) {

            confirmDialog.close();
        }

        if (resolve) {

            resolve(result);
        }
    }


    /* =========================
       退出確認を表示
    ========================= */

    function confirmExit() {

        if (
            confirmDialog.open ||
            victoryDialog.open ||
            pendingResolve
        ) {

            return Promise.resolve(false);
        }

        updateLanguage();

        return new Promise(resolve => {

            pendingResolve = resolve;

            try {

                confirmDialog.showModal();

                cancelButton.focus();

            } catch (error) {

                pendingResolve = null;

                console.error(
                    "Exit dialog error:",
                    error
                );

                resolve(false);
            }
        });
    }


    /* =========================
       対戦に戻る
    ========================= */

    cancelButton.addEventListener(
        "click",
        () => {

            resolveConfirm(false);
        }
    );


    /* =========================
       退出する
    ========================= */

    confirmButton.addEventListener(
        "click",
        () => {

            resolveConfirm(true);
        }
    );


    /* =========================
       ESCキーでキャンセル
    ========================= */

    confirmDialog.addEventListener(
        "cancel",
        event => {

            event.preventDefault();

            resolveConfirm(false);
        }
    );


    /* =========================
       外部から閉じられた場合
    ========================= */

    confirmDialog.addEventListener(
        "close",
        () => {

            if (
                !confirmDialog.open &&
                pendingResolve
            ) {

                const resolve =
                    pendingResolve;

                pendingResolve = null;

                resolve(false);
            }
        }
    );


    /* =========================
       退出確認を強制終了
    ========================= */

    function closeConfirm() {

        resolveConfirm(false);
    }


    /* =========================
       勝利通知を表示
    ========================= */

    function showOpponentLeft(key) {

        if (!key) return false;

        const victoryKey = String(key);

        // 同じ試合で繰り返し表示しない

        if (
            lastVictoryKey === victoryKey ||
            victoryDialog.open
        ) {

            return false;
        }

        // 退出確認中に相手が退出した場合
        // 確認画面を先に閉じる

        closeConfirm();

        updateLanguage();

        try {

            victoryDialog.showModal();

            lastVictoryKey = victoryKey;

            finishButton.focus();

            return true;

        } catch (error) {

            console.error(
                "Victory dialog error:",
                error
            );

            return false;
        }
    }


    /* =========================
       勝利通知を閉じる
    ========================= */

    function closeVictory() {

        if (victoryDialog.open) {

            victoryDialog.close();
        }
    }


    /* =========================
       マッチ終了
    ========================= */

    finishButton.addEventListener(
        "click",
        () => {

            closeVictory();
        }
    );


    /* =========================
       勝利通知のESC操作
    ========================= */

    victoryDialog.addEventListener(
        "cancel",
        event => {

            event.preventDefault();

            closeVictory();
        }
    );


    /* =========================
       ゲーム状態との同期
    ========================= */

    function syncState(state, uid, roomId) {

        if (!state || !uid) {

            closeConfirm();

            closeVictory();

            return;
        }

        const matchEnded =
            state.phase === "over" ||
            state.phase === "waiting" ||
            Boolean(state.departedUid);

        // 確認画面を開いている間に
        // 試合が終了した場合は自動で閉じる

        if (matchEnded) {

            closeConfirm();
        }

        const opponentForfeited =

            Boolean(state.departedUid) &&

            Boolean(state.forfeitedUid) &&

            state.departedUid !== uid &&

            state.forfeitedUid ===
                state.departedUid &&

            state.winner === uid &&

            state.phase === "over";

        // 相手の途中退出で勝利した場合のみ
        // 勝利通知を表示する

        if (opponentForfeited) {

            const key = [

                roomId,

                state.match,

                state.forfeitedUid

            ].join(":");

            showOpponentLeft(key);

        } else {

            closeVictory();
        }
    }


    /* =========================
       ルーム退出・初期化
    ========================= */

    function reset() {

        closeConfirm();

        closeVictory();

        lastVictoryKey = "";

        updateLanguage();
    }


    /* =========================
       言語変更イベント
    ========================= */

    window.addEventListener(

        "mine-language-change",

        updateLanguage
    );


    /* =========================
       初期言語を反映
    ========================= */

    updateLanguage();


    /* =========================
       外部公開
    ========================= */

    return {

        confirmExit,

        closeConfirm,

        showOpponentLeft,

        closeVictory,

        syncState,

        reset,

        updateLanguage,

        get isConfirmOpen() {

            return confirmDialog.open;
        },

        get isVictoryOpen() {

            return victoryDialog.open;
        }
    };
}
