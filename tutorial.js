
(() => {

    const $ = id => document.getElementById(id);

    let currentStep = 0;

    let timers = [];

    const MAX_STAMINA = 5;

    const reducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
    ).matches;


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
    // 日本語・英語
    // =========================

    const translations = {

        ja: {

            back: "← 戻る",
            previous: "← 前へ",
            next: "次へ →",
            finish: "タイトルへ",
            replay: "↻ もう一度再生",
            stamina: "スタミナ",

            mineRole: "地雷側",
            moveRole: "移動側",

            mineDescription:
                "相手がどこで止まるかを予測し、地雷で倒そう。",

            moveDescription:
                "見えない地雷を回避しながら、ゴールを目指そう。",

            placing: "地雷を設置中...",
            placed: "地雷設置完了",
            hidden: "移動側には地雷が見えない",

            vertical: "縦移動：スタミナ -2",
            horizontal: "横移動：スタミナ -1",

            passing: "地雷の上を通過",
            safe: "通過しただけならセーフ！",

            endTurn: "ターン終了",
            survived: "生存！ 次のターンへ",

            hitMine: "地雷の上でターン終了",
            defeated: "ラウンド終了",

            goal: "ゴール到達！",

            steps: [

                {
                    title: "2つの役割",

                    description:
                        "MINE MINDは、地雷側と移動側に分かれて戦う1対1の心理戦ゲームです。\n" +
                        "1試合は2ラウンドで構成されます。"
                },

                {
                    title: "地雷を設置する",

                    description:
                        "地雷側は毎ターン、地雷を2個設置します。\n" +
                        "スタート、ゴール、移動側が現在いるマスには設置できません。\n" +
                        "設置された地雷は移動側には見えません。"
                },

                {
                    title: "スタミナと移動",

                    description:
                        "移動側は毎ターン5のスタミナを持ちます。\n" +
                        "縦移動は2、横移動は1を消費します。\n" +
                        "後退はできますが、斜め移動はできません。\n" +
                        "ターン開始地点で移動を終了することはできません。"
                },

                {
                    title: "地雷の上を通過する",

                    description:
                        "地雷の上を通過しただけではラウンドは終了しません。\n" +
                        "地雷が爆発するのはターン終了時です。"
                },

                {
                    title: "安全な場所で止まる",

                    description:
                        "1マス以上移動すると、自分でターンを終了できます。\n" +
                        "スタミナが0になると自動的に終了します。\n" +
                        "安全なマスで終了すれば生存し、地雷は爆発して消えます。\n" +
                        "安全に終了した地点が到達記録になります。"
                },

                {
                    title: "地雷の上で止まる",

                    description:
                        "ターン終了時に地雷の上にいると、ラウンドが終了します。\n" +
                        "爆死したターンの移動はすべて無効になります。\n" +
                        "最後に安全にターンを終了した地点が到達記録になります。"
                },

                {
                    title: "ゴールを目指す",

                    description:
                        "移動側がゴールの列に到達すると、ラウンドが終了します。\n" +
                        "ゴールに到達した場合は最高記録の9になります。"
                },

                {
                    title: "役割交代と最終勝敗",

                    description:
                        "第1ラウンド終了後、自動で役割を交代します。\n" +
                        "第2ラウンド終了後、お互いの確定到達記録を比較します。\n" +
                        "ゴールに近い方が勝利。同じ行なら引き分けです。\n" +
                        "10秒以内に両者が再戦を選択すると、次の試合が始まります。"
                }
            ]
        },

        en: {

            back: "← BACK",
            previous: "← PREVIOUS",
            next: "NEXT →",
            finish: "TITLE",
            replay: "↻ REPLAY",
            stamina: "STAMINA",

            mineRole: "MINE SETTER",
            moveRole: "RUNNER",

            mineDescription:
                "Predict where your opponent will stop and eliminate them with mines.",

            moveDescription:
                "Avoid hidden mines and reach the goal.",

            placing: "PLACING MINES...",
            placed: "MINES PLACED",
            hidden: "MINES ARE HIDDEN FROM THE RUNNER",

            vertical: "VERTICAL MOVE: -2",
            horizontal: "HORIZONTAL MOVE: -1",

            passing: "CROSSING A MINE",
            safe: "SAFE TO PASS THROUGH!",

            endTurn: "END TURN",
            survived: "SURVIVED! NEXT TURN",

            hitMine: "TURN ENDED ON A MINE",
            defeated: "ROUND COMPLETE",

            goal: "GOAL REACHED!",

            steps: [

                {
                    title: "TWO ROLES",

                    description:
                        "MINE MIND is a 1v1 psychological strategy game.\n" +
                        "Each match consists of two rounds."
                },

                {
                    title: "PLACE YOUR MINES",

                    description:
                        "The Mine Setter places two mines each turn.\n" +
                        "Mines cannot be placed on the start row, goal row, or the Runner's current tile.\n" +
                        "The mines are hidden from the Runner."
                },

                {
                    title: "STAMINA AND MOVEMENT",

                    description:
                        "The Runner starts each turn with 5 stamina.\n" +
                        "Vertical movement costs 2. Horizontal movement costs 1.\n" +
                        "Moving backward is allowed, but diagonal movement is not.\n" +
                        "You cannot end your turn on the tile where your turn started."
                },

                {
                    title: "CROSSING MINES",

                    description:
                        "You can safely move across a mine.\n" +
                        "Mines explode when your turn ends."
                },

                {
                    title: "END YOUR TURN SAFELY",

                    description:
                        "You can end your turn after moving at least one tile.\n" +
                        "Your turn ends automatically when stamina reaches zero.\n" +
                        "Stop on a safe tile to survive. All mines explode and disappear.\n" +
                        "Your score is updated when you safely end your turn."
                },

                {
                    title: "STOPPING ON A MINE",

                    description:
                        "Ending your turn on a mine ends the round.\n" +
                        "All movement during that turn is invalidated.\n" +
                        "Your score is the row where you last safely ended a turn."
                },

                {
                    title: "REACH THE GOAL",

                    description:
                        "Reaching the goal ends the round.\n" +
                        "The goal row gives the maximum score of 9."
                },

                {
                    title: "SWAP ROLES AND MATCH RESULT",

                    description:
                        "Roles automatically swap after the first round.\n" +
                        "After both rounds, the player with the confirmed score closest to the goal wins.\n" +
                        "Equal scores result in a draw.\n" +
                        "Both players must select Rematch within 10 seconds to start another match."
                }
            ]
        }
    };

    function lang() {

        return translations[getLanguage()]
            || translations.en;
    }


    // =========================
    // アニメーション管理
    // =========================

    function clearAnimations() {

        timers.forEach(clearTimeout);

        timers = [];
    }

    function later(callback, delay) {

        timers.push(

            setTimeout(

                callback,

                reducedMotion
                    ? delay * 0.5
                    : delay
            )
        );
    }

    function setStatus(text) {

        $("tutorialAnimationStatus").textContent =
            text;
    }


    // =========================
    // 盤面
    // =========================

    function drawBoard(options = {}) {

        const {
            player = null,
            mines = [],
            explosions = [],
            path = [],
            goal = false,
            defeated = false,
            safePosition = null
        } = options;

        const board = $("tutorialBoard");

        board.innerHTML = "";

        for (let y = 4; y >= 0; y--) {

            for (let x = 0; x < 8; x++) {

                const cell =
                    document.createElement("div");

                cell.className = "tutorialCell";

                if (
                    currentStep === 6 &&
                    y === 4
                ) {

                    cell.classList.add("goalCell");
                }

                if (
                    currentStep !== 6 &&
                    y === 0
                ) {

                    cell.classList.add("startCell");
                }

                const isPath = path.some(

                    p => p.x === x && p.y === y
                );

                const isMine = mines.some(

                    m => m.x === x && m.y === y
                );

                const isExplosion = explosions.some(

                    m => m.x === x && m.y === y
                );

                const isPlayer =

                    player &&

                    player.x === x &&

                    player.y === y;

                const isSafePosition =

                    safePosition &&

                    safePosition.x === x &&

                    safePosition.y === y;

                if (isPath) {

                    cell.classList.add("pathCell");
                }

                if (isMine) {

                    cell.classList.add("mineCell");

                    cell.textContent = "💣";
                }

                if (isExplosion) {

                    cell.classList.add("explosionCell");

                    cell.textContent = "💥";
                }

                // 確定した安全地点

                if (isSafePosition) {

                    cell.style.background = "#287548";

                    cell.style.borderColor = "#8cf5a5";

                    cell.style.boxShadow =
                        "0 0 12px #68db8c60";

                    cell.textContent = "✓";
                }

                if (isPlayer && !defeated) {

                    cell.classList.add("playerCell");

                    cell.innerHTML = "";

                    const icon =
                        document.createElement("div");

                    icon.className = "tutorialPlayer";

                    cell.appendChild(icon);

                    if (goal) {

                        cell.classList.add("victoryCell");

                        cell.textContent = "🏆";
                    }
                }

                board.appendChild(cell);
            }
        }
    }


    // =========================
    // A〜Hの表示
    // =========================

    function createLabels() {

        $("tutorialBoardLabels").innerHTML = "";

        for (let i = 0; i < 8; i++) {

            const label =
                document.createElement("span");

            label.textContent =
                String.fromCharCode(65 + i);

            $("tutorialBoardLabels").appendChild(label);
        }
    }

    createLabels();


    // =========================
    // スタミナ
    // 最大5
    // 縦移動 -2
    // 横移動 -1
    // =========================

    function showStamina(value) {

        $("tutorialStaminaArea").hidden = false;

        $("tutorialStaminaLabel").textContent =
            lang().stamina;

        $("tutorialStaminaValue").textContent =
            value + " / " + MAX_STAMINA;

        const bar = $("tutorialStaminaBar");

        bar.innerHTML = "";

        for (let i = 0; i < MAX_STAMINA; i++) {

            const unit =
                document.createElement("div");

            unit.className = "tutorialStaminaUnit";

            if (i < value) {

                unit.classList.add("active");
            }

            bar.appendChild(unit);
        }
    }


    // =========================
    // STEP 1
    // 役割紹介
    // =========================

    function animateRoles() {

        $("tutorialRoles").hidden = false;

        $("tutorialMineRole").textContent =
            lang().mineRole;

        $("tutorialMoveRole").textContent =
            lang().moveRole;

        $("tutorialMineDescription").textContent =
            lang().mineDescription;

        $("tutorialMoveDescription").textContent =
            lang().moveDescription;
    }


    // =========================
    // STEP 2
    // 地雷設置
    // =========================

    function animateMinePlacement() {

        const player = { x: 3, y: 0 };

        const mine1 = { x: 3, y: 2 };

        const mine2 = { x: 5, y: 1 };

        drawBoard({ player });

        setStatus(lang().placing);

        later(() => {

            drawBoard({

                player,

                mines: [mine1]
            });

        }, 700);

        later(() => {

            drawBoard({

                player,

                mines: [mine1, mine2]
            });

            setStatus(lang().placed);

        }, 1400);

        later(() => {

            drawBoard({ player });

            setStatus(lang().hidden);

        }, 2700);
    }


    // =========================
    // STEP 3
    // スタミナ
    // =========================

    function animateStamina() {

        const start = { x: 3, y: 0 };

        const first = { x: 3, y: 1 };

        const second = { x: 4, y: 1 };

        const third = { x: 4, y: 2 };

        drawBoard({ player: start });

        showStamina(MAX_STAMINA);

        later(() => {

            drawBoard({

                player: first,

                path: [start]
            });

            showStamina(3);

            setStatus(lang().vertical);

        }, 800);

        later(() => {

            drawBoard({

                player: second,

                path: [start, first]
            });

            showStamina(2);

            setStatus(lang().horizontal);

        }, 1700);

        later(() => {

            drawBoard({

                player: third,

                path: [start, first, second]
            });

            showStamina(0);

            setStatus(lang().vertical);

        }, 2600);

        later(() => {

            setStatus(lang().endTurn);

        }, 3500);
    }


    // =========================
    // STEP 4
    // 地雷通過
    // =========================

    function animatePassingMine() {

        const start = { x: 3, y: 0 };

        const mine = { x: 3, y: 1 };

        const safeTile = { x: 4, y: 1 };

        const secondMine = { x: 6, y: 2 };

        drawBoard({

            player: start,

            mines: [mine, secondMine]
        });

        showStamina(MAX_STAMINA);

        later(() => {

            drawBoard({

                player: mine,

                mines: [mine, secondMine],

                path: [start]
            });

            showStamina(3);

            setStatus(lang().passing);

        }, 900);

        later(() => {

            drawBoard({

                player: safeTile,

                mines: [mine, secondMine],

                path: [start, mine]
            });

            showStamina(2);

            setStatus(lang().safe);

        }, 2000);
    }


    // =========================
    // STEP 5
    // 安全にターン終了
    // =========================

    function animateSurvival() {

        const start = { x: 3, y: 0 };

        const first = { x: 3, y: 1 };

        const safeTile = { x: 4, y: 1 };

        const mines = [

            { x: 3, y: 2 },

            { x: 5, y: 1 }
        ];

        drawBoard({

            player: start,

            mines
        });

        showStamina(MAX_STAMINA);

        later(() => {

            drawBoard({

                player: first,

                mines,

                path: [start]
            });

            showStamina(3);

        }, 700);

        later(() => {

            drawBoard({

                player: safeTile,

                mines,

                path: [start, first]
            });

            showStamina(2);

            setStatus(lang().endTurn);

        }, 1400);

        later(() => {

            drawBoard({

                player: safeTile,

                explosions: mines
            });

        }, 2300);

        later(() => {

            drawBoard({

                player: safeTile,

                safePosition: safeTile
            });

            showStamina(MAX_STAMINA);

            setStatus(

                tr(
                    "生存！ 到達記録：1 / 9",
                    "SURVIVED! CONFIRMED SCORE: 1 / 9"
                )
            );

        }, 3400);
    }


    // =========================
    // STEP 6
    // 爆死と到達記録
    // =========================

    function animateDefeat() {

        const start = { x: 3, y: 0 };

        const safeTile = { x: 3, y: 1 };

        const first = { x: 3, y: 2 };

        const mine = { x: 3, y: 3 };

        const secondMine = { x: 5, y: 2 };

        const firstTurnMines = [

            { x: 5, y: 1 },

            { x: 6, y: 3 }
        ];

        const secondTurnMines = [

            mine,

            secondMine
        ];

        // 最初のターン

        drawBoard({

            player: start,

            mines: firstTurnMines
        });

        showStamina(MAX_STAMINA);

        setStatus("TURN 1");


        // 1マス目まで移動

        later(() => {

            drawBoard({

                player: safeTile,

                mines: firstTurnMines,

                path: [start]
            });

            showStamina(3);

            setStatus(lang().endTurn);

        }, 700);


        // 安全に終了

        later(() => {

            drawBoard({

                player: safeTile,

                explosions: firstTurnMines,

                safePosition: safeTile
            });

            setStatus(

                tr(
                    "安全に終了：到達記録1",
                    "SAFE TURN END: SCORE 1"
                )
            );

        }, 1400);


        // 次のターン開始

        later(() => {

            drawBoard({

                player: safeTile,

                mines: secondTurnMines,

                safePosition: safeTile
            });

            showStamina(MAX_STAMINA);

            setStatus("TURN 2");

        }, 2300);


        // 2マス目まで移動

        later(() => {

            drawBoard({

                player: first,

                mines: secondTurnMines,

                safePosition: safeTile
            });

            showStamina(3);

        }, 3100);


        // 3マス目の地雷へ移動

        later(() => {

            drawBoard({

                player: mine,

                mines: secondTurnMines,

                safePosition: safeTile,

                path: [first]
            });

            showStamina(1);

            setStatus(lang().hitMine);

        }, 3900);


        // 爆死

        later(() => {

            drawBoard({

                player: mine,

                explosions: secondTurnMines,

                safePosition: safeTile,

                defeated: true
            });

            setStatus(

                tr(
                    "爆死！ このターンの移動は無効",
                    "ELIMINATED! THIS TURN DOES NOT COUNT"
                )
            );

        }, 4700);


        // 最終到達記録

        later(() => {

            drawBoard({

                safePosition: safeTile
            });

            $("tutorialStaminaArea").hidden = true;

            setStatus(

                tr(
                    "最終到達記録：1 / 9",
                    "FINAL SCORE: 1 / 9"
                )
            );

        }, 5800);
    }


    // =========================
    // STEP 7
    // ゴール到達
    // =========================

    function animateVictory() {

        const start = { x: 3, y: 2 };

        const first = { x: 3, y: 3 };

        const goal = { x: 3, y: 4 };

        const mines = [

            { x: 2, y: 3 },

            { x: 5, y: 2 }
        ];

        drawBoard({

            player: start,

            mines
        });

        showStamina(MAX_STAMINA);

        later(() => {

            drawBoard({

                player: first,

                mines,

                path: [start]
            });

            showStamina(3);

        }, 800);

        later(() => {

            drawBoard({

                player: goal,

                mines,

                path: [start, first],

                goal: true
            });

            showStamina(1);

            setStatus(lang().goal);

        }, 1700);

        later(() => {

            setStatus(

                tr(
                    "到達記録：9 / 9",
                    "FINAL SCORE: 9 / 9"
                )
            );

        }, 2500);
    }


    // =========================
    // STEP 8
    // 役割交代と最終結果
    // =========================

    function animateMatchResult() {

        $("tutorialRematch").hidden = false;

        const heading = $("tutorialRematchTitle");

        const left = $("tutorialSameRole");

        const right = $("tutorialSwapRole");

        left.style.whiteSpace = "pre-line";

        right.style.whiteSpace = "pre-line";

        left.style.flex = "1";

        right.style.flex = "1";

        heading.textContent = "ROUND 1";

        left.textContent =

            tr(
                "あなた\n💣 地雷側",
                "YOU\n💣 MINE SETTER"
            );

        right.textContent =

            tr(
                "相手\n♟ 移動側",
                "OPPONENT\n♟ RUNNER"
            );

        later(() => {

            heading.textContent =

                tr(
                    "自動で役割交代",
                    "AUTOMATIC ROLE SWAP"
                );

        }, 1200);

        later(() => {

            heading.textContent = "ROUND 2";

            left.textContent =

                tr(
                    "あなた\n♟ 移動側",
                    "YOU\n♟ RUNNER"
                );

            right.textContent =

                tr(
                    "相手\n💣 地雷側",
                    "OPPONENT\n💣 MINE SETTER"
                );

        }, 2300);

        later(() => {

            heading.textContent = "MATCH RESULT";

            left.textContent =

                tr(
                    "あなた\n7 / 9",
                    "YOU\n7 / 9"
                );

            right.textContent =

                tr(
                    "相手\n4 / 9",
                    "OPPONENT\n4 / 9"
                );

            setStatus(

                tr(
                    "ゴールに近いあなたの勝利！",
                    "YOU WIN!"
                )
            );

        }, 4000);
    }


    // =========================
    // ステップ描画
    // =========================

    function renderTutorial() {

        clearAnimations();

        const language = lang();

        $("tutorialBack").textContent =
            language.back;

        $("tutorialPrevious").textContent =
            language.previous;

        $("tutorialReplay").textContent =
            language.replay;

        $("tutorialNext").textContent =

            currentStep === 7
                ? language.finish
                : language.next;

        $("tutorialLanguage").textContent =

            tr(
                "JP / EN",
                "EN / JP"
            );

        $("tutorialLanguage").setAttribute(

            "aria-label",

            tr(
                "英語に切り替える",
                "Switch to Japanese"
            )
        );

        $("tutorialLanguage").title =

            tr(
                "英語に切り替える",
                "Switch to Japanese"
            );

        $("tutorialStepNumber").textContent =

            "STEP " +

            String(currentStep + 1).padStart(2, "0");

        $("tutorialTitle").textContent =

            language.steps[currentStep].title;

        $("tutorialDescription").textContent =

            language.steps[currentStep].description;

        $("tutorialPage").textContent =

            (currentStep + 1) + " / 8";

        $("tutorialPrevious").disabled =

            currentStep === 0;

        $("tutorialRoles").hidden = true;

        $("tutorialBoardArea").hidden = true;

        $("tutorialRematch").hidden = true;

        $("tutorialStaminaArea").hidden = true;

        $("tutorialAnimationStatus").textContent = "";

        $("tutorialReplay").hidden =

            currentStep === 0;

        const progress = $("tutorialProgress");

        progress.innerHTML = "";

        for (let i = 0; i < 8; i++) {

            const part =
                document.createElement("div");

            part.className = "tutorialProgressPart";

            if (i < currentStep) {

                part.classList.add("completed");

            } else if (i === currentStep) {

                part.classList.add("current");
            }

            progress.appendChild(part);
        }

        if (
            currentStep >= 1 &&
            currentStep <= 6
        ) {

            $("tutorialBoardArea").hidden = false;
        }

        switch (currentStep) {

            case 0:
                animateRoles();
                break;

            case 1:
                animateMinePlacement();
                break;

            case 2:
                animateStamina();
                break;

            case 3:
                animatePassingMine();
                break;

            case 4:
                animateSurvival();
                break;

            case 5:
                animateDefeat();
                break;

            case 6:
                animateVictory();
                break;

            case 7:
                animateMatchResult();
                break;
        }
    }


    // =========================
    // 開く・閉じる
    // =========================

    function openTutorial() {

        currentStep = 0;

        $("titleMessage").textContent = "";

        $("tutorialScreen").hidden = false;

        $("tutorialScreen").scrollTop = 0;

        renderTutorial();
    }

    function closeTutorial() {

        clearAnimations();

        $("tutorialScreen").hidden = true;
    }

    $("howToPlay").onclick = openTutorial;

    $("tutorialBack").onclick = closeTutorial;


    // =========================
    // 言語切り替え
    // =========================

    $("tutorialLanguage").onclick = () => {

        if (window.MineLanguage) {

            window.MineLanguage.toggle();

        } else {

            $("languageButton").click();

            renderTutorial();
        }
    };


    // =========================
    // 共通言語変更イベント
    // =========================

    window.addEventListener(

        "mine-language-change",

        () => {

            if (!$("tutorialScreen").hidden) {

                renderTutorial();
            }
        }
    );


    // =========================
    // 前へ
    // =========================

    $("tutorialPrevious").onclick = () => {

        if (currentStep > 0) {

            currentStep--;

            renderTutorial();
        }
    };


    // =========================
    // 次へ
    // =========================

    $("tutorialNext").onclick = () => {

        if (currentStep < 7) {

            currentStep++;

            renderTutorial();

        } else {

            closeTutorial();
        }
    };


    // =========================
    // 再生
    // =========================

    $("tutorialReplay").onclick = () => {

        renderTutorial();
    };


    // =========================
    // ESCキー
    // =========================

    document.addEventListener(

        "keydown",

        event => {

            if (
                event.key === "Escape" &&
                !$("tutorialScreen").hidden
            ) {

                closeTutorial();
            }
        }
    );

})();
