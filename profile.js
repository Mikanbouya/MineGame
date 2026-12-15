
(() => {

    const STORAGE_KEY = "mine-mind-profile";

    const defaults = {
        name: "PLAYER",
        skin: "pawn"
    };


    // ========================================
    // 共通言語管理
    // ========================================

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


    // ========================================
    // プロフィール正規化
    // ========================================

    function normalize(data) {

        return {

            name:
                String(data?.name || "PLAYER")
                    .trim()
                    .slice(0, 16) || "PLAYER",

            skin:
                Object.hasOwn(
                    MineSkins.characters,
                    data?.skin
                )
                    ? data.skin
                    : "pawn"

        };
    }


    // ========================================
    // プロフィール読み込み
    // ========================================

    function load() {

        try {

            return normalize(
                JSON.parse(
                    localStorage.getItem(STORAGE_KEY)
                ) || defaults
            );

        } catch {

            return { ...defaults };

        }
    }

    let profile = load();

    let selectedSkin = profile.skin;


    // ========================================
    // プロフィールダイアログ
    // ========================================

    const dialog = document.createElement("dialog");

    dialog.id = "profileDialog";

    dialog.innerHTML = `

        <h2 id="profileHeading">
            PROFILE
        </h2>

        <p id="profileNameLabel">
            ${tr(
                "プレイヤー名",
                "PLAYER NAME"
            )}
        </p>

        <input id="profileName"
               maxlength="16"
               autocomplete="off">

        <p id="profileCharacterLabel">
            ${tr(
                "キャラクター",
                "CHARACTER"
            )}
        </p>

        <div class="skin-options"
             id="skinOptions">
        </div>

        <p id="profileRate">
            ${tr(
                "ランク：未設定",
                "RATE : UNRANKED"
            )}
        </p>

        <button id="profileSave"
                type="button">
            ${tr(
                "保存",
                "SAVE"
            )}
        </button>

        <button id="profileCancel"
                type="button">
            ${tr(
                "キャンセル",
                "CANCEL"
            )}
        </button>

    `;

    document.body.appendChild(dialog);

    const nameInput =
        document.getElementById("profileName");

    const options =
        document.getElementById("skinOptions");

    const heading =
        document.getElementById("profileHeading");

    const nameLabel =
        document.getElementById("profileNameLabel");

    const characterLabel =
        document.getElementById("profileCharacterLabel");

    const rateLabel =
        document.getElementById("profileRate");

    const saveButton =
        document.getElementById("profileSave");

    const cancelButton =
        document.getElementById("profileCancel");


    // ========================================
    // 言語表示更新
    // ========================================

    function updateLanguage() {

        heading.textContent =
            "PROFILE";

        nameLabel.textContent = tr(

            "プレイヤー名",

            "PLAYER NAME"
        );

        characterLabel.textContent = tr(

            "キャラクター",

            "CHARACTER"
        );

        rateLabel.textContent = tr(

            "ランク：未設定",

            "RATE : UNRANKED"
        );

        saveButton.textContent = tr(

            "保存",

            "SAVE"
        );

        cancelButton.textContent = tr(

            "キャンセル",

            "CANCEL"
        );

        nameInput.setAttribute(

            "aria-label",

            tr(
                "プレイヤー名",
                "Player name"
            )
        );

        options.setAttribute(

            "aria-label",

            tr(
                "キャラクター選択",
                "Character selection"
            )
        );
    }


    // ========================================
    // キャラクター選択
    // ========================================

    function renderOptions() {

        options.replaceChildren();

        for (const [id, skin] of Object.entries(
            MineSkins.characters
        )) {

            const button =
                document.createElement("button");

            button.type = "button";

            button.className = "skin-option";

            button.classList.toggle(
                "selected",
                selectedSkin === id
            );

            button.innerHTML = `
                ${MineSkins.character(id)}
                <span>${skin.name}</span>
            `;

            button.onclick = () => {

                selectedSkin = id;

                renderOptions();

            };

            options.appendChild(button);

        }
    }


    // ========================================
    // 設定画面を開く
    // ========================================

    function open() {

        nameInput.value = profile.name;

        selectedSkin = profile.skin;

        updateLanguage();

        renderOptions();

        dialog.showModal();

    }

    document.getElementById(
        "settingsButton"
    ).onclick = open;


    // ========================================
    // キャンセル
    // ========================================

    cancelButton.onclick = () => {

        dialog.close();

    };


    // ========================================
    // プロフィール保存
    // ========================================

    saveButton.onclick = () => {

        profile = normalize({

            name: nameInput.value,

            skin: selectedSkin

        });

        try {

            localStorage.setItem(
                STORAGE_KEY,
                JSON.stringify(profile)
            );

        } catch {

            alert(
                tr(
                    "設定をブラウザに保存できませんでした",
                    "Failed to save your settings in the browser."
                )
            );

        }

        window.dispatchEvent(
            new CustomEvent(
                "mine-profile-change",
                {
                    detail: { ...profile }
                }
            )
        );

        dialog.close();

    };


    // ========================================
    // 言語変更イベント
    // ========================================

    window.addEventListener(

        "mine-language-change",

        updateLanguage
    );


    // ========================================
    // 初期言語を反映
    // ========================================

    updateLanguage();


    // ========================================
    // 外部公開
    // ========================================

    window.MineProfile = {

        get() {

            return { ...profile };

        },

        normalize,

        open,

        updateLanguage

    };

})();
