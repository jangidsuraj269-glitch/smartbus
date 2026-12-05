/* ==========================================================================
   Smart Bus - Student Dashboard Controller (Phase 1 Demo Mode)
   ========================================================================== */

(function () {
  "use strict";

  document.addEventListener("DOMContentLoaded", function () {
    const Store = window.SmartBusStore;
    const UI = window.SmartBusUI;
    const Tracker = window.SmartBusLiveTracker;
    if (!Store || !UI) return;

    let studentMap = null;
    let studentBusMarker = null;
    let studentRouteLine = null;
    let studentStopMarkers = [];

    function getCurrentStudentContext() {
      const data = Store.getData();
      const session =
        (UI.getAuthSession && UI.getAuthSession()) ||
        (UI.getDemoSession && UI.getDemoSession()) ||
        null;
      const mappedStudentId =
        session && session.studentId ? String(session.studentId).trim() : "";
      const loginId =
        session && session.loginId ? String(session.loginId).trim() : "";
      const student =
        data.students.find(function (s) {
          if (mappedStudentId && s.id === mappedStudentId) return true;
          return !!(loginId && s.loginId === loginId);
        }) || null;

      const permanentBusId = student ? student.busId : "";
      const tempRealloc =
        student && student.temporaryReallocation
          ? student.temporaryReallocation
          : null;
      const effectiveBusId = Store.getEffectiveBusIdForStudent(student);
      const busSummary = effectiveBusId ? Store.getBusSummary(effectiveBusId) : null;
      const permanentBusSummary = permanentBusId
        ? Store.getBusSummary(permanentBusId)
        : null;
      const activeEmergency = permanentBusId
        ? (data.emergencies || []).find(function (e) {
            return e.busId === permanentBusId && e.status !== "Resolved";
          })
        : null;
      const notifications = Store.getNotificationsForRole("student");
      return {
        data: data,
        student: student,
        permanentBusId: permanentBusId,
        tempRealloc: tempRealloc,
        effectiveBusId: effectiveBusId,
        busSummary: busSummary,
        permanentBusSummary: permanentBusSummary,
        activeEmergency: activeEmergency,
        notifications: notifications
      };
    }

    function renderEmergencyBanner(ctx) {
      const slot = document.getElementById("student-emergency-alert-slot");
      if (!slot) return;
      const esc = UI.escapeHtml;

      if (ctx.tempRealloc) {
        const r = ctx.tempRealloc;
        const telHref = r.replacementDriverPhone
          ? "tel:" + r.replacementDriverPhone.replace(/\s+/g, "")
          : "";
        const emgStatus = ctx.activeEmergency
          ? ctx.activeEmergency.status
          : "Replacement Assigned";
        slot.innerHTML =
          '<div class="alert-banner is-warning" id="student-replacement-alert" role="alert">' +
          '  <div class="alert-banner-header">' +
          '    <div>' +
          '      <span class="status-pill is-amber">Emergency Status: ' +
          esc(emgStatus) +
          "</span>" +
          '      <h2 class="alert-banner-title">⚠️ Your regular bus is unavailable today. A replacement bus has been assigned.</h2>' +
          "    </div>" +
          '    <span class="demo-tag">Permanent Bus Preserved: ' +
          esc(r.originalBusId) +
          "</span>" +
          "  </div>" +
          '  <div class="detail-grid" style="margin:0.75rem 0;">' +
          '    <div class="detail-item"><div class="detail-label">Replacement Bus Number</div><div class="detail-value">' +
          esc(r.replacementBusId) +
          "</div></div>" +
          '    <div class="detail-item"><div class="detail-label">Replacement Driver Name</div><div class="detail-value">' +
          esc(r.replacementDriverName || "Standby Driver") +
          "</div></div>" +
          '    <div class="detail-item"><div class="detail-label">Driver Phone Number</div><div class="detail-value">' +
          esc(r.replacementDriverPhone || "Not listed in demo data") +
          "</div></div>" +
          '    <div class="detail-item"><div class="detail-label">New Pickup Information</div><div class="detail-value">' +
          esc(r.pickupInfo) +
          "</div></div>" +
          "  </div>" +
          (telHref
            ? '<a href="' +
              esc(telHref) +
              '" class="btn btn-primary btn-sm" id="btn-call-replacement-driver">Call Replacement Driver (' +
              esc(r.replacementDriverPhone) +
              " — Demo)</a>"
            : "") +
          "</div>";
        return;
      }

      if (ctx.activeEmergency) {
        const emg = ctx.activeEmergency;
        slot.innerHTML =
          '<div class="alert-banner is-emergency" id="student-emergency-pending-alert" role="alert">' +
          '  <div class="alert-banner-header">' +
          '    <div>' +
          '      <span class="status-pill is-red">Emergency Status: ' +
          esc(emg.status) +
          "</span>" +
          '      <h2 class="alert-banner-title">⚠️ Regular Bus ' +
          esc(emg.busId) +
          " Reported an Emergency (" +
          esc(emg.type) +
          ")</h2>" +
          "    </div>" +
          "  </div>" +
          '  <p class="alert-banner-body">Transport Authority is reviewing replacement bus options. Your permanent bus assignment (' +
          esc(ctx.permanentBusId) +
          ") remains saved.</p>" +
          "</div>";
        return;
      }

      slot.innerHTML = "";
    }

    function renderSummaryCards() {
      const ctx = getCurrentStudentContext();
      const student = ctx.student;
      const busSummary = ctx.busSummary;

      renderEmergencyBanner(ctx);

      // 1. Today's Bus Confirmation (Top Hero Card)
      const confCard = document.getElementById("card-bus-confirmation");
      const confVal = document.getElementById("student-confirmation-value");
      const confBadge = document.getElementById("student-confirmation-badge");
      const yesBtn = document.getElementById("btn-confirm-yes");
      const noBtn = document.getElementById("btn-confirm-no");
      if (student && confVal && confBadge) {
        const status = Store.getStudentConfirmationForToday(student);
        if (confCard) {
          confCard.classList.remove("is-confirmed-yes", "is-confirmed-no");
        }
        if (status === "YES") {
          confVal.textContent = "Selected Status: YES, I'M COMING (Confirmed for today)";
          confBadge.textContent = "Confirmed: YES";
          confBadge.className = "status-pill is-green";
          if (confCard) confCard.classList.add("is-confirmed-yes");
        } else if (status === "NO") {
          confVal.textContent = "Selected Status: NO, NOT COMING (Updated for today)";
          confBadge.textContent = "Confirmed: NO";
          confBadge.className = "status-pill is-red";
          if (confCard) confCard.classList.add("is-confirmed-no");
        } else {
          confVal.textContent = "Selected Status: Not Confirmed Yet — Please choose below";
          confBadge.textContent = "Pending Today";
          confBadge.className = "status-pill is-amber";
        }
        if (yesBtn) {
          yesBtn.className =
            status === "YES" ? "btn btn-success btn-lg" : "btn btn-outline-success btn-lg";
        }
        if (noBtn) {
          noBtn.className =
            status === "NO" ? "btn btn-danger btn-lg" : "btn btn-outline-danger btn-lg";
        }
      } else if (confVal && confBadge) {
        if (confCard) {
          confCard.classList.remove("is-confirmed-yes", "is-confirmed-no");
        }
        confVal.textContent =
          "Student profile syncing or unmapped — awaiting verified record";
        confBadge.textContent = "Profile Pending";
        confBadge.className = "status-pill is-amber";
        if (yesBtn) yesBtn.className = "btn btn-outline-success btn-lg";
        if (noBtn) noBtn.className = "btn btn-outline-danger btn-lg";
      }

      // 2. Assigned Bus & Schedule Summary
      const myBusVal = document.getElementById("student-my-bus-value");
      const myBusDesc = document.getElementById("student-my-bus-desc");
      const pickupVal = document.getElementById("student-pickup-value");
      const depVal = document.getElementById("student-departure-value");
      const arrVal = document.getElementById("student-arrival-value");
      const statusText = document.getElementById("student-bus-status-text");
      const statusBadge = document.getElementById("student-bus-status-badge");

      if (myBusVal && myBusDesc) {
        if (busSummary) {
          myBusVal.textContent = busSummary.bus.id + " (" + busSummary.bus.regNumber + ")";
          myBusDesc.textContent =
            "Route: " + (busSummary.route ? busSummary.route.name : "Unassigned");
          if (pickupVal) pickupVal.textContent = (student && student.pickupStop) || "TBD";
          if (depVal) depVal.textContent = busSummary.bus.departureTime || "07:30 AM";
          if (arrVal) arrVal.textContent = busSummary.bus.arrivalTime || "08:20 AM";

          const busStatus = busSummary.bus.scheduleStatus || "On Time";
          if (statusText) statusText.textContent = busStatus;
          if (statusBadge) {
            statusBadge.textContent = busStatus;
            statusBadge.className =
              "status-pill " +
              (busStatus === "Delayed"
                ? "is-red"
                : busStatus === "Not Started"
                ? "is-amber"
                : "is-green");
          }
        } else {
          myBusVal.textContent = "Not Assigned";
          myBusDesc.textContent = "No demo bus is currently assigned to your account.";
          if (pickupVal) pickupVal.textContent = (student && student.pickupStop) || "--";
          if (depVal) depVal.textContent = "--";
          if (arrVal) arrVal.textContent = "--";
          if (statusText) statusText.textContent = "Not Started";
          if (statusBadge) {
            statusBadge.textContent = "Unassigned";
            statusBadge.className = "status-pill is-amber";
          }
        }
      }

      // 3. Driver Information Card
      const driverVal = document.getElementById("student-driver-value");
      const driverPhone = document.getElementById("student-driver-phone");
      const driverDesc = document.getElementById("student-driver-desc");
      const callLink = document.getElementById("student-call-driver-link");
      if (driverVal && driverDesc) {
        if (busSummary && busSummary.driver) {
          driverVal.textContent = busSummary.driver.name;
          if (driverPhone) driverPhone.textContent = busSummary.driver.phone;
          driverDesc.textContent =
            "Click Call Driver to launch a demo telephone link (Phase 1 simulated number).";
          if (callLink) {
            callLink.href = "tel:" + busSummary.driver.phone.replace(/\s+/g, "");
            callLink.style.display = "inline-flex";
          }
        } else {
          driverVal.textContent = "No Driver Assigned";
          if (driverPhone) driverPhone.textContent = "--";
          driverDesc.textContent = "Driver details will appear once assigned by Authority.";
          if (callLink) {
            callLink.style.display = "none";
          }
        }
      }

      // 4. Live Bus Tracking Map & Real-Time Telemetry
      const trackVal = document.getElementById("student-tracking-value");
      const trackDesc = document.getElementById("student-tracking-desc");
      const srcBadge = document.getElementById("student-map-source-badge");
      const mapBusNo = document.getElementById("student-map-bus-no");
      const mapDriverName = document.getElementById("student-map-driver-name");
      const mapLocText = document.getElementById("student-map-location-text");
      const mapUpdatedAt = document.getElementById("student-map-updated-at");
      const mapEta = document.getElementById("student-map-eta");
      const stopsListEl = document.getElementById("student-map-stops-list");
      const mapAlertEl = document.getElementById("student-map-alert");

      if (mapAlertEl) {
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          mapAlertEl.textContent =
            "You appear offline. Map tiles and Firebase sync pause until internet returns.";
          mapAlertEl.className = "form-alert is-visible is-error";
        } else {
          mapAlertEl.textContent = "";
          mapAlertEl.className = "form-alert";
        }
      }

      if (Tracker) {
        const modeInfo = Tracker.getModeInfo();
        const loc = busSummary ? Tracker.getRealBusLocation(busSummary.bus.id) : null;
        const isActivelySharing = !!(
          loc &&
          loc.isSharing !== false &&
          loc.tripStatus === "In Progress"
        );
        const effectiveTripStatus =
          (loc && loc.tripStatus) ||
          (busSummary && busSummary.trip && busSummary.trip.status) ||
          "Idle";

        if (srcBadge) {
          if (isActivelySharing) {
            srcBadge.textContent = modeInfo.isFirebase
              ? "Live GPS + Firestore"
              : "Real GPS (Same Browser)";
          } else if (loc && loc.tripStatus === "Completed") {
            srcBadge.textContent = "GPS Sharing Stopped";
          } else {
            srcBadge.textContent = "Waiting for Real GPS";
          }
        }

        if (trackVal) {
          trackVal.textContent =
            effectiveTripStatus === "In Progress" ? "Live En Route" : effectiveTripStatus;
          trackVal.className =
            "status-pill " +
            (effectiveTripStatus === "In Progress"
              ? "is-green"
              : effectiveTripStatus === "Completed"
              ? "is-blue"
              : "is-amber");
        }
        if (trackDesc) {
          if (isActivelySharing) {
            trackDesc.textContent = modeInfo.description;
          } else if (!modeInfo.isFirebase) {
            trackDesc.textContent =
              "Waiting for driver's real GPS location. Note: Firebase is not configured, so cross-device updates from a separate device require Firebase configuration.";
          } else {
            trackDesc.textContent =
              "Waiting for the driver to click Start Trip and share real GPS coordinates.";
          }
        }

        if (mapBusNo) {
          mapBusNo.textContent = busSummary
            ? busSummary.bus.id + (ctx.tempRealloc ? " (Replacement)" : "")
            : "Unassigned";
        }
        if (mapDriverName) {
          mapDriverName.textContent =
            busSummary && busSummary.driver ? busSummary.driver.name : "Unassigned";
        }

        if (loc && busSummary) {
          const nearest = Tracker.findNearestStop(busSummary.route, loc.lat, loc.lng);
          const nearKnownStop = nearest && nearest.distanceKm <= 100;
          if (mapLocText) {
            mapLocText.textContent =
              (nearKnownStop ? "Near " + nearest.name + " • " : "") +
              Number(loc.lat).toFixed(5) +
              ", " +
              Number(loc.lng).toFixed(5) +
              (loc.accuracy != null ? " (±" + loc.accuracy + " m)" : "");
          }
          if (mapUpdatedAt) {
            mapUpdatedAt.textContent = loc.updatedAtLabel || "--";
          }

          // Calculate honest ETA to student's pickup stop (or last stop if not matched)
          let targetStopCoord = null;
          if (
            busSummary.route &&
            Array.isArray(busSummary.route.stopCoords) &&
            busSummary.route.stopCoords.length > 0
          ) {
            const pickupPrefix = ((student && student.pickupStop) || "")
              .split("(")[0]
              .trim()
              .toLowerCase();
            targetStopCoord =
              busSummary.route.stopCoords.find(function (sc) {
                return sc.name.toLowerCase().indexOf(pickupPrefix) !== -1;
              }) || busSummary.route.stopCoords[busSummary.route.stopCoords.length - 1];
          }
          if (!isActivelySharing && loc.tripStatus === "Completed") {
            if (mapEta) mapEta.textContent = "Trip ended (GPS sharing stopped)";
          } else {
            const etaResult = Tracker.calculateHonestEta(
              loc,
              targetStopCoord,
              effectiveTripStatus
            );
            if (mapEta) mapEta.textContent = etaResult.text;
          }
        } else {
          if (mapLocText) mapLocText.textContent = "Waiting for driver GPS...";
          if (mapUpdatedAt) mapUpdatedAt.textContent = "--";
          if (mapEta) mapEta.textContent = "ETA unavailable (waiting for live GPS)";
        }

        // Render route stops list
        if (stopsListEl) {
          if (busSummary && busSummary.route && busSummary.route.stops.length) {
            const esc = UI.escapeHtml;
            stopsListEl.innerHTML = busSummary.route.stops
              .map(function (stopName, idx) {
                const isPickup = student && stopName === student.pickupStop;
                return (
                  '<li class="route-stop-item ' +
                  (isPickup ? "is-current" : "") +
                  '">' +
                  '  <div class="route-stop-left">' +
                  '    <span class="stop-number">' +
                  (idx + 1) +
                  "</span>" +
                  "    <span>" +
                  esc(stopName) +
                  "</span>" +
                  "  </div>" +
                  (isPickup ? '<span class="demo-tag">Your Pickup</span>' : "") +
                  "</li>"
                );
              })
              .join("");
          } else {
            stopsListEl.innerHTML = "<li>No route stops assigned.</li>";
          }
        }

        // Render / update Leaflet map without page reload (strictly real GPS coordinates only)
        const mapContainer = document.getElementById("student-live-map");
        if (mapContainer) {
          if (!Tracker.isLeafletReady()) {
            Tracker.renderOfflineFallback(
              mapContainer,
              loc
                ? "Leaflet tiles unavailable offline. Live Bus GPS: " +
                    Number(loc.lat).toFixed(5) +
                    ", " +
                    Number(loc.lng).toFixed(5) +
                    (loc.accuracy != null ? " (±" + loc.accuracy + " m)" : "") +
                    " • Updated " +
                    (loc.updatedAtLabel || "--")
                : "Leaflet tiles unavailable offline. Waiting for driver's real GPS location."
            );
          } else {
            if (!studentMap) {
              studentMap = Tracker.createLeafletMap(
                mapContainer,
                loc ? loc.lat : null,
                loc ? loc.lng : null,
                loc ? 14 : 2
              );
            }
            if (studentMap) {
              if (studentRouteLine) {
                studentMap.removeLayer(studentRouteLine);
                studentRouteLine = null;
              }
              studentStopMarkers.forEach(function (m) {
                studentMap.removeLayer(m);
              });
              studentStopMarkers = [];

              // Only plot route stop markers when real GPS is within 100 km of the configured stops
              if (
                loc &&
                busSummary &&
                busSummary.route &&
                Array.isArray(busSummary.route.stopCoords) &&
                busSummary.route.stopCoords.length > 0 &&
                Tracker.haversineKm(
                  loc.lat,
                  loc.lng,
                  busSummary.route.stopCoords[0].lat,
                  busSummary.route.stopCoords[0].lng
                ) <= 100
              ) {
                const coords = busSummary.route.stopCoords.map(function (sc) {
                  return [sc.lat, sc.lng];
                });
                if (coords.length >= 2) {
                  studentRouteLine = window.L.polyline(coords, {
                    color: "#22d3ee",
                    weight: 3,
                    opacity: 0.78
                  }).addTo(studentMap);
                }
                busSummary.route.stopCoords.forEach(function (sc, idx) {
                  const isMine =
                    student &&
                    student.pickupStop &&
                    sc.name
                      .toLowerCase()
                      .indexOf(student.pickupStop.split("(")[0].trim().toLowerCase()) !== -1;
                  const sm = window.L.marker([sc.lat, sc.lng], {
                    icon: Tracker.createStopIcon(idx + 1, isMine)
                  })
                    .addTo(studentMap)
                    .bindPopup(
                      "<strong>Stop " +
                        (idx + 1) +
                        ":</strong> " +
                        UI.escapeHtml(sc.name) +
                        (isMine ? "<br><em>Your Pickup Point</em>" : "")
                    );
                  studentStopMarkers.push(sm);
                });
              }

              if (loc && busSummary) {
                const variant = ctx.tempRealloc
                  ? "replacement"
                  : isActivelySharing
                  ? "active"
                  : "idle";
                const icon = Tracker.createBusIcon(busSummary.bus.id, variant);
                if (!studentBusMarker) {
                  studentBusMarker = window.L.marker([loc.lat, loc.lng], {
                    icon: icon
                  }).addTo(studentMap);
                } else {
                  studentBusMarker.setLatLng([loc.lat, loc.lng]);
                  studentBusMarker.setIcon(icon);
                }
                studentBusMarker.bindPopup(
                  "<strong>" +
                    UI.escapeHtml(busSummary.bus.id) +
                    "</strong><br>Driver: " +
                    UI.escapeHtml(
                      busSummary.driver ? busSummary.driver.name : "Unassigned"
                    ) +
                    "<br>Status: " +
                    UI.escapeHtml(effectiveTripStatus) +
                    "<br>Coords: " +
                    Number(loc.lat).toFixed(5) +
                    ", " +
                    Number(loc.lng).toFixed(5) +
                    "<br>Updated: " +
                    UI.escapeHtml(loc.updatedAtLabel || "--") +
                    "<br>Source: Real GPS"
                );
                studentMap.setView(
                  [loc.lat, loc.lng],
                  Math.max(studentMap.getZoom() || 14, 14),
                  { animate: true }
                );
              } else if (studentBusMarker) {
                studentMap.removeLayer(studentBusMarker);
                studentBusMarker = null;
              }
            }
          }
        }
      }

      // 5. Fee Status Card
      const feeVal = document.getElementById("student-fee-value");
      const feeDesc = document.getElementById("student-fee-desc");
      const feeBadge = document.getElementById("student-fee-badge");
      if (student && feeVal && feeDesc && feeBadge) {
        const total = Number(student.totalFee) || 0;
        const paid = Number(student.paidFee) || 0;
        const balance = Math.max(0, total - paid);
        feeVal.textContent = "Balance: Rs. " + balance.toLocaleString();
        feeDesc.textContent =
          "Total: Rs. " +
          total.toLocaleString() +
          " • Paid: Rs. " +
          paid.toLocaleString() +
          " (Demo record)";
        feeBadge.textContent = balance === 0 ? "Paid in Full" : "Balance Due";
        feeBadge.className =
          balance === 0 ? "status-pill is-green" : "status-pill is-amber";
      }

      // 6. Notifications Card
      const notifVal = document.getElementById("student-notif-value");
      const notifDesc = document.getElementById("student-notif-desc");
      if (notifVal && notifDesc) {
        const list = ctx.notifications;
        notifVal.textContent =
          list.length + (list.length === 1 ? " Announcement" : " Announcements");
        notifDesc.textContent = list.length
          ? "Latest: " + list[0].title
          : "No demo announcements right now.";
      }

      // 7. Bus Change Information Card
      const bcVal = document.getElementById("student-bus-change-value");
      const bcDesc = document.getElementById("student-bus-change-desc");
      const bcBadge = document.getElementById("student-bus-change-badge");
      if (student && bcVal && bcDesc && bcBadge) {
        if (ctx.tempRealloc) {
          bcVal.textContent =
            "Replacement: " +
            ctx.tempRealloc.replacementBusId +
            " (Permanent: " +
            ctx.tempRealloc.originalBusId +
            ")";
          bcDesc.textContent =
            "Driver: " +
            ctx.tempRealloc.replacementDriverName +
            (ctx.tempRealloc.replacementDriverPhone
              ? " (" + ctx.tempRealloc.replacementDriverPhone + ")"
              : "") +
            " • " +
            ctx.tempRealloc.pickupInfo;
          bcBadge.textContent = "Replacement Assigned";
          bcBadge.className = "status-pill is-amber";
        } else if (ctx.activeEmergency) {
          bcVal.textContent = "Emergency on " + ctx.activeEmergency.busId;
          bcDesc.textContent =
            "Status: " +
            ctx.activeEmergency.status +
            ". Waiting for Transport Authority replacement approval.";
          bcBadge.textContent = ctx.activeEmergency.status;
          bcBadge.className = "status-pill is-red";
        } else {
          bcVal.textContent = "Regular Bus (" + (student.busId || "Unassigned") + ")";
          bcDesc.textContent =
            "No bus change or emergency reallocation is currently active.";
          bcBadge.textContent = "No Changes";
          bcBadge.className = "demo-tag";
        }
      }
    }

    /* ---------------- Detail Modals ---------------- */
    function openMyBusModal() {
      const ctx = getCurrentStudentContext();
      const esc = UI.escapeHtml;
      if (!ctx.busSummary) {
        UI.openModal({
          title: "My Bus Details",
          badge: "Demo Data",
          bodyHtml: "<p>No bus is assigned to your demo student record yet.</p>"
        });
        return;
      }
      const b = ctx.busSummary.bus;
      const r = ctx.busSummary.route;
      const d = ctx.busSummary.driver;
      const stopsHtml = r
        ? r.stops
            .map(function (stop, idx) {
              const isMine = ctx.student && stop === ctx.student.pickupStop;
              return (
                '<li class="route-stop-item ' +
                (isMine ? "is-current" : "") +
                '">' +
                '<div class="route-stop-left">' +
                '<span class="stop-number">' +
                (idx + 1) +
                "</span>" +
                "<span>" +
                esc(stop) +
                "</span>" +
                "</div>" +
                (isMine ? '<span class="demo-tag">Your Pickup Stop</span>' : "") +
                "</li>"
              );
            })
            .join("")
        : "<p>No route details assigned.</p>";

      UI.openModal({
        title: "My Bus Details",
        badge: "Simulated Demo Data",
        bodyHtml:
          '<div class="detail-grid">' +
          '  <div class="detail-item"><div class="detail-label">Bus ID</div><div class="detail-value">' +
          esc(b.id) +
          "</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Registration No.</div><div class="detail-value">' +
          esc(b.regNumber) +
          "</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Departure / Arrival</div><div class="detail-value">' +
          esc(b.departureTime || "07:30 AM") +
          " &rarr; " +
          esc(b.arrivalTime || "08:20 AM") +
          "</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Bus Status</div><div class="detail-value">' +
          esc(b.scheduleStatus || "On Time") +
          "</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Route</div><div class="detail-value">' +
          esc(r ? r.name : "Unassigned") +
          "</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Your Pickup Stop</div><div class="detail-value">' +
          esc((ctx.student && ctx.student.pickupStop) || "TBD") +
          "</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Seat Capacity</div><div class="detail-value">' +
          esc(b.totalSeats) +
          " Seats (" +
          esc(ctx.busSummary.vacantSeats) +
          " vacant today)</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Driver</div><div class="detail-value">' +
          esc(d ? d.name : "Unassigned") +
          "</div></div>" +
          "</div>" +
          '<div class="panel-section"><h3 class="panel-section-title">Assigned Route Stops</h3>' +
          '<ul class="route-stops-list">' +
          stopsHtml +
          "</ul></div>"
      });
    }

    function openDriverInfoModal() {
      const ctx = getCurrentStudentContext();
      const esc = UI.escapeHtml;
      const d = ctx.busSummary ? ctx.busSummary.driver : null;
      if (!d) {
        UI.openModal({
          title: "Driver Information",
          badge: "Demo Data",
          bodyHtml: "<p>No driver is currently assigned to your bus.</p>"
        });
        return;
      }
      const telHref = "tel:" + d.phone.replace(/\s+/g, "");
      UI.openModal({
        title: "Driver Information",
        badge: "Simulated Demo Contact",
        bodyHtml:
          '<div class="detail-grid">' +
          '  <div class="detail-item"><div class="detail-label">Driver Name</div><div class="detail-value">' +
          esc(d.name) +
          "</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Driver ID</div><div class="detail-value">' +
          esc(d.id) +
          "</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Demo Phone Number</div><div class="detail-value">' +
          esc(d.phone) +
          "</div></div>" +
          '  <div class="detail-item"><div class="detail-label">License Number</div><div class="detail-value">' +
          esc(d.licenseNumber) +
          "</div></div>" +
          "</div>" +
          '<div class="demo-notice"><strong>Demo Phone Link:</strong> Clicking Call Driver triggers a <code>tel:</code> link using a placeholder demo number. No live call service is connected in Phase 1.</div>' +
          '<a href="' +
          esc(telHref) +
          '" class="btn btn-primary btn-full" id="modal-call-driver-btn">Call Driver (' +
          esc(d.phone) +
          " — Demo)</a>",
        onReady: function (bodyEl) {
          const btn = bodyEl.querySelector("#modal-call-driver-btn");
          if (btn) {
            btn.addEventListener("click", function () {
              UI.showToast("Opening demo telephone link: " + d.phone, "info");
            });
          }
        }
      });
    }

    function openTrackingModal() {
      const ctx = getCurrentStudentContext();
      const esc = UI.escapeHtml;
      if (!ctx.busSummary || !ctx.busSummary.route) {
        UI.openModal({
          title: "Route & Live GPS Telemetry",
          badge: "Live GPS Tracking",
          bodyHtml: "<p>No route is assigned to your bus.</p>"
        });
        return;
      }

      const bus = ctx.busSummary.bus;
      const route = ctx.busSummary.route;
      const stops = route.stops;
      const tracker = window.SmartBusLiveTracker;
      const modeInfo = tracker ? tracker.getModeInfo() : { isFirebase: false, badge: "Local Sync" };
      const loc = tracker ? tracker.getRealBusLocation(bus.id) : null;
      const effectiveStatus =
        (loc && loc.tripStatus) ||
        (ctx.busSummary.trip && ctx.busSummary.trip.status) ||
        "Idle";

      const stopsMarkup = stops
        .map(function (stop, idx) {
          const isMine =
            ctx.student && ctx.student.pickupStop === stop;
          return (
            '<li class="route-stop-item ' +
            (isMine ? "is-current" : "") +
            '">' +
            '  <div class="route-stop-left">' +
            '    <span class="stop-number">' +
            (idx + 1) +
            "</span>" +
            "    <span>" +
            esc(stop) +
            "</span>" +
            "  </div>" +
            (isMine ? '<span class="demo-tag">Your Pickup</span>' : "") +
            "</li>"
          );
        })
        .join("");

      const coordsText = loc
        ? Number(loc.lat).toFixed(5) + ", " + Number(loc.lng).toFixed(5)
        : "Waiting for driver GPS";
      const updatedText = loc ? loc.updatedAtLabel || "--" : "--";
      const accuracyText =
        loc && loc.accuracy != null ? "±" + loc.accuracy + " m" : "--";

      UI.openModal({
        title: "Route Stops & Real GPS Telemetry",
        badge: modeInfo.badge,
        bodyHtml:
          (!modeInfo.isFirebase
            ? '<div class="demo-notice"><strong>Cross-Device Sync Notice:</strong> Firebase is not configured, so real-time GPS only syncs within tabs/windows on this same browser. Configure Firebase Firestore in <code>js/firebase-config.js</code> for live phone-to-phone updates.</div>'
            : "") +
          '<div class="sim-map-box">' +
          '  <div class="detail-grid">' +
          '    <div class="detail-item"><div class="detail-label">Bus &amp; Route</div><div class="detail-value">' +
          esc(bus.id) +
          " — " +
          esc(route.name) +
          "</div></div>" +
          '    <div class="detail-item"><div class="detail-label">Trip Status</div><div class="detail-value">' +
          esc(effectiveStatus) +
          "</div></div>" +
          '    <div class="detail-item"><div class="detail-label">Live Coordinates</div><div class="detail-value">' +
          esc(coordsText) +
          "</div></div>" +
          '    <div class="detail-item"><div class="detail-label">Accuracy / Last Update</div><div class="detail-value">' +
          esc(accuracyText + " • " + updatedText) +
          "</div></div>" +
          "  </div>" +
          "</div>" +
          '<ul class="route-stops-list">' +
          stopsMarkup +
          "</ul>"
      });
    }

    function openConfirmationModal() {
      const ctx = getCurrentStudentContext();
      const status = Store.getStudentConfirmationForToday(ctx.student);
      UI.openModal({
        title: "Today's Bus Confirmation",
        badge: "Demo Daily Check-In",
        bodyHtml:
          '<p class="modal-body">Select whether you are riding the college bus today (' +
          UI.escapeHtml(Store.getTodayKey()) +
          "). Your choice saves in localStorage and updates your driver's seat count.</p>" +
          '<div class="detail-item" style="margin-bottom:1rem;"><div class="detail-label">Current Status</div><div class="detail-value">' +
          UI.escapeHtml(status) +
          "</div></div>" +
          '<div class="btn-row">' +
          '  <button type="button" class="btn btn-success" id="modal-confirm-yes">YES, I\'M COMING</button>' +
          '  <button type="button" class="btn btn-danger" id="modal-confirm-no">NO, NOT COMING</button>' +
          "</div>",
        onReady: function (bodyEl) {
          bodyEl.querySelector("#modal-confirm-yes").addEventListener("click", function () {
            handleConfirmationChoice("YES");
            openConfirmationModal();
          });
          bodyEl.querySelector("#modal-confirm-no").addEventListener("click", function () {
            handleConfirmationChoice("NO");
            openConfirmationModal();
          });
        }
      });
    }

    function openFeeStatusModal() {
      const ctx = getCurrentStudentContext();
      const esc = UI.escapeHtml;
      const student = ctx.student;
      if (!student) {
        UI.openModal({
          title: "Fee Status & Installments",
          badge: "Demo Fee Record",
          bodyHtml: "<p>No demo student record is currently available.</p>"
        });
        return;
      }
      const total = Number(student.totalFee) || 0;
      const paid = Number(student.paidFee) || 0;
      const balance = Math.max(0, total - paid);
      const qr = ctx.data.qrPayment || {};

      const rowsHtml = (student.installments || [])
        .map(function (inst) {
          const isPaid = inst.status === "Paid";
          return (
            "<tr>" +
            "<td>" +
            esc(inst.label) +
            "</td>" +
            "<td>Rs. " +
            Number(inst.amount || 0).toLocaleString() +
            "</td>" +
            "<td>" +
            esc(inst.dueDate || "--") +
            "</td>" +
            '<td><span class="status-pill ' +
            (isPaid ? "is-green" : "is-amber") +
            '">' +
            esc(inst.status) +
            "</span></td>" +
            "</tr>"
          );
        })
        .join("");

      UI.openModal({
        title: "Fee Status & Installments",
        badge: "Demo Fee Record",
        bodyHtml:
          '<div class="detail-grid">' +
          '  <div class="detail-item"><div class="detail-label">Total Transport Fee</div><div class="detail-value">Rs. ' +
          total.toLocaleString() +
          "</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Paid Amount</div><div class="detail-value">Rs. ' +
          paid.toLocaleString() +
          "</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Remaining Balance</div><div class="detail-value">Rs. ' +
          balance.toLocaleString() +
          "</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Account Status</div><div class="detail-value">' +
          (balance === 0 ? "Paid in Full" : "Installment Due") +
          "</div></div>" +
          "</div>" +
          '<div class="panel-section"><h3 class="panel-section-title">Installment Details (Demo)</h3>' +
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>Installment</th><th>Amount</th><th>Due Date</th><th>Status</th></tr></thead><tbody>' +
          (rowsHtml || '<tr><td colspan="4">No installment records found.</td></tr>') +
          "</tbody></table></div></div>" +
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
          '      <rect x="42" y="42" width="16" height="16" fill="#0284c7"/>' +
          '      <rect x="12" y="44" width="10" height="10" fill="#0f2544"/>' +
          '      <rect x="68" y="46" width="10" height="10" fill="#0f2544"/>' +
          '      <rect x="44" y="68" width="12" height="12" fill="#0f2544"/>' +
          '      <rect x="66" y="70" width="10" height="10" fill="#0f2544"/>' +
          '      <rect x="80" y="80" width="12" height="12" fill="#0f2544"/>' +
          "    </svg>" +
          "  </div>" +
          "  <div><strong>" +
          esc(qr.accountName || "Transport Department (Demo)") +
          "</strong><br><code>" +
          esc(qr.upiId || "smartbus.demo@collegebank") +
          "</code><p class=\"form-help\">" +
          esc(qr.note || "Official Transport Department QR will be added later.") +
          "</p></div>" +
          "</div>"
      });
    }

    function openNotificationsModal() {
      const ctx = getCurrentStudentContext();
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
            esc(n.targetRole === "all" ? "All Portals" : "Students") +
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
        title: "Transport Notifications",
        badge: "Demo Announcements",
        bodyHtml:
          '<div class="stack-list">' +
          (itemsHtml || "<p>No announcements available.</p>") +
          "</div>"
      });
    }

    function openBusChangeModal() {
      const ctx = getCurrentStudentContext();
      const esc = UI.escapeHtml;
      const st = ctx.student;
      if (!st) return;

      const r = ctx.tempRealloc;
      const emgStatus = ctx.activeEmergency ? ctx.activeEmergency.status : (r ? "Replacement Assigned" : "None");

      UI.openModal({
        title: "Bus Change & Emergency Reallocation Info",
        badge: "Phase 1 Demo Status",
        bodyHtml:
          '<div class="detail-grid">' +
          '  <div class="detail-item"><div class="detail-label">Permanent Regular Bus</div><div class="detail-value">' +
          esc(st.busId || "Unassigned") +
          "</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Today\'s Active / Replacement Bus</div><div class="detail-value">' +
          esc(r ? r.replacementBusId : st.busId || "Unassigned") +
          "</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Replacement Driver</div><div class="detail-value">' +
          esc(r ? r.replacementDriverName + (r.replacementDriverPhone ? " (" + r.replacementDriverPhone + ")" : "") : "N/A") +
          "</div></div>" +
          '  <div class="detail-item"><div class="detail-label">Emergency Status</div><div class="detail-value">' +
          esc(emgStatus) +
          "</div></div>" +
          "</div>" +
          '<div class="panel-section"><h3 class="panel-section-title">Pickup &amp; Reallocation Details</h3>' +
          '<p class="list-item-body">' +
          esc(
            r
              ? r.pickupInfo + " Your permanent bus (" + st.busId + ") remains unchanged once the emergency is resolved."
              : "No temporary emergency replacement is active. Your permanent bus assignment (" + (st.busId || "Unassigned") + ") is in normal service."
          ) +
          "</p></div>"
      });
    }

    function handleConfirmationChoice(choice) {
      const ctx = getCurrentStudentContext();
      if (!ctx.student) {
        UI.showToast(
          "Your student record is still syncing or not linked to a studentId.",
          "error"
        );
        return;
      }
      Store.setStudentConfirmation(ctx.student.id, choice);
      renderSummaryCards();
      const fbSync = window.SmartBusFirebaseSync;
      if (fbSync && fbSync.isConfigured()) {
        if (fbSync.isOffline()) {
          UI.showToast(
            "Confirmation saved locally as " +
              choice +
              " (Offline — pending cloud sync).",
            "info"
          );
        } else {
          UI.showToast(
            "Today's bus confirmation updated to " +
              choice +
              " and syncing to Firestore.",
            "success"
          );
        }
      } else {
        UI.showToast(
          "Today's bus confirmation saved as " + choice + " (localStorage).",
          "success"
        );
      }
    }

    /* ---------------- Initialize Shell & Bind Events ---------------- */
    const session = UI.initDashboardShell({
      expectedRole: "student",
      onNavigateSection: function (sectionKey) {
        if (sectionKey === "overview") UI.closeModal();
        else if (sectionKey === "my-bus") openMyBusModal();
        else if (sectionKey === "driver-info") openDriverInfoModal();
        else if (sectionKey === "bus-tracking") openTrackingModal();
        else if (sectionKey === "bus-confirmation") openConfirmationModal();
        else if (sectionKey === "fee-status") openFeeStatusModal();
        else if (sectionKey === "notifications") openNotificationsModal();
        else if (sectionKey === "bus-change") openBusChangeModal();
      }
    });

    if (!session) return;

    renderSummaryCards();

    document.getElementById("btn-open-my-bus").addEventListener("click", openMyBusModal);
    document.getElementById("btn-open-driver-info").addEventListener("click", openDriverInfoModal);
    document.getElementById("btn-open-tracking").addEventListener("click", openTrackingModal);
    document.getElementById("btn-open-fees").addEventListener("click", openFeeStatusModal);
    document.getElementById("btn-open-notifications").addEventListener("click", openNotificationsModal);
    document.getElementById("btn-open-bus-change").addEventListener("click", openBusChangeModal);

    document.getElementById("btn-confirm-yes").addEventListener("click", function () {
      handleConfirmationChoice("YES");
    });
    document.getElementById("btn-confirm-no").addEventListener("click", function () {
      handleConfirmationChoice("NO");
    });

    const callLink = document.getElementById("student-call-driver-link");
    if (callLink) {
      callLink.addEventListener("click", function () {
        UI.showToast("Calling demo driver phone number (simulated link).", "info");
      });
    }

    // Real-time marker & store updates without reloading the page
    if (Tracker) {
      Tracker.subscribeBusLocations(function () {
        renderSummaryCards();
      });
    }
    if (typeof Store.subscribe === "function") {
      Store.subscribe(function (_data, source) {
        if (source === "remote") {
          renderSummaryCards();
        }
      });
    }
    if (
      window.SmartBusFirebaseSync &&
      typeof window.SmartBusFirebaseSync.onStatusChange === "function"
    ) {
      window.SmartBusFirebaseSync.onStatusChange(function () {
        renderSummaryCards();
      });
    }
    window.addEventListener("online", renderSummaryCards);
    window.addEventListener("offline", renderSummaryCards);
  });
})();
