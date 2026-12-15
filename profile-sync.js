
import {
    db,
    ref,
    set,
    onValue
} from "./firebase.js?v=1";

export function createProfileSync({
    getUid,
    getState,
    onUpdate,
    onError,
    getLanguage = () =>
        window.MineLanguage?.get?.()
        ?? (
            document.documentElement.lang === "ja"
                ? "ja"
                : "en"
        )
}) {

    const profileCache = new Map();
    const profileListeners = new Map();

    let saveQueue = Promise.resolve();


    // ========================================
    // 共通言語管理
    // ========================================

    function tr(ja, en) {

        return getLanguage() === "ja"
            ? ja
            : en;
    }


    // ========================================
    // 自分のプロフィール保存
    // ========================================

    function saveMyProfile() {

        const uid = getUid();

        if (!uid || !window.MineProfile) {

            return Promise.resolve();
        }

        const profile = window.MineProfile.get();

        profileCache.set(uid, profile);

        saveQueue = saveQueue

            .catch(() => {})

            .then(async () => {

                await set(
                    ref(db, `profiles/${uid}`),
                    {
                        name: profile.name,
                        skin: profile.skin
                    }
                );

            })

            .catch(error => {

                console.error(
                    "Profile save error:",
                    error
                );

                onError?.(
                    tr(
                        "プロフィールの同期に失敗しました",
                        "Failed to synchronize your profile."
                    )
                );
            });

        return saveQueue;
    }


    // ========================================
    // プレイヤーのプロフィール取得
    // ========================================

    function getPlayerProfile(playerUid) {

        if (!playerUid) {

            return {
                name: tr(
                    "参加待ち...",
                    "WAITING..."
                ),
                skin: "pawn"
            };
        }

        if (
            playerUid === getUid() &&
            window.MineProfile
        ) {

            return window.MineProfile.get();
        }

        return profileCache.get(playerUid) || {
            name: "PLAYER",
            skin: "pawn"
        };
    }


    // ========================================
    // プロフィール監視解除
    // ========================================

    function stopProfileListeners() {

        for (const unsubscribe of
            profileListeners.values()) {

            unsubscribe();
        }

        profileListeners.clear();

        profileCache.clear();
    }


    // ========================================
    // 対戦相手のプロフィール監視
    // ========================================

    function watchMatchProfiles() {

        const state = getState();

        const uid = getUid();

        if (
            !state ||
            !uid ||
            !window.MineProfile
        ) return;

        const players = new Set(
            [
                state.mineUid,
                state.moveUid
            ].filter(Boolean)
        );


        // 不要な監視を解除

        for (const [
            playerUid,
            unsubscribe
        ] of profileListeners) {

            if (!players.has(playerUid)) {

                unsubscribe();

                profileListeners.delete(
                    playerUid
                );

                profileCache.delete(
                    playerUid
                );
            }
        }


        // 相手のプロフィールを監視

        for (const playerUid of players) {

            if (playerUid === uid) continue;

            if (
                profileListeners.has(playerUid)
            ) continue;

            const unsubscribe = onValue(

                ref(
                    db,
                    `profiles/${playerUid}`
                ),

                snapshot => {

                    const currentState = getState();

                    if (
                        !currentState ||
                        (
                            currentState.mineUid !== playerUid &&
                            currentState.moveUid !== playerUid
                        )
                    ) return;

                    profileCache.set(

                        playerUid,

                        window.MineProfile.normalize(
                            snapshot.val()
                        )
                    );

                    onUpdate?.();
                },

                error => {

                    console.error(
                        "Profile read error:",
                        error
                    );
                }
            );

            profileListeners.set(
                playerUid,
                unsubscribe
            );
        }
    }


    // ========================================
    // 外部公開
    // ========================================

    return {

        saveMyProfile,

        getPlayerProfile,

        stopProfileListeners,

        watchMatchProfiles

    };
}
