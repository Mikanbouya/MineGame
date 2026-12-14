import {
    db,
    ref,
    onValue,
    push,
    query,
    limitToLast,
    serverTimestamp
} from "./firebase.js?v=1";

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

    // URL禁止

    function containsURL(text) {

        if (typeof text !== "string") return true;

        const normalized = text
            .normalize("NFKC")
            .toLowerCase()
            .replace(/[\u200B-\u200D\uFEFF]/g, "");

        return /(?:https?|ftp)\s*:|www\s*\.|(?:[\p{L}\p{N}-]+\.)+(?:com|net|org|jp|io|gg|xyz|info|me|co|app|dev|tv|ly|link|site|online|click|ru|cn|uk|ai)\b/iu.test(normalized);
    }

    // エラー表示

    function showError(message) {

        $("chatStatus").textContent = message;
        $("chatStatus").classList.add("error");
    }

    // チャット描画

    function render() {

        const container = $("chatMessages");
        const uid = getUid();

        container.innerHTML = "";

        if (muted) {

            const notice = document.createElement("div");

            notice.className = "muted-notice";

            notice.textContent =
                "相手のチャットを非表示にしています";

            container.appendChild(notice);
        }

        for (const data of history) {

            if (muted && data.uid !== uid) continue;

            if (containsURL(data.text)) continue;

            const profile = getPlayerProfile(data.uid);

            const message = document.createElement("div");

            message.className = "chat-message";

            message.classList.add(
                data.role === "地雷側"
                    ? "mine-side"
                    : "move-side"
            );

            if (data.uid === uid) {
                message.classList.add("my-message");
            }

            // キャラクターアイコン

            const avatar = document.createElement("div");

            avatar.className = "chat-avatar";

            if (window.MineSkins) {

                avatar.innerHTML =
                    window.MineSkins.character(
                        profile.skin
                    );
            }

            // メッセージ本体

            const content = document.createElement("div");

            content.className = "chat-content";

            const name = document.createElement("div");

            name.className = "chat-name";

            name.textContent =
                profile.name +
                (data.uid === uid ? "（自分）" : "");

            const text = document.createElement("div");

            text.className = "chat-text";
            text.textContent = data.text;

            content.appendChild(name);
            content.appendChild(text);

            message.appendChild(avatar);
            message.appendChild(content);

            container.appendChild(message);
        }

        container.scrollTop = container.scrollHeight;
    }

    // チャット開始

    function start() {

        if (unsubscribe) unsubscribe();

        const roomId = getRoomId();

        if (!roomId) return;

        chatRef = ref(
            db,
            `rooms/${roomId}/chat`
        );

        history = [];

        $("chatMessages").innerHTML = "";

        $("chatStatus").textContent =
            "相手と自由に会話できます";

        $("chatStatus").classList.remove("error");

        const chatQuery = query(
            chatRef,
            limitToLast(50)
        );

        unsubscribe = onValue(
            chatQuery,
            snapshot => {

                history = [];

                snapshot.forEach(child => {

                    const data = child.val();

                    if (data) history.push(data);
                });

                render();
            },
            error => {

                showError(
                    "チャット接続エラー：" +
                    error.message
                );
            }
        );
    }

    // ミュート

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

    // チャット送信

    async function send() {

        const state = getState();
        const uid = getUid();

        if (
            !state ||
            !chatRef ||
            busy ||
            state.departedUid
        ) return;

        const isMineSide = state.mineUid === uid;
        const isMoveSide = state.moveUid === uid;

        if (!isMineSide && !isMoveSide) return;

        const input = $("chatInput");
        const text = input.value.trim();

        if (!text) return;

        if (text.length > 100) {

            showError(
                "100文字以内で入力してください"
            );

            return;
        }

        if (containsURL(text)) {

            showError(
                "URLを含むメッセージは送信できません"
            );

            return;
        }

        if (Date.now() - lastChatTime < 1000) {

            showError(
                "少し待ってから送信してください"
            );

            return;
        }

        busy = true;

        $("chatSend").disabled = true;

        try {

            await push(chatRef, {

                uid,

                role: isMineSide
                    ? "地雷側"
                    : "移動側",

                text,

                time: serverTimestamp()
            });

            lastChatTime = Date.now();

            if (input.value.trim() === text) {
                input.value = "";
            }

            $("chatStatus").textContent = "";

            $("chatStatus").classList.remove("error");

            input.focus();

        } catch (error) {

            showError(
                "送信失敗：" + error.message
            );

        } finally {

            busy = false;

            $("chatSend").disabled = false;
        }
    }

    // チャットリセット

    function reset() {

        if (unsubscribe) unsubscribe();

        unsubscribe = null;
        chatRef = null;

        history = [];
        muted = false;
        busy = false;
        lastChatTime = 0;

        $("muteButton").textContent =
            "🔊 ミュート";

        $("muteButton").classList.remove("muted");

        $("chatMessages").innerHTML = "";
        $("chatInput").value = "";

        $("chatStatus").textContent = "";

        $("chatStatus").classList.remove("error");

        $("chatSend").disabled = false;
    }

    // ボタン・入力イベント

    $("muteButton").onclick = toggleMute;

    $("chatSend").onclick = send;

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

    // script.jsとの連携

    return {

        start,
        reset,
        render,

        get active() {
            return chatRef !== null;
        },

        get busy() {
            return busy;
        }
    };
}