/**
 * 展示层文案与语义色（依赖主题 token，故颜色函数需传入 Theme）。
 */

import type { ApneaRisk, AudioQualityLevel, SnoreIntensity, SoundEventType } from '../types';
import type { Theme } from '../theme';

/** 徽标底色：与其上的 onAccent 文字保持 ≥ 4.5:1 对比度 */
export function getQualityColor(score: number, T: Theme): string {
  if (score >= 85) return T.success;
  if (score >= 60) return T.qualityMid;
  return T.danger;
}

/** 录音质量文字：旧会话没有评估结果时显示「未评估」 */
export function getAudioQualityLabel(level?: AudioQualityLevel): string {
  switch (level) {
    case 'good':
      return '良好';
    case 'fair':
      return '一般';
    case 'poor':
      return '较差';
    default:
      return '未评估';
  }
}

export function getAudioQualityColor(level: AudioQualityLevel | undefined, T: Theme): string {
  switch (level) {
    case 'good':
      return T.success;
    case 'fair':
      return T.qualityMid;
    case 'poor':
      return T.danger;
    default:
      return T.textSecondary;
  }
}

export function getIntensityLabel(intensity: SnoreIntensity): string {
  switch (intensity) {
    case 'severe':
      return '重度';
    case 'moderate':
      return '中度';
    default:
      return '轻度';
  }
}

export function getApneaRiskColor(risk: ApneaRisk, T: Theme): string {
  switch (risk) {
    case 'high':
      return T.danger;
    case 'moderate':
      return T.qualityMid;
    default:
      return T.success;
  }
}

/**
 * 风险标签在浅色底上使用的文字色。
 *
 * getApneaRiskColor 返回的是填充色（白字压在上面的徽标），
 * 直接拿来当浅底上的文字色时，浅色主题下的黄/绿对比度只有 3–4:1，夜里看不清。
 */
export function getApneaRiskTextColor(risk: ApneaRisk, T: Theme): string {
  switch (risk) {
    case 'high':
      return T.dangerText;
    case 'moderate':
      return T.warningText;
    default:
      return T.successText;
  }
}

export function getApneaRiskLabel(risk: ApneaRisk): string {
  switch (risk) {
    case 'high':
      return '高风险';
    case 'moderate':
      return '中风险';
    default:
      return '低风险';
  }
}

export function getEventColor(type: SoundEventType, T: Theme): string {
  switch (type) {
    case 'snore':
      return T.snore;
    case 'grind':
      return T.qualityMid;
    case 'talk':
      return T.talk;
    case 'apnea':
      return T.dangerStrong;
    case 'turn':
      return T.turn;
    default:
      return T.noise;
  }
}

/** 事件文字色：比图标填充色深/亮一档，保证正文对比度 ≥ 4.5:1 */
export function getEventTextColor(type: SoundEventType, T: Theme): string {
  switch (type) {
    case 'snore':
      return T.snoreText;
    case 'grind':
      return T.grindText;
    case 'talk':
      return T.talkText;
    case 'apnea':
      return T.apneaText;
    case 'turn':
      return T.turnText;
    case 'noise':
      return T.noiseText;
    default:
      return T.textSecondary;
  }
}

export function getEventLabel(
  type: SoundEventType,
  intensity?: SnoreIntensity,
  soundLabel?: string
): string {
  const base =
    type === 'snore'
      ? '打鼾'
      : type === 'grind'
        ? '磨牙'
        : type === 'talk'
          ? '梦话'
          : type === 'apnea'
            ? '呼吸暂停'
            : type === 'turn'
              ? '翻身'
              : type === 'noise'
                ? '环境噪音'
                : '未知';
  if (type === 'snore' && intensity) {
    return `${base}(${getIntensityLabel(intensity)})`;
  }
  if (type === 'noise' && soundLabel) {
    return `${base}（${soundLabel}）`;
  }
  return base;
}
