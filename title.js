
const titleCanvas = document.getElementById("titleCanvas");
const titleCtx = titleCanvas.getContext("2d");

let titleWidth;
let titleHeight;

function resizeTitle() {
    titleWidth = titleCanvas.width = window.innerWidth;
    titleHeight = titleCanvas.height = window.innerHeight;
}

resizeTitle();

window.addEventListener("resize", resizeTitle);

let titleSeed = 178;

function titleRandom() {
    titleSeed = titleSeed * 16807 % 2147483647;
    return titleSeed / 2147483647;
}


// ========================================
// 盤面生成
// ========================================

const titleTiles = [];

for (let z = 0; z < 10; z++) {

    for (let x = 0; x < 8; x++) {

        titleTiles.push({
            x: x,
            z: z,
            fall: titleRandom() < 0.12,
            phase: titleRandom() * 22,
            tone: titleRandom()
        });

    }
}


// ========================================
// 背景の火の粉
// ========================================

const titleDust = [];

for (let i = 0; i < 85; i++) {

    titleDust.push({
        x: titleRandom(),
        y: titleRandom(),
        size: titleRandom() * 1.6 + 0.3,
        speed: titleRandom() * 0.015 + 0.003
    });
}

let titleShift = 0;
let titleTarget = 0;

window.addEventListener("pointermove", event => {

    titleTarget =
        (event.clientX - titleWidth / 2) * 0.07;
});

document.getElementById("titleScreen")
    .addEventListener("pointerleave", () => {

        titleTarget = 0;
    });


// ========================================
// 多角形描画
// ========================================

function titlePolygon(points, fill, stroke) {

    titleCtx.beginPath();

    points.forEach(([x, y], i) => {

        if (i === 0) {

            titleCtx.moveTo(x, y);

        } else {

            titleCtx.lineTo(x, y);
        }
    });

    titleCtx.closePath();

    titleCtx.fillStyle = fill;

    titleCtx.fill();

    if (stroke) {

        titleCtx.strokeStyle = stroke;

        titleCtx.lineWidth = 0.7;

        titleCtx.stroke();
    }
}

const titleReducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
).matches;


// ========================================
// 爆発演出
// ========================================

let explosions = [];
let nextExplosion = 2;
let screenShake = 0;
let titleTime = 0;
let lastFrame = null;

function createExplosion(time) {

    const x =
        Math.floor(Math.random() * 6) + 1;

    const z =
        Math.floor(Math.random() * 8) + 1;

    const particles = [];

    for (let i = 0; i < 65; i++) {

        const angle =
            Math.random() * Math.PI * 2;

        const speed =
            40 + Math.random() * 180;

        particles.push({

            vx: Math.cos(angle) * speed,

            vy: Math.sin(angle) * speed - 100,

            size: 1 + Math.random() * 4,

            life: 0.4 + Math.random() * 1.1,

            hue: 12 + Math.random() * 40
        });
    }

    explosions.push({

        x: x + 0.5,

        z: z + 0.5,

        start: time,

        particles: particles
    });

    screenShake = 5;
}


// ========================================
// 背景描画
// ========================================

function drawTitle(ms) {

    const active =
        document.body.classList.contains(
            "title-active"
        );

    if (!active) {

        lastFrame = null;

        requestAnimationFrame(drawTitle);

        return;
    }

    const dt = lastFrame === null
        ? 0
        : Math.min(
            (ms - lastFrame) / 1000,
            0.05
        );

    lastFrame = ms;

    if (!titleReducedMotion) {

        titleTime += dt;
    }

    const t = titleTime;

    const W = titleWidth;

    const H = titleHeight;

    const ctx = titleCtx;

    if (W <= 0 || H <= 0) {

        requestAnimationFrame(drawTitle);

        return;
    }

    titleShift +=
        (titleTarget - titleShift) * 0.025;


    // ====================================
    // 爆発の発生間隔
    // ====================================

    if (
        !titleReducedMotion &&
        t >= nextExplosion
    ) {

        createExplosion(t);

        nextExplosion =
            t + 2 + Math.random() * 3;
    }


    // ====================================
    // 画面の揺れ
    // ====================================

    screenShake *= Math.pow(0.01, dt);

    const shakeX =
        (Math.random() - 0.5) * screenShake;

    const shakeY =
        (Math.random() - 0.5) * screenShake;

    ctx.fillStyle = "#060609";

    ctx.fillRect(0, 0, W, H);


    // ====================================
    // 背景の赤い光
    // ====================================

    const bg = ctx.createRadialGradient(

        W * 0.5,

        H * 0.63,

        0,

        W * 0.5,

        H * 0.63,

        Math.max(W, H) * 0.8
    );

    bg.addColorStop(0, "#3b151c");

    bg.addColorStop(0.45, "#180e17");

    bg.addColorStop(1, "#060609");

    ctx.fillStyle = bg;

    ctx.fillRect(0, 0, W, H);


    // ====================================
    // 遠近法
    // ====================================

    function p(x, z, drop = 0) {

        const s =
            1 / (1 + z * 0.16);

        return [

            W / 2
                + (x - 4) * W * 0.17 * s
                + titleShift * s
                + shakeX,

            H * 0.91
                - z * H * 0.095 * s
                + drop * s
                + shakeY
        ];
    }


    // ====================================
    // 床の描画
    // ====================================

    for (const tile of [...titleTiles].reverse()) {

        const {
            x,
            z,
            fall,
            phase,
            tone
        } = tile;

        const cycle =
            (t + phase) % 22;

        const drop =
            fall && cycle > 17
                ? Math.pow(cycle - 17, 2) * 36
                : 0;

        const a = p(
            x + 0.04,
            z + 0.04,
            drop
        );

        const b = p(
            x + 0.96,
            z + 0.04,
            drop
        );

        const d = p(
            x + 0.04,
            z + 0.96,
            drop
        );

        const e = p(
            x + 0.96,
            z + 0.96,
            drop
        );

        const depth =
            19 / (1 + z * 0.16);

        const k =
            Math.floor(34 + tone * 20);


        // 爆発地点周辺を照らす

        let light = 0;

        for (const explosion of explosions) {

            const age =
                t - explosion.start;

            const distance = Math.hypot(

                x + 0.5 - explosion.x,

                z + 0.5 - explosion.z
            );

            light +=
                Math.max(0, 1 - age * 3)
                * Math.max(0, 1 - distance / 3)
                * 150;
        }


        // 床の側面

        titlePolygon(
            [
                a,
                b,
                [b[0], b[1] + depth],
                [a[0], a[1] + depth]
            ],

            "#111016",

            "#3a3038"
        );

        titlePolygon(
            [
                b,
                e,
                [e[0], e[1] + depth],
                [b[0], b[1] + depth]
            ],

            "#18141b",

            "#45343e"
        );


        // 床の表面

        titlePolygon(

            [a, b, e, d],

            `rgb(
                ${Math.min(255, k + light)},
                ${Math.min(255, k - 3 + light * 0.45)},
                ${Math.min(255, k + 4 + light * 0.12)}
            )`,

            "#72616b"
        );
    }


    // ====================================
    // 爆発の描画
    // ====================================

    for (const explosion of explosions) {

        const age =
            t - explosion.start;

        const [ex, ey] = p(

            explosion.x,

            explosion.z
        );

        const scale =
            1 / (1 + explosion.z * 0.16);

        const radius =
            (35 + age * 160) * scale;


        // 爆発の閃光

        if (age < 0.65) {

            const alpha =
                Math.max(0, 1 - age / 0.65);

            const flash =
                ctx.createRadialGradient(

                    ex,
                    ey,
                    0,

                    ex,
                    ey,
                    radius * 2
                );

            flash.addColorStop(
                0,
                `rgba(255,240,190,${alpha})`
            );

            flash.addColorStop(
                0.15,
                `rgba(255,170,40,${alpha * 0.9})`
            );

            flash.addColorStop(
                0.45,
                `rgba(255,60,0,${alpha * 0.6})`
            );

            flash.addColorStop(
                1,
                "rgba(255,0,0,0)"
            );

            ctx.fillStyle = flash;

            ctx.fillRect(

                ex - radius * 2,

                ey - radius * 2,

                radius * 4,

                radius * 4
            );
        }


        // 衝撃波

        if (age < 0.8) {

            ctx.save();

            ctx.translate(ex, ey);

            ctx.scale(1, 0.35);

            ctx.beginPath();

            ctx.arc(

                0,

                0,

                (10 + age * 280) * scale,

                0,

                Math.PI * 2
            );

            ctx.strokeStyle =
                `rgba(255,160,80,${1 - age / 0.8})`;

            ctx.lineWidth = 2;

            ctx.stroke();

            ctx.restore();
        }


        // 飛び散る火の粉

        for (const particle of explosion.particles) {

            if (age >= particle.life) continue;

            const alpha =
                1 - age / particle.life;

            const px =
                ex + particle.vx * age * scale;

            const py =
                ey
                + particle.vy * age * scale
                + 100 * age * age * scale;

            ctx.save();

            ctx.shadowBlur = 10;

            ctx.shadowColor = "#ff4500";

            ctx.fillStyle =
                `hsla(${particle.hue},100%,60%,${alpha})`;

            ctx.beginPath();

            ctx.arc(

                px,

                py,

                Math.max(
                    0.5,
                    particle.size * scale * alpha
                ),

                0,

                Math.PI * 2
            );

            ctx.fill();

            ctx.restore();
        }


        // 爆発後の煙

        if (age > 0.15 && age < 2.5) {

            const smokeRadius =
                (25 + age * 70) * scale;

            const smokeY =
                ey - age * 45 * scale;

            const smoke =
                ctx.createRadialGradient(

                    ex,
                    smokeY,
                    0,

                    ex,
                    smokeY,
                    smokeRadius
                );

            const alpha =
                Math.max(0, 1 - age / 2.5) * 0.35;

            smoke.addColorStop(
                0,
                `rgba(110,95,95,${alpha})`
            );

            smoke.addColorStop(
                1,
                "rgba(60,50,50,0)"
            );

            ctx.fillStyle = smoke;

            ctx.fillRect(

                ex - smokeRadius,

                smokeY - smokeRadius,

                smokeRadius * 2,

                smokeRadius * 2
            );
        }
    }


    // 終了した爆発を削除

    explosions = explosions.filter(

        explosion =>
            t - explosion.start < 2.5
    );


    // ====================================
    // 背景の霧
    // ====================================

    for (let i = 0; i < 4; i++) {

        const x =
            W * (i * 0.28)
            + Math.sin(t * 0.13 + i) * W * 0.15;

        const y =
            H * (0.54 + i * 0.1);

        const fog =
            ctx.createRadialGradient(

                x,
                y,
                0,

                x,
                y,
                W * 0.43
            );

        fog.addColorStop(
            0,
            "#b9a5b21a"
        );

        fog.addColorStop(
            1,
            "#b9a5b200"
        );

        ctx.fillStyle = fog;

        ctx.fillRect(0, 0, W, H);
    }


    // ====================================
    // 背景を漂う火の粉
    // ====================================

    for (const d of titleDust) {

        const y =
            ((d.y - t * d.speed) % 1 + 1) % 1;

        ctx.fillStyle =
            `rgba(226,129,116,${0.1 + d.size * 0.14})`;

        ctx.beginPath();

        ctx.arc(

            d.x * W
                + Math.sin(t * 0.3 + d.x * 15) * 14,

            y * H,

            d.size,

            0,

            Math.PI * 2
        );

        ctx.fill();
    }

    requestAnimationFrame(drawTitle);
}

requestAnimationFrame(drawTitle);


// ========================================
// 共通言語管理
// ========================================

// 既存ファイルとの互換性のため
// titleJapaneseも維持する

let titleJapanese =
    window.MineLanguage?.isJapanese() ?? false;


// ========================================
// タイトル翻訳
// ========================================

function titleTranslate(ja, en) {

    if (window.MineLanguage) {

        return window.MineLanguage.tr(
            ja,
            en
        );
    }

    return titleJapanese ? ja : en;
}


// ========================================
// タイトル画面の言語更新
// ========================================

function updateTitleLanguage() {

    if (window.MineLanguage) {

        titleJapanese =
            window.MineLanguage.isJapanese();
    }

    const languageButton =
        document.getElementById(
            "languageButton"
        );

    languageButton.textContent =
        titleTranslate(
            "JP / EN",
            "EN / JP"
        );

    languageButton.title =
        titleTranslate(
            "英語に切り替える",
            "Switch to Japanese"
        );

    languageButton.setAttribute(

        "aria-label",

        titleTranslate(
            "英語に切り替える",
            "Switch to Japanese"
        )
    );

    document.getElementById(
        "playOnline"
    ).textContent = titleTranslate(

        "オンライン対戦",

        "PLAY ONLINE"
    );

    document.getElementById(
        "playFriends"
    ).textContent = titleTranslate(

        "フレンド対戦",

        "PLAY WITH FRIENDS"
    );

    document.getElementById(
        "howToPlay"
    ).textContent = titleTranslate(

        "遊び方",

        "HOW TO PLAY"
    );

    document.getElementById(
        "settingsButton"
    ).textContent = titleTranslate(

        "設定",

        "SETTINGS"
    );

    document.documentElement.lang =
        titleJapanese ? "ja" : "en";

    document.getElementById(
        "titleMessage"
    ).textContent = "";
}


// ========================================
// 言語切り替えボタン
// ========================================

document.getElementById(
    "languageButton"
).onclick = () => {

    if (window.MineLanguage) {

        window.MineLanguage.toggle();

        updateTitleLanguage();

    } else {

        titleJapanese = !titleJapanese;

        updateTitleLanguage();
    }
};


// ========================================
// 言語変更イベント
// ========================================

window.addEventListener(

    "mine-language-change",

    () => {

        updateTitleLanguage();
    }
);


// ========================================
// フレンド対戦
// ========================================

document.getElementById(
    "playFriends"
).onclick = () => {

    document.body.classList.remove(
        "title-active"
    );

    document.getElementById(
        "titleMessage"
    ).textContent = "";
};


// ========================================
// タイトルに戻る
// ========================================

document.getElementById(
    "backToTitle"
).onclick = () => {

    document.body.classList.add(
        "title-active"
    );

    updateTitleLanguage();
};


// ========================================
// オンライン対戦
// ========================================

// 実際の処理はscript.jsで上書きされる

document.getElementById(
    "playOnline"
).onclick = () => {

    document.getElementById(
        "titleMessage"
    ).textContent = titleTranslate(

        "近日実装予定",

        "COMING SOON"
    );
};


// ========================================
// 遊び方
// ========================================

// 実際の処理はtutorial.jsで上書きされる

document.getElementById(
    "howToPlay"
).onclick = () => {

    document.getElementById(
        "titleMessage"
    ).textContent = titleTranslate(

        "近日実装予定",

        "COMING SOON"
    );
};


// ========================================
// 設定
// ========================================

// 実際の処理はprofile.jsで上書きされる

document.getElementById(
    "settingsButton"
).onclick = () => {

    document.getElementById(
        "titleMessage"
    ).textContent = titleTranslate(

        "近日実装予定",

        "COMING SOON"
    );
};


// ========================================
// 初期言語を反映
// ========================================

updateTitleLanguage();
