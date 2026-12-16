/* ========================================
   MINE MIND
   game-ui.js v3
======================================== */

(() => {

    const $ = id =>
        document.getElementById(id);

    const game = $("game");

    const gameMain =
        game.querySelector(".game-main");

    const gameLayout =
        game.querySelector(".game-layout");

    const boardLayout =
        game.querySelector(".board-layout");


    // =========================
    // 共通言語管理
    // =========================

    function getLanguage() {

        return window.MineLanguage?.get?.()
            ?? (
                document.documentElement.lang === "ja"
                    ? "ja"
                    : "en"
            );
    }

    function tr(ja, en) {

        return getLanguage() === "ja"
            ? ja
            : en;
    }


    // =========================
    // タイトルの色
    // =========================

    $("mainContent")
        .querySelector("h1")
        .innerHTML = "MINE <span>MIND</span>";


    // =========================
    // 対戦ヘッダー
    // =========================

    const header =
        document.createElement("div");

    header.className = "match-header";

    const info =
        document.createElement("div");

    info.className = "match-info";

    info.append(
        $("roomInfo"),
        $("role"),
        $("turn")
    );

    header.appendChild(info);

    const profileArea =
        document.createElement("div");

    profileArea.id = "matchProfiles";

    header.appendChild(profileArea);


    // =========================
    // スタミナ
    // =========================

    const staminaPanel =
        document.createElement("div");

    staminaPanel.id = "staminaPanel";

    staminaPanel.innerHTML = `

        <div class="stamina-header">

            <span
                id="staminaTitle"
                class="stamina-title"
            >
                ${tr("スタミナ", "STAMINA")}
            </span>

            <span id="staminaValue">
                5 / 5
            </span>

        </div>

        <div
            id="staminaBar"
            role="progressbar"
            aria-label="${tr(
                "スタミナ",
                "Stamina"
            )}"
            aria-valuemin="0"
            aria-valuemax="5"
        >
        </div>

        <div class="stamina-costs">

            <span id="staminaVerticalCost">
                ${tr(
                    "↑↓ 縦移動 -2",
                    "↑↓ Vertical -2"
                )}
            </span>

            <span id="staminaHorizontalCost">
                ${tr(
                    "←→ 横移動 -1",
                    "←→ Horizontal -1"
                )}
            </span>

        </div>

    `;

    header.appendChild(staminaPanel);

    game.prepend(header);

    for (let i = 0; i < 5; i++) {

        const segment =
            document.createElement("div");

        segment.className =
            "stamina-segment";

        $("staminaBar").appendChild(segment);
    }


    // =========================
    // スタミナ描画
    // =========================

    function renderStamina(value) {

        const valid =
            Number.isFinite(value);

        const stamina = valid
            ? Math.max(0, Math.min(5, value))
            : 0;

        $("staminaValue").textContent =
            valid
                ? `${stamina} / 5`
                : "— / 5";

        if (valid) {

            $("staminaBar").setAttribute(
                "aria-valuenow",
                stamina
            );

        } else {

            $("staminaBar").removeAttribute(
                "aria-valuenow"
            );
        }

        const segments =
            $("staminaBar").children;

        for (let i = 0; i < 5; i++) {

            segments[i].classList.toggle(
                "active",
                i < stamina
            );

            segments[i].classList.toggle(
                "medium",
                stamina > 1 && stamina <= 3
            );

            segments[i].classList.toggle(
                "low",
                stamina <= 1
            );
        }
    }


    // =========================
    // フェーズ表示
    // =========================

    const phaseArea =
        document.createElement("div");

    phaseArea.className = "phase-area";

    phaseArea.append(
        $("phase"),
        $("status")
    );

    header.after(phaseArea);


    // =========================
    // 盤面のサイズ固定
    // =========================

    const boardFit =
        document.createElement("div");

    boardFit.className = "board-fit";

    boardLayout.before(boardFit);

    boardFit.appendChild(boardLayout);


    // =========================
    // 対戦操作ボタン
    // =========================

    const buttons =
        game.querySelector(".buttons");

    const leaveButton =
        $("leave");

    if (buttons) {

        buttons.classList.add(
            "game-action-buttons"
        );

        // 地雷設置・移動完了ボタンを
        // 盤面の直下に配置する

        boardFit.after(buttons);
    }


    // =========================
    // 降参ボタン専用エリア
    // =========================

    const surrenderArea =
        document.createElement("div");

    surrenderArea.id = "surrenderArea";

    surrenderArea.className =
        "surrender-area";

    if (leaveButton) {

        surrenderArea.appendChild(
            leaveButton
        );

        gameMain.appendChild(
            surrenderArea
        );
    }


    // =========================
    // 右側のチャット・結果
    // =========================

    const sidebar =
        document.createElement("div");

    sidebar.className = "game-sidebar";

    const resultArea =
        document.createElement("div");

    resultArea.className = "result-area";

    resultArea.append(
        $("message"),
        $("rematchMessage")
    );

    sidebar.append(
        resultArea,
        $("chatPanel")
    );

    gameLayout.appendChild(sidebar);


    // =========================
    // チャット見出し
    // =========================

    const chatHeading =
        $("chatPanel").querySelector("h2");

    if (chatHeading) {

        chatHeading.id = "chatHeading";

        chatHeading.dataset.ja =
            "対戦チャット";

        chatHeading.dataset.en =
            "MATCH CHAT";
    }


    // =========================
    // プロフィール
    // =========================

    function createProfileCard(
        data,
        label,
        waiting = false
    ) {

        const profile =
            MineProfile.normalize(data);

        const card =
            document.createElement("div");

        card.className = "profile-card";

        card.dataset.waiting =
            String(waiting);

        const avatar =
            document.createElement("div");

        avatar.className = "profile-avatar";

        avatar.innerHTML =
            MineSkins.character(profile.skin);

        const details =
            document.createElement("div");

        details.className = "profile-details";

        const role =
            document.createElement("div");

        role.className = "profile-label";

        role.textContent = label;

        const name =
            document.createElement("div");

        name.className = "profile-name";

        name.textContent =
            waiting
                ? tr(
                    "参加待ち...",
                    "WAITING..."
                )
                : profile.name;

        const rating =
            document.createElement("div");

        rating.className = "profile-rating";

        rating.textContent = tr(
            "ランク未設定",
            "UNRANKED"
        );

        details.append(
            role,
            name,
            rating
        );

        card.append(
            avatar,
            details
        );

        return card;
    }


    // =========================
    // プロフィール更新
    //
    // カードを再生成せず更新することで
    // タイマーとターン強調を維持する
    // =========================

    function updateProfileCard(
        card,
        data,
        label,
        waiting = false
    ) {

        const profile =
            MineProfile.normalize(data);

        card.dataset.waiting =
            String(waiting);

        const avatar =
            card.querySelector(
                ".profile-avatar"
            );

        const role =
            card.querySelector(
                ".profile-label"
            );

        const name =
            card.querySelector(
                ".profile-name"
            );

        const rating =
            card.querySelector(
                ".profile-rating"
            );


        // キャラクターが変更された場合のみ
        // SVGを更新する

        if (
            avatar &&
            card.dataset.skin !== profile.skin
        ) {

            avatar.innerHTML =
                MineSkins.character(
                    profile.skin
                );

            card.dataset.skin =
                profile.skin;
        }


        // プレイヤーラベル

        if (
            role &&
            role.textContent !== label
        ) {

            role.textContent = label;
        }


        // プレイヤー名

        const nextName =
            waiting
                ? tr(
                    "参加待ち...",
                    "WAITING..."
                )
                : profile.name;

        if (
            name &&
            name.textContent !== nextName
        ) {

            name.textContent = nextName;
        }


        // ランク表示

        const nextRating = tr(
            "ランク未設定",
            "UNRANKED"
        );

        if (
            rating &&
            rating.textContent !== nextRating
        ) {

            rating.textContent =
                nextRating;
        }
    }


    // =========================
    // プロフィール描画
    // =========================

    function renderProfiles(me, opponent) {

        const myProfile =
            me || MineProfile.get();

        const opponentProfile =
            opponent || {
                name: "WAITING...",
                skin: "pawn"
            };

        const myLabel = tr(
            "あなた",
            "YOU"
        );

        const opponentLabel = tr(
            "相手",
            "OPPONENT"
        );

        let myCard =
            profileArea.querySelector(
                '[data-player="self"]'
            );

        let opponentCard =
            profileArea.querySelector(
                '[data-player="opponent"]'
            );


        // =====================
        // 自分のプロフィール
        // =====================

        if (!myCard) {

            myCard = createProfileCard(
                myProfile,
                myLabel
            );

            myCard.dataset.player =
                "self";

            myCard.dataset.skin =
                MineProfile.normalize(
                    myProfile
                ).skin;

            profileArea.prepend(myCard);

        } else {

            updateProfileCard(
                myCard,
                myProfile,
                myLabel
            );
        }


        // =====================
        // 相手のプロフィール
        // =====================

        if (!opponentCard) {

            opponentCard = createProfileCard(
                opponentProfile,
                opponentLabel,
                !opponent
            );

            opponentCard.dataset.player =
                "opponent";

            opponentCard.dataset.skin =
                MineProfile.normalize(
                    opponentProfile
                ).skin;

            profileArea.appendChild(
                opponentCard
            );

        } else {

            updateProfileCard(
                opponentCard,
                opponentProfile,
                opponentLabel,
                !opponent
            );
        }
    }


    // =========================
    // プロフィール初期配置
    // =========================

    profileArea.style.cssText = `
        display: grid;
        grid-template-columns:
            repeat(2, minmax(0, 1fr));
        gap: 10px;
        min-width: 0;
    `;

    renderProfiles();


    // =========================
    // 盤面の装飾
    // =========================

    function renderPieces(skin = "pawn") {

        const cells =
            $("board").querySelectorAll(
                ".cell"
            );

        for (const cell of cells) {

            const symbol =
                cell.textContent.trim();

            if (symbol === "💥") {

                cell.innerHTML =
                    MineSkins.explosion();

            } else if (
                cell.classList.contains("player")
            ) {

                cell.innerHTML =
                    MineSkins.character(skin);

            } else if (
                cell.classList.contains("mine")
            ) {

                cell.innerHTML =
                    MineSkins.mine();
            }
        }
    }


    // =========================
    // 対戦画面の状態
    // =========================

    function updateGameState(data) {

        const active =

            !data.departed &&

            ["mine", "move"].includes(
                data.phase
            );

        const matchInProgress =

            !data.departed &&

            [
                "mine",
                "move",
                "explosion",
                "roundEnd"
            ].includes(data.phase);

        game.dataset.phase =
            data.phase || "";

        game.classList.toggle(
            "match-in-progress",
            matchInProgress
        );

        game.classList.toggle(
            "match-active",
            active
        );

        game.classList.toggle(
            "match-complete",
            data.phase === "over"
        );

        surrenderArea.classList.toggle(
            "surrender-active",
            matchInProgress
        );


        // スタミナ表示

        renderStamina(
            active ? data.stamina : null
        );

        $("status").classList.toggle(
            "stamina-status",
            data.phase === "move"
        );
    }


    // =========================
    // 言語更新
    // =========================

    function updateLanguage() {

        $("staminaTitle").textContent =
            tr(
                "スタミナ",
                "STAMINA"
            );

        $("staminaBar").setAttribute(
            "aria-label",
            tr(
                "スタミナ",
                "Stamina"
            )
        );

        $("staminaVerticalCost").textContent =
            tr(
                "↑↓ 縦移動 -2",
                "↑↓ Vertical -2"
            );

        $("staminaHorizontalCost").textContent =
            tr(
                "←→ 横移動 -1",
                "←→ Horizontal -1"
            );


        // =====================
        // チャット見出し
        // =====================

        if (chatHeading) {

            chatHeading.textContent =
                tr(
                    "対戦チャット",
                    "MATCH CHAT"
                );
        }


        // =====================
        // プロフィールの言語更新
        // =====================

        const cards =
            profileArea.querySelectorAll(
                ".profile-card"
            );

        cards.forEach(card => {

            const label =
                card.querySelector(
                    ".profile-label"
                );

            const rating =
                card.querySelector(
                    ".profile-rating"
                );

            const name =
                card.querySelector(
                    ".profile-name"
                );

            if (label) {

                label.textContent =
                    card.dataset.player === "self"
                        ? tr(
                            "あなた",
                            "YOU"
                        )
                        : tr(
                            "相手",
                            "OPPONENT"
                        );
            }

            if (rating) {

                rating.textContent = tr(
                    "ランク未設定",
                    "UNRANKED"
                );
            }

            if (
                name &&
                card.dataset.waiting === "true"
            ) {

                name.textContent = tr(
                    "参加待ち...",
                    "WAITING..."
                );
            }
        });
    }


    // =========================
    // script.jsとの連携
    // =========================

    function render(data) {

        if (!data) return;

        updateGameState(data);

        renderProfiles(
            data.me,
            data.opponent
        );

        renderPieces(
            data.runnerSkin
        );
    }


    // =========================
    // 言語変更イベント
    // =========================

    window.addEventListener(

        "mine-language-change",

        updateLanguage
    );


    // =========================
    // 外部公開
    // =========================

    window.MineGameUI = {

        render,

        renderProfiles,

        renderStamina,

        updateLanguage
    };


    // =========================
    // 初期表示
    // =========================

    renderStamina(5);

    updateLanguage();

})();
