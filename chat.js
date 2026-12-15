
import {
    db,
    ref,
    onValue,
    push,
    query,
    limitToLast,
    serverTimestamp
} from "./firebase.js?v=1";


// ========================================
// 定型文一覧
// ========================================

const QUICK_MESSAGES = [
    "よろしく！",
    "ナイス！",
    "ありがとう！",
    "ごめん！",
    "強いね！",
    "GG！"
];

const CHAT_COOLDOWN = 1000;


// ========================================
// チャット生成
// ========================================

export function createChat({
    getUid,
    getState,
    getRoomId,
    getPlayerProfile
}) {

    const $ = id => document.getElementById(id);

    let chatRef = null;
    let unsubscribe = null;

    let history = [];
    let muted = false;
    let busy = false;
    let lastChatTime = 0;

    let generation = 0;
    let cooldownTimer = null;

    let quickOpen = false;


    // ====================================
    // 定型文開閉ボタン
    // ====================================

    const quickToggle =
        document.createElement("button");

    quickToggle.id = "quickChatToggle";

    quickToggle.className =
        "quick-chat-toggle";

    quickToggle.type = "button";

    quickToggle.textContent = "💬";

    quickToggle.title = "定型文";

    quickToggle.setAttribute(
        "aria-label",
        "定型文を開く"
    );

    quickToggle.setAttribute(
        "aria-expanded",
        "false"
    );

    quickToggle.setAttribute(
        "aria-controls",
        "quickChatPanel"
    );

    quickToggle.disabled = true;


    // ====================================
    // 定型文パネル生成
    // ====================================

    const quickPanel =
        document.createElement("div");

    quickPanel.id = "quickChatPanel";

    quickPanel.className =
        "quick-chat-panel";

    quickPanel.hidden = true;


    // ====================================
    // 定型文ヘッダー
    // ====================================

    const quickHeader =
        document.createElement("div");

    quickHeader.className =
        "quick-chat-header";

    const quickHeading =
        document.createElement("div");

    quickHeading.className =
        "quick-chat-heading";

    quickHeading.textContent =
        "QUICK CHAT";

    const quickClose =
        document.createElement("button");

    quickClose.type = "button";

    quickClose.className =
        "quick-chat-close";

    quickClose.textContent = "×";

    quickClose.setAttribute(
        "aria-label",
        "定型文を閉じる"
    );

    quickHeader.appendChild(
        quickHeading
    );

    quickHeader.appendChild(
        quickClose
    );

    quickPanel.appendChild(
        quickHeader
    );


    // ====================================
    // 定型文ボタン一覧
    // ====================================

    const quickGrid =
        document.createElement("div");

    quickGrid.className =
        "quick-chat-grid";

    quickPanel.appendChild(
        quickGrid
    );

    const quickButtons = [];

    for (const phrase of QUICK_MESSAGES) {

        const button =
            document.createElement("button");

        button.type = "button";

        button.className =
            "quick-chat-button";

        button.textContent = phrase;

        button.disabled = true;

        button.addEventListener(
            "click",
            () => {

                send(phrase);
            }
        );

        quickGrid.appendChild(button);

        quickButtons.push(button);
    }


    // ====================================
    // 入力欄へ配置
    // ====================================

    const chatForm = $("chatForm");

    chatForm.prepend(quickToggle);

    chatForm.appendChild(quickPanel);


    // ====================================
    // 定型文パネル開閉
    // ====================================

    function setQuickOpen(open) {

        quickOpen = Boolean(
            open &&
            chatRef &&
            getState() &&
            !getState().departedUid
        );

        quickPanel.hidden = !quickOpen;

        quickToggle.classList.toggle(
            "active",
            quickOpen
        );

        quickToggle.setAttribute(
            "aria-expanded",
            String(quickOpen)
        );

        quickToggle.setAttribute(
            "aria-label",
            quickOpen
                ? "定型文を閉じる"
                : "定型文を開く"
        );
    }


    quickToggle.addEventListener(
        "click",
        event => {

            event.stopPropagation();

            if (quickToggle.disabled) return;

            setQuickOpen(!quickOpen);
        }
    );


    quickClose.addEventListener(
        "click",
        () => {

            setQuickOpen(false);

            quickToggle.focus();
        }
    );


    // ====================================
    // パネル外クリックで閉じる
    // ====================================

    document.addEventListener(
        "pointerdown",
        event => {

            if (!quickOpen) return;

            if (
                quickPanel.contains(event.target) ||
                quickToggle.contains(event.target)
            ) return;

            setQuickOpen(false);
        }
    );


    // ====================================
    // ESCキーで閉じる
    // ====================================

    document.addEventListener(
        "keydown",
        event => {

            if (
                event.key !== "Escape" ||
                !quickOpen
            ) return;

            event.preventDefault();

            setQuickOpen(false);

            quickToggle.focus();
        }
    );


    // ====================================
    // URL禁止
    // ====================================

    function containsURL(text) {

        if (typeof text !== "string") {

            return true;
        }

        const normalized = text
            .normalize("NFKC")
            .toLowerCase()
            .replace(
                /[\u200B-\u200D\uFEFF]/g,
                ""
            );

        return /(?:https?|ftp)\s*:|www\s*\.|(?:[\p{L}\p{N}-]+\.)+(?:com|net|org|jp|io|gg|xyz|info|me|co|app|dev|tv|ly|link|site|online|click|ru|cn|uk|ai)\b/iu.test(normalized);
    }


    // ====================================
    // エラー表示
    // ====================================

    function showError(message) {

        $("chatStatus").textContent =
            message;

        $("chatStatus").classList.add(
            "error"
        );
    }


    function clearError() {

        $("chatStatus").textContent = "";

        $("chatStatus").classList.remove(
            "error"
        );
    }


    // ====================================
    // 参加状態確認
    // ====================================

    function isChatAvailable() {

        const state = getState();

        const uid = getUid();

        if (
            !state ||
            !chatRef ||
            !uid ||
            state.departedUid
        ) {

            return false;
        }

        return (
            state.mineUid === uid ||
            state.moveUid === uid
        );
    }


    // ====================================
    // 送信可能判定
    // ====================================

    function canSend() {

        if (
            !isChatAvailable() ||
            busy
        ) {

            return false;
        }

        if (
            Date.now() - lastChatTime <
            CHAT_COOLDOWN
        ) {

            return false;
        }

        return true;
    }


    // ====================================
    // 送信ボタン状態更新
    // ====================================

    function updateSendButtons() {

        const available =
            isChatAvailable();

        const disabled =
            !canSend();

        $("chatSend").disabled =
            disabled;

        quickToggle.disabled =
            !available;

        quickButtons.forEach(button => {

            button.disabled = disabled;
        });

        if (!available) {

            setQuickOpen(false);
        }

        quickPanel.classList.toggle(
            "quick-chat-busy",
            busy
        );

        const coolingDown = Boolean(
            lastChatTime &&
            Date.now() - lastChatTime <
                CHAT_COOLDOWN
        );

        quickPanel.classList.toggle(
            "quick-chat-cooldown",
            coolingDown
        );
    }


    // ====================================
    // 連投制限
    // ====================================

    function scheduleCooldown() {

        clearTimeout(cooldownTimer);

        cooldownTimer = null;

        const remaining = Math.max(
            0,
            CHAT_COOLDOWN -
            (Date.now() - lastChatTime)
        );

        updateSendButtons();

        if (remaining > 0) {

            cooldownTimer = setTimeout(
                () => {

                    cooldownTimer = null;

                    scheduleCooldown();
                },
                remaining + 20
            );
        }
    }


    // ====================================
    // チャット描画
    // ====================================

    function render() {

        const container =
            $("chatMessages");

        const uid = getUid();

        container.innerHTML = "";


        // ミュート通知

        if (muted) {

            const notice =
                document.createElement("div");

            notice.className =
                "muted-notice";

            notice.textContent =
                "相手のチャットを非表示にしています";

            container.appendChild(
                notice
            );
        }


        // メッセージ一覧

        for (const data of history) {

            if (!data) continue;

            if (
                muted &&
                data.uid !== uid
            ) continue;

            if (
                containsURL(data.text)
            ) continue;

            const profile =
                getPlayerProfile(data.uid);

            const message =
                document.createElement("div");

            message.className =
                "chat-message";

            message.classList.add(
                data.role === "地雷側"
                    ? "mine-side"
                    : "move-side"
            );

            if (data.uid === uid) {

                message.classList.add(
                    "my-message"
                );
            }


            // 定型文メッセージ

            if (
                QUICK_MESSAGES.includes(
                    data.text
                )
            ) {

                message.classList.add(
                    "quick-chat-message"
                );
            }


            // キャラクターアイコン

            const avatar =
                document.createElement("div");

            avatar.className =
                "chat-avatar";

            if (window.MineSkins) {

                avatar.innerHTML =
                    window.MineSkins.character(
                        profile.skin
                    );
            }


            // メッセージ本体

            const content =
                document.createElement("div");

            content.className =
                "chat-content";

            const name =
                document.createElement("div");

            name.className =
                "chat-name";

            name.textContent =
                profile.name +
                (
                    data.uid === uid
                        ? "（自分）"
                        : ""
                );

            const text =
                document.createElement("div");

            text.className =
                "chat-text";

            text.textContent =
                data.text;

            content.appendChild(name);

            content.appendChild(text);

            message.appendChild(avatar);

            message.appendChild(content);

            container.appendChild(message);
        }


        // 最新メッセージまでスクロール

        container.scrollTop =
            container.scrollHeight;

        updateSendButtons();
    }


    // ====================================
    // チャット開始
    // ====================================

    function start() {

        generation++;

        if (unsubscribe) {

            unsubscribe();
        }

        unsubscribe = null;

        chatRef = null;

        busy = false;

        clearTimeout(cooldownTimer);

        cooldownTimer = null;

        lastChatTime = 0;

        setQuickOpen(false);

        const roomId = getRoomId();

        if (!roomId) {

            updateSendButtons();

            return;
        }

        chatRef = ref(
            db,
            `rooms/${roomId}/chat`
        );

        const currentGeneration =
            generation;

        history = [];

        $("chatMessages").innerHTML = "";

        $("chatStatus").textContent =
            "相手と自由に会話できます";

        $("chatStatus").classList.remove(
            "error"
        );


        // 初期状態では定型文を閉じる

        setQuickOpen(false);

        updateSendButtons();

        const chatQuery = query(
            chatRef,
            limitToLast(50)
        );

        unsubscribe = onValue(
            chatQuery,

            snapshot => {

                if (
                    generation !==
                    currentGeneration
                ) return;

                history = [];

                snapshot.forEach(child => {

                    const data = child.val();

                    if (data) {

                        history.push(data);
                    }
                });

                render();
            },

            error => {

                if (
                    generation !==
                    currentGeneration
                ) return;

                showError(
                    "チャット接続エラー：" +
                    error.message
                );
            }
        );
    }


    // ====================================
    // ミュート
    // ====================================

    function toggleMute() {

        muted = !muted;

        $("muteButton").textContent =
            muted
                ? "🔇 ミュート解除"
                : "🔊 ミュート";

        $("muteButton").classList.toggle(
            "muted",
            muted
        );

        render();
    }


    // ====================================
    // チャット送信
    // ====================================

    async function send(quickText = null) {

        const state = getState();

        const uid = getUid();

        if (
            !state ||
            !chatRef ||
            !uid ||
            busy ||
            state.departedUid
        ) return;

        const isMineSide =
            state.mineUid === uid;

        const isMoveSide =
            state.moveUid === uid;

        if (
            !isMineSide &&
            !isMoveSide
        ) return;

        const input = $("chatInput");

        const isQuickMessage =
            typeof quickText === "string";


        // 定型文以外の直接指定は禁止

        if (
            isQuickMessage &&
            !QUICK_MESSAGES.includes(
                quickText
            )
        ) return;

        const text =
            isQuickMessage
                ? quickText
                : input.value.trim();

        if (!text) return;


        // 文字数制限

        if (text.length > 100) {

            showError(
                "100文字以内で入力してください"
            );

            return;
        }


        // URL禁止

        if (containsURL(text)) {

            showError(
                "URLを含むメッセージは送信できません"
            );

            return;
        }


        // 通常チャットと定型文で
        // 共通の連投制限を使用

        if (
            Date.now() - lastChatTime <
            CHAT_COOLDOWN
        ) {

            showError(
                "少し待ってから送信してください"
            );

            return;
        }

        const currentChatRef =
            chatRef;

        const currentGeneration =
            generation;

        busy = true;

        updateSendButtons();

        try {

            await push(
                currentChatRef,
                {

                    uid,

                    role: isMineSide
                        ? "地雷側"
                        : "移動側",

                    text,

                    time: serverTimestamp()
                }
            );


            // 送信中に退出・再接続した場合は
            // 新しいルームに影響させない

            if (
                generation !==
                currentGeneration
            ) return;

            lastChatTime = Date.now();


            // 通常チャットのみ入力欄を消去
            // 定型文では入力途中の文章を維持

            if (
                !isQuickMessage &&
                input.value.trim() === text
            ) {

                input.value = "";
            }


            // 送信成功後に定型文を閉じる

            setQuickOpen(false);

            clearError();


            // 定型文送信では入力欄に
            // フォーカスを移動しない

            if (!isQuickMessage) {

                input.focus();
            }

        } catch (error) {

            if (
                generation !==
                currentGeneration
            ) return;

            showError(
                "送信失敗：" +
                error.message
            );

        } finally {

            if (
                generation ===
                currentGeneration
            ) {

                busy = false;

                scheduleCooldown();
            }
        }
    }


    // ====================================
    // チャットリセット
    // ====================================

    function reset() {

        generation++;

        if (unsubscribe) {

            unsubscribe();
        }

        unsubscribe = null;

        chatRef = null;

        clearTimeout(cooldownTimer);

        cooldownTimer = null;

        history = [];

        muted = false;

        busy = false;

        lastChatTime = 0;

        $("muteButton").textContent =
            "🔊 ミュート";

        $("muteButton").classList.remove(
            "muted"
        );

        $("chatMessages").innerHTML = "";

        $("chatInput").value = "";

        $("chatStatus").textContent = "";

        $("chatStatus").classList.remove(
            "error"
        );


        // 定型文パネルも初期化

        setQuickOpen(false);

        quickPanel.classList.remove(
            "quick-chat-busy",
            "quick-chat-cooldown"
        );

        updateSendButtons();
    }


    // ====================================
    // ボタン・入力イベント
    // ====================================

    $("muteButton").onclick =
        toggleMute;

    $("chatSend").onclick = () => {

        send();
    };

    $("chatForm").onsubmit = event => {

        event.preventDefault();
    };

    $("chatInput").addEventListener(
        "keydown",
        event => {

            if (
                event.key === "Enter" &&
                !event.isComposing
            ) {

                event.preventDefault();

                send();
            }
        }
    );


    // ====================================
    // 初期状態
    // ====================================

    setQuickOpen(false);

    updateSendButtons();


    // ====================================
    // script.jsとの連携
    // ====================================

    return {

        start,

        reset,

        render,

        updateSendButtons,

        get active() {

            return chatRef !== null;
        },

        get busy() {

            return busy;
        }
    };
}
