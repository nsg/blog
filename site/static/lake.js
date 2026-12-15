(() => {
    const scene = document.querySelector(".lake-art");
    if (!scene) return;

    const header = scene.parentElement;
    const toggle = header.querySelector(".lake-toggle");
    const sun = scene.querySelector(".lake-sun ellipse");
    const water = scene.querySelector(".lake-water");
    const meteor = scene.querySelector(".lake-meteor");
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const svg = scene.namespaceURI;

    // Keep the positions and phases consistent between pages.
    let seed = 301;
    function between(min, max) {
        seed = (seed * 16807) % 2147483647;
        return min + (max - min) * seed / 2147483647;
    }

    const ripples = [
        { count: 24, banks: [[756, 800]], surface: [151, 192], lengths: [4, 26], color: "#e7ad66", opacity: 0.55 },
        { count: 34, banks: [[67, 265], [645, 840]], surface: [168, 200], lengths: [5, 28], color: "#87c7dc", opacity: 0.17 },
    ];

    for (const { count, banks, surface, lengths, color, opacity } of ripples) {
        const group = document.createElementNS(svg, "g");
        group.setAttribute("stroke", color);
        group.setAttribute("opacity", opacity);

        for (let i = 0; i < count; i++) {
            const wave = document.createElementNS(svg, "path");
            const bank = banks[Math.floor(between(0, banks.length))];
            const x = Math.round(between(...bank));
            const y = Math.round(between(...surface));
            const length = Math.round(between(...lengths));
            const drift = (between(0, 1) < 0.5 ? -1 : 1) * between(2, 5);
            wave.setAttribute("class", "lake-wave");
            wave.setAttribute("d", `M${x} ${y}h${length}`);
            wave.style.setProperty("--lake-drift", `${drift.toFixed(2)}px`);
            wave.style.setProperty("--lake-delay", `${between(-12, 0).toFixed(2)}s`);
            wave.style.setProperty("--lake-period", `${between(3.5, 6.8).toFixed(2)}s`);
            group.append(wave);
        }
        water.append(group);
    }

    let visible = false;
    let active = false;
    let frame = 0;
    let meteorTimer;
    let meteorAnimation;

    function updateParallax() {
        frame = 0;
        const { top, height } = header.getBoundingClientRect();
        const distance = Math.min(1, Math.max(0, -top / height));
        toggle.style.setProperty("--lake-offset", `${distance * 16}%`);
        scene.style.setProperty("--lake-scroll", `${distance * 200}px`);
    }

    function queueParallax() {
        if (active && !frame) frame = requestAnimationFrame(updateParallax);
    }

    function fitSun() {
        const { left, width, height } = scene.getBoundingClientRect();
        // The illustration stretches to fit the masthead. Keep the sun circular.
        if (!width) return;
        const aspect = (height / 200) / (width / 900);
        sun.setAttribute("rx", 18 * aspect);
        scene.style.setProperty("--lake-aspect", aspect);
        const x = left - header.getBoundingClientRect().left + width * (783 / 900);
        toggle.style.setProperty("--lake-x", `${x}px`);
        queueParallax();
    }

    function shootMeteor() {
        const right = Math.random() < 0.5;
        const x = right ? 815 : 103;
        const y = 17 + Math.random() * 15;
        const angle = right ? 156 : 24;
        const point = (distance, opacity, offset) => ({
            transform: `translate(${x}px, ${y}px) rotate(${angle}deg) translateX(${distance}px)`,
            opacity,
            offset,
        });
        meteorAnimation = meteor.animate([
            point(0, 0, 0),
            point(32, 0.58, 0.28),
            point(68, 0.36, 0.6),
            point(112, 0, 1),
        ], { duration: 1250 });
    }

    function scheduleMeteor() {
        meteorTimer = window.setTimeout(() => {
            if (header.getBoundingClientRect().top > -35) shootMeteor();
            scheduleMeteor();
        }, 45000 + Math.random() * 60000);
    }

    function syncMotion() {
        active = visible && !document.hidden && !motion.matches;
        scene.classList.toggle("lake-moving", active);
        window.clearTimeout(meteorTimer);

        if (active) {
            queueParallax();
            scheduleMeteor();
        } else {
            cancelAnimationFrame(frame);
            frame = 0;
            meteorAnimation?.cancel();
            if (motion.matches) {
                scene.style.removeProperty("--lake-scroll");
                toggle.style.removeProperty("--lake-offset");
            }
        }
    }

    // Use elapsed time rather than a CSS transition. Theme switches suppress
    // transitions and a new document needs to resume at the same point.
    let skyFrame;
    function paintSky() {
        const progress = lakeClock.progress();
        header.style.setProperty("--lake-progress", progress);
        if (progress !== Number(lakeClock.night)) {
            skyFrame = requestAnimationFrame(paintSky);
        }
    }

    function syncSky() {
        cancelAnimationFrame(skyFrame);
        toggle.setAttribute("aria-label", lakeClock.night ? "Bring back the sun" : "Set the sun");
        paintSky();
    }

    function changeSky(night) {
        const position = lakeClock.progress();
        lakeClock.night = night;
        const remaining = night ? 1 - position : position;
        lakeClock.until = motion.matches ? 0 : Date.now() + remaining * lakeClock.duration;
        syncSky();
        try {
            sessionStorage.setItem("lake-sunset", JSON.stringify({ night, until: lakeClock.until }));
        } catch {
            // Storage may be disabled or full.
        }
    }

    toggle.addEventListener("click", () => changeSky(!lakeClock.night));
    motion.addEventListener("change", () => {
        if (motion.matches) changeSky(lakeClock.night);
    });
    window.addEventListener("pageshow", event => {
        if (!event.persisted) return;
        lakeClock.restore();
        syncSky();
    });
    syncSky();
    toggle.hidden = false;
    new ResizeObserver(fitSun).observe(scene);
    new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        syncMotion();
    }).observe(header);
    window.addEventListener("scroll", queueParallax, { passive: true });
    document.addEventListener("visibilitychange", syncMotion);
    motion.addEventListener("change", syncMotion);
    fitSun();
})();
