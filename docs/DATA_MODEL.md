# Cadence Data Model & Domain Formulas

## Entity-Relationship Overview

```mermaid
erDiagram
    USER_PROFILE ||--o{ WORKOUT_SESSION : configures
    WORKOUT_TEMPLATE ||--o{ WORKOUT_SESSION : initializes
    EXERCISE ||--o{ WORKOUT_TEMPLATE : referenced_in
    EXERCISE ||--o{ WORKOUT_SESSION : logged_in
    HABIT ||--o{ HABIT_LOG : tracked_daily
    SUPPLEMENT ||--o{ SUPPLEMENT_LOG : checked_daily
    DAILY_METRIC ||--o{ NUTRITION_LOG : shares_dateKey
```

---

## IndexedDB Tables (`CadenceDB` — Schema v1)

Defined in [database.ts](file:///C:/Users/LENOVO/.gemini/antigravity/scratch/cadence-health/src/db/database.ts) and typed in [types.ts](file:///C:/Users/LENOVO/.gemini/antigravity/scratch/cadence-health/src/db/types.ts).

| Table | Primary Key & Indexes | Purpose |
| :--- | :--- | :--- |
| `profile` | `id` (`'user'`) | User targets (calories, P/C/F macros, water ml, target weight, bar weight, default rest seconds, `hasDemoData`). |
| `exercises` | `id, name, category, equipment` | Exercise library across Chest, Back, Legs, Shoulders, Arms, Core, and Conditioning. |
| `workoutTemplates` | `id, name` | Reusable workout splits with ordered movements, target sets/reps, and fallback weights. |
| `workoutSessions` | `id, dateKey, status, startedAt` | Active and completed workout sessions containing nested `exercises[]` and `sets[]` (`weightKg`, `reps`, `rpe`, `completed`, `isPR`). |
| `tasks` | `id, status, priority, area, dueDateKey, createdAt` | GTD tasks across `inbox`, `today`, `upcoming`, and `done` buckets. |
| `habits` | `id, category, active, order` | Daily non-negotiable habits. |
| `habitLogs` | `id, habitId, dateKey, [habitId+dateKey]` | Per-day habit completion records (`hl-{habitId}-{dateKey}`). |
| `nutritionLogs` | `id, dateKey, mealType, createdAt` | Logged meals with calories and P/C/F grams. |
| `quickFoods` | `id, name` | Saved 1-tap staple foods for fast logging. |
| `dailyMetrics` | `dateKey` | One row per calendar day (`weightKg`, `waterMl`, `sleepHours`, `energyScore`, `isRestDay`, `dailyNote`). |
| `supplements` | `id, timing, active` | Configured supplement stack (`Morning`, `Pre-Workout`, `Post-Workout`, `Night`). |
| `supplementLogs` | `id, supplementId, dateKey, [supplementId+dateKey]` | Daily supplement check-offs (`sl-{supplementId}-{dateKey}`). |

---

## Domain Formulas (`src/lib/calculations.ts`)

### 1. Estimated 1-Rep Max (Epley)
For any completed set with `weightKg > 0` and `reps > 0`:
- If `reps === 1`: `weightKg`
- Otherwise:

$$\text{e1RM} = \text{round}_1\left(\text{weightKg} \times \left(1 + \frac{\text{reps}}{30}\right)\right)$$

Used both for the Overview 1RM progression chart and automatic **PR detection** during active workout logging.

### 2. Workout Tonnage (Volume)
Sum of `weightKg * reps` across all sets in a session where `completed === true`, rounded to the nearest integer (`kg`).

### 3. 7-Day Exponential Moving Average (Bodyweight Trend)
Entries with a valid `weightKg` are sorted ascending by `dateKey`. With smoothing factor $\alpha = \frac{2}{7 + 1} = 0.25$:
- First entry: $\text{trend}_0 = \text{weight}_0$
- Subsequent entries: $\text{trend}_i = \text{round}_2\left(0.25 \cdot \text{weight}_i + 0.75 \cdot \text{trend}_{i-1}\right)$

### 4. Olympic Barbell Plate Breakdown
Given `targetWeightKg` and `barWeightKg` (default `20 kg`):
- Per-side load: $\frac{\text{targetWeightKg} - \text{barWeightKg}}{2}$
- Greedily allocates standard metric plates in descending order: `[25, 20, 15, 10, 5, 2.5, 1.25]` kg.

### 5. Daily Execution Score (`0–100`)
Computed live across four weighted pillars:
- **Execution (`35 pts`)**: $\frac{\text{todayTasksDone} + \text{habitsDone}}{\text{todayTasksTotal} + \text{habitsTotal}} \times 35$
- **Training (`30 pts`)**: `30` if a workout session is completed today or today is marked as an active recovery/rest day; `15` if a workout session is currently active; `0` otherwise.
- **Nutrition (`25 pts`)**:
  - Protein adherence (`15 pts`): $\min\left(1, \frac{\text{proteinG}}{\text{proteinTargetG}}\right) \times 15$
  - Calorie proximity (`10 pts`, active once at least 1 meal is logged): $\max\left(0, 1 - \frac{|\text{calories} - \text{calorieTarget}|}{\text{calorieTarget}}\right) \times 10$
- **Hydration & Stack (`10 pts`)**:
  - `5 pts` for $\min\left(1, \frac{\text{waterMl}}{\text{waterTargetMl}}\right) \times 5$ + `5 pts` for supplement completion ratio (or all `10 pts` scaled on water if 0 active supplements exist).

---

## JSON Backup Schema (`src/db/backup.ts`)

Full backups exported from **Vault** use the following validated envelope:

```json
{
  "app": "cadence-health",
  "schemaVersion": 1,
  "exportedAt": "2026-12-05T09:30:00.000Z",
  "tables": {
    "profile": [],
    "exercises": [],
    "workoutTemplates": [],
    "workoutSessions": [],
    "tasks": [],
    "habits": [],
    "habitLogs": [],
    "nutritionLogs": [],
    "quickFoods": [],
    "dailyMetrics": [],
    "supplements": [],
    "supplementLogs": []
  }
}
```
