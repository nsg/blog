function toggle_search(target) {
  let search_div = document.querySelector("#search");
  let search_input = document.querySelector("#search input");
  let search_loading = document.querySelector("#search .loading");
  let result_div = document.querySelector("#search .results");

  target.setAttribute("aria-expanded", !target.classList.contains("search-open"));
  if (target.classList.contains("search-open")) {
    search_div.style.display = "none";
    target.classList.remove("search-open");
  } else {
    search_div.style.display = "block";
    search_input.classList.add("hidden");
    target.classList.add("search-open");

    load_search_index(() => {
      search_loading.style.display = "none";
      search_input.classList.remove("hidden");
      search_input.focus();
    });

  }
}

function close_search() {
  let button = document.querySelector(".search button");
  if (button.classList.contains("search-open")) {
    toggle_search(button);
  }
}

function load_search_index(callback) {
    if (document.querySelectorAll("script[src*='search_index']")[0] != undefined) {
      callback();
      return;
    }

    let elasticlunr = document.createElement("script");
    let search_index = document.createElement("script");

    elasticlunr.src = elasticlunr_path;
    search_index.src = search_index_path;

    elasticlunr.onload = () => {
      document.head.appendChild(search_index);
    }

    search_index.onload = () => {
      callback();
    }

    document.head.appendChild(elasticlunr);
}

function search_index(text) {
  let index = elasticlunr.Index.load(window.searchIndex);

  let options = {
    bool: "AND",
    fields: {
      title: {boost: 2},
      body: {boost: 1},
    }
  };

  return index.search(text, options);
}

function init_search() {
  let search_div = document.querySelector("#search");
  let form = search_div.getElementsByTagName("form")[0];

    document.querySelector(".search button").addEventListener("click", (event) => {
      toggle_search(event.target);
      event.preventDefault();
    });

    form.addEventListener("submit", (event) => {
      let text = event.target.getElementsByTagName("input")[0].value;
      do_search(text);
      event.preventDefault();
    });

    document.addEventListener("keyup", (event) => {
      if (event.key == "Escape") {
        close_search();
      }
    });

    form.addEventListener("input", (event) => {
      do_search(event.target.value);
    });
}

// The results have a fixed height so that it can animate. Follow the list,
// which also changes height when the window is resized.
const results_observer = new ResizeObserver(([entry]) => {
  const list = entry.target;
  list.parentElement.style.height = list.getBoundingClientRect().height + "px";
});

function do_search(text) {

  let result_div = document.querySelector("#search .results");
  result_div.style.opacity = "1";

  let results = search_index(text);
  var ul = document.createElement("ul");
    
  result_div.innerHTML = "";

  if (results.length == 0) {
    var li = document.createElement("li");
    li.className = "empty";
    li.innerHTML = "No results found";
    ul.appendChild(li);
  }

  results.forEach(r => {
    var li = document.createElement("li");
    var a = document.createElement("a");
    // r.doc.id is an absolute permalink (built from base_url); use just the
    // path so links resolve against the current host (dev or prod).
    try {
      a.href = new URL(r.doc.id).pathname;
    } catch (e) {
      a.href = r.doc.id;
    }

    var title = document.createElement("span");
    title.className = "result-title";
    title.textContent = (r.doc.title && r.doc.title != "") ? r.doc.title : "No title";
    a.appendChild(title);

    if (r.doc.body) {
      var snippet = document.createElement("span");
      snippet.className = "result-snippet";
      var body = r.doc.body.replace(/\s+/g, " ").trim();
      snippet.textContent = body.length > 200 ? body.slice(0, 200).trim() + "…" : body;
      a.appendChild(snippet);
    }

    li.appendChild(a);
    ul.appendChild(li);
  });

  result_div.appendChild(ul);
  result_div.style.display = "block";
  results_observer.disconnect();
  results_observer.observe(ul);
}

function os_prefer_dark_mode() {
  return window.matchMedia("(prefers-color-scheme: dark)").matches
}

function get_saved_theme() {
  return localStorage.getItem("theme");
}

function update_theme() {
  let toggle = document.getElementById('theme-toggle')
  const theme = toggle.checked ? 'dark' : 'light';
  localStorage.setItem("theme", theme);

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!document.startViewTransition || reduce) {
    set_theme(theme);
    return;
  }

  // Reveal the new theme in a circle that grows from the switch until it
  // covers the far corner of the window.
  const rect = toggle.closest(".theme-toggle").getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));

  const root = document.documentElement;
  root.classList.add("theme-switching");
  const transition = document.startViewTransition(() => set_theme(theme));
  transition.ready.then(() => {
    root.animate(
      { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: 450, easing: "ease-in-out", pseudoElement: "::view-transition-new(root)" },
    );
  }).catch(() => {});
  transition.finished.finally(() => root.classList.remove("theme-switching"));
}

function set_theme(mode) {
  document.documentElement.setAttribute('data-theme', mode);
}

function init_theme() {
  let toggle = document.getElementById('theme-toggle')
  let slider = document.querySelector('.theme-toggle .slider')

  // Set initial state from the theme that was set in the inline script
  // This prevents the animation from playing on page load
  if (window.__initialTheme) {
    toggle.checked = window.__initialTheme === 'dark';
  }

  // Remove preload class to enable transitions after initial state is set
  setTimeout(() => {
    slider.classList.remove('preload');
  }, 100);

  toggle.addEventListener('change', (event) => {
    update_theme()
  });
}

// --- Packed tag cloud -------------------------------------------------
// The biggest highlights are placed first along a spiral, and smaller
// tags fill the holes.

function tag_cloud_hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Deterministic PRNG so the cloud looks the same on every visit.
function tag_cloud_rng(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function build_tag_cloud(entries, width, family) {
  const rng = tag_cloud_rng(tag_cloud_hash(entries.map(entry => entry.name).join(",")));
  const items = entries.map(({ name, href, weight }) => ({ name, href, weight }));
  const max_weight = Math.max.apply(null, items.map(i => i.weight));
  const min_size = 13, max_size = Math.max(min_size, Math.min(76, width * 0.123));
  items.forEach(i => {
    const t = (i.weight - 1) / Math.max(max_weight - 1, 1);
    i.size = min_size + (max_size - min_size) * Math.pow(t, 0.5);
  });
  // Big words first: they claim space, the small ones backfill the holes.
  items.sort((a, b) => b.size - a.size || a.name.localeCompare(b.name));

  const font_weight = "700";
  const cell = 4;

  // Build a per-word glyph mask (which 4px cells the letters actually
  // cover). Colliding on glyphs instead of boxes lets small words nest
  // into the gaps of big ones, which is what makes a cloud look packed.
  const scratch = document.createElement("canvas");
  const sctx = scratch.getContext("2d", { willReadFrequently: true });
  if (!sctx) return null;

  items.forEach(it => {
    // A word wider than the cloud would never find a place in it.
    sctx.font = font_weight + " " + it.size + "px " + family;
    const word_width = sctx.measureText(it.name).width + 2 * cell;
    if (word_width > width) it.size *= width / word_width;

    const font = font_weight + " " + it.size + "px " + family;
    sctx.font = font;
    const m = sctx.measureText(it.name);
    const asc = Math.ceil(m.actualBoundingBoxAscent || it.size * 0.8);
    const desc = Math.ceil(m.actualBoundingBoxDescent || it.size * 0.25);
    const tw = Math.ceil(m.width) + 2;
    const th = asc + desc + 2;

    // How far the ink sits below the line box middle, descenders included.
    const fasc = m.fontBoundingBoxAscent || it.size * 0.8;
    const fdesc = m.fontBoundingBoxDescent || it.size * 0.2;
    const baseline = (it.size - (fasc + fdesc)) / 2 + fasc;
    it.dy = baseline + (desc - asc) / 2 - it.size / 2;

    scratch.width = tw;
    scratch.height = th;
    sctx.font = font; // canvas resize resets state
    sctx.fillText(it.name, 1, asc + 1);
    const data = sctx.getImageData(0, 0, tw, th).data;

    let gw = Math.ceil(tw / cell), gh = Math.ceil(th / cell);
    let mask = [];
    for (let gy = 0; gy < gh; gy++) mask.push(new Uint8Array(gw));
    for (let py = 0; py < th; py++) {
      const row = mask[(py / cell) | 0];
      for (let px = 0; px < tw; px++) {
        if (data[(py * tw + px) * 4 + 3] > 40) row[(px / cell) | 0] = 1;
      }
    }
    // Dilate one cell in every direction: ~4px breathing room.
    const dil = [];
    for (let gy = 0; gy < gh; gy++) dil.push(new Uint8Array(gw));
    for (let gy = 0; gy < gh; gy++) {
      for (let gx = 0; gx < gw; gx++) {
        if (!mask[gy][gx]) continue;
        for (let dy = -1; dy <= 1; dy++) {
          const ty = gy + dy;
          if (ty < 0 || ty >= gh) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const tx = gx + dx;
            if (tx >= 0 && tx < gw) dil[ty][tx] = 1;
          }
        }
      }
    }
    mask = dil;

    // Straight angles only: mostly horizontal, some vertical reading
    // bottom-up (rotate -90), never upside-down.
    if (rng() < 0.3) {
      const rot = [];
      for (let y = 0; y < gw; y++) rot.push(new Uint8Array(gh));
      for (let gy = 0; gy < gh; gy++) {
        for (let gx = 0; gx < gw; gx++) {
          if (mask[gy][gx]) rot[gw - 1 - gx][gy] = 1;
        }
      }
      mask = rot;
      it.deg = -90;
      it.bw = th;
      it.bh = tw;
      gw = mask[0].length;
      gh = mask.length;
    } else {
      it.deg = 0;
      it.bw = tw;
      it.bh = th;
    }

    // Sparse list of set cells: collision checks only touch real glyph
    // cells, and bail on the first hit.
    it.mw = gw;
    it.mh = gh;
    it.points = [];
    for (let gy = 0; gy < gh; gy++) {
      for (let gx = 0; gx < gw; gx++) {
        if (mask[gy][gx]) it.points.push([gx, gy]);
      }
    }
    it.color = Math.floor(rng() * 6);
  });

  // Global occupancy grid, indexed in cells.
  const grid_w = Math.ceil(width / cell);
  const grid = [];
  function grid_row(y) {
    if (!grid[y]) grid[y] = new Uint8Array(grid_w);
    return grid[y];
  }
  function fits(gx, gy, it) {
    if (gx < 0 || gy < 0 || gx + it.mw > grid_w) return false;
    for (let i = 0; i < it.points.length; i++) {
      const p = it.points[i];
      if (grid_row(gy + p[1])[gx + p[0]]) return false;
    }
    return true;
  }
  function occupy(gx, gy, it) {
    for (let i = 0; i < it.points.length; i++) {
      const p = it.points[i];
      grid_row(gy + p[1])[gx + p[0]] = 1;
    }
  }

  // Rough canvas height estimate from total glyph area; glyph packing
  // nests much tighter than bounding boxes.
  const area = items.reduce((s, i) => s + i.points.length, 0) * cell * cell;
  const est_h = Math.max(area * 1.15 / width, 160);
  const cx = width / 2, cy = est_h / 2;

  let max_y = 0;
  const steps = 8000;

  items.forEach(it => {
    const start = rng() * Math.PI * 2;
    // One continuous spiral: sqrt(t) spreads samples evenly over the
    // ellipse's area; past t=1 the horizontal radius is capped by the
    // page width while the vertical radius keeps growing, so once the
    // ellipse is saturated late tags pack against its edge.
    for (let s = 0; s < steps * 5; s++) {
      const a = start + s * 0.35;
      const t = Math.sqrt(s / steps);
      const x = cx + Math.cos(a) * Math.min(t, 1) * (width / 2 + 40) - it.bw / 2;
      const y = cy + Math.sin(a) * t * (est_h / 2 + 40) - it.bh / 2;
      const gx = Math.round(x / cell), gy = Math.round(y / cell);
      if (fits(gx, gy, it)) {
        occupy(gx, gy, it);
        it.x = gx * cell;
        it.y = gy * cell;
        max_y = Math.max(max_y, it.y + it.bh);
        break;
      }
    }
  });

  // Trim empty space above the cloud.
  let min_y = Infinity;
  items.forEach(it => { if (it.x !== undefined) min_y = Math.min(min_y, it.y); });
  if (!Number.isFinite(min_y)) return null;
  items.forEach(it => { it.y -= min_y; });
  max_y -= min_y;

  const cloud = document.createElement("div");
  cloud.className = "tag-cloud";
  cloud.style.height = Math.ceil(max_y) + "px";

  items.forEach(it => {
    if (it.x === undefined) return; // no space found, extremely unlikely
    const a = document.createElement("a");
    a.href = it.href;
    a.textContent = it.name;
    a.title = it.name + " · " + it.weight + (it.weight === 1 ? " post" : " posts");
    a.setAttribute("aria-label", a.title);
    a.className = "c" + it.color;
    a.style.fontSize = it.size + "px";
    a.style.left = (it.x + it.bw / 2) + "px";
    a.style.top = (it.y + it.bh / 2) + "px";
    // Center the glyphs on the packed slot in the rotated line box.
    a.style.setProperty(
      "--tr",
      `translate(-50%, -50%) rotate(${it.deg}deg) translateY(${-it.dy}px)`
    );
    cloud.appendChild(a);
  });

  return cloud;
}

function init_tag_directory() {
  const directory = document.querySelector(".tag-directory");
  if (!directory) return;

  const controls = directory.querySelector(".tag-directory-controls");
  const input = directory.querySelector(".tag-directory-search");
  const sort = directory.querySelector(".tag-directory-sort");
  const language_buttons = directory.querySelectorAll(".tag-directory-languages button");
  const highlights = directory.querySelector(".tag-directory-highlights");
  const subheading = directory.querySelector(".tag-directory-subheading");
  const list = directory.querySelector(".tag-directory-list");
  const total = directory.querySelector(".tag-directory-total");
  const empty = directory.querySelector(".tag-directory-empty");
  const alphabet = new Intl.Collator("sv");
  const alphabetical = (a, b) => alphabet.compare(a.name, b.name);
  const popular = (a, b) => b.weight - a.weight || alphabetical(a, b);
  const entries = Array.from(list.children, row => ({
    row,
    name: row.querySelector(".tag-directory-name").textContent,
    href: row.querySelector("a").getAttribute("href"),
    count_text: row.querySelector(".tag-directory-count").firstChild,
    count_unit: row.querySelector(".tag-directory-count-unit"),
    en_count: Number(row.dataset.enCount),
    sv_count: Number(row.dataset.svCount),
    en_latest: Number(row.dataset.enLatest),
    sv_latest: Number(row.dataset.svLatest),
  }));

  let language = "all";
  let matches = [];
  let query = "";
  let rendered_width = 0;
  let rendered_language;
  let font_ready = false;
  const family = getComputedStyle(highlights).fontFamily;

  function arrange_highlights() {
    const width = directory.clientWidth;
    if (!font_ready || query || !width || matches.length === 0) {
      highlights.hidden = true;
      return;
    }

    if (rendered_width !== width || rendered_language !== language) {
      const top = [...matches].sort(popular).slice(0, 26);
      const recent = [...matches].sort((a, b) => b.latest - a.latest || alphabetical(a, b));
      const selected = [...new Set([...top, ...recent])].slice(0, 62);
      const focused_href = highlights.contains(document.activeElement) && document.activeElement.href;
      const cloud = build_tag_cloud(selected, width, family);
      highlights.replaceChildren(...(cloud ? [cloud] : []));
      highlights.hidden = !cloud;
      if (focused_href && cloud) {
        Array.from(cloud.children).find(link => link.href === focused_href)?.focus({ preventScroll: true });
      }
      rendered_width = width;
      rendered_language = language;
    }

    highlights.hidden = !highlights.firstChild;
  }

  function update_directory() {
    query = input.value.trim().normalize().toLowerCase();
    matches = [];
    for (const entry of entries) {
      if (!entry.name.normalize().includes(query)) continue;
      const english = language === "en";
      const swedish = language === "sv";
      entry.weight = (swedish ? 0 : entry.en_count) + (english ? 0 : entry.sv_count);
      if (entry.weight === 0) continue;
      entry.latest = Math.max(swedish ? 0 : entry.en_latest, english ? 0 : entry.sv_latest);
      entry.count_text.data = entry.weight;
      entry.count_unit.textContent = entry.weight === 1 ? " post" : " posts";
      matches.push(entry);
    }

    matches.sort(sort.value === "alphabetical" ? alphabetical : popular);
    list.replaceChildren(...matches.map(entry => entry.row));
    total.textContent = matches.length + (matches.length === 1 ? " tag" : " tags");
    subheading.textContent = query ? "Matching tags" : "All tags";
    empty.hidden = matches.length !== 0;
    arrange_highlights();
  }

  input.addEventListener("input", update_directory);
  sort.addEventListener("change", update_directory);
  for (const button of language_buttons) {
    button.addEventListener("click", () => {
      if (language === button.value) return;
      language = button.value;
      for (const option of language_buttons) {
        option.setAttribute("aria-pressed", option === button);
      }
      update_directory();
    });
  }

  controls.hidden = false;
  update_directory();

  // Measure glyphs after the same font used by the cloud has loaded.
  function start_highlights() {
    font_ready = true;
    arrange_highlights();
    if ("ResizeObserver" in window) {
      new ResizeObserver(arrange_highlights).observe(directory);
    } else {
      window.addEventListener("resize", arrange_highlights);
    }
  }

  if (document.fonts) {
    document.fonts.load(`700 36px ${family}`).then(start_highlights, start_highlights);
  } else {
    start_highlights();
  }
}

function content_loaded() {
  init_search();
  init_theme();
  init_tag_directory();
}

document.addEventListener("DOMContentLoaded", content_loaded());
