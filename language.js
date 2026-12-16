
(() => {

    "use strict";

    const STORAGE_KEY = "mine-mind-language";

    let language = "en";

    // ========================================
    // 保存された言語を読み込む
    // ========================================

    try {

        const saved =
            localStorage.getItem(STORAGE_KEY);

        if (saved === "ja" || saved === "en") {

            language = saved;
        }

    } catch (error) {

        console.warn(
            "Language load error:",
            error
        );
    }

    // ========================================
    // 現在の言語を取得
    // ========================================

    function get() {

        return language;
    }

    function isJapanese() {

        return language === "ja";
    }

    function isEnglish() {

        return language === "en";
    }

    // ========================================
    // 翻訳
    // ========================================

    function tr(ja, en) {

        return isJapanese() ? ja : en;
    }

    // ========================================
    // HTML要素の翻訳
    // ========================================

    function apply(root = document) {

        document.documentElement.lang =
            language;

        root.querySelectorAll(
            "[data-ja][data-en]"
        ).forEach(element => {

            element.textContent = tr(
                element.dataset.ja,
                element.dataset.en
            );
        });

        root.querySelectorAll(
            "[data-placeholder-ja][data-placeholder-en]"
        ).forEach(element => {

            element.placeholder = tr(
                element.dataset.placeholderJa,
                element.dataset.placeholderEn
            );
        });

        root.querySelectorAll(
            "[data-title-ja][data-title-en]"
        ).forEach(element => {

            element.title = tr(
                element.dataset.titleJa,
                element.dataset.titleEn
            );
        });

        root.querySelectorAll(
            "[data-aria-ja][data-aria-en]"
        ).forEach(element => {

            element.setAttribute(
                "aria-label",
                tr(
                    element.dataset.ariaJa,
                    element.dataset.ariaEn
                )
            );
        });
    }

    // ========================================
    // 言語設定
    // ========================================

    function set(nextLanguage) {

        if (
            nextLanguage !== "ja" &&
            nextLanguage !== "en"
        ) {

            return false;
        }

        const previousLanguage =
            language;

        language = nextLanguage;

        try {

            localStorage.setItem(
                STORAGE_KEY,
                language
            );

        } catch (error) {

            console.warn(
                "Language save error:",
                error
            );
        }

        apply();

        if (previousLanguage !== language) {

            window.dispatchEvent(

                new CustomEvent(
                    "mine-language-change",
                    {
                        detail: {
                            language,
                            previousLanguage
                        }
                    }
                )
            );
        }

        return true;
    }

    // ========================================
    // 言語切り替え
    // ========================================

    function toggle() {

        set(
            isJapanese()
                ? "en"
                : "ja"
        );

        return language;
    }

    // ========================================
    // 言語変更イベント登録
    // ========================================

    function subscribe(callback) {

        if (typeof callback !== "function") {

            return () => {};
        }

        const listener = event => {

            callback(
                event.detail.language
            );
        };

        window.addEventListener(
            "mine-language-change",
            listener
        );

        return () => {

            window.removeEventListener(
                "mine-language-change",
                listener
            );
        };
    }

    // ========================================
    // 外部公開
    // ========================================

    window.MineLanguage = Object.freeze({

        get,

        set,

        toggle,

        tr,

        isJapanese,

        isEnglish,

        apply,

        subscribe
    });

    // ========================================
    // 初期化
    // ========================================

    if (document.readyState === "loading") {

        document.addEventListener(
            "DOMContentLoaded",
            () => apply(),
            { once: true }
        );

    } else {

        apply();
    }

})();
