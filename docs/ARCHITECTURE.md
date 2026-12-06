# Cadence System Architecture

Cadence is designed as an **offline-first local application** packaged identically for desktop/mobile web browsers and Android WebView via Capacitor (`com.nash.cadence`). There is zero mandatory backend dependency—every workout set, task, meal, and metric writes directly to on-device IndexedDB so the app responds instantaneously in gyms with poor or zero cellular signal.

---

## High-Level Architecture

```mermaid
flowchart TD
    UI["React 19 Feature Views (Overview, Gym, Tasks, Nutrition, Vault)"]
    CTX["AppContext (Active Tab + Rest Countdown Timer)"]
    HOOKS["dexie-react-hooks (useLiveQuery Reactive Subscriptions)"]
    DB["CadenceDB (Dexie v4 / IndexedDB)"]
    MATH["Domain Engine (calculations.ts & date.ts)"]
    BRIDGE["nativeBridge.ts (Platform Abstraction)"]
    WEB["Browser Fallback (Blob Download + No-op Haptics)"]
    CAP["Capacitor 7 Android Plugins (Haptics, StatusBar, Filesystem, Share)"]

    UI --> CTX
    UI --> MATH
    UI --> HOOKS
    HOOKS <--> DB
    UI --> BRIDGE
    BRIDGE -->|Web Browser| WEB
    BRIDGE -->|Capacitor Native| CAP
```

---

## Key Architectural Decisions

### 1. Offline-First Reactive Persistence (`src/db/database.ts`)
- All domain state lives in 12 IndexedDB object stores managed by `CadenceDB`.
- Components read via `useLiveQuery(...)` from `dexie-react-hooks`. Any mutation (`db.workoutSessions.update(...)`, `db.tasks.add(...)`, `db.dailyMetrics.put(...)`) automatically re-renders affected views across tabs without manual Redux/Zustand cache invalidation.
- **StrictMode-Safe Seeding (`src/db/seed.ts`)**: `seedInitialData()` uses a module-level singleton promise combined with a read-write Dexie transaction checking `db.profile.get('user')` so React `StrictMode` double-mounting never duplicates initial templates or demo history.

### 2. Timezone-Safe Local Date Keys (`src/lib/date.ts`)
- All daily records (`dateKey`) use local calendar formatting via `date-fns` `format(date, 'yyyy-MM-dd')`.
- `toISOString().slice(0, 10)` is intentionally avoided because in `+05:30` (IST), logs recorded between `00:00` and `05:30` local time would otherwise shift backward to yesterday's UTC date.

### 3. Persistent Workout & Rest Timer State (`src/context/AppContext.tsx` & `ActiveSessionBar.tsx`)
- Active workout sessions are persisted in IndexedDB (`status: 'active'`), meaning accidental browser refreshes or Android app switching never lose logged sets.
- The rest countdown timer stores a wall-clock `restEndTimeMs` timestamp in `AppContext`, preventing drift if the WebView throttles intervals while backgrounded and allowing `ActiveSessionBar` to stay visible across all 5 tabs.

### 4. Platform-Safe Native Bridge (`src/services/nativeBridge.ts`)
All native device integrations go through `nativeBridge.ts` using `Capacitor.isNativePlatform()`:
- **`initNativeChrome()`**: Sets light Android status bar icons (`Style.Light`) and `#FFFFFF` background on startup.
- **`triggerHaptic(kind)`**: Fires `ImpactStyle.Light`, `ImpactStyle.Medium`, or `NotificationType.Success` on native Android; cleanly no-ops on web.
- **`exportTextFile(filename, content, mimeType)`**: On Android, writes the JSON/CSV export to `Directory.Cache` via `@capacitor/filesystem` and opens the native Android share sheet via `@capacitor/share`. On web, triggers a standard browser Blob download.

---

## Precision Daylight UI Token System

Cadence intentionally uses a high-clarity light theme (`tailwind.config.js` & `src/index.css`) built for glanceability under bright gym lighting and desktop use:

| Role | Token | Hex |
| :--- | :--- | :--- |
| App canvas | `canvas` | `#F6F8FA` |
| Card surface | `surface` | `#FFFFFF` |
| Recessed input / well | `recessed` | `#F1F5F9` |
| Hairline border | `border` | `#E2E8F0` |
| Primary ink | `ink` | `#0F172A` |
| Secondary / muted ink | `ink-secondary` / `ink-muted` | `#475569` / `#64748B` |
| Primary accent (Electric Cobalt) | `cobalt` | `#2563EB` |
| Completion / targets (Emerald) | `emerald` | `#059669` |
| PR & streaks (Amber) | `amber` | `#D97706` |
| Overdue / destructive (Red) | `danger` | `#DC2626` |

- **Typography**: `Plus Jakarta Sans` for UI copy and headings; `JetBrains Mono` with `tabular-nums` for weights, reps, timers, macros, and telemetry readouts.
- **Mobile Ergonomics**: `viewport-fit=cover` with `env(safe-area-inset-top)` / `env(safe-area-inset-bottom)` padding and minimum `44px` tap targets on gym set completion toggles and bottom navigation.
