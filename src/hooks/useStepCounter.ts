import { useCallback, useEffect, useRef, useState } from 'react';

export interface StepSensorState {
  supported: boolean;
  tracking: boolean;
  permissionState: 'prompt' | 'granted' | 'denied' | 'unsupported';
  cadenceSpm: number;
  lastStepTimestamp: number | null;
}

/**
 * Real DeviceMotion accelerometer step counter using high-pass magnitude peak detection.
 * Works natively on mobile/tablet browsers with motion sensors, with iOS permission support.
 */
export function useStepCounter(onStepDetected: (delta: number) => void) {
  const [sensor, setSensor] = useState<StepSensorState>(() => ({
    supported: typeof window !== 'undefined' && 'DeviceMotionEvent' in window,
    tracking: false,
    permissionState:
      typeof window !== 'undefined' && 'DeviceMotionEvent' in window ? 'prompt' : 'unsupported',
    cadenceSpm: 0,
    lastStepTimestamp: null,
  }));

  const onStepRef = useRef(onStepDetected);
  onStepRef.current = onStepDetected;

  const stateRef = useRef({
    gravity: 9.81,
    lastPeakTime: 0,
    prevDelta: 0,
    rising: false,
    recentStepTimes: [] as number[],
  });

  const handleMotion = useCallback((event: DeviceMotionEvent) => {
    const acc = event.accelerationIncludingGravity || event.acceleration;
    if (!acc) return;
    const x = acc.x ?? 0;
    const y = acc.y ?? 0;
    const z = acc.z ?? 0;
    const magnitude = Math.sqrt(x * x + y * y + z * z);

    // Low-pass filter to isolate gravity, then high-pass residual acceleration
    const st = stateRef.current;
    st.gravity = 0.9 * st.gravity + 0.1 * magnitude;
    const delta = magnitude - st.gravity;

    const now = performance.now();
    const minStepIntervalMs = 280; // max ~214 steps/min
    const stepThreshold = 1.65; // m/s^2 peak threshold

    if (delta > st.prevDelta) {
      st.rising = true;
    } else if (st.rising && st.prevDelta > stepThreshold && now - st.lastPeakTime > minStepIntervalMs) {
      st.rising = false;
      st.lastPeakTime = now;
      st.recentStepTimes.push(now);
      // Keep last 10 seconds for live cadence
      st.recentStepTimes = st.recentStepTimes.filter((t) => now - t < 10000);
      const cadence =
        st.recentStepTimes.length >= 2
          ? Math.round((st.recentStepTimes.length / 10) * 60)
          : 0;

      onStepRef.current(1);
      setSensor((prev) => ({
        ...prev,
        cadenceSpm: cadence,
        lastStepTimestamp: Date.now(),
      }));
    } else {
      st.rising = false;
    }

    st.prevDelta = delta;
  }, []);

  const startTracking = useCallback(async () => {
    if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
      setSensor((p) => ({ ...p, supported: false, permissionState: 'unsupported' }));
      return false;
    }

    const dm = DeviceMotionEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };

    if (typeof dm.requestPermission === 'function') {
      try {
        const res = await dm.requestPermission();
        if (res !== 'granted') {
          setSensor((p) => ({ ...p, permissionState: 'denied', tracking: false }));
          return false;
        }
      } catch {
        setSensor((p) => ({ ...p, permissionState: 'denied', tracking: false }));
        return false;
      }
    }

    window.addEventListener('devicemotion', handleMotion);
    setSensor((p) => ({ ...p, permissionState: 'granted', tracking: true }));
    return true;
  }, [handleMotion]);

  const stopTracking = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('devicemotion', handleMotion);
    }
    setSensor((p) => ({ ...p, tracking: false, cadenceSpm: 0 }));
  }, [handleMotion]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('devicemotion', handleMotion);
      }
    };
  }, [handleMotion]);

  return { sensor, startTracking, stopTracking };
}
