/**
 * 睡眠报告文字导出 —— 纯逻辑，可单元测试。
 *
 * 报告只包含文字统计与事件时间轴，不包含录音文件，也不访问网络。
 * App 负责调用系统文件选择器/分享面板，把这里生成的文字交出去。
 */

import type { SleepSession, SoundEvent, SoundEventType } from '../types';

const RISK_LABEL: Record<string, string> = {
  low: '低风险',
  moderate: '中风险',
  high: '高风险',
};

const QUALITY_LABEL: Record<string, string> = {
  good: '良好',
  fair: '一般',
  poor: '较差',
};

const INTENSITY_LABEL: Record<string, string> = {
  mild: '轻度',
  moderate: '中度',
  severe: '重度',
};

function pad2(value: number): string {
  return String(Math.max(0, Math.floor(value))).padStart(2, '0');
}

/** 时间戳异常（旧数据/损坏记录）时退回占位文字，不输出 NaN 或 Invalid Date */
function validDate(ts: number): Date | null {
  if (typeof ts !== 'number' || !Number.isFinite(ts)) return null;
  const d = new Date(ts);
  return Number.isFinite(d.getTime()) ? d : null;
}

function formatDateTime(ts: number): string {
  if (!validDate(ts)) return '时间未知';
  const d = new Date(ts);
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${pad2(d.getHours())}:${pad2(
    d.getMinutes()
  )}`;
}

function formatClock(ts: number): string {
  if (!validDate(ts)) return '--:--:--';
  const d = new Date(ts);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
}

function finite(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function eventTypeLabel(type: SoundEventType): string {
  switch (type) {
    case 'snore':
      return '打鼾';
    case 'grind':
      return '磨牙';
    case 'talk':
      return '梦话';
    case 'apnea':
      return '呼吸暂停';
    case 'turn':
      return '翻身';
    case 'noise':
      return '环境噪音';
    default:
      return '声音';
  }
}

function eventLabel(evt: SoundEvent): string {
  const base = eventTypeLabel(evt.type);
  if (evt.type === 'snore' && evt.intensity) {
    return `${base}（${INTENSITY_LABEL[evt.intensity] ?? evt.intensity}）`;
  }
  if (evt.type === 'noise' && evt.soundLabel) {
    return `${base}（${evt.soundLabel}）`;
  }
  return base;
}

/** 生成不依赖设备路径的报告文件名（.txt 由系统文件选择器/分享面板处理） */
export function buildReportFileName(session: SleepSession): string {
  if (!validDate(session.startTime)) return '睡眠报告_时间未知.txt';
  const d = new Date(session.startTime);
  const date = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const time = `${pad2(d.getHours())}${pad2(d.getMinutes())}`;
  return `睡眠报告_${date}_${time}.txt`;
}

/** 生成一份可读的纯文字睡眠报告；不包含录音文件或本机路径 */
export function buildSessionReport(session: SleepSession): string {
  const lines: string[] = [];
  const durationSeconds = finite(session.durationSeconds, 0);
  const hours = durationSeconds / 3600;
  const apneaIndex = hours > 0 ? finite(session.apneaCount) / hours : 0;
  const events = Array.isArray(session.events) ? session.events.slice() : [];

  lines.push('静夜睡眠记录 · 睡眠报告');
  lines.push('================================');
  lines.push(`开始时间：${formatDateTime(session.startTime)}`);
  lines.push(`睡眠时长：${formatDuration(durationSeconds)}`);
  lines.push(`睡眠质量评分：${finite(session.qualityScore, 0)} / 100`);
  lines.push(
    `疑似呼吸暂停风险：${RISK_LABEL[session.apneaRisk ?? 'low'] ?? '低风险'}（约 ${apneaIndex.toFixed(
      1
    )} 次/小时）`
  );
  lines.push('');

  lines.push('声音统计');
  lines.push(
    `打鼾：${finite(session.snoreCount)} 次，累计 ${formatDuration(finite(session.totalSnoreSeconds))}`
  );
  lines.push(
    `磨牙：${finite(session.grindCount)} 次，累计 ${formatDuration(finite(session.totalGrindSeconds))}`
  );
  lines.push(
    `梦话：${finite(session.talkCount)} 次，累计 ${formatDuration(finite(session.totalTalkSeconds))}`
  );
  lines.push(
    `翻身：${finite(session.turnCount)} 次，累计 ${formatDuration(finite(session.totalTurnSeconds))}`
  );
  lines.push(
    `环境噪音：${finite(session.noiseCount)} 次，累计 ${formatDuration(finite(session.totalNoiseSeconds))}`
  );
  lines.push(
    `呼吸暂停：${finite(session.apneaCount)} 次，累计 ${formatDuration(finite(session.totalApneaSeconds))}`
  );

  if (session.intensityBreakdown) {
    const b = session.intensityBreakdown;
    lines.push(
      `鼾声强度：轻度 ${finite(b.mild)} 次 / 中度 ${finite(b.moderate)} 次 / 重度 ${finite(
        b.severe
      )} 次`
    );
  }
  if (session.audioQuality) {
    const q = session.audioQuality;
    lines.push(
      `录音质量：${QUALITY_LABEL[q.level] ?? q.level ?? '未知'}（覆盖率 ${Math.round(
        finite(q.coverage) * 100
      )}%，平均信噪比 ${finite(q.avgSnrDb).toFixed(1)} dB，底噪 ${finite(
        q.noiseFloorDb
      ).toFixed(1)} dB）`
    );
    if (Array.isArray(q.issues) && q.issues.length > 0) {
      lines.push(`录音提示：${q.issues.join('；')}`);
    }
  }
  lines.push('');

  lines.push('声音事件（按时间顺序）');
  if (events.length === 0) {
    lines.push('未记录到声音事件。');
  } else {
    events.sort((a, b) => finite(a.start) - finite(b.start));
    const shown = events.slice(0, 500);
    shown.forEach((evt, index) => {
      const seconds = finite(evt.duration) / 1000;
      // 会话开始时间无效时，事件绝对时间也不可信，不能拿 0 当起点算出一个假时刻。
      const absoluteStart =
        typeof session.startTime === 'number' && Number.isFinite(session.startTime)
          ? session.startTime + finite(evt.start)
          : Number.NaN;
      lines.push(
        `${index + 1}. ${formatClock(absoluteStart)} ${eventLabel(evt)} ${seconds.toFixed(1)} 秒`
      );
    });
    if (events.length > shown.length) {
      lines.push(`……共 ${events.length} 条事件，本报告仅列出前 ${shown.length} 条。`);
    }
  }

  if (session.eventsTruncated) lines.push('提示：当晚事件过多，原始事件记录已被截断。');
  if (session.interrupted) lines.push('提示：本次监测曾中断，记录可能不完整。');

  lines.push('');
  lines.push('说明：本报告仅包含文字统计与事件时间轴，不包含录音文件。');
  lines.push('呼吸暂停筛查基于麦克风连续无声时长估算，仅供参考，不构成医疗诊断。');
  return lines.join('\n');
}
