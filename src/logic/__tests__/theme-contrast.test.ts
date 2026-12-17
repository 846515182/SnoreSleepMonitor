import test from 'node:test';
import assert from 'node:assert/strict';

import { darkTheme, lightTheme, type Theme } from '../../theme';
import { getApneaRiskTextColor, getEventTextColor, getQualityColor } from '../../utils/labels';

/**
 * 配色回归：界面改版最容易踩的坑是「换了一组好看的色，结果字看不清」。
 * 这里直接对最终渲染会用到的「前景/背景」组合算 WCAG 对比度，
 * 任何一项掉到 4.5:1 以下都算失败，避免以后再改色时无声退化。
 */
function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const channels = [0, 2, 4].map((i) => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** 把带透明度的语义色叠在卡片底色上，模拟浅色徽标/标签的真实背景 */
function tint(fg: string, bg: string, alpha: number): string {
  const f = fg.replace('#', '');
  const b = bg.replace('#', '');
  const out = [0, 2, 4].map((i) => {
    const fv = parseInt(f.slice(i, i + 2), 16);
    const bv = parseInt(b.slice(i, i + 2), 16);
    return Math.round(fv * alpha + bv * (1 - alpha))
      .toString(16)
      .padStart(2, '0');
  });
  return `#${out.join('')}`;
}

function pairs(T: Theme): Array<[string, string, string]> {
  return [
    ['正文 / 页面底色', T.text, T.background],
    ['正文 / 卡片', T.text, T.card],
    ['次要文字 / 卡片', T.textSecondary, T.card],
    ['次要文字 / 浅色块', T.textSecondary, T.tile],
    ['辅助文字 / 卡片', T.textTertiary, T.card],
    ['辅助文字 / 浅色块', T.textTertiary, T.tile],
    ['主色文字 / 卡片', T.primaryText, T.card],
    ['按钮文字 / 主色', T.onAccent, T.primary],
    ['按钮文字 / 危险色', T.onAccent, T.danger],
    ['按钮文字 / 成功色', T.onAccent, T.success],
    ['按钮文字 / 警告色', T.onAccent, T.warning],
    ['次要按钮文字 / 底色', T.secondaryFg, T.secondary],
    ['警告提示 / 警告底', T.warningFg, T.warningBg],
    ['信息提示 / 信息底', T.infoFg, T.infoBg],
    ['鼾声文字 / 卡片', T.snoreText, T.card],
    ['磨牙文字 / 卡片', T.grindText, T.card],
    ['梦话文字 / 卡片', T.talkText, T.card],
    ['暂停文字 / 卡片', T.apneaText, T.card],
    ['翻身文字 / 卡片', T.turnText, T.card],
    ['噪音文字 / 卡片', T.noiseText, T.card],
    ['成功文字 / 卡片', T.successText, T.card],
    ['危险文字 / 卡片', T.dangerText, T.card],
    ['警告文字 / 卡片', T.warningText, T.card],
    ['风险标签(低) / 10% 底', getApneaRiskTextColor('low', T), tint(T.success, T.card, 0.1)],
    ['风险标签(中) / 10% 底', getApneaRiskTextColor('moderate', T), tint(T.warning, T.card, 0.1)],
    ['风险标签(高) / 10% 底', getApneaRiskTextColor('high', T), tint(T.danger, T.card, 0.1)],
    ['事件文字 / 浅色块', getEventTextColor('snore', T), T.tile],
    ['事件文字 / 浅色块', getEventTextColor('grind', T), T.tile],
    ['事件文字 / 浅色块', getEventTextColor('talk', T), T.tile],
    ['事件文字 / 浅色块', getEventTextColor('apnea', T), T.tile],
    ['事件文字 / 浅色块', getEventTextColor('turn', T), T.tile],
    ['事件文字 / 浅色块', getEventTextColor('noise', T), T.tile],
    ['评分徽标文字 / 分数色', T.onAccent, getQualityColor(90, T)],
    ['评分徽标文字 / 分数色', T.onAccent, getQualityColor(70, T)],
    ['评分徽标文字 / 分数色', T.onAccent, getQualityColor(30, T)],
  ];
}

for (const [name, T] of [
  ['浅色主题', lightTheme],
  ['深色主题', darkTheme],
] as const) {
  test(`${name}：所有文字与背景组合对比度 ≥ 4.5:1`, () => {
    const failures: string[] = [];
    for (const [label, fg, bg] of pairs(T)) {
      const ratio = contrast(fg, bg);
      if (ratio < 4.5) failures.push(`${label} ${ratio.toFixed(2)} (${fg} on ${bg})`);
    }
    assert.deepEqual(failures, [], `对比度不足：\n${failures.join('\n')}`);
  });
}
