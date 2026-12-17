import test from 'node:test';
import assert from 'node:assert/strict';

import { buildReportFileName, buildSessionReport } from '../report';
import type { SleepSession, SoundEvent } from '../../types';

function session(overrides: Partial<SleepSession> = {}): SleepSession {
  const events: SoundEvent[] = [
    { start: 60_000, end: 65_000, duration: 5_000, type: 'snore', intensity: 'moderate' },
    { start: 120_000, end: 123_000, duration: 3_000, type: 'talk' },
    { start: 180_000, end: 182_000, duration: 2_000, type: 'noise', soundLabel: '咳嗽声' },
  ];
  return {
    id: '1',
    startTime: new Date(2026, 11, 16, 23, 30, 0).getTime(),
    endTime: new Date(2026, 11, 16, 23, 30, 0).getTime() + 8 * 3600_000,
    durationSeconds: 8 * 3600,
    events,
    snoreCount: 1,
    grindCount: 0,
    talkCount: 1,
    apneaCount: 0,
    turnCount: 0,
    noiseCount: 1,
    totalSnoreSeconds: 5,
    totalGrindSeconds: 0,
    totalTalkSeconds: 3,
    totalApneaSeconds: 0,
    totalTurnSeconds: 0,
    totalNoiseSeconds: 2,
    qualityScore: 98,
    apneaRisk: 'low',
    ...overrides,
  };
}

test('文字报告包含时间、统计与事件时间轴', () => {
  const text = buildSessionReport(session());
  assert.ok(text.includes('静夜睡眠记录 · 睡眠报告'));
  assert.ok(text.includes('2026年12月16日 23:30'));
  assert.ok(text.includes('睡眠时长：08:00:00'));
  assert.ok(text.includes('打鼾：1 次，累计 00:00:05'));
  assert.ok(text.includes('打鼾（中度）'));
  assert.ok(text.includes('梦话'));
  assert.ok(text.includes('环境噪音（咳嗽声）'));
  assert.ok(text.includes('23:31:00'));
});

test('文字报告不包含录音文件路径，且带医疗免责声明', () => {
  const text = buildSessionReport(
    session({ recordingUri: 'file:///data/user/0/app/files/recordings/night.wav' })
  );
  assert.ok(!text.includes('night.wav'));
  assert.ok(!text.includes('file:///'));
  assert.ok(text.includes('不构成医疗诊断'));
  assert.ok(text.includes('不包含录音文件'));
});

test('空事件、截断与中断提示都有明确说明', () => {
  const text = buildSessionReport(
    session({ events: [], eventsTruncated: true, interrupted: true })
  );
  assert.ok(text.includes('未记录到声音事件'));
  assert.ok(text.includes('原始事件记录已被截断'));
  assert.ok(text.includes('本次监测曾中断'));
});

test('报告最多列出 500 条事件并说明总数', () => {
  const events: SoundEvent[] = Array.from({ length: 505 }, (_, i) => ({
    start: i * 1000,
    end: i * 1000 + 1000,
    duration: 1000,
    type: 'talk',
  }));
  const text = buildSessionReport(session({ events, talkCount: 505 }));
  assert.ok(text.includes('共 505 条事件'));
  assert.ok(text.includes('500. '));
  assert.ok(!text.includes('501. '));
});

test('报告文件名带日期时间且不含路径分隔符', () => {
  const name = buildReportFileName(session());
  assert.equal(name, '睡眠报告_2026-12-16_2330.txt');
  assert.ok(!name.includes('/'));
  assert.ok(!name.includes('\\'));
});

test('旧会话缺少字段或数值异常时报告不崩溃、不出现 NaN', () => {
  const legacy = {
    id: 'legacy',
    startTime: new Date(2026, 11, 15, 23, 0, 0).getTime(),
    durationSeconds: Number.NaN,
    events: [],
    snoreCount: 0,
    grindCount: 0,
    talkCount: 0,
    apneaCount: 0,
    totalSnoreSeconds: 0,
    totalGrindSeconds: 0,
    totalTalkSeconds: 0,
    totalApneaSeconds: 0,
    qualityScore: 100,
    apneaRisk: 'low',
  } as unknown as SleepSession;
  const text = buildSessionReport(legacy);
  assert.ok(!text.includes('NaN'));
  assert.ok(!text.includes('undefined'));
  assert.ok(text.includes('睡眠时长：00:00:00'));
  assert.ok(text.includes('翻身：0 次'));
});

test('开始时间损坏时报告与文件名都不输出 NaN', () => {
  const broken = session({ startTime: Number.NaN });
  const text = buildSessionReport(broken);
  assert.ok(!text.includes('NaN'));
  assert.ok(text.includes('时间未知'));
  assert.ok(text.includes('--:--:--'));
  assert.equal(buildReportFileName(broken), '睡眠报告_时间未知.txt');
});
