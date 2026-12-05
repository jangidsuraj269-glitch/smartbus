/* ==========================================================================
   Smart Bus - Firebase Firestore & Anonymous Auth Sync Bridge
   ==========================================================================
   Uses Firebase Web SDK v10 compat scripts (loaded via <script> tags).
   Syncs all SmartBusStore collections + GPS updates across devices using
   Firestore onSnapshot() real-time listeners, offline pending queue, and
   honest sync status reporting (Synced / Offline Pending / Sync Error).
   ========================================================================== */

(function () {
  "use strict";

  const PENDING_QUEUE_KEY = "smartbus_firestore_pending_queue_v1";
  const LOCAL_META_KEY = "smartbus_firestore_sync_meta_v1";

  let appInstance = null;
  let authInstance = null;
  let dbInstance = null;
  let persistenceAttempted = false;

  let authPromise = null;
  let unsubscribers = [];
  let syncStarted = false;
  let flushInFlight = false;
  let seedAttempted = false;

  const statusListeners = [];
  const collectionSnapshots = {
    buses: null,
    drivers: null,
    routes: null,
    students: null,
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
    lastSyncedAt: null,
    lastError: "",
    uid: null
  };

  /* ---------------- Pending Queue Persistence (Offline Safety) ---------------- */
  function readPendingQueue() {
    try {
      const raw = localStorage.getItem(PENDING_QUEUE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (err) {
      return {};
    }
  }

  function writePendingQueue(queueMap) {
    try {
      localStorage.setItem(PENDING_QUEUE_KEY, JSON.stringify(queueMap || {}));
    } catch (err) {
      console.warn("Unable to save Firestore pending queue:", err);
    }
  }

  function getPendingCount() {
    return Object.keys(readPendingQueue()).length;
  }

  function enqueuePendingOps(ops) {
    if (!Array.isArray(ops) || ops.length === 0) return;
    const queue = readPendingQueue();
    ops.forEach(function (op) {
      if (!op || !op.collection || !op.docId) return;
      const key = op.collection + "/" + op.docId;
      queue[key] = {
        collection: op.collection,
        docId: op.docId,
        type: op.type === "delete" ? "delete" : "set",
        data: op.data || null,
        queuedAt: Date.now()
      };
    });
    writePendingQueue(queue);
    updateSyncStatus({
      pendingCount: Object.keys(queue).length,
      state: isNavigatorOffline() ? "offline_pending" : syncStatus.state
    });
  }

  function removePendingKeys(keys) {
    if (!Array.isArray(keys) || keys.length === 0) return;
    const queue = readPendingQueue();
    keys.forEach(function (k) {
      delete queue[k];
    });
    writePendingQueue(queue);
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

  function formatStatusLabel(state, pendingCount, lastError) {
    if (!hasConfigObject()) return "Local Only (No Firebase)";
    if (isNavigatorOffline()) {
      return pendingCount > 0
        ? "Offline • Pending Sync (" + pendingCount + ")"
        : "Offline Mode (Local Saved)";
    }
    if (!isConfigured()) {
      return pendingCount > 0
        ? "Cloud Unreachable • " + pendingCount + " Pending"
        : "Firebase SDK Unavailable";
    }
    if (state === "error") {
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
    const pendingCount =
      partial && typeof partial.pendingCount === "number"
        ? partial.pendingCount
        : getPendingCount();

    const nextState = (partial && partial.state) || syncStatus.state;
    const nextErr =
      partial && partial.lastError !== undefined
        ? partial.lastError
        : syncStatus.lastError;

    syncStatus = Object.assign({}, syncStatus, partial || {}, {
      pendingCount: pendingCount,
      state: isNavigatorOffline() && isConfigured() ? "offline_pending" : nextState,
      lastError: nextErr
    });
    syncStatus.label = formatStatusLabel(
      syncStatus.state,
      syncStatus.pendingCount,
      syncStatus.lastError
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

  function renderSyncPillInDom() {
    const actionsEl = document.querySelector(".topbar-actions");
    if (!actionsEl) return;
    let pill = document.getElementById("cloud-sync-pill");
    if (!pill) {
      pill = document.createElement("span");
      pill.id = "cloud-sync-pill";
      pill.className = "sync-pill";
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
    if (!isConfigured()) {
      pill.classList.add("is-local");
    } else if (syncStatus.state === "error") {
      pill.classList.add("is-error");
    } else if (
      isNavigatorOffline() ||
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

  /* ---------------- Firebase Initialization & Anonymous Auth ---------------- */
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
        if (!persistenceAttempted && dbInstance && typeof dbInstance.enablePersistence === "function") {
          persistenceAttempted = true;
          dbInstance
            .enablePersistence({ synchronizeTabs: true })
            .catch(function (err) {
              if (err && err.code !== "failed-precondition" && err.code !== "unimplemented") {
                console.warn("Firestore persistence note:", err.code || err.message);
              }
            });
        }
      } catch (err) {
        updateSyncStatus({
          state: "error",
          lastError: "Firebase init failed: " + (err.message || String(err)),
          detail: "Check js/firebase-config.js and script tags."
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

  function resolveSessionMetadata(session) {
    if (!session) return null;
    const role = session.role || "student";
    const loginId = session.loginId || "";
    const meta = {
      role: role,
      loginId: loginId,
      displayName: session.displayName || loginId,
      authMode: "anonymous-demo-bridge",
      assignedBusId: "",
      driverId: "",
      studentId: "",
      updatedAt: Date.now()
    };

    const store = window.SmartBusStore;
    const localData = store && typeof store.getData === "function" ? store.getData() : null;

    if (role === "driver") {
      const driverBusMap = {
        driver01: { id: "DRV-101", busId: "BUS-101" },
        driver02: { id: "DRV-102", busId: "BUS-102" },
        driver03: { id: "DRV-103", busId: "BUS-103" }
      };
      const foundDriver =
        localData && Array.isArray(localData.drivers)
          ? localData.drivers.find(function (d) {
              return d.loginId === loginId;
            })
          : null;
      if (foundDriver) {
        meta.driverId = foundDriver.id || "";
        meta.assignedBusId = foundDriver.assignedBusId || "";
      } else if (driverBusMap[loginId]) {
        meta.driverId = driverBusMap[loginId].id;
        meta.assignedBusId = driverBusMap[loginId].busId;
      }
    } else if (role === "student") {
      const foundStudent =
        localData && Array.isArray(localData.students)
          ? localData.students.find(function (s) {
              return s.loginId === loginId;
            })
          : null;
      if (foundStudent) {
        meta.studentId = foundStudent.id || "";
        meta.assignedBusId = foundStudent.busId || "";
      }
    }
    return meta;
  }

  let lastSyncedProfileKey = "";

  function syncUserProfile(session, force) {
    const fb = ensureInitialized();
    if (!fb || !fb.db || !fb.auth || !fb.auth.currentUser) {
      return Promise.resolve(null);
    }
    const meta = resolveSessionMetadata(session);
    if (!meta) return Promise.resolve(null);
    meta.uid = fb.auth.currentUser.uid;
    const profileKey =
      meta.uid + "|" + meta.role + "|" + meta.loginId + "|" + meta.assignedBusId;
    if (!force && lastSyncedProfileKey === profileKey) {
      return Promise.resolve(meta);
    }
    return fb.db
      .collection("users")
      .doc(meta.uid)
      .set(meta, { merge: true })
      .then(function () {
        lastSyncedProfileKey = profileKey;
        return meta;
      })
      .catch(function (err) {
        const msg = classifyFirestoreError(err);
        updateSyncStatus({
          state: isNavigatorOffline() ? "offline_pending" : "error",
          lastError: msg
        });
        return null;
      });
  }

  function ensureSignedIn(session) {
    const fb = ensureInitialized();
    if (!fb || !fb.auth) {
      return Promise.resolve(null);
    }

    if (fb.auth.currentUser) {
      if (syncStatus.uid !== fb.auth.currentUser.uid) {
        updateSyncStatus({ uid: fb.auth.currentUser.uid });
      }
      if (session) return syncUserProfile(session, false);
      return Promise.resolve(fb.auth.currentUser);
    }

    if (!authPromise) {
      updateSyncStatus({
        state: isNavigatorOffline() ? "offline_pending" : "connecting",
        detail: "Signing in anonymously to Firebase..."
      });
      authPromise = fb.auth
        .signInAnonymously()
        .then(function (cred) {
          authPromise = null;
          const uid = cred && cred.user ? cred.user.uid : null;
          updateSyncStatus({
            uid: uid,
            lastError: ""
          });
          if (session) {
            return syncUserProfile(session).then(function () {
              return cred.user;
            });
          }
          return cred.user;
        })
        .catch(function (err) {
          authPromise = null;
          const code = err && err.code ? err.code : "";
          let message = err && err.message ? err.message : "Firebase Anonymous Auth failed.";
          if (code === "auth/operation-not-allowed") {
            message =
              "Enable Anonymous Authentication in Firebase Console (Authentication -> Sign-in method -> Anonymous).";
          } else if (code === "auth/network-request-failed") {
            message = "Offline: cannot reach Firebase Authentication right now.";
          }
          updateSyncStatus({
            state: isNavigatorOffline() ? "offline_pending" : "error",
            lastError: message,
            detail: message
          });
          return null;
        });
    }

    return authPromise.then(function (user) {
      if (user && session) {
        return syncUserProfile(session).then(function () {
          return user;
        });
      }
      return user;
    });
  }

  function classifyFirestoreError(err) {
    if (!err) return "Firestore sync error.";
    const code = err.code || "";
    if (code === "permission-denied") {
      return "Firestore permission denied. Deploy updated firestore.rules and enable Anonymous Auth.";
    }
    if (code === "unavailable" || isNavigatorOffline()) {
      return "Offline: Firestore cannot connect right now; edits are queued locally.";
    }
    return err.message || String(err);
  }

  /* ---------------- Batch Writing & Retry Queue ---------------- */
  function commitOpsToFirestore(ops) {
    if (!hasConfigObject() || !Array.isArray(ops) || ops.length === 0) {
      return Promise.resolve(false);
    }

    const fb = ensureInitialized();
    if (isNavigatorOffline() || !fb || !fb.db) {
      enqueuePendingOps(ops);
      updateSyncStatus({
        state: isNavigatorOffline() ? "offline_pending" : "error",
        lastError: isNavigatorOffline()
          ? "Offline: changes saved locally and queued for cloud sync."
          : "Firebase SDK unavailable; changes queued locally.",
        detail: isNavigatorOffline()
          ? "Offline: changes saved locally and queued for cloud sync."
          : "Firebase SDK unavailable; changes queued locally."
      });
      return Promise.resolve(false);
    }

    return ensureSignedIn(
      window.SmartBusUI ? window.SmartBusUI.getDemoSession() : null
    ).then(function (user) {
      if (!user) {
        enqueuePendingOps(ops);
        return false;
      }

      const batches = [];
      for (let i = 0; i < ops.length; i += 400) {
        const chunk = ops.slice(i, i + 400);
        const batch = fb.db.batch();
        const keys = [];
        chunk.forEach(function (op) {
          const ref = fb.db.collection(op.collection).doc(String(op.docId));
          if (op.type === "delete") {
            batch.delete(ref);
          } else {
            batch.set(ref, op.data, { merge: false });
          }
          keys.push(op.collection + "/" + op.docId);
        });
        batches.push({ batch: batch, keys: keys });
      }

      let chain = Promise.resolve();
      batches.forEach(function (item) {
        chain = chain.then(function () {
          return item.batch.commit().then(function () {
            removePendingKeys(item.keys);
          });
        });
      });

      return chain
        .then(function () {
          const remaining = getPendingCount();
          updateSyncStatus({
            state: remaining > 0 ? "offline_pending" : "synced",
            pendingCount: remaining,
            lastSyncedAt: new Date().toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit"
            }),
            lastError: "",
            detail: "Real-time cloud sync active."
          });
          return true;
        })
        .catch(function (err) {
          enqueuePendingOps(ops);
          const msg = classifyFirestoreError(err);
          updateSyncStatus({
            state: isNavigatorOffline() ? "offline_pending" : "error",
            lastError: msg,
            detail: msg
          });
          return false;
        });
    });
  }

  function flushPendingQueue() {
    if (flushInFlight || !isConfigured() || isNavigatorOffline()) {
      return Promise.resolve(false);
    }
    const queue = readPendingQueue();
    const keys = Object.keys(queue);
    if (keys.length === 0) {
      if (syncStarted) {
        updateSyncStatus({
          state: "synced",
          pendingCount: 0,
          detail: "Real-time cloud sync active."
        });
      }
      return Promise.resolve(true);
    }

    flushInFlight = true;
    const ops = keys.map(function (k) {
      return queue[k];
    });
    return commitOpsToFirestore(ops).finally(function () {
      flushInFlight = false;
    });
  }

  /* ---------------- Collection Projections & Diff Builder ---------------- */
  function buildAttendanceRecord(student) {
    if (!student || !student.confirmation || !student.confirmation.date) return null;
    const store = window.SmartBusStore;
    const effBus =
      store && typeof store.getEffectiveBusIdForStudent === "function"
        ? store.getEffectiveBusIdForStudent(student)
        : student.busId || "";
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

  function diffEntityArray(collectionName, prevArr, nextArr, getId, forceAll) {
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
          collection: collectionName,
          docId: id,
          type: "set",
          data: nextItem
        });
      }
    });

    Object.keys(prevMap).forEach(function (id) {
      if (!nextMap[id]) {
        ops.push({
          collection: collectionName,
          docId: id,
          type: "delete"
        });
      }
    });

    return ops;
  }

  function syncDataDiff(prevData, nextData, options) {
    if (!hasConfigObject()) return Promise.resolve(false);
    const fullSync = !!(options && options.fullSync);
    const ops = [];

    ops.push.apply(
      ops,
      diffEntityArray("buses", prevData && prevData.buses, nextData.buses, function (x) {
        return x.id;
      }, fullSync)
    );
    ops.push.apply(
      ops,
      diffEntityArray("drivers", prevData && prevData.drivers, nextData.drivers, function (x) {
        return x.id;
      }, fullSync)
    );
    ops.push.apply(
      ops,
      diffEntityArray("routes", prevData && prevData.routes, nextData.routes, function (x) {
        return x.id;
      }, fullSync)
    );
    ops.push.apply(
      ops,
      diffEntityArray("students", prevData && prevData.students, nextData.students, function (x) {
        return x.id;
      }, fullSync)
    );

    // Sync attendance documents for changed students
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
          collection: "attendance",
          docId: nextAtt.id,
          type: "set",
          data: nextAtt
        });
      }
    });

    // Sync trips map
    const prevTrips = (prevData && prevData.trips) || {};
    const nextTrips = nextData.trips || {};
    Object.keys(nextTrips).forEach(function (busId) {
      const nextTrip = Object.assign({ busId: busId }, nextTrips[busId]);
      const prevTrip = prevTrips[busId] ? Object.assign({ busId: busId }, prevTrips[busId]) : null;
      if (fullSync || !prevTrip || JSON.stringify(prevTrip) !== JSON.stringify(nextTrip)) {
        ops.push({
          collection: "trips",
          docId: busId,
          type: "set",
          data: nextTrip
        });
      }
    });

    // Sync busAllocations projection whenever fleet/student/emergency docs changed
    const nextAllocations = buildBusAllocations(nextData);
    const prevAllocations = prevData ? buildBusAllocations(prevData) : [];
    ops.push.apply(
      ops,
      diffEntityArray("busAllocations", prevAllocations, nextAllocations, function (x) {
        return x.id;
      }, fullSync)
    );

    ops.push.apply(
      ops,
      diffEntityArray("emergencies", prevData && prevData.emergencies, nextData.emergencies, function (x) {
        return x.id;
      }, fullSync)
    );
    ops.push.apply(
      ops,
      diffEntityArray("notifications", prevData && prevData.notifications, nextData.notifications, function (x) {
        return x.id;
      }, fullSync)
    );

    // Sync QR payment settings
    const prevQr = prevData && prevData.qrPayment;
    const nextQr = nextData.qrPayment;
    if (nextQr && (fullSync || JSON.stringify(prevQr) !== JSON.stringify(nextQr))) {
      ops.push({
        collection: "appSettings",
        docId: "qrPayment",
        type: "set",
        data: nextQr
      });
    }

    if (ops.length === 0) return Promise.resolve(true);
    return commitOpsToFirestore(ops);
  }

  /* ---------------- GPS Location Write Helper ---------------- */
  function publishGpsLocation(record) {
    if (!hasConfigObject() || !record || !record.busId) {
      return Promise.resolve(false);
    }
    const docPayload = {
      busId: record.busId,
      driverId: record.updatedByDriverId || record.driverId || "",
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
      source: record.source || "gps",
      timestamp: record.timestamp || Date.now(),
      updatedAtLabel: record.updatedAtLabel || ""
    };

    return commitOpsToFirestore([
      {
        collection: "gpsLocations",
        docId: docPayload.busId,
        type: "set",
        data: docPayload
      }
    ]);
  }

  /* ---------------- Applying Firestore Snapshots to Local Store ---------------- */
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

  function maybeSeedInitialData() {
    if (seedAttempted || isNavigatorOffline()) return;
    const core = [
      collectionSnapshots.buses,
      collectionSnapshots.drivers,
      collectionSnapshots.routes,
      collectionSnapshots.students,
      collectionSnapshots.appSettings
    ];
    if (core.some(function (s) { return s === null; })) {
      return; // Wait until initial snapshots for all core collections have loaded
    }

    const totalDocs =
      collectionSnapshots.buses.length +
      collectionSnapshots.drivers.length +
      collectionSnapshots.routes.length +
      collectionSnapshots.students.length;

    const hasQrDoc = !!(collectionSnapshots.appSettings && collectionSnapshots.appSettings.qrPayment);
    if (totalDocs === 0 && !hasQrDoc && window.SmartBusStore) {
      seedAttempted = true;
      const seedData = window.SmartBusStore.getData();
      syncDataDiff(null, seedData, { fullSync: true });
    } else {
      seedAttempted = true;
    }
  }

  function hasPendingForCollection(colName) {
    const queue = readPendingQueue();
    const prefix = colName + "/";
    return Object.keys(queue).some(function (k) {
      return k.indexOf(prefix) === 0;
    });
  }

  function applySnapshotsToStore(changedCollection) {
    const store = window.SmartBusStore;
    if (!store || typeof store.applyRemoteData !== "function") return;
    if (changedCollection && hasPendingForCollection(changedCollection)) {
      return;
    }

    const current = store.getData();
    const next = store.clone(current);
    let touched = false;

    if (
      collectionSnapshots.buses !== null &&
      collectionSnapshots.buses.length > 0 &&
      (changedCollection === "buses" || !changedCollection)
    ) {
      next.buses = collectionSnapshots.buses.slice().sort(function (a, b) {
        return String(a.id).localeCompare(String(b.id));
      });
      touched = true;
    }

    if (
      collectionSnapshots.drivers !== null &&
      collectionSnapshots.drivers.length > 0 &&
      (changedCollection === "drivers" || !changedCollection)
    ) {
      next.drivers = collectionSnapshots.drivers.slice().sort(function (a, b) {
        return String(a.id).localeCompare(String(b.id));
      });
      touched = true;
    }

    if (
      collectionSnapshots.routes !== null &&
      collectionSnapshots.routes.length > 0 &&
      (changedCollection === "routes" || !changedCollection)
    ) {
      next.routes = collectionSnapshots.routes.slice().sort(function (a, b) {
        return String(a.id).localeCompare(String(b.id));
      });
      touched = true;
    }

    if (
      collectionSnapshots.students !== null &&
      collectionSnapshots.students.length > 0 &&
      (changedCollection === "students" ||
        changedCollection === "attendance" ||
        !changedCollection)
    ) {
      const studentsCopy = collectionSnapshots.students.map(function (st) {
        return Object.assign({}, st);
      });

      // Merge today's attendance records if newer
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

    if (collectionSnapshots.trips !== null && changedCollection === "trips") {
      next.trips = Object.assign({}, next.trips, collectionSnapshots.trips);
      touched = true;
    }

    if (collectionSnapshots.emergencies !== null && changedCollection === "emergencies") {
      next.emergencies = collectionSnapshots.emergencies.slice().sort(function (a, b) {
        const ta = Number(a.createdAtMs) || 0;
        const tb = Number(b.createdAtMs) || 0;
        if (tb !== ta) return tb - ta;
        return String(b.id).localeCompare(String(a.id));
      });
      touched = true;
    }

    if (collectionSnapshots.notifications !== null && changedCollection === "notifications") {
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
      changedCollection === "appSettings"
    ) {
      next.qrPayment = collectionSnapshots.appSettings.qrPayment;
      touched = true;
    }

    if (
      collectionSnapshots.gpsLocations !== null &&
      changedCollection === "gpsLocations"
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
    }

    if (touched) {
      store.applyRemoteData(next);
    }
  }

  /* ---------------- Start / Stop Snapshot Listeners ---------------- */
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
  }

  function startRealtimeSync(session) {
    if (!isConfigured()) {
      updateSyncStatus({
        state: "local_only",
        detail: "Firebase config not found. Running in localStorage mode."
      });
      return;
    }

    const activeSession =
      session || (window.SmartBusUI ? window.SmartBusUI.getDemoSession() : null);
    if (!activeSession) return;
    if (syncStarted) {
      ensureSignedIn(activeSession);
      return;
    }

    const fb = ensureInitialized();
    if (!fb || !fb.db) return;

    syncStarted = true;
    updateSyncStatus({
      state: isNavigatorOffline() ? "offline_pending" : "connecting",
      detail: "Connecting real-time Firestore listeners..."
    });

    ensureSignedIn(activeSession).then(function (user) {
      if (!user || !fb.db) return;

      const arrayCollections = [
        "buses",
        "drivers",
        "routes",
        "students",
        "attendance",
        "busAllocations",
        "emergencies",
        "notifications"
      ];
      const mapCollections = ["trips", "gpsLocations", "appSettings"];

      function handleCollectionSuccess(colName) {
        maybeSeedInitialData();
        applySnapshotsToStore(colName);
        if (!isNavigatorOffline() && getPendingCount() === 0) {
          updateSyncStatus({
            state: "synced",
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
          state: isNavigatorOffline() ? "offline_pending" : "error",
          lastError: msg,
          detail: msg
        });
      }

      arrayCollections.forEach(function (colName) {
        const unsub = fb.db.collection(colName).onSnapshot(
          function (snap) {
            collectionSnapshots[colName] = snapshotToArray(snap);
            handleCollectionSuccess(colName);
          },
          function (err) {
            handleCollectionError(colName, err);
          }
        );
        unsubscribers.push(unsub);
      });

      mapCollections.forEach(function (colName) {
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

      flushPendingQueue();
    });
  }

  /* ---------------- Network Events & Auto-Boot ---------------- */
  if (typeof window !== "undefined") {
    window.addEventListener("offline", function () {
      updateSyncStatus({
        state: "offline_pending",
        detail: "Device offline. Changes stay saved locally and will sync when reconnected."
      });
    });

    window.addEventListener("online", function () {
      if (isConfigured()) {
        if (!flushInFlight && getPendingCount() > 0) {
          updateSyncStatus({
            state: "connecting",
            detail: "Back online. Reconnecting & flushing pending cloud updates..."
          });
        }
        flushPendingQueue();
      }
    });

    document.addEventListener("DOMContentLoaded", function () {
      updateSyncStatus({
        state: isConfigured()
          ? isNavigatorOffline()
            ? "offline_pending"
            : "connecting"
          : "local_only",
        pendingCount: getPendingCount()
      });
    });
  }

  window.SmartBusFirebaseSync = {
    isConfigured: isConfigured,
    isOffline: isNavigatorOffline,
    getStatus: function () {
      return Object.assign({}, syncStatus);
    },
    onStatusChange: onStatusChange,
    ensureSignedIn: ensureSignedIn,
    syncUserProfile: syncUserProfile,
    startRealtimeSync: startRealtimeSync,
    stopRealtimeSync: stopRealtimeSync,
    syncDataDiff: syncDataDiff,
    publishGpsLocation: publishGpsLocation,
    flushPendingQueue: flushPendingQueue,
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
