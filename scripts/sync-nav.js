/* EasyFile global navigation, branding, search and theme controls */
(function () {
  "use strict";

  const BRAND = Object.freeze({
    name: "EasyFile",
    subtitle: "SME finance workspace",
    logoOnDark: "logo-w.png",
    logoOnLight: "logo-b.png"
  });

  const MODULES = Object.freeze([
    { name: "Home", href: "index.html", icon: "fa-house", group: "General", description: "EasyFile landing page" },
    { name: "Add-ons", href: "easy-addons.html", icon: "fa-puzzle-piece", group: "General", description: "Browse optional and extended EasyFile business modules" },
    { name: "Landing Page", href: "easy-landing-page.html", icon: "fa-window-maximize", group: "General", description: "Build and export responsive business landing pages" },
    { name: "Company Profile", href: "easy-company-profile.html", icon: "fa-building", group: "General", description: "Manage shared company identity, branding and document defaults", landing: true },
    { name: "Partners", href: "partners.html", icon: "fa-handshake", group: "General", description: "Apply as an EasyFile affiliate, reseller or solution partner and manage channel opportunities", landing: true },
    { name: "Quote", href: "easy-quote.html", icon: "fa-file-lines", group: "Documents", description: "Create customer quotations" },
    { name: "Invoice", href: "easy-invoice.html", icon: "fa-file-invoice-dollar", group: "Documents", description: "Create and manage invoices" },
    { name: "Invoice View", href: "easy-invoice-view.html", icon: "fa-file-invoice", group: "Documents", description: "Read-only shared invoice view" },
    { name: "Accounts Receivable", href: "easy-accounts-receivable.html", icon: "fa-chart-line", group: "Finance", description: "Manage invoice register, payments, aging, reminders and recurring billing", landing: true },
    { name: "Purchase Order", href: "easy-purchase-order.html", icon: "fa-cart-shopping", group: "Documents", description: "Create supplier purchase orders" },
    { name: "Sales Order", href: "easy-sales-order.html", icon: "fa-bag-shopping", group: "Documents", description: "Record customer sales orders" },
    { name: "Receipt", href: "easy-receipt.html", icon: "fa-receipt", group: "Documents", description: "Issue payment receipts" },
    { name: "Save", href: "easy-save.html", icon: "fa-cloud-arrow-up", group: "Documents", description: "Save files to browser, cloud and connected storage providers" },
    { name: "Capture", href: "easy-capture.html", icon: "fa-camera-retro", group: "Documents", description: "Capture receipts and supplier invoices, extract VAT details and post reviewed expenses", landing: true },
    { name: "Edit", href: "easy-edit.html", icon: "fa-pen-ruler", group: "Documents", description: "Edit PDFs, images, HTML, text, data and convertible Office files", landing: true },
    { name: "Statement", href: "easy-statement.html", icon: "fa-file-contract", group: "Documents", description: "Generate account statements" },
    { name: "Letterhead", href: "easy-letterhead.html", icon: "fa-file-signature", group: "Documents", description: "Create branded business letters, correspondence and reusable templates", landing: true },
    { name: "Bank Converter", href: "easy-bank-statement-converter.html", icon: "fa-building-columns", group: "Documents", description: "Convert PDF bank statements to Sage CSV or Excel" },
    { name: "Converter", href: "easy-converter.html", icon: "fa-arrows-rotate", group: "Documents", description: "Convert business files and structured data between supported formats", landing: true },
    { name: "Media", href: "easy-media.html", icon: "fa-photo-film", group: "Documents", description: "Import, preview, download and convert authorised media from links or local files", landing: true },
    { name: "Enterprise Converter", href: "easy-converter-enterprise.html", icon: "fa-right-left", group: "Documents", description: "Advanced file conversion workflows for larger business datasets", landing: true },
    { name: "Contracts", href: "easy-contracts.html", icon: "fa-file-contract", group: "Documents", description: "Create and manage business contracts and agreements", landing: true },
    { name: "NDA & Non-Circumvention", href: "easy-nda-non-circumvention.html", icon: "fa-user-shield", group: "Documents", description: "Create NDAs, non-circumvention agreements and combined NCNDAs with guided clauses and print-ready output", landing: true },
    { name: "Affidavit & POA", href: "easy-affidavit.html", icon: "fa-scale-balanced", group: "Documents", description: "Create affidavits, general powers of attorney and special powers of attorney", landing: true },
    { name: "SOW", href: "easy-sow.html", icon: "fa-file-signature", group: "Documents", description: "Create structured statements of work with scope, deliverables, milestones, commercials, acceptance and sign-off", landing: true },
    { name: "Type", href: "easy-type.html", icon: "fa-wand-magic-sparkles", group: "Documents", description: "AI-assisted writing, grammar checking, reusable snippets and smart form completion", landing: true },
    { name: "Minutes", href: "easy-minutes.html", icon: "fa-microphone-lines", group: "Documents", description: "Capture transcripts and generate structured meeting minutes, decisions and action items", landing: true },
    { name: "Form", href: "easy-form.html", icon: "fa-list-check", group: "Documents", description: "AI-assisted form builder with response collection, review, analytics and export", landing: true },
    { name: "Tender", href: "easy-tender.html", icon: "fa-file-circle-check", group: "Documents", description: "Analyse tenders, RFQs and RFPs into compliance matrices, evidence packs, action plans and submission checklists", landing: true },

    { name: "Bill", href: "easy-bill.html", icon: "fa-file-invoice", group: "Finance", description: "Manage recurring bills and billing schedules" },
    { name: "Expenses", href: "easy-expenses.html", icon: "fa-wallet", group: "Finance", description: "Capture, categorise and review business expenses", landing: true },
    { name: "Fuel Logbook", href: "easy-fuel-logbook.html", icon: "fa-gas-pump", group: "Operations", description: "Track fuel, mileage, business travel, vehicle efficiency and running cost", landing: true },
    { name: "Cash Flow", href: "easy-cashflow.html", icon: "fa-chart-line", group: "Finance", description: "Track cash inflows, outflows and running balances", landing: true },
    { name: "VAT", href: "easy-vat.html", icon: "fa-calculator", group: "Finance", description: "Prepare VAT201 working papers with evidence checks, reconciliation and audit-ready exports", landing: true },
    { name: "Budgets", href: "easy-budgets.html", icon: "fa-chart-pie", group: "Finance", description: "Build and monitor business budgets", landing: true },
    { name: "Credit Control", href: "easy-credit-control.html", icon: "fa-hand-holding-dollar", group: "Finance", description: "Track outstanding accounts and credit-control follow-up", landing: true },
    { name: "Audit", href: "easy-audit.html", icon: "fa-magnifying-glass-chart", group: "Finance", description: "Review financial and operational records for audit readiness", landing: true },
    { name: "Commissions", href: "easy-commissions.html", icon: "fa-coins", group: "Finance", description: "Calculate, approve, adjust and track sales commissions and payouts", landing: true },

    { name: "Job Card", href: "easy-job-card.html", icon: "fa-briefcase", group: "Operations", description: "Track service and repair work" },
    { name: "Payroll", href: "easy-payroll.html", icon: "fa-money-bill-wave", group: "Operations", description: "Prepare payroll summaries" },
    { name: "Inventory", href: "easy-inventory.html", icon: "fa-boxes-stacked", group: "Operations", description: "Track stock and movements" },
    { name: "Bill of Lading", href: "easy-bill-of-lading.html", icon: "fa-ship", group: "Documents", description: "Prepare shipping and cargo documents", landing: true },
    { name: "Logistics", href: "easy-logistics.html", icon: "fa-truck-fast", group: "Operations", description: "Manage logistics bookings, distribution and proof of delivery", landing: true },
    { name: "Logistics Tracking", href: "easy-logistics-track.html", icon: "fa-location-dot", group: "Operations", description: "Customer shipment tracking and logistics booking requests" },
    { name: "Logistics Driver", href: "easy-logistics-driver.html", icon: "fa-mobile-screen-button", group: "Operations", description: "Mobile driver manifest and stop execution" },
    { name: "CRM", href: "easy-crm.html", icon: "fa-users", group: "Operations", description: "Manage customer relationships" },
    { name: "Connect", href: "easy-connect.html", icon: "fa-arrow-right-arrow-left", group: "Operations", description: "Connect Shopify commerce to EasyFile and Microsoft Dynamics 365 / Business Central", landing: true },
    { name: "Agent", href: "easy-agent.html", icon: "fa-user-tie", group: "Operations", description: "Onboard and manage sales agents, assignments, targets, compliance and commission readiness", landing: true },
    { name: "Agent Integration Hub", href: "easy-agent-integrations.html", icon: "fa-diagram-project", group: "Operations", description: "Trace sales-agent attribution across CRM, quotes, orders, invoices, receipts and commission qualification", landing: true },
    { name: "SLA", href: "easy-sla.html", icon: "fa-stopwatch", group: "Operations", description: "Define service commitments, track response and resolution targets, and monitor SLA performance", landing: true },
    { name: "POS", href: "easy-pos.html", icon: "fa-cash-register", group: "Operations", description: "Record point-of-sale transactions and daily sales", landing: true },
    { name: "Projects", href: "easy-projects.html", icon: "fa-diagram-project", group: "Operations", description: "Plan and track projects, tasks and delivery", landing: true },
    { name: "Lease", href: "easy-lease.html", icon: "fa-key", group: "Operations", description: "Create and manage property and asset lease agreements", landing: true },
    { name: "Assets", href: "easy-asset-management.html", icon: "fa-screwdriver-wrench", group: "Operations", description: "Maintain the asset register" },
    { name: "Asset Register", href: "easy-assets-register.html", icon: "fa-list-check", group: "Operations", description: "Maintain a structured business asset register", landing: true },
    { name: "Register", href: "easy-register.html", icon: "fa-clipboard-user", group: "Operations", description: "Run access, attendance, training, course, event and compliance registers with check-in/out, signatures, QR tokens and emergency roll call", landing: true },
    { name: "Inspections", href: "easy-site-inspection.html", icon: "fa-clipboard-check", group: "Operations", description: "Capture site inspection records" },
    { name: "Approvals", href: "easy-approvals.html", icon: "fa-circle-check", group: "Operations", description: "Route and track internal business approvals", landing: true },
    { name: "Leave", href: "easy-leave.html", icon: "fa-calendar-check", group: "Operations", description: "Track employee leave requests and balances", landing: true },

    { name: "POPIA", href: "easy-popia.html", icon: "fa-shield-halved", group: "Compliance", description: "Support POPIA privacy and compliance administration", landing: true },
    { name: "Insights", href: "easy-insights.html", icon: "fa-chart-column", group: "Insights", description: "Review business performance insights and operational signals", landing: true },
    { name: "Rewards", href: "referrals.html", icon: "fa-gift", group: "General", description: "View legacy referral rewards" }
  ]);

  // Canonical module catalog consumed by navigation, homepage discovery and conformance checks.
  window.EasyFileModules = Object.freeze(
    MODULES.filter((item) => /^easy-[a-z0-9-]+\.html$/i.test(item.href)).map((item) => Object.freeze({ ...item }))
  );
  window.dispatchEvent(new CustomEvent("easyfile:modules-ready", { detail: { modules: window.EasyFileModules } }));

  const MENU_GROUP_ORDER = Object.freeze(["General", "Documents", "Finance", "Operations", "Compliance", "Insights"]);
  const MODULE_FILES = new Set(MODULES.filter((item) => !["index.html", "referrals.html"].includes(item.href)).map((item) => item.href));
  const PROFILE_MODULE_FILES = new Set([
    "easy-invoice.html",
    "easy-quote.html",
    "easy-purchase-order.html",
    "easy-receipt.html",
    "easy-sales-order.html",
    "easy-statement.html",
    "easy-job-card.html"
  ]);
  const SHARED_STYLES = Object.freeze([
    "assets/css/easyfile-brand-tokens.css",
    "assets/css/easyfile-site.css",
    "assets/css/easyfile-footer.css",
    "assets/css/easyfile-referrals.css",
    "assets/css/easyfile-navigation.css"
  ]);

  const current = (location.pathname.split("/").pop() || "index.html").toLowerCase();
  const referralEnabledPage = current === "referrals.html";
  const THEME_KEY = "easyfile:theme";

  function ensureSharedStyles() {
    SHARED_STYLES.forEach((href) => {
      const exists = Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
        .some((link) => (link.getAttribute("href") || "").endsWith(href));
      if (exists) return;
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = href;
      link.dataset.easyfileSharedStyle = "";
      document.head.appendChild(link);
    });
  }

  function ensureScript(src, dataAttribute) {
    const existing = Array.from(document.querySelectorAll("script[src]"))
      .find((script) => (script.getAttribute("src") || "").endsWith(src));
    if (existing) return existing;
    const script = document.createElement("script");
    script.src = src;
    if (dataAttribute) script.dataset[dataAttribute] = "";
    document.head.appendChild(script);
    return script;
  }

  function applyTheme(theme) {
    const dark = theme === "dark";
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.documentElement.classList.toggle("dark", dark);
    document.body?.classList.toggle("dark", dark);
    document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
      button.setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
      button.setAttribute("title", dark ? "Light theme" : "Dark theme");
      button.innerHTML = `<i class="fa-solid ${dark ? "fa-sun" : "fa-moon"}" aria-hidden="true"></i>`;
    });
  }

  let sessionThemePreference = null;

  function savedTheme() {
    if (sessionThemePreference) return sessionThemePreference;
    try {
      const stored = localStorage.getItem(THEME_KEY) || localStorage.getItem("easySuite.theme");
      return stored === "dark" || stored === "light" ? stored : null;
    } catch {
      return null; // Theme controls must continue working when storage is blocked.
    }
  }

  function initialTheme() {
    return savedTheme() || (window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ? "dark" : "light");
  }

  function groupMarkup(group) {
    const links = MODULES.filter((item) => item.group === group)
      .map((item) => `<a class="easyfile-menu-link" href="${item.href}"><i class="fa-solid ${item.icon}" aria-hidden="true"></i><span>${item.name}</span></a>`)
      .join("");
    if (!links) return "";
    return `<section class="easyfile-menu-group"><p class="easyfile-menu-group-title">${group}</p>${links}</section>`;
  }

  function navMarkup() {
    return `
      <div class="easyfile-nav-shell">
        <a class="easyfile-nav-brand" href="index.html"><img src="${BRAND.logoOnDark}" alt="" width="41" height="41"><span class="easyfile-nav-brand-copy"><strong>${BRAND.name}</strong><small>${BRAND.subtitle}</small></span></a>
        <div class="easyfile-nav-desktop" aria-label="Primary links">
          <a class="easyfile-nav-link" href="index.html"><i class="fa-solid fa-house" aria-hidden="true"></i>Home</a>
          <a class="easyfile-nav-link" href="index.html#modules"><i class="fa-solid fa-table-cells-large" aria-hidden="true"></i>Modules</a>
          <a class="easyfile-nav-link" href="easy-bank-statement-converter.html"><i class="fa-solid fa-building-columns" aria-hidden="true"></i>Bank converter</a>
          <a class="easyfile-nav-link" href="partners.html"><i class="fa-solid fa-handshake" aria-hidden="true"></i>Partners</a>
          <a class="easyfile-nav-link" href="about.html"><i class="fa-solid fa-circle-info" aria-hidden="true"></i>About</a>
        </div>
        <div class="easyfile-nav-tools">
          <div class="easyfile-nav-search-wrap" data-search-wrap>
            <i class="fa-solid fa-magnifying-glass easyfile-nav-search-icon" aria-hidden="true"></i>
            <input class="easyfile-nav-search" data-nav-search type="search" autocomplete="off" spellcheck="false" aria-label="Search EasyFile modules" placeholder="Search modules…">
            <span class="easyfile-nav-search-shortcut" aria-hidden="true">/</span>
            <div class="easyfile-search-results" data-search-results hidden></div>
          </div>
          <button class="easyfile-nav-icon-button" type="button" data-theme-toggle aria-label="Toggle colour theme"></button>
          <button class="easyfile-nav-icon-button easyfile-menu-toggle" type="button" data-menu-toggle aria-label="Open navigation menu" aria-expanded="false" aria-controls="easyfileMobileMenu"><i class="fa-solid fa-bars" aria-hidden="true"></i></button>
        </div>
      </div>
      <nav id="easyfileMobileMenu" class="easyfile-mobile-menu" data-mobile-menu aria-label="Mobile navigation">
        <div class="easyfile-mobile-menu-panel">
          <div class="easyfile-mobile-search">
            <div class="easyfile-nav-search-wrap" data-search-wrap>
              <i class="fa-solid fa-magnifying-glass easyfile-nav-search-icon" aria-hidden="true"></i>
              <input class="easyfile-nav-search" data-nav-search type="search" autocomplete="off" spellcheck="false" aria-label="Search EasyFile modules" placeholder="Search modules…">
              <div class="easyfile-search-results" data-search-results hidden></div>
            </div>
          </div>
          <div class="easyfile-mobile-groups">${MENU_GROUP_ORDER.map(groupMarkup).join("")}</div>
        </div>
      </nav>`;
  }

  function installNavigation() {
    const existingBars = Array.from(document.querySelectorAll(
      'body > .easyfile-nav:not(nav), body > nav[aria-label="Primary navigation"], body > nav.easyfile-nav, body > nav.bg-blue-600'
    ));

    let topbar = existingBars.find((element) => element.tagName !== "NAV");
    if (!topbar) {
      topbar = document.createElement("div");
      const firstExistingBar = existingBars[0];
      if (firstExistingBar) firstExistingBar.replaceWith(topbar);
      else document.body.insertBefore(topbar, document.body.firstChild);
    }

    existingBars.forEach((element) => {
      if (element !== topbar && element.isConnected) element.remove();
    });

    topbar.className = "easyfile-nav no-print";
    topbar.removeAttribute("aria-label");
    topbar.innerHTML = navMarkup();

    topbar.querySelectorAll("a[href]").forEach((link) => {
      if (link.classList.contains("easyfile-nav-brand")) return;
      const rawHref = (link.getAttribute("href") || "").toLowerCase();
      if (rawHref.includes("#")) return;
      const href = rawHref.split("?")[0];
      if (href === current || (current === "" && href === "index.html")) link.setAttribute("aria-current", "page");
    });

    const menu = topbar.querySelector("[data-mobile-menu]");
    const toggle = topbar.querySelector("[data-menu-toggle]");
    const setMenuOpen = (open) => {
      if (!menu || !toggle) return;
      menu.classList.toggle("is-open", open);
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "Close navigation menu" : "Open navigation menu");
      toggle.innerHTML = `<i class="fa-solid ${open ? "fa-xmark" : "fa-bars"}" aria-hidden="true"></i>`;
    };
    // Keep the opening click from reaching document-level dismissal handlers.
    // Delegate from the stable header root so injected button content cannot lose the listener.
    topbar.addEventListener("click", (event) => {
      if (!event.target.closest?.("[data-menu-toggle]")) return;
      event.preventDefault();
      event.stopPropagation();
      setMenuOpen(!menu.classList.contains("is-open"));
    });
    topbar.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && menu?.classList.contains("is-open")) {
        setMenuOpen(false);
        toggle.focus();
      }
    });
    document.addEventListener("click", (event) => {
      if (menu?.classList.contains("is-open") && !topbar.contains(event.target)) setMenuOpen(false);
    });
    window.addEventListener("resize", () => {
      if (window.innerWidth > 1160 && menu?.classList.contains("is-open")) setMenuOpen(false);
    });

    topbar.querySelectorAll("[data-theme-toggle]").forEach((button) => {
      button.addEventListener("click", () => {
        const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
        sessionThemePreference = next;
        try {
          localStorage.setItem(THEME_KEY, next);
          localStorage.setItem("easySuite.theme", next);
        } catch { /* Private browsing may block persistence. */ }
        applyTheme(next);
      });
    });

    installSearch(topbar);
  }

  function installSearch(nav) {
    function render(input, results) {
      const query = input.value.trim().toLowerCase();
      if (!query) {
        results.hidden = true;
        results.innerHTML = "";
        window.dispatchEvent(new CustomEvent("easyfile:module-search", { detail: { query: "" } }));
        return;
      }
      const matches = MODULES.filter((item) => `${item.name} ${item.group} ${item.description}`.toLowerCase().includes(query)).slice(0, 8);
      results.innerHTML = matches.length
        ? matches.map((item) => `<a class="easyfile-search-result" href="${item.href}"><i class="fa-solid ${item.icon}" aria-hidden="true"></i><span class="easyfile-search-result-copy"><strong>${item.name}</strong><small>${item.description}</small></span></a>`).join("")
        : '<p class="easyfile-search-empty">No EasyFile module matches that search.</p>';
      results.hidden = false;
      window.dispatchEvent(new CustomEvent("easyfile:module-search", { detail: { query } }));
    }

    nav.querySelectorAll("[data-search-wrap]").forEach((wrap) => {
      const input = wrap.querySelector("[data-nav-search]");
      const results = wrap.querySelector("[data-search-results]");
      input.addEventListener("input", () => render(input, results));
      input.addEventListener("keydown", (event) => {
        if (event.key === "Escape") { input.value = ""; render(input, results); input.blur(); }
        if (event.key === "Enter") {
          const first = results.querySelector("a");
          if (first) { event.preventDefault(); location.href = first.href; }
        }
      });
      input.addEventListener("focus", () => { if (input.value.trim()) render(input, results); });
    });

    document.addEventListener("click", (event) => {
      nav.querySelectorAll("[data-search-results]").forEach((results) => {
        if (!results.closest("[data-search-wrap]")?.contains(event.target)) results.hidden = true;
      });
    });

    document.addEventListener("keydown", (event) => {
      const target = event.target;
      const editable = target && (target.matches?.("input, textarea, select") || target.isContentEditable);
      if ((event.key === "/" && !editable) || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k")) {
        event.preventDefault();
        const visible = Array.from(nav.querySelectorAll("[data-nav-search]")).find((input) => input.offsetParent !== null) || nav.querySelector("[data-nav-search]");
        visible?.focus();
      }
    });
  }

  function installHomeModuleCards() {
    if (current !== "index.html" && current !== "") return;
    const grid = document.getElementById("moduleGrid");
    if (!grid) return;
    const extraModules = MODULES.filter((item) => item.landing);
    let injecting = false;

    function escapeHtml(value) {
      return String(value || "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[character]));
    }

    function inject() {
      if (injecting) return;
      injecting = true;
      const search = document.getElementById("moduleSearch");
      const query = String(search?.value || "").trim().toLowerCase();
      extraModules.forEach((item) => {
        const haystack = `${item.name} ${item.group} ${item.description}`.toLowerCase();
        if (query && !haystack.includes(query)) return;
        if (grid.querySelector(`a[href="${item.href}"]`)) return;
        const card = document.createElement("a");
        card.className = "module-card";
        card.href = item.href;
        card.setAttribute("aria-label", `Open Easy ${item.name}`);
        card.dataset.easyfileDynamicModule = item.href;
        card.innerHTML = `
          <div class="module-card-icon"><i class="fa-solid ${item.icon}" aria-hidden="true"></i></div>
          <h3>Easy ${escapeHtml(item.name)}</h3>
          <p>${escapeHtml(item.description)}</p>
          <div class="module-tags"><span class="module-tag">documents</span><span class="module-tag">shared</span></div>
          <span class="module-card-link" aria-hidden="true">Open module <i class="fa-solid fa-arrow-right"></i></span>`;
        grid.appendChild(card);
      });
      const count = document.getElementById("moduleResultCount");
      if (count) count.textContent = `${grid.children.length} modules`;
      injecting = false;
    }

    const observer = new MutationObserver(() => window.requestAnimationFrame(inject));
    observer.observe(grid, { childList: true });
    document.getElementById("moduleSearch")?.addEventListener("input", () => window.requestAnimationFrame(inject));
    window.addEventListener("easyfile:module-search", () => window.requestAnimationFrame(inject));
    inject();
  }

  function applyLayoutHooks() {
    document.body.classList.add("easyfile-app");
    document.querySelector("main")?.classList.add("easyfile-main");
    document.querySelectorAll("footer").forEach((footer) => {
      footer.classList.add("easyfile-footer");
      if (!footer.hasAttribute("aria-label")) footer.setAttribute("aria-label", "EasyFile site footer");
    });
  }

  function installPolicyLinks() {
    const links = [["About", "about.html"], ["Privacy", "privacy.html"], ["Terms", "terms.html"], ["Contact", "contact.html"]];
    const footer = document.querySelector("footer") || document.body.appendChild(document.createElement("footer"));
    footer.classList.add("easyfile-footer", "no-print");
    if (!footer.hasAttribute("aria-label")) footer.setAttribute("aria-label", "EasyFile site footer");
    if (footer.querySelector("[data-easyfile-policy-links]")) return;
    const nav = document.createElement("nav");
    nav.dataset.easyfilePolicyLinks = "";
    nav.setAttribute("aria-label", "Company and policy links");
    nav.style.cssText = "display:flex;flex-wrap:wrap;justify-content:center;gap:.75rem 1.25rem;padding:1rem 1.25rem;font-size:.875rem";
    nav.innerHTML = links.map(([label, href]) => `<a href="${href}">${label}</a>`).join("");
    footer.appendChild(nav);
  }

  function installFavicons() {
    document.querySelectorAll('link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]').forEach((link) => link.remove());
    [
      { rel: "icon", href: BRAND.logoOnLight, type: "image/png" },
      { rel: "icon", href: BRAND.logoOnLight, type: "image/png", media: "(prefers-color-scheme: light)" },
      { rel: "icon", href: BRAND.logoOnDark, type: "image/png", media: "(prefers-color-scheme: dark)" },
      { rel: "apple-touch-icon", href: BRAND.logoOnLight }
    ].forEach((definition) => {
      const link = document.createElement("link");
      Object.assign(link, definition);
      link.dataset.easyfileFavicon = "";
      document.head.appendChild(link);
    });
  }

  function boot() {
    ensureSharedStyles();
    applyTheme(initialTheme());
    const systemTheme = window.matchMedia?.("(prefers-color-scheme: dark)");
    systemTheme?.addEventListener?.("change", (event) => {
      if (!savedTheme()) applyTheme(event.matches ? "dark" : "light");
    });
    applyLayoutHooks();
    installNavigation();
    // The theme buttons are injected by installNavigation(), after the initial theme pass.
    // Paint their icons and accessible labels immediately, before the first interaction.
    applyTheme(document.documentElement.dataset.theme);
    installPolicyLinks();
    installFavicons();
    installHomeModuleCards();

    if (current === "easy-capture.html" || current === "easy-save.html") {
      ensureScript("assets/js/easyfile-capture-workflow.js", "easyfileCaptureWorkflow");
    }

    if (["easy-logistics.html", "easy-logistics-track.html", "easy-logistics-driver.html"].includes(current)) {
      ensureScript("assets/js/easyfile-logistics-api-config.js", "easyfileLogisticsApiConfig");
      ensureScript("assets/js/easyfile-logistics-sync.js", "easyfileLogisticsSync");
    }

    if (["easy-sales-order.html", "easy-logistics.html", "easy-invoice.html"].includes(current)) {
      ensureScript("assets/js/easyfile-fulfilment-bridge.js", "easyfileFulfilmentBridge");
    }

    if (current === "easy-logistics.html") {
      ensureScript("assets/js/easyfile-fleet-ops.js", "easyfileFleetOps");
      ensureScript("assets/js/easyfile-delivery-execution.js", "easyfileDeliveryExecution");
      ensureScript("assets/js/easyfile-logistics-control-tower.js", "easyfileLogisticsControlTower");
      ensureScript("assets/js/easyfile-logistics-self-service.js", "easyfileLogisticsSelfService");
    }

    if (["easy-crm.html", "easy-sales-order.html", "easy-inventory.html"].includes(current)) {
      ensureScript("assets/js/easy-connect-projection-bridge.js", "easyConnectProjectionBridge");
    }

    if (MODULE_FILES.has(current)) {
      ensureScript("assets/js/easyfile-module-actions.js", "easyfileModuleActions");
      if (current !== "easy-edit.html") ensureScript("assets/js/easyfile-edit-handoff.js", "easyfileEditHandoff");
    }
    if (PROFILE_MODULE_FILES.has(current)) {
      const profileScript = ensureScript("assets/js/easyfile-company-profile.js", "easyfileCompanyProfile");
      const loadProfileIntegration = () => ensureScript("assets/js/easyfile-company-profile-integration.js", "easyfileCompanyProfileIntegration");
      if (window.EasyFileCompanyProfile) loadProfileIntegration();
      else profileScript.addEventListener("load", loadProfileIntegration, { once: true });
    }
    if (referralEnabledPage) {
      ensureScript("assets/js/easyfile-referral-compat.js", "easyfileReferralCompat");
      const configScript = ensureScript("assets/js/easyfile-referral-config.js", "easyfileReferralConfig");
      const loadReferralGate = () => ensureScript("assets/js/easyfile-referrals.js", "easyfileReferrals");
      if (window.EASYFILE_REFERRAL_CONFIG) loadReferralGate();
      else configScript.addEventListener("load", loadReferralGate, { once: true });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();
})();
