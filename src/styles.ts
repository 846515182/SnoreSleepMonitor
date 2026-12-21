// 由 App.tsx 抽离的样式表工厂：所有颜色引用主题 token，所有间距/字号/圆角引用 theme 里的阶。
// 视觉方向：深夜蓝的安静感 —— 大留白、圆角卡片、统计格用浅色小方块而不是 1px 分割线。

import { StyleSheet } from 'react-native';
import { control, fontSize, fontWeight, radius, spacing } from './theme';
import type { Theme } from './theme';

/** 卡片策略：浅色用极轻投影，深色改用 1px 描边（暗色投影不可见且显脏） */
const surface = (T: Theme) =>
  T.mode === 'dark'
    ? {
        backgroundColor: T.card,
        borderWidth: 1,
        borderColor: T.border,
      }
    : {
        backgroundColor: T.card,
        shadowColor: T.shadow,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.06 * T.shadowOpacityScale,
        shadowRadius: 16,
        elevation: 2,
      };

export const makeStyles = (T: Theme) =>
  StyleSheet.create({
    // ————————————————— 基础 —————————————————
    container: {
      flex: 1,
      backgroundColor: T.background,
    },
    center: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    flex: {
      flex: 1,
    },
    loadingText: {
      marginTop: spacing.lg,
      color: T.textSecondary,
      fontSize: fontSize.body,
    },
    page: {
      padding: spacing.lg,
      paddingBottom: spacing.xxl,
      gap: spacing.md,
    },
    /** 首页底部留出安全区，主按钮不与手势条贴边 */
    homeContent: {
      padding: spacing.lg,
      paddingTop: spacing.sm,
      paddingBottom: spacing.xxl,
      gap: spacing.md,
    },
    card: {
      ...surface(T),
      borderRadius: radius.xl,
      padding: spacing.lg,
      gap: spacing.md,
    },
    sectionTitle: {
      fontSize: fontSize.section,
      fontWeight: fontWeight.heavy,
      color: T.text,
      letterSpacing: 0.2,
    },
    sectionTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    sectionCaption: {
      fontSize: fontSize.caption,
      color: T.textTertiary,
    },
    divider: {
      height: 1,
      backgroundColor: T.border,
    },

    // ————————————————— 顶部导航 —————————————————
    headerBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      // 根容器已由 SafeAreaView 让出状态栏高度，这里不再叠加 statusBar 高度，
      // 否则 Android 上顶栏会比 iOS 多出一截空白。
      paddingTop: spacing.sm,
      paddingBottom: spacing.sm,
      backgroundColor: T.background,
    },
    headerBack: {
      width: control.touch,
      height: control.touch,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: T.card,
      borderWidth: 1,
      borderColor: T.border,
    },
    headerTitles: {
      flex: 1,
    },
    headerTitle: {
      fontSize: fontSize.title,
      fontWeight: fontWeight.heavy,
      color: T.text,
    },
    headerSubtitle: {
      marginTop: 2,
      fontSize: fontSize.caption,
      color: T.textSecondary,
    },

    // ————————————————— 首页 —————————————————
    appBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    appIconCircle: {
      width: 46,
      height: 46,
      borderRadius: radius.md,
      backgroundColor: `${T.primary}16`,
      alignItems: 'center',
      justifyContent: 'center',
    },
    heroTitleBlock: {
      flex: 1,
    },
    title: {
      fontSize: fontSize.title,
      fontWeight: fontWeight.heavy,
      color: T.text,
    },
    subtitle: {
      fontSize: fontSize.caption,
      color: T.textSecondary,
      marginTop: 2,
    },
    updateBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderRadius: radius.pill,
      backgroundColor: `${T.danger}16`,
      paddingVertical: spacing.xs,
      paddingHorizontal: spacing.md,
      minHeight: 30,
    },
    updateBadgeText: {
      color: T.dangerText,
      fontSize: fontSize.caption,
      fontWeight: fontWeight.bold,
    },
    navRow: {
      flexDirection: 'row',
      gap: spacing.md,
    },
    navButton: {
      flex: 1,
      height: control.touch,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: T.border,
      backgroundColor: T.card,
    },
    navButtonText: {
      fontSize: fontSize.body,
      fontWeight: fontWeight.bold,
      color: T.primaryText,
    },

    // ————————————————— 计时区 —————————————————
    timerCard: {
      ...surface(T),
      borderRadius: radius.xl,
      padding: spacing.xl,
      gap: spacing.lg,
    },
    timerZone: {
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.md,
      paddingVertical: spacing.sm,
    },
    /** 圆盘外的一圈淡色光晕，让计时器成为整屏视觉焦点 */
    timerHalo: {
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: `${T.primary}0F`,
    },
    /** 计时圆盘：直径由 onLayout 自适应（宽高/圆角在 App.tsx 内联计算） */
    timerOrb: {
      backgroundColor: T.card,
      borderWidth: 1,
      borderColor: `${T.primary}2E`,
      alignItems: 'center',
      justifyContent: 'center',
    },
    timerValue: {
      fontWeight: fontWeight.heavy,
      color: T.text,
      fontVariant: ['tabular-nums'],
      marginTop: spacing.xs,
      letterSpacing: 0.5,
    },
    timerStatus: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    timerStatusDot: {
      width: 8,
      height: 8,
      borderRadius: radius.pill,
    },
    timerStatusText: {
      fontSize: fontSize.caption,
      color: T.textSecondary,
      fontWeight: fontWeight.medium,
    },
    mainButton: {
      height: 52,
      borderRadius: radius.md,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
    },
    startButton: {
      backgroundColor: T.primary,
    },
    stopButton: {
      backgroundColor: T.danger,
    },
    mainButtonText: {
      color: T.onAccent,
      fontSize: fontSize.section,
      fontWeight: fontWeight.bold,
    },
    tipRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
    },
    tipText: {
      fontSize: fontSize.micro,
      color: T.textTertiary,
      flexShrink: 1,
      textAlign: 'center',
      lineHeight: 17,
    },

    // ————————————————— 统计格 —————————————————
    statsGrid: {
      flexDirection: 'row',
      alignItems: 'stretch',
      gap: spacing.sm,
    },
    statsGridSpaced: {
      marginTop: spacing.sm,
    },
    statsEmpty: {
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.lg,
      paddingHorizontal: spacing.md,
      borderRadius: radius.lg,
      backgroundColor: T.tile,
    },
    statsEmptyTitle: {
      fontSize: fontSize.body,
      fontWeight: fontWeight.bold,
      color: T.text,
    },
    statsEmptyText: {
      fontSize: fontSize.caption,
      color: T.textSecondary,
      textAlign: 'center',
      lineHeight: 19,
    },
    statTile: {
      flex: 1,
      alignItems: 'center',
      gap: spacing.xs,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.xs,
      borderRadius: radius.lg,
      backgroundColor: T.tile,
    },
    statTileIcon: {
      width: 30,
      height: 30,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    statTileValue: {
      fontSize: fontSize.metric,
      fontWeight: fontWeight.heavy,
      color: T.text,
      fontVariant: ['tabular-nums'],
    },
    statTileLabel: {
      fontSize: fontSize.caption,
      color: T.textSecondary,
      fontWeight: fontWeight.medium,
    },
    statTileDuration: {
      fontSize: fontSize.micro,
      color: T.textTertiary,
      fontVariant: ['tabular-nums'],
    },
    /** 两排统计格之间的 1px 分隔线 */
    /** 统计格末排的占位：让上下两排的格子宽度完全对齐 */

    // ————————————————— 最近一晚 —————————————————
    recentCard: {
      ...surface(T),
      borderRadius: radius.xl,
      padding: spacing.lg,
      gap: spacing.md,
    },
    recentMain: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    recentScore: {
      width: 64,
      height: 64,
      borderRadius: radius.lg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    recentScoreValue: {
      fontSize: fontSize.metric,
      fontWeight: fontWeight.heavy,
      color: T.onAccent,
      fontVariant: ['tabular-nums'],
      lineHeight: 28,
    },
    recentScoreUnit: {
      fontSize: fontSize.micro,
      color: T.onAccent,
      fontWeight: fontWeight.bold,
    },
    recentInfo: {
      flex: 1,
      gap: 4,
    },
    recentMeta: {
      fontSize: fontSize.caption,
      color: T.textSecondary,
    },
    recentButton: {
      height: 44,
      borderRadius: radius.md,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
      backgroundColor: `${T.primary}12`,
    },
    recentButtonText: {
      color: T.primaryText,
      fontSize: fontSize.body,
      fontWeight: fontWeight.bold,
    },

    // ————————————————— 实时音量 —————————————————
    volumeCard: {
      ...surface(T),
      borderRadius: radius.lg,
      padding: spacing.lg,
      gap: spacing.md,
    },
    volumeHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    volumeLabel: {
      fontSize: fontSize.section,
      fontWeight: fontWeight.bold,
      color: T.text,
    },
    volumeHeaderValue: {
      fontSize: fontSize.section,
      fontWeight: fontWeight.heavy,
      color: T.text,
      fontVariant: ['tabular-nums'],
    },
    volumeBarBg: {
      height: 10,
      backgroundColor: T.border,
      borderRadius: radius.pill,
      overflow: 'hidden',
    },
    volumeBarFill: {
      height: '100%',
      borderRadius: radius.pill,
    },
    volumeRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.sm,
    },
    volumeState: {
      fontSize: fontSize.caption,
      color: T.textSecondary,
      fontWeight: fontWeight.medium,
    },
    volumeDb: {
      fontSize: fontSize.caption,
      color: T.textSecondary,
      fontVariant: ['tabular-nums'],
    },

    // ————————————————— 提示条 —————————————————
    banner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      borderRadius: radius.md,
      padding: spacing.md,
      minHeight: 48,
    },
    bannerWarning: {
      backgroundColor: T.warningBg,
    },
    bannerInfo: {
      backgroundColor: T.infoBg,
    },
    bannerText: {
      flex: 1,
      fontSize: fontSize.caption,
      lineHeight: 19,
    },
    bannerTextWarning: {
      color: T.warningFg,
    },
    bannerTextInfo: {
      color: T.infoFg,
    },
    bannerAction: {
      minHeight: 36,
      justifyContent: 'center',
      borderRadius: radius.sm,
      paddingHorizontal: spacing.md,
    },
    bannerActionWarning: {
      backgroundColor: T.warningFg,
    },
    bannerActionInfo: {
      backgroundColor: T.infoFg,
    },
    bannerActionText: {
      color: T.onAccent,
      fontSize: fontSize.caption,
      fontWeight: fontWeight.bold,
    },

    // ————————————————— 历史列表 —————————————————
    historyList: {
      padding: spacing.lg,
      paddingBottom: spacing.xxl,
      gap: spacing.md,
    },
    historyItem: {
      ...surface(T),
      borderRadius: radius.lg,
      padding: spacing.lg,
      gap: spacing.sm,
    },
    historyTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    historyTopRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    historyTime: {
      fontSize: fontSize.section,
      fontWeight: fontWeight.heavy,
      color: T.text,
      fontVariant: ['tabular-nums'],
    },
    historyMetaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: spacing.xs,
    },
    historyMeta: {
      fontSize: fontSize.caption,
      color: T.textSecondary,
    },
    historyCountRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.md,
      marginTop: spacing.xs,
    },
    historyCount: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
    },
    historyCountText: {
      fontSize: fontSize.caption,
      fontWeight: fontWeight.bold,
      color: T.textSecondary,
      fontVariant: ['tabular-nums'],
    },
    qualityBadge: {
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
      minWidth: 56,
      alignItems: 'center',
    },
    qualityText: {
      color: T.onAccent,
      fontWeight: fontWeight.heavy,
      fontSize: fontSize.caption,
    },
    riskChip: {
      borderRadius: radius.pill,
      paddingHorizontal: spacing.sm,
      paddingVertical: 2,
    },
    riskChipText: {
      fontSize: fontSize.micro,
      fontWeight: fontWeight.bold,
    },
    emptyBox: {
      alignItems: 'center',
      paddingTop: 72,
      gap: spacing.md,
      paddingHorizontal: spacing.xl,
    },
    emptyIconCircle: {
      width: 96,
      height: 96,
      borderRadius: radius.xl,
      backgroundColor: `${T.primary}10`,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyText: {
      color: T.text,
      fontSize: fontSize.section,
      fontWeight: fontWeight.heavy,
    },
    emptySubText: {
      color: T.textSecondary,
      fontSize: fontSize.caption,
      textAlign: 'center',
      lineHeight: 20,
    },

    // ————————————————— 记录详情 —————————————————
    /** 详情页计数格：三列等宽，每格是独立浅色块 */
    detailStatsGrid: {
      flexDirection: 'row',
      alignItems: 'stretch',
      gap: spacing.sm,
    },
    detailStatCard: {
      flex: 1,
      alignItems: 'center',
      gap: spacing.xs,
      paddingVertical: spacing.md,
      borderRadius: radius.lg,
      backgroundColor: T.tile,
    },
    detailStatValue: {
      fontSize: fontSize.section,
      fontWeight: fontWeight.heavy,
      color: T.text,
      fontVariant: ['tabular-nums'],
    },
    detailStatLabel: {
      fontSize: fontSize.micro,
      color: T.textSecondary,
    },
    /** 时长/事件这类次要指标用行式列表，弱于上方计数格 */
    metricList: {
      borderRadius: radius.lg,
      backgroundColor: T.tile,
      paddingHorizontal: spacing.md,
    },
    metricRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingVertical: spacing.md,
    },
    metricRowDivider: {
      height: 1,
      backgroundColor: T.border,
    },
    metricRowLabel: {
      flex: 1,
      fontSize: fontSize.body,
      color: T.textSecondary,
    },
    metricRowValue: {
      fontSize: fontSize.body,
      fontWeight: fontWeight.bold,
      color: T.text,
      fontVariant: ['tabular-nums'],
    },
    intensityRow: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
    intensityBlock: {
      flex: 1,
      borderRadius: radius.lg,
      paddingVertical: spacing.md,
      alignItems: 'center',
      gap: 2,
    },
    recordingBox: {
      gap: spacing.sm,
    },
    clipButton: {
      height: control.touch,
      borderRadius: radius.md,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      backgroundColor: `${T.primary}10`,
      borderWidth: 1,
      borderColor: `${T.primary}3D`,
    },
    clipButtonDisabled: {
      opacity: 0.45,
    },
    clipButtonText: {
      color: T.primaryText,
      fontSize: fontSize.body,
      fontWeight: fontWeight.bold,
    },
    clipProgressText: {
      fontSize: fontSize.caption,
      color: T.textSecondary,
      textAlign: 'center',
      fontVariant: ['tabular-nums'],
    },
    emptyRecordingBox: {
      alignItems: 'center',
      backgroundColor: T.card,
      borderWidth: 1,
      borderColor: T.border,
      borderRadius: radius.lg,
      paddingVertical: spacing.xl,
      gap: spacing.sm,
    },
    emptyEventBox: {
      alignItems: 'center',
      backgroundColor: T.successTint,
      borderRadius: radius.lg,
      paddingVertical: spacing.xl,
      gap: spacing.sm,
    },
    noRecordingText: {
      color: T.textSecondary,
      fontSize: fontSize.caption,
    },
    disclaimerText: {
      color: T.textSecondary,
      fontSize: fontSize.caption,
      lineHeight: 19,
    },
    timeline: {
      gap: spacing.sm,
    },
    eventRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.md,
      backgroundColor: T.tile,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: T.border,
    },
    eventIconCircle: {
      width: 36,
      height: 36,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    eventBody: {
      flex: 1,
      gap: 2,
    },
    eventIndex: {
      fontWeight: fontWeight.bold,
      fontSize: fontSize.body,
    },
    eventClock: {
      color: T.textSecondary,
      fontSize: fontSize.caption,
      fontVariant: ['tabular-nums'],
    },
    deleteButton: {
      height: control.touch,
      borderRadius: radius.md,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      backgroundColor: `${T.danger}12`,
      borderWidth: 1,
      borderColor: `${T.danger}33`,
    },
    deleteButtonText: {
      color: T.dangerText,
      fontSize: fontSize.body,
      fontWeight: fontWeight.bold,
    },

    // ————————————————— 设置 —————————————————
    settingSection: {
      gap: spacing.sm,
    },
    settingHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    settingIconCircle: {
      width: 34,
      height: 34,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    settingsDesc: {
      fontSize: fontSize.caption,
      color: T.textSecondary,
      lineHeight: 19,
    },
    thresholdValue: {
      fontSize: 36,
      fontWeight: fontWeight.heavy,
      color: T.text,
      textAlign: 'center',
      fontVariant: ['tabular-nums'],
    },
    /** 阈值调节区：一块浅色底板，把数值、说明与滑条收在一起 */
    thresholdPanel: {
      borderRadius: radius.lg,
      backgroundColor: T.tile,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.md,
      gap: spacing.sm,
    },
    sliderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    adjustButton: {
      width: control.touch,
      height: control.touch,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    adjustButtonText: {
      fontSize: fontSize.title,
      fontWeight: fontWeight.bold,
      lineHeight: 24,
    },
    thresholdTrack: {
      flex: 1,
      height: 8,
      backgroundColor: T.border,
      borderRadius: radius.pill,
      overflow: 'hidden',
    },
    thresholdFill: {
      height: '100%',
      borderRadius: radius.pill,
    },
    actionButton: {
      height: control.touch,
      borderRadius: radius.md,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
    },
    actionButtonText: {
      color: T.onAccent,
      fontSize: fontSize.body,
      fontWeight: fontWeight.bold,
    },
    secondaryButton: {
      height: control.touch,
      borderRadius: radius.md,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      backgroundColor: T.secondary,
      paddingHorizontal: spacing.md,
    },
    secondaryButtonText: {
      color: T.secondaryFg,
      fontSize: fontSize.body,
      fontWeight: fontWeight.bold,
    },
    newVersionBadge: {
      backgroundColor: `${T.danger}14`,
      borderRadius: radius.sm,
      paddingVertical: spacing.xs,
      paddingHorizontal: spacing.md,
    },
    newVersionBadgeText: {
      color: T.dangerText,
      fontSize: fontSize.caption,
      fontWeight: fontWeight.bold,
    },

    // ————————————————— 分段控件 —————————————————
    segmentRow: {
      flexDirection: 'row',
      backgroundColor: T.tile,
      borderRadius: radius.md,
      padding: spacing.xs,
      gap: spacing.xs,
    },
    segmentItem: {
      flex: 1,
      height: 40,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    segmentItemActive: {
      backgroundColor: T.card,
      shadowColor: T.shadow,
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.08 * T.shadowOpacityScale,
      shadowRadius: 3,
      elevation: 1,
    },
    segmentText: {
      fontSize: fontSize.caption,
      fontWeight: fontWeight.medium,
      color: T.textSecondary,
    },
    segmentTextActive: {
      color: T.primaryText,
      fontWeight: fontWeight.heavy,
    },

    // ————————————————— 首次启动隐私同意页 —————————————————
    consentHero: {
      alignItems: 'center',
      gap: spacing.md,
      paddingTop: spacing.xl,
      paddingBottom: spacing.sm,
    },
    consentHeroIcon: {
      width: 72,
      height: 72,
      borderRadius: radius.xl,
      backgroundColor: `${T.primary}14`,
      alignItems: 'center',
      justifyContent: 'center',
    },
    consentTitle: {
      fontSize: 24,
      fontWeight: fontWeight.heavy,
      color: T.text,
      textAlign: 'center',
    },
    consentSubtitle: {
      fontSize: fontSize.caption,
      color: T.textSecondary,
      textAlign: 'center',
    },
    consentPoint: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
    },
    consentPointIcon: {
      marginTop: 2,
    },
    consentPointText: {
      flex: 1,
      fontSize: fontSize.body,
      lineHeight: 21,
      color: T.textSecondary,
    },
    consentLink: {
      fontSize: fontSize.body,
      fontWeight: fontWeight.medium,
      color: T.primaryText,
      textAlign: 'center',
      paddingVertical: spacing.md,
    },

    // ————————————————— 弹窗 —————————————————
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.55)',
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.xl,
    },
    updateModal: {
      width: '100%',
      maxWidth: 320,
      ...surface(T),
      borderRadius: radius.xl,
      padding: spacing.xl,
      alignItems: 'center',
      gap: spacing.md,
      elevation: 10,
    },
    updateIconCircle: {
      width: 64,
      height: 64,
      borderRadius: radius.lg,
      backgroundColor: `${T.primary}14`,
      alignItems: 'center',
      justifyContent: 'center',
    },
    updateModalTitle: {
      fontSize: fontSize.section,
      fontWeight: fontWeight.heavy,
      color: T.text,
    },
    updateModalStatus: {
      fontSize: fontSize.caption,
      color: T.textSecondary,
      textAlign: 'center',
    },
    progressTrack: {
      width: '100%',
      height: 8,
      backgroundColor: T.border,
      borderRadius: radius.pill,
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      backgroundColor: T.primary,
      borderRadius: radius.pill,
    },
    updateModalPercent: {
      fontSize: fontSize.section,
      fontWeight: fontWeight.heavy,
      color: T.primaryText,
    },
    sponsorModal: {
      width: '100%',
      maxWidth: 340,
      ...surface(T),
      borderRadius: radius.xl,
      padding: spacing.xl,
      alignItems: 'center',
      gap: spacing.md,
      elevation: 10,
    },
    sponsorHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    sponsorIconCircle: {
      width: 34,
      height: 34,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sponsorSubtitle: {
      fontSize: fontSize.caption,
      color: T.textSecondary,
      textAlign: 'center',
      lineHeight: 19,
    },
    sponsorQrWrap: {
      width: 232,
      height: 232,
      borderRadius: radius.lg,
      overflow: 'hidden',
      backgroundColor: '#FFFFFF',
      borderWidth: 1,
      borderColor: T.border,
    },
    sponsorQr: {
      width: '100%',
      height: '100%',
    },
    sponsorHint: {
      fontSize: fontSize.caption,
      color: T.textSecondary,
      textAlign: 'center',
    },
    sponsorNote: {
      fontSize: fontSize.micro,
      color: T.textTertiary,
      textAlign: 'center',
      lineHeight: 18,
    },
    sponsorCloseButton: {
      alignSelf: 'stretch',
    },
    footerNote: {
      textAlign: 'center',
      fontSize: fontSize.micro,
      color: T.textTertiary,
      lineHeight: 18,
      paddingHorizontal: spacing.lg,
    },
  });

export type AppStyles = ReturnType<typeof makeStyles>;
