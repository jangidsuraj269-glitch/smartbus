/* ==========================================================================
   Smart Bus - Phase 1 Demo Data Store (localStorage)
   Includes Emergency Bus Reallocation Engine & Multi-Portal Persistence.
   NOTE: Phase 2 will replace localStorage with Firebase Firestore.
   ========================================================================== */

(function () {
  "use strict";

  const DATA_STORAGE_KEY = "smartbus_phase1_demo_data_v1";

  function getTodayKey() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + d;
  }

  function formatDateTimeNow() {
    const d = new Date();
    return (
      d.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" }) +
      ", " +
      d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    );
  }

  function createDefaultData() {
    const today = getTodayKey();
    return {
      buses: [
        {
          id: "BUS-101",
          regNumber: "KA-01-SB-101",
          totalSeats: 40,
          routeId: "R-1",
          driverId: "DRV-101",
          status: "Active",
          departureTime: "07:30 AM",
          arrivalTime: "08:20 AM",
          scheduleStatus: "On Time"
        },
        {
          id: "BUS-102",
          regNumber: "KA-01-SB-102",
          totalSeats: 35,
          routeId: "R-2",
          driverId: "DRV-102",
          status: "Active",
          departureTime: "07:25 AM",
          arrivalTime: "08:25 AM",
          scheduleStatus: "On Time"
        },
        {
          id: "BUS-103",
          regNumber: "KA-01-SB-103",
          totalSeats: 45,
          routeId: "R-3",
          driverId: "DRV-103",
          status: "Standby",
          departureTime: "07:35 AM",
          arrivalTime: "08:20 AM",
          scheduleStatus: "Not Started"
        }
      ],
      drivers: [
        {
          id: "DRV-101",
          loginId: "driver01",
          name: "Rajesh Kumar",
          phone: "+91 98765 43210",
          licenseNumber: "DL-KA01-2021-8841",
          assignedBusId: "BUS-101"
        },
        {
          id: "DRV-102",
          loginId: "driver02",
          name: "Suresh Nair",
          phone: "+91 98765 43211",
          licenseNumber: "DL-KA01-2020-7723",
          assignedBusId: "BUS-102"
        },
        {
          id: "DRV-103",
          loginId: "driver03",
          name: "Anil Menon",
          phone: "+91 98765 43212",
          licenseNumber: "DL-KA01-2022-6619",
          assignedBusId: "BUS-103"
        }
      ],
      routes: [
        {
          id: "R-1",
          name: "North Campus Express",
          stops: [
            "North Gate Terminal (07:30 AM)",
            "City Central Plaza (07:45 AM)",
            "Green Park Junction (08:00 AM)",
            "College Main Block (08:20 AM)"
          ],
          stopCoords: [
            { name: "North Gate Terminal (07:30 AM)", lat: 13.0098, lng: 77.5695 },
            { name: "City Central Plaza (07:45 AM)", lat: 12.9932, lng: 77.5812 },
            { name: "Green Park Junction (08:00 AM)", lat: 12.9815, lng: 77.5904 },
            { name: "College Main Block (08:20 AM)", lat: 12.9716, lng: 77.5946 }
          ]
        },
        {
          id: "R-2",
          name: "South City Shuttle",
          stops: [
            "South Railway Circle (07:25 AM)",
            "Lakeview Avenue (07:45 AM)",
            "City Central Plaza (08:05 AM)",
            "College Main Block (08:25 AM)"
          ],
          stopCoords: [
            { name: "South Railway Circle (07:25 AM)", lat: 12.9421, lng: 77.5752 },
            { name: "Lakeview Avenue (07:45 AM)", lat: 12.9568, lng: 77.5861 },
            { name: "City Central Plaza (08:05 AM)", lat: 12.9932, lng: 77.5812 },
            { name: "College Main Block (08:25 AM)", lat: 12.9716, lng: 77.5946 }
          ]
        },
        {
          id: "R-3",
          name: "East Metro Reserve",
          stops: [
            "East Metro Station (07:35 AM)",
            "Library Square (07:55 AM)",
            "College Main Block (08:20 AM)"
          ],
          stopCoords: [
            { name: "East Metro Station (07:35 AM)", lat: 12.9784, lng: 77.6408 },
            { name: "Library Square (07:55 AM)", lat: 12.9752, lng: 77.6145 },
            { name: "College Main Block (08:20 AM)", lat: 12.9716, lng: 77.5946 }
          ]
        }
      ],
      students: [
        {
          id: "STU-101",
          loginId: "student01",
          name: "Aarav Sharma",
          phone: "+91 91234 56701",
          busId: "BUS-101",
          temporaryReallocation: null,
          pickupStop: "City Central Plaza (07:45 AM)",
          totalFee: 12000,
          paidFee: 8000,
          installments: [
            {
              label: "Installment 1 (Semester Start)",
              amount: 8000,
              dueDate: "2026-08-10",
              status: "Paid"
            },
            {
              label: "Installment 2 (Mid-Semester)",
              amount: 4000,
              dueDate: "2026-12-15",
              status: "Due"
            }
          ],
          confirmation: {
            date: today,
            status: "YES",
            pickedUp: false
          }
        },
        {
          id: "STU-102",
          loginId: "student02",
          name: "Priya Patel",
          phone: "+91 91234 56702",
          busId: "BUS-101",
          temporaryReallocation: null,
          pickupStop: "North Gate Terminal (07:30 AM)",
          totalFee: 12000,
          paidFee: 12000,
          installments: [
            {
              label: "Full Annual Pass",
              amount: 12000,
              dueDate: "2026-08-10",
              status: "Paid"
            }
          ],
          confirmation: {
            date: today,
            status: "YES",
            pickedUp: true
          }
        },
        {
          id: "STU-103",
          loginId: "student03",
          name: "Rohan Verma",
          phone: "+91 91234 56703",
          busId: "BUS-101",
          temporaryReallocation: null,
          pickupStop: "Green Park Junction (08:00 AM)",
          totalFee: 12000,
          paidFee: 6000,
          installments: [
            {
              label: "Installment 1",
              amount: 6000,
              dueDate: "2026-08-10",
              status: "Paid"
            },
            {
              label: "Installment 2",
              amount: 6000,
              dueDate: "2026-12-15",
              status: "Due"
            }
          ],
          confirmation: {
            date: today,
            status: "YES",
            pickedUp: false
          }
        },
        {
          id: "STU-104",
          loginId: "student04",
          name: "Meera Iyer",
          phone: "+91 91234 56704",
          busId: "BUS-102",
          temporaryReallocation: null,
          pickupStop: "Lakeview Avenue (07:45 AM)",
          totalFee: 11000,
          paidFee: 11000,
          installments: [
            {
              label: "Full Semester Fee",
              amount: 11000,
              dueDate: "2026-08-10",
              status: "Paid"
            }
          ],
          confirmation: {
            date: today,
            status: "NO",
            pickedUp: false
          }
        }
      ],
      trips: {
        "BUS-101": {
          status: "Idle",
          activeStopIndex: 0,
          startedAt: null,
          endedAt: null
        },
        "BUS-102": {
          status: "Idle",
          activeStopIndex: 0,
          startedAt: null,
          endedAt: null
        },
        "BUS-103": {
          status: "Idle",
          activeStopIndex: 0,
          startedAt: null,
          endedAt: null
        }
      },
      busLocations: {},
      notifications: [
        {
          id: "NOTIF-1",
          title: "Morning Bus Timing Reminder (Demo)",
          message:
            "Students are requested to arrive at their pickup stop 5 minutes before scheduled departure.",
          targetRole: "all",
          author: "Transport Authority",
          createdAt: "Today, 07:00 AM"
        },
        {
          id: "NOTIF-2",
          title: "Semester Transport Fee Window (Demo)",
          message:
            "Second installment demo records are due by December 15. Check your Fee Status card for details.",
          targetRole: "student",
          author: "Transport Authority",
          createdAt: "Yesterday, 04:30 PM"
        },
        {
          id: "NOTIF-3",
          title: "Daily Trip Log Reminder (Demo)",
          message:
            "Drivers must use START RIDE before departing the terminal and END RIDE upon campus arrival.",
          targetRole: "driver",
          author: "Transport Authority",
          createdAt: "Yesterday, 02:15 PM"
        }
      ],
      emergencies: [
        {
          id: "EMG-1001",
          busId: "BUS-102",
          driverId: "DRV-102",
          driverName: "Suresh Nair",
          type: "Bus Breakdown",
          location: "Lakeview Avenue Signal",
          description:
            "Sample Resolved Case: Minor radiator coolant warning resolved at depot; standby bus BUS-103 was placed on alert.",
          passengerCount: 1,
          status: "Resolved",
          rejectedBusIds: [],
          assignedBuses: [
            {
              busId: "BUS-103",
              driverId: "DRV-103",
              driverName: "Anil Menon",
              driverPhone: "+91 98765 43212",
              allocatedCount: 1
            }
          ],
          createdAt: "Yesterday, 07:50 AM",
          resolvedAt: "Yesterday, 08:15 AM",
          resolutionNote: "Coolant hose replaced; BUS-102 cleared for normal service."
        }
      ],
      qrPayment: {
        upiId: "smartbus.demo@collegebank",
        accountName: "College Transport Department (Demo)",
        note: "Phase 1 Placeholder QR: Official Transport Department QR code and payment gateway verification will be added later."
      }
    };
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function getActiveAuthSession() {
    if (
      typeof window !== "undefined" &&
      window.SmartBusUI &&
      typeof window.SmartBusUI.getAuthSession === "function"
    ) {
      return window.SmartBusUI.getAuthSession();
    }
    return null;
  }

  function getActiveStorageKey() {
    const session = getActiveAuthSession();
    if (session && session.uid) {
      if (
        typeof window !== "undefined" &&
        window.SmartBusFirebaseSync &&
        typeof window.SmartBusFirebaseSync.getCacheStorageKey === "function"
      ) {
        const scopedKey = window.SmartBusFirebaseSync.getCacheStorageKey(session.uid);
        if (scopedKey) return scopedKey;
      }
      return "smartbus_cache_" + session.uid;
    }
    return DATA_STORAGE_KEY;
  }

  function isCloudModeActive() {
    return !!(
      typeof window !== "undefined" &&
      window.SMARTBUS_FIREBASE_CONFIG &&
      window.SMARTBUS_FIREBASE_CONFIG.projectId
    );
  }

  function createEmptyStoreSkeleton() {
    return {
      buses: [],
      drivers: [],
      routes: [],
      students: [],
      trips: {},
      busLocations: {},
      notifications: [],
      emergencies: [],
      qrPayment: {
        upiId: "",
        accountName: "",
        note: ""
      }
    };
  }

  function getData() {
    const defaults = createDefaultData();
    const storageKey = getActiveStorageKey();
    const session = getActiveAuthSession();
    const cloudSession = isCloudModeActive() && session && session.uid;
    const fallback = cloudSession ? createEmptyStoreSkeleton() : defaults;
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) {
        if (cloudSession) {
          // Never substitute sample starter defaults when cloud UID cache is empty
          return createEmptyStoreSkeleton();
        }
        saveData(defaults, { fromRemote: true, silent: true });
        return defaults;
      }
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") {
        if (cloudSession) {
          return createEmptyStoreSkeleton();
        }
        saveData(defaults, { fromRemote: true, silent: true });
        return defaults;
      }
      const buses = (Array.isArray(parsed.buses) ? parsed.buses : fallback.buses).map(
        function (b) {
          return Object.assign(
            {
              departureTime: "07:30 AM",
              arrivalTime: "08:20 AM",
              scheduleStatus: b.status === "Active" ? "On Time" : "Not Started"
            },
            b
          );
        }
      );
      const students = (
        Array.isArray(parsed.students) ? parsed.students : fallback.students
      ).map(function (st) {
        return Object.assign({ temporaryReallocation: null }, st);
      });
      const routes = (
        Array.isArray(parsed.routes) ? parsed.routes : fallback.routes
      ).map(function (rt) {
        if (Array.isArray(rt.stopCoords) && rt.stopCoords.length > 0) {
          return rt;
        }
        const defRoute = defaults.routes.find(function (dr) {
          return dr.id === rt.id;
        });
        return Object.assign(
          {
            stopCoords: defRoute
              ? defRoute.stopCoords
              : (rt.stops || []).map(function (s, idx) {
                  return {
                    name: s,
                    lat: 12.9716 + idx * 0.008,
                    lng: 77.5946 + idx * 0.006
                  };
                })
          },
          rt
        );
      });
      return {
        buses: buses,
        drivers: Array.isArray(parsed.drivers) ? parsed.drivers : fallback.drivers,
        routes: routes,
        students: students,
        trips: parsed.trips && typeof parsed.trips === "object" ? parsed.trips : fallback.trips,
        busLocations:
          parsed.busLocations && typeof parsed.busLocations === "object"
            ? parsed.busLocations
            : fallback.busLocations,
        notifications: Array.isArray(parsed.notifications)
          ? parsed.notifications
          : fallback.notifications,
        emergencies: Array.isArray(parsed.emergencies)
          ? parsed.emergencies
          : fallback.emergencies,
        qrPayment:
          parsed.qrPayment && typeof parsed.qrPayment === "object"
            ? parsed.qrPayment
            : fallback.qrPayment,
        _cloudHydrated: !!parsed._cloudHydrated
      };
    } catch (error) {
      console.warn("Unable to read demo data from localStorage:", error);
      return fallback;
    }
  }

  const dataListeners = [];

  function subscribe(callback) {
    if (typeof callback !== "function") return function () {};
    dataListeners.push(callback);
    return function () {
      const idx = dataListeners.indexOf(callback);
      if (idx !== -1) dataListeners.splice(idx, 1);
    };
  }

  function notifyDataListeners(data, source) {
    dataListeners.forEach(function (fn) {
      try {
        fn(data, source);
      } catch (err) {
        console.warn("Store subscriber error:", err);
      }
    });
  }

  function saveData(data, options) {
    const fromRemote = !!(options && options.fromRemote);
    const session = getActiveAuthSession();
    const cloudMode = isCloudModeActive();
    const fbSync =
      typeof window !== "undefined" ? window.SmartBusFirebaseSync : null;

    if (!fromRemote && cloudMode && session) {
      if (session.offlineUnverified) {
        if (
          typeof window !== "undefined" &&
          window.SmartBusUI &&
          typeof window.SmartBusUI.showToast === "function"
        ) {
          window.SmartBusUI.showToast(
            "Offline unverified mode is read-only. Reconnect and sign in to save changes.",
            "error"
          );
        }
        return false;
      }
      if (
        session.role === "authority" &&
        fbSync &&
        typeof fbSync.canAuthoritySave === "function" &&
        !fbSync.canAuthoritySave(options)
      ) {
        if (
          typeof window !== "undefined" &&
          window.SmartBusUI &&
          typeof window.SmartBusUI.showToast === "function"
        ) {
          window.SmartBusUI.showToast(
            "Waiting for initial Firestore sync before Authority changes can be saved on this device.",
            "error"
          );
        }
        return false;
      }
    }

    const storageKey = getActiveStorageKey();
    let prevData = null;
    try {
      const rawPrev = localStorage.getItem(storageKey);
      prevData = rawPrev ? JSON.parse(rawPrev) : null;
    } catch (err) {
      prevData = null;
    }

    try {
      localStorage.setItem(storageKey, JSON.stringify(data));
    } catch (error) {
      console.warn("Unable to save demo data to localStorage:", error);
    }

    if (!options || !options.silent) {
      notifyDataListeners(data, fromRemote ? "remote" : "local");
    }

    if (!fromRemote && fbSync && typeof fbSync.syncDataDiff === "function") {
      fbSync.syncDataDiff(prevData, data, options);
    }
    return true;
  }

  function applyRemoteData(nextData) {
    if (!nextData || typeof nextData !== "object") return;
    saveData(nextData, { fromRemote: true });
  }

  function resetData() {
    const session = getActiveAuthSession();
    if (isCloudModeActive()) {
      if (!session || session.role !== "authority" || session.offlineUnverified) {
        console.warn("Only verified online/hydrated Authority accounts may overwrite fleet defaults.");
        return getData();
      }
      const fbSync =
        typeof window !== "undefined" ? window.SmartBusFirebaseSync : null;
      if (
        fbSync &&
        typeof fbSync.isInitialSnapshotReady === "function" &&
        !fbSync.isInitialSnapshotReady()
      ) {
        console.warn("Blocked Authority resetData() before initial Firestore snapshots loaded.");
        return getData();
      }
    }
    const seed = createDefaultData();
    seed._cloudHydrated = true;
    saveData(seed, { fullSync: true });
    return seed;
  }

  function getStudentConfirmationForToday(student) {
    const today = getTodayKey();
    if (!student || !student.confirmation || student.confirmation.date !== today) {
      return "PENDING";
    }
    return student.confirmation.status || "PENDING";
  }

  function isStudentPickedUpToday(student) {
    const today = getTodayKey();
    if (!student || !student.confirmation || student.confirmation.date !== today) {
      return false;
    }
    return !!student.confirmation.pickedUp;
  }

  function getEffectiveBusIdForStudent(student) {
    if (!student) return "";
    if (
      student.temporaryReallocation &&
      student.temporaryReallocation.replacementBusId
    ) {
      return student.temporaryReallocation.replacementBusId;
    }
    return student.busId || "";
  }

  function setStudentConfirmation(studentId, choice) {
    const data = getData();
    const student = data.students.find(function (s) {
      return s.id === studentId || s.loginId === studentId;
    });
    if (!student) return null;

    const prevPickedUp = isStudentPickedUpToday(student);
    student.confirmation = {
      date: getTodayKey(),
      status: choice === "YES" ? "YES" : "NO",
      pickedUp: choice === "YES" ? prevPickedUp : false
    };
    saveData(data);
    return student;
  }

  function toggleStudentPickedUp(studentId) {
    const data = getData();
    const student = data.students.find(function (s) {
      return s.id === studentId || s.loginId === studentId;
    });
    if (!student) return null;

    const today = getTodayKey();
    const currentStatus = getStudentConfirmationForToday(student);
    if (currentStatus !== "YES") {
      return null;
    }
    student.confirmation = {
      date: today,
      status: "YES",
      pickedUp: !isStudentPickedUpToday(student)
    };
    saveData(data);
    return student;
  }

  function getBusSummaryFromData(data, busId) {
    const bus = data.buses.find(function (b) {
      return b.id === busId;
    });
    if (!bus) return null;

    const driver = data.drivers.find(function (d) {
      return d.id === bus.driverId || d.assignedBusId === bus.id;
    });
    const route = data.routes.find(function (r) {
      return r.id === bus.routeId;
    });
    const passengers = data.students.filter(function (s) {
      return getEffectiveBusIdForStudent(s) === bus.id;
    });
    const confirmedPassengers = passengers.filter(function (s) {
      return getStudentConfirmationForToday(s) === "YES";
    });
    const pickedUpPassengers = confirmedPassengers.filter(function (s) {
      return isStudentPickedUpToday(s);
    });
    const tempReassignedPassengers = passengers.filter(function (s) {
      return (
        s.temporaryReallocation &&
        s.temporaryReallocation.replacementBusId === bus.id
      );
    });
    const trip = (data.trips && data.trips[bus.id]) || {
      status: "Idle",
      activeStopIndex: 0,
      startedAt: null,
      endedAt: null
    };

    const totalSeats = Number(bus.totalSeats) || 0;
    let confirmedCount = confirmedPassengers.length;
    const pickedUpCount = pickedUpPassengers.length;
    let vacantSeats = Math.max(0, totalSeats - confirmedCount);

    // When a Student has only their own scoped student doc loaded, read fleet seat counts from busAllocations
    const session = getActiveAuthSession();
    if (
      session &&
      session.role === "student" &&
      typeof window !== "undefined" &&
      window.SmartBusFirebaseSync &&
      typeof window.SmartBusFirebaseSync.getBusAllocationsSnapshot === "function"
    ) {
      const allocs = window.SmartBusFirebaseSync.getBusAllocationsSnapshot();
      const alloc = Array.isArray(allocs)
        ? allocs.find(function (a) {
            return a.id === bus.id || a.busId === bus.id;
          })
        : null;
      if (alloc && typeof alloc.confirmedCount === "number") {
        let count = Number(alloc.confirmedCount);
        const myStudent = data.students.find(function (s) {
          return s.id === session.studentId;
        });
        if (
          myStudent &&
          getEffectiveBusIdForStudent(myStudent) === bus.id &&
          Array.isArray(alloc.confirmedStudentIds)
        ) {
          const inAlloc = alloc.confirmedStudentIds.indexOf(myStudent.id) !== -1;
          const isLocalYes = getStudentConfirmationForToday(myStudent) === "YES";
          if (isLocalYes && !inAlloc) count += 1;
          else if (!isLocalYes && inAlloc) count = Math.max(0, count - 1);
        }
        confirmedCount = Math.max(0, count);
        vacantSeats = Math.max(0, totalSeats - confirmedCount);
      }
    }

    return {
      bus: bus,
      driver: driver || null,
      route: route || null,
      passengers: passengers,
      confirmedPassengers: confirmedPassengers,
      confirmedCount: confirmedCount,
      pickedUpCount: pickedUpCount,
      tempReassignedCount: tempReassignedPassengers.length,
      totalSeats: totalSeats,
      vacantSeats: vacantSeats,
      trip: trip
    };
  }

  function getBusSummary(busId) {
    return getBusSummaryFromData(getData(), busId);
  }

  function addNotificationRecord(data, payload) {
    if (!Array.isArray(data.notifications)) data.notifications = [];
    data.notifications.unshift({
      id: generateId("NOTIF"),
      title: payload.title,
      message: payload.message,
      targetRole: payload.targetRole || "authority",
      category: payload.category || "general",
      author: payload.author || "Smart Bus System",
      createdAt: formatDateTimeNow(),
      createdAtMs: Date.now()
    });
  }

  function getNotificationsForRole(role) {
    const data = getData();
    return (data.notifications || []).filter(function (n) {
      if (role === "authority") return true;
      return n.targetRole === "all" || n.targetRole === role;
    });
  }

  function generateId(prefix) {
    return prefix + "-" + Math.floor(1000 + Math.random() * 9000);
  }

  function formatNowLabel() {
    const d = new Date();
    return (
      "Today, " +
      d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    );
  }

  /* ------------------------------------------------------------------------
     EMERGENCY REALLOCATION ENGINE
     ------------------------------------------------------------------------ */
  function isBusUnavailableForReplacement(bus) {
    if (!bus) return true;
    const st = String(bus.status || "").toLowerCase();
    return st === "emergency" || st === "maintenance" || st === "unavailable";
  }

  function evaluateRouteCompatibility(brokenRoute, candidateRoute, candidateBus) {
    if (!brokenRoute || !candidateRoute) {
      if (candidateBus && candidateBus.status === "Standby") {
        return { score: 2, label: "Standby Reserve Bus" };
      }
      return { score: 1, label: "Alternate Route" };
    }
    if (brokenRoute.id === candidateRoute.id) {
      return { score: 4, label: "Exact Same Route" };
    }

    const brokenStops = (brokenRoute.stops || []).map(function (s) {
      return s.split("(")[0].trim().toLowerCase();
    });
    const candStops = (candidateRoute.stops || []).map(function (s) {
      return s.split("(")[0].trim().toLowerCase();
    });

    const sharedStops = brokenStops.filter(function (st) {
      return st && st !== "college main block" && candStops.indexOf(st) !== -1;
    });

    if (sharedStops.length > 0) {
      return {
        score: 3,
        label: "Compatible (" + sharedStops.length + " shared stop)",
        sharedStops: sharedStops
      };
    }

    if (candidateBus && candidateBus.status === "Standby") {
      return { score: 2, label: "Standby Reserve (College Corridor)" };
    }

    return { score: 1, label: "Alternate Campus Route" };
  }

  function reportEmergency(payload) {
    const data = getData();
    const bus = data.buses.find(function (b) {
      return b.id === payload.busId;
    });
    const summary = bus ? getBusSummaryFromData(data, bus.id) : null;
    const confirmedCount = summary ? summary.confirmedCount : 0;
    const passengerCount =
      typeof payload.passengerCount === "number"
        ? payload.passengerCount
        : confirmedCount;

    if (bus) {
      bus.status = "Emergency";
      bus.scheduleStatus = "Delayed";
    }

    const emergency = {
      id: generateId("EMG"),
      busId: payload.busId,
      driverId: payload.driverId || "",
      driverName: payload.driverName || "Demo Driver",
      type: payload.type,
      location: payload.location || "Location not specified",
      description: payload.description,
      passengerCount: passengerCount,
      status: "Pending",
      rejectedBusIds: [],
      assignedBuses: [],
      createdAt: formatDateTimeNow(),
      createdAtMs: Date.now(),
      resolvedAt: null,
      resolutionNote: ""
    };

    if (!Array.isArray(data.emergencies)) data.emergencies = [];
    data.emergencies.unshift(emergency);

    addNotificationRecord(data, {
      title: "New Emergency Reported (" + emergency.id + ")",
      message:
        emergency.driverName +
        " reported " +
        emergency.type +
        " on " +
        emergency.busId +
        " (" +
        emergency.passengerCount +
        " confirmed passengers).",
      targetRole: "authority",
      category: "emergency",
      author: emergency.driverName
    });

    saveData(data);
    return emergency;
  }

  function getEmergencyRecommendations(emergencyId) {
    const data = getData();
    const emg = (data.emergencies || []).find(function (e) {
      return e.id === emergencyId;
    });
    if (!emg) return null;

    const brokenSummary = getBusSummaryFromData(data, emg.busId);
    const brokenRoute = brokenSummary ? brokenSummary.route : null;
    const affectedStudents = data.students.filter(function (s) {
      return (
        s.busId === emg.busId &&
        getStudentConfirmationForToday(s) !== "NO"
      );
    });
    const confirmedAffectedCount = affectedStudents.filter(function (s) {
      return getStudentConfirmationForToday(s) === "YES";
    }).length;
    const neededSeats = Math.max(confirmedAffectedCount, Number(emg.passengerCount) || 0);
    const rejectedSet = new Set(emg.rejectedBusIds || []);

    const candidates = [];
    data.buses.forEach(function (b) {
      if (b.id === emg.busId) return;
      if (isBusUnavailableForReplacement(b)) return;
      if (rejectedSet.has(b.id)) return;

      const candSummary = getBusSummaryFromData(data, b.id);
      if (!candSummary) return;

      const compat = evaluateRouteCompatibility(
        brokenRoute,
        candSummary.route,
        b
      );
      const vacant = candSummary.vacantSeats;
      const enoughForAll = vacant >= neededSeats;

      let reason = "";
      if (enoughForAll) {
        reason =
          compat.label +
          " with " +
          vacant +
          " vacant seats (sufficient for all " +
          neededSeats +
          " affected passengers)";
      } else {
        reason =
          compat.label +
          " with " +
          vacant +
          " vacant seats (partial capacity only; short by " +
          (neededSeats - vacant) +
          ")";
      }
      if (candSummary.driver) {
        reason += " • Driver " + candSummary.driver.name + " assigned.";
      }

      candidates.push({
        busId: b.id,
        regNumber: b.regNumber,
        busStatus: b.status,
        driverId: candSummary.driver ? candSummary.driver.id : "",
        driverName: candSummary.driver ? candSummary.driver.name : "Unassigned",
        driverPhone: candSummary.driver ? candSummary.driver.phone : "N/A",
        totalSeats: candSummary.totalSeats,
        currentPassengers: candSummary.confirmedCount,
        vacantSeats: vacant,
        routeId: candSummary.route ? candSummary.route.id : "",
        routeName: candSummary.route ? candSummary.route.name : "Unassigned",
        compatibilityScore: compat.score,
        compatibilityLabel: compat.label,
        sufficientForAll: enoughForAll,
        reason: reason
      });
    });

    // Sort: single-bus sufficient first -> compatibility score -> highest vacant seats
    candidates.sort(function (a, b) {
      if (a.sufficientForAll !== b.sufficientForAll) {
        return a.sufficientForAll ? -1 : 1;
      }
      if (b.compatibilityScore !== a.compatibilityScore) {
        return b.compatibilityScore - a.compatibilityScore;
      }
      return b.vacantSeats - a.vacantSeats;
    });

    const singleBusRecommendations = candidates.filter(function (c) {
      return c.sufficientForAll;
    });

    // Build multi-bus combinations if no single bus has sufficient seats
    let multiBusPlan = null;
    if (singleBusRecommendations.length === 0 && neededSeats > 0) {
      const sortedForSplit = candidates
        .filter(function (c) {
          return c.vacantSeats > 0;
        })
        .slice()
        .sort(function (a, b) {
          if (b.compatibilityScore !== a.compatibilityScore) {
            return b.compatibilityScore - a.compatibilityScore;
          }
          return b.vacantSeats - a.vacantSeats;
        });

      const combo = [];
      let remaining = neededSeats;
      for (let i = 0; i < sortedForSplit.length && remaining > 0; i++) {
        const c = sortedForSplit[i];
        const take = Math.min(c.vacantSeats, remaining);
        if (take > 0) {
          combo.push({
            busId: c.busId,
            regNumber: c.regNumber,
            driverName: c.driverName,
            driverPhone: c.driverPhone,
            routeName: c.routeName,
            vacantSeats: c.vacantSeats,
            allocatedCount: take
          });
          remaining -= take;
        }
      }

      const totalAvailableFleetSeats = sortedForSplit.reduce(function (sum, c) {
        return sum + c.vacantSeats;
      }, 0);

      multiBusPlan = {
        possible: remaining === 0,
        totalAvailableFleetSeats: totalAvailableFleetSeats,
        shortage: Math.max(0, remaining),
        allocations: combo
      };
    }

    return {
      emergency: emg,
      neededSeats: neededSeats,
      affectedStudentsCount: affectedStudents.length,
      singleBusRecommendations: singleBusRecommendations,
      allCandidates: candidates,
      multiBusPlan: multiBusPlan
    };
  }

  function markEmergencyReviewing(emergencyId) {
    const data = getData();
    const emg = (data.emergencies || []).find(function (e) {
      return e.id === emergencyId;
    });
    if (!emg) return null;

    if (emg.status === "Pending") {
      emg.status = "Reviewing";
      const rec = getEmergencyRecommendations(emergencyId);
      const recSummary =
        rec && rec.singleBusRecommendations.length
          ? "Recommended bus: " + rec.singleBusRecommendations[0].busId
          : "Multi-bus combination or manual check needed";
      addNotificationRecord(data, {
        title: "Replacement Recommendation Generated (" + emg.id + ")",
        message:
          "System reviewed " +
          emg.busId +
          " (" +
          emg.passengerCount +
          " passengers). " +
          recSummary +
          ".",
        targetRole: "authority",
        category: "recommendation",
        author: "Smart Bus Recommender"
      });
      saveData(data);
    }
    return emg;
  }

  function rejectRecommendation(emergencyId, busId) {
    const data = getData();
    const emg = (data.emergencies || []).find(function (e) {
      return e.id === emergencyId;
    });
    if (!emg) return null;
    if (!Array.isArray(emg.rejectedBusIds)) emg.rejectedBusIds = [];
    if (emg.rejectedBusIds.indexOf(busId) === -1) {
      emg.rejectedBusIds.push(busId);
    }
    if (emg.status === "Pending") emg.status = "Reviewing";
    saveData(data);
    return emg;
  }

  function approveEmergencyReallocation(emergencyId, busIds) {
    const data = getData();
    const emg = (data.emergencies || []).find(function (e) {
      return e.id === emergencyId;
    });
    if (!emg) return { ok: false, message: "Emergency case not found." };

    const uniqueBusIds = [];
    (busIds || []).forEach(function (id) {
      if (id && id !== emg.busId && uniqueBusIds.indexOf(id) === -1) {
        uniqueBusIds.push(id);
      }
    });

    if (uniqueBusIds.length === 0) {
      return { ok: false, message: "Select at least one valid replacement bus." };
    }

    // Clear any previous temporary reallocations tied to this emergency first
    data.students.forEach(function (st) {
      if (
        st.temporaryReallocation &&
        st.temporaryReallocation.emergencyId === emg.id
      ) {
        st.temporaryReallocation = null;
      }
    });

    // Gather affected students on the emergency bus (YES confirmed first, then PENDING)
    const affectedYes = data.students.filter(function (s) {
      return (
        s.busId === emg.busId && getStudentConfirmationForToday(s) === "YES"
      );
    });
    const affectedPending = data.students.filter(function (s) {
      return (
        s.busId === emg.busId && getStudentConfirmationForToday(s) === "PENDING"
      );
    });
    const orderedStudents = affectedYes.concat(affectedPending);

    // Validate replacement buses & available seats
    const targets = [];
    let totalVacantAvailable = 0;
    for (let i = 0; i < uniqueBusIds.length; i++) {
      const bId = uniqueBusIds[i];
      const busObj = data.buses.find(function (b) {
        return b.id === bId;
      });
      if (!busObj || isBusUnavailableForReplacement(busObj)) {
        return {
          ok: false,
          message: "Bus " + bId + " is unavailable for replacement."
        };
      }
      const summary = getBusSummaryFromData(data, bId);
      if (!summary || summary.vacantSeats <= 0) {
        return {
          ok: false,
          message: "Bus " + bId + " has 0 vacant seats."
        };
      }
      totalVacantAvailable += summary.vacantSeats;
      targets.push({
        bus: busObj,
        summary: summary,
        remainingVacant: summary.vacantSeats,
        allocatedCount: 0
      });
    }

    // Enforce strict seat capacity: confirmed YES riders MUST fit within totalVacantAvailable
    if (totalVacantAvailable < affectedYes.length) {
      return {
        ok: false,
        message:
          "Capacity exceeded: Selected bus(es) only have " +
          totalVacantAvailable +
          " vacant seats, but " +
          affectedYes.length +
          " confirmed passengers require seats."
      };
    }

    // Distribute students across target buses respecting vacantSeats strictly
    let busCursor = 0;
    let reassignedCount = 0;
    const today = getTodayKey();
    orderedStudents.forEach(function (st) {
      const isConfirmed = getStudentConfirmationForToday(st) === "YES";
      // Find a target with remainingVacant > 0
      let chosen = null;
      for (let attempt = 0; attempt < targets.length; attempt++) {
        const candidate = targets[(busCursor + attempt) % targets.length];
        if (candidate.remainingVacant > 0) {
          chosen = candidate;
          busCursor = (busCursor + attempt) % targets.length;
          break;
        }
      }
      if (!chosen) return;

      const driver = chosen.summary.driver;
      const route = chosen.summary.route;
      if (!st.confirmation || st.confirmation.date !== today) {
        st.confirmation = {
          date: today,
          status: "PENDING",
          pickedUp: false
        };
      }
      st.temporaryReallocation = {
        emergencyId: emg.id,
        originalBusId: emg.busId,
        replacementBusId: chosen.bus.id,
        replacementDriverId: driver ? driver.id : "",
        replacementDriverName: driver ? driver.name : "Standby Driver",
        replacementDriverPhone: driver ? driver.phone : "",
        pickupInfo:
          (route ? route.name + " • " : "") +
          "Board " +
          chosen.bus.id +
          " at " +
          (st.pickupStop || "your scheduled stop") +
          " (Departure: " +
          (chosen.bus.departureTime || "07:30 AM") +
          ")",
        assignedAt: formatDateTimeNow()
      };

      if (isConfirmed) {
        chosen.remainingVacant -= 1;
      }
      chosen.allocatedCount += 1;
      reassignedCount += 1;
    });

    // Update broken bus to Unavailable and ensure replacement bus(es) are Active
    const brokenBus = data.buses.find(function (b) {
      return b.id === emg.busId;
    });
    if (brokenBus) {
      brokenBus.status = "Unavailable";
      brokenBus.scheduleStatus = "Delayed";
    }

    emg.assignedBuses = targets
      .filter(function (t) {
        return t.allocatedCount > 0;
      })
      .map(function (t) {
        if (t.bus.status === "Standby") {
          t.bus.status = "Active";
          t.bus.scheduleStatus = "On Time";
        }
        return {
          busId: t.bus.id,
          driverId: t.summary.driver ? t.summary.driver.id : "",
          driverName: t.summary.driver ? t.summary.driver.name : "Standby Driver",
          driverPhone: t.summary.driver ? t.summary.driver.phone : "",
          allocatedCount: t.allocatedCount
        };
      });

    emg.status = "Replacement Assigned";

    const busNames = emg.assignedBuses
      .map(function (a) {
        return a.busId + " (" + a.allocatedCount + " pax)";
      })
      .join(", ");

    addNotificationRecord(data, {
      title: "Replacement Approved (" + emg.id + ")",
      message:
        "Authority approved " + busNames + " to replace " + emg.busId + ".",
      targetRole: "authority",
      category: "emergency",
      author: "Transport Authority"
    });

    addNotificationRecord(data, {
      title: "Students Reassigned (" + emg.busId + " -> " + busNames + ")",
      message:
        reassignedCount +
        " passenger(s) from " +
        emg.busId +
        " temporarily reassigned to " +
        busNames +
        ".",
      targetRole: "all",
      category: "emergency",
      author: "Transport Authority"
    });

    saveData(data);
    return {
      ok: true,
      emergency: emg,
      reassignedCount: reassignedCount
    };
  }

  function resolveEmergency(emergencyId, resolutionNote, restoredBusStatus) {
    const data = getData();
    const emg = (data.emergencies || []).find(function (e) {
      return e.id === emergencyId;
    });
    if (!emg) return null;

    emg.status = "Resolved";
    emg.resolvedAt = formatDateTimeNow();
    emg.resolutionNote =
      (resolutionNote || "").trim() ||
      "Emergency resolved and normal bus schedule restored.";

    // Restore students' permanent bus assignment by clearing temporaryReallocation for this emergency
    const today = getTodayKey();
    data.students.forEach(function (st) {
      if (
        st.temporaryReallocation &&
        st.temporaryReallocation.emergencyId === emg.id
      ) {
        st.temporaryReallocation = null;
        if (!st.confirmation || st.confirmation.date !== today) {
          st.confirmation = {
            date: today,
            status: "PENDING",
            pickedUp: false
          };
        }
      }
    });

    const brokenBus = data.buses.find(function (b) {
      return b.id === emg.busId;
    });
    if (brokenBus) {
      brokenBus.status = restoredBusStatus || "Active";
      brokenBus.scheduleStatus =
        brokenBus.status === "Active" ? "On Time" : "Not Started";
    }

    addNotificationRecord(data, {
      title: "Emergency Resolved (" + emg.id + ")",
      message:
        emg.busId +
        " incident marked Resolved. " +
        emg.resolutionNote,
      targetRole: "all",
      category: "emergency",
      author: "Transport Authority"
    });

    saveData(data);
    return emg;
  }

  if (typeof window !== "undefined") {
    window.addEventListener("storage", function (event) {
      if (event && event.key === getActiveStorageKey()) {
        notifyDataListeners(getData(), "remote");
      }
    });
  }

  window.SmartBusStore = {
    DATA_STORAGE_KEY: DATA_STORAGE_KEY,
    getActiveStorageKey: getActiveStorageKey,
    getDefaultSeed: createDefaultData,
    getTodayKey: getTodayKey,
    formatDateTimeNow: formatDateTimeNow,
    getData: getData,
    saveData: saveData,
    applyRemoteData: applyRemoteData,
    subscribe: subscribe,
    resetData: resetData,
    clone: clone,
    getStudentConfirmationForToday: getStudentConfirmationForToday,
    isStudentPickedUpToday: isStudentPickedUpToday,
    getEffectiveBusIdForStudent: getEffectiveBusIdForStudent,
    setStudentConfirmation: setStudentConfirmation,
    toggleStudentPickedUp: toggleStudentPickedUp,
    getBusSummary: getBusSummary,
    getNotificationsForRole: getNotificationsForRole,
    generateId: generateId,
    formatNowLabel: formatNowLabel,
    reportEmergency: reportEmergency,
    getEmergencyRecommendations: getEmergencyRecommendations,
    markEmergencyReviewing: markEmergencyReviewing,
    rejectRecommendation: rejectRecommendation,
    approveEmergencyReallocation: approveEmergencyReallocation,
    resolveEmergency: resolveEmergency
  };
})();
