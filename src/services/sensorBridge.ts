import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { Motion } from '@capacitor/motion';
import type { RoutePoint } from '../db/types';
import { triggerHaptic } from './nativeBridge';

const EARTH_RADIUS_M = 6371000;

export function haversineMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Projects GPS coordinates into a responsive SVG polyline string with cosine latitude correction.
 */
export function projectRouteToSvg(
  route: RoutePoint[],
  width = 320,
  height = 170,
  pad = 16
): { pointsAttr: string; coords: { x: number; y: number }[] } {
  if (route.length === 0) return { pointsAttr: '', coords: [] };
  if (route.length === 1) {
    const cx = width / 2;
    const cy = height / 2;
    return { pointsAttr: `${cx},${cy}`, coords: [{ x: cx, y: cy }] };
  }

  const meanLatRad =
    (route.reduce((sum, pt) => sum + pt.lat, 0) / route.length) * (Math.PI / 180);
  const cosLat = Math.max(0.2, Math.cos(meanLatRad));

  const projected = route.map((pt) => ({
    rawX: pt.lng * cosLat,
    rawY: -pt.lat, // North is up in SVG
  }));

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const p of projected) {
    if (p.rawX < minX) minX = p.rawX;
    if (p.rawX > maxX) maxX = p.rawX;
    if (p.rawY < minY) minY = p.rawY;
    if (p.rawY > maxY) maxY = p.rawY;
  }

  const spanX = Math.max(1e-7, maxX - minX);
  const spanY = Math.max(1e-7, maxY - minY);
  const drawW = width - pad * 2;
  const drawH = height - pad * 2;
  const scale = Math.min(drawW / spanX, drawH / spanY);
  const offsetX = pad + (drawW - spanX * scale) / 2;
  const offsetY = pad + (drawH - spanY * scale) / 2;

  const coords = projected.map((p) => ({
    x: Math.round((offsetX + (p.rawX - minX) * scale) * 10) / 10,
    y: Math.round((offsetY + (p.rawY - minY) * scale) * 10) / 10,
  }));

  const pointsAttr = coords.map((c) => `${c.x},${c.y}`).join(' ');
  return { pointsAttr, coords };
}

/**
 * Filters GPS noise: ignores poor accuracy (>25m), stationary jitter (<1.8m),
 * and unrealistic teleport spikes (>10.5 m/s).
 */
export function shouldAcceptGpsPoint(prev: RoutePoint | undefined, next: RoutePoint): {
  accept: boolean;
  segmentMeters: number;
} {
  if (next.accuracyM !== undefined && next.accuracyM > 25) {
    return { accept: false, segmentMeters: 0 };
  }
  if (!prev) {
    return { accept: true, segmentMeters: 0 };
  }
  const distM = haversineMeters(prev, next);
  const dtSec = Math.max(0.5, (next.ts - prev.ts) / 1000);
  if (distM < 1.8) {
    return { accept: false, segmentMeters: 0 };
  }
  if (distM / dtSec > 10.5) {
    return { accept: false, segmentMeters: 0 };
  }
  return { accept: true, segmentMeters: distM };
}

export function calculateRollingPaceSecPerKm(route: RoutePoint[], windowMs = 30000): number | null {
  if (route.length < 2) return null;
  const latest = route[route.length - 1];
  let startIdx = route.length - 1;
  let distM = 0;

  while (startIdx > 0) {
    const prevPt = route[startIdx - 1];
    distM += haversineMeters(prevPt, route[startIdx]);
    startIdx -= 1;
    if (latest.ts - prevPt.ts >= windowMs && distM >= 50) {
      break;
    }
  }

  const dtSec = (latest.ts - route[startIdx].ts) / 1000;
  if (distM < 25 || dtSec < 3) return null;
  const secPerKm = dtSec / (distM / 1000);
  if (secPerKm < 120 || secPerKm > 1500) return null;
  return Math.round(secPerKm);
}

export function formatPace(secPerKm: number | null): string {
  if (!secPerKm || !Number.isFinite(secPerKm)) return '--:--';
  const mins = Math.floor(secPerKm / 60);
  const secs = Math.round(secPerKm % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function estimateRunCalories(weightKg: number, distanceKm: number): number {
  return Math.max(0, Math.round(1.036 * Math.max(40, weightKg) * Math.max(0, distanceKm)));
}

export async function startGpsWatch(
  onPoint: (point: RoutePoint) => void,
  onError: (msg: string) => void
): Promise<() => Promise<void>> {
  if (Capacitor.isNativePlatform()) {
    try {
      const perms = await Geolocation.checkPermissions();
      if (perms.location !== 'granted' && perms.coarseLocation !== 'granted') {
        const req = await Geolocation.requestPermissions();
        if (req.location !== 'granted' && req.coarseLocation !== 'granted') {
          onError('Location permission denied. Enable GPS in Android settings.');
          return async () => {};
        }
      }
      const watchId = await Geolocation.watchPosition(
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
        (pos, err) => {
          if (err) {
            onError(err.message || 'GPS signal lost.');
            return;
          }
          if (!pos) return;
          onPoint({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            ts: pos.timestamp || Date.now(),
            accuracyM: pos.coords.accuracy,
          });
        }
      );
      return async () => {
        await Geolocation.clearWatch({ id: watchId });
      };
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to start GPS.');
      return async () => {};
    }
  }

  if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        onPoint({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          ts: pos.timestamp || Date.now(),
          accuracyM: pos.coords.accuracy,
        });
      },
      (err) => {
        onError(err.message || 'Browser GPS unavailable. Use Simulate run indoors.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
    return async () => {
      navigator.geolocation.clearWatch(id);
    };
  }

  onError('Geolocation unavailable in this environment.');
  return async () => {};
}

let wakeLockSentinel: { release: () => Promise<void> } | null = null;

export async function acquireScreenWakeLock(): Promise<void> {
  try {
    const nav = navigator as unknown as {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    if (nav.wakeLock) {
      wakeLockSentinel = await nav.wakeLock.request('screen');
    }
  } catch {
    // WakeLock optional on older WebViews
  }
}

export async function releaseScreenWakeLock(): Promise<void> {
  try {
    if (wakeLockSentinel) {
      await wakeLockSentinel.release();
      wakeLockSentinel = null;
    }
  } catch {
    wakeLockSentinel = null;
  }
}

/**
 * Accelerometer step & running cadence detector with high-pass gravity separation
 * and 260ms refractory lock.
 */
export async function startCadenceMonitor(
  onUpdate: (stats: { steps: number; cadenceSpm: number }) => void
): Promise<() => Promise<void>> {
  let gx = 0;
  let gy = 0;
  let gz = 9.81;
  let steps = 0;
  let lastStepMs = 0;
  let wasAbove = false;
  const stepTimestamps: number[] = [];

  const processAccel = (ax: number, ay: number, az: number) => {
    const alpha = 0.2;
    gx = (1 - alpha) * gx + alpha * ax;
    gy = (1 - alpha) * gy + alpha * ay;
    gz = (1 - alpha) * gz + alpha * az;

    const lx = ax - gx;
    const ly = ay - gy;
    const lz = az - gz;
    const mag = Math.sqrt(lx * lx + ly * ly + lz * lz);

    const now = Date.now();
    if (!wasAbove && mag > 2.2 && now - lastStepMs >= 260) {
      wasAbove = true;
      lastStepMs = now;
      steps += 1;
      stepTimestamps.push(now);
      while (stepTimestamps.length > 0 && now - stepTimestamps[0] > 10000) {
        stepTimestamps.shift();
      }
      const cadenceSpm = stepTimestamps.length >= 2 ? stepTimestamps.length * 6 : 0;
      onUpdate({ steps, cadenceSpm });
    } else if (mag < 1.1) {
      wasAbove = false;
    }
  };

  if (Capacitor.isNativePlatform()) {
    let handle: PluginListenerHandle | null = null;
    try {
      handle = await Motion.addListener('accel', (event) => {
        const a = event.accelerationIncludingGravity;
        if (a) processAccel(a.x, a.y, a.z);
      });
    } catch {
      return async () => {};
    }
    return async () => {
      await handle?.remove();
    };
  }

  const handler = (e: DeviceMotionEvent) => {
    const a = e.accelerationIncludingGravity;
    if (a && a.x !== null && a.y !== null && a.z !== null) {
      processAccel(a.x, a.y, a.z);
    }
  };
  if (typeof window !== 'undefined' && 'DeviceMotionEvent' in window) {
    window.addEventListener('devicemotion', handler);
    return async () => {
      window.removeEventListener('devicemotion', handler);
    };
  }

  return async () => {};
}

/**
 * Opt-in Shake-to-Start-Rest-Timer listener requiring two >16 m/s^2 peaks within 600ms.
 */
export async function startShakeListener(onShake: () => void): Promise<() => Promise<void>> {
  let firstPeakMs = 0;
  let lastTriggerMs = 0;

  const checkMag = (ax: number, ay: number, az: number) => {
    const mag = Math.sqrt(ax * ax + ay * ay + az * az);
    const now = Date.now();
    if (now - lastTriggerMs < 3000) return;
    if (mag > 16) {
      if (firstPeakMs > 0 && now - firstPeakMs <= 600 && now - firstPeakMs >= 120) {
        firstPeakMs = 0;
        lastTriggerMs = now;
        void triggerHaptic('medium');
        onShake();
      } else {
        firstPeakMs = now;
      }
    }
  };

  if (Capacitor.isNativePlatform()) {
    let handle: PluginListenerHandle | null = null;
    try {
      handle = await Motion.addListener('accel', (event) => {
        const a = event.acceleration;
        if (a) checkMag(a.x, a.y, a.z);
      });
    } catch {
      return async () => {};
    }
    return async () => {
      await handle?.remove();
    };
  }

  const handler = (e: DeviceMotionEvent) => {
    const a = e.acceleration;
    if (a && a.x !== null && a.y !== null && a.z !== null) {
      checkMag(a.x, a.y, a.z);
    }
  };
  if (typeof window !== 'undefined' && 'DeviceMotionEvent' in window) {
    window.addEventListener('devicemotion', handler);
    return async () => {
      window.removeEventListener('devicemotion', handler);
    };
  }
  return async () => {};
}

/**
 * Smooth park loop simulator for desktop / indoor GPS conditioning testing.
 */
export function buildSimulatedRunPoint(stepIndex: number, ts: number): RoutePoint {
  const angle = (stepIndex * 6 * Math.PI) / 180;
  const centerLat = 26.453;
  const centerLng = 80.334;
  const rLat = 0.0022;
  const rLng = 0.0026;
  return {
    lat: centerLat + rLat * Math.sin(angle),
    lng: centerLng + rLng * Math.cos(angle),
    ts,
    accuracyM: 5,
  };
}
