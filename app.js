/* ==========================================================================
   Meal & Spending Assistant — C389 Team 2 (S1 Meal & Nutrition Logger)
   Live wiring for Role 6 webhooks (11 Profile & Goals, 12 Nearby Healthier Food)
   + Detailed, webhook-ready views for Roles 1, 2, and 4.
   All totals, rings, sodium checks, comparisons, and IDs are computed in code.
   ========================================================================== */

(function () {
  "use strict";

  // The n8n chat widget calls scrollIntoView() on every new message. That also scrolls the
  // whole page, which jumped the user down the screen. Inside #chat, scroll only the chat's
  // own message box (to its newest message) and leave the page where it is.
  const nativeScrollIntoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (arg) {
    const chat = document.getElementById("chat");
    if (chat && chat.contains(this)) {
      let box = this.parentElement;
      while (box && box !== chat) {
        const oy = getComputedStyle(box).overflowY;
        if ((oy === "auto" || oy === "scroll") && box.scrollHeight > box.clientHeight) break;
        box = box.parentElement;
      }
      if (box && box !== chat) box.scrollTo({ top: box.scrollHeight, behavior: "smooth" });
      return;
    }
    return nativeScrollIntoView.call(this, arg);
  };

  const STORAGE_SETTINGS_KEY = "ca2_team2_settings_v1";
  // v3: receipt items now live only in meals (linked by receipt_id), so old v2 sample data is not reused
  const STORAGE_PREVIEW_KEY = "ca2_team2_preview_data_v3";
  const HPB_SODIUM_LIMIT_MG = 2000;
  const DAILY_FOOD_BUDGET_SGD = 16.0;

  // Singapore local dishes reference (approximate HPB-style demo values — made-up/reference only)
  const SG_DISH_PRESETS = {
    "Steamed Chicken Rice": { portion: "1 plate", kcal: 580, protein: 28, carbs: 68, fat: 20, sodium: 960, price: 5.0 },
    "Yong Tau Foo (Soup, 6 pcs)": { portion: "1 bowl", kcal: 420, protein: 24, carbs: 46, fat: 14, sodium: 820, price: 5.5 },
    "Sliced Fish Soup with Rice": { portion: "1 bowl + rice", kcal: 460, protein: 30, carbs: 58, fat: 9, sodium: 780, price: 6.0 },
    "Kaya Butter Toast & Soft-Boiled Eggs": { portion: "1 set", kcal: 390, protein: 16, carbs: 44, fat: 16, sodium: 410, price: 4.2 },
    "Thunder Tea Rice (Lei Cha)": { portion: "1 bowl", kcal: 490, protein: 18, carbs: 64, fat: 16, sodium: 690, price: 6.5 },
    "Economy Rice (2 Veg, 1 Steamed Meat)": { portion: "1 plate", kcal: 540, protein: 26, carbs: 66, fat: 17, sodium: 880, price: 4.8 },
    "Ban Mian (Soup)": { portion: "1 bowl", kcal: 475, protein: 23, carbs: 64, fat: 12, sodium: 1040, price: 5.2 },
    "Nasi Lemak (Chicken Wing)": { portion: "1 plate", kcal: 660, protein: 24, carbs: 74, fat: 29, sodium: 920, price: 5.5 },
    "Kopi O Kosong": { portion: "1 cup", kcal: 10, protein: 0, carbs: 2, fat: 0, sodium: 15, price: 1.4 }
  };

  function getTodaySG() {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Singapore",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(new Date());
  }

  function shiftDate(isoDate, deltaDays) {
    const [y, m, d] = isoDate.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().slice(0, 10);
  }

  function formatDateLabel(isoDate, todayIso) {
    if (isoDate === todayIso) return "Today";
    if (isoDate === shiftDate(todayIso, -1)) return "Yesterday";
    if (isoDate === shiftDate(todayIso, 1)) return "Tomorrow";
    const [y, m, d] = isoDate.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-SG", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC"
    });
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function fmtMoney(n) {
    const v = Number(n);
    return Number.isFinite(v) ? "$" + v.toFixed(2) : "$0.00";
  }

  function fmtNum(n) {
    const v = Number(n);
    return Number.isFinite(v) ? Math.round(v).toLocaleString("en-SG") : "0";
  }

  // Crisp monochrome SVG icons per meal band (zero emojis)
  function bandIconSvg(band) {
    if (band === "breakfast") {
      return `<svg class="ic" viewBox="0 0 24 24"><path d="M12 2v3"/><path d="M4.93 7.93l2.12 2.12"/><path d="M19.07 7.93l-2.12 2.12"/><path d="M3 16h18"/><path d="M7 16a5 5 0 0 1 10 0"/></svg>`;
    }
    if (band === "lunch") {
      return `<svg class="ic" viewBox="0 0 24 24"><path d="M4 11h16a8 8 0 0 1-16 0Z"/><path d="M9 6v2"/><path d="M12 5v3"/><path d="M15 6v2"/></svg>`;
    }
    if (band === "dinner") {
      return `<svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3"/></svg>`;
    }
    if (band === "snack") {
      return `<svg class="ic" viewBox="0 0 24 24"><path d="M5 8h11v7a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V8Z"/><path d="M16 10h2a2 2 0 0 1 0 4h-2"/></svg>`;
    }
    return `<svg class="ic" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12h8"/></svg>`;
  }

  // =========================================================================
  // Settings & Preview State
  // =========================================================================
  function loadSettings() {
    const base = window.CA2_CONFIG || { defaultProfileId: "demo", webhooks: {} };
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_SETTINGS_KEY) || "null");
      if (saved && typeof saved === "object") {
        return {
          profileId: saved.profileId || base.defaultProfileId || "demo",
          webhooks: { ...(base.webhooks || {}), ...(saved.webhooks || {}) }
        };
      }
    } catch (_) {
      // ignore corrupted storage
    }
    return {
      profileId: base.defaultProfileId || "demo",
      webhooks: { ...(base.webhooks || {}) }
    };
  }

  function saveSettings(settings) {
    localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
  }

  function buildInitialPreviewData(today) {
    const yest = shiftDate(today, -1);
    const twoAgo = shiftDate(today, -2);
    return {
      meals: [
        {
          meal_id: `${today}_breakfast_kaya-toast_0815`,
          date: today,
          logged_time: "08:15",
          meal_type: "breakfast",
          item_name: "Kaya Butter Toast & Soft-Boiled Eggs",
          portion: "1 set",
          calories: 390,
          protein: 16,
          carbs: 44,
          fat: 16,
          sodium: 410,
          price_sgd: 4.2,
          source: "chat",
        },
        {
          // Items read from a receipt live ONLY here (meals diary), tagged with receipt_id.
          // The Receipts tab keeps just the receipt header and looks these items up by receipt_id.
          meal_id: `${today}_lunch_yong-tau-foo_1228`,
          date: today,
          logged_time: "12:28",
          meal_type: "lunch",
          item_name: "Yong Tau Foo (Soup, 6 pcs)",
          portion: "1 bowl",
          calories: 420,
          protein: 24,
          carbs: 46,
          fat: 14,
          sodium: 820,
          price_sgd: 5.5,
          source: "receipt",
          receipt_id: `${today}_rcpt_001`
        },
        {
          meal_id: `${today}_lunch_kopi-o-kosong_1228`,
          date: today,
          logged_time: "12:28",
          meal_type: "lunch",
          item_name: "Kopi O Kosong",
          portion: "1 cup",
          calories: 10,
          protein: 0,
          carbs: 2,
          fat: 0,
          sodium: 15,
          price_sgd: 1.4,
          source: "receipt",
          receipt_id: `${today}_rcpt_001`
        },
        {
          meal_id: `${yest}_breakfast_soft-boiled-eggs_0830`,
          date: yest,
          logged_time: "08:30",
          meal_type: "breakfast",
          item_name: "Soft-Boiled Eggs & Wholemeal Toast",
          portion: "2 eggs + 2 slices",
          calories: 310,
          protein: 18,
          carbs: 34,
          fat: 11,
          sodium: 340,
          price_sgd: 3.6,
          source: "chat",
        },
        {
          meal_id: `${yest}_lunch_steamed-chicken-rice_1245`,
          date: yest,
          logged_time: "12:45",
          meal_type: "lunch",
          item_name: "Steamed Chicken Rice",
          portion: "1 plate",
          calories: 580,
          protein: 28,
          carbs: 68,
          fat: 20,
          sodium: 960,
          price_sgd: 5.0,
          source: "meal_photo",
        },
        {
          meal_id: `${yest}_dinner_sliced-fish-soup_1854`,
          date: yest,
          logged_time: "18:54",
          meal_type: "dinner",
          item_name: "Sliced Fish Soup with Rice",
          portion: "1 bowl + rice",
          calories: 460,
          protein: 30,
          carbs: 58,
          fat: 9,
          sodium: 780,
          price_sgd: 6.0,
          source: "receipt",
          receipt_id: `${yest}_rcpt_002`
        },
        {
          meal_id: `${yest}_dinner_homemade-barley_1854`,
          date: yest,
          logged_time: "18:54",
          meal_type: "dinner",
          item_name: "Homemade Barley (Kosong)",
          portion: "1 cup",
          calories: 45,
          protein: 0,
          carbs: 11,
          fat: 0,
          sodium: 5,
          price_sgd: 1.8,
          source: "receipt",
          receipt_id: `${yest}_rcpt_002`
        },
        {
          meal_id: `${twoAgo}_lunch_thunder-tea-rice_1220`,
          date: twoAgo,
          logged_time: "12:20",
          meal_type: "lunch",
          item_name: "Thunder Tea Rice (Lei Cha)",
          portion: "1 bowl",
          calories: 490,
          protein: 18,
          carbs: 64,
          fat: 16,
          sodium: 690,
          price_sgd: 6.5,
          source: "web",
        }
      ],
      plan: [
        { day: "Mon", items: [{ id: "p1", slot: "B", name: "Oatmeal & Banana", kcal: 340, price: 2.5 }, { id: "p2", slot: "L", name: "Yong Tau Foo Soup", kcal: 420, price: 5.5 }, { id: "p3", slot: "D", name: "Sliced Fish Soup + Rice", kcal: 460, price: 6.0 }] },
        { day: "Tue", items: [{ id: "p4", slot: "B", name: "Kaya Toast & Eggs", kcal: 390, price: 4.2 }, { id: "p5", slot: "L", name: "Thunder Tea Rice", kcal: 490, price: 6.5 }, { id: "p6", slot: "D", name: "Economy Rice (2 Veg, 1 Meat)", kcal: 540, price: 4.8 }] },
        { day: "Wed", items: [{ id: "p7", slot: "B", name: "Wholemeal Egg Sandwich", kcal: 360, price: 3.8 }, { id: "p8", slot: "L", name: "Ban Mian Soup", kcal: 475, price: 5.2 }, { id: "p9", slot: "D", name: "Grilled Chicken Salad", kcal: 440, price: 7.5 }] },
        { day: "Thu", items: [{ id: "p10", slot: "B", name: "Nasi Lemak (Chicken Wing)", kcal: 660, price: 5.5 }, { id: "p11", slot: "L", name: "Steamed Chicken Rice", kcal: 580, price: 5.0 }, { id: "p12", slot: "D", name: "Laksa + Iced Teh", kcal: 890, price: 7.2 }] },
        { day: "Fri", items: [{ id: "p13", slot: "B", name: "Soft-Boiled Eggs & Kopi O", kcal: 180, price: 3.0 }, { id: "p14", slot: "L", name: "Sliced Fish Bee Hoon", kcal: 440, price: 5.8 }, { id: "p15", slot: "D", name: "Bibimbap (Light Sauce)", kcal: 560, price: 7.0 }] },
        { day: "Sat", items: [{ id: "p16", slot: "L", name: "Steamed Dim Sum Set", kcal: 520, price: 8.5 }, { id: "p17", slot: "D", name: "Home-Cooked Stir Fry", kcal: 540, price: 4.0 }] },
        { day: "Sun", items: [{ id: "p18", slot: "L", name: "Cold Soba & Edamame", kcal: 460, price: 6.5 }, { id: "p19", slot: "D", name: "Steamed Fish & Brown Rice", kcal: 510, price: 6.8 }] }
      ],
      budgets: [
        { category: "Food", spent: 198.4, limit: 220, lastMonth: 175.0 },
        { category: "Transport", spent: 64.2, limit: 90, lastMonth: 68.5 },
        { category: "Groceries", spent: 58.0, limit: 80, lastMonth: 52.0 },
        { category: "Education", spent: 42.0, limit: 40, lastMonth: 28.0 },
        { category: "Entertainment", spent: 22.5, limit: 50, lastMonth: 35.0 }
      ],
      receipts: [
        {
          receipt_id: `${today}_rcpt_001`,
          date: today,
          time: "12:28",
          merchant: "RP South Canteen — Stall 4",
          type: "receipt",
          // No item list here: items are the meals with this receipt_id
          total_sgd: 6.9
        },
        {
          receipt_id: `${yest}_rcpt_002`,
          date: yest,
          time: "18:54",
          merchant: "Causeway Point Food Republic",
          type: "receipt",
          total_sgd: 7.8
        }
      ],
      report: {
        report_id: `${today.slice(0, 7)}_0901`,
        month: today.slice(0, 7),
        summary:
          "Total spending this month is $385.10, up 7.4% (+$26.60) compared to last month ($358.50). " +
          "Education exceeded its $40.00 cap by $2.00 (+50.0% vs last month), and Food has reached 90.2% of its $220.00 limit. " +
          "Transport (-6.3%) and Entertainment (-35.7%) remain comfortably below target.",
        created_at: new Date().toISOString()
      }
    };
  }

  function loadPreviewData(today) {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_PREVIEW_KEY) || "null");
      if (saved && Array.isArray(saved.meals) && Array.isArray(saved.budgets)) {
        return saved;
      }
    } catch (_) {
      // ignore
    }
    return buildInitialPreviewData(today);
  }

  function savePreviewData() {
    localStorage.setItem(STORAGE_PREVIEW_KEY, JSON.stringify(state.preview));
  }

  const TODAY = getTodaySG();
  const state = {
    today: TODAY,
    selectedDate: TODAY,
    activeTab: "today",
    settings: loadSettings(),
    preview: loadPreviewData(TODAY),
    recSearch: "",
    recSource: "all",
    liveProfile: null,
    liveProfileFound: false,
    liveProfileOnline: false,
    mapDiet: "none",
    mapDietPicked: false,
    mapResults: [],
    mapSaved: [],
    mapCentre: null,
    map: null,
    mapReady: false,
    mapMarkers: [],
    servingMult: 1
  };

  // =========================================================================
  // Webhook Caller
  // =========================================================================
  async function postWebhook(url, payload) {
    if (!url || !url.trim()) {
      return { ok: false, networkError: true, data: { status: "unconfigured", reason: "No webhook URL configured." } };
    }
    try {
      const res = await fetch(url.trim(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const text = await res.text();
      let data = null;
      try {
        data = JSON.parse(text);
      } catch (_) {
        data = { status: "error", reason: `Unexpected non-JSON response (HTTP ${res.status}).` };
      }
      return { ok: res.ok, httpStatus: res.status, data };
    } catch (_) {
      const origin = window.location.origin === "null" ? "file:/// (blocked)" : window.location.origin;
      return {
        ok: false,
        networkError: true,
        data: {
          status: "error",
          reason: `Can't connect right now. Check the n8n workflow is active and allows ${origin}. (${url})`
        }
      };
    }
  }

  // =========================================================================
  // Banner & Universal 2-Step Confirm Modal
  // =========================================================================
  function showBanner(id, type, message) {
    const el = document.getElementById(id);
    if (!el) return;
    if (!message) {
      el.className = "banner hidden";
      el.innerHTML = "";
      return;
    }
    el.className = `banner ${type}`;
    el.innerHTML = `<span>${esc(message)}</span>`;
  }

  let confirmCallback = null;

  function openConfirmModal({ title, message, entryHtml, changes, confirmLabel, danger, onConfirm }) {
    const modal = document.getElementById("confirm-modal");
    document.getElementById("confirm-modal-title").textContent = title || "Confirm Action";
    document.getElementById("confirm-message").textContent = message || "Confirm this action?";

    const detailsEl = document.getElementById("confirm-details");
    let html = "";
    if (changes && Object.keys(changes).length > 0) {
      html += `<div class="table-wrap"><table class="data-table"><thead><tr><th>Field</th><th>Current</th><th>New</th></tr></thead><tbody>`;
      for (const [k, c] of Object.entries(changes)) {
        html += `<tr><td><strong>${esc(k)}</strong></td><td class="mono">${esc(c.from || "—")}</td><td class="mono"><strong>${esc(c.to || "—")}</strong></td></tr>`;
      }
      html += `</tbody></table></div>`;
    }
    if (entryHtml) {
      html += `<div class="entry-preview">${entryHtml}</div>`;
    }
    detailsEl.innerHTML = html;

    const okBtn = document.getElementById("confirm-ok-btn");
    okBtn.textContent = confirmLabel || "Confirm";
    okBtn.className = danger ? "btn btn-danger" : "btn btn-primary";
    okBtn.disabled = false;

    confirmCallback = onConfirm;
    modal.classList.remove("hidden");
  }

  function closeConfirmModal() {
    document.getElementById("confirm-modal").classList.add("hidden");
    confirmCallback = null;
  }

  document.getElementById("confirm-cancel-btn").addEventListener("click", closeConfirmModal);
  document.getElementById("confirm-cancel-x").addEventListener("click", closeConfirmModal);
  document.getElementById("confirm-ok-btn").addEventListener("click", async () => {
    if (!confirmCallback) return;
    const btn = document.getElementById("confirm-ok-btn");
    const fn = confirmCallback;
    btn.disabled = true;
    btn.textContent = "Saving...";
    try {
      await fn();
    } finally {
      closeConfirmModal();
    }
  });

  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = document.getElementById(btn.getAttribute("data-close-modal"));
      if (target) target.classList.add("hidden");
    });
  });

  // =========================================================================
  // Tab Navigation
  // =========================================================================
  // One chat for the whole app: the Assistant card lives on Today & Chat, and is moved
  // beside the map while the Map tab is open (same widget, so the conversation is kept).
  let chatHomeMarker = null;
  function placeChatCard(tabName) {
    const card = document.getElementById("chat-card");
    const slot = document.getElementById("map-chat-slot");
    if (!card || !slot) return;
    if (!chatHomeMarker) {
      chatHomeMarker = document.createComment("chat-card home");
      card.parentNode.insertBefore(chatHomeMarker, card);
    }
    if (tabName === "map") {
      if (card.parentNode !== slot) slot.appendChild(card);
    } else if (card.previousSibling !== chatHomeMarker) {
      chatHomeMarker.parentNode.insertBefore(card, chatHomeMarker.nextSibling);
    }
  }

  // Size the map + chat row to the space left below it, so both show in full on open
  function fitMapRow() {
    const row = document.querySelector("#panel-map .map-chat-layout");
    if (!row || state.activeTab !== "map") return;
    const top = row.getBoundingClientRect().top + window.scrollY;
    const bnav = document.querySelector(".bottom-nav");   // fixed bar on phones covers the bottom
    const bottom = bnav && getComputedStyle(bnav).display !== "none" ? bnav.offsetHeight : 0;
    const h = Math.max(420, window.innerHeight - top - bottom - 16);
    row.style.setProperty("--map-fit", Math.round(h) + "px");
    if (state.map) state.map.resize();
  }
  window.addEventListener("resize", fitMapRow);

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.body.dataset.tab = tabName;
    if (window.gymBuddy) window.gymBuddy.setTab(tabName);
    placeChatCard(tabName);
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      const match = btn.dataset.tab === tabName;
      btn.classList.toggle("active", match);
      btn.setAttribute("aria-selected", String(match));
    });
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("active", panel.id === `panel-${tabName}`);
    });
    const bnavKey = ["today", "records", "budgets"].includes(tabName) ? tabName : "more";
    setBottomNavActive(bnavKey);

    if (tabName === "map") {
      window.scrollTo(0, 0);
      fitMapRow();
      initOrResizeMap();
      loadSavedPlaces();
    } else if (tabName === "profile") {
      loadProfile(state.settings.profileId);
    } else if (tabName === "records") {
      renderRecordsTab();
    } else if (tabName === "plan") {
      renderPlanTab();
    } else if (tabName === "budgets") {
      renderBudgetsTab();
    } else if (tabName === "reports") {
      renderReportsTab();
    } else {
      renderHomeDashboard();
    }
  }

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });
  document.querySelectorAll("[data-goto-tab]").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.gotoTab));
  });
  document.getElementById("header-profile-btn").addEventListener("click", () => switchTab("profile"));

  // Dark / light switch (saved in this browser)
  const themeBtn = document.getElementById("theme-toggle-btn");
  function syncThemeLabel() {
    const dark = document.documentElement.classList.contains("dark");
    themeBtn.querySelector(".theme-label").textContent = dark ? "Light" : "Dark";
    themeBtn.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
  }
  if (themeBtn) {
    syncThemeLabel();
    themeBtn.addEventListener("click", () => {
      const dark = document.documentElement.classList.toggle("dark");
      try { localStorage.setItem("ca2_theme", dark ? "dark" : "light"); } catch (_) {}
      syncThemeLabel();
    });
  }

  // Phone bottom tab bar
  function setBottomNavActive(key) {
    document.querySelectorAll(".bnav-btn").forEach((b) => {
      const on = b.dataset.bnav === key;
      b.classList.toggle("active", on);
      if (on) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    });
  }

  document.querySelectorAll(".bnav-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.bnav;
      if (key === "more") {
        document.getElementById("more-modal").classList.remove("hidden");
        return;
      }
      if (key === "chat") {
        switchTab("today");
        setBottomNavActive("chat");
        document.getElementById("chat-card").scrollIntoView({ block: "start" });
        return;
      }
      switchTab(key);
      window.scrollTo(0, 0);
    });
  });

  document.querySelectorAll("[data-more-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById("more-modal").classList.add("hidden");
      switchTab(btn.dataset.moreTab);
      window.scrollTo(0, 0);
    });
  });

  // Tap the dark area around the More sheet to close it
  document.getElementById("more-modal").addEventListener("click", (e) => {
    if (e.target.id === "more-modal") e.currentTarget.classList.add("hidden");
  });

  document.querySelectorAll(".example-chip").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const text = btn.dataset.copyPrompt || "";
      const hint = btn.querySelector(".copy-hint");
      const showHint = (msg) => {
        if (!hint) return;
        hint.textContent = msg;
        btn.classList.add("copied");
        setTimeout(() => { hint.textContent = ""; btn.classList.remove("copied"); }, 1400);
      };
      // Put the prompt straight into the n8n chat box if it is on the page
      const box = document.querySelector("#chat textarea");
      if (box) {
        box.value = text;
        box.dispatchEvent(new Event("input", { bubbles: true }));
        box.focus();
        showHint("Added");
        return;
      }
      try {
        await navigator.clipboard.writeText(text);
        showHint("Copied");
      } catch (_) {
        showHint("Copy failed");
      }
    });
  });

  // =========================================================================
  // 7-Day Strip with Calorie Fill Micro-Bars + Meal / Receipt markers
  // =========================================================================
  // Per-day summary used by the strip and the calendar: meals, kcal, receipts
  function dayStats() {
    const stats = {};
    const get = (iso) => (stats[iso] = stats[iso] || { meals: 0, kcal: 0, receipts: 0 });
    for (const m of state.preview.meals) {
      const s = get(m.date);
      s.meals += 1;
      s.kcal += Number(m.calories) || 0;
    }
    for (const r of state.preview.receipts) get(r.date).receipts += 1;
    return stats;
  }

  function dayMarksHtml(s) {
    return `<span class="day-marks">
        <span class="mark mark-meal ${s && s.meals ? "" : "off"}"></span>
        <span class="mark mark-rcpt ${s && s.receipts ? "" : "off"}"></span>
      </span>`;
  }

  function dayTitle(iso, s) {
    if (!s) return `${iso}: nothing recorded`;
    const parts = [`${s.meals} meal${s.meals === 1 ? "" : "s"}`, `${fmtNum(s.kcal)} kcal`];
    if (s.receipts) parts.push(`${s.receipts} receipt${s.receipts === 1 ? "" : "s"}`);
    return `${iso}: ${parts.join(" · ")}`;
  }

  function formatShortDate(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-SG", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC"
    });
  }

  function selectDate(iso) {
    state.selectedDate = iso;
    renderHomeDashboard();
    renderRecordsTab();
  }

  function renderDayStrip(containerId, labelId, isoLabelId) {
    const strip = document.getElementById(containerId);
    const label = document.getElementById(labelId);
    const isoEl = document.getElementById(isoLabelId);
    if (!strip || !label) return;

    label.textContent = formatDateLabel(state.selectedDate, state.today);
    if (isoEl) isoEl.textContent = formatShortDate(state.selectedDate);

    // Show the last 7 days up to today; if the picked date is outside that, centre the strip on it
    const inLastWeek = state.selectedDate <= state.today && state.selectedDate >= shiftDate(state.today, -6);
    const stripEnd = inLastWeek ? state.today : shiftDate(state.selectedDate, 3);

    const goal = state.liveProfile?.profile?.calorie_goal || 2000;
    const stats = dayStats();

    let html = "";
    for (let i = -6; i <= 0; i++) {
      const iso = shiftDate(stripEnd, i);
      const [y, m, d] = iso.split("-").map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d));
      const dow = dt.toLocaleDateString("en-SG", { weekday: "short", timeZone: "UTC" }).slice(0, 3);
      const s = stats[iso];
      const fillPct = Math.min(100, Math.round(((s ? s.kcal : 0) / goal) * 100));
      const active = iso === state.selectedDate ? "active" : "";
      html += `
        <button type="button" class="day-cell ${active}" data-select-date="${iso}" title="${esc(dayTitle(iso, s))}">
          <span class="dow">${dow}</span>
          <span class="dom tabular">${d}</span>
          ${dayMarksHtml(s)}
          <span class="day-mini-bar"><span class="day-mini-fill" style="display:block; width:${fillPct}%;"></span></span>
        </button>`;
    }
    strip.innerHTML = html;
    strip.querySelectorAll("[data-select-date]").forEach((btn) => {
      btn.addEventListener("click", () => selectDate(btn.dataset.selectDate));
    });
  }

  // =========================================================================
  // Calendar pop-up: month/year pickers, marks on days with meals / receipts
  // =========================================================================
  const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July",
    "August", "September", "October", "November", "December"];
  const cal = { year: 0, month: 0 }; // month is 0-11

  function openCalendar() {
    const [y, m] = state.selectedDate.split("-").map(Number);
    cal.year = y;
    cal.month = m - 1;
    renderCalendar();
    document.getElementById("cal-modal").classList.remove("hidden");
  }

  function closeCalendar() {
    document.getElementById("cal-modal").classList.add("hidden");
  }

  function renderCalendar() {
    const pad = (n) => String(n).padStart(2, "0");
    const isoOf = (y, m0, d) => new Date(Date.UTC(y, m0, d)).toISOString().slice(0, 10);

    // Month / year dropdowns (years: 3 back to 1 ahead of today, plus the year in view)
    const monthSel = document.getElementById("cal-month");
    monthSel.innerHTML = MONTH_NAMES.map((n, i) => `<option value="${i}">${n}</option>`).join("");
    monthSel.value = String(cal.month);
    const todayYear = Number(state.today.slice(0, 4));
    const years = new Set([cal.year]);
    for (let y = todayYear - 3; y <= todayYear + 1; y++) years.add(y);
    const yearSel = document.getElementById("cal-year");
    yearSel.innerHTML = [...years].sort().map((y) => `<option value="${y}">${y}</option>`).join("");
    yearSel.value = String(cal.year);

    // 6-week grid starting on the Sunday on/before the 1st
    const stats = dayStats();
    const firstDow = new Date(Date.UTC(cal.year, cal.month, 1)).getUTCDay();
    const monthPrefix = `${cal.year}-${pad(cal.month + 1)}`;
    let html = "";
    let mealDays = 0;
    let receiptCount = 0;
    for (let i = 0; i < 42; i++) {
      const iso = isoOf(cal.year, cal.month, 1 - firstDow + i);
      const s = stats[iso];
      const inMonth = iso.startsWith(monthPrefix);
      if (inMonth && s) {
        if (s.meals) mealDays += 1;
        receiptCount += s.receipts;
      }
      const cls = [
        "cal-day",
        inMonth ? "" : "other-month",
        iso === state.today ? "today" : "",
        iso === state.selectedDate ? "active" : ""
      ].join(" ");
      html += `
        <button type="button" class="${cls}" data-cal-date="${iso}" title="${esc(dayTitle(iso, s))}">
          <span class="tabular">${Number(iso.slice(8))}</span>
          ${dayMarksHtml(s)}
        </button>`;
    }
    const days = document.getElementById("cal-days");
    days.innerHTML = html;
    days.querySelectorAll("[data-cal-date]").forEach((btn) => {
      btn.addEventListener("click", () => {
        closeCalendar();
        selectDate(btn.dataset.calDate);
      });
    });

    document.getElementById("cal-month-summary").textContent =
      mealDays || receiptCount
        ? `${MONTH_NAMES[cal.month]}: meals logged on ${mealDays} day(s), ${receiptCount} receipt(s).`
        : `${MONTH_NAMES[cal.month]}: nothing recorded yet.`;
  }

  function shiftCalendarMonth(delta) {
    const d = new Date(Date.UTC(cal.year, cal.month + delta, 1));
    cal.year = d.getUTCFullYear();
    cal.month = d.getUTCMonth();
    renderCalendar();
  }

  document.getElementById("cal-prev").addEventListener("click", () => shiftCalendarMonth(-1));
  document.getElementById("cal-next").addEventListener("click", () => shiftCalendarMonth(1));
  document.getElementById("cal-month").addEventListener("change", (e) => {
    cal.month = Number(e.target.value);
    renderCalendar();
  });
  document.getElementById("cal-year").addEventListener("change", (e) => {
    cal.year = Number(e.target.value);
    renderCalendar();
  });
  document.getElementById("cal-today").addEventListener("click", () => {
    closeCalendar();
    selectDate(state.today);
  });
  // Tap the dark area around the calendar to close it
  document.getElementById("cal-modal").addEventListener("click", (e) => {
    if (e.target.id === "cal-modal") closeCalendar();
  });

  function bindDayNav(prevId, nextId, todayId, pickId) {
    document.getElementById(pickId).addEventListener("click", openCalendar);
    document.getElementById(prevId).addEventListener("click", () => selectDate(shiftDate(state.selectedDate, -1)));
    document.getElementById(nextId).addEventListener("click", () => selectDate(shiftDate(state.selectedDate, 1)));
    document.getElementById(todayId).addEventListener("click", () => selectDate(state.today));
  }

  bindDayNav("home-prev-day", "home-next-day", "home-today-btn", "home-date-pick");
  bindDayNav("rec-prev-day", "rec-next-day", "rec-today-btn", "rec-date-pick");

  // =========================================================================
  // TAB 1: TODAY & CHAT DASHBOARD
  // =========================================================================
  function setRing(circleEl, pct, color) {
    if (!circleEl) return;
    const r = Number(circleEl.getAttribute("r"));
    const circ = 2 * Math.PI * r;
    const clamped = Math.max(0, Math.min(100, pct));
    circleEl.style.strokeDasharray = circ.toFixed(2);
    circleEl.style.strokeDashoffset = (circ * (1 - clamped / 100)).toFixed(2);
    if (color) circleEl.style.stroke = color;
  }

  // Friendly labels for the meals tab codes (data values stay the same)
  const SOURCE_LABELS = { chat: "Chat", meal_photo: "Photo", receipt: "Receipt", web: "Manual" };
  function sourceLabel(src) {
    return SOURCE_LABELS[src || "web"] || String(src || "");
  }
  function mealTypeLabel(t) {
    const v = String(t || "");
    return v ? v.charAt(0).toUpperCase() + v.slice(1) : "";
  }

  // Compact row for the home page: icon, name, meal type + time, kcal, price
  function renderMealRowSimpleHtml(m) {
    const hasPrice = m.price_sgd !== "" && m.price_sgd !== null && m.price_sgd !== undefined;
    return `
      <div class="meal-simple">
        <div class="meal-simple-icon" title="${esc(sourceLabel(m.source))}">${bandIconSvg(m.meal_type)}</div>
        <div class="meal-simple-body">
          <div class="meal-simple-name">${esc(m.item_name)}</div>
          <div class="meal-simple-sub">${esc(mealTypeLabel(m.meal_type))} &middot; ${esc(m.logged_time || "--:--")} &middot; ${esc(sourceLabel(m.source))}</div>
        </div>
        <div class="meal-simple-nums tabular">
          <div class="meal-kcal">${fmtNum(m.calories)} kcal</div>
          <div class="meal-simple-price">${hasPrice ? fmtMoney(m.price_sgd) : "&mdash;"}</div>
        </div>
      </div>`;
  }

  function renderMealRowHtml(m, withActions) {
    const priceText =
      m.price_sgd !== "" && m.price_sgd !== null && m.price_sgd !== undefined
        ? `<span class="meal-price">${fmtMoney(m.price_sgd)}</span>`
        : `<span class="meal-price" style="color:var(--ink);">no price</span>`;
    const actions = withActions
      ? `<div class="meal-actions">
           <button type="button" class="btn btn-sm" data-edit-meal="${esc(m.meal_id)}">Edit</button>
           <button type="button" class="btn btn-danger-outline btn-sm" data-delete-meal="${esc(m.meal_id)}">Delete</button>
         </div>`
      : "";

    return `
      <div class="meal-row">
        <div class="meal-time-col" title="${esc(m.meal_type)}">
          ${bandIconSvg(m.meal_type)}
          <span class="meal-time-str">${esc(m.logged_time || "--:--")}</span>
        </div>
        <div class="meal-body">
          <div class="meal-top">
            <span class="meal-name">${esc(m.item_name)}</span>
            <div class="meal-numbers tabular">
              <span class="meal-kcal">${fmtNum(m.calories)} kcal</span>
              ${priceText}
            </div>
          </div>
          <div class="meal-macros-line tabular">
            <span class="m-p">P ${fmtNum(m.protein || 0)}g</span>
            <span class="m-c">C ${fmtNum(m.carbs || 0)}g</span>
            <span class="m-f">F ${fmtNum(m.fat || 0)}g</span>
            <span class="m-na">Na ${fmtNum(m.sodium || 0)}mg</span>
          </div>
          <div class="meal-meta">
            <span>${esc(m.portion)}</span>
            <span>&middot;</span>
            <span class="tag">${esc(mealTypeLabel(m.meal_type))}</span>
            ${
              m.receipt_id
                ? `<button type="button" class="tag tag-btn" data-open-receipt="${esc(m.receipt_id)}" title="View receipt details">${esc(sourceLabel(m.source))} &rsaquo;</button>`
                : `<span class="tag" title="ID: ${esc(m.meal_id)}">${esc(sourceLabel(m.source))}</span>`
            }
          </div>
        </div>
        ${actions}
      </div>`;
  }

  function renderHomeDashboard() {
    renderDayStrip("home-day-strip", "home-date-label", "home-date-iso");

    const dayMeals = state.preview.meals.filter((m) => m.date === state.selectedDate);
    const previewKcal = dayMeals.reduce((s, m) => s + (Number(m.calories) || 0), 0);
    const protein = dayMeals.reduce((s, m) => s + (Number(m.protein) || 0), 0);
    const carbs = dayMeals.reduce((s, m) => s + (Number(m.carbs) || 0), 0);
    const fat = dayMeals.reduce((s, m) => s + (Number(m.fat) || 0), 0);
    const sodium = dayMeals.reduce((s, m) => s + (Number(m.sodium) || 0), 0);
    const daySpend = dayMeals.reduce((s, m) => s + (Number(m.price_sgd) || 0), 0);

    const useLive =
      state.selectedDate === state.today &&
      state.liveProfile &&
      state.liveProfile.progress &&
      state.liveProfile.progress.available;

    const goalKcal = state.liveProfile?.profile?.calorie_goal || 2000;
    const eatenKcal = useLive ? state.liveProfile.progress.total_kcal : previewKcal;
    const mealCount = useLive ? state.liveProfile.progress.meals_today : dayMeals.length;
    const remaining = goalKcal - eatenKcal;
    const pct = goalKcal > 0 ? Math.round((eatenKcal / goalKcal) * 100) : 0;

    const ringColor = "var(--ink)";
    setRing(document.getElementById("home-cal-ring"), pct, ringColor);
    window.__buddyPct = pct;
    if (window.gymBuddy) window.gymBuddy.update(pct);

    document.getElementById("home-cal-left").textContent = fmtNum(Math.abs(remaining));
    document.getElementById("home-cal-left-label").textContent =
      remaining < 0
        ? `Over daily goal (${formatDateLabel(state.selectedDate, state.today)})`
        : `Remaining (${formatDateLabel(state.selectedDate, state.today)})`;
    document.getElementById("home-cal-eaten").textContent = `${fmtNum(eatenKcal)} kcal`;
    document.getElementById("home-cal-goal").textContent = `Goal ${fmtNum(goalKcal)} kcal`;
    document.getElementById("home-meal-count").textContent = String(mealCount);
    const sources = [...new Set(dayMeals.map((m) => sourceLabel(m.source)))].join(", ") || "None yet";
    document.getElementById("home-meal-sources").textContent = sources;
    document.getElementById("home-day-spend").textContent = fmtMoney(daySpend);

    const sodiumEl = document.getElementById("home-day-sodium");
    sodiumEl.textContent = `${fmtNum(sodium)} mg`;
    sodiumEl.style.color =
      sodium >= HPB_SODIUM_LIMIT_MG ? "var(--danger)" : sodium >= 1600 ? "var(--warn)" : "var(--ink)";

    document.getElementById("home-cal-pct").textContent = `${pct}%`;

    const statusMsg = document.getElementById("home-cal-status-msg");
    const sourcePill = document.getElementById("home-cal-source-pill");
    if (useLive) {
      statusMsg.textContent = state.liveProfile.progress.message;
      sourcePill.textContent = "Live";
      sourcePill.className = "tag live";
    } else if (state.liveProfile && state.selectedDate === state.today) {
      statusMsg.textContent = state.liveProfile.progress?.message || "Profile live (meals tab unavailable).";
      sourcePill.textContent = "Partly live";
      sourcePill.className = "tag warn";
    } else {
      statusMsg.textContent =
        state.selectedDate === state.today
          ? "Showing sample data until your profile is connected."
          : `Showing ${dayMeals.length} meal(s) recorded on ${state.selectedDate}.`;
      sourcePill.textContent = "Sample data";
      sourcePill.className = "tag";
    }

    // Macros (25% P, 45% C, 30% F)
    const targetP = Math.round((goalKcal * 0.25) / 4);
    const targetC = Math.round((goalKcal * 0.45) / 4);
    const targetF = Math.round((goalKcal * 0.30) / 9);
    const pctP = targetP ? Math.round((protein / targetP) * 100) : 0;
    const pctC = targetC ? Math.round((carbs / targetC) * 100) : 0;
    const pctF = targetF ? Math.round((fat / targetF) * 100) : 0;

    document.getElementById("macro-protein-left").textContent = protein <= targetP ? `${targetP - protein}g left` : `+${protein - targetP}g over`;
    document.getElementById("macro-protein-sub").textContent = `${protein} / ${targetP}g`;
    document.getElementById("pct-protein").textContent = `${pctP}%`;
    document.getElementById("bar-protein").style.width = `${Math.min(100, pctP)}%`;

    document.getElementById("macro-carbs-left").textContent = carbs <= targetC ? `${targetC - carbs}g left` : `+${carbs - targetC}g over`;
    document.getElementById("macro-carbs-sub").textContent = `${carbs} / ${targetC}g`;
    document.getElementById("pct-carbs").textContent = `${pctC}%`;
    document.getElementById("bar-carbs").style.width = `${Math.min(100, pctC)}%`;

    document.getElementById("macro-fat-left").textContent = fat <= targetF ? `${targetF - fat}g left` : `+${fat - targetF}g over`;
    document.getElementById("macro-fat-sub").textContent = `${fat} / ${targetF}g`;
    document.getElementById("pct-fat").textContent = `${pctF}%`;
    document.getElementById("bar-fat").style.width = `${Math.min(100, pctF)}%`;

    // Monthly Spending + Top 3 Categories
    const totalSpent = state.preview.budgets.reduce((s, b) => s + b.spent, 0);
    const totalBudget = state.preview.budgets.reduce((s, b) => s + b.limit, 0);
    const spendPct = totalBudget > 0 ? Math.round((totalSpent / totalBudget) * 100) : 0;
    const daysLeftInMonth = Math.max(1, 30 - Number(state.today.slice(8, 10)) + 1);
    const budgetLeft = totalBudget - totalSpent;
    const safePerDay = Math.max(0, budgetLeft / daysLeftInMonth);

    document.getElementById("home-spend-total").textContent = fmtMoney(totalSpent);
    document.getElementById("home-spend-budget").textContent = `of ${fmtMoney(totalBudget)}`;
    document.getElementById("home-spend-pace").textContent =
      budgetLeft >= 0
        ? `${fmtMoney(budgetLeft)} left · about ${fmtMoney(safePerDay)}/day`
        : `${fmtMoney(Math.abs(budgetLeft))} over budget`;

    const spendBar = document.getElementById("home-spend-bar");
    spendBar.style.width = `${Math.min(100, spendPct)}%`;
    spendBar.className = "progress-fill " + (spendPct >= 100 ? "danger" : spendPct >= 80 ? "warn" : "ok");

    // One short note for categories at/over their limit (full list is on the Budgets tab)
    const overCatsHome = state.preview.budgets.filter((c) => c.limit > 0 && c.spent >= c.limit);
    const nearCatsHome = state.preview.budgets.filter((c) => c.limit > 0 && c.spent < c.limit && c.spent / c.limit >= 0.8);
    let catNote = "";
    if (overCatsHome.length) {
      catNote = `<p class="spend-note danger">Over budget: ${esc(overCatsHome.map((c) => c.category).join(", "))}</p>`;
    } else if (nearCatsHome.length) {
      catNote = `<p class="spend-note warn">Almost at limit: ${esc(nearCatsHome.map((c) => c.category).join(", "))}</p>`;
    }
    document.getElementById("home-top-categories").innerHTML = catNote;

    // Logged Meals list on Home
    const recentList = document.getElementById("home-recent-list");
    document.getElementById("home-recent-sub").textContent =
      `${dayMeals.length} ${dayMeals.length === 1 ? "meal" : "meals"} · ${fmtNum(previewKcal)} kcal · ${fmtMoney(daySpend)}`;

    if (dayMeals.length === 0) {
      recentList.innerHTML = `<p class="empty-note">No meals yet for this day. Tap <strong>+ Add Meal</strong> or send a photo in the chat.</p>`;
    } else {
      recentList.innerHTML = dayMeals.map((m) => renderMealRowSimpleHtml(m)).join("");
    }
  }

  document.getElementById("home-quick-log-btn").addEventListener("click", () => openMealModal(""));

  // =========================================================================
  // TAB 2: RECORDS — 08 Meals Diary
  // =========================================================================
  function renderRecordsTab() {
    renderDayStrip("rec-day-strip", "rec-date-label", "rec-date-iso");

    const dayMealsAll = state.preview.meals.filter((m) => m.date === state.selectedDate);
    const totalKcal = dayMealsAll.reduce((s, m) => s + (Number(m.calories) || 0), 0);
    const totalP = dayMealsAll.reduce((s, m) => s + (Number(m.protein) || 0), 0);
    const totalC = dayMealsAll.reduce((s, m) => s + (Number(m.carbs) || 0), 0);
    const totalF = dayMealsAll.reduce((s, m) => s + (Number(m.fat) || 0), 0);
    const totalNa = dayMealsAll.reduce((s, m) => s + (Number(m.sodium) || 0), 0);
    const totalSgd = dayMealsAll.reduce((s, m) => s + (Number(m.price_sgd) || 0), 0);
    const goal = state.liveProfile?.profile?.calorie_goal || 2000;

    document.getElementById("rec-day-kcal").textContent = `${fmtNum(totalKcal)} kcal`;
    document.getElementById("rec-day-sgd").textContent = fmtMoney(totalSgd);

    document.getElementById("records-kpis").innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">Calories</div>
        <div class="kpi-val">${fmtNum(totalKcal)} kcal</div>
        <div class="kpi-sub">${goal - totalKcal >= 0 ? `${fmtNum(goal - totalKcal)} kcal under goal` : `${fmtNum(totalKcal - goal)} kcal over goal`}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Protein / carbs / fat</div>
        <div class="kpi-val" style="font-size:1.08rem;">${totalP}g / ${totalC}g / ${totalF}g</div>
        <div class="kpi-sub">Protein &middot; Carbs &middot; Fat</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Sodium</div>
        <div class="kpi-val" style="color:${totalNa >= HPB_SODIUM_LIMIT_MG ? "var(--danger)" : totalNa >= 1600 ? "var(--warn)" : "var(--ink)"};">${fmtNum(totalNa)} mg</div>
        <div class="kpi-sub">${Math.round((totalNa / HPB_SODIUM_LIMIT_MG) * 100)}% of 2,000 mg HPB guide</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Food spend</div>
        <div class="kpi-val">${fmtMoney(totalSgd)}</div>
        <div class="kpi-sub">${dayMealsAll.filter((m) => m.price_sgd !== "" && m.price_sgd !== null).length} of ${dayMealsAll.length} priced</div>
      </div>`;

    const q = state.recSearch.toLowerCase();
    const filtered = dayMealsAll.filter((m) => {
      const okSource = state.recSource === "all" || m.source === state.recSource;
      const okText = !q || m.item_name.toLowerCase().includes(q) || (m.portion || "").toLowerCase().includes(q);
      return okSource && okText;
    });

    const bands = [
      { key: "breakfast", label: "Breakfast · Morning" },
      { key: "lunch", label: "Lunch · Midday" },
      { key: "dinner", label: "Dinner · Evening" },
      { key: "snack", label: "Snack · Afternoon / Night" },
      { key: "other", label: "Other" }
    ];

    const container = document.getElementById("records-bands");
    container.innerHTML = bands
      .map((band) => {
        const items = filtered.filter((m) => (m.meal_type || "other") === band.key);
        const bandKcal = items.reduce((s, m) => s + (Number(m.calories) || 0), 0);
        const bandSgd = items.reduce((s, m) => s + (Number(m.price_sgd) || 0), 0);
        return `
          <div class="time-band">
            <div class="time-band-head">
              <span class="time-band-title">${band.label} (${items.length})</span>
              <span class="time-band-meta">${fmtNum(bandKcal)} kcal &middot; ${fmtMoney(bandSgd)}</span>
            </div>
            ${
              items.length === 0
                ? `<p class="field-hint" style="margin: 4px 0 8px;">No matching items in this band.</p>`
                : `<div class="meal-list">${items.map((m) => renderMealRowHtml(m, true)).join("")}</div>`
            }
          </div>`;
      })
      .join("");

    container.querySelectorAll("[data-edit-meal]").forEach((btn) => {
      btn.addEventListener("click", () => openMealModal(btn.dataset.editMeal));
    });
    container.querySelectorAll("[data-delete-meal]").forEach((btn) => {
      btn.addEventListener("click", () => confirmDeleteMeal(btn.dataset.deleteMeal));
    });
    // Tapping anywhere on a receipt item's row (or its Receipt tag) opens the receipt details.
    // Edit / Delete keep their own actions.
    container.querySelectorAll("[data-open-receipt]").forEach((btn) => {
      const row = btn.closest(".meal-row");
      if (!row) return;
      row.classList.add("meal-row-tappable");
      row.title = "Tap to see receipt details";
      row.addEventListener("click", (e) => {
        if (e.target.closest("[data-edit-meal], [data-delete-meal]")) return;
        openReceiptModal(btn.dataset.openReceipt);
      });
    });
  }

  document.getElementById("rec-search-input").addEventListener("input", (e) => {
    state.recSearch = e.target.value.trim();
    renderRecordsTab();
  });

  document.querySelectorAll("#rec-source-filter .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.recSource = btn.dataset.src;
      document.querySelectorAll("#rec-source-filter .seg-btn").forEach((b) => {
        b.classList.toggle("active", b === btn);
      });
      renderRecordsTab();
    });
  });

  // Meal Log / Edit Modal with Serving Multiplier + Live Macro/Sodium Preview
  function computeScaledMealMetrics() {
    const itemName = document.getElementById("mf-item").value.trim();
    const baseKcal = Number(document.getElementById("mf-base-kcal").value) || 0;
    const preset = SG_DISH_PRESETS[itemName];
    const mult = state.servingMult;
    const kcal = Math.round(baseKcal * mult);
    const protein = preset ? Math.round(preset.protein * mult) : Math.round((kcal * 0.22) / 4);
    const carbs = preset ? Math.round(preset.carbs * mult) : Math.round((kcal * 0.50) / 4);
    const fat = preset ? Math.round(preset.fat * mult) : Math.round((kcal * 0.28) / 9);
    const sodium = preset ? Math.round(preset.sodium * mult) : Math.round(kcal * 1.4);
    return { kcal, protein, carbs, fat, sodium };
  }

  function updateServingPreview() {
    const m = computeScaledMealMetrics();
    document.getElementById("mf-calc-preview").innerHTML =
      `<strong>${fmtNum(m.kcal)} kcal</strong> (${state.servingMult}&times;) &middot; ` +
      `<span class="m-p">P ${m.protein}g</span> &middot; <span class="m-c">C ${m.carbs}g</span> &middot; ` +
      `<span class="m-f">F ${m.fat}g</span> &middot; <span class="m-na">Na ${fmtNum(m.sodium)}mg</span>`;
  }

  function openMealModal(editId) {
    state.servingMult = 1;
    document.querySelectorAll("#mf-serving-pills .serving-pill").forEach((p) => {
      p.classList.toggle("active", Number(p.dataset.mult) === 1);
    });

    const editMeal = editId ? state.preview.meals.find((m) => m.meal_id === editId) : null;
    document.getElementById("meal-modal-title").textContent = editMeal ? "Edit Meal Entry" : "Log Meal Entry";
    document.getElementById("mf-edit-id").value = editMeal ? editMeal.meal_id : "";
    document.getElementById("mf-item").value = editMeal ? editMeal.item_name : "";
    document.getElementById("mf-band").value = editMeal ? editMeal.meal_type : "lunch";
    document.getElementById("mf-portion").value = editMeal ? editMeal.portion : "1 plate";
    document.getElementById("mf-base-kcal").value = editMeal ? editMeal.calories : 580;
    document.getElementById("mf-price").value = editMeal && editMeal.price_sgd !== "" ? editMeal.price_sgd : "";

    updateServingPreview();
    document.getElementById("meal-modal").classList.remove("hidden");
  }

  document.getElementById("mf-item").addEventListener("change", (e) => {
    const preset = SG_DISH_PRESETS[e.target.value.trim()];
    if (preset) {
      document.getElementById("mf-portion").value = preset.portion;
      document.getElementById("mf-base-kcal").value = preset.kcal;
      document.getElementById("mf-price").value = preset.price.toFixed(2);
      updateServingPreview();
    }
  });

  document.getElementById("mf-base-kcal").addEventListener("input", updateServingPreview);
  document.querySelectorAll("#mf-serving-pills .serving-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      state.servingMult = Number(pill.dataset.mult) || 1;
      document.querySelectorAll("#mf-serving-pills .serving-pill").forEach((p) => {
        p.classList.toggle("active", p === pill);
      });
      updateServingPreview();
    });
  });

  document.getElementById("open-log-meal-btn").addEventListener("click", () => openMealModal(""));

  document.getElementById("meal-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const editId = document.getElementById("mf-edit-id").value;
    const itemName = document.getElementById("mf-item").value.trim();
    const mealType = document.getElementById("mf-band").value;
    const basePortion = document.getElementById("mf-portion").value.trim();
    const priceRaw = document.getElementById("mf-price").value.trim();
    const price = priceRaw === "" ? "" : Number(priceRaw);

    const scaled = computeScaledMealMetrics();
    const finalPortion = state.servingMult === 1 ? basePortion : `${state.servingMult}x ${basePortion}`;

    document.getElementById("meal-modal").classList.add("hidden");

    const nowTime = new Date().toTimeString().slice(0, 5);
    const nowHHmm = nowTime.replace(":", "");
    const slug = itemName.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 22);
    const existing = editId ? state.preview.meals.find((m) => m.meal_id === editId) : null;

    const mealObj = {
      meal_id: editId || `${state.selectedDate}_${mealType}_${slug}_${nowHHmm}`,
      date: state.selectedDate,
      logged_time: existing?.logged_time || nowTime,
      meal_type: mealType,
      item_name: itemName,
      portion: finalPortion,
      calories: scaled.kcal,
      protein: scaled.protein,
      carbs: scaled.carbs,
      fat: scaled.fat,
      sodium: scaled.sodium,
      price_sgd: price,
      source: existing?.source || "web",
      receipt_id: existing?.receipt_id || ""
    };

    openConfirmModal({
      title: editId ? "Confirm Meal Update" : "Confirm New Meal",
      message: editId
        ? `Update "${itemName}" on ${state.selectedDate}?`
        : `Save "${itemName}" (${fmtNum(scaled.kcal)} kcal) to ${state.selectedDate}?`,
      entryHtml:
        `<strong>${esc(mealObj.item_name)}</strong> &middot; ${esc(mealObj.portion)} &middot; ` +
        `<strong>${fmtNum(mealObj.calories)} kcal</strong>` +
        (price !== "" ? ` &middot; ${fmtMoney(price)}` : " &middot; No price") +
        `<div class="meal-macros-line" style="margin-top:6px;">` +
        `<span class="m-p">P ${scaled.protein}g</span><span class="m-c">C ${scaled.carbs}g</span>` +
        `<span class="m-f">F ${scaled.fat}g</span><span class="m-na">Na ${fmtNum(scaled.sodium)}mg</span></div>`,
      confirmLabel: editId ? "Confirm Update" : "Confirm & Save",
      danger: false,
      onConfirm: async () => {
        if (state.settings.webhooks.meals) {
          await postWebhook(state.settings.webhooks.meals, {
            action: editId ? "edit" : "add",
            confirm: true,
            meal: mealObj
          });
        }
        if (editId) {
          const idx = state.preview.meals.findIndex((m) => m.meal_id === editId);
          if (idx >= 0) state.preview.meals[idx] = mealObj;
        } else {
          state.preview.meals.unshift(mealObj);
        }
        savePreviewData();
        renderRecordsTab();
        renderHomeDashboard();
        showBanner("records-banner", "ok", `Saved "${mealObj.item_name}" (${fmtNum(mealObj.calories)} kcal).`);
      }
    });
  });

  function confirmDeleteMeal(mealId) {
    const meal = state.preview.meals.find((m) => m.meal_id === mealId);
    if (!meal) return;
    openConfirmModal({
      title: "Confirm Delete Meal",
      message: `Delete "${meal.item_name}" from ${meal.date}?`,
      entryHtml: `<strong>${esc(meal.item_name)}</strong> &middot; ${esc(meal.portion)} &middot; ${fmtNum(meal.calories)} kcal &middot; ${esc(mealTypeLabel(meal.meal_type))}, ${esc(meal.date)}`,
      confirmLabel: "Confirm Delete",
      danger: true,
      onConfirm: async () => {
        if (state.settings.webhooks.meals) {
          await postWebhook(state.settings.webhooks.meals, { action: "delete", meal_id: mealId, confirm: true });
        }
        state.preview.meals = state.preview.meals.filter((m) => m.meal_id !== mealId);
        savePreviewData();
        renderRecordsTab();
        renderHomeDashboard();
        showBanner("records-banner", "ok", `Deleted "${meal.item_name}".`);
      }
    });
  }

  // =========================================================================
  // TAB 3: PLAN — 13 Meal Planner
  // =========================================================================
  function renderPlanTab() {
    const goalKcal = state.liveProfile?.profile?.calorie_goal || 2000;
    const alerts = [];
    let weeklyKcal = 0;
    let weeklyCost = 0;
    let daysOver = 0;

    const cardsHtml = state.preview.plan
      .map((d) => {
        const kcal = d.items.reduce((s, i) => s + Number(i.kcal || 0), 0);
        const cost = d.items.reduce((s, i) => s + Number(i.price || 0), 0);
        weeklyKcal += kcal;
        weeklyCost += cost;

        const overKcal = kcal - goalKcal;
        const overCost = cost - DAILY_FOOD_BUDGET_SGD;
        if (overKcal > 0 || overCost > 0) daysOver += 1;
        if (overKcal > 0) alerts.push(`${d.day}: +${fmtNum(overKcal)} kcal over goal.`);
        if (overCost > 0) alerts.push(`${d.day}: ${fmtMoney(cost)} exceeds ${fmtMoney(DAILY_FOOD_BUDGET_SGD)}/day food budget.`);

        const pct = Math.min(100, Math.round((kcal / goalKcal) * 100));
        const fillClass = overKcal > 0 ? "danger" : pct >= 85 ? "warn" : "ok";
        const tagClass = overKcal > 0 || overCost > 0 ? "danger" : "live";
        const tagText = overKcal > 0 ? `+${fmtNum(overKcal)} kcal` : overCost > 0 ? "Over $" : "On target";

        return `
          <div class="plan-day-card">
            <div class="plan-day-head">
              <strong>${esc(d.day)}</strong>
              <div class="btn-row">
                <span class="tag ${tagClass} mono-tag">${tagText}</span>
                <button type="button" class="btn btn-sm" data-add-plan-day="${esc(d.day)}">+</button>
              </div>
            </div>
            <div>
              <div class="spending-head tabular" style="margin-bottom:5px; font-size:0.82rem;">
                <span><strong>${fmtNum(kcal)}</strong> / ${fmtNum(goalKcal)} kcal</span>
                <span class="mono" style="color:${overCost > 0 ? "var(--danger)" : "var(--ink)"};">${fmtMoney(cost)} / ${fmtMoney(DAILY_FOOD_BUDGET_SGD)}</span>
              </div>
              <div class="progress-track" style="height:6px;">
                <div class="progress-fill ${fillClass}" style="width:${pct}%;"></div>
              </div>
            </div>
            <div class="meal-list">
              ${d.items
                .map(
                  (item) => `
                <div class="plan-item-row">
                  <div style="display:flex; align-items:center; gap:8px; min-width:0;">
                    <span class="slot-code">${esc(item.slot || "M")}</span>
                    <div style="min-width:0;">
                      <div style="font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(item.name)}</div>
                      <div class="field-hint mono">${fmtNum(item.kcal)} kcal &middot; ${fmtMoney(item.price)}</div>
                    </div>
                  </div>
                  <button type="button" class="btn btn-sm" data-remove-plan="${esc(d.day)}:${esc(item.id)}" aria-label="Remove">&times;</button>
                </div>`
                )
                .join("")}
            </div>
          </div>`;
      })
      .join("");

    const avgKcal = Math.round(weeklyKcal / Math.max(1, state.preview.plan.length));
    document.getElementById("plan-kpis").innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">Average per day</div>
        <div class="kpi-val">${fmtNum(avgKcal)} kcal</div>
        <div class="kpi-sub">Target: ${fmtNum(goalKcal)} kcal/day</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Food cost this week</div>
        <div class="kpi-val">${fmtMoney(weeklyCost)}</div>
        <div class="kpi-sub">Budget: ${fmtMoney(DAILY_FOOD_BUDGET_SGD * 7)} / wk</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Days within limits</div>
        <div class="kpi-val">${7 - daysOver} / 7</div>
        <div class="kpi-sub">Both calories &amp; budget</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Days to check</div>
        <div class="kpi-val" style="color:${daysOver > 0 ? "var(--danger)" : "var(--ok)"};">${daysOver}</div>
        <div class="kpi-sub">over calories or budget</div>
      </div>`;

    document.getElementById("plan-week-grid").innerHTML = cardsHtml;

    showBanner(
      "plan-alerts",
      alerts.length > 0 ? "warn" : "ok",
      alerts.length > 0 ? alerts.join(" ") : "All 7 planned days stay within your calorie goal and daily food budget."
    );

    document.querySelectorAll("[data-add-plan-day]").forEach((btn) => {
      btn.addEventListener("click", () => promptAddPlanMeal(btn.dataset.addPlanDay));
    });
    document.querySelectorAll("[data-remove-plan]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const [day, id] = btn.dataset.removePlan.split(":");
        const dayObj = state.preview.plan.find((p) => p.day === day);
        const item = dayObj?.items.find((i) => i.id === id);
        if (!item) return;
        openConfirmModal({
          title: "Confirm Remove Planned Meal",
          message: `Remove "${item.name}" from ${day}?`,
          entryHtml: `<strong>${esc(item.name)}</strong> &middot; ${fmtNum(item.kcal)} kcal &middot; ${fmtMoney(item.price)}`,
          confirmLabel: "Confirm Remove",
          danger: true,
          onConfirm: () => {
            dayObj.items = dayObj.items.filter((i) => i.id !== id);
            savePreviewData();
            renderPlanTab();
          }
        });
      });
    });
  }

  function promptAddPlanMeal(defaultDay) {
    const day = window.prompt("Day (Mon, Tue, Wed, Thu, Fri, Sat, Sun):", defaultDay || "Fri");
    if (!day) return;
    const dayObj = state.preview.plan.find((p) => p.day.toLowerCase() === day.trim().toLowerCase());
    if (!dayObj) return;
    const name = window.prompt("Planned meal name:", "Sliced Fish Soup with Rice");
    if (!name || !name.trim()) return;
    const kcal = Number(window.prompt("Calories (kcal):", "460")) || 460;
    const price = Number(window.prompt("Estimated price (SGD):", "6.00")) || 0;
    const slot = (window.prompt("Slot (B = Breakfast, L = Lunch, D = Dinner):", "L") || "L").trim().toUpperCase().slice(0, 1);

    openConfirmModal({
      title: "Confirm Add Planned Meal",
      message: `Add "${name.trim()}" to ${dayObj.day}?`,
      entryHtml: `<strong>${esc(name.trim())}</strong> (${esc(slot)}) &middot; ${fmtNum(kcal)} kcal &middot; ${fmtMoney(price)}`,
      confirmLabel: "Confirm & Add",
      danger: false,
      onConfirm: () => {
        dayObj.items.push({ id: "p_" + Date.now(), slot, name: name.trim(), kcal, price });
        savePreviewData();
        renderPlanTab();
      }
    });
  }

  document.getElementById("open-add-plan-btn").addEventListener("click", () => promptAddPlanMeal("Fri"));

  // =========================================================================
  // TAB 4: BUDGETS — 04 Finance Coach
  // =========================================================================
  function renderBudgetsTab() {
    const totalSpent = state.preview.budgets.reduce((s, b) => s + b.spent, 0);
    const totalLimit = state.preview.budgets.reduce((s, b) => s + b.limit, 0);
    const totalLeft = totalLimit - totalSpent;
    const daysLeft = Math.max(1, 30 - Number(state.today.slice(8, 10)) + 1);

    document.getElementById("budgets-kpis").innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">Spent this month</div>
        <div class="kpi-val">${fmtMoney(totalSpent)}</div>
        <div class="kpi-sub">${Math.round((totalSpent / (totalLimit || 1)) * 100)}% of total limit</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Left to spend</div>
        <div class="kpi-val" style="color:${totalLeft < 0 ? "var(--danger)" : "var(--ok)"};">${fmtMoney(totalLeft)}</div>
        <div class="kpi-sub">Total limit ${fmtMoney(totalLimit)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Daily pace</div>
        <div class="kpi-val">${fmtMoney(Math.max(0, totalLeft / daysLeft))}/day</div>
        <div class="kpi-sub">${daysLeft} day(s) remaining in month</div>
      </div>`;

    document.getElementById("budgets-pace-summary").textContent =
      "Every edit or removal shows the exact change and waits for confirmation.";

    const tableRows = state.preview.budgets
      .map((b) => {
        const pct = b.limit > 0 ? Math.round((b.spent / b.limit) * 100) : 0;
        const rem = b.limit - b.spent;
        const delta = b.spent - b.lastMonth;
        const deltaPct = b.lastMonth > 0 ? Math.round((delta / b.lastMonth) * 100) : 0;
        const statusCls = pct >= 100 ? "danger" : pct >= 80 ? "warn" : "live";
        const statusTxt = pct >= 100 ? "Over limit" : pct >= 80 ? "Near limit" : "On track";
        return `
          <tr>
            <td>
              <strong>${esc(b.category)}</strong>
              <div class="progress-track" style="height:5px; margin-top:5px;">
                <div class="progress-fill ${pct >= 100 ? "danger" : pct >= 80 ? "warn" : "ok"}" style="width:${Math.min(100, pct)}%;"></div>
              </div>
            </td>
            <td class="num">${fmtMoney(b.spent)}</td>
            <td class="num">${fmtMoney(b.limit)}</td>
            <td class="num" style="color:${rem < 0 ? "var(--danger)" : "var(--ink)"};">${rem < 0 ? `-${fmtMoney(Math.abs(rem))}` : fmtMoney(rem)}</td>
            <td class="num">${delta >= 0 ? "+" : ""}${deltaPct}%</td>
            <td><span class="tag ${statusCls} mono-tag">${statusTxt}</span></td>
            <td><button type="button" class="btn btn-sm" data-edit-budget="${esc(b.category)}">Edit</button></td>
          </tr>`;
      })
      .join("");

    document.getElementById("budgets-table-wrap").innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Category</th>
            <th class="num">Spent</th>
            <th class="num">Limit</th>
            <th class="num">Left</th>
            <th class="num">MoM</th>
            <th>Status</th>
            <th></th>
          </tr>
        </thead>
        <tbody>${tableRows}</tbody>
      </table>`;

    const over = state.preview.budgets.filter((b) => b.spent > b.limit);
    const near = state.preview.budgets.filter((b) => b.spent <= b.limit && b.spent / b.limit >= 0.8);
    const adviceParts = [];
    if (over.length) {
      adviceParts.push(
        over.map((b) => `${b.category} is over budget by ${fmtMoney(b.spent - b.limit)} (${Math.round((b.spent / b.limit) * 100)}%).`).join(" ")
      );
    }
    if (near.length) {
      adviceParts.push(
        near.map((b) => `${b.category} has reached ${Math.round((b.spent / b.limit) * 100)}% of its ${fmtMoney(b.limit)} cap.`).join(" ")
      );
    }
    if (adviceParts.length === 0) {
      adviceParts.push("All categories are safely below 80% of their monthly budgets.");
    }
    adviceParts.push(`At your remaining balance of ${fmtMoney(Math.max(0, totalLeft))}, aim for under ${fmtMoney(Math.max(0, totalLeft / daysLeft))}/day.`);
    document.getElementById("coach-advice-text").textContent = adviceParts.join(" ");

    const triggers = [...over, ...near];
    document.getElementById("coach-triggers").innerHTML = triggers.length
      ? triggers
          .map((b) => {
            const pct = Math.round((b.spent / b.limit) * 100);
            const cls = pct >= 100 ? "error" : "warn";
            return `<div class="banner ${cls}" style="margin-bottom:8px;"><span><strong>${esc(b.category)}</strong>: ${fmtMoney(b.spent)} / ${fmtMoney(b.limit)} (${pct}%) &middot; Last month: ${fmtMoney(b.lastMonth)}</span></div>`;
          })
          .join("")
      : `<div class="banner ok" style="margin-bottom:0;"><span>No 80% or 100% budget alerts triggered.</span></div>`;

    document.querySelectorAll("[data-edit-budget]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cat = btn.dataset.editBudget;
        const row = state.preview.budgets.find((b) => b.category === cat);
        if (!row) return;
        const nextVal = window.prompt(`New monthly budget for ${cat} (SGD):`, String(row.limit));
        const num = Number(nextVal);
        if (!nextVal || !Number.isFinite(num) || num <= 0) return;
        openConfirmModal({
          title: "Confirm Budget Update",
          message: `Change ${cat} monthly cap from ${fmtMoney(row.limit)} to ${fmtMoney(num)}?`,
          changes: { [cat]: { from: fmtMoney(row.limit), to: fmtMoney(num) } },
          confirmLabel: "Confirm Change",
          danger: false,
          onConfirm: () => {
            row.limit = num;
            savePreviewData();
            renderBudgetsTab();
            renderHomeDashboard();
          }
        });
      });
    });
  }

  document.getElementById("open-add-budget-btn").addEventListener("click", () => {
    const category = window.prompt("Category name (e.g. Snacks, Health):");
    if (!category || !category.trim()) return;
    const limit = Number(window.prompt("Monthly limit (SGD):", "60"));
    if (!Number.isFinite(limit) || limit <= 0) return;
    openConfirmModal({
      title: "Confirm New Budget",
      message: `Create monthly budget of ${fmtMoney(limit)} for ${category.trim()}?`,
      entryHtml: `<strong>${esc(category.trim())}</strong> &middot; Monthly cap: ${fmtMoney(limit)}`,
      confirmLabel: "Confirm & Save",
      danger: false,
      onConfirm: () => {
        state.preview.budgets.push({ category: category.trim(), spent: 0, limit, lastMonth: 0 });
        savePreviewData();
        renderBudgetsTab();
        renderHomeDashboard();
      }
    });
  });

  // =========================================================================
  // RECEIPT DETAILS POP-UP — B Receipt & Menu Reader (opened from Records)
  // =========================================================================
  // A receipt's items are the meals diary rows with the same receipt_id (one copy only)
  function mealsForReceipt(receiptId) {
    return state.preview.meals.filter((m) => m.receipt_id && m.receipt_id === receiptId);
  }

  function openReceiptModal(rid) {
    const r = state.preview.receipts.find((x) => x.receipt_id === rid);
    const items = mealsForReceipt(rid);
    const body = document.getElementById("receipt-modal-body");

    if (!r) {
      document.getElementById("receipt-modal-title").textContent = "Receipt";
      body.innerHTML = `<p class="field-hint">The details for this receipt were not found.</p>`;
    } else {
      document.getElementById("receipt-modal-title").textContent = r.merchant;
      body.innerHTML = `
        <p class="card-subtitle" title="${esc(r.receipt_id)}">${esc(r.date)} ${esc(r.time || "")}</p>
        <div class="receipt-lines">
          ${
            items
              .map(
                (m) => `
            <div class="receipt-line">
              <span>${esc(m.item_name)} <span class="field-hint">(${fmtNum(m.calories)} kcal)</span></span>
              <span class="mono">${fmtMoney(m.price_sgd)}</span>
            </div>`
              )
              .join("") || `<p class="field-hint">No items from this receipt are left in your meals diary.</p>`
          }
        </div>
        <div class="receipt-total-row tabular">
          <span>Total paid</span>
          <span class="mono">${fmtMoney(r.total_sgd)}</span>
        </div>
        <div class="btn-row" style="justify-content: flex-end;">
          <button type="button" class="btn btn-danger-outline btn-sm" id="receipt-remove-btn">Remove receipt</button>
        </div>`;
      document.getElementById("receipt-remove-btn").addEventListener("click", () => confirmRemoveReceipt(rid));
    }
    document.getElementById("receipt-modal").classList.remove("hidden");
  }

  function confirmRemoveReceipt(rid) {
    const r = state.preview.receipts.find((x) => x.receipt_id === rid);
    if (!r) return;
    const linked = mealsForReceipt(rid);
    document.getElementById("receipt-modal").classList.add("hidden");
    openConfirmModal({
      title: "Confirm Remove Receipt",
      message:
        `Remove receipt "${r.merchant}" (${fmtMoney(r.total_sgd)})?` +
        (linked.length ? ` Its ${linked.length} item(s) will also be deleted from your meals diary.` : ""),
      entryHtml: `<strong>${esc(r.merchant)}</strong> &middot; ${esc(r.date)} &middot; ${esc(r.time || "")}`,
      confirmLabel: "Confirm Remove",
      danger: true,
      onConfirm: async () => {
        // Same delete call the Records tab uses, once per linked item
        if (state.settings.webhooks.meals) {
          for (const m of linked) {
            await postWebhook(state.settings.webhooks.meals, { action: "delete", meal_id: m.meal_id, confirm: true });
          }
        }
        state.preview.receipts = state.preview.receipts.filter((x) => x.receipt_id !== rid);
        state.preview.meals = state.preview.meals.filter((m) => m.receipt_id !== rid);
        savePreviewData();
        renderRecordsTab();
        renderHomeDashboard();
        showBanner("records-banner", "ok", `Removed receipt "${r.merchant}".`);
      }
    });
  }

  // =========================================================================
  // TAB 6: REPORTS — 14 Monthly Finance Report
  // =========================================================================
  function buildQuickChartUrl(chartConfig) {
    return "https://quickchart.io/chart?w=480&h=280&bkg=white&c=" + encodeURIComponent(JSON.stringify(chartConfig));
  }

  function renderReportsTab() {
    const r = state.preview.report;
    const kpiEl = document.getElementById("report-kpis");
    const tableEl = document.getElementById("report-compare-table");
    const chartsEl = document.getElementById("report-charts");

    if (!r) {
      kpiEl.innerHTML = "";
      tableEl.innerHTML = "";
      chartsEl.innerHTML = "";
      document.getElementById("report-month-title").textContent = "No Report Saved";
      document.getElementById("report-created-meta").textContent = "";
      document.getElementById("report-ai-summary").textContent = "Click Regenerate Report to compile this month's comparison.";
      return;
    }

    const cats = state.preview.budgets.map((b) => b.category);
    const actuals = state.preview.budgets.map((b) => b.spent);
    const limits = state.preview.budgets.map((b) => b.limit);
    const lastMo = state.preview.budgets.map((b) => b.lastMonth);

    const totalNow = actuals.reduce((a, b) => a + b, 0);
    const totalPrev = lastMo.reduce((a, b) => a + b, 0);
    const diffDollar = totalNow - totalPrev;
    const pctDiff = totalPrev > 0 ? ((diffDollar / totalPrev) * 100).toFixed(1) : "0.0";
    const overCats = state.preview.budgets.filter((b) => b.spent > b.limit).map((b) => b.category);
    const biggestRise = [...state.preview.budgets].sort((a, b) => (b.spent - b.lastMonth) - (a.spent - a.lastMonth))[0];

    kpiEl.innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">Spent in ${esc(r.month)}</div>
        <div class="kpi-val">${fmtMoney(totalNow)}</div>
        <div class="kpi-sub">Last month: ${fmtMoney(totalPrev)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">vs last month</div>
        <div class="kpi-val" style="color:${diffDollar > 0 ? "var(--danger)" : "var(--ok)"};">${diffDollar >= 0 ? "+" : ""}${pctDiff}%</div>
        <div class="kpi-sub">${diffDollar >= 0 ? "+" : "-"}${fmtMoney(Math.abs(diffDollar))} delta</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Biggest increase</div>
        <div class="kpi-val" style="font-size:1.1rem;">${biggestRise ? esc(biggestRise.category) : "—"}</div>
        <div class="kpi-sub">${biggestRise ? `+${fmtMoney(biggestRise.spent - biggestRise.lastMonth)} vs last mo` : ""}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Over budget</div>
        <div class="kpi-val" style="font-size:1.1rem; color:${overCats.length ? "var(--danger)" : "var(--ok)"};">${overCats.length ? esc(overCats.join(", ")) : "None"}</div>
        <div class="kpi-sub">Computed from 03 Analyst</div>
      </div>`;

    document.getElementById("report-month-title").textContent = `Executive Summary — ${r.month}`;
    const metaEl = document.getElementById("report-created-meta");
    metaEl.textContent = "Saved report";
    metaEl.title = `report_id: ${r.report_id}`;
    document.getElementById("report-ai-summary").textContent = r.summary;

    tableEl.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Category</th>
            <th class="num">Last Month</th>
            <th class="num">This Month</th>
            <th class="num">Delta ($)</th>
            <th class="num">Delta (%)</th>
            <th class="num">Budget Used</th>
          </tr>
        </thead>
        <tbody>
          ${state.preview.budgets
            .map((b) => {
              const d = b.spent - b.lastMonth;
              const p = b.lastMonth > 0 ? ((d / b.lastMonth) * 100).toFixed(1) : "0.0";
              const used = b.limit > 0 ? Math.round((b.spent / b.limit) * 100) : 0;
              return `
                <tr>
                  <td><strong>${esc(b.category)}</strong></td>
                  <td class="num">${fmtMoney(b.lastMonth)}</td>
                  <td class="num"><strong>${fmtMoney(b.spent)}</strong></td>
                  <td class="num" style="color:${d > 0 ? "var(--danger)" : "var(--ok)"};">${d >= 0 ? "+" : "-"}${fmtMoney(Math.abs(d))}</td>
                  <td class="num">${d >= 0 ? "+" : ""}${p}%</td>
                  <td class="num" style="color:${used >= 100 ? "var(--danger)" : used >= 80 ? "var(--warn)" : "var(--ink)"};">${used}%</td>
                </tr>`;
            })
            .join("")}
        </tbody>
      </table>`;

    const charts = [
      {
        title: "1. Spending by Category",
        url: buildQuickChartUrl({
          type: "doughnut",
          data: { labels: cats, datasets: [{ data: actuals, backgroundColor: ["#09090b", "#2c6fd6", "#157347", "#c97a1d", "#d64545"] }] }
        })
      },
      {
        title: "2. Budget vs Actual (SGD)",
        url: buildQuickChartUrl({
          type: "bar",
          data: {
            labels: cats,
            datasets: [
              { label: "Budget", data: limits, backgroundColor: "#d4d4dd" },
              { label: "Actual", data: actuals, backgroundColor: "#09090b" }
            ]
          }
        })
      },
      {
        title: "3. This Month vs Last Month (SGD)",
        url: buildQuickChartUrl({
          type: "bar",
          data: {
            labels: cats,
            datasets: [
              { label: "Last Month", data: lastMo, backgroundColor: "#9ca3af" },
              { label: "This Month", data: actuals, backgroundColor: "#157347" }
            ]
          }
        })
      }
    ];

    chartsEl.innerHTML = charts
      .map(
        (c) => `
        <div class="chart-box">
          <h4 style="margin: 0 0 8px; font-size: 0.86rem;">${esc(c.title)}</h4>
          <img src="${esc(c.url)}" alt="${esc(c.title)}" loading="lazy"
            onerror="this.outerHTML='<p class=\\'field-hint\\'>QuickChart image unavailable offline — full table &amp; summary remain above.</p>';" />
        </div>`
      )
      .join("");
  }

  document.getElementById("regen-report-btn").addEventListener("click", () => {
    openConfirmModal({
      title: "Confirm Regenerate Monthly Report",
      message: `Regenerate the monthly finance report for ${state.today.slice(0, 7)}?`,
      confirmLabel: "Regenerate",
      danger: false,
      onConfirm: () => {
        const now = new Date();
        state.preview.report = {
          ...(state.preview.report || {}),
          report_id: `${state.today.slice(0, 7)}_${now.toTimeString().slice(0, 5).replace(":", "")}`,
          month: state.today.slice(0, 7),
          summary: "Report regenerated from the latest computed Analyst category figures.",
          created_at: now.toISOString()
        };
        savePreviewData();
        renderReportsTab();
      }
    });
  });

  document.getElementById("delete-report-btn").addEventListener("click", () => {
    if (!state.preview.report) return;
    openConfirmModal({
      title: "Confirm Delete Report",
      message: `Delete saved report ${state.preview.report.report_id}?`,
      confirmLabel: "Confirm Delete",
      danger: true,
      onConfirm: () => {
        state.preview.report = null;
        savePreviewData();
        renderReportsTab();
      }
    });
  });

  // =========================================================================
  // TAB 7: PROFILE — LIVE WORKFLOW 11 (ca2-profile)
  // =========================================================================
  function setProfileJsonLog(obj) {
    const pre = document.getElementById("profile-raw-json");
    if (pre) pre.textContent = JSON.stringify(obj, null, 2);
  }

  async function loadProfile(profileId) {
    const pid = String(profileId || state.settings.profileId || "demo").trim().toLowerCase();
    state.settings.profileId = pid;
    saveSettings(state.settings);

    document.getElementById("header-profile-label").textContent = pid;
    document.getElementById("profile-id-input").value = pid;

    const url = state.settings.webhooks.profile;
    const viewBox = document.getElementById("profile-view-box");
    const connPill = document.getElementById("profile-conn-pill");
    const liveDot = document.getElementById("profile-live-dot");

    viewBox.innerHTML = `<p class="card-subtitle">Calling <code>POST ${esc(url)}</code>&hellip;</p>`;
    showBanner("profile-banner", "", "");

    const res = await postWebhook(url, { action: "view", profile_id: pid });
    const data = res.data || {};
    setProfileJsonLog({ request: { action: "view", profile_id: pid }, httpStatus: res.httpStatus || "network_error", response: data });

    if (res.networkError || data.status === "error") {
      state.liveProfile = null;
      state.liveProfileFound = false;
      state.liveProfileOnline = false;
      connPill.textContent = "Offline";
      connPill.className = "tag danger";
      liveDot.className = "status-dot warn";
      showBanner("profile-banner", "error", data.reason || "Could not reach Profile workflow.");
      viewBox.innerHTML = `
        <p class="card-subtitle">
          Import and activate <code>11_Profile_and_Goals.json</code> in n8n, and confirm its webhook <code>allowedOrigins</code>
          is set to <code>${esc(window.location.origin)}</code>.
        </p>`;
      renderHomeDashboard();
      return;
    }

    state.liveProfileOnline = true;
    connPill.textContent = "Live";
    connPill.className = "tag live";
    liveDot.className = "status-dot live";

    if (data.status === "rejected") {
      state.liveProfile = null;
      state.liveProfileFound = false;
      viewBox.innerHTML = `
        <div class="banner warn" style="margin-bottom:0;">
          <span>${esc(data.reason)} Use the form on the right to create <code>${esc(pid)}</code>.</span>
        </div>`;
      setProfileFormMode(false, null);
      renderHomeDashboard();
      return;
    }

    if (data.status === "ok" && data.profile) {
      state.liveProfile = data;
      state.liveProfileFound = true;
      syncMapDietToProfile();
      const p = data.profile;
      const prog = data.progress || { available: false };
      const pct = prog.available && prog.percent_of_goal !== null ? Math.round(prog.percent_of_goal) : 0;
      const ringColor =
        "var(--ink)";
      const dashOffset = (263.89 * (1 - Math.max(0, Math.min(100, pct)) / 100)).toFixed(2);

      viewBox.innerHTML = `
        <div class="calorie-hero">
          <div>
            <div style="font-size: 1.18rem; font-weight: 800;">${esc(p.name)}</div>
            <p class="card-subtitle" style="margin-top: 6px;">${esc(prog.message || "")}</p>
          </div>
          ${prog.available ? `
            <div class="ring-wrap">
              <svg class="ring-svg" viewBox="0 0 100 100">
                <circle class="ring-bg" cx="50" cy="50" r="42" stroke-width="7.5"></circle>
                <circle class="ring-fg" cx="50" cy="50" r="42" stroke-width="7.5"
                  style="stroke: ${ringColor};" stroke-dasharray="263.89" stroke-dashoffset="${dashOffset}"></circle>
              </svg>
              <div class="ring-center tabular">
                <span>${pct}%</span>
                <small>${fmtNum(prog.total_kcal)} kcal</small>
              </div>
            </div>` : ""}
        </div>

        <div class="kv-grid tabular">
          <div class="kv-item"><div class="kv-label">Profile ID</div><div class="kv-val mono">${esc(p.profile_id)}</div></div>
          <div class="kv-item"><div class="kv-label">Daily Goal</div><div class="kv-val">${fmtNum(p.calorie_goal)} kcal</div></div>
          <div class="kv-item"><div class="kv-label">Dietary Pref</div><div class="kv-val">${esc(p.dietary_pref || "none")}</div></div>
          <div class="kv-item"><div class="kv-label">Default Area</div><div class="kv-val">${esc(p.area || "—")}</div></div>
          <div class="kv-item"><div class="kv-label">Meals Counted Today</div><div class="kv-val">${prog.available ? `${prog.meals_counted} counted (${prog.meals_without_calories} blank)` : "Unavailable"}</div></div>
          <div class="kv-item"><div class="kv-label">Updated At</div><div class="kv-val mono" style="font-size:0.78rem;">${esc((p.updated_at || "").slice(0, 19).replace("T", " "))}</div></div>
        </div>
        ${data.warning ? `<div class="banner warn" style="margin-top:12px; margin-bottom:0;"><span>${esc(data.warning)}</span></div>` : ""}
      `;

      setProfileFormMode(true, p);
      renderHomeDashboard();
    }
  }

  function setProfileFormMode(exists, profile) {
    const title = document.getElementById("profile-form-title");
    const submitBtn = document.getElementById("pf-submit-btn");
    const resetBtn = document.getElementById("pf-reset-btn");

    if (exists && profile) {
      title.textContent = `Edit Profile (${profile.profile_id})`;
      submitBtn.textContent = "Preview Changes";
      resetBtn.classList.remove("hidden");
      document.getElementById("pf-name").value = profile.name || "";
      document.getElementById("pf-goal").value = profile.calorie_goal || 2000;
      document.getElementById("pf-diet").value = profile.dietary_pref || "none";
      document.getElementById("pf-area").value = profile.area || "";
    } else {
      title.textContent = `Create Profile (${state.settings.profileId})`;
      submitBtn.textContent = "Create Profile";
      resetBtn.classList.add("hidden");
      document.getElementById("pf-name").value = "";
      document.getElementById("pf-goal").value = 2000;
      document.getElementById("pf-diet").value = "none";
      document.getElementById("pf-area").value = "";
    }
  }

  document.getElementById("profile-load-form").addEventListener("submit", (e) => {
    e.preventDefault();
    loadProfile(document.getElementById("profile-id-input").value.trim().toLowerCase());
  });
  document.getElementById("profile-refresh-btn").addEventListener("click", () => loadProfile(state.settings.profileId));

  document.getElementById("profile-crud-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const pid = state.settings.profileId;
    const url = state.settings.webhooks.profile;
    const payload = {
      action: state.liveProfileFound ? "edit" : "create",
      profile_id: pid,
      name: document.getElementById("pf-name").value.trim(),
      calorie_goal: Number(document.getElementById("pf-goal").value),
      dietary_pref: document.getElementById("pf-diet").value,
      area: document.getElementById("pf-area").value.trim()
    };

    const btn = document.getElementById("pf-submit-btn");
    btn.disabled = true;
    showBanner("profile-banner", "", "");

    const res = await postWebhook(url, payload);
    btn.disabled = false;
    const data = res.data || {};
    setProfileJsonLog({ request: payload, httpStatus: res.httpStatus || "network_error", response: data });

    if (data.status === "created") {
      showBanner("profile-banner", "ok", `Profile "${data.profile.name}" created.`);
      await loadProfile(pid);
      return;
    }

    if (data.status === "confirm_needed") {
      openConfirmModal({
        title: "Confirm Profile Update",
        message: data.message,
        changes: data.changes,
        confirmLabel: "Confirm & Save",
        danger: false,
        onConfirm: async () => {
          const res2 = await postWebhook(url, { ...payload, confirm: true });
          const d2 = res2.data || {};
          setProfileJsonLog({ request: { ...payload, confirm: true }, httpStatus: res2.httpStatus, response: d2 });
          if (d2.status === "updated") {
            showBanner("profile-banner", "ok", "Profile updated.");
            await loadProfile(pid);
          } else {
            showBanner("profile-banner", "error", d2.reason || "Update failed.");
          }
        }
      });
      return;
    }

    showBanner("profile-banner", "error", data.reason || "Request refused.");
  });

  document.getElementById("pf-reset-btn").addEventListener("click", async () => {
    const pid = state.settings.profileId;
    const url = state.settings.webhooks.profile;
    showBanner("profile-banner", "", "");

    const res = await postWebhook(url, { action: "reset", profile_id: pid });
    const data = res.data || {};
    setProfileJsonLog({ request: { action: "reset", profile_id: pid }, httpStatus: res.httpStatus, response: data });

    if (data.status === "confirm_needed") {
      const entry = data.entry || {};
      openConfirmModal({
        title: "Confirm Profile Reset",
        message: data.message,
        entryHtml: `<strong>${esc(entry.name || pid)}</strong> &middot; Goal: ${fmtNum(entry.calorie_goal)} kcal &middot; Diet: ${esc(entry.dietary_pref || "none")}`,
        confirmLabel: "Confirm Reset",
        danger: true,
        onConfirm: async () => {
          const res2 = await postWebhook(url, { action: "reset", profile_id: pid, confirm: true });
          const d2 = res2.data || {};
          setProfileJsonLog({ request: { action: "reset", profile_id: pid, confirm: true }, httpStatus: res2.httpStatus, response: d2 });
          if (d2.status === "reset") {
            showBanner("profile-banner", "ok", `Profile "${pid}" deleted. Meals were kept.`);
            await loadProfile(pid);
          } else {
            showBanner("profile-banner", "error", d2.reason || "Reset failed.");
          }
        }
      });
      return;
    }

    showBanner("profile-banner", "error", data.reason || "Could not preview reset.");
  });

  // =========================================================================
  // TAB 8: MAP — LIVE WORKFLOW 12 (ca2-nearby) + MAPLIBRE 3D (OpenFreeMap tiles, no API key)
  // =========================================================================
  // Tilted 3D view: the "liberty" style already draws buildings in 3D from OpenStreetMap heights.
  const MAP_STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";
  const MAP_3D_VIEW = { pitch: 60, bearing: -20 };

  function initOrResizeMap() {
    if (typeof maplibregl === "undefined") {
      showBanner("map-banner", "error", "The map library failed to load. Check your internet connection and reload.");
      return;
    }
    if (!state.map) {
      state.map = new maplibregl.Map({
        container: "nearby-map",
        style: MAP_STYLE_URL,
        center: [103.7854, 1.4422], // [lon, lat] — Woodlands (RP)
        zoom: 15.5,
        pitch: MAP_3D_VIEW.pitch,
        bearing: MAP_3D_VIEW.bearing,
        maxPitch: 70
      });
      // Zoom buttons + compass (drag to rotate/tilt, click to face north)
      state.map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
      state.map.on("load", () => {
        state.mapReady = true;
        renderMapPins();
      });
      state.map.on("error", (e) => console.warn("Map error:", e && e.error ? e.error.message : e));
    }
    setTimeout(() => {
      if (state.map) state.map.resize();
    }, 80);
  }

  // Move the camera to one place, keeping the 3D tilt
  function flyToPlace(lat, lon) {
    if (!state.map) return;
    state.map.flyTo({ center: [lon, lat], zoom: 17, pitch: MAP_3D_VIEW.pitch, bearing: MAP_3D_VIEW.bearing });
  }

  // Round search-radius outline as a GeoJSON polygon (MapLibre has no circle-in-metres shape)
  function circlePolygon(lat, lon, radiusM) {
    const pts = [];
    const dLat = radiusM / 111320;
    const dLon = radiusM / (111320 * Math.cos((lat * Math.PI) / 180));
    for (let i = 0; i <= 64; i++) {
      const a = (i / 64) * 2 * Math.PI;
      pts.push([lon + dLon * Math.cos(a), lat + dLat * Math.sin(a)]);
    }
    return { type: "Feature", geometry: { type: "Polygon", coordinates: [pts] }, properties: {} };
  }

  function addMapPin(lat, lon, color, size, popupHtml) {
    const el = document.createElement("div");
    el.className = "map-pin";
    el.style.background = color;
    el.style.width = el.style.height = `${size}px`;
    const marker = new maplibregl.Marker({ element: el })
      .setLngLat([lon, lat])
      .setPopup(new maplibregl.Popup({ offset: 12, closeButton: true }).setHTML(popupHtml))
      .addTo(state.map);
    state.mapMarkers.push(marker);
  }

  function renderMapPins() {
    if (!state.map || !state.mapReady) return;
    state.mapMarkers.forEach((m) => m.remove());
    state.mapMarkers = [];
    const bounds = [];

    // Search radius ring
    const radiusData = state.mapCentre
      ? circlePolygon(state.mapCentre.lat, state.mapCentre.lon, state.mapCentre.radius_m || 1000)
      : { type: "FeatureCollection", features: [] };
    const src = state.map.getSource("search-radius");
    if (src) {
      src.setData(radiusData);
    } else {
      state.map.addSource("search-radius", { type: "geojson", data: radiusData });
      state.map.addLayer({ id: "search-radius-fill", type: "fill", source: "search-radius", paint: { "fill-color": "#09090b", "fill-opacity": 0.05 } });
      state.map.addLayer({ id: "search-radius-line", type: "line", source: "search-radius", paint: { "line-color": "#09090b", "line-width": 1.5 } });
    }

    if (state.mapCentre) {
      const { lat, lon, label } = state.mapCentre;
      addMapPin(lat, lon, "#09090b", 14, `<strong>Search Centre</strong><br>${esc(label || "")}`);
      bounds.push([lon, lat]);
    }

    state.mapResults.forEach((p, idx) => {
      const color = p.score >= 2 ? "#157347" : p.score < 0 ? "#b91c1c" : "#09090b";
      addMapPin(
        p.lat,
        p.lon,
        color,
        18,
        `<strong>#${idx + 1} ${esc(p.name)}</strong><br>` +
          `${fmtNum(p.distance_m)} m &middot; Score ${p.score}<br>` +
          `${esc((p.why || []).join(", "))}`
      );
      bounds.push([p.lon, p.lat]);
    });

    state.mapSaved.forEach((s) => {
      const lat = Number(s.lat);
      const lon = Number(s.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
      addMapPin(lat, lon, "#d97706", 16, `<strong>Saved: ${esc(s.display_name || s.name)}</strong>`);
      if (bounds.length === 0) bounds.push([lon, lat]);
    });

    if (bounds.length > 1) {
      const b = bounds.reduce((acc, c) => acc.extend(c), new maplibregl.LngLatBounds(bounds[0], bounds[0]));
      state.map.fitBounds(b, { padding: 50, maxZoom: 16, pitch: MAP_3D_VIEW.pitch, bearing: MAP_3D_VIEW.bearing });
    } else if (bounds.length === 1) {
      state.map.flyTo({ center: bounds[0], zoom: 15.5 });
    }
  }

  // Diet filter: Any / Halal / Vegetarian / Vegan. It starts on the Profile's diet
  // until the user picks one, and the chosen value is always sent to Workflow 12.
  function setMapDiet(diet) {
    const d = ["none", "halal", "vegetarian", "vegan"].includes(diet) ? diet : "none";
    state.mapDiet = d;
    document.querySelectorAll("#map-diet-pills .seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.diet === d);
    });
  }
  function syncMapDietToProfile() {
    if (state.mapDietPicked) return;
    const diet = state.liveProfile?.profile?.dietary_pref;
    setMapDiet(diet ? String(diet).trim().toLowerCase() : "none");
  }
  document.querySelectorAll("#map-diet-pills .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.mapDietPicked = true;
      setMapDiet(btn.dataset.diet);
    });
  });

  async function runNearbySearch(overrides = {}) {
    const url = state.settings.webhooks.nearby;
    const pid = state.settings.profileId;
    const radius_m = Number(document.getElementById("map-radius-input").value) || 1000;
    const areaInput = document.getElementById("map-area-input").value.trim();

    const payload = { action: "search", profile_id: pid, radius_m };
    if (state.mapDiet) payload.diet = state.mapDiet;
    if (overrides.lat !== undefined && overrides.lon !== undefined) {
      payload.lat = overrides.lat;
      payload.lon = overrides.lon;
    } else if (overrides.area) {
      payload.area = overrides.area;
    } else if (areaInput) {
      payload.area = areaInput;
    }

    const searchBtn = document.getElementById("map-search-btn");
    const listEl = document.getElementById("map-results-list");
    const connPill = document.getElementById("map-conn-pill");

    searchBtn.disabled = true;
    searchBtn.textContent = "Searching...";
    showBanner("map-banner", "", "");
    listEl.innerHTML = `<p class="card-subtitle">Searching nearby places&hellip;</p>`;

    const res = await postWebhook(url, payload);
    searchBtn.disabled = false;
    searchBtn.textContent = "Search";

    const data = res.data || {};
    if (res.networkError || data.status === "error") {
      connPill.textContent = "Offline";
      connPill.className = "tag danger";
      showBanner("map-banner", "error", data.reason || "Could not reach Nearby Food workflow.");
      listEl.innerHTML = "";
      return;
    }

    connPill.textContent = "Live";
    connPill.className = "tag live";

    if (data.status === "rejected") {
      showBanner("map-banner", "warn", data.reason);
      listEl.innerHTML = "";
      return;
    }

    state.mapCentre = data.centre ? { ...data.centre, radius_m: data.radius_m } : null;
    state.mapResults = Array.isArray(data.places) ? data.places : [];
    renderMapPins();

    if (data.attribution) {
      document.getElementById("map-osm-attribution").textContent =
        `${data.attribution} · ${data.note || "Ranking uses OpenStreetMap tags only."}`;
    }

    const meta = document.getElementById("map-results-meta");
    if (data.status === "no_results" || state.mapResults.length === 0) {
      meta.textContent = data.message || "No places matched.";
      listEl.innerHTML = `<p class="empty-note">${esc(data.message || "No food places found here. Try a bigger radius.")}</p>`;
      return;
    }

    meta.textContent = `Showing ${state.mapResults.length} of ${data.counts?.after_diet_filter ?? state.mapResults.length} places (diet: ${data.diet || "none"}, radius: ${data.radius_m}m)`;
    listEl.innerHTML = state.mapResults
      .map((p, i) => {
        const badgeClass = p.score >= 2 ? "live" : p.score < 0 ? "danger" : "";
        const badgeText = p.score >= 2 ? `LIKELY HEALTHIER (+${p.score})` : `SCORE ${p.score}`;
        return `
          <div class="place-card">
            <div class="place-head">
              <div>
                <h4 class="place-name">#${i + 1} ${esc(p.name)}</h4>
                <div class="meal-meta">
                  <span class="mono">${fmtNum(p.distance_m)} m</span>
                  ${p.amenity ? `<span class="tag mono-tag">${esc(p.amenity)}</span>` : ""}
                  ${p.cuisine ? `<span class="tag">${esc(p.cuisine)}</span>` : ""}
                  ${p.halal ? `<span class="tag live">Halal</span>` : ""}
                </div>
              </div>
              <span class="tag ${badgeClass} mono-tag">${badgeText}</span>
            </div>
            <div class="why-tags">
              ${(p.why || []).map((w) => `<span class="why-tag">${esc(w)}</span>`).join("")}
            </div>
            <div class="field-hint mono">${esc(p.osm_ref)} &middot; ${Number(p.lat).toFixed(5)}, ${Number(p.lon).toFixed(5)}</div>
            <div class="btn-row">
              <button type="button" class="btn btn-primary btn-sm" data-save-place="${i}">Save</button>
              <button type="button" class="btn btn-sm" data-pan-place="${p.lat},${p.lon}">Focus Map</button>
              <a href="${esc(p.osm_url)}" target="_blank" rel="noopener" class="btn btn-sm">OSM &nearr;</a>
            </div>
          </div>`;
      })
      .join("");

    listEl.querySelectorAll("[data-save-place]").forEach((btn) => {
      btn.addEventListener("click", () => savePlace(state.mapResults[Number(btn.dataset.savePlace)]));
    });
    listEl.querySelectorAll("[data-pan-place]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const [lat, lon] = btn.dataset.panPlace.split(",").map(Number);
        flyToPlace(lat, lon);
      });
    });
  }

  async function savePlace(place) {
    if (!place) return;
    const url = state.settings.webhooks.nearby;
    const res = await postWebhook(url, {
      action: "save",
      profile_id: state.settings.profileId,
      osm_ref: place.osm_ref,
      name: place.name,
      lat: place.lat,
      lon: place.lon,
      cuisine: place.cuisine || ""
    });
    const data = res.data || {};
    if (data.status === "saved") {
      showBanner("map-banner", "ok", `Saved "${place.name}" to saved_places.`);
      await loadSavedPlaces();
    } else {
      showBanner("map-banner", "warn", data.reason || "Could not save place.");
    }
  }

  async function loadSavedPlaces() {
    const url = state.settings.webhooks.nearby;
    const listEl = document.getElementById("saved-places-list");
    const metaEl = document.getElementById("saved-places-meta");

    const res = await postWebhook(url, { action: "list", profile_id: state.settings.profileId });
    const data = res.data || {};
    if (res.networkError || data.status === "error") {
      listEl.innerHTML = `<p class="empty-note">Your saved places will show here once the map search is connected.</p>`;
      return;
    }

    state.mapSaved = Array.isArray(data.places) ? data.places : [];
    metaEl.textContent = `${state.mapSaved.length} / 30 saved for "${state.settings.profileId}"`;
    renderMapPins();

    if (state.mapSaved.length === 0) {
      listEl.innerHTML = `<p class="empty-note">No saved places yet. Search nearby and tap Save.</p>`;
      return;
    }

    listEl.innerHTML = state.mapSaved
      .map(
        (p) => `
        <div class="place-card">
          <div class="place-head">
            <div>
              <h4 class="place-name">${esc(p.display_name || p.name)}</h4>
              <div class="meal-meta">
                ${p.custom_name ? `<span>OSM: ${esc(p.name)}</span>` : ""}
                ${p.cuisine ? `<span class="tag">${esc(p.cuisine)}</span>` : ""}
              </div>
              <div class="field-hint mono" style="margin-top:4px;">${esc(p.place_id)} &middot; ${Number(p.lat).toFixed(4)}, ${Number(p.lon).toFixed(4)}</div>
            </div>
          </div>
          <div class="btn-row">
            <button type="button" class="btn btn-sm" data-pan-saved="${p.lat},${p.lon}">Focus</button>
            <button type="button" class="btn btn-sm" data-rename-place="${esc(p.place_id)}">Rename</button>
            <button type="button" class="btn btn-danger-outline btn-sm" data-remove-place="${esc(p.place_id)}">Remove</button>
          </div>
        </div>`
      )
      .join("");

    listEl.querySelectorAll("[data-pan-saved]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const [lat, lon] = btn.dataset.panSaved.split(",").map(Number);
        flyToPlace(lat, lon);
      });
    });
    listEl.querySelectorAll("[data-rename-place]").forEach((btn) => {
      btn.addEventListener("click", () => startRenamePlace(btn.dataset.renamePlace));
    });
    listEl.querySelectorAll("[data-remove-place]").forEach((btn) => {
      btn.addEventListener("click", () => startRemovePlace(btn.dataset.removePlace));
    });
  }

  function startRenamePlace(placeId) {
    const place = state.mapSaved.find((p) => p.place_id === placeId);
    const currentLabel = place ? place.display_name || place.name : placeId;
    document.getElementById("rn-place-id").value = placeId;
    document.getElementById("rn-new-name").value = currentLabel;
    document.getElementById("rename-modal").classList.remove("hidden");
    setTimeout(() => document.getElementById("rn-new-name").focus(), 30);
  }

  document.getElementById("rename-place-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const placeId = document.getElementById("rn-place-id").value;
    const newName = document.getElementById("rn-new-name").value.trim();
    if (!newName) return;

    const place = state.mapSaved.find((p) => p.place_id === placeId);
    const currentLabel = place ? place.display_name || place.name : placeId;
    document.getElementById("rename-modal").classList.add("hidden");

    const url = state.settings.webhooks.nearby;
    const payload = { action: "rename", profile_id: state.settings.profileId, place_id: placeId, new_name: newName };
    const res = await postWebhook(url, payload);
    const data = res.data || {};
    if (data.status === "confirm_needed") {
      openConfirmModal({
        title: "Confirm Rename",
        message: data.message,
        changes: { name: { from: currentLabel, to: newName } },
        confirmLabel: "Confirm Rename",
        danger: false,
        onConfirm: async () => {
          const res2 = await postWebhook(url, { ...payload, confirm: true });
          const d2 = res2.data || {};
          if (d2.status === "renamed") {
            showBanner("map-banner", "ok", `Renamed to "${newName}".`);
            await loadSavedPlaces();
          } else {
            showBanner("map-banner", "error", d2.reason || "Rename failed.");
          }
        }
      });
    } else {
      showBanner("map-banner", "warn", data.reason || "Rename refused.");
    }
  });

  async function startRemovePlace(placeId) {
    const url = state.settings.webhooks.nearby;
    const payload = { action: "remove", profile_id: state.settings.profileId, place_id: placeId };
    const res = await postWebhook(url, payload);
    const data = res.data || {};

    if (data.status === "confirm_needed") {
      const entry = data.entry || {};
      openConfirmModal({
        title: "Confirm Remove Favourite",
        message: data.message,
        entryHtml: `<strong>${esc(entry.display_name || entry.name || placeId)}</strong> (${esc(entry.cuisine || "eatery")})`,
        confirmLabel: "Confirm Remove",
        danger: true,
        onConfirm: async () => {
          const res2 = await postWebhook(url, { ...payload, confirm: true });
          const d2 = res2.data || {};
          if (d2.status === "removed") {
            showBanner("map-banner", "ok", "Removed from saved places.");
            await loadSavedPlaces();
          } else {
            showBanner("map-banner", "error", d2.reason || "Remove failed.");
          }
        }
      });
    } else {
      showBanner("map-banner", "warn", data.reason || "Remove refused.");
    }
  }

  document.getElementById("map-search-form").addEventListener("submit", (e) => {
    e.preventDefault();
    runNearbySearch();
  });

  document.getElementById("map-gps-btn").addEventListener("click", () => {
    if (!navigator.geolocation) {
      showBanner("map-banner", "warn", "Geolocation unavailable. Type a Singapore area instead.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => runNearbySearch({ lat: Number(pos.coords.latitude.toFixed(5)), lon: Number(pos.coords.longitude.toFixed(5)) }),
      () => showBanner("map-banner", "warn", "Location denied. Type an area or MRT instead (e.g. Woodlands)."),
      { timeout: 8000 }
    );
  });

  // Map tab, left side: switch between the Assistant and the Search places panel
  function setSwitch(groupSel, attr, value) {
    document.querySelectorAll(`${groupSel} .seg-btn`).forEach((b) => {
      const on = b.dataset[attr] === value;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", String(on));
    });
  }
  function setMapSide(side) {
    setSwitch(".map-side-switch", "side", side);
    document.getElementById("map-chat-slot").hidden = side !== "chat";
    document.getElementById("map-search-panel").hidden = side !== "search";
  }
  function setMapList(which) {
    setSwitch(".map-list-switch", "list", which);
    document.querySelectorAll(".map-list").forEach((el) => { el.hidden = el.dataset.list !== which; });
  }
  document.querySelectorAll(".map-side-switch .seg-btn").forEach((b) => b.addEventListener("click", () => setMapSide(b.dataset.side)));
  document.querySelectorAll(".map-list-switch .seg-btn").forEach((b) => b.addEventListener("click", () => setMapList(b.dataset.list)));

  document.getElementById("map-refresh-saved-btn").addEventListener("click", () => {
    setMapSide("search");
    setMapList("saved");
    loadSavedPlaces();
  });

  // =========================================================================
  // Quick Actions & Settings
  // =========================================================================
  function openQuickModal() {
    document.getElementById("quick-modal").classList.remove("hidden");
  }

  document.getElementById("fab-btn").addEventListener("click", openQuickModal);
  document.getElementById("header-quick-btn").addEventListener("click", openQuickModal);

  document.getElementById("qa-chat").addEventListener("click", () => {
    document.getElementById("quick-modal").classList.add("hidden");
    switchTab("today");
    document.getElementById("chat-card").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  document.getElementById("qa-meal").addEventListener("click", () => {
    document.getElementById("quick-modal").classList.add("hidden");
    switchTab("records");
    openMealModal("");
  });

  document.getElementById("qa-map").addEventListener("click", () => {
    document.getElementById("quick-modal").classList.add("hidden");
    switchTab("map");
  });

  function updateSourcePills() {
    const map = [
      ["records-source-pill", "meals", "R1"],
      ["plan-source-pill", "plan", "R1"],
      ["budgets-source-pill", "budgets", "R2"],
      ["home-spend-pill", "budgets", "R2"],
      ["reports-source-pill", "reports", "R2"]
    ];
    for (const [elId, key, roleCode] of map) {
      const el = document.getElementById(elId);
      if (!el) continue;
      if (state.settings.webhooks[key]) {
        el.textContent = "Live";
        el.title = `Connected (${roleCode})`;
        el.className = "tag live";
      } else {
        el.textContent = "Sample data";
        el.title = `Not connected yet (${roleCode}) - showing example data`;
        el.className = "tag";
      }
    }
  }

  document.getElementById("open-settings-btn").addEventListener("click", () => {
    document.getElementById("current-origin-label").textContent =
      window.location.origin === "null" ? "file:/// (serve via HTTP!)" : window.location.origin;
    document.getElementById("set-profile-id").value = state.settings.profileId;
    document.getElementById("set-url-profile").value = state.settings.webhooks.profile || "";
    document.getElementById("set-url-nearby").value = state.settings.webhooks.nearby || "";
    document.getElementById("set-url-meals").value = state.settings.webhooks.meals || "";
    document.getElementById("set-url-plan").value = state.settings.webhooks.plan || "";
    document.getElementById("set-url-budgets").value = state.settings.webhooks.budgets || "";
    document.getElementById("set-url-receipts").value = state.settings.webhooks.receipts || "";
    document.getElementById("set-url-reports").value = state.settings.webhooks.reports || "";
    document.getElementById("settings-modal").classList.remove("hidden");
  });

  document.getElementById("settings-form").addEventListener("submit", (e) => {
    e.preventDefault();
    state.settings = {
      profileId: document.getElementById("set-profile-id").value.trim().toLowerCase() || "demo",
      webhooks: {
        profile: document.getElementById("set-url-profile").value.trim(),
        nearby: document.getElementById("set-url-nearby").value.trim(),
        meals: document.getElementById("set-url-meals").value.trim(),
        plan: document.getElementById("set-url-plan").value.trim(),
        budgets: document.getElementById("set-url-budgets").value.trim(),
        receipts: document.getElementById("set-url-receipts").value.trim(),
        reports: document.getElementById("set-url-reports").value.trim()
      }
    };
    saveSettings(state.settings);
    updateSourcePills();
    document.getElementById("settings-modal").classList.add("hidden");
    loadProfile(state.settings.profileId);
  });

  document.getElementById("settings-reset-btn").addEventListener("click", () => {
    localStorage.removeItem(STORAGE_SETTINGS_KEY);
    state.settings = loadSettings();
    updateSourcePills();
    document.getElementById("settings-modal").classList.add("hidden");
    loadProfile(state.settings.profileId);
  });

  // =========================================================================
  // Boot
  // =========================================================================
  updateSourcePills();
  renderHomeDashboard();
  renderRecordsTab();
  renderPlanTab();
  renderBudgetsTab();
  renderReportsTab();
  loadProfile(state.settings.profileId);
})();
