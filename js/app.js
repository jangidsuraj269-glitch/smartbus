/* ==========================================================================
   Smart Bus - Phase 1 Frontend Foundation
   Shared Auth, Navigation Shell, Modals, Confirmation & Toast Helpers.
   ========================================================================== */

(function () {
  "use strict";

  /* ------------------------------------------------------------------------
     1. PORTAL ROLES & FIREBASE AUTHENTICATION CONFIGURATION
     ------------------------------------------------------------------------ */
  const EMAIL_ALIAS_DOMAIN = "smartbus.edu";
  const PORTAL_ROLES = {
    student: {
      role: "student",
      roleLabel: "Student",
      loginPage: "student-login.html",
      dashboardPage: "student-dashboard.html"
    },
    driver: {
      role: "driver",
      roleLabel: "Driver",
      loginPage: "driver-login.html",
      dashboardPage: "driver-dashboard.html"
    },
    authority: {
      role: "authority",
      roleLabel: "Transport Authority",
      loginPage: "authority-login.html",
      dashboardPage: "authority-dashboard.html"
    }
  };

  const SESSION_STORAGE_KEY = "smartbus_auth_session_v2";
  const LEGACY_SESSION_KEY = "smartbus_phase1_demo_session";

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

  function resolveLoginEmail(rawIdOrEmail) {
    const clean = String(rawIdOrEmail || "").trim();
    if (!clean) return "";
    if (clean.indexOf("@") !== -1) return clean;
    return clean.toLowerCase() + "@" + EMAIL_ALIAS_DOMAIN;
  }

  function getFirebaseInstances() {
    if (
      typeof window === "undefined" ||
      !window.SMARTBUS_FIREBASE_CONFIG ||
      typeof window.firebase === "undefined" ||
      typeof window.firebase.auth !== "function" ||
      typeof window.firebase.firestore !== "function"
    ) {
      return null;
    }
    try {
      if (!window.firebase.apps || window.firebase.apps.length === 0) {
        window.firebase.initializeApp(window.SMARTBUS_FIREBASE_CONFIG);
      }
      return {
        auth: window.firebase.auth(),
        db: window.firebase.firestore()
      };
    } catch (err) {
      console.warn("Firebase Auth initialization error:", err);
      return null;
    }
  }

  function formatFirebaseAuthError(err) {
    const code = err && err.code ? err.code : "";
    if (
      code === "auth/invalid-credential" ||
      code === "auth/wrong-password" ||
      code === "auth/user-not-found"
    ) {
      return "Invalid email/login ID or password.";
    }
    if (code === "auth/invalid-email") {
      return "Please enter a valid email address or Login ID.";
    }
    if (code === "auth/too-many-requests") {
      return "Too many failed attempts. Please wait a moment and try again.";
    }
    if (code === "auth/network-request-failed") {
      return "Network error while contacting Firebase Authentication.";
    }
    if (code === "auth/user-disabled") {
      return "This account has been disabled. Contact the Transport Authority.";
    }
    if (code === "permission-denied") {
      return "Firestore denied access to your role profile (/users/{uid}). Ensure updated firestore.rules are deployed and your profile is provisioned.";
    }
    return (err && err.message) || "Authentication failed.";
  }

  /* ------------------------------------------------------------------------
     3. FIREBASE AUTHENTICATION & VERIFIED SESSION HELPERS
     ------------------------------------------------------------------------ */
  function validateProfileForRole(expectedRole, uid, email, profile) {
    const roleConfig = PORTAL_ROLES[expectedRole];
    if (!roleConfig) {
      return { ok: false, message: "Unknown portal role selected." };
    }
    if (!profile || typeof profile !== "object") {
      return {
        ok: false,
        message: "Account role profile not found in /users/" + uid + ". Contact the Transport Authority."
      };
    }
    if (profile.isActive === false) {
      return {
        ok: false,
        message:
          "This account is inactive (isActive: false). Contact the Transport Authority to reactivate access."
      };
    }
    if (profile.role !== expectedRole) {
      return {
        ok: false,
        message:
          "Access denied: this account belongs to role '" +
          (profile.role || "unknown") +
          "', not '" +
          roleConfig.roleLabel +
          "'."
      };
    }
    if (expectedRole === "student") {
      if (typeof profile.studentId !== "string" || !profile.studentId.trim()) {
        return {
          ok: false,
          message: "Student account is missing a valid studentId mapping. Contact the Transport Authority."
        };
      }
    }
    if (expectedRole === "driver") {
      if (
        typeof profile.driverId !== "string" ||
        !profile.driverId.trim() ||
        typeof profile.assignedBusId !== "string" ||
        !profile.assignedBusId.trim()
      ) {
        return {
          ok: false,
          message: "Driver account is missing driverId or assignedBusId mapping. Contact the Transport Authority."
        };
      }
    }

    return {
      ok: true,
      user: {
        uid: uid,
        email: email || "",
        role: profile.role,
        roleLabel: roleConfig.roleLabel,
        loginId: profile.loginId || email || uid,
        displayName: profile.displayName || profile.loginId || email || roleConfig.roleLabel,
        studentId: profile.studentId || "",
        driverId: profile.driverId || "",
        assignedBusId: profile.assignedBusId || "",
        isActive: profile.isActive !== false,
        authMode: "verified_cloud",
        offlineUnverified: false,
        loggedInAt: new Date().toISOString()
      }
    };
  }

  function authenticateWithFirebase(role, rawIdOrEmail, password) {
    const roleConfig = PORTAL_ROLES[role];
    if (!roleConfig) {
      return Promise.resolve({ ok: false, message: "Unknown portal role selected." });
    }

    const email = resolveLoginEmail(rawIdOrEmail);
    const rawPassword = String(password || "");
    if (!email || !rawPassword) {
      return Promise.resolve({
        ok: false,
        message: "Please enter both your Email/Login ID and Password."
      });
    }

    const fb = getFirebaseInstances();
    if (!fb) {
      return Promise.resolve({
        ok: false,
        message:
          "Firebase Authentication SDK is unavailable. Check your internet connection and js/firebase-config.js."
      });
    }

    return fb.auth
      .signInWithEmailAndPassword(email, rawPassword)
      .then(function (cred) {
        const fbUser = cred && cred.user ? cred.user : null;
        if (!fbUser || fbUser.isAnonymous) {
          return fb.auth.signOut().then(function () {
            return {
              ok: false,
              message: "Anonymous login is not permitted. Sign in with an Email/Password account."
            };
          });
        }
        return fb.db
          .collection("users")
          .doc(fbUser.uid)
          .get()
          .then(function (docSnap) {
            if (!docSnap.exists) {
              return fb.auth.signOut().then(function () {
                return {
                  ok: false,
                  message:
                    "No role profile (/users/" +
                    fbUser.uid +
                    ") exists for this account. Contact the Transport Authority."
                };
              });
            }
            const checked = validateProfileForRole(
              role,
              fbUser.uid,
              fbUser.email || email,
              docSnap.data()
            );
            if (!checked.ok) {
              return fb.auth.signOut().then(function () {
                return checked;
              });
            }
            return checked;
          });
      })
      .catch(function (err) {
        return { ok: false, message: formatFirebaseAuthError(err) };
      });
  }

  function saveAuthSession(user) {
    const serialized = JSON.stringify(user);
    try {
      sessionStorage.setItem(SESSION_STORAGE_KEY, serialized);
      sessionStorage.removeItem(LEGACY_SESSION_KEY);
    } catch (error) {
      console.warn("Unable to save auth session to sessionStorage:", error);
    }
    try {
      localStorage.setItem(SESSION_STORAGE_KEY, serialized);
      localStorage.removeItem(LEGACY_SESSION_KEY);
    } catch (error) {
      console.warn("Unable to save auth session to localStorage:", error);
    }
  }

  function getAuthSession() {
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

  function clearAuthSession() {
    try {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
      sessionStorage.removeItem(LEGACY_SESSION_KEY);
    } catch (error) {
      console.warn("Unable to clear auth session from sessionStorage:", error);
    }
    try {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      localStorage.removeItem(LEGACY_SESSION_KEY);
    } catch (error) {
      console.warn("Unable to clear auth session from localStorage:", error);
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
    const roleConfig = PORTAL_ROLES[role];
    if (!roleConfig) return;

    const form = document.getElementById("login-form");
    const loginIdInput = document.getElementById("login-id");
    const passwordInput = document.getElementById("password");
    const togglePasswordBtn = document.getElementById("toggle-password");
    const alertBox = document.getElementById("login-alert");
    const forgotBtn = document.getElementById("forgot-password-btn");

    function showAlert(message, type) {
      if (!alertBox) return;
      alertBox.textContent = message;
      alertBox.className =
        "form-alert is-visible " +
        (type === "info" ? "is-info" : type === "success" ? "is-success" : "is-error");
    }

    const params = new URLSearchParams(window.location.search);
    if (params.get("authRequired") === "1") {
      showAlert(
        "Please sign in with your verified " +
          roleConfig.roleLabel +
          " account to access the dashboard.",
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

    if (forgotBtn) {
      forgotBtn.addEventListener("click", function () {
        const email = resolveLoginEmail(loginIdInput ? loginIdInput.value : "");
        if (!email) {
          showAlert(
            "Enter your email address (or Login ID) above first, then click Forgot Password.",
            "info"
          );
          if (loginIdInput) loginIdInput.focus();
          return;
        }
        const fb = getFirebaseInstances();
        if (!fb) {
          showAlert(
            "Firebase Authentication SDK is unavailable. Check your connection to reset your password.",
            "error"
          );
          return;
        }
        fb.auth
          .sendPasswordResetEmail(email)
          .then(function () {
            showAlert(
              "Password reset email sent to " +
                email +
                ". Check your inbox and spam folder.",
              "success"
            );
          })
          .catch(function (err) {
            showAlert(formatFirebaseAuthError(err), "error");
          });
      });
    }

    if (form) {
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        const submitBtn = form.querySelector('button[type="submit"]');
        const originalBtnText = submitBtn ? submitBtn.textContent : "";
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = "Signing in...";
        }

        authenticateWithFirebase(
          role,
          loginIdInput ? loginIdInput.value : "",
          passwordInput ? passwordInput.value : ""
        ).then(function (result) {
          if (!result.ok) {
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.textContent = originalBtnText;
            }
            showAlert(result.message, "error");
            return;
          }

          saveAuthSession(result.user);
          window.location.href = roleConfig.dashboardPage;
        });
      });
    }

    bindComingSoonTriggers();
  }

  /* ------------------------------------------------------------------------
     9. SHARED DASHBOARD SHELL CONTROLLER
     ------------------------------------------------------------------------ */
  function initDashboardShell(options) {
    const expectedRole = options.expectedRole;
    const roleConfig = PORTAL_ROLES[expectedRole];
    if (!roleConfig) return null;

    function hasTabSessionProof(expectedUid) {
      try {
        const rawTab = sessionStorage.getItem(SESSION_STORAGE_KEY);
        if (!rawTab) return false;
        const parsed = JSON.parse(rawTab);
        return !!(parsed && parsed.uid && parsed.uid === expectedUid && parsed.role === expectedRole);
      } catch (e) {
        return false;
      }
    }

    const session = getAuthSession();
    if (!session || session.role !== expectedRole || !session.uid || session.isActive === false) {
      clearAuthSession();
      window.location.replace(roleConfig.loginPage + "?authRequired=1");
      return null;
    }

    function applySessionHeader(activeSession) {
      document.querySelectorAll("[data-user-name]").forEach(function (el) {
        el.textContent = activeSession.displayName;
      });

      document.querySelectorAll("[data-user-id]").forEach(function (el) {
        el.textContent = "ID: " + activeSession.loginId;
      });
    }

    applySessionHeader(session);

    function forceRedirectToLogin(reasonQuery) {
      if (
        window.SmartBusLiveTracker &&
        typeof window.SmartBusLiveTracker.stopGpsWatch === "function"
      ) {
        window.SmartBusLiveTracker.stopGpsWatch();
      }
      if (
        window.SmartBusFirebaseSync &&
        typeof window.SmartBusFirebaseSync.stopRealtimeSync === "function"
      ) {
        window.SmartBusFirebaseSync.stopRealtimeSync();
      }
      clearAuthSession();
      window.location.replace(roleConfig.loginPage + (reasonQuery || "?authRequired=1"));
    }

    // Verify real Firebase Auth session & /users/{uid} mapping on dashboard load
    const fb = getFirebaseInstances();
    if (fb && fb.auth && typeof fb.auth.onAuthStateChanged === "function") {
      let authGuardUnsub = null;
      authGuardUnsub = fb.auth.onAuthStateChanged(function (fbUser) {
        if (!fbUser || fbUser.isAnonymous || fbUser.uid !== session.uid) {
          if (typeof authGuardUnsub === "function") authGuardUnsub();
          forceRedirectToLogin();
          return;
        }

        fb.db
          .collection("users")
          .doc(fbUser.uid)
          .get()
          .then(function (docSnap) {
            if (!docSnap.exists) {
              fb.auth.signOut().finally(forceRedirectToLogin);
              return;
            }
            const checked = validateProfileForRole(
              expectedRole,
              fbUser.uid,
              fbUser.email || session.email,
              docSnap.data()
            );
            if (!checked.ok) {
              fb.auth.signOut().finally(forceRedirectToLogin);
              return;
            }
            saveAuthSession(checked.user);
            applySessionHeader(checked.user);
            if (
              window.SmartBusFirebaseSync &&
              typeof window.SmartBusFirebaseSync.startRealtimeSync === "function"
            ) {
              window.SmartBusFirebaseSync.startRealtimeSync(checked.user);
            }
          })
          .catch(function (err) {
            const isOffline =
              typeof navigator !== "undefined" && navigator.onLine === false;
            const emailMatches =
              !fbUser.email || !session.email || fbUser.email === session.email;
            if (isOffline && emailMatches && hasTabSessionProof(fbUser.uid)) {
              const cachedSession = Object.assign({}, session, {
                authMode: "offline_cached",
                offlineUnverified: false
              });
              saveAuthSession(cachedSession);
              if (
                window.SmartBusFirebaseSync &&
                typeof window.SmartBusFirebaseSync.startRealtimeSync === "function"
              ) {
                window.SmartBusFirebaseSync.startRealtimeSync(cachedSession);
              }
              return;
            }
            console.warn("Unable to verify /users/{uid} profile:", err);
            forceRedirectToLogin();
          });
      });
    } else {
      const isOffline =
        typeof navigator !== "undefined" && navigator.onLine === false;
      const hasFirebaseConfig =
        typeof window !== "undefined" &&
        window.SMARTBUS_FIREBASE_CONFIG &&
        window.SMARTBUS_FIREBASE_CONFIG.projectId;
      // On shared/cold offline open without Firebase SDK verification, block access to cached PII
      if (!isOffline || !hasTabSessionProof(session.uid)) {
        forceRedirectToLogin();
        return null;
      }
      const unverifiedSession = Object.assign({}, session, {
        authMode: hasFirebaseConfig ? "offline_unverified" : "local_demo",
        offlineUnverified: !!hasFirebaseConfig
      });
      saveAuthSession(unverifiedSession);
      if (
        window.SmartBusFirebaseSync &&
        typeof window.SmartBusFirebaseSync.startRealtimeSync === "function"
      ) {
        window.SmartBusFirebaseSync.startRealtimeSync(unverifiedSession);
      }
    }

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

    function performLogout() {
      if (
        window.SmartBusLiveTracker &&
        typeof window.SmartBusLiveTracker.stopGpsWatch === "function"
      ) {
        window.SmartBusLiveTracker.stopGpsWatch();
      }
      if (
        window.SmartBusFirebaseSync &&
        typeof window.SmartBusFirebaseSync.stopRealtimeSync === "function"
      ) {
        window.SmartBusFirebaseSync.stopRealtimeSync();
      }
      clearAuthSession();
      const fbInst = getFirebaseInstances();
      if (fbInst && fbInst.auth && typeof fbInst.auth.signOut === "function") {
        fbInst.auth
          .signOut()
          .catch(function () {})
          .finally(function () {
            window.location.href = "index.html";
          });
      } else {
        window.location.href = "index.html";
      }
    }

    document.querySelectorAll("[data-logout-btn]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const fbSync = window.SmartBusFirebaseSync;
        const active = getAuthSession() || session;
        let pendingCount = 0;
        if (fbSync) {
          if (typeof fbSync.getPendingCountForUid === "function") {
            pendingCount = fbSync.getPendingCountForUid(active.uid);
          } else if (typeof fbSync.getStatus === "function") {
            pendingCount = fbSync.getStatus().pendingCount || 0;
          }
        }
        if (pendingCount > 0) {
          showConfirm({
            title: "Pending Offline Changes",
            message:
              "You have " +
              pendingCount +
              " offline change(s) not yet synced to Firestore. Signing out keeps them isolated under your account until you sign back in—other users cannot send them. Continue logout?",
            confirmText: "Sign Out Anyway",
            isDanger: false,
            onConfirm: performLogout
          });
        } else {
          performLogout();
        }
      });
    });

    return session;
  }

  /* ------------------------------------------------------------------------
     10. PUBLIC EXPORTS & AUTO-INIT FOR WELCOME / LOGIN PAGES
     ------------------------------------------------------------------------ */
  window.SmartBusUI = {
    PORTAL_ROLES: PORTAL_ROLES,
    DEMO_USERS: PORTAL_ROLES,
    escapeHtml: escapeHtml,
    resolveLoginEmail: resolveLoginEmail,
    getAuthSession: getAuthSession,
    getDemoSession: getAuthSession,
    clearAuthSession: clearAuthSession,
    clearDemoSession: clearAuthSession,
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
