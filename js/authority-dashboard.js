/* ==========================================================================
   Smart Bus - Transport Authority Dashboard Controller (Phase 1 Demo Mode)
   Full localStorage CRUD, Assignments, Capacity, Routes, Fees,
   Notifications, Emergency Management, QR Placeholder, and Demo Reset.
   ========================================================================== */

(function () {
  "use strict";

  document.addEventListener("DOMContentLoaded", function () {
    const Store = window.SmartBusStore;
    const UI = window.SmartBusUI;
    const Tracker = window.SmartBusLiveTracker;
    if (!Store || !UI) return;

    let fleetMap = null;
    let fleetMarkers = {};
    let fleetFilter = "all";

    function renderOverviewCards() {
      const data = Store.getData();

      document.getElementById("auth-total-students").textContent =
        String(data.students.length);
      document.getElementById("auth-total-buses").textContent =
        String(data.buses.length);
      document.getElementById("auth-total-drivers").textContent =
        String(data.drivers.length);

      const activeBuses = data.buses.filter(function (b) {
        return b.status === "Active";
      }).length;
      const activeEl = document.getElementById("auth-active-buses");
      if (activeEl) activeEl.textContent = String(activeBuses);

      const openEmergencies = (data.emergencies || []).filter(function (e) {
        return e.status !== "Resolved";
      });
      document.getElementById("auth-emergency-count").textContent =
        openEmergencies.length + " Active Incident" + (openEmergencies.length === 1 ? "" : "s");

      const alertSlot = document.getElementById("authority-emergency-alert-slot");
      if (alertSlot) {
        if (openEmergencies.length > 0) {
          const latestEmg = openEmergencies[0];
          const esc = UI.escapeHtml;
          alertSlot.innerHTML =
            '<div class="alert-banner is-emergency" id="authority-active-emergency-banner" role="alert">' +
            '  <div class="alert-banner-header">' +
            '    <div>' +
            '      <span class="status-pill is-red">' +
            esc(latestEmg.status) +
            "</span>" +
            '      <h2 class="alert-banner-title">Emergency Alert: ' +
            esc(latestEmg.busId) +
            " — " +
            esc(latestEmg.type) +
            " (" +
            esc(latestEmg.id) +
            ")</h2>" +
            "    </div>" +
            '    <button type="button" class="btn btn-danger btn-sm" id="btn-banner-open-emg">Review &amp; Recommend Bus</button>' +
            "  </div>" +
            '  <p class="alert-banner-body">Driver: <strong>' +
            esc(latestEmg.driverName) +
            "</strong> &bull; Affected Confirmed Passengers: <strong>" +
            esc(latestEmg.passengerCount) +
            "</strong> &bull; Reported: " +
            esc(latestEmg.createdAt) +
            "</p>" +
            "</div>";
          const bannerBtn = alertSlot.querySelector("#btn-banner-open-emg");
          if (bannerBtn) {
            bannerBtn.addEventListener("click", function () {
              Store.markEmergencyReviewing(latestEmg.id);
              renderOverviewCards();
              openEmergencyManagementModal("active", latestEmg.id);
            });
          }
        } else {
          alertSlot.innerHTML = "";
        }
      }

      const totalBalance = data.students.reduce(function (sum, st) {
        return sum + Math.max(0, (Number(st.totalFee) || 0) - (Number(st.paidFee) || 0));
      }, 0);
      document.getElementById("auth-fees-summary").textContent =
        "Rs. " + totalBalance.toLocaleString() + " Pending";

      document.getElementById("auth-routes-count").textContent =
        data.routes.length + " Active Routes";

      document.getElementById("auth-notif-count").textContent =
        data.notifications.length + " Announcements";

      const qr = data.qrPayment || {};
      document.getElementById("auth-qr-summary").textContent =
        qr.upiId || "smartbus.demo@collegebank";

      renderFleetMap(data);
    }

    function renderFleetMap(existingData) {
      if (!Tracker) return;
      const data = existingData || Store.getData();
      const modeInfo = Tracker.getModeInfo();
      const modeBadge = document.getElementById("authority-map-mode-badge");
      const modeDesc = document.getElementById("authority-map-mode-desc");
      if (modeBadge) modeBadge.textContent = modeInfo.badge;
      if (modeDesc) modeDesc.textContent = modeInfo.description;

      const mapContainer = document.getElementById("authority-fleet-map");
      if (!mapContainer) return;

      const mapAlert = document.getElementById("authority-gps-alert");
      const activeEmergencies = (data.emergencies || []).filter(function (e) {
        return e.status !== "Resolved";
      });
      const replacementBusSet = new Set();
      const emergencyByBus = {};
      activeEmergencies.forEach(function (emg) {
        emergencyByBus[emg.busId] = emg;
        (emg.assignedBuses || []).forEach(function (ab) {
          replacementBusSet.add(ab.busId);
        });
      });

      const liveEntries = [];
      const waitingBusIds = [];
      data.buses.forEach(function (bus) {
        const loc = Tracker.getRealBusLocation(bus.id);
        const summary = Store.getBusSummary(bus.id);
        const isSharingGps =
          loc && loc.isSharing !== false && loc.tripStatus === "In Progress";

        if (!isSharingGps) {
          waitingBusIds.push(bus.id);
          return;
        }

        const isBroken =
          bus.status === "Emergency" ||
          bus.status === "Unavailable" ||
          !!emergencyByBus[bus.id];
        const isReplacement = !isBroken && replacementBusSet.has(bus.id);

        if (fleetFilter === "active" && loc.tripStatus !== "In Progress") return;
        if (fleetFilter === "emergency" && !isBroken && !isReplacement) return;

        liveEntries.push({
          bus: bus,
          loc: loc,
          summary: summary,
          isBroken: isBroken,
          isReplacement: isReplacement
        });
      });

      if (mapAlert) {
        if (liveEntries.length === 0) {
          const syncNote = modeInfo.isFirebase
            ? "Cross-device Firestore sync is active."
            : "Note: Firebase is not configured, so only same-browser driver sessions can appear here.";
          mapAlert.textContent =
            "No buses currently sharing live GPS (Waiting: " +
            (waitingBusIds.join(", ") || "None") +
            "). " +
            syncNote;
          mapAlert.className = "form-alert is-visible is-info";
        } else {
          const summaryList = liveEntries
            .map(function (entry) {
              return (
                entry.bus.id +
                " (" +
                Number(entry.loc.lat).toFixed(4) +
                ", " +
                Number(entry.loc.lng).toFixed(4) +
                " • Updated " +
                (entry.loc.updatedAtLabel || "just now") +
                ")"
              );
            })
            .join(" | ");
          mapAlert.textContent =
            "Live GPS Active (" +
            liveEntries.length +
            "): " +
            summaryList;
          mapAlert.className = "form-alert is-visible is-success";
        }
      }

      if (!Tracker.isLeafletReady()) {
        Tracker.renderOfflineFallback(
          mapContainer,
          liveEntries.length === 0
            ? "Leaflet tiles unavailable offline. No buses are currently sharing real GPS."
            : "Leaflet tiles unavailable offline. Live GPS coordinates and last update times are shown above."
        );
        return;
      }

      if (!fleetMap) {
        const firstLoc = liveEntries.length > 0 ? liveEntries[0].loc : null;
        fleetMap = Tracker.createLeafletMap(
          mapContainer,
          firstLoc ? firstLoc.lat : null,
          firstLoc ? firstLoc.lng : null,
          firstLoc ? 14 : 2
        );
        if (fleetMap) {
          fleetMap.on("popupopen", function (e) {
            const popupEl = e.popup && e.popup.getElement ? e.popup.getElement() : null;
            if (!popupEl) return;
            const reviewBtn = popupEl.querySelector("[data-map-review-emg]");
            if (reviewBtn) {
              reviewBtn.addEventListener("click", function () {
                const emgId = reviewBtn.getAttribute("data-map-review-emg");
                Store.markEmergencyReviewing(emgId);
                renderOverviewCards();
                openEmergencyManagementModal("active", emgId);
              });
            }
          });
        }
      }
      if (!fleetMap) return;

      // Clear old markers
      Object.keys(fleetMarkers).forEach(function (id) {
        fleetMap.removeLayer(fleetMarkers[id]);
      });
      fleetMarkers = {};

      const esc = UI.escapeHtml;
      const boundsCoords = [];
      liveEntries.forEach(function (entry) {
        const bus = entry.bus;
        const summary = entry.summary;
        const loc = entry.loc;
        const isBroken = entry.isBroken;
        const isReplacement = entry.isReplacement;
        const variant = isBroken
          ? "emergency"
          : isReplacement
          ? "replacement"
          : "active";

        const icon = Tracker.createBusIcon(bus.id, variant);
        const routeName = summary && summary.route ? summary.route.name : "Unassigned";
        const driverName = summary && summary.driver ? summary.driver.name : "Unassigned";
        const roleTag = isBroken
          ? '<span style="color:#f87171;font-weight:700;">BREAKDOWN / EMERGENCY</span><br>'
          : isReplacement
          ? '<span style="color:#fbbf24;font-weight:700;">EMERGENCY REPLACEMENT BUS</span><br>'
          : "";
        const actionBtn =
          isBroken && emergencyByBus[bus.id]
            ? '<br><button type="button" class="btn btn-danger btn-xs" style="margin-top:6px;" data-map-review-emg="' +
              esc(emergencyByBus[bus.id].id) +
              '">Review &amp; Recommend Replacement</button>'
            : "";

        const popupHtml =
          '<div class="fleet-popup">' +
          roleTag +
          "<strong>" +
          esc(bus.id) +
          "</strong> (" +
          esc(bus.regNumber) +
          ")<br>" +
          "Route: " +
          esc(routeName) +
          "<br>Driver: " +
          esc(driverName) +
          "<br>Trip Status: " +
          esc(loc.tripStatus) +
          " (" +
          esc(bus.status) +
          ")" +
          "<br>Coordinates: " +
          Number(loc.lat).toFixed(5) +
          ", " +
          Number(loc.lng).toFixed(5) +
          (loc.accuracy != null ? " (±" + esc(loc.accuracy) + " m)" : "") +
          "<br>Last Update: " +
          esc(loc.updatedAtLabel || "--") +
          " (Real GPS)" +
          "<br>Seats: " +
          esc(summary ? summary.confirmedCount : 0) +
          " / " +
          esc(bus.totalSeats) +
          " (" +
          esc(summary ? summary.vacantSeats : bus.totalSeats) +
          " vacant)" +
          actionBtn +
          "</div>";

        const marker = window.L.marker([loc.lat, loc.lng], { icon: icon })
          .addTo(fleetMap)
          .bindPopup(popupHtml);
        fleetMarkers[bus.id] = marker;
        boundsCoords.push([loc.lat, loc.lng]);
      });

      if (boundsCoords.length === 1) {
        fleetMap.setView(boundsCoords[0], 14, { animate: true });
      } else if (boundsCoords.length > 1) {
        fleetMap.fitBounds(boundsCoords, { padding: [45, 45], maxZoom: 15 });
      }
    }

    /* ---------------- 1. Read-Only Summary Lists ---------------- */
    function openStudentListModal() {
      const data = Store.getData();
      const esc = UI.escapeHtml;
      const rows = data.students
        .map(function (st) {
          const conf = Store.getStudentConfirmationForToday(st);
          const bal = Math.max(0, (Number(st.totalFee) || 0) - (Number(st.paidFee) || 0));
          return (
            "<tr>" +
            "<td>" +
            esc(st.id) +
            "</td>" +
            "<td><strong>" +
            esc(st.name) +
            "</strong><br><small>" +
            esc(st.loginId) +
            "</small></td>" +
            "<td>" +
            esc(st.busId || "Unassigned") +
            "</td>" +
            "<td>" +
            esc(st.pickupStop || "--") +
            "</td>" +
            "<td>Rs. " +
            bal.toLocaleString() +
            "</td>" +
            "<td>" +
            esc(conf) +
            "</td>" +
            "</tr>"
          );
        })
        .join("");

      UI.openModal({
        title: "Total Students (" + data.students.length + ")",
        badge: "Demo Student Directory",
        bodyHtml:
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>ID</th><th>Student</th><th>Bus</th><th>Stop</th><th>Fee Due</th><th>Today</th></tr></thead><tbody>' +
          (rows || '<tr><td colspan="6">No demo students found.</td></tr>') +
          "</tbody></table></div>" +
          '<button type="button" class="btn btn-primary btn-sm" id="jump-manage-students">Open Student Management &amp; Assignments</button>',
        onReady: function (bodyEl) {
          bodyEl
            .querySelector("#jump-manage-students")
            .addEventListener("click", function () {
              openStudentManagementModal();
            });
        }
      });
    }

    function openBusListModal() {
      const data = Store.getData();
      const esc = UI.escapeHtml;
      const rows = data.buses
        .map(function (b) {
          const summary = Store.getBusSummary(b.id);
          return (
            "<tr>" +
            "<td><strong>" +
            esc(b.id) +
            "</strong></td>" +
            "<td>" +
            esc(b.regNumber) +
            "</td>" +
            "<td>" +
            esc(b.totalSeats) +
            " (" +
            esc(summary ? summary.vacantSeats : b.totalSeats) +
            " vacant)</td>" +
            "<td>" +
            esc(summary && summary.route ? summary.route.name : "Unassigned") +
            "</td>" +
            "<td>" +
            esc(summary && summary.driver ? summary.driver.name : "Unassigned") +
            "</td>" +
            "<td>" +
            esc(b.status) +
            "</td>" +
            "</tr>"
          );
        })
        .join("");

      UI.openModal({
        title: "Total Buses (" + data.buses.length + ")",
        badge: "Demo Fleet Directory",
        bodyHtml:
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>Bus ID</th><th>Reg No.</th><th>Capacity</th><th>Route</th><th>Driver</th><th>Status</th></tr></thead><tbody>' +
          (rows || '<tr><td colspan="6">No demo buses found.</td></tr>') +
          "</tbody></table></div>" +
          '<button type="button" class="btn btn-primary btn-sm" id="jump-manage-buses">Open Bus &amp; Capacity Management</button>',
        onReady: function (bodyEl) {
          bodyEl
            .querySelector("#jump-manage-buses")
            .addEventListener("click", function () {
              openBusManagementModal();
            });
        }
      });
    }

    function openDriverListModal() {
      const data = Store.getData();
      const esc = UI.escapeHtml;
      const rows = data.drivers
        .map(function (d) {
          return (
            "<tr>" +
            "<td>" +
            esc(d.id) +
            "</td>" +
            "<td><strong>" +
            esc(d.name) +
            "</strong></td>" +
            "<td>" +
            esc(d.phone) +
            "</td>" +
            "<td>" +
            esc(d.licenseNumber) +
            "</td>" +
            "<td>" +
            esc(d.assignedBusId || "Unassigned") +
            "</td>" +
            "</tr>"
          );
        })
        .join("");

      UI.openModal({
        title: "Total Drivers (" + data.drivers.length + ")",
        badge: "Demo Driver Directory",
        bodyHtml:
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>ID</th><th>Name</th><th>Phone</th><th>License</th><th>Bus</th></tr></thead><tbody>' +
          (rows || '<tr><td colspan="5">No demo drivers found.</td></tr>') +
          "</tbody></table></div>" +
          '<button type="button" class="btn btn-primary btn-sm" id="jump-manage-drivers">Open Driver Management</button>',
        onReady: function (bodyEl) {
          bodyEl
            .querySelector("#jump-manage-drivers")
            .addEventListener("click", function () {
              openDriverManagementModal();
            });
        }
      });
    }

    function openActiveBusesModal() {
      const data = Store.getData();
      const esc = UI.escapeHtml;
      const activeList = data.buses.filter(function (b) {
        return b.status === "Active";
      });
      const rows = activeList
        .map(function (b) {
          const s = Store.getBusSummary(b.id);
          return (
            "<tr>" +
            "<td><strong>" +
            esc(b.id) +
            "</strong></td>" +
            "<td>" +
            esc(b.regNumber) +
            "</td>" +
            "<td>" +
            esc(b.departureTime || "07:30 AM") +
            " &rarr; " +
            esc(b.arrivalTime || "08:20 AM") +
            "</td>" +
            "<td>" +
            esc(b.scheduleStatus || "On Time") +
            "</td>" +
            "<td>" +
            esc(s ? s.confirmedCount : 0) +
            " / " +
            esc(b.totalSeats) +
            "</td>" +
            "</tr>"
          );
        })
        .join("");

      UI.openModal({
        title: "Active Buses (" + activeList.length + ")",
        badge: "Active Fleet Status",
        bodyHtml:
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>Bus ID</th><th>Reg No.</th><th>Fixed Timings</th><th>Status</th><th>Confirmed / Seats</th></tr></thead><tbody>' +
          (rows || '<tr><td colspan="5">No active buses currently configured.</td></tr>') +
          "</tbody></table></div>"
      });
    }

    function openBusAssignmentsModal() {
      const data = Store.getData();
      const esc = UI.escapeHtml;
      const busOpts = function (selected) {
        return ['<option value="">-- Unassigned --</option>']
          .concat(
            data.buses.map(function (b) {
              return (
                '<option value="' +
                esc(b.id) +
                '" ' +
                (selected === b.id ? "selected" : "") +
                ">" +
                esc(b.id) +
                " (" +
                esc(b.regNumber) +
                ")</option>"
              );
            })
          )
          .join("");
      };

      const rows = data.students
        .map(function (st) {
          return (
            "<tr>" +
            "<td><strong>" +
            esc(st.name) +
            "</strong><br><small>" +
            esc(st.id) +
            "</small></td>" +
            "<td>" +
            esc(st.pickupStop || "--") +
            "</td>" +
            '<td><select class="form-select" style="min-height:34px;padding:0.25rem 0.5rem;font-size:0.85rem;" data-quick-assign="' +
            esc(st.id) +
            '">' +
            busOpts(st.busId) +
            "</select></td>" +
            "</tr>"
          );
        })
        .join("");

      UI.openModal({
        title: "Assign & Change Student Buses",
        badge: "Demo Bus Assignments",
        bodyHtml:
          '<p class="modal-body">Select a bus for any student below to immediately update their assignment in localStorage.</p>' +
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>Student</th><th>Pickup Point</th><th>Assigned Bus</th></tr></thead><tbody>' +
          (rows || '<tr><td colspan="3">No students found.</td></tr>') +
          "</tbody></table></div>",
        onReady: function (bodyEl) {
          bodyEl.querySelectorAll("[data-quick-assign]").forEach(function (sel) {
            sel.addEventListener("change", function () {
              const stId = sel.getAttribute("data-quick-assign");
              const newBus = sel.value;
              const latest = Store.getData();
              const st = latest.students.find(function (s) {
                return s.id === stId;
              });
              if (st) {
                if (st.busId && st.busId !== newBus) {
                  st.previousBusId = st.busId;
                  st.busChangeNote =
                    "Your bus assignment was changed from " +
                    st.busId +
                    " to " +
                    (newBus || "Unassigned") +
                    " by Transport Authority (Demo).";
                }
                st.busId = newBus;
                Store.saveData(latest);
                renderOverviewCards();
                UI.showToast(
                  "Assigned " + st.name + " to " + (newBus || "Unassigned") + ".",
                  "success"
                );
              }
            });
          });
        }
      });
    }

    function openSchedulesModal() {
      const data = Store.getData();
      const esc = UI.escapeHtml;
      const cardsHtml = data.buses
        .map(function (b) {
          const st = b.scheduleStatus || "On Time";
          return (
            '<div class="panel-section">' +
            '  <h3 class="panel-section-title">' +
            esc(b.id) +
            " (" +
            esc(b.regNumber) +
            ")</h3>" +
            '  <form data-schedule-form="' +
            esc(b.id) +
            '" novalidate>' +
            '    <div class="form-row">' +
            '      <div class="form-group"><label class="form-label">Departure Time *</label><input type="text" class="form-input" name="dep" value="' +
            esc(b.departureTime || "07:30 AM") +
            '" placeholder="07:30 AM" required /></div>' +
            '      <div class="form-group"><label class="form-label">Expected Arrival *</label><input type="text" class="form-input" name="arr" value="' +
            esc(b.arrivalTime || "08:20 AM") +
            '" placeholder="08:20 AM" required /></div>' +
            "    </div>" +
            '    <div class="form-row">' +
            '      <div class="form-group"><label class="form-label">Bus Status</label><select class="form-select" name="status">' +
            '        <option value="On Time" ' +
            (st === "On Time" ? "selected" : "") +
            ">On Time</option>" +
            '        <option value="Delayed" ' +
            (st === "Delayed" ? "selected" : "") +
            ">Delayed</option>" +
            '        <option value="Not Started" ' +
            (st === "Not Started" ? "selected" : "") +
            ">Not Started</option>" +
            "      </select></div>" +
            '      <div class="form-group" style="display:flex;align-items:flex-end;"><button type="submit" class="btn btn-primary btn-sm btn-full">Save Timings</button></div>' +
            "    </div>" +
            "  </form>" +
            "</div>"
          );
        })
        .join("");

      UI.openModal({
        title: "Fixed Bus Departure & Arrival Times",
        badge: "Demo Schedule Manager",
        bodyHtml:
          '<p class="modal-body">Updates here reflect immediately on the Student and Driver dashboards.</p>' +
          (cardsHtml || "<p>No buses found.</p>"),
        onReady: function (bodyEl) {
          bodyEl.querySelectorAll("[data-schedule-form]").forEach(function (form) {
            form.addEventListener("submit", function (e) {
              e.preventDefault();
              const busId = form.getAttribute("data-schedule-form");
              const dep = form.querySelector('[name="dep"]').value.trim();
              const arr = form.querySelector('[name="arr"]').value.trim();
              const status = form.querySelector('[name="status"]').value;
              if (!dep || !arr) {
                UI.showToast("Please enter both Departure and Arrival times.", "error");
                return;
              }
              const latest = Store.getData();
              const bus = latest.buses.find(function (b) {
                return b.id === busId;
              });
              if (bus) {
                bus.departureTime = dep;
                bus.arrivalTime = arr;
                bus.scheduleStatus = status;
                Store.saveData(latest);
                renderOverviewCards();
                UI.showToast("Saved fixed timings for " + busId + ".", "success");
              }
            });
          });
        }
      });
    }

    /* ---------------- 2. Bus Management & Capacity ---------------- */
    function openBusManagementModal(editBusId) {
      const data = Store.getData();
      const esc = UI.escapeHtml;
      const editingBus = editBusId
        ? data.buses.find(function (b) {
            return b.id === editBusId;
          })
        : null;

      const routeOptions = ['<option value="">-- Unassigned --</option>']
        .concat(
          data.routes.map(function (r) {
            const sel = editingBus && editingBus.routeId === r.id ? "selected" : "";
            return (
              '<option value="' + esc(r.id) + '" ' + sel + ">" + esc(r.name) + "</option>"
            );
          })
        )
        .join("");

      const driverOptions = ['<option value="">-- Unassigned --</option>']
        .concat(
          data.drivers.map(function (d) {
            const sel = editingBus && editingBus.driverId === d.id ? "selected" : "";
            return (
              '<option value="' + esc(d.id) + '" ' + sel + ">" + esc(d.name) + " (" + esc(d.id) + ")</option>"
            );
          })
        )
        .join("");

      const busRows = data.buses
        .map(function (b) {
          return (
            "<tr>" +
            "<td><strong>" +
            esc(b.id) +
            "</strong></td>" +
            "<td>" +
            esc(b.regNumber) +
            "</td>" +
            "<td>" +
            esc(b.totalSeats) +
            " seats</td>" +
            "<td>" +
            esc(b.status) +
            "</td>" +
            '<td class="table-actions">' +
            '  <button type="button" class="btn btn-secondary btn-xs" data-edit-bus="' +
            esc(b.id) +
            '">Edit</button>' +
            '  <button type="button" class="btn btn-outline-danger btn-xs" data-delete-bus="' +
            esc(b.id) +
            '">Delete</button>' +
            "</td>" +
            "</tr>"
          );
        })
        .join("");

      UI.openModal({
        title: "Bus & Capacity Management",
        badge: "Demo CRUD (localStorage)",
        bodyHtml:
          '<div id="bus-form-alert" class="form-alert" role="alert"></div>' +
          '<div class="panel-section">' +
          '  <h3 class="panel-section-title">' +
          (editingBus ? "Edit Bus: " + esc(editingBus.id) : "Add New Demo Bus") +
          "</h3>" +
          '  <form id="bus-crud-form" novalidate>' +
          '    <div class="form-row">' +
          '      <div class="form-group"><label for="bus-id" class="form-label">Bus ID *</label><input id="bus-id" class="form-input" value="' +
          esc(editingBus ? editingBus.id : "") +
          '" ' +
          (editingBus ? "readonly" : "") +
          ' placeholder="e.g. BUS-104" required /></div>' +
          '      <div class="form-group"><label for="bus-reg" class="form-label">Registration No. *</label><input id="bus-reg" class="form-input" value="' +
          esc(editingBus ? editingBus.regNumber : "") +
          '" placeholder="e.g. KA-01-SB-104" required /></div>' +
          "    </div>" +
          '    <div class="form-row">' +
          '      <div class="form-group"><label for="bus-seats" class="form-label">Seat Capacity *</label><input type="number" min="1" max="120" id="bus-seats" class="form-input" value="' +
          esc(editingBus ? editingBus.totalSeats : "40") +
          '" required /></div>' +
          '      <div class="form-group"><label for="bus-status" class="form-label">Status</label><select id="bus-status" class="form-select">' +
          '        <option value="Active" ' +
          (editingBus && editingBus.status === "Active" ? "selected" : "") +
          ">Active</option>" +
          '        <option value="Standby" ' +
          (editingBus && editingBus.status === "Standby" ? "selected" : "") +
          ">Standby</option>" +
          '        <option value="Maintenance" ' +
          (editingBus && editingBus.status === "Maintenance" ? "selected" : "") +
          ">Maintenance</option>" +
          "      </select></div>" +
          "    </div>" +
          '    <div class="form-row">' +
          '      <div class="form-group"><label for="bus-route" class="form-label">Route</label><select id="bus-route" class="form-select">' +
          routeOptions +
          "</select></div>" +
          '      <div class="form-group"><label for="bus-driver" class="form-label">Driver</label><select id="bus-driver" class="form-select">' +
          driverOptions +
          "</select></div>" +
          "    </div>" +
          '    <div class="btn-row">' +
          '      <button type="submit" class="btn btn-primary btn-sm">' +
          (editingBus ? "Save Bus Changes" : "Add Bus") +
          "</button>" +
          (editingBus
            ? '<button type="button" class="btn btn-secondary btn-sm" id="cancel-edit-bus">Cancel Edit</button>'
            : "") +
          "    </div>" +
          "  </form>" +
          "</div>" +
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>ID</th><th>Reg No.</th><th>Capacity</th><th>Status</th><th>Actions</th></tr></thead><tbody>' +
          (busRows || '<tr><td colspan="5">No buses added yet.</td></tr>') +
          "</tbody></table></div>",
        onReady: function (bodyEl) {
          const form = bodyEl.querySelector("#bus-crud-form");
          const alertBox = bodyEl.querySelector("#bus-form-alert");

          form.addEventListener("submit", function (e) {
            e.preventDefault();
            const id = bodyEl.querySelector("#bus-id").value.trim().toUpperCase();
            const reg = bodyEl.querySelector("#bus-reg").value.trim();
            const seats = parseInt(bodyEl.querySelector("#bus-seats").value, 10);
            const status = bodyEl.querySelector("#bus-status").value;
            const routeId = bodyEl.querySelector("#bus-route").value;
            const driverId = bodyEl.querySelector("#bus-driver").value;

            if (!id || !reg || isNaN(seats) || seats < 1 || seats > 120) {
              alertBox.textContent =
                "Please enter a valid Bus ID, Registration No., and Seat Capacity (1-120).";
              alertBox.className = "form-alert is-visible is-error";
              return;
            }

            const latest = Store.getData();
            if (!editingBus) {
              const exists = latest.buses.some(function (b) {
                return b.id === id;
              });
              if (exists) {
                alertBox.textContent = "A bus with ID " + id + " already exists.";
                alertBox.className = "form-alert is-visible is-error";
                return;
              }
              latest.buses.push({
                id: id,
                regNumber: reg,
                totalSeats: seats,
                routeId: routeId,
                driverId: driverId,
                status: status
              });
            } else {
              const target = latest.buses.find(function (b) {
                return b.id === editingBus.id;
              });
              if (target) {
                target.regNumber = reg;
                target.totalSeats = seats;
                target.routeId = routeId;
                target.driverId = driverId;
                target.status = status;
              }
            }

            // Keep driver.assignedBusId synced with bus.driverId
            latest.drivers.forEach(function (d) {
              if (driverId && d.id === driverId) {
                d.assignedBusId = id;
              } else if (d.assignedBusId === id) {
                d.assignedBusId = "";
              }
            });

            Store.saveData(latest);
            renderOverviewCards();
            UI.showToast(
              editingBus ? "Updated bus " + id + "." : "Added demo bus " + id + ".",
              "success"
            );
            openBusManagementModal();
          });

          const cancelBtn = bodyEl.querySelector("#cancel-edit-bus");
          if (cancelBtn) {
            cancelBtn.addEventListener("click", function () {
              openBusManagementModal();
            });
          }

          bodyEl.querySelectorAll("[data-edit-bus]").forEach(function (btn) {
            btn.addEventListener("click", function () {
              openBusManagementModal(btn.getAttribute("data-edit-bus"));
            });
          });

          bodyEl.querySelectorAll("[data-delete-bus]").forEach(function (btn) {
            btn.addEventListener("click", function () {
              const busId = btn.getAttribute("data-delete-bus");
              UI.showConfirm({
                title: "Delete Bus " + busId + "?",
                message:
                  "This removes demo bus " +
                  busId +
                  " and unassigns students/drivers linked to it.",
                confirmText: "Delete Bus",
                onConfirm: function () {
                  const latest = Store.getData();
                  latest.buses = latest.buses.filter(function (b) {
                    return b.id !== busId;
                  });
                  latest.students.forEach(function (s) {
                    if (s.busId === busId) s.busId = "";
                  });
                  latest.drivers.forEach(function (d) {
                    if (d.assignedBusId === busId) d.assignedBusId = "";
                  });
                  Store.saveData(latest);
                  renderOverviewCards();
                  UI.showToast("Deleted bus " + busId + ".", "info");
                  openBusManagementModal();
                }
              });
            });
          });
        }
      });
    }

    /* ---------------- 3. Student Management & Bus Assignments ---------------- */
    function openStudentManagementModal(editStudentId) {
      const data = Store.getData();
      const esc = UI.escapeHtml;
      const editingStudent = editStudentId
        ? data.students.find(function (s) {
            return s.id === editStudentId;
          })
        : null;

      function buildBusOptions(selectedBusId) {
        return ['<option value="">-- Unassigned --</option>']
          .concat(
            data.buses.map(function (b) {
              const sel = selectedBusId === b.id ? "selected" : "";
              return (
                '<option value="' + esc(b.id) + '" ' + sel + ">" + esc(b.id) + " (" + esc(b.regNumber) + ")</option>"
              );
            })
          )
          .join("");
      }

      const studentRows = data.students
        .map(function (st) {
          return (
            "<tr>" +
            "<td>" +
            esc(st.id) +
            "</td>" +
            "<td><strong>" +
            esc(st.name) +
            "</strong><br><small>" +
            esc(st.loginId) +
            "</small></td>" +
            "<td>" +
            '<select class="form-select" style="min-height:34px;padding:0.25rem 0.4rem;font-size:0.84rem;" data-assign-student-bus="' +
            esc(st.id) +
            '" aria-label="Assign bus for ' +
            esc(st.name) +
            '">' +
            buildBusOptions(st.busId) +
            "</select>" +
            "</td>" +
            "<td>" +
            esc(st.pickupStop || "--") +
            "</td>" +
            '<td class="table-actions">' +
            '  <button type="button" class="btn btn-secondary btn-xs" data-edit-student="' +
            esc(st.id) +
            '">Edit</button>' +
            '  <button type="button" class="btn btn-outline-danger btn-xs" data-delete-student="' +
            esc(st.id) +
            '">Delete</button>' +
            "</td>" +
            "</tr>"
          );
        })
        .join("");

      UI.openModal({
        title: "Student Management & Bus Assignments",
        badge: "Demo CRUD (localStorage)",
        bodyHtml:
          '<div id="student-form-alert" class="form-alert" role="alert"></div>' +
          '<div class="panel-section">' +
          '  <h3 class="panel-section-title">' +
          (editingStudent
            ? "Edit Student: " + esc(editingStudent.name)
            : "Add New Demo Student") +
          "</h3>" +
          '  <form id="student-crud-form" novalidate>' +
          '    <div class="form-row">' +
          '      <div class="form-group"><label for="stu-name" class="form-label">Full Name *</label><input id="stu-name" class="form-input" value="' +
          esc(editingStudent ? editingStudent.name : "") +
          '" placeholder="e.g. Kavya Menon" required /></div>' +
          '      <div class="form-group"><label for="stu-login" class="form-label">Login ID *</label><input id="stu-login" class="form-input" value="' +
          esc(editingStudent ? editingStudent.loginId : "") +
          '" placeholder="e.g. student05" required /></div>' +
          "    </div>" +
          '    <div class="form-row">' +
          '      <div class="form-group"><label for="stu-bus" class="form-label">Assigned Bus</label><select id="stu-bus" class="form-select">' +
          buildBusOptions(editingStudent ? editingStudent.busId : "BUS-101") +
          "</select></div>" +
          '      <div class="form-group"><label for="stu-stop" class="form-label">Pickup Stop *</label><input id="stu-stop" class="form-input" value="' +
          esc(editingStudent ? editingStudent.pickupStop : "") +
          '" placeholder="e.g. City Central Plaza" required /></div>' +
          "    </div>" +
          '    <div class="form-row">' +
          '      <div class="form-group"><label for="stu-total-fee" class="form-label">Total Fee (Rs.)</label><input type="number" min="0" id="stu-total-fee" class="form-input" value="' +
          esc(editingStudent ? editingStudent.totalFee : "12000") +
          '" /></div>' +
          '      <div class="form-group"><label for="stu-paid-fee" class="form-label">Paid Fee (Rs.)</label><input type="number" min="0" id="stu-paid-fee" class="form-input" value="' +
          esc(editingStudent ? editingStudent.paidFee : "0") +
          '" /></div>' +
          "    </div>" +
          '    <div class="btn-row">' +
          '      <button type="submit" class="btn btn-primary btn-sm">' +
          (editingStudent ? "Save Student Changes" : "Add Student") +
          "</button>" +
          (editingStudent
            ? '<button type="button" class="btn btn-secondary btn-sm" id="cancel-edit-student">Cancel Edit</button>'
            : "") +
          "    </div>" +
          "  </form>" +
          "</div>" +
          '<p class="form-help" style="margin-bottom:0.5rem;">Tip: Use the Assigned Bus dropdown in any row to reassign a student directly.</p>' +
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>ID</th><th>Student</th><th>Assigned Bus</th><th>Pickup Stop</th><th>Actions</th></tr></thead><tbody>' +
          (studentRows || '<tr><td colspan="5">No students added yet.</td></tr>') +
          "</tbody></table></div>",
        onReady: function (bodyEl) {
          const form = bodyEl.querySelector("#student-crud-form");
          const alertBox = bodyEl.querySelector("#student-form-alert");

          form.addEventListener("submit", function (e) {
            e.preventDefault();
            const name = bodyEl.querySelector("#stu-name").value.trim();
            const loginId = bodyEl.querySelector("#stu-login").value.trim();
            const busId = bodyEl.querySelector("#stu-bus").value;
            const pickupStop = bodyEl.querySelector("#stu-stop").value.trim();
            const totalFee = Math.max(
              0,
              Number(bodyEl.querySelector("#stu-total-fee").value) || 0
            );
            const paidFee = Math.max(
              0,
              Number(bodyEl.querySelector("#stu-paid-fee").value) || 0
            );

            if (!name || !loginId || !pickupStop) {
              alertBox.textContent =
                "Please fill in Student Name, Login ID, and Pickup Stop.";
              alertBox.className = "form-alert is-visible is-error";
              return;
            }

            if (paidFee > totalFee) {
              alertBox.textContent = "Paid Fee cannot exceed Total Fee.";
              alertBox.className = "form-alert is-visible is-error";
              return;
            }

            const latest = Store.getData();
            if (!editingStudent) {
              latest.students.push({
                id: Store.generateId("STU"),
                loginId: loginId,
                name: name,
                phone: "+91 90000 00000",
                busId: busId,
                pickupStop: pickupStop,
                totalFee: totalFee,
                paidFee: paidFee,
                installments: [
                  {
                    label: "Demo Fee Plan",
                    amount: totalFee,
                    dueDate: "2026-12-15",
                    status: paidFee >= totalFee ? "Paid" : "Due"
                  }
                ],
                confirmation: {
                  date: Store.getTodayKey(),
                  status: "PENDING"
                }
              });
            } else {
              const target = latest.students.find(function (s) {
                return s.id === editingStudent.id;
              });
              if (target) {
                target.name = name;
                target.loginId = loginId;
                target.busId = busId;
                target.pickupStop = pickupStop;
                target.totalFee = totalFee;
                target.paidFee = paidFee;
              }
            }

            Store.saveData(latest);
            renderOverviewCards();
            UI.showToast(
              editingStudent
                ? "Updated student " + name + "."
                : "Added demo student " + name + ".",
              "success"
            );
            openStudentManagementModal();
          });

          const cancelBtn = bodyEl.querySelector("#cancel-edit-student");
          if (cancelBtn) {
            cancelBtn.addEventListener("click", function () {
              openStudentManagementModal();
            });
          }

          bodyEl
            .querySelectorAll("[data-assign-student-bus]")
            .forEach(function (selectEl) {
              selectEl.addEventListener("change", function () {
                const stId = selectEl.getAttribute("data-assign-student-bus");
                const newBusId = selectEl.value;
                const latest = Store.getData();
                const st = latest.students.find(function (s) {
                  return s.id === stId;
                });
                if (st) {
                  st.busId = newBusId;
                  Store.saveData(latest);
                  renderOverviewCards();
                  UI.showToast(
                    "Assigned " +
                      st.name +
                      " to " +
                      (newBusId || "Unassigned") +
                      ".",
                    "success"
                  );
                }
              });
            });

          bodyEl.querySelectorAll("[data-edit-student]").forEach(function (btn) {
            btn.addEventListener("click", function () {
              openStudentManagementModal(btn.getAttribute("data-edit-student"));
            });
          });

          bodyEl.querySelectorAll("[data-delete-student]").forEach(function (btn) {
            btn.addEventListener("click", function () {
              const stId = btn.getAttribute("data-delete-student");
              UI.showConfirm({
                title: "Delete Student Record?",
                message: "Remove demo student " + stId + " from localStorage?",
                confirmText: "Delete Student",
                onConfirm: function () {
                  const latest = Store.getData();
                  latest.students = latest.students.filter(function (s) {
                    return s.id !== stId;
                  });
                  Store.saveData(latest);
                  renderOverviewCards();
                  UI.showToast("Deleted student " + stId + ".", "info");
                  openStudentManagementModal();
                }
              });
            });
          });
        }
      });
    }

    /* ---------------- 4. Driver Management ---------------- */
    function openDriverManagementModal(editDriverId) {
      const data = Store.getData();
      const esc = UI.escapeHtml;
      const editingDriver = editDriverId
        ? data.drivers.find(function (d) {
            return d.id === editDriverId;
          })
        : null;

      const busOptions = ['<option value="">-- Unassigned --</option>']
        .concat(
          data.buses.map(function (b) {
            const sel =
              editingDriver && editingDriver.assignedBusId === b.id ? "selected" : "";
            return (
              '<option value="' + esc(b.id) + '" ' + sel + ">" + esc(b.id) + "</option>"
            );
          })
        )
        .join("");

      const driverRows = data.drivers
        .map(function (d) {
          return (
            "<tr>" +
            "<td>" +
            esc(d.id) +
            "</td>" +
            "<td><strong>" +
            esc(d.name) +
            "</strong><br><small>" +
            esc(d.loginId) +
            "</small></td>" +
            "<td>" +
            esc(d.phone) +
            "</td>" +
            "<td>" +
            esc(d.assignedBusId || "Unassigned") +
            "</td>" +
            '<td class="table-actions">' +
            '  <button type="button" class="btn btn-secondary btn-xs" data-edit-driver="' +
            esc(d.id) +
            '">Edit</button>' +
            '  <button type="button" class="btn btn-outline-danger btn-xs" data-delete-driver="' +
            esc(d.id) +
            '">Delete</button>' +
            "</td>" +
            "</tr>"
          );
        })
        .join("");

      UI.openModal({
        title: "Driver Management",
        badge: "Demo CRUD (localStorage)",
        bodyHtml:
          '<div id="driver-form-alert" class="form-alert" role="alert"></div>' +
          '<div class="panel-section">' +
          '  <h3 class="panel-section-title">' +
          (editingDriver
            ? "Edit Driver: " + esc(editingDriver.name)
            : "Add New Demo Driver") +
          "</h3>" +
          '  <form id="driver-crud-form" novalidate>' +
          '    <div class="form-row">' +
          '      <div class="form-group"><label for="drv-name" class="form-label">Driver Name *</label><input id="drv-name" class="form-input" value="' +
          esc(editingDriver ? editingDriver.name : "") +
          '" placeholder="e.g. Mahesh Rao" required /></div>' +
          '      <div class="form-group"><label for="drv-login" class="form-label">Login ID *</label><input id="drv-login" class="form-input" value="' +
          esc(editingDriver ? editingDriver.loginId : "") +
          '" placeholder="e.g. driver03" required /></div>' +
          "    </div>" +
          '    <div class="form-row">' +
          '      <div class="form-group"><label for="drv-phone" class="form-label">Demo Phone *</label><input id="drv-phone" class="form-input" value="' +
          esc(editingDriver ? editingDriver.phone : "") +
          '" placeholder="+91 98765 00000" required /></div>' +
          '      <div class="form-group"><label for="drv-license" class="form-label">License No. *</label><input id="drv-license" class="form-input" value="' +
          esc(editingDriver ? editingDriver.licenseNumber : "") +
          '" placeholder="DL-KA01-2023-1234" required /></div>' +
          "    </div>" +
          '    <div class="form-group"><label for="drv-bus" class="form-label">Assigned Bus</label><select id="drv-bus" class="form-select">' +
          busOptions +
          "</select></div>" +
          '    <div class="btn-row">' +
          '      <button type="submit" class="btn btn-primary btn-sm">' +
          (editingDriver ? "Save Driver Changes" : "Add Driver") +
          "</button>" +
          (editingDriver
            ? '<button type="button" class="btn btn-secondary btn-sm" id="cancel-edit-driver">Cancel Edit</button>'
            : "") +
          "    </div>" +
          "  </form>" +
          "</div>" +
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>ID</th><th>Driver</th><th>Phone</th><th>Bus</th><th>Actions</th></tr></thead><tbody>' +
          (driverRows || '<tr><td colspan="5">No drivers added yet.</td></tr>') +
          "</tbody></table></div>",
        onReady: function (bodyEl) {
          const form = bodyEl.querySelector("#driver-crud-form");
          const alertBox = bodyEl.querySelector("#driver-form-alert");

          form.addEventListener("submit", function (e) {
            e.preventDefault();
            const name = bodyEl.querySelector("#drv-name").value.trim();
            const loginId = bodyEl.querySelector("#drv-login").value.trim();
            const phone = bodyEl.querySelector("#drv-phone").value.trim();
            const licenseNumber = bodyEl.querySelector("#drv-license").value.trim();
            const assignedBusId = bodyEl.querySelector("#drv-bus").value;

            if (!name || !loginId || !phone || !licenseNumber) {
              alertBox.textContent =
                "Please fill in Driver Name, Login ID, Phone, and License Number.";
              alertBox.className = "form-alert is-visible is-error";
              return;
            }

            const latest = Store.getData();
            let driverId = editingDriver ? editingDriver.id : Store.generateId("DRV");
            if (!editingDriver) {
              latest.drivers.push({
                id: driverId,
                loginId: loginId,
                name: name,
                phone: phone,
                licenseNumber: licenseNumber,
                assignedBusId: assignedBusId
              });
            } else {
              const target = latest.drivers.find(function (d) {
                return d.id === editingDriver.id;
              });
              if (target) {
                target.name = name;
                target.loginId = loginId;
                target.phone = phone;
                target.licenseNumber = licenseNumber;
                target.assignedBusId = assignedBusId;
              }
            }

            latest.buses.forEach(function (b) {
              if (assignedBusId && b.id === assignedBusId) {
                b.driverId = driverId;
              } else if (b.driverId === driverId) {
                b.driverId = "";
              }
            });

            Store.saveData(latest);
            renderOverviewCards();
            UI.showToast(
              editingDriver
                ? "Updated driver " + name + "."
                : "Added demo driver " + name + ".",
              "success"
            );
            openDriverManagementModal();
          });

          const cancelBtn = bodyEl.querySelector("#cancel-edit-driver");
          if (cancelBtn) {
            cancelBtn.addEventListener("click", function () {
              openDriverManagementModal();
            });
          }

          bodyEl.querySelectorAll("[data-edit-driver]").forEach(function (btn) {
            btn.addEventListener("click", function () {
              openDriverManagementModal(btn.getAttribute("data-edit-driver"));
            });
          });

          bodyEl.querySelectorAll("[data-delete-driver]").forEach(function (btn) {
            btn.addEventListener("click", function () {
              const drvId = btn.getAttribute("data-delete-driver");
              UI.showConfirm({
                title: "Delete Driver Record?",
                message: "Remove demo driver " + drvId + " from localStorage?",
                confirmText: "Delete Driver",
                onConfirm: function () {
                  const latest = Store.getData();
                  latest.drivers = latest.drivers.filter(function (d) {
                    return d.id !== drvId;
                  });
                  latest.buses.forEach(function (b) {
                    if (b.driverId === drvId) b.driverId = "";
                  });
                  Store.saveData(latest);
                  renderOverviewCards();
                  UI.showToast("Deleted driver " + drvId + ".", "info");
                  openDriverManagementModal();
                }
              });
            });
          });
        }
      });
    }

    /* ---------------- 5. Routes Management ---------------- */
    function openRoutesModal(editRouteId) {
      const data = Store.getData();
      const esc = UI.escapeHtml;
      const editingRoute = editRouteId
        ? data.routes.find(function (r) {
            return r.id === editRouteId;
          })
        : null;

      const routeCards = data.routes
        .map(function (r) {
          const stopsText = r.stops
            .map(function (s, idx) {
              return idx + 1 + ". " + esc(s);
            })
            .join("<br>");
          return (
            '<article class="list-item-card">' +
            '  <div class="list-item-header">' +
            '    <h4 class="list-item-title">' +
            esc(r.id) +
            " — " +
            esc(r.name) +
            "</h4>" +
            '    <button type="button" class="btn btn-secondary btn-xs" data-edit-route="' +
            esc(r.id) +
            '">Edit Route</button>' +
            "  </div>" +
            '  <p class="list-item-body">' +
            stopsText +
            "</p>" +
            "</article>"
          );
        })
        .join("");

      UI.openModal({
        title: "Routes & Pickup Points",
        badge: "Demo Route Editor",
        bodyHtml:
          '<div id="route-form-alert" class="form-alert" role="alert"></div>' +
          '<div class="panel-section">' +
          '  <h3 class="panel-section-title">' +
          (editingRoute ? "Edit Route: " + esc(editingRoute.name) : "Add New Demo Route") +
          "</h3>" +
          '  <form id="route-crud-form" novalidate>' +
          '    <div class="form-group"><label for="route-name" class="form-label">Route Name *</label><input id="route-name" class="form-input" value="' +
          esc(editingRoute ? editingRoute.name : "") +
          '" placeholder="e.g. West Express" required /></div>' +
          '    <div class="form-group"><label for="route-stops" class="form-label">Pickup Points in Order (one per line) *</label><textarea id="route-stops" class="form-textarea" placeholder="Stop 1 (07:30 AM)&#10;Stop 2 (07:45 AM)&#10;College Main Block (08:15 AM)" required>' +
          esc(editingRoute ? editingRoute.stops.join("\n") : "") +
          "</textarea></div>" +
          '    <div class="btn-row">' +
          '      <button type="submit" class="btn btn-primary btn-sm">' +
          (editingRoute ? "Save Route Changes" : "Add Route") +
          "</button>" +
          (editingRoute
            ? '<button type="button" class="btn btn-secondary btn-sm" id="cancel-edit-route">Cancel Edit</button>'
            : "") +
          "    </div>" +
          "  </form>" +
          "</div>" +
          '<div class="stack-list">' +
          routeCards +
          "</div>",
        onReady: function (bodyEl) {
          const form = bodyEl.querySelector("#route-crud-form");
          const alertBox = bodyEl.querySelector("#route-form-alert");

          form.addEventListener("submit", function (e) {
            e.preventDefault();
            const name = bodyEl.querySelector("#route-name").value.trim();
            const stopsRaw = bodyEl.querySelector("#route-stops").value;
            const stops = stopsRaw
              .split(/\r?\n/)
              .map(function (s) {
                return s.trim();
              })
              .filter(Boolean);

            if (!name || stops.length === 0) {
              alertBox.textContent =
                "Please enter a Route Name and at least one pickup point.";
              alertBox.className = "form-alert is-visible is-error";
              return;
            }

            const latest = Store.getData();
            if (!editingRoute) {
              latest.routes.push({
                id: Store.generateId("R"),
                name: name,
                stops: stops
              });
            } else {
              const target = latest.routes.find(function (r) {
                return r.id === editingRoute.id;
              });
              if (target) {
                target.name = name;
                target.stops = stops;
              }
            }

            Store.saveData(latest);
            renderOverviewCards();
            UI.showToast("Saved route " + name + ".", "success");
            openRoutesModal();
          });

          const cancelBtn = bodyEl.querySelector("#cancel-edit-route");
          if (cancelBtn) {
            cancelBtn.addEventListener("click", function () {
              openRoutesModal();
            });
          }

          bodyEl.querySelectorAll("[data-edit-route]").forEach(function (btn) {
            btn.addEventListener("click", function () {
              openRoutesModal(btn.getAttribute("data-edit-route"));
            });
          });
        }
      });
    }

    /* ---------------- 6. Fees Management ---------------- */
    function openFeesModal(editStudentId) {
      const data = Store.getData();
      const esc = UI.escapeHtml;
      const targetStudent = editStudentId
        ? data.students.find(function (s) {
            return s.id === editStudentId;
          })
        : data.students[0];

      const rows = data.students
        .map(function (st) {
          const total = Number(st.totalFee) || 0;
          const paid = Number(st.paidFee) || 0;
          const bal = Math.max(0, total - paid);
          return (
            "<tr>" +
            "<td><strong>" +
            esc(st.name) +
            "</strong><br><small>" +
            esc(st.id) +
            "</small></td>" +
            "<td>Rs. " +
            total.toLocaleString() +
            "</td>" +
            "<td>Rs. " +
            paid.toLocaleString() +
            "</td>" +
            "<td>Rs. " +
            bal.toLocaleString() +
            "</td>" +
            '<td><span class="status-pill ' +
            (bal === 0 ? "is-green" : "is-amber") +
            '">' +
            (bal === 0 ? "Paid" : "Due") +
            "</span></td>" +
            '<td><button type="button" class="btn btn-secondary btn-xs" data-edit-fee="' +
            esc(st.id) +
            '">Update Fee</button></td>' +
            "</tr>"
          );
        })
        .join("");

      UI.openModal({
        title: "Student Fee Records",
        badge: "Demo Fee Manager",
        bodyHtml:
          '<div id="fee-form-alert" class="form-alert" role="alert"></div>' +
          (targetStudent
            ? '<div class="panel-section">' +
              '  <h3 class="panel-section-title">Update Demo Fee: ' +
              esc(targetStudent.name) +
              " (" +
              esc(targetStudent.id) +
              ")</h3>" +
              '  <form id="fee-update-form" novalidate>' +
              '    <div class="form-row">' +
              '      <div class="form-group"><label for="fee-total" class="form-label">Total Fee (Rs.) *</label><input type="number" min="0" id="fee-total" class="form-input" value="' +
              esc(targetStudent.totalFee) +
              '" required /></div>' +
              '      <div class="form-group"><label for="fee-paid" class="form-label">Paid Amount (Rs.) *</label><input type="number" min="0" id="fee-paid" class="form-input" value="' +
              esc(targetStudent.paidFee) +
              '" required /></div>' +
              "    </div>" +
              '    <button type="submit" class="btn btn-primary btn-sm">Save Fee Update</button>' +
              "  </form>" +
              "</div>"
            : "") +
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>Student</th><th>Total</th><th>Paid</th><th>Balance</th><th>Status</th><th>Action</th></tr></thead><tbody>' +
          (rows || '<tr><td colspan="6">No student fee records found.</td></tr>') +
          "</tbody></table></div>",
        onReady: function (bodyEl) {
          const form = bodyEl.querySelector("#fee-update-form");
          const alertBox = bodyEl.querySelector("#fee-form-alert");

          if (form && targetStudent) {
            form.addEventListener("submit", function (e) {
              e.preventDefault();
              const total = Number(bodyEl.querySelector("#fee-total").value);
              const paid = Number(bodyEl.querySelector("#fee-paid").value);

              if (isNaN(total) || isNaN(paid) || total < 0 || paid < 0) {
                alertBox.textContent = "Please enter valid non-negative amounts.";
                alertBox.className = "form-alert is-visible is-error";
                return;
              }
              if (paid > total) {
                alertBox.textContent = "Paid amount cannot exceed Total fee.";
                alertBox.className = "form-alert is-visible is-error";
                return;
              }

              const latest = Store.getData();
              const st = latest.students.find(function (s) {
                return s.id === targetStudent.id;
              });
              if (st) {
                st.totalFee = total;
                st.paidFee = paid;
                const bal = Math.max(0, total - paid);
                st.installments = [
                  {
                    label: "Paid Amount (Updated)",
                    amount: paid,
                    dueDate: Store.getTodayKey(),
                    status: "Paid"
                  }
                ];
                if (bal > 0) {
                  st.installments.push({
                    label: "Remaining Balance",
                    amount: bal,
                    dueDate: "2026-12-15",
                    status: "Due"
                  });
                }
                Store.saveData(latest);
                renderOverviewCards();
                UI.showToast("Updated demo fee record for " + st.name + ".", "success");
                openFeesModal(st.id);
              }
            });
          }

          bodyEl.querySelectorAll("[data-edit-fee]").forEach(function (btn) {
            btn.addEventListener("click", function () {
              openFeesModal(btn.getAttribute("data-edit-fee"));
            });
          });
        }
      });
    }

    /* ---------------- 7. Notifications Broadcast ---------------- */
    function openNotificationsModal() {
      const data = Store.getData();
      const esc = UI.escapeHtml;

      const listHtml = (data.notifications || [])
        .map(function (n) {
          const targetLabel =
            n.targetRole === "all"
              ? "Students & Drivers"
              : n.targetRole === "student"
              ? "Students Only"
              : n.targetRole === "authority"
              ? "Authority Alert"
              : "Drivers Only";
          return (
            '<article class="list-item-card">' +
            '  <div class="list-item-header">' +
            '    <h4 class="list-item-title">' +
            esc(n.title) +
            "</h4>" +
            '    <div class="table-actions">' +
            '      <span class="demo-tag">' +
            esc(targetLabel) +
            "</span>" +
            '      <button type="button" class="btn btn-outline-danger btn-xs" data-delete-notif="' +
            esc(n.id) +
            '">Delete</button>' +
            "    </div>" +
            "  </div>" +
            '  <p class="list-item-meta">' +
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
        title: "Broadcast Demo Notifications",
        badge: "Synced Across Portals",
        bodyHtml:
          '<div id="notif-form-alert" class="form-alert" role="alert"></div>' +
          '<div class="panel-section">' +
          '  <h3 class="panel-section-title">Create New Demo Announcement</h3>' +
          '  <form id="notif-create-form" novalidate>' +
          '    <div class="form-row">' +
          '      <div class="form-group"><label for="notif-title" class="form-label">Announcement Title *</label><input id="notif-title" class="form-input" placeholder="e.g. Rain Delay Notice" required /></div>' +
          '      <div class="form-group"><label for="notif-target" class="form-label">Target Audience</label><select id="notif-target" class="form-select"><option value="all">All (Students &amp; Drivers)</option><option value="student">Students Only</option><option value="driver">Drivers Only</option></select></div>' +
          "    </div>" +
          '    <div class="form-group"><label for="notif-message" class="form-label">Message *</label><textarea id="notif-message" class="form-textarea" placeholder="Write announcement details..." required></textarea></div>' +
          '    <button type="submit" class="btn btn-primary btn-sm">Send Demo Notification</button>' +
          "  </form>" +
          "</div>" +
          '<div class="stack-list">' +
          (listHtml || "<p>No announcements sent yet.</p>") +
          "</div>",
        onReady: function (bodyEl) {
          const form = bodyEl.querySelector("#notif-create-form");
          const alertBox = bodyEl.querySelector("#notif-form-alert");

          form.addEventListener("submit", function (e) {
            e.preventDefault();
            const title = bodyEl.querySelector("#notif-title").value.trim();
            const targetRole = bodyEl.querySelector("#notif-target").value;
            const message = bodyEl.querySelector("#notif-message").value.trim();

            if (!title || !message) {
              alertBox.textContent = "Please enter both a Title and Message.";
              alertBox.className = "form-alert is-visible is-error";
              return;
            }

            const latest = Store.getData();
            latest.notifications.unshift({
              id: Store.generateId("NOTIF"),
              title: title,
              message: message,
              targetRole: targetRole,
              author: "Transport Authority",
              createdAt: Store.formatNowLabel()
            });
            Store.saveData(latest);
            renderOverviewCards();
            UI.showToast(
              "Demo announcement sent! Visible in Student/Driver dashboards.",
              "success"
            );
            openNotificationsModal();
          });

          bodyEl.querySelectorAll("[data-delete-notif]").forEach(function (btn) {
            btn.addEventListener("click", function () {
              const id = btn.getAttribute("data-delete-notif");
              UI.showConfirm({
                title: "Delete Announcement?",
                message: "Remove this demo announcement from all portals?",
                confirmText: "Delete",
                onConfirm: function () {
                  const latest = Store.getData();
                  latest.notifications = latest.notifications.filter(function (n) {
                    return n.id !== id;
                  });
                  Store.saveData(latest);
                  renderOverviewCards();
                  UI.showToast("Announcement deleted.", "info");
                  openNotificationsModal();
                }
              });
            });
          });
        }
      });
    }

    /* ---------------- 8. Emergency Management, Smart Recommendation & History ---------------- */
    function getEmergencyStatusPillClass(status) {
      if (status === "Resolved") return "is-green";
      if (status === "Replacement Assigned") return "is-blue";
      if (status === "Reviewing") return "is-amber";
      return "is-red";
    }

    function openEmergencyManagementModal(initialTab, selectedEmergencyId) {
      const data = Store.getData();
      const esc = UI.escapeHtml;
      const activeTab = initialTab === "history" ? "history" : "active";

      const activeList = (data.emergencies || []).filter(function (e) {
        return e.status !== "Resolved";
      });
      const historyList = (data.emergencies || []).filter(function (e) {
        return e.status === "Resolved";
      });

      const selectedEmg = selectedEmergencyId
        ? (data.emergencies || []).find(function (e) {
            return e.id === selectedEmergencyId;
          })
        : null;

      let detailSectionHtml = "";
      if (selectedEmg && selectedEmg.status !== "Resolved") {
        const recResult = Store.getEmergencyRecommendations(selectedEmg.id);
        const singleRecs = recResult ? recResult.singleBusRecommendations : [];
        const allCandidates = recResult ? recResult.allCandidates : [];
        const multiPlan = recResult ? recResult.multiBusPlan : null;

        let recommendationHtml = "";
        if (singleRecs.length > 0) {
          recommendationHtml = singleRecs
            .map(function (c, idx) {
              return (
                '<article class="list-item-card" style="' +
                (idx === 0 ? "border-color:var(--neon-cyan);" : "") +
                '">' +
                '  <div class="list-item-header">' +
                '    <h4 class="list-item-title">' +
                (idx === 0 ? "Top Recommendation: " : "Suitable Option: ") +
                esc(c.busId) +
                " (" +
                esc(c.regNumber) +
                ")</h4>" +
                '    <span class="demo-tag">' +
                esc(c.compatibilityLabel) +
                "</span>" +
                "  </div>" +
                '  <div class="detail-grid" style="margin:0.6rem 0;">' +
                '    <div class="detail-item"><div class="detail-label">Assigned Driver</div><div class="detail-value">' +
                esc(c.driverName) +
                " (" +
                esc(c.driverPhone) +
                ")</div></div>" +
                '    <div class="detail-item"><div class="detail-label">Route</div><div class="detail-value">' +
                esc(c.routeName) +
                "</div></div>" +
                '    <div class="detail-item"><div class="detail-label">Seats (Total / Current / Vacant)</div><div class="detail-value">' +
                esc(c.totalSeats) +
                " / " +
                esc(c.currentPassengers) +
                " / " +
                esc(c.vacantSeats) +
                " vacant</div></div>" +
                '    <div class="detail-item"><div class="detail-label">Compatibility</div><div class="detail-value">' +
                esc(c.compatibilityLabel) +
                "</div></div>" +
                "  </div>" +
                '  <p class="list-item-body" style="margin-bottom:0.75rem;"><strong>Recommendation Reason:</strong> ' +
                esc(c.reason) +
                "</p>" +
                '  <div class="btn-row">' +
                '    <button type="button" class="btn btn-success btn-sm" data-approve-single="' +
                esc(c.busId) +
                '">Approve Replacement</button>' +
                '    <button type="button" class="btn btn-outline-danger btn-sm" data-reject-bus="' +
                esc(c.busId) +
                '">Reject Recommendation</button>' +
                "  </div>" +
                "</article>"
              );
            })
            .join("");
        } else {
          let multiHtml = "";
          if (multiPlan && multiPlan.possible && multiPlan.allocations.length > 0) {
            const comboRows = multiPlan.allocations
              .map(function (a) {
                return (
                  "<li><strong>" +
                  esc(a.busId) +
                  "</strong> (" +
                  esc(a.routeName) +
                  ", Driver: " +
                  esc(a.driverName) +
                  "): allocate <strong>" +
                  esc(a.allocatedCount) +
                  "</strong> of " +
                  esc(a.vacantSeats) +
                  " vacant seats</li>"
                );
              })
              .join("");
            multiHtml =
              '<div class="panel-section" style="margin-top:0.65rem;">' +
              '  <h4 class="panel-section-title">Suggested Multi-Bus Combination</h4>' +
              '  <ul class="demo-credentials-list" style="margin-bottom:0.75rem;">' +
              comboRows +
              "</ul>" +
              '  <button type="button" class="btn btn-success btn-sm" id="btn-approve-multi" data-multi-buses="' +
              esc(
                multiPlan.allocations
                  .map(function (a) {
                    return a.busId;
                  })
                  .join(",")
              ) +
              '">Approve Replacement (Multi-Bus Split)</button>' +
              "</div>";
          } else {
            multiHtml =
              '<p class="list-item-body" style="color:var(--red-text);margin-top:0.5rem;">Fleet vacant seats available (' +
              esc(multiPlan ? multiPlan.totalAvailableFleetSeats : 0) +
              ") are less than the " +
              esc(recResult ? recResult.neededSeats : selectedEmg.passengerCount) +
              " affected passengers. Increase bus capacity or add/free a bus in Bus Management.</p>";
          }

          recommendationHtml =
            '<div class="form-alert is-visible is-error" style="margin-bottom:0.75rem;">' +
            "<strong>No single bus has sufficient capacity</strong> for all " +
            esc(recResult ? recResult.neededSeats : selectedEmg.passengerCount) +
            " affected passengers." +
            "</div>" +
            multiHtml;
        }

        // Manual "Assign Another Bus" checkboxes (respecting unavailable exclusions)
        const manualBusCheckboxes = data.buses
          .filter(function (b) {
            const st = String(b.status || "").toLowerCase();
            return (
              b.id !== selectedEmg.busId &&
              st !== "emergency" &&
              st !== "maintenance" &&
              st !== "unavailable"
            );
          })
          .map(function (b) {
            const sum = Store.getBusSummary(b.id);
            const vac = sum ? sum.vacantSeats : b.totalSeats;
            return (
              '<label class="list-item-card" style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;cursor:pointer;">' +
              '  <span><input type="checkbox" name="manual-bus" value="' +
              esc(b.id) +
              '" /> <strong>' +
              esc(b.id) +
              "</strong> (" +
              esc(b.regNumber) +
              " &bull; " +
              esc(sum && sum.driver ? sum.driver.name : "No driver") +
              ")</span>" +
              '  <span class="demo-tag">' +
              esc(vac) +
              " vacant / " +
              esc(b.totalSeats) +
              " seats</span>" +
              "</label>"
            );
          })
          .join("");

        const assignedInfo =
          selectedEmg.assignedBuses && selectedEmg.assignedBuses.length
            ? '<div class="form-alert is-visible is-info" style="margin-bottom:0.85rem;"><strong>Currently Assigned Replacement(s):</strong> ' +
              selectedEmg.assignedBuses
                .map(function (a) {
                  return esc(a.busId) + " (" + esc(a.driverName) + ", " + esc(a.allocatedCount) + " pax)";
                })
                .join(", ") +
              "</div>"
            : "";

        detailSectionHtml =
          '<div class="panel-section" id="emg-case-detail-panel" style="border-color:var(--neon-cyan);">' +
          '  <div class="list-item-header">' +
          '    <h3 class="panel-section-title" style="margin:0;">Case Review: ' +
          esc(selectedEmg.id) +
          " (" +
          esc(selectedEmg.busId) +
          ")</h3>" +
          '    <button type="button" class="btn btn-secondary btn-xs" id="btn-back-to-emg-list">All Cases</button>' +
          "  </div>" +
          '  <div class="detail-grid" style="margin:0.75rem 0;">' +
          '    <div class="detail-item"><div class="detail-label">Emergency Type</div><div class="detail-value">' +
          esc(selectedEmg.type) +
          "</div></div>" +
          '    <div class="detail-item"><div class="detail-label">Status</div><div class="detail-value">' +
          esc(selectedEmg.status) +
          "</div></div>" +
          '    <div class="detail-item"><div class="detail-label">Driver &amp; Reported</div><div class="detail-value">' +
          esc(selectedEmg.driverName) +
          " &bull; " +
          esc(selectedEmg.createdAt) +
          "</div></div>" +
          '    <div class="detail-item"><div class="detail-label">Confirmed Passengers Needing Seats</div><div class="detail-value">' +
          esc(recResult ? recResult.neededSeats : selectedEmg.passengerCount) +
          " passengers</div></div>" +
          "  </div>" +
          assignedInfo +
          '  <h4 class="panel-section-title">Smart Replacement Bus Recommendations</h4>' +
          '  <div class="stack-list">' +
          recommendationHtml +
          "  </div>" +
          '  <div id="manual-assign-alert" class="form-alert" role="alert"></div>' +
          '  <form id="manual-assign-form" class="panel-section" style="margin-top:0.75rem;" novalidate>' +
          '    <h4 class="panel-section-title">Assign Another Bus (Manual Selection / Split)</h4>' +
          '    <div class="stack-list">' +
          (manualBusCheckboxes || "<p>No other available buses.</p>") +
          "    </div>" +
          '    <button type="submit" class="btn btn-primary btn-sm" ' +
          (!manualBusCheckboxes ? "disabled" : "") +
          ">Assign Another Bus</button>" +
          "  </form>" +
          '  <form id="resolve-emg-form" class="panel-section" style="margin-top:0.75rem;margin-bottom:0;" novalidate>' +
          '    <h4 class="panel-section-title">Resolve Emergency</h4>' +
          '    <div class="form-row">' +
          '      <div class="form-group"><label for="resolve-bus-status" class="form-label">Original Bus (' +
          esc(selectedEmg.busId) +
          ') Post-Resolution Status</label><select id="resolve-bus-status" class="form-select"><option value="Active">Restored (Active)</option><option value="Maintenance">Keep in Maintenance</option></select></div>' +
          '      <div class="form-group"><label for="resolve-note" class="form-label">Resolution Details</label><input id="resolve-note" class="form-input" placeholder="e.g. Repair completed, students restored to regular bus" /></div>' +
          "    </div>" +
          '    <button type="submit" class="btn btn-navy btn-sm">Resolve Emergency</button>' +
          "  </form>" +
          "</div>";
      }

      const activeCardsHtml = activeList
        .map(function (emg) {
          const pill = getEmergencyStatusPillClass(emg.status);
          const replLine =
            emg.assignedBuses && emg.assignedBuses.length
              ? "<br><strong>Replacement Assigned:</strong> " +
                emg.assignedBuses
                  .map(function (a) {
                    return esc(a.busId) + " (" + esc(a.allocatedCount) + " pax)";
                  })
                  .join(", ")
              : "";
          return (
            '<article class="list-item-card">' +
            '  <div class="list-item-header">' +
            '    <h4 class="list-item-title">' +
            esc(emg.id) +
            " &bull; " +
            esc(emg.busId) +
            " — " +
            esc(emg.type) +
            "</h4>" +
            '    <span class="status-pill ' +
            pill +
            '">' +
            esc(emg.status) +
            "</span>" +
            "  </div>" +
            '  <p class="list-item-meta">Date/Time: ' +
            esc(emg.createdAt) +
            " &bull; Driver: " +
            esc(emg.driverName) +
            " &bull; Passengers: <strong>" +
            esc(emg.passengerCount) +
            "</strong></p>" +
            '  <p class="list-item-body" style="margin-bottom:0.7rem;">' +
            esc(emg.description) +
            (emg.location ? " <em>(Location: " + esc(emg.location) + ")</em>" : "") +
            replLine +
            "</p>" +
            '  <div class="table-actions">' +
            '    <button type="button" class="btn btn-primary btn-xs" data-open-emg-case="' +
            esc(emg.id) +
            '">Review &amp; Recommend Bus</button>' +
            '    <button type="button" class="btn btn-outline-danger btn-xs" data-delete-emg="' +
            esc(emg.id) +
            '">Delete</button>' +
            "  </div>" +
            "</article>"
          );
        })
        .join("");

      const historyCardsHtml = historyList
        .map(function (emg) {
          const replList =
            emg.assignedBuses && emg.assignedBuses.length
              ? emg.assignedBuses
                  .map(function (a) {
                    return esc(a.busId) + " (" + esc(a.allocatedCount) + " pax)";
                  })
                  .join(", ")
              : "None assigned";
          return (
            '<article class="list-item-card">' +
            '  <div class="list-item-header">' +
            '    <h4 class="list-item-title">' +
            esc(emg.id) +
            " &bull; " +
            esc(emg.type) +
            "</h4>" +
            '    <span class="status-pill is-green">Resolved</span>' +
            "  </div>" +
            '  <div class="detail-grid" style="margin:0.55rem 0;">' +
            '    <div class="detail-item"><div class="detail-label">Original Bus</div><div class="detail-value">' +
            esc(emg.busId) +
            " (" +
            esc(emg.driverName) +
            ")</div></div>" +
            '    <div class="detail-item"><div class="detail-label">Replacement Bus(es)</div><div class="detail-value">' +
            replList +
            "</div></div>" +
            '    <div class="detail-item"><div class="detail-label">Time Reported</div><div class="detail-value">' +
            esc(emg.createdAt) +
            " (" +
            esc(emg.passengerCount) +
            " pax)</div></div>" +
            '    <div class="detail-item"><div class="detail-label">Time Resolved</div><div class="detail-value">' +
            esc(emg.resolvedAt || "--") +
            "</div></div>" +
            "  </div>" +
            '  <p class="list-item-body"><strong>Emergency Details:</strong> ' +
            esc(emg.description) +
            "<br><strong>Resolution Details:</strong> " +
            esc(emg.resolutionNote || "Resolved by Transport Authority") +
            "</p>" +
            "</article>"
          );
        })
        .join("");

      const tabsBar =
        '<div class="btn-row" style="margin-bottom:1rem;">' +
        '  <button type="button" id="tab-emg-active" class="btn ' +
        (activeTab === "active" ? "btn-primary" : "btn-secondary") +
        ' btn-sm">Active Emergencies (' +
        activeList.length +
        ")</button>" +
        '  <button type="button" id="tab-emg-history" class="btn ' +
        (activeTab === "history" ? "btn-primary" : "btn-secondary") +
        ' btn-sm">Emergency History (' +
        historyList.length +
        ")</button>" +
        "</div>";

      const contentHtml =
        activeTab === "history"
          ? '<div class="stack-list">' +
            (historyCardsHtml || "<p>No resolved emergencies in history yet.</p>") +
            "</div>"
          : detailSectionHtml +
            '<div class="stack-list">' +
            (activeCardsHtml || "<p>No active emergency reports right now.</p>") +
            "</div>";

      UI.openModal({
        title: "Emergency Management & Smart Reallocation",
        badge: "Authority Incident Center",
        bodyHtml: tabsBar + contentHtml,
        onReady: function (bodyEl) {
          bodyEl.querySelector("#tab-emg-active").addEventListener("click", function () {
            openEmergencyManagementModal("active");
          });
          bodyEl.querySelector("#tab-emg-history").addEventListener("click", function () {
            openEmergencyManagementModal("history");
          });

          const backToListBtn = bodyEl.querySelector("#btn-back-to-emg-list");
          if (backToListBtn) {
            backToListBtn.addEventListener("click", function () {
              openEmergencyManagementModal("active");
            });
          }

          bodyEl.querySelectorAll("[data-open-emg-case]").forEach(function (btn) {
            btn.addEventListener("click", function () {
              const id = btn.getAttribute("data-open-emg-case");
              Store.markEmergencyReviewing(id);
              renderOverviewCards();
              openEmergencyManagementModal("active", id);
            });
          });

          if (selectedEmg) {
            bodyEl.querySelectorAll("[data-approve-single]").forEach(function (btn) {
              btn.addEventListener("click", function () {
                const targetBus = btn.getAttribute("data-approve-single");
                const res = Store.approveEmergencyReallocation(selectedEmg.id, [
                  targetBus
                ]);
                if (!res.ok) {
                  UI.showToast(res.message, "error");
                  return;
                }
                renderOverviewCards();
                UI.showToast(
                  "Approved " +
                    targetBus +
                    " replacement and reassigned " +
                    res.reassignedCount +
                    " student(s).",
                  "success"
                );
                openEmergencyManagementModal("active", selectedEmg.id);
              });
            });

            bodyEl.querySelectorAll("[data-reject-bus]").forEach(function (btn) {
              btn.addEventListener("click", function () {
                const rejectBus = btn.getAttribute("data-reject-bus");
                Store.rejectRecommendation(selectedEmg.id, rejectBus);
                renderOverviewCards();
                UI.showToast(
                  "Rejected recommendation for " + rejectBus + ". Showing next option.",
                  "info"
                );
                openEmergencyManagementModal("active", selectedEmg.id);
              });
            });

            const multiBtn = bodyEl.querySelector("#btn-approve-multi");
            if (multiBtn) {
              multiBtn.addEventListener("click", function () {
                const buses = multiBtn
                  .getAttribute("data-multi-buses")
                  .split(",")
                  .filter(Boolean);
                const res = Store.approveEmergencyReallocation(selectedEmg.id, buses);
                if (!res.ok) {
                  UI.showToast(res.message, "error");
                  return;
                }
                renderOverviewCards();
                UI.showToast(
                  "Approved multi-bus replacement (" + buses.join(", ") + ").",
                  "success"
                );
                openEmergencyManagementModal("active", selectedEmg.id);
              });
            }

            const manualForm = bodyEl.querySelector("#manual-assign-form");
            const manualAlert = bodyEl.querySelector("#manual-assign-alert");
            if (manualForm) {
              manualForm.addEventListener("submit", function (e) {
                e.preventDefault();
                const selected = Array.prototype.slice
                  .call(bodyEl.querySelectorAll('input[name="manual-bus"]:checked'))
                  .map(function (cb) {
                    return cb.value;
                  });
                const res = Store.approveEmergencyReallocation(
                  selectedEmg.id,
                  selected
                );
                if (!res.ok) {
                  manualAlert.textContent = res.message;
                  manualAlert.className = "form-alert is-visible is-error";
                  return;
                }
                renderOverviewCards();
                UI.showToast(
                  "Manually assigned " + selected.join(", ") + " as replacement.",
                  "success"
                );
                openEmergencyManagementModal("active", selectedEmg.id);
              });
            }

            const resolveForm = bodyEl.querySelector("#resolve-emg-form");
            if (resolveForm) {
              resolveForm.addEventListener("submit", function (e) {
                e.preventDefault();
                const busStatus = bodyEl.querySelector("#resolve-bus-status").value;
                const note = bodyEl.querySelector("#resolve-note").value;
                Store.resolveEmergency(selectedEmg.id, note, busStatus);
                renderOverviewCards();
                UI.showToast(
                  "Emergency " + selectedEmg.id + " resolved and moved to History.",
                  "success"
                );
                openEmergencyManagementModal("history");
              });
            }
          }

          bodyEl.querySelectorAll("[data-delete-emg]").forEach(function (btn) {
            btn.addEventListener("click", function () {
              const id = btn.getAttribute("data-delete-emg");
              UI.showConfirm({
                title: "Delete Incident Report?",
                message: "Remove emergency report " + id + "?",
                confirmText: "Delete",
                onConfirm: function () {
                  const latest = Store.getData();
                  latest.emergencies = latest.emergencies.filter(function (e) {
                    return e.id !== id;
                  });
                  Store.saveData(latest);
                  renderOverviewCards();
                  UI.showToast("Deleted incident " + id + ".", "info");
                  openEmergencyManagementModal("active");
                }
              });
            });
          });
        }
      });
    }

    /* ---------------- 9. QR Payment Placeholder ---------------- */
    function openQrPaymentModal() {
      const data = Store.getData();
      const qr = data.qrPayment || {};
      const esc = UI.escapeHtml;

      UI.openModal({
        title: "QR Payment Setup (Placeholder)",
        badge: "Editable Demo Placeholder",
        bodyHtml:
          '<div class="demo-notice"><strong>Placeholder Notice:</strong> This is an editable demo QR section for Phase 1. The official College Transport Department QR code and real payment verification will be added later.</div>' +
          '<div class="qr-card-wrap">' +
          '  <div class="qr-svg-box" aria-hidden="true">' +
          '    <svg viewBox="0 0 100 100" width="100%" height="100%">' +
          '      <rect width="100" height="100" fill="#ffffff"/>' +
          '      <rect x="6" y="6" width="26" height="26" fill="none" stroke="#0f2544" stroke-width="5"/>' +
          '      <rect x="13" y="13" width="12" height="12" fill="#0f2544"/>' +
          '      <rect x="68" y="6" width="26" height="26" fill="none" stroke="#0f2544" stroke-width="5"/>' +
          '      <rect x="75" y="13" width="12" height="12" fill="#0f2544"/>' +
          '      <rect x="6" y="68" width="26" height="26" fill="none" stroke="#0f2544" stroke-width="5"/>' +
          '      <rect x="13" y="75" width="12" height="12" fill="#0f2544"/>' +
          '      <rect x="42" y="10" width="8" height="8" fill="#0f2544"/>' +
          '      <rect x="52" y="20" width="8" height="8" fill="#0f2544"/>' +
          '      <rect x="42" y="42" width="16" height="16" fill="#2563eb"/>' +
          '      <rect x="12" y="44" width="10" height="10" fill="#0f2544"/>' +
          '      <rect x="68" y="46" width="10" height="10" fill="#0f2544"/>' +
          '      <rect x="44" y="68" width="12" height="12" fill="#0f2544"/>' +
          '      <rect x="66" y="70" width="10" height="10" fill="#0f2544"/>' +
          '      <rect x="80" y="80" width="12" height="12" fill="#0f2544"/>' +
          "    </svg>" +
          "  </div>" +
          "  <div><strong>" +
          esc(qr.accountName || "") +
          "</strong><br><code>" +
          esc(qr.upiId || "") +
          "</code></div>" +
          "</div>" +
          '<div id="qr-form-alert" class="form-alert" role="alert"></div>' +
          '<form id="qr-edit-form" novalidate>' +
          '  <div class="form-group"><label for="qr-account" class="form-label">Department / Account Name *</label><input id="qr-account" class="form-input" value="' +
          esc(qr.accountName || "") +
          '" required /></div>' +
          '  <div class="form-group"><label for="qr-upi" class="form-label">Demo UPI / Payment Reference ID *</label><input id="qr-upi" class="form-input" value="' +
          esc(qr.upiId || "") +
          '" required /></div>' +
          '  <div class="form-group"><label for="qr-note" class="form-label">Student Display Note *</label><textarea id="qr-note" class="form-textarea" required>' +
          esc(qr.note || "") +
          "</textarea></div>" +
          '  <button type="submit" class="btn btn-primary btn-full">Save Placeholder QR Details</button>' +
          "</form>",
        onReady: function (bodyEl) {
          const form = bodyEl.querySelector("#qr-edit-form");
          const alertBox = bodyEl.querySelector("#qr-form-alert");
          form.addEventListener("submit", function (e) {
            e.preventDefault();
            const accountName = bodyEl.querySelector("#qr-account").value.trim();
            const upiId = bodyEl.querySelector("#qr-upi").value.trim();
            const note = bodyEl.querySelector("#qr-note").value.trim();

            if (!accountName || !upiId || !note) {
              alertBox.textContent = "All QR placeholder fields are required.";
              alertBox.className = "form-alert is-visible is-error";
              return;
            }

            const latest = Store.getData();
            latest.qrPayment = {
              accountName: accountName,
              upiId: upiId,
              note: note
            };
            Store.saveData(latest);
            renderOverviewCards();
            UI.showToast("Saved placeholder QR settings (Demo).", "success");
            openQrPaymentModal();
          });
        }
      });
    }

    /* ---------------- 10. Authority Settings & Reset Demo Data ---------------- */
    function handleResetDemoData() {
      const fbSync = window.SmartBusFirebaseSync;
      if (
        fbSync &&
        typeof fbSync.isConfigured === "function" &&
        fbSync.isConfigured() &&
        typeof fbSync.isInitialSnapshotReady === "function" &&
        !fbSync.isInitialSnapshotReady()
      ) {
        UI.showToast(
          "Wait for initial Firestore sync to finish before resetting default records.",
          "error"
        );
        return;
      }

      UI.showConfirm({
        title: "DESTRUCTIVE: Overwrite Default Fleet Records?",
        message:
          "WARNING: This permanently overwrites default sample IDs (BUS-101..103, DRV-101..103, STU-101..106, routes, notifications, and QR settings) in your active cache and Firestore. Custom documents outside those IDs are kept, and you should export a JSON backup first. Type/click carefully—continue overwrite?",
        confirmText: "Yes, Overwrite Defaults",
        isDanger: true,
        onConfirm: function () {
          Store.resetData();
          renderOverviewCards();
          UI.closeModal();
          UI.showToast("Default fleet/demo records overwritten.", "success");
        }
      });
    }

    function handleSeedMissingStarterDocs() {
      const fbSync = window.SmartBusFirebaseSync;
      if (!fbSync || typeof fbSync.seedMissingStarterDataNow !== "function") {
        UI.showToast("Cloud sync bridge unavailable.", "error");
        return;
      }
      UI.showToast("Checking Firestore for missing starter documents (non-destructive)...", "info");
      fbSync
        .seedMissingStarterDataNow(true)
        .then(function (seeded) {
          if (seeded) {
            UI.showToast("Missing starter documents initialized without overwriting existing records.", "success");
          } else {
            UI.showToast("Existing database already initialized; zero records overwritten.", "info");
          }
          renderOverviewCards();
        })
        .catch(function (err) {
          UI.showToast("Seed check failed: " + ((err && err.message) || err), "error");
        });
    }

    function handleExportBackupJson() {
      const data = Store.getData();
      const key =
        typeof Store.getActiveStorageKey === "function"
          ? Store.getActiveStorageKey()
          : "smartbus";
      const payload = {
        exportedAt: new Date().toISOString(),
        storageKey: key,
        data: data
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json"
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "smart-bus-backup-" + Store.getTodayKey() + ".json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 1000);
      UI.showToast("Smart Bus JSON backup downloaded.", "success");
    }

    function openSettingsModal() {
      const data = Store.getData();
      const esc = UI.escapeHtml;
      const studentOptions = (data.students || [])
        .map(function (st) {
          return (
            '<option value="' +
            esc(st.id) +
            '">' +
            esc(st.name) +
            " (" +
            esc(st.busId || "Unassigned") +
            ")</option>"
          );
        })
        .join("");
      const driverOptions = (data.drivers || [])
        .map(function (dr) {
          return (
            '<option value="' +
            esc(dr.id) +
            '">' +
            esc(dr.name) +
            " (" +
            esc(dr.assignedBusId || "No Bus") +
            ")</option>"
          );
        })
        .join("");
      const busOptions = (data.buses || [])
        .map(function (b) {
          return '<option value="' + esc(b.id) + '">' + esc(b.regNumber || b.id) + "</option>";
        })
        .join("");

      UI.openModal({
        title: "Authority Settings & Provisioning",
        badge: "Data & Role Controls",
        bodyHtml:
          '<p class="modal-body">Export a read-only JSON snapshot, link an existing Firebase Auth UID to a verified Smart Bus role, or restore default starter data when needed.</p>' +
          '<div class="detail-grid">' +
          '  <div class="detail-item"><div class="detail-label">Stored Buses</div><div class="detail-value">' +
          data.buses.length +
          "</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Stored Students</div><div class="detail-value">' +
          data.students.length +
          "</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Stored Drivers</div><div class="detail-value">' +
          data.drivers.length +
          "</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Stored Incidents</div><div class="detail-value">' +
          data.emergencies.length +
          "</div></div>" +
          "</div>" +
          '<div class="btn-row" style="margin-bottom:1.25rem;flex-wrap:wrap;">' +
          '  <button type="button" id="modal-export-backup-btn" class="btn btn-secondary">Export JSON Backup</button>' +
          '  <button type="button" id="modal-seed-missing-btn" class="btn btn-primary">Initialize Missing Starter Docs</button>' +
          '  <button type="button" id="modal-reset-demo-btn" class="btn btn-danger">Overwrite Default Records</button>' +
          "</div>" +
          '<div class="panel-section" style="border-top:1px solid rgba(255,255,255,0.08);padding-top:1rem;">' +
          '  <h3 class="panel-section-title">Link Firebase Auth UID (<code>/users/{uid}</code>)</h3>' +
          '  <p class="list-item-meta" style="margin-bottom:0.75rem;">Create the Email/Password account first in Firebase Console Authentication (or Admin CLI), then bind its UID and verified role here.</p>' +
          '  <div id="auth-link-alert" class="form-alert" role="alert"></div>' +
          '  <form id="authority-link-user-form" novalidate>' +
          '    <div class="form-row">' +
          '      <div class="form-group"><label for="auth-link-uid" class="form-label">Firebase Auth UID *</label><input type="text" id="auth-link-uid" class="form-input" placeholder="e.g. XyZ123abc..." required /></div>' +
          '      <div class="form-group"><label for="auth-link-role" class="form-label">Role *</label><select id="auth-link-role" class="form-select" required><option value="student">Student</option><option value="driver">Driver</option><option value="authority">Authority</option></select></div>' +
          "    </div>" +
          '    <div class="form-row">' +
          '      <div class="form-group"><label for="auth-link-name" class="form-label">Display Name</label><input type="text" id="auth-link-name" class="form-input" placeholder="e.g. Aarav Mehta" /></div>' +
          '      <div class="form-group"><label for="auth-link-email" class="form-label">Auth Email</label><input type="email" id="auth-link-email" class="form-input" placeholder="e.g. student01@smartbus.edu" /></div>' +
          "    </div>" +
          '    <div class="form-row">' +
          '      <div class="form-group"><label for="auth-link-student-id" class="form-label">Student ID (for Student)</label><input type="text" id="auth-link-student-id" list="auth-student-id-list" class="form-input" placeholder="e.g. STU-101" /><datalist id="auth-student-id-list">' +
          studentOptions +
          "</datalist></div>" +
          '      <div class="form-group"><label for="auth-link-driver-id" class="form-label">Driver ID (for Driver)</label><input type="text" id="auth-link-driver-id" list="auth-driver-id-list" class="form-input" placeholder="e.g. DRV-101" /><datalist id="auth-driver-id-list">' +
          driverOptions +
          "</datalist></div>" +
          "    </div>" +
          '    <div class="form-row">' +
          '      <div class="form-group"><label for="auth-link-bus-id" class="form-label">Assigned Bus ID (for Driver)</label><input type="text" id="auth-link-bus-id" list="auth-bus-id-list" class="form-input" placeholder="e.g. BUS-101" /><datalist id="auth-bus-id-list">' +
          busOptions +
          "</datalist></div>" +
          '      <div class="form-group" style="display:flex;align-items:flex-end;padding-bottom:0.5rem;"><label style="display:flex;align-items:center;gap:0.5rem;cursor:pointer;"><input type="checkbox" id="auth-link-active" checked /> <span>Account Active (<code>isActive: true</code>)</span></label></div>' +
          "    </div>" +
          '    <button type="submit" id="auth-link-submit-btn" class="btn btn-primary btn-full">Save /users/{uid} Role Mapping</button>' +
          "  </form>" +
          "</div>",
        onReady: function (bodyEl) {
          bodyEl
            .querySelector("#modal-export-backup-btn")
            .addEventListener("click", handleExportBackupJson);
          bodyEl
            .querySelector("#modal-seed-missing-btn")
            .addEventListener("click", handleSeedMissingStarterDocs);
          bodyEl
            .querySelector("#modal-reset-demo-btn")
            .addEventListener("click", handleResetDemoData);

          const form = bodyEl.querySelector("#authority-link-user-form");
          const alertBox = bodyEl.querySelector("#auth-link-alert");
          const roleEl = bodyEl.querySelector("#auth-link-role");
          const uidEl = bodyEl.querySelector("#auth-link-uid");
          const nameEl = bodyEl.querySelector("#auth-link-name");
          const emailEl = bodyEl.querySelector("#auth-link-email");
          const studentIdEl = bodyEl.querySelector("#auth-link-student-id");
          const driverIdEl = bodyEl.querySelector("#auth-link-driver-id");
          const busIdEl = bodyEl.querySelector("#auth-link-bus-id");
          const activeEl = bodyEl.querySelector("#auth-link-active");

          driverIdEl.addEventListener("change", function () {
            const matched = (data.drivers || []).find(function (d) {
              return d.id === driverIdEl.value.trim();
            });
            if (matched && !busIdEl.value.trim()) {
              busIdEl.value = matched.assignedBusId || "";
            }
            if (matched && !nameEl.value.trim()) {
              nameEl.value = matched.name || "";
            }
          });

          studentIdEl.addEventListener("change", function () {
            const matched = (data.students || []).find(function (s) {
              return s.id === studentIdEl.value.trim();
            });
            if (matched && !nameEl.value.trim()) {
              nameEl.value = matched.name || "";
            }
          });

          form.addEventListener("submit", function (event) {
            event.preventDefault();
            const uid = uidEl.value.trim();
            const role = roleEl.value.trim();
            const displayName = nameEl.value.trim();
            const email = emailEl.value.trim();
            const studentId = studentIdEl.value.trim();
            const driverId = driverIdEl.value.trim();
            const assignedBusId = busIdEl.value.trim();
            const isActive = !!activeEl.checked;

            if (!uid) {
              alertBox.textContent = "Firebase Auth UID is required.";
              alertBox.className = "form-alert is-visible is-error";
              return;
            }
            if (role === "student" && !studentId) {
              alertBox.textContent = "Student ID is required when linking a student account.";
              alertBox.className = "form-alert is-visible is-error";
              return;
            }
            if (role === "driver" && !driverId) {
              alertBox.textContent = "Driver ID is required when linking a driver account.";
              alertBox.className = "form-alert is-visible is-error";
              return;
            }

            const fbSync = window.SmartBusFirebaseSync;
            const db = fbSync && fbSync.getFirestoreDb ? fbSync.getFirestoreDb() : null;
            if (!db) {
              alertBox.textContent =
                "Firestore connection is unavailable. Sign in as Authority with Firebase active.";
              alertBox.className = "form-alert is-visible is-error";
              return;
            }

            const payload = {
              uid: uid,
              role: role,
              isActive: isActive,
              updatedAt: Date.now()
            };
            if (displayName) payload.displayName = displayName;
            if (email) payload.email = email;
            if (role === "student") {
              payload.studentId = studentId;
            } else if (role === "driver") {
              payload.driverId = driverId;
              if (assignedBusId) payload.assignedBusId = assignedBusId;
            }

            alertBox.textContent = "Saving /users/" + uid + " mapping...";
            alertBox.className = "form-alert is-visible is-info";

            db.collection("users")
              .doc(uid)
              .set(payload, { merge: true })
              .then(function () {
                alertBox.textContent =
                  "Saved /users/" + uid + " (" + role + ") mapping in Firestore.";
                alertBox.className = "form-alert is-visible is-success";
                UI.showToast("Linked UID " + uid + " as " + role + ".", "success");
              })
              .catch(function (err) {
                alertBox.textContent =
                  "Failed to save /users/" + uid + ": " + ((err && err.message) || err);
                alertBox.className = "form-alert is-visible is-error";
              });
          });
        }
      });
    }

    /* ---------------- Initialize Shell & Bind Events ---------------- */
    const session = UI.initDashboardShell({
      expectedRole: "authority",
      onNavigateSection: function (sectionKey) {
        if (sectionKey === "overview") UI.closeModal();
        else if (sectionKey === "total-students") openStudentListModal();
        else if (sectionKey === "total-buses") openBusListModal();
        else if (sectionKey === "total-drivers") openDriverListModal();
        else if (sectionKey === "active-buses") openActiveBusesModal();
        else if (sectionKey === "fleet-map") UI.closeModal();
        else if (sectionKey === "bus-management") openBusManagementModal();
        else if (sectionKey === "student-management") openStudentManagementModal();
        else if (sectionKey === "bus-assignments") openBusAssignmentsModal();
        else if (sectionKey === "driver-management") openDriverManagementModal();
        else if (sectionKey === "routes") openRoutesModal();
        else if (sectionKey === "schedules") openSchedulesModal();
        else if (sectionKey === "fees") openFeesModal();
        else if (sectionKey === "notifications") openNotificationsModal();
        else if (sectionKey === "emergency-management") openEmergencyManagementModal("active");
        else if (sectionKey === "emergency-history") openEmergencyManagementModal("history");
        else if (sectionKey === "qr-payment") openQrPaymentModal();
        else if (sectionKey === "settings") openSettingsModal();
      }
    });

    if (!session) return;

    renderOverviewCards();

    document.getElementById("btn-open-student-list").addEventListener("click", openStudentListModal);
    document.getElementById("btn-open-bus-list").addEventListener("click", openBusListModal);
    document.getElementById("btn-open-driver-list").addEventListener("click", openDriverListModal);
    document.getElementById("btn-open-active-buses").addEventListener("click", openActiveBusesModal);
    document.getElementById("btn-open-bus-mgmt").addEventListener("click", function () {
      openBusManagementModal();
    });
    document.getElementById("btn-open-student-mgmt").addEventListener("click", function () {
      openStudentManagementModal();
    });
    document.getElementById("btn-open-bus-assignments").addEventListener("click", openBusAssignmentsModal);
    document.getElementById("btn-open-driver-mgmt").addEventListener("click", function () {
      openDriverManagementModal();
    });
    document.getElementById("btn-open-routes").addEventListener("click", function () {
      openRoutesModal();
    });
    document.getElementById("btn-open-schedules").addEventListener("click", openSchedulesModal);
    document.getElementById("btn-open-fees-mgmt").addEventListener("click", function () {
      openFeesModal();
    });
    document.getElementById("btn-open-notif-mgmt").addEventListener("click", openNotificationsModal);
    document.getElementById("btn-open-emg-mgmt").addEventListener("click", function () {
      openEmergencyManagementModal("active");
    });
    const histBtn = document.getElementById("btn-open-emg-history");
    if (histBtn) {
      histBtn.addEventListener("click", function () {
        openEmergencyManagementModal("history");
      });
    }
    document.getElementById("btn-open-qr-mgmt").addEventListener("click", openQrPaymentModal);
    document.getElementById("btn-reset-demo-data").addEventListener("click", handleResetDemoData);

    document.querySelectorAll("[data-fleet-filter]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        fleetFilter = btn.getAttribute("data-fleet-filter") || "all";
        document.querySelectorAll("[data-fleet-filter]").forEach(function (other) {
          other.className =
            other === btn ? "btn btn-primary btn-xs" : "btn btn-secondary btn-xs";
        });
        renderFleetMap();
      });
    });

    if (Tracker) {
      Tracker.subscribeBusLocations(function () {
        renderOverviewCards();
      });
    }
    if (typeof Store.subscribe === "function") {
      Store.subscribe(function (_data, source) {
        if (source === "remote") {
          renderOverviewCards();
        }
      });
    }
    if (
      window.SmartBusFirebaseSync &&
      typeof window.SmartBusFirebaseSync.onStatusChange === "function"
    ) {
      window.SmartBusFirebaseSync.onStatusChange(function () {
        renderOverviewCards();
      });
    }
    window.addEventListener("online", function () {
      renderOverviewCards();
    });
    window.addEventListener("offline", function () {
      renderOverviewCards();
    });
  });
})();
