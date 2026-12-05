/* ==========================================================================
   Smart Bus - Driver Dashboard Controller (Phase 1 Demo Mode)
   Supports Emergency / Breakdown Reporting, Original Bus Emergency Status,
   and Replacement Driver Assignment View.
   ========================================================================== */

(function () {
  "use strict";

  document.addEventListener("DOMContentLoaded", function () {
    const Store = window.SmartBusStore;
    const UI = window.SmartBusUI;
    const Tracker = window.SmartBusLiveTracker;
    if (!Store || !UI) return;

    let driverMap = null;
    let driverBusMarker = null;
    let driverAccuracyCircle = null;
    let driverRouteLine = null;
    let driverStopMarkers = [];
    let gpsState = {
      statusText: "GPS Standby",
      pillClass: "is-amber",
      errorMessage: ""
    };

    function getDriverContext() {
      const data = Store.getData();
      const session =
        (UI.getAuthSession && UI.getAuthSession()) ||
        (UI.getDemoSession && UI.getDemoSession()) ||
        null;
      const mappedDriverId =
        session && session.driverId ? String(session.driverId).trim() : "";
      const loginId =
        session && session.loginId ? String(session.loginId).trim() : "";
      const driver =
        data.drivers.find(function (d) {
          if (mappedDriverId && d.id === mappedDriverId) return true;
          return !!(loginId && d.loginId === loginId);
        }) || null;

      let assignedBusId =
        (driver && driver.assignedBusId) ||
        (session && session.assignedBusId) ||
        "";
      if (!assignedBusId && (driver || mappedDriverId)) {
        const driverIdToMatch = (driver && driver.id) || mappedDriverId;
        const matchedBus = data.buses.find(function (b) {
          return b.driverId === driverIdToMatch;
        });
        if (matchedBus) assignedBusId = matchedBus.id;
      }

      const busSummary = assignedBusId ? Store.getBusSummary(assignedBusId) : null;
      const notifications = Store.getNotificationsForRole("driver");

      // Check if this driver's own bus has an active emergency
      const activeOwnEmergency = assignedBusId
        ? (data.emergencies || []).find(function (e) {
            return e.busId === assignedBusId && e.status !== "Resolved";
          })
        : null;

      // Check if this driver's bus is currently assigned as an emergency replacement
      const replacementAssignments = assignedBusId
        ? (data.emergencies || []).filter(function (e) {
            return (
              e.status === "Replacement Assigned" &&
              Array.isArray(e.assignedBuses) &&
              e.assignedBuses.some(function (a) {
                return a.busId === assignedBusId;
              })
            );
          })
        : [];

      return {
        data: data,
        driver: driver,
        busSummary: busSummary,
        notifications: notifications,
        activeOwnEmergency: activeOwnEmergency,
        replacementAssignments: replacementAssignments
      };
    }

    function renderEmergencyStatusBanners(ctx) {
      const slot = document.getElementById("driver-emergency-alert-slot");
      if (!slot) return;
      const esc = UI.escapeHtml;
      let html = "";

      if (ctx.activeOwnEmergency) {
        const emg = ctx.activeOwnEmergency;
        const assignedText =
          emg.assignedBuses && emg.assignedBuses.length
            ? emg.assignedBuses
                .map(function (a) {
                  return a.busId + " (" + a.driverName + ", " + a.allocatedCount + " pax)";
                })
                .join(", ")
            : "Awaiting Transport Authority approval";
        html +=
          '<div class="alert-banner is-emergency" id="driver-own-emergency-banner" role="alert">' +
          '  <div class="alert-banner-header">' +
          '    <div>' +
          '      <span class="status-pill is-red">Emergency Status: ' +
          esc(emg.status) +
          "</span>" +
          '      <h2 class="alert-banner-title">Bus ' +
          esc(emg.busId) +
          " Emergency Reported (" +
          esc(emg.id) +
          ")</h2>" +
          "    </div>" +
          '    <span class="demo-tag">Bus Status: ' +
          esc(ctx.busSummary ? ctx.busSummary.bus.status : "Emergency") +
          "</span>" +
          "  </div>" +
          '  <p class="alert-banner-body"><strong>Type:</strong> ' +
          esc(emg.type) +
          " &bull; <strong>Reported:</strong> " +
          esc(emg.createdAt) +
          "<br><strong>Replacement Assignment:</strong> " +
          esc(assignedText) +
          "</p>" +
          "</div>";
      }

      if (ctx.replacementAssignments && ctx.replacementAssignments.length > 0) {
        ctx.replacementAssignments.forEach(function (emg) {
          const myAlloc = emg.assignedBuses.find(function (a) {
            return a.busId === (ctx.busSummary && ctx.busSummary.bus.id);
          });
          const addCount = myAlloc ? myAlloc.allocatedCount : ctx.busSummary.tempReassignedCount;
          html +=
            '<div class="alert-banner is-warning" id="driver-replacement-banner" role="status">' +
            '  <div class="alert-banner-header">' +
            '    <div>' +
            '      <span class="status-pill is-amber">Emergency Replacement Assignment</span>' +
            '      <h2 class="alert-banner-title">Covering Breakdown Bus ' +
            esc(emg.busId) +
            " (" +
            esc(emg.id) +
            ")</h2>" +
            "    </div>" +
            '    <span class="status-pill is-blue">+' +
            esc(addCount) +
            " Additional Passengers</span>" +
            "  </div>" +
            '  <p class="alert-banner-body">Transport Authority assigned your bus (' +
            esc(ctx.busSummary.bus.id) +
            ") to pick up <strong>" +
            esc(addCount) +
            " additional passenger(s)</strong> from " +
            esc(emg.busId) +
            ". Remaining vacant seats: <strong>" +
            esc(ctx.busSummary.vacantSeats) +
            "</strong>. Check Today's Passenger List below for emergency pickup tags.</p>" +
            "</div>";
        });
      }

      slot.innerHTML = html;
    }

    function renderCards() {
      const ctx = getDriverContext();
      const summary = ctx.busSummary;
      const esc = UI.escapeHtml;

      renderEmergencyStatusBanners(ctx);
      renderDriverMapAndTelemetry(ctx);

      // Driver Name at top
      const driverNameEl = document.getElementById("driver-name-display");
      if (driverNameEl && ctx.driver) {
        driverNameEl.textContent = ctx.driver.name;
      }

      // 1. Assigned Bus
      const busVal = document.getElementById("driver-bus-value");
      const busDesc = document.getElementById("driver-bus-desc");
      if (busVal) {
        busVal.textContent = summary
          ? summary.bus.id + " (" + summary.bus.regNumber + ")"
          : "Not Assigned";
      }
      if (busDesc) {
        busDesc.textContent = summary
          ? "Status: " +
            summary.bus.status +
            " • Route: " +
            (summary.route ? summary.route.name : "Unassigned")
          : "No demo bus is assigned to your profile.";
      }

      // 2. Seat Capacity Card + Visual Progress Bar
      const totalVal = document.getElementById("driver-total-seats-value");
      const passVal = document.getElementById("driver-passengers-value");
      const pickedVal = document.getElementById("driver-picked-up-value");
      const vacantVal = document.getElementById("driver-vacant-seats-value");
      const vacantDesc = document.getElementById("driver-vacant-seats-desc");
      const progressFill = document.getElementById("driver-seat-progress-fill");
      const progressLabel = document.getElementById("driver-seat-progress-label");
      const progressBar = document.getElementById("driver-seat-progressbar");

      if (summary) {
        if (totalVal) totalVal.textContent = summary.totalSeats + " Seats";
        if (passVal) passVal.textContent = summary.confirmedCount + " Confirmed";
        if (pickedVal) pickedVal.textContent = summary.pickedUpCount + " Picked Up";
        if (vacantVal) vacantVal.textContent = summary.vacantSeats + " Available";
        if (vacantDesc) {
          vacantDesc.textContent =
            summary.passengers.length +
            " active passengers (" +
            summary.confirmedCount +
            " confirmed YES" +
            (summary.tempReassignedCount > 0
              ? ", incl. " + summary.tempReassignedCount + " emergency reassigned"
              : "") +
            ", " +
            summary.vacantSeats +
            " vacant seats)";
        }

        const pct =
          summary.totalSeats > 0
            ? Math.min(100, Math.round((summary.confirmedCount / summary.totalSeats) * 100))
            : 0;
        if (progressFill) {
          progressFill.style.width = pct + "%";
          progressFill.className =
            "seat-progress-fill " +
            (pct >= 95 ? "is-full" : pct >= 50 ? "is-high" : "");
        }
        if (progressLabel) {
          progressLabel.textContent =
            summary.confirmedCount +
            " / " +
            summary.totalSeats +
            " Seats (" +
            pct +
            "% Occupied)";
        }
        if (progressBar) {
          progressBar.setAttribute("aria-valuenow", String(pct));
        }
      } else {
        if (totalVal) totalVal.textContent = "--";
        if (passVal) passVal.textContent = "0";
        if (pickedVal) pickedVal.textContent = "0";
        if (vacantVal) vacantVal.textContent = "--";
        if (progressFill) progressFill.style.width = "0%";
        if (progressLabel) progressLabel.textContent = "No bus assigned";
      }

      // 3. Inline Today's Passenger List
      const passDesc = document.getElementById("driver-passengers-desc");
      const tbody = document.getElementById("driver-passenger-table-body");
      if (passDesc) {
        passDesc.textContent = summary
          ? summary.confirmedCount +
            " confirmed riding today out of " +
            summary.passengers.length +
            " passenger(s)" +
            (summary.tempReassignedCount > 0
              ? " (" + summary.tempReassignedCount + " emergency replacement)"
              : "") +
            "."
          : "No passenger data without an assigned bus.";
      }

      if (tbody) {
        if (!summary || summary.passengers.length === 0) {
          tbody.innerHTML =
            '<tr><td colspan="4">No active demo passengers on this bus.</td></tr>';
        } else {
          tbody.innerHTML = summary.passengers
            .map(function (st) {
              const status = Store.getStudentConfirmationForToday(st);
              const picked = Store.isStudentPickedUpToday(st);
              const isEmergencyTransfer =
                st.temporaryReallocation &&
                st.temporaryReallocation.replacementBusId === summary.bus.id;
              let pillClass = "is-amber";
              let statusLabel = "Pending";
              if (status === "YES" && picked) {
                pillClass = "is-green";
                statusLabel = "Picked Up";
              } else if (status === "YES") {
                pillClass = "is-blue";
                statusLabel = "Confirmed YES";
              } else if (status === "NO") {
                pillClass = "is-red";
                statusLabel = "Not Coming";
              }

              const actionHtml =
                status === "YES"
                  ? '<button type="button" class="btn ' +
                    (picked ? "btn-secondary" : "btn-success") +
                    ' btn-xs" data-toggle-pickup="' +
                    esc(st.id) +
                    '">' +
                    (picked ? "Undo Pickup" : "Mark Picked Up") +
                    "</button>"
                  : '<span class="list-item-meta">Awaiting YES</span>';

              return (
                "<tr>" +
                "<td><strong>" +
                esc(st.name) +
                "</strong><br><small>" +
                esc(st.id) +
                "</small>" +
                (isEmergencyTransfer
                  ? ' <span class="status-pill is-amber" style="margin-left:0.25rem;">From ' +
                    esc(st.temporaryReallocation.originalBusId) +
                    "</span>"
                  : "") +
                "</td>" +
                "<td>" +
                esc(st.pickupStop || "--") +
                "</td>" +
                '<td><span class="status-pill ' +
                pillClass +
                '">' +
                esc(statusLabel) +
                "</span></td>" +
                "<td>" +
                actionHtml +
                "</td>" +
                "</tr>"
              );
            })
            .join("");

          tbody.querySelectorAll("[data-toggle-pickup]").forEach(function (btn) {
            btn.addEventListener("click", function () {
              const stId = btn.getAttribute("data-toggle-pickup");
              Store.toggleStudentPickedUp(stId);
              renderCards();
              UI.showToast("Updated demo pickup status.", "success");
            });
          });
        }
      }

      // 4. Route, Stops & Fixed Departure/Arrival Timings
      const routeVal = document.getElementById("driver-route-value");
      const depEl = document.getElementById("driver-departure-time");
      const arrEl = document.getElementById("driver-arrival-time");
      const stopsList = document.getElementById("driver-route-stops-list");
      if (summary) {
        if (depEl) depEl.textContent = summary.bus.departureTime || "07:30 AM";
        if (arrEl) arrEl.textContent = summary.bus.arrivalTime || "08:20 AM";
      }
      if (routeVal && stopsList) {
        if (summary && summary.route) {
          routeVal.textContent = summary.route.name;
          stopsList.innerHTML = summary.route.stops
            .map(function (stop, idx) {
              return (
                '<li class="route-stop-item">' +
                '  <div class="route-stop-left">' +
                '    <span class="stop-number">' +
                (idx + 1) +
                "</span>" +
                "    <span>" +
                esc(stop) +
                "</span>" +
                "  </div>" +
                "</li>"
              );
            })
            .join("");
        } else {
          routeVal.textContent = "No Route Assigned";
          stopsList.innerHTML = "<li>No stops configured.</li>";
        }
      }

      // 5. Start Ride / End Ride status
      const tripVal = document.getElementById("driver-trip-value");
      const tripBadge = document.getElementById("driver-trip-badge");
      const tripDesc = document.getElementById("driver-trip-desc");
      const startBtn = document.getElementById("btn-start-trip");
      const endBtn = document.getElementById("btn-end-trip");
      if (tripVal && tripBadge && tripDesc && startBtn && endBtn) {
        const isBusDisabled =
          summary &&
          (summary.bus.status === "Emergency" || summary.bus.status === "Unavailable");
        const trip = summary ? summary.trip : { status: "Idle" };
        tripVal.textContent = isBusDisabled
          ? "Bus Status: " + summary.bus.status
          : "Status: " + trip.status;

        if (isBusDisabled) {
          tripBadge.textContent = summary.bus.status;
          tripBadge.className = "status-pill is-red";
          tripDesc.textContent =
            "Ride controls paused while bus is marked " +
            summary.bus.status +
            " for an active emergency.";
          startBtn.disabled = true;
          endBtn.disabled = true;
        } else if (trip.status === "In Progress") {
          tripBadge.textContent = "Ride Active";
          tripBadge.className = "status-pill is-green";
          tripDesc.textContent =
            "Demo ride started at " +
            (trip.startedAt || "now") +
            ". Click END RIDE when trip is completed.";
          startBtn.disabled = true;
          endBtn.disabled = false;
        } else if (trip.status === "Completed") {
          tripBadge.textContent = "Completed";
          tripBadge.className = "status-pill is-blue";
          tripDesc.textContent =
            "Last demo ride ended at " +
            (trip.endedAt || "recently") +
            ". You can start a new demo ride.";
          startBtn.disabled = false;
          endBtn.disabled = true;
        } else {
          tripBadge.textContent = "Not Started";
          tripBadge.className = "status-pill is-amber";
          tripDesc.textContent =
            "Click START RIDE before departing the terminal.";
          startBtn.disabled = false;
          endBtn.disabled = true;
        }
      }

      // 6. Emergency Report count
      const emgVal = document.getElementById("driver-emergency-value");
      if (emgVal) {
        const openCount = (ctx.data.emergencies || []).filter(function (e) {
          return e.status !== "Resolved";
        }).length;
        emgVal.textContent = openCount + " Active Report" + (openCount === 1 ? "" : "s");
      }

      // 7. Notifications count
      const notifVal = document.getElementById("driver-notif-value");
      const notifDesc = document.getElementById("driver-notif-desc");
      if (notifVal && notifDesc) {
        notifVal.textContent =
          ctx.notifications.length +
          (ctx.notifications.length === 1 ? " Announcement" : " Announcements");
        notifDesc.textContent = ctx.notifications.length
          ? "Latest: " + ctx.notifications[0].title
          : "No announcements right now.";
      }
    }

    /* ---------------- Modals ---------------- */
    function openAssignedBusModal() {
      const ctx = getDriverContext();
      const s = ctx.busSummary;
      const esc = UI.escapeHtml;
      if (!s) {
        UI.openModal({
          title: "Assigned Bus",
          badge: "Demo Data",
          bodyHtml: "<p>No demo bus is currently assigned to this driver.</p>"
        });
        return;
      }
      UI.openModal({
        title: "Assigned Bus Details",
        badge: "Demo Fleet Data",
        bodyHtml:
          '<div class="detail-grid">' +
          '  <div class="detail-item"><div class="detail-label">Bus ID</div><div class="detail-value">' +
          esc(s.bus.id) +
          "</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Registration</div><div class="detail-value">' +
          esc(s.bus.regNumber) +
          "</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Departure / Arrival</div><div class="detail-value">' +
          esc(s.bus.departureTime || "07:30 AM") +
          " &rarr; " +
          esc(s.bus.arrivalTime || "08:20 AM") +
          "</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Bus Status</div><div class="detail-value">' +
          esc(s.bus.status) +
          "</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Total Seats</div><div class="detail-value">' +
          esc(s.totalSeats) +
          "</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Vacant Seats Today</div><div class="detail-value">' +
          esc(s.vacantSeats) +
          "</div></div>" +
          "</div>"
      });
    }

    function openPassengersModal() {
      const ctx = getDriverContext();
      const s = ctx.busSummary;
      const esc = UI.escapeHtml;
      if (!s) {
        UI.openModal({
          title: "Today's Passengers",
          badge: "Demo Data",
          bodyHtml: "<p>No bus assigned.</p>"
        });
        return;
      }
      const rows = s.passengers
        .map(function (st) {
          const status = Store.getStudentConfirmationForToday(st);
          const picked = Store.isStudentPickedUpToday(st);
          const isEmergencyTransfer =
            st.temporaryReallocation &&
            st.temporaryReallocation.replacementBusId === s.bus.id;
          const label =
            status === "YES" && picked
              ? "Picked Up"
              : status === "YES"
              ? "Confirmed YES"
              : status;
          const pillClass =
            status === "YES" && picked
              ? "is-green"
              : status === "YES"
              ? "is-blue"
              : status === "NO"
              ? "is-red"
              : "is-amber";
          return (
            "<tr>" +
            "<td>" +
            esc(st.id) +
            "</td>" +
            "<td><strong>" +
            esc(st.name) +
            "</strong>" +
            (isEmergencyTransfer
              ? ' <span class="status-pill is-amber">Replacement from ' +
                esc(st.temporaryReallocation.originalBusId) +
                "</span>"
              : "") +
            "</td>" +
            "<td>" +
            esc(st.pickupStop || "--") +
            "</td>" +
            '<td><span class="status-pill ' +
            pillClass +
            '">' +
            esc(label) +
            "</span></td>" +
            "</tr>"
          );
        })
        .join("");

      UI.openModal({
        title: "Today's Passengers (" + esc(s.bus.id) + ")",
        badge: "Demo Passenger List",
        bodyHtml:
          '<p class="modal-body">Showing active passengers on <strong>' +
          esc(s.bus.id) +
          "</strong>. Confirmed: <strong>" +
          esc(s.confirmedCount) +
          "</strong> &bull; Picked Up: <strong>" +
          esc(s.pickedUpCount) +
          "</strong> &bull; Vacant: <strong>" +
          esc(s.vacantSeats) +
          "</strong></p>" +
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>ID</th><th>Student Name</th><th>Pickup Point</th><th>Status</th></tr></thead><tbody>' +
          (rows || '<tr><td colspan="4">No active passengers on this bus.</td></tr>') +
          "</tbody></table></div>"
      });
    }

    function openSeatsModal() {
      const ctx = getDriverContext();
      const s = ctx.busSummary;
      const esc = UI.escapeHtml;
      if (!s) {
        UI.openModal({
          title: "Seat Capacity & Availability",
          badge: "Demo Data",
          bodyHtml: "<p>No bus assigned.</p>"
        });
        return;
      }
      UI.openModal({
        title: "Seat Capacity & Vacant Seats",
        badge: "Calculated Demo Data",
        bodyHtml:
          '<div class="detail-grid">' +
          '  <div class="detail-item"><div class="detail-label">Total Bus Capacity</div><div class="detail-value">' +
          esc(s.totalSeats) +
          " Seats</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Confirmed Today (YES)</div><div class="detail-value">' +
          esc(s.confirmedCount) +
          " Students</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Picked Up</div><div class="detail-value">' +
          esc(s.pickedUpCount) +
          " Students</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Vacant Seats</div><div class="detail-value">' +
          esc(s.vacantSeats) +
          " Seats</div></div>" +
          "</div>" +
          '<p class="form-help">Formula: Vacant Seats = Total Seats - Students Confirmed Today (YES), including any emergency replacement passengers.</p>'
      });
    }

    function openRouteModal() {
      const ctx = getDriverContext();
      const s = ctx.busSummary;
      const esc = UI.escapeHtml;
      if (!s || !s.route) {
        UI.openModal({
          title: "Assigned Route",
          badge: "Demo Route",
          bodyHtml: "<p>No route assigned to your bus.</p>"
        });
        return;
      }

      const stopsHtml = s.route.stops
        .map(function (stop, idx) {
          return (
            '<li class="route-stop-item">' +
            '  <div class="route-stop-left">' +
            '    <span class="stop-number">' +
            (idx + 1) +
            "</span>" +
            "    <span>" +
            esc(stop) +
            "</span>" +
            "  </div>" +
            '  <span class="demo-tag">Stop ' +
            (idx + 1) +
            "</span>" +
            "</li>"
          );
        })
        .join("");

      UI.openModal({
        title: "Route: " + s.route.name,
        badge: "Stops & Fixed Timings",
        bodyHtml:
          '<div class="detail-grid">' +
          '  <div class="detail-item"><div class="detail-label">Fixed Departure</div><div class="detail-value">' +
          esc(s.bus.departureTime || "07:30 AM") +
          "</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Fixed Arrival</div><div class="detail-value">' +
          esc(s.bus.arrivalTime || "08:20 AM") +
          "</div></div>" +
          "</div>" +
          '<ul class="route-stops-list">' +
          stopsHtml +
          "</ul>"
      });
    }

    function showDriverGpsAlert(message, type) {
      const alertEl = document.getElementById("driver-gps-alert");
      if (!alertEl) return;
      if (!message) {
        alertEl.textContent = "";
        alertEl.className = "form-alert";
        return;
      }
      alertEl.textContent = message;
      alertEl.className =
        "form-alert is-visible " +
        (type === "info" ? "is-info" : type === "success" ? "is-success" : "is-error");
    }

    function renderDriverMapAndTelemetry(ctx) {
      if (!Tracker) return;
      const modeInfo = Tracker.getModeInfo();
      const modeBadge = document.getElementById("driver-sync-mode-badge");
      const modeDesc = document.getElementById("driver-gps-mode-desc");
      if (modeBadge) modeBadge.textContent = modeInfo.badge;
      if (modeDesc) modeDesc.textContent = modeInfo.description;

      const summary = ctx.busSummary;
      const loc = summary ? Tracker.getRealBusLocation(summary.bus.id) : null;

      const statusBadge = document.getElementById("driver-gps-status-badge");
      const accEl = document.getElementById("driver-gps-accuracy");
      const updEl = document.getElementById("driver-gps-updated");
      const coordsEl = document.getElementById("driver-gps-coords");
      const srcEl = document.getElementById("driver-gps-source");

      if (statusBadge) {
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          statusBadge.textContent = "Offline";
          statusBadge.className = "status-pill is-red";
        } else {
          statusBadge.textContent = gpsState.statusText;
          statusBadge.className = "status-pill " + gpsState.pillClass;
        }
      }

      if (loc) {
        const isStopped = loc.isSharing === false || loc.tripStatus === "Completed";
        if (accEl) {
          accEl.textContent =
            loc.accuracy != null ? "±" + loc.accuracy + " m" : "N/A";
        }
        if (updEl) updEl.textContent = loc.updatedAtLabel || "Just now";
        if (coordsEl) {
          coordsEl.textContent =
            Number(loc.lat).toFixed(5) + ", " + Number(loc.lng).toFixed(5);
        }
        if (srcEl) {
          srcEl.textContent = isStopped ? "Real GPS (Stopped)" : "Real Browser GPS";
        }
      } else {
        if (accEl) accEl.textContent = "--";
        if (updEl) updEl.textContent = "Not Started";
        if (coordsEl) coordsEl.textContent = "--";
        if (srcEl) srcEl.textContent = "Waiting for GPS";
      }

      const mapContainer = document.getElementById("driver-live-map");
      if (!mapContainer) return;

      if (!Tracker.isLeafletReady()) {
        Tracker.renderOfflineFallback(
          mapContainer,
          loc
            ? "Leaflet tiles unavailable offline. Active GPS fix: " +
                Number(loc.lat).toFixed(5) +
                ", " +
                Number(loc.lng).toFixed(5) +
                (loc.accuracy != null ? " (±" + loc.accuracy + " m)" : "") +
                " • Updated " +
                (loc.updatedAtLabel || "--")
            : "Leaflet tiles unavailable offline. Click Start Trip to record real GPS coordinates via browser Geolocation."
        );
        return;
      }

      if (!driverMap) {
        driverMap = Tracker.createLeafletMap(
          mapContainer,
          loc ? loc.lat : null,
          loc ? loc.lng : null,
          loc ? 15 : 2
        );
      }
      if (!driverMap) return;

      // Clear previous stop markers & route line
      if (driverRouteLine) {
        driverMap.removeLayer(driverRouteLine);
        driverRouteLine = null;
      }
      driverStopMarkers.forEach(function (m) {
        driverMap.removeLayer(m);
      });
      driverStopMarkers = [];

      // Only overlay route stops when real GPS fix is within 100 km of configured stops
      if (
        loc &&
        summary &&
        summary.route &&
        Array.isArray(summary.route.stopCoords) &&
        summary.route.stopCoords.length > 0 &&
        Tracker.haversineKm(
          loc.lat,
          loc.lng,
          summary.route.stopCoords[0].lat,
          summary.route.stopCoords[0].lng
        ) <= 100
      ) {
        const coords = summary.route.stopCoords.map(function (sc) {
          return [sc.lat, sc.lng];
        });
        if (coords.length >= 2) {
          driverRouteLine = window.L.polyline(coords, {
            color: "#38bdf8",
            weight: 3,
            dashArray: "6 6",
            opacity: 0.75
          }).addTo(driverMap);
        }
        summary.route.stopCoords.forEach(function (sc, idx) {
          const sm = window.L.marker([sc.lat, sc.lng], {
            icon: Tracker.createStopIcon(idx + 1, false)
          })
            .addTo(driverMap)
            .bindPopup(
              "<strong>Stop " + (idx + 1) + ":</strong> " + UI.escapeHtml(sc.name)
            );
          driverStopMarkers.push(sm);
        });
      }

      // Render driver's real GPS marker + GPS accuracy circle (never plot hardcoded fallback coords)
      if (loc && summary) {
        const variant =
          summary.bus.status === "Emergency" || summary.bus.status === "Unavailable"
            ? "emergency"
            : loc.isSharing !== false && summary.trip.status === "In Progress"
            ? "active"
            : "idle";
        const icon = Tracker.createBusIcon(summary.bus.id, variant);
        if (!driverBusMarker) {
          driverBusMarker = window.L.marker([loc.lat, loc.lng], { icon: icon }).addTo(
            driverMap
          );
        } else {
          driverBusMarker.setLatLng([loc.lat, loc.lng]);
          driverBusMarker.setIcon(icon);
        }
        driverBusMarker.bindPopup(
          "<strong>" +
            UI.escapeHtml(summary.bus.id) +
            "</strong><br>Status: " +
            UI.escapeHtml(summary.trip.status) +
            "<br>Coords: " +
            Number(loc.lat).toFixed(5) +
            ", " +
            Number(loc.lng).toFixed(5) +
            "<br>Updated: " +
            UI.escapeHtml(loc.updatedAtLabel || "--") +
            "<br>Source: Real GPS"
        );

        if (loc.accuracy && loc.accuracy > 0) {
          if (!driverAccuracyCircle) {
            driverAccuracyCircle = window.L.circle([loc.lat, loc.lng], {
              radius: Math.min(loc.accuracy, 500),
              color: "#22d3ee",
              fillColor: "#22d3ee",
              fillOpacity: 0.12,
              weight: 1
            }).addTo(driverMap);
          } else {
            driverAccuracyCircle.setLatLng([loc.lat, loc.lng]);
            driverAccuracyCircle.setRadius(Math.min(loc.accuracy, 500));
          }
        }
        driverMap.setView([loc.lat, loc.lng], Math.max(driverMap.getZoom() || 15, 15), {
          animate: true
        });
      } else {
        if (driverBusMarker) {
          driverMap.removeLayer(driverBusMarker);
          driverBusMarker = null;
        }
        if (driverAccuracyCircle) {
          driverMap.removeLayer(driverAccuracyCircle);
          driverAccuracyCircle = null;
        }
      }
    }

    function updateTripStatus(action) {
      const ctx = getDriverContext();
      if (!ctx.busSummary) {
        UI.showToast("No bus assigned to start a trip.", "error");
        return;
      }
      const busId = ctx.busSummary.bus.id;
      const routeId = ctx.busSummary.route ? ctx.busSummary.route.id : "";
      const data = Store.getData();
      if (!data.trips) data.trips = {};
      if (!data.trips[busId]) {
        data.trips[busId] = { status: "Idle", activeStopIndex: 0, startedAt: null, endedAt: null };
      }

      if (action === "start") {
        data.trips[busId].status = "In Progress";
        data.trips[busId].startedAt = Store.formatNowLabel();
        data.trips[busId].endedAt = null;
        data.trips[busId].activeStopIndex = 0;
        Store.saveData(data);

        if (Tracker) {
          gpsState = {
            statusText: "Requesting GPS...",
            pillClass: "is-amber",
            errorMessage: ""
          };
          showDriverGpsAlert(
            "Requesting browser location permission via navigator.geolocation.watchPosition()...",
            "info"
          );
          const session = (UI.getAuthSession && UI.getAuthSession()) || null;
          const verifiedDriverId =
            (session && session.driverId) || (ctx.driver ? ctx.driver.id : "");
          Tracker.startGpsWatch({
            busId: busId,
            routeId: routeId,
            driverId: verifiedDriverId,
            onStatus: function (msg) {
              showDriverGpsAlert(msg, "info");
            },
            onPosition: function (record) {
              gpsState = {
                statusText: "Real GPS Active",
                pillClass: "is-green",
                errorMessage: ""
              };
              showDriverGpsAlert(
                "Real GPS tracking active (±" +
                  (record.accuracy != null ? record.accuracy : "?") +
                  " m) at " +
                  Number(record.lat).toFixed(5) +
                  ", " +
                  Number(record.lng).toFixed(5) +
                  " • Updated " +
                  (record.updatedAtLabel || "just now") +
                  ".",
                "success"
              );
              renderCards();
            },
            onError: function (err) {
              gpsState = {
                statusText:
                  err.code === "PERMISSION_DENIED"
                    ? "GPS Permission Denied"
                    : "GPS Unavailable",
                pillClass: "is-red",
                errorMessage: err.message
              };
              showDriverGpsAlert(err.message, "error");
              renderCards();
            }
          });
        }

        renderCards();
        UI.showToast("Trip started for " + busId + ". Requesting real GPS tracking...", "success");
      } else if (action === "end") {
        data.trips[busId].status = "Completed";
        data.trips[busId].endedAt = Store.formatNowLabel();
        Store.saveData(data);

        if (Tracker) {
          Tracker.stopGpsWatch();
          const currentLoc = Tracker.getRealBusLocation(busId);
          const sessionEnd = (UI.getAuthSession && UI.getAuthSession()) || null;
          const verifiedDriverIdEnd =
            (sessionEnd && sessionEnd.driverId) || (ctx.driver ? ctx.driver.id : "");
          if (currentLoc) {
            Tracker.publishBusLocation({
              busId: busId,
              routeId: routeId,
              lat: currentLoc.lat,
              lng: currentLoc.lng,
              accuracy: currentLoc.accuracy,
              speedMps: 0,
              tripStatus: "Completed",
              isSharing: false,
              source: "gps",
              updatedByDriverId: verifiedDriverIdEnd,
              timestamp: Date.now()
            });
          }
        }

        gpsState = {
          statusText: "Tracking Stopped",
          pillClass: "is-amber",
          errorMessage: ""
        };
        showDriverGpsAlert("Trip ended. Live GPS location sharing stopped.", "info");
        renderCards();
        UI.showToast("Trip ended for " + busId + ". GPS tracking stopped.", "info");
      }
    }

    function openTripModal() {
      const ctx = getDriverContext();
      const s = ctx.busSummary;
      const esc = UI.escapeHtml;
      if (!s) return;
      const trip = s.trip;

      UI.openModal({
        title: "Ride Controls (" + s.bus.id + ")",
        badge: "Simulated Demo Ride",
        bodyHtml:
          '<div class="detail-grid">' +
          '  <div class="detail-item"><div class="detail-label">Ride Status</div><div class="detail-value">' +
          esc(trip.status) +
          "</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Confirmed Passengers</div><div class="detail-value">' +
          esc(s.confirmedCount) +
          " / " +
          esc(s.totalSeats) +
          "</div></div>" +
          "</div>" +
          '<div class="btn-row">' +
          '  <button type="button" id="modal-trip-start" class="btn btn-success" ' +
          (trip.status === "In Progress" ? "disabled" : "") +
          ">START RIDE</button>" +
          '  <button type="button" id="modal-trip-end" class="btn btn-navy" ' +
          (trip.status !== "In Progress" ? "disabled" : "") +
          ">END RIDE</button>" +
          "</div>",
        onReady: function (bodyEl) {
          bodyEl.querySelector("#modal-trip-start").addEventListener("click", function () {
            updateTripStatus("start");
            openTripModal();
          });
          bodyEl.querySelector("#modal-trip-end").addEventListener("click", function () {
            updateTripStatus("end");
            openTripModal();
          });
        }
      });
    }

    function openEmergencyModal(submittedEmergency) {
      const ctx = getDriverContext();
      const esc = UI.escapeHtml;
      const session = (UI.getAuthSession && UI.getAuthSession()) || null;
      const busId = ctx.busSummary
        ? ctx.busSummary.bus.id
        : (session && session.assignedBusId) || "";
      const driverId =
        (session && session.driverId) || (ctx.driver ? ctx.driver.id : "");
      const driverName =
        (ctx.driver && ctx.driver.name) ||
        (session && session.displayName) ||
        "Driver";
      const passengerCount = ctx.busSummary ? ctx.busSummary.confirmedCount : 0;

      const recentReports = (ctx.data.emergencies || [])
        .map(function (r) {
          const pill =
            r.status === "Resolved"
              ? "is-green"
              : r.status === "Replacement Assigned"
              ? "is-blue"
              : r.status === "Reviewing"
              ? "is-amber"
              : "is-red";
          const replText =
            r.assignedBuses && r.assignedBuses.length
              ? "<br><strong>Replacement:</strong> " +
                r.assignedBuses
                  .map(function (a) {
                    return esc(a.busId) + " (" + esc(a.allocatedCount) + " pax)";
                  })
                  .join(", ")
              : "";
          return (
            '<article class="list-item-card">' +
            '  <div class="list-item-header">' +
            '    <h4 class="list-item-title">' +
            esc(r.id) +
            " &bull; " +
            esc(r.type) +
            " (" +
            esc(r.busId) +
            ")</h4>" +
            '    <span class="status-pill ' +
            pill +
            '">' +
            esc(r.status) +
            "</span>" +
            "  </div>" +
            '  <p class="list-item-meta">' +
            esc(r.passengerCount) +
            " passengers &bull; " +
            esc(r.location || "No location specified") +
            " &bull; " +
            esc(r.createdAt) +
            "</p>" +
            '  <p class="list-item-body">' +
            esc(r.description) +
            replText +
            "</p>" +
            "</article>"
          );
        })
        .join("");

      const confirmationBanner = submittedEmergency
        ? '<div class="form-alert is-visible is-success">' +
          "<strong>Emergency Alert Submitted (" +
          esc(submittedEmergency.id) +
          "):</strong> Bus " +
          esc(submittedEmergency.busId) +
          ' marked as "Emergency" and Transport Authority has been notified.' +
          "</div>"
        : "";

      UI.openModal({
        title: "Emergency / Bus Breakdown Report",
        badge: "Emergency Alert System",
        bodyHtml:
          confirmationBanner +
          '<div id="emg-form-alert" class="form-alert" role="alert"></div>' +
          '<form id="emergency-report-form" novalidate>' +
          '  <div class="form-row">' +
          '    <div class="form-group"><label for="emg-bus" class="form-label">Bus Number</label><input type="text" id="emg-bus" class="form-input" value="' +
          esc(busId) +
          '" readonly /></div>' +
          '    <div class="form-group"><label for="emg-driver" class="form-label">Driver Name</label><input type="text" id="emg-driver" class="form-input" value="' +
          esc(driverName) +
          '" readonly /></div>' +
          "  </div>" +
          '  <div class="form-row">' +
          '    <div class="form-group">' +
          '      <label for="emg-type" class="form-label">Emergency Type *</label>' +
          '      <select id="emg-type" class="form-select" required>' +
          '        <option value="">-- Select emergency type --</option>' +
          '        <option value="Bus Breakdown">Bus Breakdown</option>' +
          '        <option value="Mechanical Failure">Mechanical Failure</option>' +
          '        <option value="Accident">Accident</option>' +
          '        <option value="Medical Emergency">Medical Emergency</option>' +
          '        <option value="Other">Other</option>' +
          "      </select>" +
          "    </div>" +
          '    <div class="form-group"><label for="emg-passengers" class="form-label">Current Passenger Count</label><input type="number" id="emg-passengers" class="form-input" value="' +
          esc(passengerCount) +
          '" readonly /></div>' +
          "  </div>" +
          '  <div class="form-group">' +
          '    <label for="emg-location" class="form-label">Location (Optional)</label>' +
          '    <input type="text" id="emg-location" class="form-input" placeholder="e.g. Near City Central Plaza (optional)" />' +
          "  </div>" +
          '  <div class="form-group">' +
          '    <label for="emg-desc" class="form-label">Emergency Description *</label>' +
          '    <textarea id="emg-desc" class="form-textarea" placeholder="Describe the breakdown or emergency details..." required></textarea>' +
          "  </div>" +
          '  <button type="submit" class="btn btn-danger btn-full">Submit Emergency Alert</button>' +
          "</form>" +
          '<div class="panel-section" style="margin-top:1rem;"><h3 class="panel-section-title">Emergency Log</h3><div class="stack-list">' +
          (recentReports || "<p>No emergency reports submitted.</p>") +
          "</div></div>",
        onReady: function (bodyEl) {
          const form = bodyEl.querySelector("#emergency-report-form");
          const alertBox = bodyEl.querySelector("#emg-form-alert");
          form.addEventListener("submit", function (event) {
            event.preventDefault();
            if (!busId || !driverId) {
              alertBox.textContent =
                "Your driver profile or assigned bus is not linked yet. Contact Transport Authority.";
              alertBox.className = "form-alert is-visible is-error";
              return;
            }
            const type = bodyEl.querySelector("#emg-type").value.trim();
            const location = bodyEl.querySelector("#emg-location").value.trim();
            const description = bodyEl.querySelector("#emg-desc").value.trim();

            if (!type || !description) {
              alertBox.textContent =
                "Please select an Emergency Type and enter an Emergency Description.";
              alertBox.className = "form-alert is-visible is-error";
              return;
            }

            const created = Store.reportEmergency({
              busId: busId,
              driverId: driverId,
              driverName: driverName,
              type: type,
              location: location,
              description: description,
              passengerCount: passengerCount
            });

            renderCards();
            UI.showToast(
              "Emergency Alert " +
                created.id +
                " submitted! Transport Authority notified.",
              "success"
            );
            openEmergencyModal(created);
          });
        }
      });
    }

    function openNotificationsModal() {
      const ctx = getDriverContext();
      const esc = UI.escapeHtml;
      const itemsHtml = ctx.notifications
        .map(function (n) {
          return (
            '<article class="list-item-card">' +
            '  <div class="list-item-header">' +
            '    <h3 class="list-item-title">' +
            esc(n.title) +
            "</h3>" +
            '    <span class="demo-tag">' +
            esc(n.targetRole === "all" ? "All Portals" : "Drivers") +
            "</span>" +
            "  </div>" +
            '  <p class="list-item-meta">' +
            esc(n.author) +
            " &bull; " +
            esc(n.createdAt) +
            "</p>" +
            '  <p class="list-item-body">' +
            esc(n.message) +
            "</p>" +
            "</article>"
          );
        })
        .join("");

      UI.openModal({
        title: "Driver Notifications",
        badge: "Demo Announcements",
        bodyHtml:
          '<div class="stack-list">' +
          (itemsHtml || "<p>No announcements available.</p>") +
          "</div>"
      });
    }

    /* ---------------- Initialize Shell & Bind Events ---------------- */
    const session = UI.initDashboardShell({
      expectedRole: "driver",
      onNavigateSection: function (sectionKey) {
        if (sectionKey === "overview") UI.closeModal();
        else if (sectionKey === "gps-map") UI.closeModal();
        else if (sectionKey === "assigned-bus") openAssignedBusModal();
        else if (sectionKey === "passengers") openPassengersModal();
        else if (sectionKey === "total-seats" || sectionKey === "vacant-seats") openSeatsModal();
        else if (sectionKey === "route") openRouteModal();
        else if (sectionKey === "start-trip") openTripModal();
        else if (sectionKey === "emergency") openEmergencyModal();
        else if (sectionKey === "notifications") openNotificationsModal();
      }
    });

    if (!session) return;

    renderCards();

    document.getElementById("btn-open-assigned-bus").addEventListener("click", openAssignedBusModal);
    document.getElementById("btn-open-passengers").addEventListener("click", openPassengersModal);
    document.getElementById("btn-open-total-seats").addEventListener("click", openSeatsModal);
    document.getElementById("btn-open-vacant-seats").addEventListener("click", openSeatsModal);
    document.getElementById("btn-open-route").addEventListener("click", openRouteModal);
    document.getElementById("btn-start-trip").addEventListener("click", function () {
      updateTripStatus("start");
    });
    document.getElementById("btn-end-trip").addEventListener("click", function () {
      updateTripStatus("end");
    });
    document.getElementById("btn-open-emergency").addEventListener("click", function () {
      openEmergencyModal();
    });
    document.getElementById("btn-open-driver-notifications").addEventListener("click", openNotificationsModal);

    window.addEventListener("offline", function () {
      showDriverGpsAlert("Network offline. Live GPS sync paused until connection returns.", "error");
      renderCards();
    });
    window.addEventListener("online", function () {
      showDriverGpsAlert("Back online. Flushing pending sync updates...", "info");
      renderCards();
    });

    if (typeof Store.subscribe === "function") {
      Store.subscribe(function (_data, source) {
        if (source === "remote") {
          renderCards();
        }
      });
    }
    if (Tracker && typeof Tracker.subscribeBusLocations === "function") {
      Tracker.subscribeBusLocations(function () {
        renderCards();
      });
    }
    if (
      window.SmartBusFirebaseSync &&
      typeof window.SmartBusFirebaseSync.onStatusChange === "function"
    ) {
      window.SmartBusFirebaseSync.onStatusChange(function () {
        renderCards();
      });
    }
  });
})();
