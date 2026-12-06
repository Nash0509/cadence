# Cadence — Personal Health, Strength & GTD Execution Tracker

**Cadence** (`com.nash.cadence`) is an offline-first personal operating system for strength training, body composition, nutrition, daily habits, and Getting Things Done (GTD) execution—built with React, TypeScript, Tailwind CSS, Dexie (IndexedDB), Recharts, and **Capacitor** for Android and web.

---

## Core Modules

1. **Overview Dashboard**
   - **Today's Baseline (`0–100`)**: Weighted daily execution ring combining GTD tasks & habits (`35 pts`), gym training or active recovery (`30 pts`), protein & calorie adherence (`25 pts`), and hydration & supplement stack (`10 pts`).
   - **Strength Progression & Volume**: Estimated 1RM trend (Epley formula) per movement alongside recent session tonnage (`kg`) and PR badges.
   - **Bodyweight & 7-Day Moving Average**: Raw scale weight plotted against a 7-day Exponential Moving Average (`α = 0.25`) and target bodyweight line.
   - **Inline Execution**: Tick Today tasks, check off 14-day daily habits, add `+250 ml` water, log morning weight, and check off supplements directly from the home dashboard.

2. **Gym & Strength Tracker**
   - **Split Templates**: Pre-built templates (*Upper Strength (Heavy)*, *Lower Power (Squat / Hinge)*, *Push / Pull Hypertrophy*, *Athletic Conditioning & Core*) plus custom template creation. Templates automatically pre-fill working weights and reps from your last completed session.
   - **Live Set Logger**: `+2.5 kg / -2.5 kg` quick steppers, RPE selector, automatic **PR detection** when estimated 1RM beats historical best, haptic feedback on Android, and a persistent rest countdown timer across tabs.
   - **Olympic Plate Calculator**: Visual symmetrical barbell loader (`25 / 20 / 15 / 10 / 5 / 2.5 / 1.25 kg` plates per side).

3. **GTD Tasks & Daily Habits**
   - Quick capture into `Today`, `Inbox`, `Upcoming`, or custom date with area tags (`Work`, `Build`, `Health`, `Personal`), priority, and time estimates.
   - Daily non-negotiables with an interactive 14-day completion matrix and streak counters.

4. **Body, Nutrition & Recovery**
   - Calorie and macro progress bars (`Protein`, `Carbs`, `Fat`), **1-tap staple foods** (*Whey Isolate*, *4 Whole Eggs + Toast*, *Chicken Breast 200g + Rice*, etc.), custom meal entry, hydration tracker, supplement checklist, sleep hours, readiness (`1–5`), and daily reflection notes.

5. **Data Vault & Portability**
   - Full JSON backup export & restore (validated `schemaVersion: 1`).
   - CSV exports for workouts and daily biometrics/nutrition.
   - One-click **Clear sample logs** (removes 14-day demo history while keeping all templates, exercises, staple foods, habits, and supplements).

---

## Tech Stack

- **UI & Build**: React 19, TypeScript, Vite 8, Tailwind CSS v3.4 (`Plus Jakarta Sans` + `JetBrains Mono`)
- **Offline Persistence**: Dexie v4 (IndexedDB) + `dexie-react-hooks` live queries
- **Charts**: Recharts v2
- **Native Mobile Runtime**: Capacitor v7 (`@capacitor/android`, `@capacitor/haptics`, `@capacitor/filesystem`, `@capacitor/share`, `@capacitor/status-bar`)
- **Testing**: Vitest

---

## Local Development & Commands

```bash
# Install dependencies
npm install

# Start local dev server
npm run dev

# Run unit tests (domain formulas & local date handling)
npm test

# Build production web bundle
npm run build

# Build & sync web assets into the Android Capacitor project
npm run cap:sync

# Open the native Android project in Android Studio
npm run cap:open
```

---

## Documentation Index

- [System Architecture](docs/ARCHITECTURE.md) — Offline-first data flow, Capacitor native bridge, persistent timer state, and Precision Daylight design tokens.
- [Data Model & Formulas](docs/DATA_MODEL.md) — Entity-relationship diagram, Dexie table schemas, Epley 1RM, 7-day EMA, Daily Score math, and backup JSON format.
- [Mobile Build Guide](docs/MOBILE_BUILD_GUIDE.md) — How to install Cadence on your Android phone via Android Studio / CLI, GitHub Actions cloud APK builds, or Wi-Fi live reload.
