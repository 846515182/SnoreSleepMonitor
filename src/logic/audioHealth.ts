export interface NativeCaptureStatus {
  stalled?: boolean;
  isRecording?: boolean;
  lastAudioAt?: number;
}

/**
 * A capture is healthy only when the native recorder is running and a recent
 * AudioRecord read has succeeded. The clock is injected so this is deterministic
 * in tests and resilient to wall-clock use in the app.
 */
export function isNativeCaptureHealthy(
  status: NativeCaptureStatus | null | undefined,
  now: number,
  maxSilenceMs = 60_000
): boolean {
  if (!status || status.stalled === true || status.isRecording !== true) return false;
  const lastAudioAt = status.lastAudioAt;
  if (typeof lastAudioAt !== 'number' || !Number.isFinite(lastAudioAt) || lastAudioAt <= 0) {
    return false;
  }
  const age = now - lastAudioAt;
  return age >= 0 && age <= maxSilenceMs;
}
