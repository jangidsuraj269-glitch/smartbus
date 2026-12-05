# Smart Bus — College Transportation Management System

**Phase 1: Interactive Frontend Demo**

Smart Bus is a beginner-friendly, mobile-first web application built with **HTML5**, **CSS3**, and **Vanilla JavaScript**. Phase 1 provides the complete UI foundation and interactive demo flows backed by `localStorage` for Students, Drivers, and Transport Authority staff.

> **Important Note:** Phase 1 uses **temporary demo credentials and simulated `localStorage` data only**. It does not use Firebase or real backend authentication yet. Firebase Authentication and Cloud Firestore will be integrated in Phase 2.

---

## Project Structure

```text
Smart BUS 2/
├── index.html                   # Welcome & Role Selection page
├── student-login.html           # Student demo login page
├── driver-login.html            # Driver demo login page
├── authority-login.html         # Transport Authority demo login page
├── student-dashboard.html       # Student interactive demo dashboard
├── driver-dashboard.html        # Driver interactive demo dashboard
├── authority-dashboard.html     # Transport Authority interactive demo dashboard
├── css/
│   └── style.css                # Mobile-first responsive styles
├── js/
│   ├── firebase-config.example.js # Optional Firebase web config template
│   ├── demo-store.js            # Central localStorage demo data & emergency engine
│   ├── live-tracking.js         # Leaflet/OSM maps, Geolocation API & sync bridge
│   ├── app.js                   # Demo auth, shell navigation, modals & toasts
│   ├── student-dashboard.js     # Student dashboard interactions & live map
│   ├── driver-dashboard.js      # Driver dashboard, GPS watchPosition & emergency form
│   └── authority-dashboard.js   # Authority CRUD, Fleet Map, smart reallocation & reset
├── firestore.rules              # Role-based Firestore security rules for Phase 2
└── README.md                    # Project documentation
```

---

## Temporary Demo Login Credentials (Phase 1 Only)

| Role                | Login ID    | Password     | Target Dashboard           |
| ------------------- | ----------- | ------------ | -------------------------- |
| Student             | `student01` | `student123` | `student-dashboard.html`   |
| Driver              | `driver01`  | `driver123`  | `driver-dashboard.html`    |
| Transport Authority | `admin01`   | `admin123`   | `authority-dashboard.html` |

*Never use these demo credentials for real security. In Phase 2, `DEMO_USERS` and `authenticateDemoUser()` in `js/app.js` will be replaced with Firebase Authentication.*

---

## How to Run Locally

### Option 1: Open directly in your browser
Open `index.html` in any modern web browser.

### Option 2: Run with a local development server (Recommended)
Using VS Code **Live Server**, or using Node.js from the project folder:

```bash
npx serve .
```

Then open the local URL printed in the terminal.

---

## What Currently Works (Phase 1 Demo Mode)
- **Welcome & Login Portals:** Role selection cards, separate login pages per role, Back button, Show/Hide Password toggle, Forgot Password Phase 2 notice, and session-guarded dashboards.
- **Student Dashboard:** `My Bus` detail modal, `Driver Information` with clickable `tel:` demo link, `Bus Tracking` simulated stop tracker, `Today's Bus Confirmation` (`YES`/`NO` persisted in `localStorage`), `Fee Status` with installment & placeholder QR details, `Notifications` panel, sidebar navigation, and `Logout`.
- **Driver Dashboard:** `Assigned Bus` details, `Today's Passengers` list synced with student confirmations, `Total Seats` & calculated `Vacant Seats`, ordered `Route` stops, `Start Trip` / `End Trip` status persisted in `localStorage`, validated `Emergency Report` submission form, `Notifications`, sidebar navigation, and `Logout`.
- **Transport Authority Dashboard:** Directory modals (`Total Students`, `Total Buses`, `Total Drivers`), full `localStorage` CRUD with delete confirmations for Buses (including seat capacity), Students (including bus assignments), and Drivers; Route stop editor; Fee updater; cross-portal Notifications broadcaster; Emergency Management (`Open`/`Resolved`); editable `QR Payment` placeholder; and `Reset Demo Data` in settings.

## Planned for Phase 2
- Firebase Authentication (replacing demo credentials + enabling Forgot Password)
- Cloud Firestore database integration (replacing `localStorage` demo store)
- Live multi-device synchronization and official Transport Department QR/payment workflow
