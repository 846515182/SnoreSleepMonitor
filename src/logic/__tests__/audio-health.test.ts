import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isNativeCaptureHealthy } from '../audioHealth';

test('native audio health accepts active capture with a recent successful read', () => {
  assert.equal(
    isNativeCaptureHealthy({ isRecording: true, stalled: false, lastAudioAt: 99_500 }, 100_000),
    true
  );
});

test('native audio health rejects a stopped/stalled recorder and missing heartbeat', () => {
  assert.equal(isNativeCaptureHealthy({ isRecording: false, lastAudioAt: 99_900 }, 100_000), false);
  assert.equal(isNativeCaptureHealthy({ isRecording: true, stalled: true, lastAudioAt: 99_900 }, 100_000), false);
  assert.equal(isNativeCaptureHealthy({ isRecording: true }, 100_000), false);
  assert.equal(isNativeCaptureHealthy(null, 100_000), false);
});

test('native audio health rejects stale or future heartbeats', () => {
  assert.equal(
    isNativeCaptureHealthy({ isRecording: true, lastAudioAt: 39_999 }, 100_000),
    false
  );
  assert.equal(
    isNativeCaptureHealthy({ isRecording: true, lastAudioAt: 100_001 }, 100_000),
    false
  );
});

test('native audio health accepts the exact staleness boundary and supports custom limits', () => {
  assert.equal(
    isNativeCaptureHealthy({ isRecording: true, lastAudioAt: 40_000 }, 100_000),
    true
  );
  assert.equal(
    isNativeCaptureHealthy({ isRecording: true, lastAudioAt: 98_000 }, 100_000, 1_000),
    false
  );
});
