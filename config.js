// CA2 Team 2 (S1 Meal & Nutrition Logger) — Public Endpoint Configuration
// Keep API keys, tokens, and credentials OUT of this file (brief rule).
// Only public webhook URLs and non-sensitive defaults belong here.
//
// Note: The Hub chat webhook URL lives once inside index.html's createChat() call
// (matching Lesson 12's widget structure).

window.CA2_CONFIG = {
  // Default profile_id used when calling Workflows 11 and 12 (2-30 chars: a-z, 0-9, -, _)
  defaultProfileId: "demo",

  // Role 6 — Built & ready to test once imported and activated in n8n.
  // Remember to match allowedOrigins in each webhook to this page's exact origin (e.g. http://localhost:8080).
  webhooks: {
    profile: "https://agenticflows.tokencraze.org/webhook/ca2-profile",
    nearby: "https://agenticflows.tokencraze.org/webhook/ca2-nearby",

    // Teammate workflow webhooks — paste Production URLs here as each role merges onto the nominated account.
    // Leaving a URL blank runs that tab in clearly labelled Sample Preview mode so you can test the UI early.
    meals: "",     // Role 1 — 08 Meals Diary
    plan: "",      // Role 1 — 13 Meal Planner
    budgets: "",   // Role 2 — 04 Finance Coach (budgets CRUD)
    receipts: "",  // Role 4 — B Receipt & Menu Reader
    reports: ""    // Role 2 — 14 Monthly Finance Report
  }
};
