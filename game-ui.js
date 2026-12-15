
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

    // タイトルの色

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

            <span class="stamina-title">
                STAMINA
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
    // プロフィール描画
    // =========================

    function renderProfiles(me, opponent) {

        profileArea.replaceChildren();

        profileArea.appendChild(

            createProfileCard(
                me || MineProfile.get(),
                tr(
                    "あなた",
                    "YOU"
                )
            )

        );

        profileArea.appendChild(

            createProfileCard(

                opponent || {
                    name: "WAITING...",
                    skin: "pawn"
                },

                tr(
                    "相手",
                    "OPPONENT"
                ),

                !opponent

            )

        );

    }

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

        for (const cell of $("board").children) {

            // 盤面コメント用レイヤーを除外

            if (!cell.classList.contains("cell")) {

                continue;
            }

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
    // 言語更新
    // =========================

    function updateLanguage() {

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

        // プロフィールを再生成せず
        // テキストのみ変更する

        const cards =
            profileArea.querySelectorAll(
                ".profile-card"
            );

        cards.forEach((card, index) => {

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
                    index === 0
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

        const active =
            !data.departed &&
            ["mine", "move"].includes(
                data.phase
            );

        renderStamina(
            active ? data.stamina : null
        );

        $("status").classList.toggle(
            "stamina-status",
            data.phase === "move"
        );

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
