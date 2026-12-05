/* ==========================================================================
   Smart Bus - Live Bus Tracking & Geolocation Module
   Uses Leaflet.js + OpenStreetMap (free), Browser Geolocation API (real GPS),
   and optional Firebase Firestore real-time listeners (or localStorage Demo Sync).
   ========================================================================== */

(function () {
  "use strict";

  const CHANNEL_NAME = "smartbus_live_locations_channel";
  let broadcastChannel = null;
  try {
    if (typeof BroadcastChannel !== "undefined") {
      broadcastChannel = new BroadcastChannel(CHANNEL_NAME);
    }
  } catch (err) {
    broadcastChannel = null;
  }

  let activeWatchId = null;
  let firestoreDb = null;
  let remoteLocationsCache = {};

  function isFirebaseConfigured() {
    return (
      typeof window !== "undefined" &&
      !!window.SMARTBUS_FIREBASE_CONFIG &&
      typeof window.firebase !== "undefined" &&
      typeof window.firebase.firestore === "function"
    );
  }

  function getFirestoreDb() {
    if (
      window.SmartBusFirebaseSync &&
      typeof window.SmartBusFirebaseSync.getFirestoreDb === "function"
    ) {
      firestoreDb = window.SmartBusFirebaseSync.getFirestoreDb();
      return firestoreDb;
    }
    if (!isFirebaseConfigured()) return null;
    if (firestoreDb) return firestoreDb;
    try {
      if (!window.firebase.apps || window.firebase.apps.length === 0) {
        window.firebase.initializeApp(window.SMARTBUS_FIREBASE_CONFIG);
      }
      firestoreDb = window.firebase.firestore();
      return firestoreDb;
    } catch (err) {
      console.warn("Firebase initialization failed, falling back to Local Mode:", err);
      return null;
    }
  }

  function getModeInfo() {
    const fbSync = window.SmartBusFirebaseSync;
    const syncState = fbSync && typeof fbSync.getStatus === "function" ? fbSync.getStatus() : null;
    const db = getFirestoreDb();
    if (db) {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return {
          isFirebase: true,
          badge: "Real GPS (Offline • Pending Sync)",
          description:
            "Device is offline. GPS coordinates save locally and queue for Firestore sync when reconnected."
        };
      }
      if (syncState && syncState.state === "error") {
        return {
          isFirebase: true,
          badge: "Real GPS (Cloud Sync Error)",
          description:
            syncState.lastError ||
            "Unable to sync with Firestore. Check internet connection, Firebase Auth login, and firestore.rules."
        };
      }
      return {
        isFirebase: true,
        badge: "Real GPS + Firestore Live Sync",
        description:
          "Real browser GPS active. Cross-device Firestore real-time synchronization enabled."
      };
    }
    return {
      isFirebase: false,
      badge: "Real GPS (Same Browser Sync)",
      description:
        "Real browser GPS active. Firebase is not configured, so cross-device sync is inactive (updates sync within this browser via localStorage)."
    };
  }

  function formatTimeLabel(ts) {
    const d = ts ? new Date(ts) : new Date();
    return d.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
  }

  function getStoredLocations() {
    const localMap =
      window.SmartBusStore && window.SmartBusStore.getData().busLocations
        ? window.SmartBusStore.getData().busLocations
        : {};
    const merged = Object.assign({}, localMap);
    Object.keys(remoteLocationsCache).forEach(function (busId) {
      const remoteLoc = remoteLocationsCache[busId];
      const localLoc = merged[busId];
      if (
        remoteLoc &&
        (!localLoc || (remoteLoc.timestamp || 0) >= (localLoc.timestamp || 0))
      ) {
        merged[busId] = remoteLoc;
      }
    });
    return merged;
  }

  function getBusLocation(busId) {
    const all = getStoredLocations();
    return all[busId] || null;
  }

  function getRealBusLocation(busId) {
    const loc = getBusLocation(busId);
    if (!loc || loc.source !== "gps") return null;
    if (
      typeof loc.lat !== "number" ||
      isNaN(loc.lat) ||
      typeof loc.lng !== "number" ||
      isNaN(loc.lng)
    ) {
      return null;
    }
    return loc;
  }

  function publishBusLocation(payload) {
    if (!payload || !payload.busId) return null;
    const session =
      window.SmartBusUI && typeof window.SmartBusUI.getAuthSession === "function"
        ? window.SmartBusUI.getAuthSession()
        : null;
    const verifiedDriverId =
      session && session.role === "driver"
        ? session.driverId || ""
        : payload.updatedByDriverId || (session && session.driverId) || "";
    const record = {
      busId: payload.busId,
      routeId: payload.routeId || "",
      lat: Number(payload.lat),
      lng: Number(payload.lng),
      accuracy:
        payload.accuracy != null ? Math.round(Number(payload.accuracy)) : null,
      speedMps:
        typeof payload.speedMps === "number" && !isNaN(payload.speedMps)
          ? payload.speedMps
          : null,
      tripStatus: payload.tripStatus || "In Progress",
      isSharing: payload.isSharing !== false,
      source: payload.source === "gps" ? "gps" : "unknown",
      updatedByDriverId: verifiedDriverId,
      timestamp: payload.timestamp || Date.now(),
      updatedAtLabel: formatTimeLabel(payload.timestamp || Date.now())
    };

    // Persist locally in Store without triggering unrelated fleet diff writes on every GPS tick
    if (window.SmartBusStore) {
      const data = window.SmartBusStore.getData();
      if (!data.busLocations) data.busLocations = {};
      data.busLocations[record.busId] = record;
      window.SmartBusStore.saveData(data, { fromRemote: true, silent: true });
    }

    // Write to Firebase Firestore gpsLocations/{busId} via sync bridge (handles offline queue & error status)
    if (
      window.SmartBusFirebaseSync &&
      typeof window.SmartBusFirebaseSync.publishGpsLocation === "function"
    ) {
      window.SmartBusFirebaseSync.publishGpsLocation(record);
    } else {
      const db = getFirestoreDb();
      if (db) {
        db.collection("gpsLocations")
          .doc(record.busId)
          .set(
            Object.assign({}, record, {
              driverId: record.updatedByDriverId || "",
              latitude: record.lat,
              longitude: record.lng
            }),
            { merge: true }
          )
          .catch(function (err) {
            console.warn("Firestore gpsLocations write error:", err);
          });
      }
    }

    if (broadcastChannel) {
      try {
        broadcastChannel.postMessage({
          type: "busLocationUpdate",
          record: record
        });
      } catch (err) {
        // Ignore channel post errors
      }
    }

    return record;
  }

  function subscribeBusLocations(callback) {
    if (typeof callback !== "function") return function () {};

    const cleanups = [];
    const fbSync = window.SmartBusFirebaseSync;

    if (fbSync && typeof fbSync.onGpsLocationsChange === "function" && fbSync.isConfigured()) {
      // Wait for verified Auth + role-validated realtime sync before reading gpsLocations (M2)
      const unsubGpsBridge = fbSync.onGpsLocationsChange(function (gpsMap, source) {
        if (source === "reset") {
          remoteLocationsCache = {};
          callback(getStoredLocations(), "reset");
          return;
        }
        const map = {};
        Object.keys(gpsMap || {}).forEach(function (busId) {
          const raw = gpsMap[busId];
          if (raw && typeof raw === "object") {
            map[busId] = Object.assign({}, raw, {
              lat: raw.latitude != null ? Number(raw.latitude) : Number(raw.lat),
              lng: raw.longitude != null ? Number(raw.longitude) : Number(raw.lng),
              updatedByDriverId: raw.driverId || raw.updatedByDriverId || ""
            });
          }
        });
        remoteLocationsCache = map;
        callback(getStoredLocations(), source || "firebase");
      });
      cleanups.push(unsubGpsBridge);
    } else {
      const db = fbSync && fbSync.getFirestoreDb ? fbSync.getFirestoreDb() : getFirestoreDb();
      if (
        db &&
        typeof window.firebase !== "undefined" &&
        typeof window.firebase.auth === "function"
      ) {
        let activeSnapshotUnsub = null;
        const authUnsub = window.firebase.auth().onAuthStateChanged(function (fbUser) {
          if (activeSnapshotUnsub) {
            activeSnapshotUnsub();
            activeSnapshotUnsub = null;
          }
          remoteLocationsCache = {};
          if (!fbUser || fbUser.isAnonymous) {
            callback(getStoredLocations(), "reset");
            return;
          }
          activeSnapshotUnsub = db.collection("gpsLocations").onSnapshot(
            function (snapshot) {
              const map = {};
              snapshot.forEach(function (doc) {
                const raw = doc.data();
                if (raw && typeof raw === "object") {
                  map[doc.id] = Object.assign({}, raw, {
                    lat: raw.latitude != null ? Number(raw.latitude) : Number(raw.lat),
                    lng: raw.longitude != null ? Number(raw.longitude) : Number(raw.lng),
                    updatedByDriverId: raw.driverId || raw.updatedByDriverId || ""
                  });
                }
              });
              remoteLocationsCache = map;
              callback(getStoredLocations(), "firebase");
            },
            function (err) {
              console.warn("Firestore gpsLocations snapshot error, using local store:", err);
              callback(getStoredLocations(), "offline");
            }
          );
        });
        cleanups.push(function () {
          if (activeSnapshotUnsub) activeSnapshotUnsub();
          if (typeof authUnsub === "function") authUnsub();
        });
      }
    }

    if (broadcastChannel) {
      const bcHandler = function (event) {
        if (event.data && event.data.type === "busLocationUpdate") {
          callback(getStoredLocations(), "demo");
        }
      };
      broadcastChannel.addEventListener("message", bcHandler);
      cleanups.push(function () {
        broadcastChannel.removeEventListener("message", bcHandler);
      });
    }

    const storageHandler = function (event) {
      if (!window.SmartBusStore) return;
      const activeKey =
        typeof window.SmartBusStore.getActiveStorageKey === "function"
          ? window.SmartBusStore.getActiveStorageKey()
          : window.SmartBusStore.DATA_STORAGE_KEY;
      if (event.key === activeKey) {
        callback(getStoredLocations(), "demo");
      }
    };
    window.addEventListener("storage", storageHandler);
    cleanups.push(function () {
      window.removeEventListener("storage", storageHandler);
    });

    return function () {
      cleanups.forEach(function (fn) {
        if (typeof fn === "function") fn();
      });
    };
  }

  /* ---------------- Browser Geolocation API (Real GPS) ---------------- */
  function startGpsWatch(options) {
    stopGpsWatch();

    const host =
      typeof window !== "undefined" && window.location
        ? window.location.hostname
        : "";
    const isLocalhost =
      host === "localhost" || host === "127.0.0.1" || host === "[::1]";
    if (
      typeof window !== "undefined" &&
      window.isSecureContext === false &&
      !isLocalhost
    ) {
      if (typeof options.onError === "function") {
        options.onError({
          code: "INSECURE_CONTEXT",
          message:
            "Browser GPS requires HTTPS (or localhost). Opening via plain HTTP IP blocks geolocation on mobile and desktop browsers."
        });
      }
      return null;
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.geolocation ||
      typeof navigator.geolocation.watchPosition !== "function"
    ) {
      if (typeof options.onError === "function") {
        options.onError({
          code: "UNSUPPORTED",
          message: "Browser Geolocation API is not available on this device."
        });
      }
      return null;
    }

    if (typeof options.onStatus === "function") {
      options.onStatus("Requesting browser GPS location permission...");
    }

    activeWatchId = navigator.geolocation.watchPosition(
      function (position) {
        const record = publishBusLocation({
          busId: options.busId,
          routeId: options.routeId,
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy,
          speedMps: position.coords.speed,
          tripStatus: "In Progress",
          isSharing: true,
          source: "gps",
          updatedByDriverId: options.driverId || "",
          timestamp: position.timestamp || Date.now()
        });
        if (typeof options.onPosition === "function") {
          options.onPosition(record);
        }
      },
      function (geoError) {
        let code = "UNKNOWN";
        let message = "Unable to retrieve GPS location.";
        if (geoError && geoError.code === 1) {
          code = "PERMISSION_DENIED";
          message =
            "Location permission denied. Please enable location permissions for this site in your browser settings and try Start Trip again.";
        } else if (geoError && geoError.code === 2) {
          code = "POSITION_UNAVAILABLE";
          message =
            "GPS position is unavailable. Ensure device Location/GPS services are turned on.";
        } else if (geoError && geoError.code === 3) {
          code = "TIMEOUT";
          message =
            "GPS location request timed out. Move to an area with better GPS reception and try again.";
        }
        if (typeof options.onError === "function") {
          options.onError({ code: code, message: message, raw: geoError });
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 15000
      }
    );

    return activeWatchId;
  }

  function stopGpsWatch() {
    if (
      activeWatchId !== null &&
      typeof navigator !== "undefined" &&
      navigator.geolocation &&
      typeof navigator.geolocation.clearWatch === "function"
    ) {
      navigator.geolocation.clearWatch(activeWatchId);
    }
    activeWatchId = null;
  }

  /* ---------------- Distance & Honest ETA Calculations ---------------- */
  function haversineKm(lat1, lng1, lat2, lng2) {
    const toRad = function (deg) {
      return (deg * Math.PI) / 180;
    };
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) *
        Math.cos(toRad(lat2)) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  function findNearestStop(route, lat, lng) {
    if (!route || !Array.isArray(route.stopCoords) || route.stopCoords.length === 0) {
      return null;
    }
    let best = null;
    route.stopCoords.forEach(function (stop, idx) {
      const dist = haversineKm(lat, lng, stop.lat, stop.lng);
      if (!best || dist < best.distanceKm) {
        best = {
          index: idx,
          name: stop.name,
          lat: stop.lat,
          lng: stop.lng,
          distanceKm: dist
        };
      }
    });
    return best;
  }

  function calculateHonestEta(busLocation, targetStopCoord, tripStatus) {
    if (
      !busLocation ||
      busLocation.source !== "gps" ||
      typeof busLocation.lat !== "number" ||
      !targetStopCoord
    ) {
      return {
        available: false,
        text: "ETA unavailable (waiting for real GPS / route stop coordinates)"
      };
    }
    const effectiveTripStatus = tripStatus || busLocation.tripStatus || "Idle";
    if (effectiveTripStatus !== "In Progress") {
      return {
        available: false,
        text: "ETA unavailable (trip not started yet)"
      };
    }

    const distanceKm = haversineKm(
      busLocation.lat,
      busLocation.lng,
      targetStopCoord.lat,
      targetStopCoord.lng
    );

    if (distanceKm > 100) {
      return {
        available: false,
        distanceKm: distanceKm,
        text: "ETA unavailable (route stop GPS coordinates not set for this region)"
      };
    }

    if (distanceKm < 0.08) {
      return {
        available: true,
        distanceKm: distanceKm,
        minutes: 0,
        text: "Arriving / At Stop (< 1 min, straight-line distance)"
      };
    }

    const hasLiveSpeed =
      typeof busLocation.speedMps === "number" && busLocation.speedMps > 1.5;
    const speedKmh = hasLiveSpeed ? busLocation.speedMps * 3.6 : 25;
    const minutes = Math.max(1, Math.round((distanceKm / speedKmh) * 60));

    return {
      available: true,
      distanceKm: distanceKm,
      minutes: minutes,
      text:
        "~" +
        minutes +
        " min (" +
        distanceKm.toFixed(2) +
        " km at " +
        Math.round(speedKmh) +
        " km/h" +
        (hasLiveSpeed ? " GPS speed" : " assumed campus speed") +
        "; no live traffic)"
    };
  }

  /* ---------------- Leaflet OpenStreetMap Helpers ---------------- */
  function isLeafletReady() {
    return typeof window !== "undefined" && typeof window.L !== "undefined";
  }

  function renderOfflineFallback(containerEl, message) {
    if (!containerEl) return;
    containerEl.innerHTML =
      '<div class="map-offline-fallback">' +
      '  <div class="map-offline-title">Map Tiles Offline / Unavailable</div>' +
      '  <p class="map-offline-text">' +
      (message ||
        "OpenStreetMap / Leaflet tiles could not be loaded (offline or CDN blocked). Coordinates, route stops, and live status remain active.") +
      "</p>" +
      "</div>";
  }

  function createLeafletMap(containerEl, lat, lng, zoom) {
    if (!containerEl) return null;
    if (!isLeafletReady()) {
      renderOfflineFallback(containerEl);
      return null;
    }
    containerEl.innerHTML = "";
    const hasCoords =
      typeof lat === "number" &&
      !isNaN(lat) &&
      typeof lng === "number" &&
      !isNaN(lng);
    const map = window.L.map(containerEl, {
      zoomControl: true,
      attributionControl: true
    }).setView(
      hasCoords ? [lat, lng] : [20, 0],
      hasCoords ? zoom || 14 : zoom || 2
    );

    const tiles = window.L.tileLayer(
      "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors"
      }
    );
    tiles.addTo(map);
    return map;
  }

  function createBusIcon(busId, variant) {
    if (!isLeafletReady()) return null;
    const v = variant || "idle";
    return window.L.divIcon({
      className: "sb-bus-marker-wrap",
      html:
        '<div class="sb-bus-marker is-' +
        v +
        '">' +
        '<span class="sb-bus-dot"></span>' +
        '<span class="sb-bus-label">' +
        String(busId || "BUS") +
        "</span>" +
        "</div>",
      iconSize: [86, 30],
      iconAnchor: [43, 15],
      popupAnchor: [0, -14]
    });
  }

  function createStopIcon(number, isHighlighted) {
    if (!isLeafletReady()) return null;
    return window.L.divIcon({
      className: "sb-stop-marker-wrap",
      html:
        '<div class="sb-stop-marker ' +
        (isHighlighted ? "is-pickup" : "") +
        '">' +
        String(number) +
        "</div>",
      iconSize: [24, 24],
      iconAnchor: [12, 12],
      popupAnchor: [0, -12]
    });
  }

  window.SmartBusLiveTracker = {
    isFirebaseConfigured: isFirebaseConfigured,
    getModeInfo: getModeInfo,
    formatTimeLabel: formatTimeLabel,
    getStoredLocations: getStoredLocations,
    getBusLocation: getBusLocation,
    getRealBusLocation: getRealBusLocation,
    publishBusLocation: publishBusLocation,
    subscribeBusLocations: subscribeBusLocations,
    startGpsWatch: startGpsWatch,
    stopGpsWatch: stopGpsWatch,
    haversineKm: haversineKm,
    findNearestStop: findNearestStop,
    calculateHonestEta: calculateHonestEta,
    isLeafletReady: isLeafletReady,
    renderOfflineFallback: renderOfflineFallback,
    createLeafletMap: createLeafletMap,
    createBusIcon: createBusIcon,
    createStopIcon: createStopIcon
  };
})();
