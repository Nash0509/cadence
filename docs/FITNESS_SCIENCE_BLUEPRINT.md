# Cadence SaaS Fitness & Sports Science Blueprint

This document summarizes the CSCS sports science architecture and competitive positioning powering Cadence Pro across strength training, body composition coaching, recovery readiness, and Android mobile sensors.

---

## 1. Competitive Gap Analysis (2025/2026 Market Teardown)

| Competitor | Market Price | Core Blind Spots | Cadence Pro Solution |
| :--- | :--- | :--- | :--- |
| **Hevy / Strong** | $24–$75/yr | Passive spreadsheets with no progressive overload coaching, no RPE/readiness modulation, no warm-up ramp generator, and no nutrition link (Hevy also omits Strong's session `%` volume delta). | Auto-regulated Double Progression targets (`+2.5 kg` / `+1 rep` / `Hold`), 1-tap PAP warm-up ramps, live `% vol` & `% e1RM` session deltas, and unified Fuel + Recovery telemetry. |
| **Fitbod** | $80/yr | Randomized workouts disrupt structured compound progression; erratic starting weights. | Preserves exact user-defined split templates (`WorkoutTemplate`) while calculating intelligent next-session loads from real history and readiness. |
| **RP Hypertrophy** | ~$300/yr | Steep subscription; soreness-driven set additions frequently spiral lifters into 8+ sets/exercise "junk volume" traps; ignores nutrition/TDEE. | Hard anti-junk-volume cap (`<= 5` working sets/exercise), fractional MEV/MAV/MRV tracking with cut-phase MRV reduction (`-15%`), and readiness-capped deloads. |
| **MacroFactor** | $72/yr | Best-in-class Adaptive TDEE, but siloed from structured lifting and outdoor conditioning load. | Closed-loop 14-day EMA-vs-intake Adaptive TDEE directly inside the same platform driving gym readiness and recovery landmarks. |
| **Strava / Bevel / Whoop** | $80–$360/yr | Expensive hardware/subscription silos; runs and sleep scores don't directly modulate your next barbell working weight. | Offline GPS route SVG + accelerometer cadence + composite Sleep/Readiness score modulating axial barbell targets in real time. |

---

## 2. The 5 Sports Science Engines (`src/lib/coachingEngine.ts`)

1. **Goal-Driven Physiology & Adaptive TDEE Coach (`calculateAdaptiveTdee`)**
   - Uses Mifflin-St Jeor prior + trailing 14-day adherent intake days (`calories >= max(800, 0.45 * target)`, excluding partial today logs) vs. 7-day EMA bodyweight trend (`7700 kcal/kg` energy density).
   - Smooths updates via Bayesian/EMA damping ($\lambda \in [0.28, 0.40]$) and caps weekly calorie shifts to $\pm 150\text{ kcal}$ above safe BMR floors.
   - Tracks 4 daily protein boluses ($\ge 25\text{g}$/meal) inside **Fuel** to support muscle protein synthesis.

2. **Auto-Regulated Progressive Overload (`calculateExerciseProgression`)**
   - Parses rep ranges (e.g., `"6-8"`), evaluates completed working sets (`setType !== 'warmup'`), RPE, 3-session stall detection, muscle MRV zone, and composite Readiness (`0–100`).
   - Prescribes load increases (`+2.5 kg` / `+1.25 kg` / `+5 kg`), rep progression (`+1 rep`), high-RPE consolidation (`Hold`), low-readiness autoregulated axial trim (`-5%`), or fatigue deload (`-10%` & `-1` set).

3. **Smart PAP Warm-Up Ramp Generator (`generateWarmupRamp`)**
   - Generates deduplicated progressive warm-ups (barbell compounds: empty bar × 10 → 50% × 6 → 70% × 3 → 85% × 1 rounded to `2.5 kg`).
   - Tagged `setType: 'warmup'` (`W1`, `W2`...) and excluded from working tonnage, PR detection, and MEV/MAV/MRV set counts.

4. **Weekly Muscle Volume Landmarks & Recovery (`calculateMuscleVolumeAndRecovery`)**
   - Attributes `+1.0` direct set to primary muscle and `+0.5` synergist set to secondary movers across **Chest, Back, Legs, Shoulders, Arms, and Core**.
   - Scales MEV/MAV/MRV by experience (`0.75 / 1.0 / 1.15`) and applies a Cut-phase recovery cap (`0.85 × MRV`), paired with exponential neuromuscular recovery % (`1 - exp(-3 * hoursSince / T_req)`).

5. **Session-over-Session % Volume & e1RM Delta (`calculateSessionDelta`)**
   - Matches prior sessions by `templateId` or $\ge 50\%$ exercise overlap and reports both working-set `% Volume Delta` and composite shared-exercise `% e1RM Strength Delta`.

---

## 3. Android Phone Sensors (`src/services/sensorBridge.ts` & `src/lib/tempoAudio.ts`)

- **GPS Outdoor Run & Conditioning (`@capacitor/geolocation` + W3C Screen Wake Lock)**: Haversine distance with `accuracy <= 25 m`, stationary drift (`>= 1.8 m`), and teleport (`<= 10.5 m/s`) filtering, rolling 30s pace, km splits, ACSM calorie estimation (`1.036 * weightKg * km`), and offline SVG route polylines.
- **Accelerometer Cadence & Opt-In Shake-to-Rest (`@capacitor/motion`)**: High-pass gravity separation ($\alpha = 0.2$) with `260 ms` refractory peak detection for live steps/min (`spm`) and optional double-shake rest timer trigger.
- **Web Audio + Haptics Tempo Metronome (`3-1-1-0`, `4-0-1-0`, `2-2-1-0`, `2-0-1-0`)**: Drift-corrected eccentric-pause-concentric cues synchronized with Android Haptics.
- **Intentional Phase 1 Sensor Scope**: Camera-torch PPG heart rate and pocket-accelerometer barbell velocity (VBT) were deliberately excluded in Phase 1 due to Android WebView AGC/multi-camera inaccuracies; Phase 2 roadmap targets **Android Health Connect** for true wearable HR/HRV/Sleep ingestion.
