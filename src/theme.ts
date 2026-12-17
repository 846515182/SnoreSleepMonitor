/**
 * 设计 token（明/暗双套）。
 *
 * 睡眠类应用的核心使用场景是 23:00 躺在床上，纯白背景 + 高亮卡片在夜间非常刺眼，
 * 因此这里把原 App.tsx 中散落的硬编码色值统一收敛为语义 token，
 * 由 makeStyles(T) 按主题生成样式表。
 *
 * 所有文本色与所搭配表面色的对比度均 ≥ 4.5:1（核对脚本见交付说明），
 * 彩色填充块统一使用 onAccent 作为前景色。
 */

export type ColorSchemeName = 'light' | 'dark' | null | undefined;

/** 间距阶：4 / 8 / 12 / 16 / 24 / 32，禁止出现阶外数值 */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

/** 圆角阶：控件 8/12，卡片 16/20，胶囊用 999 */
export const radius = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  pill: 999,
} as const;

/** 字号阶：数字展示 / 页面标题 / 区块标题 / 正文 / 说明 / 极小说明 */
export const fontSize = {
  display: 40,
  metric: 26,
  title: 22,
  section: 17,
  body: 15,
  caption: 13,
  micro: 12,
} as const;

/** 常用字重：正文常规 400，强调 600/700，数字与标题 800 */
export const fontWeight = {
  regular: '400',
  medium: '600',
  bold: '700',
  heavy: '800',
} as const;

/** 触摸区高度：任何可点控件不低于 48，分段控件 44 */
export const control = {
  touch: 48,
  segment: 44,
} as const;

export interface Theme {
  /** 明暗模式标记：暗色下卡片改用描边而非投影 */
  mode: 'light' | 'dark';
  /** 主题主色 */
  primary: string;
  primaryDark: string;
  /** 主色作为文字/图标画在卡片表面时使用的深（浅色主题）/亮（深色主题）一档 */
  primaryText: string;
  /** 强调/危险按钮 */
  danger: string;
  dangerDark: string;
  /** 警示（图标/进度） */
  warning: string;
  success: string;
  /** 语义色作为文字时的前景色 */
  successText: string;
  warningText: string;
  dangerText: string;

  /** 文本三级 */
  text: string;
  textSecondary: string;
  textTertiary: string;

  /** 表面 */
  background: string;
  card: string;
  /** 卡片内嵌的次级表面（统计格、音量条底槽等） */
  tile: string;
  border: string;
  /** 次要按钮底与其前景（低强调操作，如“恢复默认”） */
  secondary: string;
  secondaryFg: string;

  /** 事件语义色（填充：图标底、左边线） */
  snore: string;
  grind: string;
  talk: string;
  apnea: string;
  /** 翻身/床体噪声：中性偏冷的蓝，和"异常声音"的暖色区分开 */
  turn: string;
  noise: string;
  /** 事件语义色作为文字时的前景色 */
  snoreText: string;
  grindText: string;
  talkText: string;
  apneaText: string;
  turnText: string;
  noiseText: string;

  /** 比语义色更深一档，用于文字/徽标底色上的前景 */
  qualityMid: string;
  dangerStrong: string;

  /** 提示条 */
  warningBg: string;
  warningFg: string;
  infoBg: string;
  infoFg: string;

  /** 彩色底上的前景色（按钮文字、徽标文字、彩色圆内的图标） */
  onAccent: string;
  /** 彩色底的 15% 透明底色 */
  successTint: string;

  /** 阴影色 */
  shadow: string;
  /** 阴影不透明度系数，暗色下减弱 */
  shadowOpacityScale: number;
}

export const lightTheme: Theme = {
  mode: 'light',
  primary: '#3B5BDB',
  primaryDark: '#2F49B0',
  primaryText: '#2F49B0',
  danger: '#C0392B',
  dangerDark: '#A93226',
  warning: '#A16207',
  success: '#1E7B4D',
  successText: '#1B6B3F',
  warningText: '#8A5A00',
  dangerText: '#A93226',

  text: '#142033',
  textSecondary: '#4F5F73',
  textTertiary: '#5F6F80',

  background: '#F5F7FB',
  card: '#FFFFFF',
  tile: '#F1F5FA',
  border: '#E2E8F1',
  secondary: '#E8EEF6',
  secondaryFg: '#334155',

  snore: '#3B5BDB',
  grind: '#B7791F',
  talk: '#7C3AED',
  apnea: '#C0392B',
  turn: '#0F766E',
  noise: '#64748B',
  snoreText: '#2F49B0',
  grindText: '#8A5A00',
  talkText: '#6D28D9',
  apneaText: '#A93226',
  turnText: '#0F766E',
  noiseText: '#475569',

  qualityMid: '#A16207',
  dangerStrong: '#C0392B',

  warningBg: '#FEF3C7',
  warningFg: '#8A4B00',
  infoBg: '#E8F1FF',
  infoFg: '#1D4ED8',

  onAccent: '#FFFFFF',
  successTint: '#1E7B4D14',

  shadow: '#142033',
  shadowOpacityScale: 1,
};

export const darkTheme: Theme = {
  mode: 'dark',
  primary: '#7C93FF',
  primaryDark: '#93A6FF',
  primaryText: '#A9BCFF',
  danger: '#F08A8A',
  dangerDark: '#F59B9B',
  warning: '#E0B04F',
  success: '#4CC38A',
  successText: '#86E0B0',
  warningText: '#F0C674',
  dangerText: '#FFA8A8',

  text: '#E9EFF8',
  textSecondary: '#A7B7CA',
  textTertiary: '#8C9DB2',
  background: '#0A101B',
  card: '#131D2E',
  tile: '#0F1826',
  border: '#263449',
  secondary: '#1E2C40',
  secondaryFg: '#D6E2F0',

  snore: '#7C93FF',
  grind: '#E0B04F',
  talk: '#B49CF2',
  apnea: '#F08A8A',
  turn: '#4FD1C5',
  noise: '#94A3B8',
  snoreText: '#A9BCFF',
  grindText: '#F0C674',
  talkText: '#D0BFFF',
  apneaText: '#FFA8A8',
  turnText: '#86E0D6',
  noiseText: '#C3CFDB',

  qualityMid: '#E0B04F',
  dangerStrong: '#F08A8A',

  warningBg: '#33270F',
  warningFg: '#F5C26B',
  infoBg: '#12263F',
  infoFg: '#8CC8FF',

  onAccent: '#0B1220',
  successTint: '#4CC38A18',

  shadow: '#000000',
  shadowOpacityScale: 0.5,
};

export const themes = { light: lightTheme, dark: darkTheme };

/**
 * 解析当前应使用的主题。
 * @param scheme 系统配色（useColorScheme）
 * @param preference 用户偏好：'system' 跟随系统 | 'light' | 'dark'
 */
export function resolveTheme(
  scheme: ColorSchemeName,
  preference: 'system' | 'light' | 'dark' = 'system'
): Theme {
  if (preference === 'light') return lightTheme;
  if (preference === 'dark') return darkTheme;
  return scheme === 'dark' ? darkTheme : lightTheme;
}
