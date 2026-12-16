/* =========================
   exit-dialog.js v3
   降参ダイアログ管理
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

        const language =
            window.MineLanguage?.get?.()
            ?? getLanguage();

        return language === "ja"
            ? ja
            : en;
    }


    /* =========================
       降参確認画面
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
                "降参しますか？",
                "Surrender?"
            )}
        </h2>

        <p
            id="exitConfirmDescription"
            class="exit-dialog-description"
        >
            ${tr(
                "降参すると、この対戦は敗北となります。",
                "Surrendering will count as a defeat."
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
                    "降参する",
                    "Surrender"
                )}
            </button>

        </div>

    `;

    document.body.appendChild(
        confirmDialog
    );


    /* =========================
       相手の降参・勝利通知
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
                "相手が降参しました",
                "Opponent Surrendered"
            )}
        </h2>

        <p
            id="exitVictoryDescription"
            class="exit-dialog-description"
        >
            ${tr(
                "相手の降参により、あなたの勝利です。",
                "Your opponent surrendered. You win!"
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

            "降参しますか？",

            "Surrender?"
        );

        confirmDescription.textContent = tr(

            "降参すると、この対戦は敗北となります。",

            "Surrendering will count as a defeat."
        );

        cancelButton.textContent = tr(

            "対戦に戻る",

            "Return to Match"
        );

        confirmButton.textContent = tr(

            "降参する",

            "Surrender"
        );

        victoryTitle.textContent = tr(

            "相手が降参しました",

            "Opponent Surrendered"
        );

        victoryDescription.textContent = tr(

            "相手の降参により、あなたの勝利です。",

            "Your opponent surrendered. You win!"
        );

        finishButton.textContent = tr(

            "マッチ終了",

            "Finish Match"
        );
    }


    /* =========================
       降参確認を終了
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
       降参確認を表示

       既存の関数名を維持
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
                    "Surrender dialog error:",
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
       降参する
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
       降参確認を強制終了
    ========================= */

    function closeConfirm() {

        resolveConfirm(false);
    }


    /* =========================
       勝利通知を表示

       既存の関数名を維持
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

        // 降参確認中に相手が降参した場合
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


        // 降参確認を開いている間に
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


        // 相手の降参で勝利した場合のみ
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
