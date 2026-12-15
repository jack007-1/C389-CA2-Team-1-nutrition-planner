/* Gym Buddy: a little figure that lives in his room at the top of the Today page.
   His body follows the calories eaten on the day shown on the dashboard:
     under 60% of goal  -> skinny
     60% to 105%        -> fit
     over 105%          -> chubby
   Drag him along the header (he drops back down), drop him on the bed
   for a nap, click him for a flex. */
(function () {
  "use strict";

  const POS_KEY = "ca2_buddy_room";

  const LINES = {
    skinny: ["Feed me! I'm running on empty.", "Need more fuel to train...", "My muscles are shrinking!", "A proper meal would help!"],
    fit: ["Right on target. Nice!", "Feeling strong today!", "Good fuel = good gains.", "Keep it up, champ!"],
    fat: ["Okay... maybe that's enough for today.", "Too many snacks, coach!", "Light meals tomorrow?", "I'll squat it off. Probably."],
  };

  // Body sizes per shape (SVG units, viewBox 0 0 140 200)
  const SHAPES = {
    skinny: { sh: 16, delt: 6, upper: 4.6, fore: 4.2, fist: 5.2, waist: 13, thigh: 5.8, shin: 4.8, cheek: 2.6, text: 0.6 },
    fit: { sh: 25, delt: 10.5, upper: 8.6, fore: 7, fist: 7, waist: 17, thigh: 9.5, shin: 7.2, cheek: 3.2, text: 1 },
    fat: { sh: 24, delt: 9.5, upper: 8.8, fore: 7.6, fist: 7.2, waist: 29, thigh: 11, shin: 8.2, cheek: 5, text: 1.08 },
  };

  function shapeFor(pct) {
    if (pct > 105) return "fat";
    if (pct >= 60) return "fit";
    return "skinny";
  }

  function svgFor(kind, asleep, lifting) {
    const s = SHAPES[kind];
    const cx = 70;
    const fat = kind === "fat";
    const shirtBot = fat ? 138 : 128;
    const shortsTop = shirtBot - 5;
    const ax = s.sh + 4; // arm offset from centre

    // Tank top (always covers the belly)
    const shirt = fat
      ? `M${cx - 9},80 L${cx - 5},80 Q${cx},92 ${cx + 5},80 L${cx + 9},80 Q${cx + s.sh - 6},90 ${cx + s.sh - 4},98
         C${cx + s.waist + 7},110 ${cx + s.waist + 4},${shirtBot} ${cx + 10},${shirtBot + 1} L${cx - 10},${shirtBot + 1}
         C${cx - s.waist - 4},${shirtBot} ${cx - s.waist - 7},110 ${cx - s.sh + 4},98 Q${cx - s.sh + 6},90 ${cx - 9},80 Z`
      : `M${cx - 9},80 L${cx - 5},80 Q${cx},92 ${cx + 5},80 L${cx + 9},80 Q${cx + s.sh - 6},90 ${cx + s.sh - 4},98
         L${cx + s.waist},${shirtBot} Q${cx},${shirtBot + 3} ${cx - s.waist},${shirtBot} L${cx - s.sh + 4},98 Q${cx - s.sh + 6},90 ${cx - 9},80 Z`;

    const shortsW = Math.max(s.waist + 1, 15);
    const shorts = `M${cx - shortsW},${shortsTop} L${cx + shortsW},${shortsTop} L${cx + shortsW + 6},${shortsTop + 20}
      L${cx + 3},${shortsTop + 23} L${cx},${shortsTop + 13} L${cx - 3},${shortsTop + 23} L${cx - shortsW - 6},${shortsTop + 20} Z`;

    const legY = 137; // same leg height for every shape so feet stay on the base
    const muscle = kind === "fit"
      ? `<g stroke="#b9714f" stroke-width=".9" fill="none" opacity=".55" stroke-linecap="round">
           <path d="M${cx - ax - 3},101 q3,4 7,1 M${cx + ax + 3},101 q-3,4 -7,1" />
           <path d="M${cx - 21},${legY + 16} q4,3 8,0 M${cx + 21},${legY + 16} q-4,3 -8,0" />
         </g>`
      : "";

    const brows = kind === "skinny"
      ? `<path d="M57,45 L64,42 M83,45 L76,42" />`
      : fat ? `<path d="M57,44 Q60.5,41.5 64,44 M76,44 Q79.5,41.5 83,44" />`
        : `<path d="M57,43 L64,41.5 M76,41.5 L83,43" />`;
    const eyes = asleep
      ? `<g stroke="#1b1b1b" stroke-width="1.6" fill="none" stroke-linecap="round"><path d="M58,51 q3,2.5 6,0 M76,51 q3,2.5 6,0" /></g>`
      : `<ellipse cx="61" cy="50" rx="2.8" ry="3.4" fill="#141414" /><ellipse cx="79" cy="50" rx="2.8" ry="3.4" fill="#141414" />
         <circle cx="62" cy="48.8" r="1" fill="#fff" /><circle cx="80" cy="48.8" r="1" fill="#fff" />`;
    const mouth = asleep
      ? `<ellipse cx="70" cy="69" rx="2" ry="1.4" fill="#4a2414" />`
      : kind === "skinny"
        ? `<ellipse cx="70" cy="69" rx="2.4" ry="3" fill="#4a2414" />`
        : `<path d="M63,67.5 Q70,${fat ? 73 : 75} 77,67.5 Q70,70 63,67.5 Z" fill="#fff" stroke="#4a2414" stroke-width="1" stroke-linejoin="round" />`;
    const sweat = kind === "skinny" && !asleep
      ? `<path class="bd-sweat" d="M92,40 q2.4,4.5 0,6.6 q-2.4,-2.1 0,-6.6 Z" fill="#8fd0ff" />`
      : "";
    const f = s.text;

    return `
<svg viewBox="0 0 140 200" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <radialGradient id="bd-skin" cx="38%" cy="30%" r="75%">
      <stop offset="0" stop-color="#ffe0c8" /><stop offset=".55" stop-color="#f3b892" /><stop offset="1" stop-color="#cf8360" />
    </radialGradient>
    <radialGradient id="bd-shirt" cx="38%" cy="22%" r="85%">
      <stop offset="0" stop-color="#ef5a50" /><stop offset=".7" stop-color="#cc3229" /><stop offset="1" stop-color="#9c1f19" />
    </radialGradient>
    <linearGradient id="bd-shorts" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#a3a6ad" /><stop offset="1" stop-color="#6c7078" />
    </linearGradient>
    <radialGradient id="bd-hair" cx="40%" cy="25%" r="85%">
      <stop offset="0" stop-color="#a77548" /><stop offset=".6" stop-color="#7a4f2b" /><stop offset="1" stop-color="#4e3119" />
    </radialGradient>
    <radialGradient id="bd-nose" cx="40%" cy="35%" r="70%">
      <stop offset="0" stop-color="#ffb09a" /><stop offset="1" stop-color="#e0705a" />
    </radialGradient>
    <linearGradient id="bd-wood" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#c49a6c" /><stop offset="1" stop-color="#8f643c" />
    </linearGradient>
    <linearGradient id="bd-shoe" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3a3a3a" /><stop offset="1" stop-color="#0d0d0d" />
    </linearGradient>
  </defs>

  <!-- base -->
  <g class="bd-base">
    <ellipse cx="70" cy="195" rx="48" ry="5" fill="rgba(0,0,0,.28)" />
    <path d="M24,186 v7 a46,8 0 0 0 92,0 v-7" fill="#1e1e1e" />
    <ellipse cx="70" cy="186" rx="46" ry="8" fill="url(#bd-wood)" />
    <path d="M40,185 q15,-3 30,0 M62,189 q14,-2 26,0" stroke="#7d5532" stroke-width=".6" fill="none" opacity=".6" />
    <text x="70" y="197.5" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="5.6" fill="#fff" letter-spacing=".3">GYM BUDDY</text>
  </g>

  <g class="bd-body">
    <!-- legs: wide squat stance -->
    <ellipse cx="${cx - 15}" cy="${legY + 9}" rx="${s.thigh}" ry="11" transform="rotate(30 ${cx - 15} ${legY + 9})" fill="url(#bd-skin)" />
    <ellipse cx="${cx + 15}" cy="${legY + 9}" rx="${s.thigh}" ry="11" transform="rotate(-30 ${cx + 15} ${legY + 9})" fill="url(#bd-skin)" />
    <ellipse cx="${cx - 20}" cy="${legY + 24}" rx="${s.shin}" ry="9" transform="rotate(-8 ${cx - 20} ${legY + 24})" fill="url(#bd-skin)" />
    <ellipse cx="${cx + 20}" cy="${legY + 24}" rx="${s.shin}" ry="9" transform="rotate(8 ${cx + 20} ${legY + 24})" fill="url(#bd-skin)" />
    <!-- socks -->
    <rect x="${cx - 27}" y="${legY + 29}" width="13" height="8" rx="2.5" fill="#f2f2f2" />
    <rect x="${cx + 14}" y="${legY + 29}" width="13" height="8" rx="2.5" fill="#f2f2f2" />
    <!-- shoes -->
    <ellipse cx="${cx - 21}" cy="${legY + 40}" rx="11" ry="5.6" fill="url(#bd-shoe)" />
    <ellipse cx="${cx + 21}" cy="${legY + 40}" rx="11" ry="5.6" fill="url(#bd-shoe)" />
    <path d="M${cx - 31},${legY + 43} h20 M${cx + 11},${legY + 43} h20" stroke="#f2f2f2" stroke-width="1.6" />
    <path d="M${cx - 25},${legY + 37} l3,3 m1,-3 l3,3 M${cx + 17},${legY + 37} l3,3 m1,-3 l3,3" stroke="#fff" stroke-width=".9" />

    <!-- chest / traps under the tank top -->
    <path d="M${cx - s.sh + 2},86 Q${cx},74 ${cx + s.sh - 2},86 L${cx + s.waist - 1},110 L${cx - s.waist + 1},110 Z" fill="url(#bd-skin)" />
    <!-- shorts -->
    <path d="${shorts}" fill="url(#bd-shorts)" />
    <path d="M${cx + shortsW - 2},${shortsTop + 12} l4,3 m0,-3 l-4,3" stroke="#e6e6e6" stroke-width=".7" />
    <!-- tank top -->
    <path d="${shirt}" fill="url(#bd-shirt)" />
    <g font-family="Arial Black, Arial, sans-serif" font-weight="900" fill="#fff" text-anchor="middle">
      <text x="${cx}" y="${104}" font-size="${(9.5 * f).toFixed(1)}">LIFT</text>
      <text x="${cx}" y="${111}" font-size="${(4.4 * f).toFixed(1)}">OR &#160; &#160; DIE</text>
      <text x="${cx}" y="${119}" font-size="${(6.2 * f).toFixed(1)}">TRYING</text>
    </g>
    <g transform="translate(${cx} 109.3) scale(${f})">
      <circle r="2.6" fill="#fff" /><rect x="-1.5" y="1.6" width="3" height="2" rx=".5" fill="#fff" />
      <circle cx="-.9" cy="-.2" r=".7" fill="#c62f27" /><circle cx=".9" cy="-.2" r=".7" fill="#c62f27" />
    </g>

    ${lifting ? `
    <!-- lifting: barbell across his shoulders, hands gripping it -->
    <g class="bd-lift-bar">
      <rect x="2" y="69.5" width="136" height="3.6" rx="1.5" fill="#2a2a2a" />
      <rect x="3" y="55" width="9" height="33" fill="#111" />
      <rect x="12" y="60" width="6" height="23" fill="#fff" stroke="#111" stroke-width="1.2" />
      <path d="M12.6,64 l4.8,-4 M12.6,69 l4.8,-4 M12.6,74 l4.8,-4 M12.6,79 l4.8,-4" stroke="#111" stroke-width="1.1" />
      <rect x="128" y="55" width="9" height="33" fill="#111" />
      <rect x="122" y="60" width="6" height="23" fill="#fff" stroke="#111" stroke-width="1.2" />
      <path d="M122.6,64 l4.8,-4 M122.6,69 l4.8,-4 M122.6,74 l4.8,-4 M122.6,79 l4.8,-4" stroke="#111" stroke-width="1.1" />
    </g>
    <circle cx="${cx - s.sh + 2}" cy="87" r="${s.delt}" fill="url(#bd-skin)" />
    <circle cx="${cx + s.sh - 2}" cy="87" r="${s.delt}" fill="url(#bd-skin)" />
    <ellipse cx="${cx - s.sh - 4}" cy="91.5" rx="${s.upper}" ry="11" transform="rotate(53 ${cx - s.sh - 4} 91.5)" fill="url(#bd-skin)" />
    <ellipse cx="${cx + s.sh + 4}" cy="91.5" rx="${s.upper}" ry="11" transform="rotate(-53 ${cx + s.sh + 4} 91.5)" fill="url(#bd-skin)" />
    <ellipse cx="${cx - s.sh - 8}" cy="84" rx="${s.fore}" ry="11" transform="rotate(10 ${cx - s.sh - 8} 84)" fill="url(#bd-skin)" />
    <ellipse cx="${cx + s.sh + 8}" cy="84" rx="${s.fore}" ry="11" transform="rotate(-10 ${cx + s.sh + 8} 84)" fill="url(#bd-skin)" />
    <circle cx="${cx - s.sh - 6}" cy="72" r="${s.fist}" fill="url(#bd-skin)" />
    <circle cx="${cx + s.sh + 6}" cy="72" r="${s.fist}" fill="url(#bd-skin)" />
    ` : `
    <!-- arms: shoulders, upper arms, forearms, fists -->
    <circle cx="${cx - s.sh + 2}" cy="87" r="${s.delt}" fill="url(#bd-skin)" />
    <circle cx="${cx + s.sh - 2}" cy="87" r="${s.delt}" fill="url(#bd-skin)" />
    <ellipse cx="${cx - ax}" cy="101" rx="${s.upper}" ry="13.5" transform="rotate(12 ${cx - ax} 101)" fill="url(#bd-skin)" />
    <ellipse cx="${cx + ax}" cy="101" rx="${s.upper}" ry="13.5" transform="rotate(-12 ${cx + ax} 101)" fill="url(#bd-skin)" />
    <ellipse cx="${cx - ax - 2}" cy="121" rx="${s.fore}" ry="11" transform="rotate(-6 ${cx - ax - 2} 121)" fill="url(#bd-skin)" />
    <ellipse cx="${cx + ax + 2}" cy="121" rx="${s.fore}" ry="11" transform="rotate(6 ${cx + ax + 2} 121)" fill="url(#bd-skin)" />
    <circle cx="${cx - ax}" cy="133" r="${s.fist}" fill="url(#bd-skin)" />
    <circle cx="${cx + ax}" cy="133" r="${s.fist}" fill="url(#bd-skin)" />
    <path d="M${cx - ax - 3},131 h5 M${cx - ax - 3},134 h5 M${cx + ax - 2},131 h5 M${cx + ax - 2},134 h5" stroke="#b9714f" stroke-width=".7" opacity=".6" />
    ${muscle}
    `}
    <!-- soft shine on shoulders -->
    <ellipse cx="${cx - s.sh}" cy="83" rx="${(s.delt * 0.5).toFixed(1)}" ry="2" fill="#fff" opacity=".3" />
    <ellipse cx="${cx + s.sh - 4}" cy="83" rx="${(s.delt * 0.5).toFixed(1)}" ry="2" fill="#fff" opacity=".3" />

    <!-- head -->
    <g class="bd-head">
      <rect x="${cx - 7}" y="66" width="14" height="14" fill="url(#bd-skin)" />
      <circle cx="46.5" cy="54" r="4.6" fill="url(#bd-skin)" />
      <circle cx="93.5" cy="54" r="4.6" fill="url(#bd-skin)" />
      <ellipse cx="70" cy="50" rx="${fat ? 24.5 : 23}" ry="24" fill="url(#bd-skin)" />
      <!-- beard + moustache -->
      <path d="M47,52 Q46,79 70,81 Q94,79 93,52 Q90,61 84,64 Q77,67 70,66.5 Q63,67 56,64 Q50,61 47,52 Z" fill="url(#bd-hair)" />
      <path d="M60,64 Q70,58.5 80,64 Q75,67.5 70,65.5 Q65,67.5 60,64 Z" fill="#6a4324" />
      <path d="M56,72 q2,3 1,6 M84,72 q-2,3 -1,6 M65,76 q1,3 0,4 M75,76 q-1,3 0,4" stroke="#3e2713" stroke-width=".6" fill="none" opacity=".6" />
      ${mouth}
      <!-- hair quiff -->
      <path d="M46.5,47 Q44,29 54,25 L51.5,16 L60,22 L61.5,9.5 L68,20 L74,8 L77,21 L84.5,13.5 L84.5,24 Q96,30 93.5,47 Q88.5,35 70,34 Q51.5,35 46.5,47 Z" fill="url(#bd-hair)" />
      <path d="M58,26 l2,-8 M67,23 l1,-9 M75,23 l2,-9 M82,26 l2,-7" stroke="#c49065" stroke-width="1" opacity=".6" stroke-linecap="round" />
      <!-- face -->
      ${eyes}
      <g stroke="#5a3a1e" stroke-width="2" stroke-linecap="round" fill="none">${brows}</g>
      <circle cx="55" cy="59" r="${s.cheek}" fill="#ff8c8c" opacity=".45" />
      <circle cx="85" cy="59" r="${s.cheek}" fill="#ff8c8c" opacity=".45" />
      <ellipse cx="70" cy="58" rx="3.3" ry="2.9" fill="url(#bd-nose)" />
      <ellipse cx="62" cy="36" rx="6" ry="2.4" fill="#fff" opacity=".22" />
      ${sweat}
    </g>
  </g>
</svg>`;
  }

  let room, el, bubble, zzz, kind = null, lastPct = 0, reps = 0, bubbleTimer = 0, asleep = false, xFrac = null;
  const lifting = false; // the barbell was removed; kept so the drawn fallback still works

  const rel = (r) => {
    const rr = room.getBoundingClientRect();
    return { left: r.left - rr.left, top: r.top - rr.top, right: r.right - rr.left, bottom: r.bottom - rr.top, width: r.width, height: r.height };
  };

  function build() {
    room = document.getElementById("buddy-room");
    if (!room) return false;
    el = document.createElement("div");
    el.className = "gym-buddy";
    el.setAttribute("role", "button");
    el.setAttribute("tabindex", "0");
    el.setAttribute("aria-label", "Gym buddy. Click for a rep, drag him around his room.");
    el.innerHTML = `<div class="gb-figure"></div><div class="gb-zzz" aria-hidden="true"><b>z</b><b>z</b><b>Z</b></div>
      <div class="gb-bubble" role="status" aria-live="polite"></div>`;
    bubble = el.querySelector(".gb-bubble");
    zzz = el.querySelector(".gb-zzz");

    lastPct = Number(window.__buddyPct) || 0;
    kind = shapeFor(lastPct);
    el.dataset.shape = kind;
    draw();
    room.appendChild(el);

    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(POS_KEY) || "null"); } catch (_) {}
    if (saved && typeof saved.x === "number") {
      xFrac = saved.x >= 0 ? saved.x : null;
      asleep = !!saved.bed;
      if (asleep) draw();
    }
    settle(false);

    wireDrag();
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); }
    });
    window.addEventListener("resize", () => settle(false));
    return true;
  }

  /* 2D pictures of the figurine (sprites/*.png, rendered from the Tripo model).
     If they fail to load, the drawn SVG figure is used instead. */
  const SPRITES = ["stand", "flex", "carry_a", "carry_b", "sleep", "hang", "hang_l", "hang_r"];
  let useSprites = true, spriteImg = null, spriteTimer = 0, flexUntil = 0;
  // dropped outside the header: he hangs from a little bar on the wall and looks around
  let hanging = false, hangStart = 0;
  SPRITES.forEach((n) => { const i = new Image(); i.src = "sprites/" + n + ".png"; });

  function spriteName(now) {
    if (el.classList.contains("is-dragging")) return Math.floor(now / 160) % 2 ? "carry_b" : "carry_a";
    if (hanging) {
      const t = (now - hangStart) % 2400;   // front, look left, look right, front
      return t < 400 ? "hang" : t < 1000 ? "hang_l" : t < 1600 ? "hang_r" : "hang";
    }
    if (asleep) return "sleep";
    if (now < flexUntil) return "flex";
    return "stand";
  }
  function tickSprite() {
    if (!spriteImg) return;
    const src = "sprites/" + spriteName(performance.now()) + ".png";
    if (spriteImg.getAttribute("src") !== src) spriteImg.setAttribute("src", src);
  }

  function draw() {
    const fig = el.querySelector(".gb-figure");
    if (useSprites) {
      if (!spriteImg) {
        fig.innerHTML = '<img class="gb-sprite" alt="" draggable="false" src="sprites/stand.png">';
        spriteImg = fig.querySelector("img");
        spriteImg.addEventListener("error", () => {
          useSprites = false; spriteImg = null; clearInterval(spriteTimer);
          el.classList.remove("use-sprite"); draw();
        });
        spriteTimer = setInterval(tickSprite, 80);
        el.classList.add("use-sprite");
      }
      tickSprite();
    } else {
      fig.innerHTML = svgFor(kind, asleep, lifting);
    }
    el.classList.toggle("lifting", lifting);
    el.classList.toggle("sleeping", asleep);
  }

  // he stands on the header's bottom line (below the tabs row)
  function floorTop() {
    const hdr = room.closest(".site-header");
    if (!hdr) return room.clientHeight - el.offsetHeight;
    const bw = parseFloat(getComputedStyle(hdr).borderBottomWidth) || 0;
    return hdr.getBoundingClientRect().bottom - bw - room.getBoundingClientRect().top - el.offsetHeight;
  }

  // where he stands before you move him (right side of his room)
  function matCentre() {
    return room.clientWidth * 0.8;
  }

  // Put him where he belongs: on the bed, or standing on the floor at xFrac
  function settle(animate) {
    el.classList.toggle("falling", !!animate);
    const bedEl = room.querySelector(".br-bed");
    if (asleep && !bedEl.getBoundingClientRect().width) { asleep = false; draw(); } // no bed shown (phone)
    if (asleep && spriteImg) {
      // sideways sleeping picture: lying on the mattress, head on the pillow
      const bed = rel(room.querySelector(".br-bed").getBoundingClientRect());
      el.style.left = (bed.left + bed.width / 2 - el.offsetWidth / 2) + "px";
      el.style.top = (bed.top + bed.height * 0.62 - spriteImg.offsetHeight) + "px";
      return;
    }
    if (asleep) {
      const bed = rel(room.querySelector(".br-bed").getBoundingClientRect());
      const w = el.offsetWidth, h = el.offsetHeight;
      // the figure is turned on its side, head on the pillow
      const cx = bed.left + bed.width * 0.47;
      const cy = bed.top + bed.height * 0.5 - w * 0.12;
      el.style.left = (cx - w / 2) + "px";
      el.style.top = (cy - h / 2) + "px";
      return;
    }
    const w = el.offsetWidth;
    const maxX = room.clientWidth - w;
    const x = xFrac === null ? matCentre() - w / 2 : xFrac * maxX;
    el.style.left = Math.max(0, Math.min(maxX, x)) + "px";
    el.style.top = floorTop() + "px";
    el.classList.toggle("bubble-right", x < room.clientWidth / 2);
  }

  function save() {
    try { localStorage.setItem(POS_KEY, JSON.stringify({ x: xFrac === null ? -1 : xFrac, bed: asleep })); } catch (_) {}
  }

  function overlaps(a, b, minFrac) {
    const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
    return ix > a.width * minFrac;
  }

  function stopHanging() {
    if (!hanging) return;
    hanging = false;
    el.classList.remove("hanging");
    tickSprite();
  }

  function wireDrag() {
    let startX = 0, startY = 0, offX = 0, offY = 0, dragging = false, down = false, lastX = 0;
    let homeTimer = 0;
    el.addEventListener("pointerdown", (e) => {
      down = true; dragging = false;
      clearTimeout(homeTimer);
      el.classList.remove("going-home");
      stopHanging();
      const r = el.getBoundingClientRect();
      startX = e.clientX; startY = e.clientY; lastX = e.clientX;
      offX = e.clientX - r.left; offY = e.clientY - r.top;
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener("pointermove", (e) => {
      if (!down) return;
      if (!dragging && Math.hypot(e.clientX - startX, e.clientY - startY) > 5) {
        dragging = true;
        if (asleep) { asleep = false; draw(); }
        el.classList.remove("falling");
        el.classList.add("is-dragging");
        say("Whoa! Put me down!", 0);
      }
      if (!dragging) return;
      const tilt = Math.max(-25, Math.min(25, (e.clientX - lastX) * 2));
      el.style.setProperty("--tilt", tilt + "deg");
      lastX = e.clientX;
      // he can go anywhere on the screen (kept inside the window)
      const rr = room.getBoundingClientRect();
      const x = Math.max(-rr.left, Math.min(window.innerWidth - rr.left - el.offsetWidth, e.clientX - rr.left - offX));
      const y = Math.max(-rr.top, Math.min(window.innerHeight - rr.top - el.offsetHeight, e.clientY - rr.top - offY));
      el.style.left = x + "px";
      el.style.top = y + "px";
    });
    const end = () => {
      if (!down) return;
      down = false;
      if (!dragging) { onClick(); return; }
      dragging = false;
      el.classList.remove("is-dragging");
      el.style.setProperty("--tilt", "0deg");
      const box = el.getBoundingClientRect();
      const me = rel(box);
      const bed = rel(room.querySelector(".br-bed").getBoundingClientRect());
      const hdr = room.closest(".site-header");
      const hb = hdr ? hdr.getBoundingClientRect() : room.getBoundingClientRect();
      // dropped in the header strip, over his room?
      const rb = room.getBoundingClientRect();
      const inRoom = box.top < hb.bottom && box.bottom <= hb.bottom + 20 &&
        box.right > rb.left && box.left < rb.right;

      if (!inRoom) {
        // somewhere else on the page: hang on the wall for 2 seconds, then go back home
        hanging = true; hangStart = performance.now();
        el.classList.add("hanging");
        tickSprite();
        say("Nice view! Heading back in 2s...", 2000);
        homeTimer = setTimeout(() => {
          stopHanging();
          el.classList.add("going-home");
          settle(false);
          say("Back to my spot!", 1500);
          setTimeout(() => el.classList.remove("going-home"), 900);
        }, 2000);
        return;
      }

      xFrac = Math.max(0, Math.min(1, parseFloat(el.style.left) / Math.max(1, room.clientWidth - el.offsetWidth)));
      if (overlaps(me, bed, 0.5)) {
        asleep = true;
        draw();
        settle(true);
        say("Nap time... zzz", 1600);
      } else {
        settle(true);
        el.classList.remove("landed"); void el.offsetWidth; el.classList.add("landed");
        say("Thanks. Nice spot.", 1500);
      }
      save();
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  }

  function onClick() {
    if (asleep) {
      // wake up and hop off the bed
      asleep = false;
      const bed = rel(room.querySelector(".br-bed").getBoundingClientRect());
      xFrac = Math.min(1, (bed.right + 8) / Math.max(1, room.clientWidth - el.offsetWidth));
      draw();
      settle(true);
      save();
      say("I'm up! Ready to train.", 1800);
      return;
    }
    doRep();
  }

  function doRep(prefix) {
    reps += 1;
    el.classList.remove("rep"); void el.offsetWidth; el.classList.add("rep");
    flexUntil = performance.now() + 900;
    const lines = LINES[kind];
    const line = prefix || lines[(reps - 1) % lines.length];
    say(`${line}  (rep ${reps})`, 2600);
  }

  function say(text, ms) {
    bubble.textContent = text;
    el.classList.add("talking");
    clearTimeout(bubbleTimer);
    if (ms) bubbleTimer = setTimeout(() => el.classList.remove("talking"), ms);
  }

  function setStatus() {
    const label = document.getElementById("buddy-status");
    const text = `Gym Buddy · ${kind === "fat" ? "Chubby" : kind === "fit" ? "Fit" : "Skinny"} · ${Math.round(lastPct)}% of goal`;
    if (label) label.textContent = text;
    if (el) el.title = text + " (click for a flex, drag him onto the bed for a nap)";
  }

  function update(pct) {
    window.__buddyPct = pct;
    if (!el) return;
    lastPct = Number(pct) || 0;
    const next = shapeFor(lastPct);
    el.dataset.shape = next;
    if (next !== kind) {
      kind = next;
      draw();
      el.classList.remove("morph"); void el.offsetWidth; el.classList.add("morph");
      say(kind === "fit" ? "Looking good!" : kind === "fat" ? "Getting a bit round..." : "So hungry...", 1800);
    }
    setStatus();
  }

  function init() {
    if (!build()) return;
    setStatus();
    // the room may be hidden at first (another tab): place him once it's shown
    if (window.ResizeObserver) new ResizeObserver(() => settle(false)).observe(room);
  }

  // setTab kept for app.js; he lives in his room so nothing else to do
  window.gymBuddy = { update, setTab: function () {} };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
