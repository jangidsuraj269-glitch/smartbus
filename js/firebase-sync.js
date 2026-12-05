/* ==========================================================================
   Smart Bus - Hardened Firebase Auth Session & Firestore Sync Bridge
   ==========================================================================
   Uses Firebase Web SDK v10 compat scripts (loaded via <script> tags).
   - No Anonymous Auth and no client-side /users/{uid} role writes.
   - UID-isolated cache (`smartbus_cache_<uid>`) & queue (`smartbus_pending_ops_<uid>`).
   - Role-scoped onSnapshot() listeners (students & attendance restricted by role).
   - Atomic runTransaction() for Student busAllocations confirmations.
   - Authority-only, server-verified, non-destructive starter seeding.
   ========================================================================== */

(function () {
  "use strict";

  const CACHE_KEY_PREFIX = "smartbus_cache_";
  const PENDING_KEY_PREFIX = "smartbus_pending_ops_";

  let appInstance = null;
  let authInstance = null;
  let dbInstance = null;
  let persistenceAttempted = false;

  let activeSession = null;
  let unsubscribers = [];
  let syncStarted = false;
  let initialSnapshotReady = false;
  let flushInFlight = false;
  let seedAttempted = false;

  const statusListeners = [];
  const gpsListeners = [];
  const collectionSnapshots = {
    buses: null,
    drivers: null,
    routes: null,
    students: null,
    driverDirectStudents: null,
    driverReallocStudents: null,
    attendance: null,
    busAllocations: null,
    trips: null,
    gpsLocations: null,
    emergencies: null,
    notifications: null,
    appSettings: null
  };

  let syncStatus = {
    state: "local_only", // local_only | connecting | synced | offline_pending | error
    label: "Local Storage Only",
    detail: "Firebase SDK or config not loaded.",
    pendingCount: 0,
    failedCount: 0,
    lastSyncedAt: null,
    lastError: "",
    uid: null,
    role: null
  };

  /* ---------------- Safe Storage & UID-Isolated Helpers ---------------- */
  function getVerifiedSession() {
    if (activeSession && activeSession.uid && activeSession.role) {
      return activeSession;
    }
    if (
      typeof window !== "undefined" &&
      window.SmartBusUI &&
      typeof window.SmartBusUI.getAuthSession === "function"
    ) {
      const s = window.SmartBusUI.getAuthSession();
      if (s && s.uid && s.role) return s;
    }
    return null;
  }

  function getActiveUid(explicitUid) {
    if (explicitUid) return String(explicitUid);
    if (authInstance && authInstance.currentUser && !authInstance.currentUser.isAnonymous) {
      return authInstance.currentUser.uid;
    }
    const s = getVerifiedSession();
    return s && s.uid ? String(s.uid) : null;
  }

  function getCacheStorageKey(uid) {
    return uid ? CACHE_KEY_PREFIX + uid : null;
  }

  function getPendingStorageKey(uid) {
    return uid ? PENDING_KEY_PREFIX + uid : null;
  }

  function readUidCache(uid) {
    const key = getCacheStorageKey(uid);
    if (!key) return null;
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (err) {
      return null;
    }
  }

  function writeUidCache(uid, data) {
    const key = getCacheStorageKey(uid);
    if (!key || !data || typeof data !== "object") return;
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch (err) {
      console.warn("Unable to write UID-isolated cache:", err);
    }
  }

  function readPendingQueue(uid) {
    const resolvedUid = getActiveUid(uid);
    const key = getPendingStorageKey(resolvedUid);
    if (!key) return {};
    try {
      const raw = localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (err) {
      return {};
    }
  }

  function writePendingQueue(uid, queueMap) {
    const resolvedUid = getActiveUid(uid);
    const key = getPendingStorageKey(resolvedUid);
    if (!key) return;
    try {
      localStorage.setItem(key, JSON.stringify(queueMap || {}));
    } catch (err) {
      console.warn("Unable to save UID-isolated pending queue:", err);
    }
  }

  function getQueueCounts(uid) {
    const queue = readPendingQueue(uid);
    let pending = 0;
    let failed = 0;
    Object.keys(queue).forEach(function (k) {
      const item = queue[k];
      if (!item) return;
      if (item.status === "failed_permanent") failed += 1;
      else pending += 1;
    });
    return { pending: pending, failed: failed };
  }

  function getPendingCountForUid(uid) {
    return getQueueCounts(uid).pending;
  }

  function getFailedOpsForUid(uid) {
    const queue = readPendingQueue(uid);
    return Object.keys(queue)
      .map(function (k) {
        return queue[k];
      })
      .filter(function (item) {
        return item && item.status === "failed_permanent";
      });
  }

  function enqueuePendingOps(session, ops) {
    if (!session || !session.uid || !session.role || !Array.isArray(ops) || ops.length === 0) {
      return;
    }
    const uid = session.uid;
    const actorId = session.studentId || session.driverId || session.loginId || uid;
    const queue = readPendingQueue(uid);

    ops.forEach(function (op) {
      if (!op || !op.collection || !op.docId) return;
      const opType = op.opType || (op.type === "delete" ? "doc_delete" : "doc_set");
      const key =
        opType === "tx_bus_allocation_confirm"
          ? "tx_busAlloc/" + op.docId
          : op.collection + "/" + op.docId;
      queue[key] = {
        key: key,
        uid: uid,
        role: session.role,
        actorId: actorId,
        opType: opType,
        collection: op.collection,
        docId: String(op.docId),
        data: op.data || null,
        status: "pending",
        retryCount: 0,
        lastError: "",
        queuedAt: Date.now()
      };
    });

    writePendingQueue(uid, queue);
    const counts = getQueueCounts(uid);
    updateSyncStatus({
      pendingCount: counts.pending,
      failedCount: counts.failed,
      state: isNavigatorOffline() ? "offline_pending" : syncStatus.state
    });
  }

  function removePendingKeys(uid, keys) {
    if (!uid || !Array.isArray(keys) || keys.length === 0) return;
    const queue = readPendingQueue(uid);
    keys.forEach(function (k) {
      delete queue[k];
    });
    writePendingQueue(uid, queue);
  }

  function markPendingKeysPermanentFailed(uid, keys, errorMsg) {
    if (!uid || !Array.isArray(keys) || keys.length === 0) return;
    const queue = readPendingQueue(uid);
    keys.forEach(function (k) {
      if (queue[k]) {
        queue[k].status = "failed_permanent";
        queue[k].lastError = errorMsg || "Operation rejected by Firestore rules.";
        queue[k].retryCount = (queue[k].retryCount || 0) + 1;
      }
    });
    writePendingQueue(uid, queue);
  }

  function discardFailedOps(uid) {
    const resolvedUid = getActiveUid(uid);
    if (!resolvedUid) return 0;
    const queue = readPendingQueue(resolvedUid);
    let removed = 0;
    Object.keys(queue).forEach(function (k) {
      if (queue[k] && queue[k].status === "failed_permanent") {
        delete queue[k];
        removed += 1;
      }
    });
    writePendingQueue(resolvedUid, queue);
    const counts = getQueueCounts(resolvedUid);
    updateSyncStatus({
      pendingCount: counts.pending,
      failedCount: counts.failed,
      lastError: "",
      state:
        counts.failed > 0
          ? "error"
          : isNavigatorOffline()
          ? "offline_pending"
          : syncStarted
          ? "synced"
          : syncStatus.state
    });
    return removed;
  }

  function hasPendingForCollection(colName, uid) {
    const queue = readPendingQueue(uid);
    return Object.keys(queue).some(function (k) {
      const item = queue[k];
      if (!item || item.status === "failed_permanent") return false;
      return item.collection === colName;
    });
  }

  /* ---------------- Status Reporting ---------------- */
  function isNavigatorOffline() {
    return typeof navigator !== "undefined" && navigator.onLine === false;
  }

  function hasConfigObject() {
    return (
      typeof window !== "undefined" &&
      !!window.SMARTBUS_FIREBASE_CONFIG &&
      typeof window.SMARTBUS_FIREBASE_CONFIG === "object" &&
      !!window.SMARTBUS_FIREBASE_CONFIG.projectId
    );
  }

  function isConfigured() {
    return (
      hasConfigObject() &&
      typeof window.firebase !== "undefined" &&
      typeof window.firebase.firestore === "function"
    );
  }

  function formatStatusLabel(state, pendingCount, failedCount) {
    if (!hasConfigObject()) return "Local Only (No Firebase)";
    if (activeSession && activeSession.offlineUnverified) {
      return "Offline (Unverified • Read-Only)";
    }
    if (isNavigatorOffline()) {
      return pendingCount > 0
        ? "Offline • Pending Sync (" + pendingCount + ")"
        : "Offline Mode (Cached)";
    }
    if (!isConfigured()) {
      return pendingCount > 0
        ? "Cloud Unreachable • " + pendingCount + " Pending"
        : "Firebase SDK Unavailable";
    }
    if (failedCount > 0 || state === "error") {
      if (failedCount > 0) {
        return "Sync Error (" + failedCount + " Failed)";
      }
      return pendingCount > 0
        ? "Sync Error • " + pendingCount + " Pending"
        : "Cloud Sync Error";
    }
    if (pendingCount > 0 || state === "offline_pending") {
      return "Syncing (" + pendingCount + " Pending)...";
    }
    if (state === "synced") {
      return "Cloud Synced";
    }
    if (state === "connecting") {
      return "Connecting to Cloud...";
    }
    return "Local Storage Only";
  }

  function updateSyncStatus(partial) {
    const uid = (partial && partial.uid) || getActiveUid();
    const counts = uid ? getQueueCounts(uid) : { pending: 0, failed: 0 };
    const pendingCount =
      partial && typeof partial.pendingCount === "number"
        ? partial.pendingCount
        : counts.pending;
    const failedCount =
      partial && typeof partial.failedCount === "number"
        ? partial.failedCount
        : counts.failed;

    const requestedState = (partial && partial.state) || syncStatus.state;
    const nextState =
      isNavigatorOffline() && hasConfigObject()
        ? "offline_pending"
        : failedCount > 0
        ? "error"
        : requestedState;
    const nextErr =
      partial && partial.lastError !== undefined
        ? partial.lastError
        : syncStatus.lastError;

    syncStatus = Object.assign({}, syncStatus, partial || {}, {
      uid: uid || null,
      role: (activeSession && activeSession.role) || syncStatus.role,
      pendingCount: pendingCount,
      failedCount: failedCount,
      state: nextState,
      lastError: nextErr
    });
    syncStatus.label = formatStatusLabel(
      syncStatus.state,
      syncStatus.pendingCount,
      syncStatus.failedCount
    );

    renderSyncPillInDom();
    statusListeners.forEach(function (fn) {
      try {
        fn(Object.assign({}, syncStatus));
      } catch (err) {
        console.warn("Sync status listener error:", err);
      }
    });
  }

  function onStatusChange(callback) {
    if (typeof callback !== "function") return function () {};
    statusListeners.push(callback);
    callback(Object.assign({}, syncStatus));
    return function () {
      const idx = statusListeners.indexOf(callback);
      if (idx !== -1) statusListeners.splice(idx, 1);
    };
  }

  function openSyncDetailsModal() {
    const UI = window.SmartBusUI;
    if (!UI || typeof UI.openModal !== "function") return;
    const uid = getActiveUid();
    const failedOps = getFailedOpsForUid(uid);
    const pendingCount = getPendingCountForUid(uid);
    const esc = UI.escapeHtml;

    const failedHtml =
      failedOps.length > 0
        ? '<div class="panel-section"><h3 class="panel-section-title">Permanently Rejected Operations (' +
          failedOps.length +
          ')</h3><ul class="route-stops-list">' +
          failedOps
            .map(function (op) {
              return (
                '<li class="route-stop-item"><div><strong>' +
                esc(op.key) +
                '</strong><br><small>' +
                esc(op.lastError || "Rejected by Firestore rules") +
                "</small></div></li>"
              );
            })
            .join("") +
          '</ul><button type="button" id="btn-discard-failed-ops" class="btn btn-danger btn-sm">Discard Rejected Local Edits</button></div>'
        : "";

    UI.openModal({
      title: "Cloud Synchronization Status",
      badge: syncStatus.label,
      bodyHtml:
        '<div class="detail-grid">' +
        '  <div class="detail-item"><div class="detail-label">Account UID</div><div class="detail-value">' +
        esc(uid || "Not signed in") +
        "</div></div>" +
        '  <div class="detail-item"><div class="detail-label">Role</div><div class="detail-value">' +
        esc((activeSession && activeSession.role) || "--") +
        "</div></div>" +
        '  <div class="detail-item"><div class="detail-label">Pending Queue</div><div class="detail-value">' +
        esc(pendingCount) +
        " item(s)</div></div>" +
        '  <div class="detail-item"><div class="detail-label">Last Synced</div><div class="detail-value">' +
        esc(syncStatus.lastSyncedAt || "Not yet synced") +
        "</div></div>" +
        "</div>" +
        (syncStatus.lastError
          ? '<div class="form-alert is-visible is-error" style="margin-top:0.8rem;">' +
            esc(syncStatus.lastError) +
            "</div>"
          : "") +
        failedHtml,
      onReady: function (bodyEl) {
        const btn = bodyEl.querySelector("#btn-discard-failed-ops");
        if (btn) {
          btn.addEventListener("click", function () {
            discardFailedOps(uid);
            UI.closeModal();
            UI.showToast("Discarded rejected offline edit(s).", "info");
          });
        }
      }
    });
  }

  function renderSyncPillInDom() {
    const actionsEl = document.querySelector(".topbar-actions");
    if (!actionsEl) return;
    let pill = document.getElementById("cloud-sync-pill");
    if (!pill) {
      pill = document.createElement("button");
      pill.type = "button";
      pill.id = "cloud-sync-pill";
      pill.className = "sync-pill";
      pill.addEventListener("click", openSyncDetailsModal);
      actionsEl.insertBefore(pill, actionsEl.firstChild);
    }

    pill.textContent = syncStatus.label;
    pill.title =
      syncStatus.lastError ||
      syncStatus.detail ||
      (syncStatus.lastSyncedAt
        ? "Last synced: " + syncStatus.lastSyncedAt
        : "Firebase sync status");

    pill.classList.remove("is-synced", "is-pending", "is-error", "is-local");
    if (!hasConfigObject()) {
      pill.classList.add("is-local");
    } else if (syncStatus.state === "error" || syncStatus.failedCount > 0) {
      pill.classList.add("is-error");
    } else if (
      isNavigatorOffline() ||
      !isConfigured() ||
      syncStatus.pendingCount > 0 ||
      syncStatus.state === "offline_pending" ||
      syncStatus.state === "connecting"
    ) {
      pill.classList.add("is-pending");
    } else if (syncStatus.state === "synced") {
      pill.classList.add("is-synced");
    } else {
      pill.classList.add("is-local");
    }
  }

  /* ---------------- Firebase SDK Initialization (No Anonymous Auth) ---------------- */
  function ensureInitialized() {
    if (!isConfigured()) return null;
    if (!appInstance) {
      try {
        if (!window.firebase.apps || window.firebase.apps.length === 0) {
          appInstance = window.firebase.initializeApp(window.SMARTBUS_FIREBASE_CONFIG);
        } else {
          appInstance = window.firebase.app();
        }
        dbInstance = window.firebase.firestore();
        if (typeof window.firebase.auth === "function") {
          authInstance = window.firebase.auth();
        }
        if (
          !persistenceAttempted &&
          dbInstance &&
          typeof dbInstance.enablePersistence === "function"
        ) {
          persistenceAttempted = true;
          dbInstance
            .enablePersistence({ synchronizeTabs: true })
            .catch(function (err) {
              if (
                err &&
                err.code !== "failed-precondition" &&
                err.code !== "unimplemented"
              ) {
                console.warn("Firestore persistence note:", err.code || err.message);
              }
            });
        }
      } catch (err) {
        updateSyncStatus({
          state: "error",
          lastError: "Firebase init failed: " + (err.message || String(err)),
          detail: "Check js/firebase-config.js and Firebase script tags."
        });
        return null;
      }
    }
    return {
      app: appInstance,
      db: dbInstance,
      auth: authInstance
    };
  }

  function getVerifiedFirebaseAuthUser(session) {
    const fb = ensureInitialized();
    if (!fb || !fb.auth) return null;
    const cur = fb.auth.currentUser;
    if (!cur || cur.isAnonymous) return null;
    if (session && session.uid && cur.uid !== session.uid) return null;
    return cur;
  }

  function isPermanentFirestoreError(err) {
    const code = err && err.code ? err.code : "";
    return (
      code === "permission-denied" ||
      code === "invalid-argument" ||
      code === "failed-precondition" ||
      code === "unauthenticated"
    );
  }

  function classifyFirestoreError(err) {
    if (!err) return "Firestore sync error.";
    const code = err.code || "";
    if (code === "permission-denied") {
      return "Firestore permission denied for this role/action.";
    }
    if (code === "failed-precondition") {
      return err.message || "Operation failed server constraint (e.g. bus capacity limit).";
    }
    if (code === "unauthenticated") {
      return "Firebase Authentication session missing or expired.";
    }
    if (code === "unavailable" || isNavigatorOffline()) {
      return "Offline: Firestore unreachable; changes queued for your account.";
    }
    return err.message || String(err);
  }

  /* ---------------- Atomic Bus Allocation Transaction ---------------- */
  function runBusAllocationConfirmTransaction(db, session, txOp) {
    const payload = txOp && txOp.data ? txOp.data : null;
    if (!payload || !payload.busId || !payload.studentId) {
      return Promise.reject({
        code: "invalid-argument",
        message: "Missing busId or studentId for allocation transaction."
      });
    }
    if (session.role !== "student" || payload.studentId !== session.studentId) {
      return Promise.reject({
        code: "permission-denied",
        message: "Student confirmation transaction may only modify your own studentId."
      });
    }

    const allocRef = db.collection("busAllocations").doc(String(payload.busId));
    return db.runTransaction(function (tx) {
      return tx.get(allocRef).then(function (allocSnap) {
        if (!allocSnap.exists) {
          throw {
            code: "failed-precondition",
            message:
              "Bus allocation record (" +
              payload.busId +
              ") has not been initialized by the Authority yet."
          };
        }
        const curr = allocSnap.data() || {};
        const totalSeats = Number(curr.totalSeats) || 0;
        const prevIds = Array.isArray(curr.confirmedStudentIds)
          ? curr.confirmedStudentIds
          : [];
        const nextIds = prevIds.filter(function (id) {
          return id !== payload.studentId;
        });
        if (payload.choice === "YES") {
          nextIds.push(payload.studentId);
        }
        const confirmedCount = nextIds.length;
        const vacantSeats = totalSeats - confirmedCount;
        if (confirmedCount > totalSeats || vacantSeats < 0) {
          throw {
            code: "failed-precondition",
            message:
              "Bus " +
              payload.busId +
              " has reached capacity (" +
              totalSeats +
              " seats). Cannot confirm additional rider."
          };
        }

        const updates = {
          confirmedCount: confirmedCount,
          vacantSeats: vacantSeats,
          confirmedStudentIds: nextIds,
          updatedAt: Date.now()
        };
        tx.update(allocRef, updates);
        return Object.assign({}, curr, updates, { id: allocSnap.id || payload.busId });
      });
    });
  }

  /* ---------------- Operation Execution & Isolated Retry Queue ---------------- */
  function executeOpsForVerifiedUser(session, ops) {
    if (!session || !session.uid || !session.role || !Array.isArray(ops) || ops.length === 0) {
      return Promise.resolve(false);
    }

    const uid = session.uid;
    if (!hasConfigObject()) return Promise.resolve(false);

    const fb = ensureInitialized();
    const verifiedUser = getVerifiedFirebaseAuthUser(session);
    if (isNavigatorOffline() || !fb || !fb.db || !verifiedUser) {
      enqueuePendingOps(session, ops);
      updateSyncStatus({
        uid: uid,
        state: isNavigatorOffline() ? "offline_pending" : "error",
        lastError: isNavigatorOffline()
          ? "Offline: changes saved locally and queued for UID " + uid + "."
          : "Firebase Authentication unavailable; changes queued locally."
      });
      return Promise.resolve(false);
    }

    // Double-check every operation matches active UID & role (never cross-contaminate)
    const docOps = [];
    const txOps = [];
    ops.forEach(function (op) {
      if (!op || !op.collection || !op.docId) return;
      if (op.uid && op.uid !== uid) return;
      if (op.role && op.role !== session.role) return;
      const opType = op.opType || (op.type === "delete" ? "doc_delete" : "doc_set");
      if (opType === "tx_bus_allocation_confirm") {
        txOps.push(op);
      } else {
        docOps.push(
          Object.assign({}, op, {
            opType: opType,
            key: op.key || op.collection + "/" + op.docId
          })
        );
      }
    });

    const promises = [];

    for (let i = 0; i < docOps.length; i += 400) {
      const chunk = docOps.slice(i, i + 400);
      const batch = fb.db.batch();
      const chunkKeys = [];

      chunk.forEach(function (op) {
        const ref = fb.db.collection(op.collection).doc(String(op.docId));
        if (op.opType === "doc_delete") {
          batch.delete(ref);
        } else if (op.opType === "doc_update") {
          batch.update(ref, op.data);
        } else {
          batch.set(ref, op.data, { merge: false });
        }
        chunkKeys.push(op.key);
      });

      promises.push(
        batch
          .commit()
          .then(function () {
            removePendingKeys(uid, chunkKeys);
            return { ok: true };
          })
          .catch(function (err) {
            const msg = classifyFirestoreError(err);
            enqueuePendingOps(session, chunk);
            if (isPermanentFirestoreError(err)) {
              markPendingKeysPermanentFailed(uid, chunkKeys, msg);
            }
            return { ok: false, error: msg, permanent: isPermanentFirestoreError(err) };
          })
      );
    }

    txOps.forEach(function (txOp) {
      const key = txOp.key || "tx_busAlloc/" + txOp.docId;
      promises.push(
        runBusAllocationConfirmTransaction(fb.db, session, txOp)
          .then(function (updatedAlloc) {
            removePendingKeys(uid, [key]);
            if (Array.isArray(collectionSnapshots.busAllocations)) {
              const idx = collectionSnapshots.busAllocations.findIndex(function (a) {
                return a.id === updatedAlloc.id || a.busId === updatedAlloc.busId;
              });
              if (idx !== -1) collectionSnapshots.busAllocations[idx] = updatedAlloc;
              else collectionSnapshots.busAllocations.push(updatedAlloc);
            }
            return { ok: true };
          })
          .catch(function (err) {
            const msg = classifyFirestoreError(err);
            enqueuePendingOps(session, [txOp]);
            if (isPermanentFirestoreError(err)) {
              markPendingKeysPermanentFailed(uid, [key], msg);
            }
            return { ok: false, error: msg, permanent: isPermanentFirestoreError(err) };
          })
      );
    });

    return Promise.all(promises).then(function (results) {
      const counts = getQueueCounts(uid);
      const failure = results.find(function (r) {
        return !r.ok;
      });
      if (failure) {
        updateSyncStatus({
          uid: uid,
          state: isNavigatorOffline() ? "offline_pending" : "error",
          pendingCount: counts.pending,
          failedCount: counts.failed,
          lastError: failure.error,
          detail: failure.error
        });
        return false;
      }

      updateSyncStatus({
        uid: uid,
        state:
          counts.failed > 0
            ? "error"
            : counts.pending > 0
            ? "offline_pending"
            : "synced",
        pendingCount: counts.pending,
        failedCount: counts.failed,
        lastSyncedAt: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit"
        }),
        lastError: counts.failed > 0 ? syncStatus.lastError : "",
        detail: "Real-time cloud sync active."
      });
      return true;
    });
  }

  function isInitialSnapshotReadyForSession(session) {
    const s = session || getVerifiedSession();
    if (!s || !s.role) return false;
    if (s.role === "authority") {
      return !!(
        collectionSnapshots.buses !== null &&
        collectionSnapshots.drivers !== null &&
        collectionSnapshots.routes !== null &&
        collectionSnapshots.students !== null &&
        collectionSnapshots.busAllocations !== null &&
        collectionSnapshots.appSettings !== null
      );
    }
    return !!initialSnapshotReady;
  }

  function hasHydratedCloudCache(uid) {
    const cached = readUidCache(uid);
    return !!(cached && cached._cloudHydrated === true);
  }

  function canAuthoritySave(options) {
    const s = getVerifiedSession();
    if (!s || s.role !== "authority") return false;
    if (s.offlineUnverified || s.isActive === false) return false;
    if (isInitialSnapshotReadyForSession(s)) return true;
    // Allow single-record offline edits ONLY if UID cache was previously hydrated from real Firestore
    if (isNavigatorOffline() && !(options && options.fullSync) && hasHydratedCloudCache(s.uid)) {
      return true;
    }
    return false;
  }

  function onGpsLocationsChange(callback) {
    if (typeof callback !== "function") return function () {};
    gpsListeners.push(callback);
    if (collectionSnapshots.gpsLocations !== null) {
      callback(Object.assign({}, collectionSnapshots.gpsLocations), "firebase");
    }
    return function () {
      const idx = gpsListeners.indexOf(callback);
      if (idx !== -1) gpsListeners.splice(idx, 1);
    };
  }

  function notifyGpsListeners(gpsMap, source) {
    gpsListeners.forEach(function (fn) {
      try {
        fn(Object.assign({}, gpsMap || {}), source || "firebase");
      } catch (err) {
        console.warn("GPS listener error:", err);
      }
    });
  }

  function flushPendingQueue() {
    const session = getVerifiedSession();
    if (!session || !session.uid || session.isActive === false || session.offlineUnverified) {
      return Promise.resolve(false);
    }
    if (flushInFlight || !isConfigured() || isNavigatorOffline()) {
      return Promise.resolve(false);
    }
    const verifiedUser = getVerifiedFirebaseAuthUser(session);
    if (!verifiedUser || verifiedUser.uid !== session.uid) {
      return Promise.resolve(false);
    }

    const uid = session.uid;
    const queue = readPendingQueue(uid);
    const pendingOps = Object.keys(queue)
      .map(function (k) {
        return queue[k];
      })
      .filter(function (item) {
        return (
          item &&
          item.status !== "failed_permanent" &&
          item.uid === uid &&
          item.role === session.role
        );
      });

    if (pendingOps.length === 0) {
      const counts = getQueueCounts(uid);
      if (syncStarted) {
        updateSyncStatus({
          uid: uid,
          state: counts.failed > 0 ? "error" : "synced",
          pendingCount: counts.pending,
          failedCount: counts.failed,
          detail: counts.failed > 0 ? syncStatus.lastError : "Real-time cloud sync active."
        });
      }
      return Promise.resolve(true);
    }

    flushInFlight = true;
    return executeOpsForVerifiedUser(session, pendingOps).finally(function () {
      flushInFlight = false;
    });
  }

  /* ---------------- Entity Record & Diff Helpers ---------------- */
  function buildAttendanceRecord(student, overrideBusId) {
    if (!student || !student.confirmation || !student.confirmation.date) return null;
    const store = window.SmartBusStore;
    const effBus =
      overrideBusId ||
      (store && typeof store.getEffectiveBusIdForStudent === "function"
        ? store.getEffectiveBusIdForStudent(student)
        : student.busId || "");
    const docId = student.confirmation.date + "_" + student.id;
    return {
      id: docId,
      date: student.confirmation.date,
      studentId: student.id,
      loginId: student.loginId || "",
      studentName: student.name || "",
      busId: effBus,
      permanentBusId: student.busId || "",
      status: student.confirmation.status || "PENDING",
      pickedUp: !!student.confirmation.pickedUp,
      updatedAt: Date.now()
    };
  }

  function buildBusAllocations(data) {
    const buses = Array.isArray(data.buses) ? data.buses : [];
    const drivers = Array.isArray(data.drivers) ? data.drivers : [];
    const routes = Array.isArray(data.routes) ? data.routes : [];
    const students = Array.isArray(data.students) ? data.students : [];
    const emergencies = Array.isArray(data.emergencies) ? data.emergencies : [];
    const store = window.SmartBusStore;
    const today = store ? store.getTodayKey() : "";

    return buses.map(function (bus) {
      const driver = drivers.find(function (d) {
        return d.id === bus.driverId || d.assignedBusId === bus.id;
      });
      const route = routes.find(function (r) {
        return r.id === bus.routeId;
      });
      const assignedStudents = students.filter(function (st) {
        const eff =
          st.temporaryReallocation && st.temporaryReallocation.replacementBusId
            ? st.temporaryReallocation.replacementBusId
            : st.busId;
        return eff === bus.id;
      });
      const confirmedIds = assignedStudents
        .filter(function (st) {
          return (
            st.confirmation &&
            st.confirmation.date === today &&
            st.confirmation.status === "YES"
          );
        })
        .map(function (st) {
          return st.id;
        });
      const tempStudentIds = assignedStudents
        .filter(function (st) {
          return (
            st.temporaryReallocation &&
            st.temporaryReallocation.replacementBusId === bus.id
          );
        })
        .map(function (st) {
          return st.id;
        });
      const activeEmgIds = emergencies
        .filter(function (emg) {
          if (emg.status === "Resolved") return false;
          if (emg.busId === bus.id) return true;
          return (emg.assignedBuses || []).some(function (ab) {
            return ab.busId === bus.id;
          });
        })
        .map(function (emg) {
          return emg.id;
        });

      const totalSeats = Number(bus.totalSeats) || 0;
      const confirmedCount = confirmedIds.length;
      return {
        id: bus.id,
        busId: bus.id,
        driverId: driver ? driver.id : bus.driverId || "",
        driverName: driver ? driver.name : "",
        routeId: route ? route.id : bus.routeId || "",
        routeName: route ? route.name : "",
        busStatus: bus.status || "Active",
        totalSeats: totalSeats,
        confirmedCount: confirmedCount,
        vacantSeats: Math.max(0, totalSeats - confirmedCount),
        assignedStudentIds: assignedStudents.map(function (st) {
          return st.id;
        }),
        confirmedStudentIds: confirmedIds,
        reassignedStudentIds: tempStudentIds,
        activeEmergencyIds: activeEmgIds,
        updatedAt: Date.now()
      };
    });
  }

  function diffEntityArray(collectionName, prevArr, nextArr, getId, options) {
    const opts = options || {};
    const allowDeletes = !!opts.allowDeletes;
    const forceAll = !!opts.forceAll;
    const ops = [];
    const prevMap = {};
    const nextMap = {};

    (prevArr || []).forEach(function (item) {
      const id = getId(item);
      if (id) prevMap[id] = item;
    });
    (nextArr || []).forEach(function (item) {
      const id = getId(item);
      if (id) nextMap[id] = item;
    });

    Object.keys(nextMap).forEach(function (id) {
      const nextItem = nextMap[id];
      const prevItem = prevMap[id];
      if (forceAll || !prevItem || JSON.stringify(prevItem) !== JSON.stringify(nextItem)) {
        ops.push({
          opType: "doc_set",
          collection: collectionName,
          docId: id,
          data: nextItem
        });
      }
    });

    if (allowDeletes) {
      Object.keys(prevMap).forEach(function (id) {
        if (!nextMap[id]) {
          ops.push({
            opType: "doc_delete",
            collection: collectionName,
            docId: id
          });
        }
      });
    }

    return ops;
  }

  /* ---------------- Role-Enforced Data Diffing ---------------- */
  function buildStudentRoleOps(session, prevData, nextData) {
    const ops = [];
    const myStudentId = session.studentId;
    if (!myStudentId) return ops;

    const prevSt = ((prevData && prevData.students) || []).find(function (s) {
      return s.id === myStudentId;
    });
    const nextSt = (nextData.students || []).find(function (s) {
      return s.id === myStudentId;
    });
    if (!nextSt || !nextSt.confirmation) return ops;

    const prevConfJson = prevSt ? JSON.stringify(prevSt.confirmation || null) : null;
    const nextConfJson = JSON.stringify(nextSt.confirmation);
    if (prevConfJson === nextConfJson) return ops;

    ops.push({
      opType: "doc_update",
      collection: "students",
      docId: myStudentId,
      data: {
        confirmation: nextSt.confirmation
      }
    });

    const attRec = buildAttendanceRecord(nextSt);
    if (attRec) {
      ops.push({
        opType: "doc_set",
        collection: "attendance",
        docId: attRec.id,
        data: attRec
      });
    }

    const prevStatus =
      prevSt && prevSt.confirmation && prevSt.confirmation.date === nextSt.confirmation.date
        ? prevSt.confirmation.status
        : "PENDING";
    const nextStatus = nextSt.confirmation.status;
    if (prevStatus !== nextStatus && attRec && attRec.busId) {
      ops.push({
        opType: "tx_bus_allocation_confirm",
        collection: "busAllocations",
        docId: attRec.busId,
        data: {
          busId: attRec.busId,
          studentId: myStudentId,
          choice: nextStatus
        }
      });
    }

    return ops;
  }

  function buildDriverRoleOps(session, prevData, nextData) {
    const ops = [];
    const myBusId = session.assignedBusId;
    const myDriverId = session.driverId;
    if (!myBusId || !myDriverId) return ops;

    // 1. Operational bus status/scheduleStatus only on assigned bus
    const prevBus = ((prevData && prevData.buses) || []).find(function (b) {
      return b.id === myBusId;
    });
    const nextBus = (nextData.buses || []).find(function (b) {
      return b.id === myBusId;
    });
    if (
      nextBus &&
      (!prevBus ||
        prevBus.status !== nextBus.status ||
        prevBus.scheduleStatus !== nextBus.scheduleStatus)
    ) {
      ops.push({
        opType: "doc_update",
        collection: "buses",
        docId: myBusId,
        data: {
          status: nextBus.status,
          scheduleStatus: nextBus.scheduleStatus || "On Time"
        }
      });
    }

    // 2. Trips for assigned bus only
    const prevTrip = prevData && prevData.trips ? prevData.trips[myBusId] : null;
    const nextTrip = nextData.trips ? nextData.trips[myBusId] : null;
    if (nextTrip && (!prevTrip || JSON.stringify(prevTrip) !== JSON.stringify(nextTrip))) {
      ops.push({
        opType: "doc_set",
        collection: "trips",
        docId: myBusId,
        data: Object.assign({ busId: myBusId }, nextTrip)
      });
    }

    // 3. Boarding pickedUp toggle only for confirmed YES students assigned/reassigned to myBusId
    const prevStudentsById = {};
    ((prevData && prevData.students) || []).forEach(function (st) {
      prevStudentsById[st.id] = st;
    });
    (nextData.students || []).forEach(function (st) {
      const effBus =
        st.temporaryReallocation && st.temporaryReallocation.replacementBusId
          ? st.temporaryReallocation.replacementBusId
          : st.busId;
      if (effBus !== myBusId) return;
      const prevSt = prevStudentsById[st.id];
      if (!prevSt || !st.confirmation || st.confirmation.status !== "YES") return;
      if (JSON.stringify(prevSt.confirmation) !== JSON.stringify(st.confirmation)) {
        ops.push({
          opType: "doc_update",
          collection: "students",
          docId: st.id,
          data: {
            confirmation: st.confirmation
          }
        });
        ops.push({
          opType: "doc_update",
          collection: "attendance",
          docId: st.confirmation.date + "_" + st.id,
          data: {
            pickedUp: !!st.confirmation.pickedUp,
            updatedAt: Date.now()
          }
        });
      }
    });

    // 4. Newly created Pending emergency reports for assigned bus only (never updates/deletes)
    const prevEmgMap = {};
    ((prevData && prevData.emergencies) || []).forEach(function (e) {
      prevEmgMap[e.id] = e;
    });
    (nextData.emergencies || []).forEach(function (emg) {
      if (
        !prevEmgMap[emg.id] &&
        emg.busId === myBusId &&
        emg.status === "Pending"
      ) {
        ops.push({
          opType: "doc_set",
          collection: "emergencies",
          docId: emg.id,
          data: Object.assign({}, emg, {
            driverId: myDriverId,
            assignedBuses: [],
            rejectedBusIds: []
          })
        });
      }
    });

    // 5. Newly created emergency notifications targeted strictly to authority
    const prevNotifMap = {};
    ((prevData && prevData.notifications) || []).forEach(function (n) {
      prevNotifMap[n.id] = n;
    });
    (nextData.notifications || []).forEach(function (n) {
      if (
        !prevNotifMap[n.id] &&
        n.targetRole === "authority" &&
        n.category === "emergency"
      ) {
        ops.push({
          opType: "doc_set",
          collection: "notifications",
          docId: n.id,
          data: n
        });
      }
    });

    return ops;
  }

  function buildAuthorityRoleOps(prevData, nextData, options) {
    const ops = [];
    const fullSync = !!(options && options.fullSync);
    // Avoid accidental bulk deletes or overwrites if initial server snapshots haven't settled yet
    const ready = isInitialSnapshotReadyForSession({ role: "authority" });
    const allowDeletes = ready && !fullSync;

    ops.push.apply(
      ops,
      diffEntityArray("buses", prevData && prevData.buses, nextData.buses, function (x) {
        return x.id;
      }, { forceAll: fullSync, allowDeletes: allowDeletes })
    );
    ops.push.apply(
      ops,
      diffEntityArray("drivers", prevData && prevData.drivers, nextData.drivers, function (x) {
        return x.id;
      }, { forceAll: fullSync, allowDeletes: allowDeletes })
    );
    ops.push.apply(
      ops,
      diffEntityArray("routes", prevData && prevData.routes, nextData.routes, function (x) {
        return x.id;
      }, { forceAll: fullSync, allowDeletes: allowDeletes })
    );
    ops.push.apply(
      ops,
      diffEntityArray("students", prevData && prevData.students, nextData.students, function (x) {
        return x.id;
      }, { forceAll: fullSync, allowDeletes: allowDeletes })
    );

    const prevStudentsById = {};
    ((prevData && prevData.students) || []).forEach(function (st) {
      prevStudentsById[st.id] = st;
    });
    (nextData.students || []).forEach(function (st) {
      const prevSt = prevStudentsById[st.id];
      const nextAtt = buildAttendanceRecord(st);
      const prevAtt = prevSt ? buildAttendanceRecord(prevSt) : null;
      if (
        nextAtt &&
        (fullSync || !prevAtt || JSON.stringify(prevAtt) !== JSON.stringify(nextAtt))
      ) {
        ops.push({
          opType: "doc_set",
          collection: "attendance",
          docId: nextAtt.id,
          data: nextAtt
        });
      }
    });

    const prevTrips = (prevData && prevData.trips) || {};
    const nextTrips = nextData.trips || {};
    Object.keys(nextTrips).forEach(function (busId) {
      const nextTrip = Object.assign({ busId: busId }, nextTrips[busId]);
      const prevTrip = prevTrips[busId] ? Object.assign({ busId: busId }, prevTrips[busId]) : null;
      if (fullSync || !prevTrip || JSON.stringify(prevTrip) !== JSON.stringify(nextTrip)) {
        ops.push({
          opType: "doc_set",
          collection: "trips",
          docId: busId,
          data: nextTrip
        });
      }
    });

    const nextAllocations = buildBusAllocations(nextData);
    const prevAllocations = prevData ? buildBusAllocations(prevData) : [];
    ops.push.apply(
      ops,
      diffEntityArray("busAllocations", prevAllocations, nextAllocations, function (x) {
        return x.id;
      }, { forceAll: fullSync, allowDeletes: allowDeletes })
    );

    ops.push.apply(
      ops,
      diffEntityArray("emergencies", prevData && prevData.emergencies, nextData.emergencies, function (x) {
        return x.id;
      }, { forceAll: fullSync, allowDeletes: allowDeletes })
    );
    ops.push.apply(
      ops,
      diffEntityArray("notifications", prevData && prevData.notifications, nextData.notifications, function (x) {
        return x.id;
      }, { forceAll: fullSync, allowDeletes: allowDeletes })
    );

    const prevQr = prevData && prevData.qrPayment;
    const nextQr = nextData.qrPayment;
    if (nextQr && (fullSync || JSON.stringify(prevQr) !== JSON.stringify(nextQr))) {
      ops.push({
        opType: "doc_set",
        collection: "appSettings",
        docId: "qrPayment",
        data: nextQr
      });
    }

    return ops;
  }

  function syncDataDiff(prevData, nextData, options) {
    if (!hasConfigObject() || !nextData) return Promise.resolve(false);
    const session = getVerifiedSession();
    if (!session || !session.uid || !session.role || session.isActive === false || session.offlineUnverified) {
      return Promise.resolve(false);
    }

    if (session.role === "authority" && !canAuthoritySave(options)) {
      updateSyncStatus({
        uid: session.uid,
        state: isNavigatorOffline() ? "offline_pending" : "connecting",
        lastError: "Waiting for initial Firestore snapshot before Authority writes can run."
      });
      return Promise.resolve(false);
    }

    // Keep UID-isolated local cache updated on every local edit
    writeUidCache(session.uid, nextData);

    let ops = [];
    if (session.role === "authority") {
      ops = buildAuthorityRoleOps(prevData, nextData, options);
    } else if (session.role === "driver") {
      ops = buildDriverRoleOps(session, prevData, nextData);
    } else if (session.role === "student") {
      ops = buildStudentRoleOps(session, prevData, nextData);
    }

    if (ops.length === 0) return Promise.resolve(true);
    return executeOpsForVerifiedUser(session, ops);
  }

  /* ---------------- Real GPS Write Helper (Assigned Driver or Authority) ---------------- */
  function publishGpsLocation(record) {
    if (!hasConfigObject() || !record || !record.busId) {
      return Promise.resolve(false);
    }
    const session = getVerifiedSession();
    if (!session || !session.uid || session.isActive === false || session.offlineUnverified) {
      return Promise.resolve(false);
    }

    if (session.role === "driver" && record.busId !== session.assignedBusId) {
      return Promise.resolve(false);
    }
    if (session.role !== "driver" && session.role !== "authority") {
      return Promise.resolve(false);
    }

    const docPayload = {
      busId: record.busId,
      driverId:
        session.role === "driver"
          ? session.driverId
          : record.updatedByDriverId || record.driverId || "",
      routeId: record.routeId || "",
      latitude: Number(record.lat),
      longitude: Number(record.lng),
      lat: Number(record.lat),
      lng: Number(record.lng),
      accuracy: record.accuracy != null ? Math.round(Number(record.accuracy)) : null,
      speedMps:
        typeof record.speedMps === "number" && !isNaN(record.speedMps)
          ? record.speedMps
          : null,
      tripStatus: record.tripStatus || "In Progress",
      isSharing: record.isSharing !== false,
      source: "gps",
      timestamp: record.timestamp || Date.now(),
      updatedAtLabel: record.updatedAtLabel || ""
    };

    return executeOpsForVerifiedUser(session, [
      {
        opType: "doc_set",
        collection: "gpsLocations",
        docId: docPayload.busId,
        data: docPayload
      }
    ]);
  }

  /* ---------------- Applying Firestore Snapshots to Store ---------------- */
  function snapshotToArray(snap) {
    const arr = [];
    snap.forEach(function (doc) {
      const d = doc.data();
      if (d && typeof d === "object") {
        arr.push(Object.assign({ id: d.id || doc.id }, d));
      }
    });
    return arr;
  }

  function snapshotToMap(snap) {
    const map = {};
    snap.forEach(function (doc) {
      const d = doc.data();
      if (d && typeof d === "object") {
        map[doc.id] = d;
      }
    });
    return map;
  }

  function mergeDriverStudentSnapshots() {
    const myBusId = activeSession && activeSession.assignedBusId ? activeSession.assignedBusId : "";
    const byId = {};
    (collectionSnapshots.driverDirectStudents || []).forEach(function (st) {
      if (!st || !st.id) return;
      const reallocBus =
        st.temporaryReallocation && st.temporaryReallocation.replacementBusId
          ? st.temporaryReallocation.replacementBusId
          : "";
      // Exclude students temporarily reassigned away to another replacement bus
      if (reallocBus && myBusId && reallocBus !== myBusId) return;
      byId[st.id] = st;
    });
    (collectionSnapshots.driverReallocStudents || []).forEach(function (st) {
      if (st && st.id) byId[st.id] = st;
    });
    return Object.keys(byId)
      .map(function (id) {
        return byId[id];
      })
      .sort(function (a, b) {
        return String(a.id).localeCompare(String(b.id));
      });
  }

  function applySnapshotsToStore(changedCollection) {
    const session = getVerifiedSession();
    const store = window.SmartBusStore;
    if (!session || !store || typeof store.applyRemoteData !== "function") return;
    if (changedCollection && hasPendingForCollection(changedCollection, session.uid)) {
      return;
    }

    const current = readUidCache(session.uid) || store.getData();
    const next = store.clone(current);
    let touched = false;

    if (collectionSnapshots.buses !== null && (changedCollection === "buses" || !changedCollection)) {
      if (collectionSnapshots.buses.length > 0 || initialSnapshotReady) {
        next.buses = collectionSnapshots.buses.slice().sort(function (a, b) {
          return String(a.id).localeCompare(String(b.id));
        });
        touched = true;
      }
    }

    if (collectionSnapshots.drivers !== null && (changedCollection === "drivers" || !changedCollection)) {
      if (collectionSnapshots.drivers.length > 0 || initialSnapshotReady) {
        next.drivers = collectionSnapshots.drivers.slice().sort(function (a, b) {
          return String(a.id).localeCompare(String(b.id));
        });
        touched = true;
      }
    }

    if (collectionSnapshots.routes !== null && (changedCollection === "routes" || !changedCollection)) {
      if (collectionSnapshots.routes.length > 0 || initialSnapshotReady) {
        next.routes = collectionSnapshots.routes.slice().sort(function (a, b) {
          return String(a.id).localeCompare(String(b.id));
        });
        touched = true;
      }
    }

    if (
      collectionSnapshots.students !== null &&
      (changedCollection === "students" ||
        changedCollection === "attendance" ||
        !changedCollection)
    ) {
      const studentsCopy = collectionSnapshots.students.map(function (st) {
        return Object.assign({}, st);
      });

      const today = store.getTodayKey();
      if (collectionSnapshots.attendance && collectionSnapshots.attendance.length > 0) {
        const attByStudent = {};
        collectionSnapshots.attendance.forEach(function (att) {
          if (att.date === today && att.studentId) {
            attByStudent[att.studentId] = att;
          }
        });
        studentsCopy.forEach(function (st) {
          const att = attByStudent[st.id];
          if (att) {
            st.confirmation = {
              date: att.date,
              status: att.status || "PENDING",
              pickedUp: !!att.pickedUp
            };
          }
        });
      }

      studentsCopy.sort(function (a, b) {
        return String(a.id).localeCompare(String(b.id));
      });
      next.students = studentsCopy;
      touched = true;
    }

    if (collectionSnapshots.trips !== null && (changedCollection === "trips" || !changedCollection)) {
      next.trips = Object.assign({}, next.trips, collectionSnapshots.trips);
      touched = true;
    }

    if (
      collectionSnapshots.emergencies !== null &&
      (changedCollection === "emergencies" || !changedCollection)
    ) {
      next.emergencies = collectionSnapshots.emergencies.slice().sort(function (a, b) {
        const ta = Number(a.createdAtMs) || 0;
        const tb = Number(b.createdAtMs) || 0;
        if (tb !== ta) return tb - ta;
        return String(b.id).localeCompare(String(a.id));
      });
      touched = true;
    }

    if (
      collectionSnapshots.notifications !== null &&
      (changedCollection === "notifications" || !changedCollection)
    ) {
      next.notifications = collectionSnapshots.notifications.slice().sort(function (a, b) {
        const ta = Number(a.createdAtMs) || 0;
        const tb = Number(b.createdAtMs) || 0;
        if (tb !== ta) return tb - ta;
        return String(b.id).localeCompare(String(a.id));
      });
      touched = true;
    }

    if (
      collectionSnapshots.appSettings !== null &&
      collectionSnapshots.appSettings.qrPayment &&
      (changedCollection === "appSettings" || !changedCollection)
    ) {
      next.qrPayment = collectionSnapshots.appSettings.qrPayment;
      touched = true;
    }

    if (
      collectionSnapshots.gpsLocations !== null &&
      (changedCollection === "gpsLocations" || !changedCollection)
    ) {
      const normalizedGps = {};
      Object.keys(collectionSnapshots.gpsLocations).forEach(function (busId) {
        const raw = collectionSnapshots.gpsLocations[busId];
        if (!raw) return;
        normalizedGps[busId] = Object.assign({}, raw, {
          lat: raw.latitude != null ? Number(raw.latitude) : Number(raw.lat),
          lng: raw.longitude != null ? Number(raw.longitude) : Number(raw.lng),
          updatedByDriverId: raw.driverId || raw.updatedByDriverId || ""
        });
      });
      next.busLocations = normalizedGps;
      touched = true;
      notifyGpsListeners(normalizedGps, "firebase");
    }

    if (touched) {
      if (isInitialSnapshotReadyForSession(session) || session.role !== "authority") {
        next._cloudHydrated = true;
      }
      writeUidCache(session.uid, next);
      store.applyRemoteData(next);
    }
  }

  /* ---------------- Authority-Only Server-Verified Idempotent Seed ---------------- */
  function seedMissingStarterData(session, fb) {
    if (
      seedAttempted ||
      !session ||
      session.role !== "authority" ||
      !fb ||
      !fb.db ||
      isNavigatorOffline() ||
      !window.SmartBusStore
    ) {
      return Promise.resolve(false);
    }
    const verifiedUser = getVerifiedFirebaseAuthUser(session);
    if (!verifiedUser || verifiedUser.uid !== session.uid) {
      return Promise.resolve(false);
    }
    seedAttempted = true;

    function serverGet(ref) {
      return ref.get({ source: "server" }).catch(function (err) {
        if (err && (err.code === "unavailable" || isNavigatorOffline())) {
          throw err;
        }
        return ref.get();
      });
    }

    return Promise.all([
      serverGet(fb.db.collection("appSettings").doc("qrPayment")),
      serverGet(fb.db.collection("buses"))
    ])
      .then(function (res) {
        const qrSnap = res[0];
        const busesSnap = res[1];
        if (qrSnap.exists && busesSnap.size > 0) {
          return false; // Server already populated; never overwrite or delete
        }

        // Read existing collection IDs from server so only missing documents are created
        const seedSource =
          typeof window.SmartBusStore.getDefaultSeed === "function"
            ? window.SmartBusStore.getDefaultSeed()
            : window.SmartBusStore.getData();
        const colsToCheck = [
          { col: "buses", items: seedSource.buses || [], idFn: function (x) { return x.id; } },
          { col: "drivers", items: seedSource.drivers || [], idFn: function (x) { return x.id; } },
          { col: "routes", items: seedSource.routes || [], idFn: function (x) { return x.id; } },
          { col: "students", items: seedSource.students || [], idFn: function (x) { return x.id; } },
          { col: "busAllocations", items: buildBusAllocations(seedSource), idFn: function (x) { return x.id; } },
          { col: "emergencies", items: seedSource.emergencies || [], idFn: function (x) { return x.id; } },
          { col: "notifications", items: seedSource.notifications || [], idFn: function (x) { return x.id; } }
        ];

        const tripItems = Object.keys(seedSource.trips || {}).map(function (busId) {
          return Object.assign({ busId: busId }, seedSource.trips[busId]);
        });
        colsToCheck.push({
          col: "trips",
          items: tripItems,
          idFn: function (x) { return x.busId; }
        });

        const attItems = (seedSource.students || [])
          .map(function (st) {
            return buildAttendanceRecord(st);
          })
          .filter(Boolean);
        colsToCheck.push({
          col: "attendance",
          items: attItems,
          idFn: function (x) { return x.id; }
        });

        return Promise.all(
          colsToCheck.map(function (spec) {
            return serverGet(fb.db.collection(spec.col)).then(function (snap) {
              const existingIds = {};
              snap.forEach(function (d) {
                existingIds[d.id] = true;
              });
              const ops = [];
              spec.items.forEach(function (item) {
                const docId = spec.idFn(item);
                if (docId && !existingIds[docId]) {
                  ops.push({
                    opType: "doc_set",
                    collection: spec.col,
                    docId: docId,
                    data: item
                  });
                }
              });
              return ops;
            });
          })
        ).then(function (opGroups) {
          const allOps = [];
          opGroups.forEach(function (g) {
            allOps.push.apply(allOps, g);
          });
          if (!qrSnap.exists && seedSource.qrPayment) {
            allOps.push({
              opType: "doc_set",
              collection: "appSettings",
              docId: "qrPayment",
              data: seedSource.qrPayment
            });
          }
          if (allOps.length === 0) return false;
          return executeOpsForVerifiedUser(session, allOps);
        });
      })
      .catch(function (err) {
        console.warn("Server seed verification deferred:", err && err.message ? err.message : err);
        seedAttempted = false;
        return false;
      });
  }

  /* ---------------- Start / Stop Role-Scoped Realtime Listeners ---------------- */
  function resetSnapshotCache() {
    Object.keys(collectionSnapshots).forEach(function (k) {
      collectionSnapshots[k] = null;
    });
    initialSnapshotReady = false;
    notifyGpsListeners({}, "reset");
  }

  function handleRevokedProfile(reasonMsg) {
    const authSess =
      window.SmartBusUI && typeof window.SmartBusUI.getAuthSession === "function"
        ? window.SmartBusUI.getAuthSession()
        : null;
    const role =
      (activeSession && activeSession.role) || (authSess && authSess.role) || "";
    stopRealtimeSync();
    if (
      window.SmartBusLiveTracker &&
      typeof window.SmartBusLiveTracker.stopGpsWatch === "function"
    ) {
      window.SmartBusLiveTracker.stopGpsWatch();
    }
    if (window.SmartBusUI && typeof window.SmartBusUI.clearAuthSession === "function") {
      window.SmartBusUI.clearAuthSession();
    }
    const roleConfig =
      window.SmartBusUI && window.SmartBusUI.PORTAL_ROLES
        ? window.SmartBusUI.PORTAL_ROLES[role]
        : null;
    const fb = ensureInitialized();
    const doRedirect = function () {
      if (typeof window !== "undefined" && roleConfig) {
        window.location.replace(roleConfig.loginPage + "?authRequired=1");
      }
    };
    if (fb && fb.auth && typeof fb.auth.signOut === "function") {
      fb.auth.signOut().catch(function () {}).finally(doRedirect);
    } else {
      doRedirect();
    }
    if (reasonMsg) {
      console.warn("Session revoked:", reasonMsg);
    }
  }

  function stopRealtimeSync() {
    unsubscribers.forEach(function (fn) {
      try {
        if (typeof fn === "function") fn();
      } catch (err) {
        // Ignore unsubscribe error
      }
    });
    unsubscribers = [];
    syncStarted = false;
    seedAttempted = false;
    activeSession = null;
    resetSnapshotCache();
  }

  function startRealtimeSync(session) {
    if (!hasConfigObject()) {
      updateSyncStatus({
        state: "local_only",
        detail: "Firebase config not found. Running in localStorage mode."
      });
      return;
    }

    const incoming =
      session || (window.SmartBusUI ? window.SmartBusUI.getAuthSession() : null);
    if (!incoming || !incoming.uid || !incoming.role) return;

    if (incoming.isActive === false) {
      handleRevokedProfile("Account inactive (isActive: false).");
      return;
    }

    if (incoming.offlineUnverified) {
      activeSession = Object.assign({}, incoming);
      const cached = readUidCache(incoming.uid);
      if (cached && window.SmartBusStore && typeof window.SmartBusStore.applyRemoteData === "function") {
        window.SmartBusStore.applyRemoteData(cached);
      }
      const uCounts = getQueueCounts(incoming.uid);
      updateSyncStatus({
        uid: incoming.uid,
        state: "offline_pending",
        pendingCount: uCounts.pending,
        failedCount: uCounts.failed,
        lastError: "Offline unverified mode (read-only until Firebase re-verifies session).",
        detail: "Offline (Unverified • Read-Only)"
      });
      return;
    }

    if (syncStarted && activeSession && activeSession.uid === incoming.uid) {
      flushPendingQueue();
      return;
    }

    if (syncStarted) {
      stopRealtimeSync();
    }

    activeSession = Object.assign({}, incoming);
    const uid = activeSession.uid;

    // Hydrate store from UID-isolated local cache first so another user's local cache never leaks
    const uidCachedData = readUidCache(uid);
    if (uidCachedData && window.SmartBusStore && typeof window.SmartBusStore.applyRemoteData === "function") {
      window.SmartBusStore.applyRemoteData(uidCachedData);
    }

    const fb = ensureInitialized();
    const counts = getQueueCounts(uid);

    if (!fb || !fb.db || isNavigatorOffline()) {
      updateSyncStatus({
        uid: uid,
        state: isNavigatorOffline() ? "offline_pending" : "error",
        pendingCount: counts.pending,
        failedCount: counts.failed,
        detail: isNavigatorOffline()
          ? "Offline: using UID-isolated local cache."
          : "Firebase SDK unavailable."
      });
      return;
    }

    const verifiedUser = getVerifiedFirebaseAuthUser(activeSession);
    if (!verifiedUser) {
      updateSyncStatus({
        uid: uid,
        state: "error",
        pendingCount: counts.pending,
        failedCount: counts.failed,
        lastError: "Firebase Auth session missing or anonymous; cloud sync blocked.",
        detail: "Sign in with Firebase Email/Password authentication."
      });
      return;
    }

    syncStarted = true;
    updateSyncStatus({
      uid: uid,
      state: "connecting",
      pendingCount: counts.pending,
      failedCount: counts.failed,
      lastError: "",
      detail: "Connecting role-scoped Firestore listeners..."
    });

    function handleCollectionSuccess(colName) {
      applySnapshotsToStore(colName);
      const qCounts = getQueueCounts(uid);
      if (!isNavigatorOffline() && qCounts.pending === 0 && qCounts.failed === 0) {
        updateSyncStatus({
          uid: uid,
          state: "synced",
          pendingCount: 0,
          failedCount: 0,
          lastSyncedAt: new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit"
          }),
          lastError: "",
          detail: "Real-time cloud sync active."
        });
      }
    }

    function handleCollectionError(colName, err) {
      const msg = classifyFirestoreError(err);
      console.warn("Firestore snapshot error (" + colName + "):", err);
      updateSyncStatus({
        uid: uid,
        state: isNavigatorOffline() ? "offline_pending" : "error",
        lastError: msg,
        detail: msg
      });
    }

    // Shared operational collections permitted for all verified roles (hasValidRole)
    const sharedArrayCols = [
      "buses",
      "drivers",
      "routes",
      "busAllocations",
      "emergencies",
      "notifications"
    ];
    const sharedMapCols = ["trips", "gpsLocations", "appSettings"];

    sharedArrayCols.forEach(function (colName) {
      const unsub = fb.db.collection(colName).onSnapshot(
        function (snap) {
          collectionSnapshots[colName] = snapshotToArray(snap);
          if (colName === "buses") initialSnapshotReady = true;
          handleCollectionSuccess(colName);
        },
        function (err) {
          handleCollectionError(colName, err);
        }
      );
      unsubscribers.push(unsub);
    });

    sharedMapCols.forEach(function (colName) {
      const unsub = fb.db.collection(colName).onSnapshot(
        function (snap) {
          collectionSnapshots[colName] = snapshotToMap(snap);
          handleCollectionSuccess(colName);
        },
        function (err) {
          handleCollectionError(colName, err);
        }
      );
      unsubscribers.push(unsub);
    });

    // Watch authenticated user's own /users/{uid} profile for deactivation or role changes (M3)
    const userDocRef = fb.db.collection("users").doc(uid);
    if (userDocRef && typeof userDocRef.onSnapshot === "function") {
      unsubscribers.push(
        userDocRef.onSnapshot(
          function (userSnap) {
            if (!userSnap.exists) {
              handleRevokedProfile("User profile /users/" + uid + " removed.");
              return;
            }
            const prof = userSnap.data() || {};
            if (prof.isActive === false || prof.role !== activeSession.role) {
              handleRevokedProfile("Account deactivated or role modified on server.");
            }
          },
          function () {
            // Transient offline read errors are tolerated; server rules remain authoritative
          }
        )
      );
    }

    // Role-scoped students & attendance listeners
    if (activeSession.role === "authority") {
      unsubscribers.push(
        fb.db.collection("students").onSnapshot(
          function (snap) {
            collectionSnapshots.students = snapshotToArray(snap);
            handleCollectionSuccess("students");
          },
          function (err) {
            handleCollectionError("students", err);
          }
        )
      );
      unsubscribers.push(
        fb.db.collection("attendance").onSnapshot(
          function (snap) {
            collectionSnapshots.attendance = snapshotToArray(snap);
            handleCollectionSuccess("attendance");
          },
          function (err) {
            handleCollectionError("attendance", err);
          }
        )
      );
      // Server-verified non-destructive starter seed for Authority only
      seedMissingStarterData(activeSession, fb);
    } else if (activeSession.role === "driver" && activeSession.assignedBusId) {
      const busId = activeSession.assignedBusId;
      unsubscribers.push(
        fb.db
          .collection("students")
          .where("busId", "==", busId)
          .onSnapshot(
            function (snap) {
              collectionSnapshots.driverDirectStudents = snapshotToArray(snap);
              collectionSnapshots.students = mergeDriverStudentSnapshots();
              handleCollectionSuccess("students");
            },
            function (err) {
              handleCollectionError("students", err);
            }
          )
      );
      unsubscribers.push(
        fb.db
          .collection("students")
          .where("temporaryReallocation.replacementBusId", "==", busId)
          .onSnapshot(
            function (snap) {
              collectionSnapshots.driverReallocStudents = snapshotToArray(snap);
              collectionSnapshots.students = mergeDriverStudentSnapshots();
              handleCollectionSuccess("students");
            },
            function (err) {
              handleCollectionError("students", err);
            }
          )
      );
      unsubscribers.push(
        fb.db
          .collection("attendance")
          .where("busId", "==", busId)
          .onSnapshot(
            function (snap) {
              collectionSnapshots.attendance = snapshotToArray(snap);
              handleCollectionSuccess("attendance");
            },
            function (err) {
              handleCollectionError("attendance", err);
            }
          )
      );
    } else if (activeSession.role === "student" && activeSession.studentId) {
      const myStudentId = activeSession.studentId;
      unsubscribers.push(
        fb.db
          .collection("students")
          .doc(myStudentId)
          .onSnapshot(
            function (docSnap) {
              if (docSnap.exists) {
                const d = docSnap.data();
                collectionSnapshots.students = [
                  Object.assign({ id: d.id || docSnap.id }, d)
                ];
              } else {
                collectionSnapshots.students = [];
              }
              handleCollectionSuccess("students");
            },
            function (err) {
              handleCollectionError("students", err);
            }
          )
      );
      unsubscribers.push(
        fb.db
          .collection("attendance")
          .where("studentId", "==", myStudentId)
          .onSnapshot(
            function (snap) {
              collectionSnapshots.attendance = snapshotToArray(snap);
              handleCollectionSuccess("attendance");
            },
            function (err) {
              handleCollectionError("attendance", err);
            }
          )
      );
    }

    flushPendingQueue();
  }

  /* ---------------- Network Events & Auto-Boot ---------------- */
  if (typeof window !== "undefined") {
    window.addEventListener("offline", function () {
      updateSyncStatus({
        state: "offline_pending",
        detail: "Device offline. Changes queue safely for your signed-in account."
      });
    });

    window.addEventListener("online", function () {
      if (isConfigured()) {
        const uid = getActiveUid();
        const pendingCount = getPendingCountForUid(uid);
        if (!flushInFlight && pendingCount > 0) {
          updateSyncStatus({
            state: "connecting",
            detail: "Back online. Reconnecting & flushing pending account updates..."
          });
        }
        flushPendingQueue();
      }
    });

    document.addEventListener("DOMContentLoaded", function () {
      const uid = getActiveUid();
      const counts = uid ? getQueueCounts(uid) : { pending: 0, failed: 0 };
      updateSyncStatus({
        uid: uid,
        state: !hasConfigObject()
          ? "local_only"
          : isNavigatorOffline()
          ? "offline_pending"
          : counts.failed > 0
          ? "error"
          : "connecting",
        pendingCount: counts.pending,
        failedCount: counts.failed
      });
    });
  }

  function seedMissingStarterDataNow(forceCheck) {
    if (!activeSession || activeSession.role !== "authority" || activeSession.offlineUnverified) {
      return Promise.resolve(false);
    }
    const fb = ensureInitialized();
    if (!fb || !fb.db) return Promise.resolve(false);
    if (forceCheck) seedAttempted = false;
    return seedMissingStarterData(activeSession, fb);
  }

  window.SmartBusFirebaseSync = {
    isConfigured: isConfigured,
    isOffline: isNavigatorOffline,
    getStatus: function () {
      return Object.assign({}, syncStatus);
    },
    onStatusChange: onStatusChange,
    onGpsLocationsChange: onGpsLocationsChange,
    getGpsLocationsSnapshot: function () {
      return Object.assign({}, collectionSnapshots.gpsLocations || {});
    },
    isInitialSnapshotReady: function () {
      return isInitialSnapshotReadyForSession();
    },
    canAuthoritySave: canAuthoritySave,
    seedMissingStarterDataNow: seedMissingStarterDataNow,
    startRealtimeSync: startRealtimeSync,
    stopRealtimeSync: stopRealtimeSync,
    syncDataDiff: syncDataDiff,
    publishGpsLocation: publishGpsLocation,
    flushPendingQueue: flushPendingQueue,
    getPendingCountForUid: getPendingCountForUid,
    getFailedOpsForUid: getFailedOpsForUid,
    discardFailedOps: discardFailedOps,
    getCacheStorageKey: getCacheStorageKey,
    readUidCache: readUidCache,
    writeUidCache: writeUidCache,
    getBusAllocationsSnapshot: function () {
      return collectionSnapshots.busAllocations || [];
    },
    getAttendanceSnapshot: function () {
      return collectionSnapshots.attendance || [];
    },
    getFirestoreDb: function () {
      const fb = ensureInitialized();
      return fb ? fb.db : null;
    }
  };
})();
