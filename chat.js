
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
    getLanguage = () => "ja",
    onMessage = () => {},
    onMuteChange = () => {}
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

    // 新着メッセージ管理

    let initialSnapshotReceived = false;
    let seenMessageKeys = new Set();

    let latestMessageKey = "";


    // ====================================
    // 言語判定
    // ====================================

    function isEnglish() {

        return getLanguage() === "en";
    }

    function tr(ja, en) {

        return isEnglish() ? en : ja;
    }


    // ====================================
    // よろしくボタン
    // ====================================

    const greetingButton =
        document.createElement("button");

    greetingButton.id = "greetingButton";

    greetingButton.className =
        "greeting-button";

    greetingButton.type = "button";

    greetingButton.disabled = true;

    greetingButton.textContent =
        tr("よろしく！", "Good luck!");

    greetingButton.style.cssText = `
        flex-shrink: 0;
        width: auto;
        min-width: 0;
        height: 36px;
        padding: 0 8px;
        margin: 0;
        font-size: 11px;
        white-space: nowrap;
        box-sizing: border-box;
    `;

    $("chatForm").prepend(
        greetingButton
    );

    greetingButton.addEventListener(
        "click",
        () => {

            send(true);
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
    // メッセージ表示言語
    // ====================================

    function getMessageText(data) {

        if (data.type === "greeting") {

            return tr(
                "よろしく！",
                "Good luck!"
            );
        }

        return data.text;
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
    // 言語表示更新
    // ====================================

    function updateLanguage() {

        greetingButton.textContent =
            tr(
                "よろしく！",
                "Good luck!"
            );

        greetingButton.title =
            tr(
                "よろしく！と送信する",
                "Send Good luck!"
            );

        greetingButton.setAttribute(
            "aria-label",
            greetingButton.title
        );

        $("chatInput").placeholder =
            tr(
                "メッセージを入力",
                "Type a message"
            );

        $("chatSend").textContent =
            tr(
                "送信",
                "Send"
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
    }


    // ====================================
    // 送信ボタン状態更新
    // ====================================

    function updateSendButtons() {

        const disabled =
            !canSend();

        $("chatSend").disabled =
            disabled;

        greetingButton.disabled =
            disabled;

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
    // 新着メッセージ通知
    // ====================================

    function notifyNewMessage(key, data) {

        if (!isValidMessage(data)) {

            return;
        }

        const state = getState();

        const uid = getUid();

        if (
            !state ||
            !uid ||
            state.departedUid
        ) {

            return;
        }

        // ミュート中は相手の吹き出しを出さない

        if (
            muted &&
            data.uid !== uid
        ) {

            return;
        }

        // 前回の試合のメッセージは表示しない

        if (
            data.match !== undefined &&
            data.match !== state.match
        ) {

            return;
        }

        // 待機中・対戦終了後などは
        // チャット欄だけに表示する

        if (
            state.phase !== "mine" &&
            state.phase !== "move"
        ) {

            return;
        }

        // 移動キャラクターの公開座標だけを使用

        if (
            !Number.isInteger(state.playerX) ||
            !Number.isInteger(state.playerY) ||
            state.playerX < 0 ||
            state.playerX > 7 ||
            state.playerY < 0 ||
            state.playerY > 9
        ) {

            return;
        }

        try {

            onMessage({

                key,

                uid: data.uid,

                text: getMessageText(data),

                type:
                    data.type === "greeting"
                        ? "greeting"
                        : "chat",

                isMine: data.uid === uid,

                x: state.playerX,

                y: state.playerY,

                duration: 2000

            });

        } catch (error) {

            console.error(
                "Board comment error:",
                error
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
                tr(
                    "相手のチャットを非表示にしています",
                    "Opponent's messages are muted."
                );

            container.appendChild(
                notice
            );
        }


        // メッセージ一覧

        for (const data of history) {

            if (!isValidMessage(data)) {

                continue;
            }

            if (
                muted &&
                data.uid !== uid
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

            text.textContent =
                getMessageText(data);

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
    // 新着メッセージ管理リセット
    // ====================================

    function resetMessageTracking() {

        initialSnapshotReceived = false;

        seenMessageKeys.clear();

        latestMessageKey = "";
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

        resetMessageTracking();

        $("chatMessages").innerHTML = "";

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

        $("chatStatus").textContent =
            tr(
                "相手と自由に会話できます",
                "Chat with your opponent."
            );

        $("chatStatus").classList.remove(
            "error"
        );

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
                ) return;

                const nextHistory = [];

                const nextKeys = new Set();

                const newMessages = [];

                let nextLatestKey =
                    latestMessageKey;

                snapshot.forEach(child => {

                    const key = child.key;

                    const data = child.val();

                    if (!key || !data) {

                        return;
                    }

                    nextHistory.push(data);

                    nextKeys.add(key);

                    // 初回読み込みは履歴として扱う

                    if (
                        initialSnapshotReceived &&
                        !seenMessageKeys.has(key) &&
                        key > latestMessageKey
                    ) {

                        newMessages.push({

                            key,

                            data
                        });
                    }

                    if (key > nextLatestKey) {

                        nextLatestKey = key;
                    }
                });

                history = nextHistory;

                seenMessageKeys = nextKeys;

                latestMessageKey =
                    nextLatestKey;

                initialSnapshotReceived = true;

                render();

                // 新着メッセージだけ盤面に通知

                for (const message of newMessages) {

                    notifyNewMessage(
                        message.key,
                        message.data
                    );
                }
            },

            error => {

                if (
                    generation !==
                    currentGeneration
                ) return;

                showError(
                    tr(
                        "チャット接続エラー：",
                        "Chat connection error: "
                    ) +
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

        // script.jsへミュート状態を通知

        try {

            onMuteChange(muted);

        } catch (error) {

            console.error(
                "Mute callback error:",
                error
            );
        }
    }


    // ====================================
    // チャット送信
    // ====================================

    async function send(isGreeting = false) {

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

        const text =
            isGreeting
                ? tr(
                    "よろしく！",
                    "Good luck!"
                )
                : input.value.trim();

        if (!text) return;


        // 文字数制限

        if (text.length > MAX_CHAT_LENGTH) {

            showError(
                tr(
                    "100文字以内で入力してください",
                    "Please enter 100 characters or fewer."
                )
            );

            return;
        }


        // URL禁止

        if (containsURL(text)) {

            showError(
                tr(
                    "URLを含むメッセージは送信できません",
                    "Messages containing URLs are not allowed."
                )
            );

            return;
        }


        // 連投制限

        if (
            Date.now() - lastChatTime <
            CHAT_COOLDOWN
        ) {

            showError(
                tr(
                    "少し待ってから送信してください",
                    "Please wait before sending another message."
                )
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

                    type: isGreeting
                        ? "greeting"
                        : "chat",

                    match: state.match || 1,

                    time: serverTimestamp()
                }
            );


            // 送信中に退出した場合は
            // 新しいルームに影響させない

            if (
                generation !==
                currentGeneration
            ) return;

            lastChatTime = Date.now();


            // よろしくボタンでは
            // 入力途中の文章を維持する

            if (
                !isGreeting &&
                input.value.trim() === text
            ) {

                input.value = "";
            }

            clearError();

            if (!isGreeting) {

                input.focus();
            }

        } catch (error) {

            if (
                generation !==
                currentGeneration
            ) return;

            showError(
                tr(
                    "送信失敗：",
                    "Failed to send: "
                ) +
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

        resetMessageTracking();

        muted = false;

        busy = false;

        lastChatTime = 0;

        $("muteButton").classList.remove(
            "muted"
        );

        $("chatMessages").innerHTML = "";

        $("chatInput").value = "";

        $("chatStatus").textContent = "";

        $("chatStatus").classList.remove(
            "error"
        );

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
