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
// chat.js v6
// チャット設定
// ========================================

const CHAT_COOLDOWN = 1000;
const MAX_CHAT_LENGTH = 100;
const MAX_HISTORY = 50;


// ========================================
// チャット生成
// ========================================

export function createChat({

    getUid,
    getState,
    getRoomId,
    getPlayerProfile,

    getLanguage = () =>
        window.MineLanguage?.get?.()
        ?? (
            document.documentElement.lang === "ja"
                ? "ja"
                : "en"
        )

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

    let statusKey = "";
    let statusDetail = "";


    // ====================================
    // 共通言語管理
    // ====================================

    function isEnglish() {

        const language =
            window.MineLanguage?.get?.()
            ?? getLanguage();

        return language === "en";
    }

    function tr(ja, en) {

        return isEnglish() ? en : ja;
    }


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
    // メッセージ検証
    // ====================================

    function isValidMessage(data) {

        if (
            !data ||
            typeof data.uid !== "string" ||
            typeof data.text !== "string"
        ) {

            return false;
        }

        // 旧バージョンの定型文は表示しない

        if (data.type === "greeting") {

            return false;
        }

        if (
            !data.text.trim() ||
            data.text.length > MAX_CHAT_LENGTH ||
            containsURL(data.text)
        ) {

            return false;
        }

        const state = getState();

        if (!state) {

            return false;
        }

        return (
            data.uid === state.mineUid ||
            data.uid === state.moveUid
        );
    }


    // ====================================
    // チャット状態・エラー表示
    // ====================================

    function updateStatusLanguage() {

        const status = $("chatStatus");

        let message = "";
        let isError = false;

        switch (statusKey) {

            case "available":

                message = tr(
                    "相手と自由に会話できます",
                    "Chat with your opponent."
                );

                break;

            case "length":

                message = tr(
                    "100文字以内で入力してください",
                    "Please enter 100 characters or fewer."
                );

                isError = true;

                break;

            case "url":

                message = tr(
                    "URLを含むメッセージは送信できません",
                    "Messages containing URLs are not allowed."
                );

                isError = true;

                break;

            case "cooldown":

                message = tr(
                    "少し待ってから送信してください",
                    "Please wait before sending another message."
                );

                isError = true;

                break;

            case "connection":

                message = tr(
                    "チャット接続エラー",
                    "Chat connection error."
                );

                isError = true;

                break;

            case "send":

                message = tr(
                    "メッセージの送信に失敗しました",
                    "Failed to send message."
                );

                isError = true;

                break;

            default:

                message = "";

                break;
        }

        status.textContent = message;

        status.classList.toggle(
            "error",
            isError
        );

        if (statusDetail) {

            status.title = statusDetail;

        } else {

            status.removeAttribute("title");
        }
    }

    function setStatus(key, detail = "") {

        statusKey = key;

        statusDetail = detail;

        updateStatusLanguage();
    }

    function clearError() {

        setStatus("");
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
    // 言語表示更新
    // ====================================

    function updateLanguage() {

        const heading = document.querySelector(
            "#chatPanel .chat-header h2"
        );

        if (heading) {

            heading.textContent = tr(
                "対戦チャット",
                "MATCH CHAT"
            );
        }

        $("chatInput").placeholder = tr(
            "メッセージを入力",
            "Type a message"
        );

        $("chatInput").setAttribute(
            "aria-label",
            tr(
                "チャットメッセージ",
                "Chat message"
            )
        );

        $("chatSend").textContent = tr(
            "送信",
            "Send"
        );

        $("chatSend").setAttribute(
            "aria-label",
            tr(
                "メッセージを送信",
                "Send message"
            )
        );

        $("muteButton").textContent =
            muted
                ? tr(
                    "🔇 ミュート解除",
                    "🔇 Unmute"
                )
                : tr(
                    "🔊 ミュート",
                    "🔊 Mute"
                );

        $("muteButton").title =
            muted
                ? tr(
                    "相手のチャットを表示する",
                    "Unmute opponent"
                )
                : tr(
                    "相手のチャットを非表示にする",
                    "Mute opponent"
                );

        $("muteButton").setAttribute(
            "aria-label",
            $("muteButton").title
        );

        $("muteButton").setAttribute(
            "aria-pressed",
            String(muted)
        );

        updateStatusLanguage();
    }


    // ====================================
    // 送信ボタン状態更新
    // ====================================

    function updateSendButtons() {

        $("chatSend").disabled =
            !canSend();

        updateLanguage();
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


        // =================================
        // ミュート通知
        // =================================

        if (muted) {

            const notice =
                document.createElement("div");

            notice.className =
                "muted-notice";

            notice.textContent = tr(
                "相手のチャットを非表示にしています",
                "Opponent's messages are muted."
            );

            container.appendChild(
                notice
            );
        }


        // =================================
        // メッセージ一覧
        // =================================

        for (const data of history) {

            if (!isValidMessage(data)) {

                continue;
            }

            if (
                muted &&
                data.uid !== uid
            ) {

                continue;
            }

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


            // =============================
            // キャラクターアイコン
            // =============================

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


            // =============================
            // メッセージ本体
            // =============================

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

                        ? tr(
                            "（自分）",
                            " (You)"
                        )

                        : ""
                );

            const text =
                document.createElement("div");

            text.className =
                "chat-text";

            // 自由チャットは入力された文章のまま表示

            text.textContent = data.text;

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

        history = [];

        $("chatMessages").innerHTML = "";

        clearError();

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

        setStatus("available");

        updateSendButtons();

        const chatQuery = query(

            chatRef,

            limitToLast(MAX_HISTORY)
        );

        unsubscribe = onValue(

            chatQuery,

            snapshot => {

                if (
                    generation !==
                    currentGeneration
                ) {

                    return;
                }

                const nextHistory = [];

                snapshot.forEach(child => {

                    const data = child.val();

                    if (!data) {

                        return;
                    }

                    nextHistory.push(data);
                });

                history = nextHistory;

                render();
            },

            error => {

                if (
                    generation !==
                    currentGeneration
                ) {

                    return;
                }

                console.error(
                    "Chat connection error:",
                    error
                );

                setStatus(
                    "connection",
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

        $("muteButton").classList.toggle(
            "muted",
            muted
        );

        updateLanguage();

        render();
    }


    // ====================================
    // チャット送信
    // ====================================

    async function send() {

        const state = getState();

        const uid = getUid();

        if (
            !state ||
            !chatRef ||
            !uid ||
            busy ||
            state.departedUid
        ) {

            return;
        }

        const isMineSide =
            state.mineUid === uid;

        const isMoveSide =
            state.moveUid === uid;

        if (
            !isMineSide &&
            !isMoveSide
        ) {

            return;
        }

        const input = $("chatInput");

        const text =
            input.value.trim();

        if (!text) {

            return;
        }


        // =================================
        // 文字数制限
        // =================================

        if (text.length > MAX_CHAT_LENGTH) {

            setStatus("length");

            return;
        }


        // =================================
        // URL禁止
        // =================================

        if (containsURL(text)) {

            setStatus("url");

            return;
        }


        // =================================
        // 連投制限
        // =================================

        if (
            Date.now() - lastChatTime <
            CHAT_COOLDOWN
        ) {

            setStatus("cooldown");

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

                    type: "chat",

                    match: state.match || 1,

                    time: serverTimestamp()
                }
            );


            // 送信中に退出した場合は
            // 新しいルームに影響させない

            if (
                generation !==
                currentGeneration
            ) {

                return;
            }

            lastChatTime = Date.now();


            // 送信中に新しい文章を入力した場合は
            // 入力内容を消さない

            if (input.value.trim() === text) {

                input.value = "";
            }

            clearError();

            input.focus();

        } catch (error) {

            if (
                generation !==
                currentGeneration
            ) {

                return;
            }

            console.error(
                "Chat send error:",
                error
            );

            setStatus(
                "send",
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

        $("muteButton").classList.remove(
            "muted"
        );

        $("chatMessages").innerHTML = "";

        $("chatInput").value = "";

        clearError();

        updateLanguage();

        updateSendButtons();
    }


    // ====================================
    // ボタン・入力イベント
    // ====================================

    $("muteButton").onclick =
        toggleMute;

    $("chatSend").onclick = event => {

        event.preventDefault();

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
    // 共通言語変更イベント
    // ====================================

    window.addEventListener(

        "mine-language-change",

        () => {

            updateLanguage();

            if (chatRef) {

                render();
            }
        }
    );


    // ====================================
    // 初期状態
    // ====================================

    updateLanguage();

    updateSendButtons();


    // ====================================
    // script.jsとの連携
    // ====================================

    return {

        start,

        reset,

        render,

        updateSendButtons,

        updateLanguage,

        get active() {

            return chatRef !== null;
        },

        get busy() {

            return busy;
        },

        get muted() {

            return muted;
        }
    };
}
