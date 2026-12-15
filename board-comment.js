
/* ========================================
   MINE MIND
   BOARD COMMENT v1
======================================== */

const COMMENT_DURATION = 2000;
const MAX_COMMENTS = 5;


// ========================================
// 盤面コメント管理
// ========================================

export function createBoardComment({

    getLanguage = () => "ja"

} = {}) {

    const board =
        document.getElementById("board");

    let layer = null;

    let comments = [];

    let nextId = 0;

    let resizeObserver = null;


    // ====================================
    // 言語判定
    // ====================================

    function tr(ja, en) {

        return getLanguage() === "en"
            ? en
            : ja;
    }


    // ====================================
    // コメントレイヤー生成
    // ====================================

    function ensureLayer() {

        if (!board) return null;

        if (!layer) {

            layer =
                document.createElement("div");

            layer.id = "boardCommentLayer";

            layer.setAttribute(
                "aria-hidden",
                "true"
            );
        }

        if (layer.parentElement !== board) {

            board.appendChild(layer);
        }

        return layer;
    }


    // ====================================
    // 座標からマスを取得
    // ====================================

    function getCell(x, y) {

        if (
            !Number.isInteger(x) ||
            !Number.isInteger(y) ||
            x < 0 ||
            x > 7 ||
            y < 0 ||
            y > 9
        ) return null;

        const cells =
            board.querySelectorAll(".cell");

        const index =
            (9 - y) * 8 + x;

        return cells[index] || null;
    }


    // ====================================
    // コメント削除
    // ====================================

    function remove(id) {

        const index = comments.findIndex(
            comment => comment.id === id
        );

        if (index === -1) return;

        const comment = comments[index];

        clearTimeout(comment.timer);

        if (comment.anchor) {

            comment.anchor.remove();
        }

        comments.splice(index, 1);
    }


    // ====================================
    // コメント位置更新
    // ====================================

    function updatePosition(comment) {

        const currentLayer = ensureLayer();

        if (!currentLayer) return;

        const cell = getCell(
            comment.x,
            comment.y
        );

        if (!cell) {

            comment.anchor.hidden = true;

            return;
        }

        const layerRect =
            currentLayer.getBoundingClientRect();

        const cellRect =
            cell.getBoundingClientRect();

        if (
            cellRect.width === 0 ||
            cellRect.height === 0
        ) {

            comment.anchor.hidden = true;

            return;
        }

        comment.anchor.hidden = false;

        const below =
            comment.y === 9;

        const x =
            cellRect.left -
            layerRect.left +
            cellRect.width / 2;

        const y =
            below
                ? cellRect.bottom -
                  layerRect.top
                : cellRect.top -
                  layerRect.top;

        comment.anchor.style.left =
            x + "px";

        comment.anchor.style.top =
            y + "px";

        comment.element.classList.toggle(
            "below",
            below
        );

        comment.element.classList.toggle(
            "align-left",
            comment.x === 0
        );

        comment.element.classList.toggle(
            "align-right",
            comment.x === 7
        );
    }


    // ====================================
    // 全コメント位置更新
    // ====================================

    function updatePositions() {

        if (!board) return;

        if (comments.length === 0) return;

        ensureLayer();

        for (const comment of [...comments]) {

            if (Date.now() >= comment.expiresAt) {

                remove(comment.id);

                continue;
            }

            updatePosition(comment);
        }
    }


    // ====================================
    // コメント表示
    // ====================================

    function show({

        x,

        y,

        text,

        type = "chat",

        duration = COMMENT_DURATION

    } = {}) {

        if (!board) return null;

        if (
            typeof text !== "string" ||
            !text.trim()
        ) return null;

        if (!getCell(x, y)) return null;

        const currentLayer = ensureLayer();

        if (!currentLayer) return null;

        const safeDuration =
            Number.isFinite(duration)
                ? Math.max(
                    500,
                    Math.min(5000, duration)
                )
                : COMMENT_DURATION;


        // 同じマスの古いコメントを削除

        for (const comment of [...comments]) {

            if (
                comment.x === x &&
                comment.y === y
            ) {

                remove(comment.id);
            }
        }


        // 表示数制限

        while (
            comments.length >= MAX_COMMENTS
        ) {

            remove(comments[0].id);
        }


        // 位置管理用の要素

        const anchor =
            document.createElement("div");

        anchor.className =
            "board-comment-anchor";


        // コメント本体

        const element =
            document.createElement("div");

        element.className =
            "board-comment";

        if (type === "mine") {

            element.classList.add(
                "mine-comment"
            );

        } else if (type === "move") {

            element.classList.add(
                "move-comment"
            );

        } else {

            element.classList.add(
                "chat-comment"
            );
        }


        // HTMLとして解釈させない

        element.textContent =
            text.trim().slice(0, 100);

        element.style.animationDuration =
            safeDuration + "ms";

        anchor.appendChild(element);

        currentLayer.appendChild(anchor);

        const id = ++nextId;

        const comment = {

            id,

            x,

            y,

            type,

            anchor,

            element,

            expiresAt:
                Date.now() + safeDuration,

            timer: null
        };

        comments.push(comment);

        updatePosition(comment);


        // 一定時間後に削除

        comment.timer = setTimeout(
            () => {

                remove(id);
            },
            safeDuration
        );

        return id;
    }


    // ====================================
    // 地雷設置コメント
    //
    // 設置側の端末からのみ呼び出す
    // ====================================

    function showMine(x, y) {

        return show({

            x,

            y,

            text: tr(
                "置いた！",
                "Placed!"
            ),

            type: "mine"
        });
    }


    // ====================================
    // 地雷取り消しコメント
    // ====================================

    function showMineRemoved(x, y) {

        return show({

            x,

            y,

            text: tr(
                "取り消し",
                "Removed"
            ),

            type: "mine"
        });
    }


    // ====================================
    // 移動コメント
    // ====================================

    function showMove(x, y) {

        return show({

            x,

            y,

            text: tr(
                "移動！",
                "Moved!"
            ),

            type: "move"
        });
    }


    // ====================================
    // よろしくコメント
    // ====================================

    function showGreeting(x, y) {

        return show({

            x,

            y,

            text: tr(
                "よろしく！",
                "Good luck!"
            ),

            type: "chat"
        });
    }


    // ====================================
    // 自由入力コメント
    // ====================================

    function showChat(x, y, text) {

        return show({

            x,

            y,

            text,

            type: "chat"
        });
    }


    // ====================================
    // 盤面再描画後の復元
    // ====================================

    function render() {

        if (!board) return;

        if (comments.length === 0) return;

        const currentLayer = ensureLayer();

        if (!currentLayer) return;

        for (const comment of [...comments]) {

            if (Date.now() >= comment.expiresAt) {

                remove(comment.id);

                continue;
            }

            if (
                comment.anchor.parentElement !==
                currentLayer
            ) {

                currentLayer.appendChild(
                    comment.anchor
                );
            }
        }

        updatePositions();
    }


    // ====================================
    // 全コメント削除
    // ====================================

    function clear() {

        for (const comment of [...comments]) {

            remove(comment.id);
        }

        comments = [];

        if (layer) {

            layer.remove();
        }

        layer = null;
    }


    // ====================================
    // 画面サイズ変更
    // ====================================

    if (
        board &&
        typeof ResizeObserver !== "undefined"
    ) {

        resizeObserver =
            new ResizeObserver(() => {

                updatePositions();
            });

        resizeObserver.observe(board);
    }

    window.addEventListener(
        "resize",
        updatePositions
    );


    // ====================================
    // 管理終了
    // ====================================

    function destroy() {

        clear();

        if (resizeObserver) {

            resizeObserver.disconnect();

            resizeObserver = null;
        }

        window.removeEventListener(
            "resize",
            updatePositions
        );
    }


    // ====================================
    // 外部連携
    // ====================================

    return {

        show,

        showMine,

        showMineRemoved,

        showMove,

        showGreeting,

        showChat,

        render,

        clear,

        destroy
    };
}
