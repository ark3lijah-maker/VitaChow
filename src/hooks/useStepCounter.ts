import { useCallback, useEffect, useRef, useState } from 'react';

export type StepSensitivity = 'gentle' | 'balanced' | 'active';
export type StepPaceLabel = 'Idle' | 'Strolling' | 'Walking' | 'Brisk Walk' | 'Running';

export interface StepSensorState {
  supported: boolean;
  tracking: boolean;
  permissionState: 'prompt' | 'granted' | 'denied' | 'unsupported';
  awaitingTap: boolean;
  cadenceSpm: number;
  paceLabel: StepPaceLabel;
  sessionSteps: number;
  sessionStartedAt: number | null;
  lastStepTimestamp: number | null;
  sensitivity: StepSensitivity;
  wakeLockSupported: boolean;
  wakeLockActive: boolean;
}

const SENSITIVITY_STORAGE_KEY = 'vitachow_step_sensitivity';
const WAKE_LOCK_PREF_KEY = 'vitachow_step_wakelock';

const SENSITIVITY_THRESHOLDS: Record<
  StepSensitivity,
  {
    peak: number;
    valley: number;
    minSwing: number;
    minIntervalMs: number;
    maxIntervalMs: number;
    minVerticalRatio: number;
    maxRotationDegPerSec: number;
    confirmSteps: number;
  }
> = {
  // For loose pockets / gentle walking, still guarded against fidgets
  gentle: {
    peak: 1.05,
    valley: -0.5,
    minSwing: 1.65,
    minIntervalMs: 300,
    maxIntervalMs: 1150,
    minVerticalRatio: 0.48,
    maxRotationDegPerSec: 320,
    confirmSteps: 5,
  },
  // Everyday walking with strong rejection of hand gestures, typing, and fidgeting
  balanced: {
    peak: 1.45,
    valley: -0.7,
    minSwing: 2.25,
    minIntervalMs: 315,
    maxIntervalMs: 1100,
    minVerticalRatio: 0.55,
    maxRotationDegPerSec: 230,
    confirmSteps: 6,
  },
  // Strict walking / jogging filter — ignores almost all non-walking handling
  active: {
    peak: 1.9,
    valley: -0.9,
    minSwing: 2.9,
    minIntervalMs: 280,
    maxIntervalMs: 1050,
    minVerticalRatio: 0.6,
    maxRotationDegPerSec: 185,
    confirmSteps: 7,
  },
};

function loadSavedSensitivity(): StepSensitivity {
  try {
    const val = localStorage.getItem(SENSITIVITY_STORAGE_KEY);
    if (val === 'gentle' || val === 'balanced' || val === 'active') return val;
  } catch {
    // ignore storage access issues
  }
  return 'balanced';
}

function loadSavedWakeLockPref(): boolean {
  try {
    return localStorage.getItem(WAKE_LOCK_PREF_KEY) === 'true';
  } catch {
    return false;
  }
}

function classifyPace(spm: number): StepPaceLabel {
  if (spm <= 0) return 'Idle';
  if (spm < 75) return 'Strolling';
  if (spm < 105) return 'Walking';
  if (spm < 135) return 'Brisk Walk';
  return 'Running';
}

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
}

/**
 * Anti-fidget, dt-compensated pedometer:
 * 1. Vertical Gravity Projection: rejects horizontal hand waving/swiping/desk reaches.
 * 2. Gyroscope Rotation Guard: rejects phone flipping, twisting, and restless hand handling.
 * 3. Full-Cycle Peak-then-Valley Gate: requires real heel-strike bounce followed by rebound dip.
 * 4. Rhythm & Amplitude Consistency Buffer (5-7 consecutive rhythmic steps): ignores
 *    isolated pickups, tapping, typing, or irregular fidgeting, flushing buffered steps
 *    once true walking gait is confirmed.
 */
export function useStepCounter(onStepDetected: (delta: number) => void) {
  const wakeLockSupported =
    typeof navigator !== 'undefined' && 'wakeLock' in navigator;

  const [sensor, setSensor] = useState<StepSensorState>(() => ({
    supported: typeof window !== 'undefined' && 'DeviceMotionEvent' in window,
    tracking: false,
    permissionState:
      typeof window !== 'undefined' && 'DeviceMotionEvent' in window ? 'prompt' : 'unsupported',
    awaitingTap: false,
    cadenceSpm: 0,
    paceLabel: 'Idle',
    sessionSteps: 0,
    sessionStartedAt: null,
    lastStepTimestamp: null,
    sensitivity: typeof window !== 'undefined' ? loadSavedSensitivity() : 'balanced',
    wakeLockSupported,
    wakeLockActive: false,
  }));

  const onStepRef = useRef(onStepDetected);
  onStepRef.current = onStepDetected;
  const trackingRef = useRef(false);
  const sensitivityRef = useRef<StepSensitivity>(sensor.sensitivity);
  sensitivityRef.current = sensor.sensitivity;

  const wakeLockDesiredRef = useRef<boolean>(
    typeof window !== 'undefined' ? loadSavedWakeLockPref() : false
  );
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);

  const stateRef = useRef({
    gravityX: 0,
    gravityY: 0,
    gravityZ: 9.81,
    hasGravityInit: false,
    filteredSignal: 0,
    prevFiltered: 0,
    lastSampleMs: 0,
    rising: false,
    peakSignal: 0,
    peakRotationDeg: 0,
    waitingForValley: false,
    lastPeakMs: 0,
    // Rhythmic gait confirmation state
    gaitLocked: false,
    candidateTimes: [] as number[],
    candidatePeaks: [] as number[],
    // Sliding amplitude window (~1.0s)
    recentSamples: [] as Array<{ t: number; v: number }>,
    // Rolling step timestamps for cadence (12s window)
    recentStepTimes: [] as number[],
  });

  const releaseWakeLock = useCallback(async () => {
    const current = wakeLockRef.current;
    wakeLockRef.current = null;
    if (current && !current.released) {
      try {
        await current.release();
      } catch {
        // ignore
      }
    }
    setSensor((p) => (p.wakeLockActive ? { ...p, wakeLockActive: false } : p));
  }, []);

  const acquireWakeLock = useCallback(async () => {
    if (!wakeLockSupported || !trackingRef.current || !wakeLockDesiredRef.current) return;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    if (wakeLockRef.current && !wakeLockRef.current.released) return;

    try {
      const nav = navigator as unknown as {
        wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
      };
      const sentinel = await nav.wakeLock?.request('screen');
      if (sentinel) {
        wakeLockRef.current = sentinel;
        setSensor((p) => ({ ...p, wakeLockActive: true }));
        sentinel.addEventListener?.('release', () => {
          wakeLockRef.current = null;
          setSensor((p) => ({ ...p, wakeLockActive: false }));
        });
      }
    } catch {
      setSensor((p) => ({ ...p, wakeLockActive: false }));
    }
  }, [wakeLockSupported]);

  const emitConfirmedSteps = useCallback((count: number, nowPerf: number) => {
    if (count <= 0) return;
    const st = stateRef.current;
    for (let i = 0; i < count; i++) {
      st.recentStepTimes.push(nowPerf);
    }
    st.recentStepTimes = st.recentStepTimes.filter((t) => nowPerf - t < 12000);

    let cadence = 0;
    if (st.recentStepTimes.length >= 2) {
      const spanSec = Math.max(2, (nowPerf - st.recentStepTimes[0]) / 1000);
      cadence = Math.min(220, Math.round(((st.recentStepTimes.length - 1) / spanSec) * 60));
      if (st.recentStepTimes.length >= 4 && spanSec < 8) {
        cadence = Math.min(
          220,
          Math.round((st.recentStepTimes.length / Math.max(spanSec, 1.5)) * 60)
        );
      }
    }

    onStepRef.current(count);
    setSensor((prev) => ({
      ...prev,
      sessionSteps: prev.sessionSteps + count,
      cadenceSpm: cadence,
      paceLabel: classifyPace(cadence),
      lastStepTimestamp: Date.now(),
    }));
  }, []);

  const handleMotion = useCallback(
    (event: DeviceMotionEvent) => {
      const st = stateRef.current;
      const cfg = SENSITIVITY_THRESHOLDS[sensitivityRef.current];
      const now = performance.now();
      const dt =
        st.lastSampleMs > 0
          ? Math.min(0.15, Math.max(0.005, (now - st.lastSampleMs) / 1000))
          : 0.02;
      st.lastSampleMs = now;

      // Track angular velocity (deg/s) to reject wrist flipping / hand fidgeting
      const rot = event.rotationRate;
      const rotMag = rot
        ? Math.sqrt((rot.alpha ?? 0) ** 2 + (rot.beta ?? 0) ** 2 + (rot.gamma ?? 0) ** 2)
        : 0;
      if (rotMag > st.peakRotationDeg) {
        st.peakRotationDeg = rotMag;
      } else {
        st.peakRotationDeg = st.peakRotationDeg * 0.85 + rotMag * 0.15;
      }

      let verticalProj = 0;
      let totalMag = 0;
      const lin = event.acceleration;
      const inc = event.accelerationIncludingGravity;

      const hasLinear =
        lin &&
        lin.x !== null &&
        lin.y !== null &&
        lin.z !== null &&
        (Math.abs(lin.x ?? 0) > 0.001 ||
          Math.abs(lin.y ?? 0) > 0.001 ||
          Math.abs(lin.z ?? 0) > 0.001);

      if (hasLinear && lin) {
        const lx = lin.x ?? 0;
        const ly = lin.y ?? 0;
        const lz = lin.z ?? 0;
        totalMag = Math.sqrt(lx * lx + ly * ly + lz * lz);

        if (inc && inc.x !== null && inc.y !== null && inc.z !== null) {
          const gAlpha = dt / (0.45 + dt);
          if (!st.hasGravityInit) {
            st.gravityX = inc.x ?? 0;
            st.gravityY = inc.y ?? 0;
            st.gravityZ = inc.z ?? 9.81;
            st.hasGravityInit = true;
          } else {
            st.gravityX += gAlpha * ((inc.x ?? 0) - st.gravityX);
            st.gravityY += gAlpha * ((inc.y ?? 0) - st.gravityY);
            st.gravityZ += gAlpha * ((inc.z ?? 9.81) - st.gravityZ);
          }
          const gNorm = Math.max(
            0.1,
            Math.sqrt(st.gravityX ** 2 + st.gravityY ** 2 + st.gravityZ ** 2)
          );
          verticalProj = (lx * st.gravityX + ly * st.gravityY + lz * st.gravityZ) / gNorm;
        } else {
          verticalProj = totalMag;
        }
      } else if (inc) {
        const ax = inc.x ?? 0;
        const ay = inc.y ?? 0;
        const az = inc.z ?? 0;
        const gAlpha = dt / (0.4 + dt);
        if (!st.hasGravityInit) {
          st.gravityX = ax;
          st.gravityY = ay;
          st.gravityZ = az;
          st.hasGravityInit = true;
        } else {
          st.gravityX += gAlpha * (ax - st.gravityX);
          st.gravityY += gAlpha * (ay - st.gravityY);
          st.gravityZ += gAlpha * (az - st.gravityZ);
        }
        const dx = ax - st.gravityX;
        const dy = ay - st.gravityY;
        const dz = az - st.gravityZ;
        totalMag = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const gNorm = Math.max(
          0.1,
          Math.sqrt(st.gravityX ** 2 + st.gravityY ** 2 + st.gravityZ ** 2)
        );
        verticalProj = (dx * st.gravityX + dy * st.gravityY + dz * st.gravityZ) / gNorm;
      } else {
        return;
      }

      // Strictly use vertical projection along gravity when dominant; attenuate horizontal hand motion
      const isVerticalDominant =
        totalMag < 0.3 || Math.abs(verticalProj) >= totalMag * cfg.minVerticalRatio;
      const gatedSignal = isVerticalDominant ? verticalProj : verticalProj * 0.25;

      // Smooth high-frequency jitter (~65ms time constant)
      const smoothAlpha = dt / (0.065 + dt);
      st.filteredSignal = st.filteredSignal + smoothAlpha * (gatedSignal - st.filteredSignal);

      // Reset valley gate once vertical bounce rebounds down past threshold
      if (st.waitingForValley && st.filteredSignal <= cfg.valley) {
        st.waitingForValley = false;
      }

      // Update sliding window for peak-to-valley validation (last 1000ms)
      st.recentSamples.push({ t: now, v: st.filteredSignal });
      while (st.recentSamples.length > 0 && now - st.recentSamples[0].t > 1000) {
        st.recentSamples.shift();
      }

      // Expire gait lock or unconfirmed candidates after inactivity
      if (st.gaitLocked && st.lastPeakMs > 0 && now - st.lastPeakMs > 1550) {
        st.gaitLocked = false;
        st.candidateTimes = [];
        st.candidatePeaks = [];
      }
      if (
        !st.gaitLocked &&
        st.candidateTimes.length > 0 &&
        now - st.candidateTimes[st.candidateTimes.length - 1] > cfg.maxIntervalMs
      ) {
        st.candidateTimes = [];
        st.candidatePeaks = [];
      }

      // Peak detection on smoothed vertical signal
      if (st.filteredSignal > st.prevFiltered) {
        st.rising = true;
        st.peakSignal = st.filteredSignal;
      } else if (st.rising) {
        st.rising = false;
        const peakVal = Math.max(st.peakSignal, st.prevFiltered);
        const elapsedSinceStep = now - st.lastPeakMs;

        if (
          !st.waitingForValley &&
          peakVal >= cfg.peak &&
          peakVal < 26 &&
          elapsedSinceStep >= cfg.minIntervalMs
        ) {
          // Reject sharp wrist-twist / phone-flip fidgeting
          if (st.peakRotationDeg > cfg.maxRotationDegPerSec) {
            st.prevFiltered = st.filteredSignal;
            return;
          }

          let minVal = peakVal;
          let maxVal = peakVal;
          for (const s of st.recentSamples) {
            if (s.v < minVal) minVal = s.v;
            if (s.v > maxVal) maxVal = s.v;
          }
          const swing = maxVal - minVal;

          if (swing >= cfg.minSwing) {
            st.lastPeakMs = now;
            st.waitingForValley = true;

            if (st.gaitLocked) {
              emitConfirmedSteps(1, now);
            } else {
              // Validate rhythmic periodicity & consistent bounce against buffered candidates
              const n = st.candidateTimes.length;
              if (n > 0) {
                const interval = now - st.candidateTimes[n - 1];
                if (interval < cfg.minIntervalMs || interval > cfg.maxIntervalMs) {
                  // Restart buffer from this candidate
                  st.candidateTimes = [now];
                  st.candidatePeaks = [peakVal];
                  st.prevFiltered = st.filteredSignal;
                  return;
                }

                if (n >= 2) {
                  let intervalSum = 0;
                  for (let i = 1; i < n; i++) {
                    intervalSum += st.candidateTimes[i] - st.candidateTimes[i - 1];
                  }
                  const avgInterval = intervalSum / (n - 1);
                  const jitterRatio = Math.abs(interval - avgInterval) / Math.max(1, avgInterval);

                  const avgPeak =
                    st.candidatePeaks.reduce((a, b) => a + b, 0) / st.candidatePeaks.length;
                  const ampRatio = peakVal / Math.max(0.1, avgPeak);

                  // Erratic timing (>36% cadence jump) or erratic spike amplitude -> fidgeting, reset
                  if (jitterRatio > 0.36 || ampRatio < 0.42 || ampRatio > 2.4) {
                    st.candidateTimes = [now];
                    st.candidatePeaks = [peakVal];
                    st.prevFiltered = st.filteredSignal;
                    return;
                  }
                }
              }

              st.candidateTimes.push(now);
              st.candidatePeaks.push(peakVal);

              if (st.candidateTimes.length >= cfg.confirmSteps) {
                st.gaitLocked = true;
                const confirmedCount = st.candidateTimes.length;
                st.candidateTimes = [];
                st.candidatePeaks = [];
                emitConfirmedSteps(confirmedCount, now);
              }
            }
          }
        }
      }

      st.prevFiltered = st.filteredSignal;
    },
    [emitConfirmedSteps]
  );

  // Decay cadence to Idle if user stops walking for > 3 seconds
  useEffect(() => {
    if (!sensor.tracking) return;
    const timer = window.setInterval(() => {
      setSensor((prev) => {
        if (!prev.tracking || prev.cadenceSpm === 0 || !prev.lastStepTimestamp) return prev;
        if (Date.now() - prev.lastStepTimestamp > 3200) {
          return { ...prev, cadenceSpm: 0, paceLabel: 'Idle' };
        }
        return prev;
      });
    }, 1200);
    return () => window.clearInterval(timer);
  }, [sensor.tracking]);

  // Re-acquire Wake Lock when app returns to foreground while tracking
  useEffect(() => {
    if (!wakeLockSupported) return;
    const onVisibility = () => {
      if (
        document.visibilityState === 'visible' &&
        trackingRef.current &&
        wakeLockDesiredRef.current
      ) {
        void acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [acquireWakeLock, wakeLockSupported]);

  const setSensitivity = useCallback((mode: StepSensitivity) => {
    sensitivityRef.current = mode;
    try {
      localStorage.setItem(SENSITIVITY_STORAGE_KEY, mode);
    } catch {
      // ignore
    }
    setSensor((prev) => ({ ...prev, sensitivity: mode }));
  }, []);

  const toggleWakeLock = useCallback(async () => {
    if (!wakeLockSupported) return;
    const next = !wakeLockDesiredRef.current;
    wakeLockDesiredRef.current = next;
    try {
      localStorage.setItem(WAKE_LOCK_PREF_KEY, String(next));
    } catch {
      // ignore
    }
    if (next) {
      await acquireWakeLock();
    } else {
      await releaseWakeLock();
    }
  }, [acquireWakeLock, releaseWakeLock, wakeLockSupported]);

  const startTracking = useCallback(async () => {
    if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
      setSensor((p) => ({
        ...p,
        supported: false,
        permissionState: 'unsupported',
        awaitingTap: false,
      }));
      return false;
    }

    if (trackingRef.current) {
      return true;
    }

    const dm = DeviceMotionEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };

    if (typeof dm.requestPermission === 'function') {
      try {
        const res = await dm.requestPermission();
        if (res !== 'granted') {
          setSensor((p) => ({
            ...p,
            permissionState: 'denied',
            tracking: false,
            awaitingTap: false,
          }));
          return false;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        const name = err instanceof Error ? err.name : '';
        const isGestureRequired =
          name === 'NotAllowedError' || /gesture|interaction|permission/i.test(msg);
        setSensor((p) => ({
          ...p,
          permissionState: isGestureRequired ? 'prompt' : 'denied',
          tracking: false,
          awaitingTap: isGestureRequired,
        }));
        return false;
      }
    }

    // Reset filter state cleanly for new session
    stateRef.current = {
      gravityX: 0,
      gravityY: 0,
      gravityZ: 9.81,
      hasGravityInit: false,
      filteredSignal: 0,
      prevFiltered: 0,
      lastSampleMs: 0,
      rising: false,
      peakSignal: 0,
      peakRotationDeg: 0,
      waitingForValley: false,
      lastPeakMs: 0,
      gaitLocked: false,
      candidateTimes: [],
      candidatePeaks: [],
      recentSamples: [],
      recentStepTimes: [],
    };

    window.removeEventListener('devicemotion', handleMotion);
    window.addEventListener('devicemotion', handleMotion);
    trackingRef.current = true;
    setSensor((p) => ({
      ...p,
      permissionState: 'granted',
      tracking: true,
      awaitingTap: false,
      cadenceSpm: 0,
      paceLabel: 'Idle',
      sessionSteps: 0,
      sessionStartedAt: Date.now(),
    }));
    if (wakeLockDesiredRef.current) {
      void acquireWakeLock();
    }
    return true;
  }, [acquireWakeLock, handleMotion]);

  const stopTracking = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('devicemotion', handleMotion);
    }
    trackingRef.current = false;
    void releaseWakeLock();
    setSensor((p) => ({
      ...p,
      tracking: false,
      awaitingTap: false,
      cadenceSpm: 0,
      paceLabel: 'Idle',
    }));
  }, [handleMotion, releaseWakeLock]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('devicemotion', handleMotion);
      }
      trackingRef.current = false;
      void releaseWakeLock();
    };
  }, [handleMotion, releaseWakeLock]);

  return {
    sensor,
    startTracking,
    stopTracking,
    setSensitivity,
    toggleWakeLock,
  };
}
