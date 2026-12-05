/* ==========================================================================
   Smart Bus - Phase 1 Frontend Foundation
   Shared Auth, Navigation Shell, Modals, Confirmation & Toast Helpers.
   ========================================================================== */

(function () {
  "use strict";

  /* ------------------------------------------------------------------------
     1. TEMPORARY DEMO CREDENTIALS (PHASE 1 ONLY)
     NOTE FOR PHASE 2:
     Replace this object and authenticateDemoUser() with Firebase Auth.
     Never treat client-side demo credentials as real security.
     ------------------------------------------------------------------------ */
  const DEMO_USERS = {
    student: {
      role: "student",
      roleLabel: "Student",
      loginId: "student01",
      password: "student123",
      displayName: "Aarav Sharma",
      loginPage: "student-login.html",
      dashboardPage: "student-dashboard.html"
    },
    driver: {
      role: "driver",
      roleLabel: "Driver",
      loginId: "driver01",
      password: "driver123",
      displayName: "Rajesh Kumar",
      loginPage: "driver-login.html",
      dashboardPage: "driver-dashboard.html"
    },
    authority: {
      role: "authority",
      roleLabel: "Transport Authority",
      loginId: "admin01",
      password: "admin123",
      displayName: "Transport Authority",
      loginPage: "authority-login.html",
      dashboardPage: "authority-dashboard.html"
    }
  };

  const SESSION_STORAGE_KEY = "smartbus_phase1_demo_session";

  /* ------------------------------------------------------------------------
     2. UTILITY & SANITIZATION HELPERS
     ------------------------------------------------------------------------ */
  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /* ------------------------------------------------------------------------
     3. DEMO AUTH & SESSION HELPERS
     ------------------------------------------------------------------------ */
  function authenticateDemoUser(role, loginId, password) {
    const expected = DEMO_USERS[role];
    if (!expected) {
      return { ok: false, message: "Unknown portal role selected." };
    }

    const cleanId = String(loginId || "").trim();
    const rawPassword = String(password || "");

    if (!cleanId || !rawPassword) {
      return {
        ok: false,
        message: "Please enter both your Login ID and Password."
      };
    }

    const extraDemoDrivers = {
      driver01: "Rajesh Kumar",
      driver02: "Suresh Nair",
      driver03: "Anil Menon"
    };

    if (
      role === "driver" &&
      extraDemoDrivers[cleanId] &&
      rawPassword === expected.password
    ) {
      return {
        ok: true,
        user: {
          role: expected.role,
          roleLabel: expected.roleLabel,
          loginId: cleanId,
          displayName: extraDemoDrivers[cleanId],
          loggedInAt: new Date().toISOString()
        }
      };
    }

    if (cleanId === expected.loginId && rawPassword === expected.password) {
      return {
        ok: true,
        user: {
          role: expected.role,
          roleLabel: expected.roleLabel,
          loginId: expected.loginId,
          displayName: expected.displayName,
          loggedInAt: new Date().toISOString()
        }
      };
    }

    return {
      ok: false,
      message:
        'Invalid demo credentials. Use Login ID "' +
        expected.loginId +
        '" and Password "' +
        expected.password +
        '".'
    };
  }

  function saveDemoSession(user) {
    const serialized = JSON.stringify(user);
    try {
      sessionStorage.setItem(SESSION_STORAGE_KEY, serialized);
    } catch (error) {
      console.warn("Unable to save demo session to sessionStorage:", error);
    }
    try {
      localStorage.setItem(SESSION_STORAGE_KEY, serialized);
    } catch (error) {
      console.warn("Unable to save demo session to localStorage:", error);
    }
  }

  function getDemoSession() {
    try {
      const rawSession = sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (rawSession) return JSON.parse(rawSession);
    } catch (error) {
      // Fall back to localStorage below
    }
    try {
      const rawLocal = localStorage.getItem(SESSION_STORAGE_KEY);
      return rawLocal ? JSON.parse(rawLocal) : null;
    } catch (error) {
      return null;
    }
  }

  function clearDemoSession() {
    try {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch (error) {
      console.warn("Unable to clear demo session from sessionStorage:", error);
    }
    try {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } catch (error) {
      console.warn("Unable to clear demo session from localStorage:", error);
    }
  }

  /* ------------------------------------------------------------------------
     4. TOAST NOTIFICATION HELPER
     ------------------------------------------------------------------------ */
  let toastTimer = null;

  function ensureToastContainer() {
    let el = document.getElementById("smartbus-toast");
    if (el) return el;
    el = document.createElement("div");
    el.id = "smartbus-toast";
    el.className = "toast-banner";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    document.body.appendChild(el);
    return el;
  }

  function showToast(message, type) {
    const el = ensureToastContainer();
    const variant =
      type === "error"
        ? "is-error"
        : type === "info"
        ? "is-info"
        : "is-success";

    el.className = "toast-banner is-visible " + variant;
    el.innerHTML =
      '<span class="toast-message"></span>' +
      '<button type="button" class="toast-close" aria-label="Dismiss message">✕</button>';
    el.querySelector(".toast-message").textContent = message;
    el.querySelector(".toast-close").addEventListener("click", function () {
      el.classList.remove("is-visible");
    });

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove("is-visible");
    }, 3800);
  }

  /* ------------------------------------------------------------------------
     5. WORKSPACE MODAL (FOR DETAIL VIEWS, FORMS, AND TABLES)
     ------------------------------------------------------------------------ */
  function ensureWorkspaceModal() {
    let overlay = document.getElementById("workspace-modal-overlay");
    if (overlay) return overlay;

    overlay = document.createElement("div");
    overlay.id = "workspace-modal-overlay";
    overlay.className = "modal-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-labelledby", "workspace-modal-title");
    overlay.innerHTML =
      '<div class="modal-dialog modal-dialog-wide">' +
      '  <div class="modal-header">' +
      "    <div>" +
      '      <span id="workspace-modal-badge" class="demo-tag">Phase 1 Demo</span>' +
      '      <h2 id="workspace-modal-title" class="modal-title">Details</h2>' +
      "    </div>" +
      '    <button type="button" class="modal-close-x" id="workspace-modal-close-x" aria-label="Close modal">✕</button>' +
      "  </div>" +
      '  <div id="workspace-modal-body" class="workspace-modal-body"></div>' +
      "</div>";

    document.body.appendChild(overlay);

    document
      .getElementById("workspace-modal-close-x")
      .addEventListener("click", closeModal);

    overlay.addEventListener("click", function (event) {
      if (event.target === overlay) {
        closeModal();
      }
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        const confirmOverlay = document.getElementById("confirm-modal-overlay");
        if (confirmOverlay && confirmOverlay.classList.contains("is-open")) {
          confirmOverlay.classList.remove("is-open");
          return;
        }
        if (overlay.classList.contains("is-open")) {
          closeModal();
        }
      }
    });

    return overlay;
  }

  function openModal(options) {
    const overlay = ensureWorkspaceModal();
    const titleEl = document.getElementById("workspace-modal-title");
    const badgeEl = document.getElementById("workspace-modal-badge");
    const bodyEl = document.getElementById("workspace-modal-body");

    titleEl.textContent = options.title || "Details";
    badgeEl.textContent = options.badge || "Phase 1 Demo";
    bodyEl.innerHTML = options.bodyHtml || "";

    overlay.classList.add("is-open");
    if (typeof options.onReady === "function") {
      options.onReady(bodyEl, overlay);
    }
  }

  function closeModal() {
    const overlay = document.getElementById("workspace-modal-overlay");
    if (overlay) {
      overlay.classList.remove("is-open");
    }
  }

  /* ------------------------------------------------------------------------
     6. CONFIRMATION MODAL (FOR DELETE & RESET ACTIONS)
     ------------------------------------------------------------------------ */
  function ensureConfirmModal() {
    let overlay = document.getElementById("confirm-modal-overlay");
    if (overlay) return overlay;

    overlay = document.createElement("div");
    overlay.id = "confirm-modal-overlay";
    overlay.className = "modal-overlay modal-overlay-top";
    overlay.setAttribute("role", "alertdialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-labelledby", "confirm-modal-title");
    overlay.innerHTML =
      '<div class="modal-dialog">' +
      '  <div class="modal-header">' +
      "    <div>" +
      '      <span class="placeholder-tag">Confirm Action</span>' +
      '      <h2 id="confirm-modal-title" class="modal-title">Are you sure?</h2>' +
      "    </div>" +
      '    <button type="button" class="modal-close-x" id="confirm-modal-close-x" aria-label="Cancel">✕</button>' +
      "  </div>" +
      '  <p class="modal-body" id="confirm-modal-message"></p>' +
      '  <div class="modal-actions-row">' +
      '    <button type="button" class="btn btn-secondary" id="confirm-modal-cancel">Cancel</button>' +
      '    <button type="button" class="btn btn-danger" id="confirm-modal-ok">Confirm</button>' +
      "  </div>" +
      "</div>";

    document.body.appendChild(overlay);
    return overlay;
  }

  function showConfirm(options) {
    const overlay = ensureConfirmModal();
    const titleEl = document.getElementById("confirm-modal-title");
    const msgEl = document.getElementById("confirm-modal-message");
    const okBtn = document.getElementById("confirm-modal-ok");
    const cancelBtn = document.getElementById("confirm-modal-cancel");
    const closeXBtn = document.getElementById("confirm-modal-close-x");

    titleEl.textContent = options.title || "Confirm Action";
    msgEl.textContent = options.message || "Are you sure you want to continue?";
    okBtn.textContent = options.confirmText || "Confirm";
    okBtn.className =
      "btn " + (options.isDanger === false ? "btn-primary" : "btn-danger");

    function close() {
      overlay.classList.remove("is-open");
    }

    okBtn.onclick = function () {
      close();
      if (typeof options.onConfirm === "function") {
        options.onConfirm();
      }
    };
    cancelBtn.onclick = close;
    closeXBtn.onclick = close;
    overlay.onclick = function (event) {
      if (event.target === overlay) close();
    };

    overlay.classList.add("is-open");
    okBtn.focus();
  }

  /* ------------------------------------------------------------------------
     7. "COMING IN NEXT PHASE" NOTICE (USED FOR LOGIN FORGOT PASSWORD)
     ------------------------------------------------------------------------ */
  function showComingSoonModal(featureName, customMessage) {
    openModal({
      title: "Coming in Next Phase",
      badge: "Phase 1 Placeholder",
      bodyHtml:
        '<p class="modal-body"><strong class="modal-feature-name">' +
        escapeHtml(featureName || "This feature") +
        "</strong> is coming in the next phase.<br><br>" +
        escapeHtml(
          customMessage ||
            "Real authentication and backend integration will be added with Firebase in Phase 2."
        ) +
        '</p><button type="button" class="btn btn-primary btn-full" id="phase2-ok-btn">Got it</button>',
      onReady: function (bodyEl) {
        const btn = bodyEl.querySelector("#phase2-ok-btn");
        if (btn) {
          btn.addEventListener("click", closeModal);
          btn.focus();
        }
      }
    });
  }

  function bindComingSoonTriggers() {
    const triggers = document.querySelectorAll("[data-coming-soon]");
    triggers.forEach(function (el) {
      el.addEventListener("click", function (event) {
        event.preventDefault();
        const featureName =
          el.getAttribute("data-coming-soon") || "This feature";
        const customMessage = el.getAttribute("data-coming-soon-msg") || "";
        showComingSoonModal(featureName, customMessage);
      });
    });
  }

  /* ------------------------------------------------------------------------
     8. LOGIN PAGE CONTROLLER
     ------------------------------------------------------------------------ */
  function initLoginPage(role) {
    const roleConfig = DEMO_USERS[role];
    if (!roleConfig) return;

    const form = document.getElementById("login-form");
    const loginIdInput = document.getElementById("login-id");
    const passwordInput = document.getElementById("password");
    const togglePasswordBtn = document.getElementById("toggle-password");
    const alertBox = document.getElementById("login-alert");
    const fillDemoBtn = document.getElementById("fill-demo-btn");

    function showAlert(message, type) {
      if (!alertBox) return;
      alertBox.textContent = message;
      alertBox.className =
        "form-alert is-visible " + (type === "info" ? "is-info" : "is-error");
    }

    const params = new URLSearchParams(window.location.search);
    if (params.get("authRequired") === "1") {
      showAlert(
        "Please sign in using the " +
          roleConfig.roleLabel +
          " demo credentials below to view the dashboard.",
        "info"
      );
    }

    if (togglePasswordBtn && passwordInput) {
      togglePasswordBtn.addEventListener("click", function () {
        const isHidden = passwordInput.type === "password";
        passwordInput.type = isHidden ? "text" : "password";
        togglePasswordBtn.textContent = isHidden ? "Hide" : "Show";
        togglePasswordBtn.setAttribute(
          "aria-pressed",
          isHidden ? "true" : "false"
        );
        togglePasswordBtn.setAttribute(
          "aria-label",
          isHidden ? "Hide password" : "Show password"
        );
      });
    }

    if (fillDemoBtn && loginIdInput && passwordInput) {
      fillDemoBtn.addEventListener("click", function () {
        loginIdInput.value = roleConfig.loginId;
        passwordInput.value = roleConfig.password;
        showAlert(
          "Demo credentials filled. Click Login to open the " +
            roleConfig.roleLabel +
            " Dashboard.",
          "info"
        );
      });
    }

    if (form) {
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        const result = authenticateDemoUser(
          role,
          loginIdInput ? loginIdInput.value : "",
          passwordInput ? passwordInput.value : ""
        );

        if (!result.ok) {
          showAlert(result.message, "error");
          return;
        }

        saveDemoSession(result.user);
        const fbSync = window.SmartBusFirebaseSync;
        if (fbSync && fbSync.isConfigured() && !fbSync.isOffline()) {
          const submitBtn = form.querySelector('button[type="submit"]');
          if (submitBtn) submitBtn.disabled = true;
          Promise.race([
            fbSync.ensureSignedIn(result.user),
            new Promise(function (resolve) {
              setTimeout(resolve, 1500);
            })
          ]).finally(function () {
            window.location.href = roleConfig.dashboardPage;
          });
        } else {
          window.location.href = roleConfig.dashboardPage;
        }
      });
    }

    bindComingSoonTriggers();
  }

  /* ------------------------------------------------------------------------
     9. SHARED DASHBOARD SHELL CONTROLLER
     ------------------------------------------------------------------------ */
  function initDashboardShell(options) {
    const expectedRole = options.expectedRole;
    const roleConfig = DEMO_USERS[expectedRole];
    if (!roleConfig) return null;

    const session = getDemoSession();
    if (!session || session.role !== expectedRole) {
      window.location.replace(roleConfig.loginPage + "?authRequired=1");
      return null;
    }

    if (
      window.SmartBusFirebaseSync &&
      typeof window.SmartBusFirebaseSync.startRealtimeSync === "function"
    ) {
      window.SmartBusFirebaseSync.startRealtimeSync(session);
    }

    document.querySelectorAll("[data-user-name]").forEach(function (el) {
      el.textContent = session.displayName;
    });

    document.querySelectorAll("[data-user-id]").forEach(function (el) {
      el.textContent = "ID: " + session.loginId + " (Demo)";
    });

    const sidebar = document.getElementById("dashboard-sidebar");
    const backdrop = document.getElementById("sidebar-backdrop");
    const menuToggleBtn = document.getElementById("menu-toggle-btn");
    const sidebarCloseBtn = document.getElementById("sidebar-close-btn");

    function openSidebar() {
      if (sidebar) sidebar.classList.add("is-open");
      if (backdrop) backdrop.classList.add("is-open");
      if (menuToggleBtn) menuToggleBtn.setAttribute("aria-expanded", "true");
    }

    function closeSidebar() {
      if (sidebar) sidebar.classList.remove("is-open");
      if (backdrop) backdrop.classList.remove("is-open");
      if (menuToggleBtn) menuToggleBtn.setAttribute("aria-expanded", "false");
    }

    if (menuToggleBtn) menuToggleBtn.addEventListener("click", openSidebar);
    if (sidebarCloseBtn) sidebarCloseBtn.addEventListener("click", closeSidebar);
    if (backdrop) backdrop.addEventListener("click", closeSidebar);

    document.addEventListener("keydown", function (event) {
      if (
        event.key === "Escape" &&
        sidebar &&
        sidebar.classList.contains("is-open")
      ) {
        closeSidebar();
      }
    });

    const navItems = document.querySelectorAll(".sidebar-nav .nav-item");
    const bottomBtns = document.querySelectorAll(".mobile-bottom-nav [data-section]");

    function activateNavSection(sectionKey, cardTargetId) {
      navItems.forEach(function (other) {
        other.classList.toggle(
          "is-active",
          other.getAttribute("data-section") === sectionKey
        );
      });
      bottomBtns.forEach(function (other) {
        other.classList.toggle(
          "is-active",
          other.getAttribute("data-section") === sectionKey
        );
      });

      if (sectionKey === "overview") {
        if (typeof window.scrollTo === "function") {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      } else if (cardTargetId) {
        const targetCard = document.getElementById(cardTargetId);
        if (targetCard) {
          targetCard.scrollIntoView({ behavior: "smooth", block: "center" });
          targetCard.classList.add("is-highlighted");
          setTimeout(function () {
            targetCard.classList.remove("is-highlighted");
          }, 1400);
        }
      }

      if (sectionKey && typeof options.onNavigateSection === "function") {
        options.onNavigateSection(sectionKey);
      }
      closeSidebar();
    }

    navItems.forEach(function (item) {
      item.addEventListener("click", function () {
        activateNavSection(
          item.getAttribute("data-section"),
          item.getAttribute("data-card-target")
        );
      });
    });

    bottomBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        activateNavSection(
          btn.getAttribute("data-section"),
          btn.getAttribute("data-card-target")
        );
      });
    });

    document.querySelectorAll("[data-open-menu]").forEach(function (btn) {
      btn.addEventListener("click", openSidebar);
    });

    document.querySelectorAll("[data-logout-btn]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (
          window.SmartBusFirebaseSync &&
          typeof window.SmartBusFirebaseSync.stopRealtimeSync === "function"
        ) {
          window.SmartBusFirebaseSync.stopRealtimeSync();
        }
        clearDemoSession();
        window.location.href = "index.html";
      });
    });

    return session;
  }

  /* ------------------------------------------------------------------------
     10. PUBLIC EXPORTS & AUTO-INIT FOR WELCOME / LOGIN PAGES
     ------------------------------------------------------------------------ */
  window.SmartBusUI = {
    DEMO_USERS: DEMO_USERS,
    escapeHtml: escapeHtml,
    getDemoSession: getDemoSession,
    clearDemoSession: clearDemoSession,
    showToast: showToast,
    openModal: openModal,
    closeModal: closeModal,
    showConfirm: showConfirm,
    initDashboardShell: initDashboardShell
  };

  document.addEventListener("DOMContentLoaded", function () {
    const pageType = document.body.getAttribute("data-page");
    const role = document.body.getAttribute("data-role");

    if (pageType === "login") {
      initLoginPage(role);
    } else if (pageType === "welcome") {
      bindComingSoonTriggers();
    }
  });
})();
