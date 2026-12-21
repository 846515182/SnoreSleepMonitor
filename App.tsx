import React, { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  BackHandler,
  FlatList,
  Image,
  NativeModules,
  DeviceEventEmitter,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
  Platform,
  PermissionsAndroid,
  ActivityIndicator,
  Linking,
  Modal,
  Share,
  useColorScheme,
  useWindowDimensions,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import {
  Audio,
  InterruptionModeAndroid,
  InterruptionModeIOS,
  type Recording,
  type RecordingOptions,
  type Sound,
} from './src/services/audioCompat';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import type { AudioQuality, Screen, SleepSession, SoundEvent, ThemePreference } from './src/types';
import { ApneaTracker, apneaMinSilenceMs, type ApneaEvent } from './src/logic/apnea';
import { clipFinished, clipStartMs, planEventAudio, selectSnoreClips } from './src/logic/clips';
import {
  classifyFrame,
  DEFAULT_SNORE_CONFIDENCE,
  DEFAULT_GRIND_CONFIDENCE,
  DEFAULT_TALK_CONFIDENCE,
  DEFAULT_TURN_CONFIDENCE,
} from './src/logic/frame';
import { adaptiveThresholds, NoiseFloorTracker } from './src/logic/noiseFloor';
import { ConfidenceSmoother, topEventClass } from './src/logic/confidenceSmoother';
import { SignalQualityMonitor } from './src/logic/audioQuality';
import { SoundEventDetector } from './src/logic/detector';
import { compareVersion } from './src/logic/version';
import { summarizeSession } from './src/logic/session';
import { isRecordingExpired } from './src/logic/retention';
import { buildReportFileName, buildSessionReport } from './src/logic/report';
import { formatClock, formatDuration, formatTime } from './src/utils/format';
import {
  getApneaRiskColor,
  getApneaRiskLabel,
  getApneaRiskTextColor,
  getAudioQualityColor,
  getAudioQualityLabel,
  getEventColor,
  getEventTextColor,
  getEventLabel,
  getQualityColor,
} from './src/utils/labels';
import { resolveTheme } from './src/theme';
import { makeStyles } from './src/styles';
import { StatCard } from './src/components/StatCard';
import { SegmentControl } from './src/components/SegmentControl';
import { SettingHeader, SettingSection } from './src/components/SettingSection';
import { HistoryRow } from './src/components/HistoryRow';
import { ScreenHeader } from './src/components/ScreenHeader';
import { InfoBanner } from './src/components/InfoBanner';
import { MetricRow } from './src/components/MetricRow';
import {
  cancelActiveDownload,
  cleanAppCache,
  downloadAndInstallApk,
  fetchLatestRelease,
  type LatestRelease,
} from './src/services/updater';
import {
  MAX_EVENTS_PER_SESSION,
  canStartMonitoring,
  canStopMonitoring,
  shouldAcceptNativeFrame,
  type MonitorAction,
  type MonitorState,
  initialMonitorState,
  monitorReducer,
} from './src/state/monitorState';

// 原生音频模块（Android 专用：AudioRecord 录音 + YAMNet 本地推理）
const AudioMeter = NativeModules.AudioMeter;

// 领域类型统一定义在 src/types.ts，供 UI / 逻辑 / 单元测试共用。

// 常量
/** 版本号由 app.config.js 从 package.json 注入，消除三处硬编码漂移 */
const CURRENT_VERSION = (Constants.expoConfig?.version as string) || '0.0.0';
/** 微信赞赏码：设置页弹层与 README 共用同一张图（480×480，四周留有扫码静区） */
const SPONSOR_QR = require('./assets/sponsor/wechat-reward.png');
/**
 * 应用商店版本（STORE_BUILD=1）：
 * 国内商店明确禁止应用内下载/安装 APK，因此商店版不检查更新、不申请安装权限；
 * 官网 GitHub 版仍保留原有的更新能力。
 */
const IS_STORE_BUILD =
  Constants.expoConfig?.extra?.storeBuild === true ||
  // 兜底：Metro 会在打包时把 EXPO_PUBLIC_* 内联成字面量，避免个别机型读不到 expoConfig.extra
  process.env.EXPO_PUBLIC_STORE_BUILD === '1';
const PRIVACY_POLICY_URL =
  (Constants.expoConfig?.extra?.privacyPolicyUrl as string) ||
  'https://github.com/846515182/SnoreSleepMonitor/blob/main/PRIVACY.md';
/** 首次启动同意页与设置页共用的隐私说明（离线可读，避免依赖网络加载） */
const PRIVACY_SUMMARY = [
  '· 录音与声音识别（YAMNet）全部在你的手机上完成，音频不会上传到任何服务器。',
  '· 应用不收集个人身份信息，不接入广告或统计 SDK。',
  '· 录音文件保存在本机应用私有存储中，3 天后自动清理；你也可以在历史记录里删除单条录音。',
  '· 历史睡眠记录仅保存在本机，卸载应用即随之删除。',
  '· 你可以主动导出文字报告（只含统计与事件时间轴，不含录音文件），报告由系统分享/文件选择器交给你选择的应用或位置。',
  ...(IS_STORE_BUILD
    ? ['· 本版本不访问网络，也不会下载或安装任何外部应用。']
    : [
        '· 同意隐私说明后，应用启动时或你主动点击「检查更新」时会访问本仓库的 GitHub Releases；不会上传任何录音或历史记录。',
      ]),
  '',
  '呼吸暂停筛查结果仅供参考，不构成医疗诊断。',
].join('\n');
const STORAGE_KEY = '@snore_sessions_v2';
const SETTINGS_KEY = '@snore_settings_v2';
/** 进行中会话的增量快照：应用被杀 / 手机重启后可恢复整晚数据，避免“白录一晚” */
const ACTIVE_SESSION_KEY = '@snore_active_session_v1';
const CONSENT_KEY = '@snore_privacy_consent_v1';
const THEME_PREF_KEY = '@snore_theme_pref_v1';
/** 每 N 个监测周期写一次快照（CHUNK_MS = 300ms，100 个 ≈ 30 秒） */
const ACTIVE_SNAPSHOT_TICKS = 100;
/** 详情页最多渲染的事件条数：整晚可能上千条，全量渲染会严重卡顿 */
const MAX_VISIBLE_EVENTS = 200;
const CHUNK_MS = 300; // 监测循环周期（更频繁采样）
const DEFAULT_APNEA_CONFIDENCE = 0.3; // 默认呼吸暂停判定：连续无声 15 秒（滑块 0.1–0.9 映射 10–30 秒）
const MAX_RECORDING_AGE_MS = 3 * 24 * 60 * 60 * 1000; // 保留 3 天录音（WAV 约 115MB/小时，避免撑爆存储）
const MAX_PERSISTED_SESSIONS = 200; // 历史记录持久化条数上限
const MIN_FREE_STORAGE_BYTES = 1500 * 1024 * 1024; // 开始监测前的剩余空间预警线（整晚 WAV 约 1GB）

/** 设置页「检测阈值」分段切换的四类事件 */
type ThresholdTab = 'snore' | 'grind' | 'talk' | 'apnea';

/**
 * 四类阈值集成到一个调节区分段切换：原先四个大区块（各带长文案+大滑条）
 * 把设置页拉得很长，合并后只渲染当前选中的一类。
 */
const THRESHOLD_TABS: Array<{ key: ThresholdTab; label: string; desc: string }> = [
  { key: 'snore', label: '打鼾', desc: '“打鼾”置信度达到该阈值且持续达标才记录一次，推荐 40%–60%。' },
  { key: 'grind', label: '磨牙', desc: '“磨牙”置信度达到该阈值、连续 2 帧以上才记录（不再限制 1.5 秒），推荐 30%–45%。' },
  { key: 'talk', label: '梦话', desc: '语音类声音置信度达到该阈值、持续 1 秒以上才记录；翻身与其他环境噪音属于独立记录，不受此阈值影响。' },
  {
    key: 'apnea',
    label: '暂停',
    desc: '连续无声超过该时长、随后由鼾声或呼吸声收口时判为一次疑似暂停（10–30 秒，默认 15 秒）。仅供参考，不构成医疗诊断。',
  },
];

function cachePath(name: string): string {
  const dir = FileSystem.cacheDirectory || '';
  return dir.endsWith('/') ? `${dir}${name}` : `${dir}/${name}`;
}

/** 永久目录（对应原生 filesDir）：系统清理缓存时不会动这里 */
function docPath(name: string): string {
  const dir = FileSystem.documentDirectory || '';
  return dir.endsWith('/') ? `${dir}${name}` : `${dir}/${name}`;
}

// 录音文件可能被保留期清理逻辑删掉；播放前用于校验文件是否仍存在。
async function recordingExists(uri: string): Promise<boolean> {
  try {
    const info = await FileSystem.getInfoAsync(uri);
    return !!info.exists && !info.isDirectory;
  } catch {
    // 查询失败不等于文件不存在。返回 true 保留 URI，等真正播放失败时再提示，
    // 避免一次瞬时 I/O 异常把历史记录的录音关联永久清空。
    return true;
  }
}

export default function App() {
  // 安全区提供者：Android 半透明状态栏/手势条与 iOS 刘海都会返回真实 insets，
  // 标题不再叠到系统状态栏文字上（RN 自带 SafeAreaView 在 Android 上无效）。
  return (
    <SafeAreaProvider>
      <AppInner />
    </SafeAreaProvider>
  );
}

function AppInner() {
  const [screen, setScreen] = useState<Screen>('home');
  /** 详情页是从哪里进来的：返回时回到来源页，而不是永远退回历史记录 */
  const detailReturnScreenRef = useRef<Screen>('history');
  const [selectedSession, setSelectedSession] = useState<SleepSession | null>(null);
  /** 监测状态机 + 历史列表：reducer 是唯一真相源 */
  const [monitorState, dispatchMonitor] = useReducer(monitorReducer, initialMonitorState);
  /** reducer 状态的同步镜像：原生回调、停止结算等异步路径在同一 tick 内读最新值 */
  const monitorRef = useRef<MonitorState>(initialMonitorState);
  const sendMonitor = (action: MonitorAction): MonitorState => {
    const next = monitorReducer(monitorRef.current, action);
    // reducer 判重入：重复 start/stop 返回同一个状态对象，不派发、不重渲染
    if (next === monitorRef.current) return next;
    monitorRef.current = next;
    dispatchMonitor(action);
    return next;
  };
  /** 历史记录完成首次加载/恢复前，不能把空数组或半成品写回存储 */
  const [sessionsHydrated, setSessionsHydrated] = useState(false);
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [volumeDb, setVolumeDb] = useState(-100);
  const [maxVolumeDb, setMaxVolumeDb] = useState(-100);
  const [snoreThreshold, setSnoreThreshold] = useState(DEFAULT_SNORE_CONFIDENCE);
  const [grindThreshold, setGrindThreshold] = useState(DEFAULT_GRIND_CONFIDENCE);
  const [talkThreshold, setTalkThreshold] = useState(DEFAULT_TALK_CONFIDENCE);
  const [apneaThreshold, setApneaThreshold] = useState(DEFAULT_APNEA_CONFIDENCE);
  // 是否录音：默认录完整晚再裁成有声片段；关闭后只识别、不写盘
  const [saveRecording, setSaveRecording] = useState(true);
  /** 是否连安静的部分也留着（默认只留有声音的片段，省空间也不占隐私） */
  const [keepFullRecording, setKeepFullRecording] = useState(false);
  /** 录音降噪：只处理保存的片段（80Hz 高通），识别仍用原始采样 */
  const [denoiseRecording, setDenoiseRecording] = useState(true);
  /** 稳态轰鸣抑制：风扇/空调这类整夜不停的机器声不再记为噪音事件（默认开启） */
  const [suppressRumble, setSuppressRumble] = useState(true);
  const [isSnoringNow, setIsSnoringNow] = useState(false);
  /** 实时识别到的声音文字（打鼾/磨牙/梦话/翻身/咳嗽声…），用于界面上「用文字标出来」 */
  const [currentSoundLabel, setCurrentSoundLabel] = useState('');
  const [isFallbackMode, setIsFallbackMode] = useState(false); // true = 使用 expo-av 降级，无 AI 模型
  const [audioStalled, setAudioStalled] = useState(false); // 监测中原生录音停摆：界面上如实提醒
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  // UI 只读派生值：计数与时长都来自 reducer 内的单一聚合状态，不再各存一份
  const sessions = monitorState.sessions;
  const isMonitoring = monitorState.phase === 'monitoring';
  const isBusy = monitorState.phase === 'starting' || monitorState.phase === 'stopping';
  const snoreCount = monitorState.counts.snore;
  const grindCount = monitorState.counts.grind;
  const talkCount = monitorState.counts.talk;
  const apneaCount = monitorState.counts.apnea;
  const turnCount = monitorState.counts.turn;
  const noiseCount = monitorState.counts.noise;
  const snoreSeconds = Math.floor(monitorState.totalsMs.snore / 1000);
  const grindSeconds = Math.floor(monitorState.totalsMs.grind / 1000);
  const talkSeconds = Math.floor(monitorState.totalsMs.talk / 1000);
  const apneaSeconds = Math.floor(monitorState.totalsMs.apnea / 1000);
  const turnSeconds = Math.floor(monitorState.totalsMs.turn / 1000);
  const noiseSeconds = Math.floor(monitorState.totalsMs.noise / 1000);
  // 「有声音的总时长」把所有声音都算进来：翻身和环境噪音也确实是房间里的声音，
  // 只是不计入质量评分。
  const totalSoundSeconds = Math.floor(
    (monitorState.totalsMs.snore +
      monitorState.totalsMs.grind +
      monitorState.totalsMs.talk +
      monitorState.totalsMs.turn +
      monitorState.totalsMs.noise +
      monitorState.ongoingMs) /
      1000
  );
  const hasSessionEvents =
    snoreCount + grindCount + talkCount + apneaCount + turnCount + noiseCount > 0;
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackPosMs, setPlaybackPosMs] = useState(0); // 当前播放位置（毫秒）
  const [playbackDurMs, setPlaybackDurMs] = useState(0); // 录音总时长（毫秒）
  const [clipEvents, setClipEvents] = useState<SoundEvent[]>([]); // 连播中的鼾声片段（UI 显示“x/N 段”）
  const [clipIndex, setClipIndex] = useState(-1); // 连播进行到的片段下标（-1 = 未在连播）
  const [isReady, setIsReady] = useState(false);
  const [latestRelease, setLatestRelease] = useState<LatestRelease | null>(null);
  const [updateCheckState, setUpdateCheckState] = useState<'idle' | 'checking' | 'available' | 'latest' | 'error'>('idle');
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [downloadStatus, setDownloadStatus] = useState('准备下载…');
  const [isSponsorVisible, setIsSponsorVisible] = useState(false);

  // 首次启动先展示隐私与用途说明，用户同意后再请求麦克风权限
  // （null = 启动加载中，false = 尚未同意，true = 已同意）
  const [privacyAccepted, setPrivacyAccepted] = useState<boolean | null>(null);
  const [themePref, setThemePref] = useState<ThemePreference>('system');
  const [thresholdTab, setThresholdTab] = useState<ThresholdTab>('snore'); // 设置页阈值分段切换
  // 计时圆盘直径按屏幕宽度推导：onLayout 反馈式取值会在窄屏/字体放大时把圆盘越算越小。
  const { width: windowWidth } = useWindowDimensions();
  const orbSize = Math.max(132, Math.min(224, windowWidth - 140));
  // 赞赏弹层：320 宽窄屏也要放得下二维码（弹层 + 遮罩各留 24 内边距）
  const sponsorQrSize = Math.max(168, Math.min(232, windowWidth - 144));

  const colorScheme = useColorScheme();
  const T = resolveTheme(colorScheme, themePref);
  // 主题对象是稳定常量；监测时每 300ms 都会重渲染，样式表不能跟着重建 129 个对象。
  const styles = useMemo(() => makeStyles(T), [T]);
  const sessionsRef = useRef<SleepSession[]>([]);
  /** 会话列表的唯一写入入口：同步 ref + reducer 派发，异步回调不会读到旧列表 */
  const applySessions = (next: SleepSession[]) => {
    sessionsRef.current = next;
    sendMonitor({ type: 'sessions/set', sessions: next });
  };

  const recordingRef = useRef<Recording | null>(null);
  const recordingUriRef = useRef<string>('');
  const recordingModeRef = useRef<'snore' | 'full' | undefined>(undefined);
  const useNativeMeterRef = useRef<boolean>(false);
  const soundRef = useRef<Sound | null>(null);
  /** soundRef 里当前加载的是哪一条录音；切会话后不能拿旧音频直接 seek */
  const loadedRecordingUriRef = useRef<string>('');
  /** 每次播放/停止递增：异步 createAsync 完成后发现已过期，必须卸载自己，不能污染新播放 */
  const playbackGenerationRef = useRef(0);
  const screenRef = useRef<Screen>(screen);
  screenRef.current = screen;
  // 连播模式状态机（ref 版本供异步状态回调读取，state 版本供 UI 渲染）
  const clipModeRef = useRef<boolean>(false);
  const clipListRef = useRef<SoundEvent[]>([]);
  const clipIdxRef = useRef<number>(-1);
  const monitorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 声音事件状态机（纯逻辑，见 src/logic/detector.ts，可用模拟数据单测） */
  const detectorRef = useRef<SoundEventDetector>(new SoundEventDetector());
  /** 自适应噪声底：用最近 10 分钟滑动 P10 估计环境底噪，驱动音量阈值 */
  const noiseFloorRef = useRef<NoiseFloorTracker>(new NoiseFloorTracker());
  /** 置信度平滑：快攻慢放 EMA，抑制单帧抖动，同时不吞掉短事件 */
  const confSmootherRef = useRef<ConfidenceSmoother>(new ConfidenceSmoother());
  /** 录音质量：覆盖率 / 削波 / 底噪 / 信噪比，停止时汇总进会话 */
  const qualityRef = useRef<SignalQualityMonitor>(new SignalQualityMonitor());
  /** 呼吸暂停状态机：带上限与呼吸声上下文，避免“安静一整晚”被误判为一次长暂停 */
  const apneaTrackerRef = useRef<ApneaTracker>(
    new ApneaTracker({ minSilenceMs: apneaMinSilenceMs(DEFAULT_APNEA_CONFIDENCE) })
  );
  const tickCountRef = useRef(0); // 监测循环计数，用于周期性落盘快照
  const lastSnapshotAtRef = useRef(0); // 上一次落盘时间：锁屏后没有定时器，改用时间触发
  const lastSnapshotCountRef = useRef(-1); // 上次落盘时的事件条数：没新增事件就不必重复写
  /** 快照写入串行链：保证 stop 的 clear 排在所有旧快照写入之后，不会“清完又被写回来” */
  const snapshotWriteChainRef = useRef<Promise<void>>(Promise.resolve());
  /** 进行中快照是否应存在：停止并成功落盘历史后置 false，用于回收迟到的快照写入 */
  const activeSnapshotShouldExistRef = useRef(false);
  /** 每次监测的唯一 token：迟到的旧快照写入只能删自己那一份，不能碰新会话 */
  const sessionTokenRef = useRef(0);
  const lastWindowIdRef = useRef<number>(-1); // YAMNet 推理窗口序号，避免同一结果被重复计帧
  const audioStalledRef = useRef(false); // 原生录音线程停过：报告要如实标成中断
  const startTimeRef = useRef<number>(0);
  const lastMeteringRef = useRef<number>(-100); // expo-av 回调方式的最新 metering 值
  const maxVolumeDbRef = useRef<number>(-100); // 本次监测最大音量
  /** 设置写入串行化：连续点阈值/开关时，避免并发读改写互相覆盖 */
  const settingsWriteRef = useRef<Promise<void>>(Promise.resolve());

  // 启动流程：加载设置 → 清理过期录音 → 加载历史 → 恢复中断会话 → 静默检查权限 → 检查更新
  // 注意：这里只「检查」麦克风权限而不「请求」，权限弹窗由用户同意隐私说明并点击开始时触发。
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const settingsRaw = await AsyncStorage.getItem(SETTINGS_KEY);
        if (settingsRaw) {
          const settings = JSON.parse(settingsRaw);
          if (typeof settings.snoreThreshold === 'number' && mounted) {
            setSnoreThreshold(Math.max(0.1, Math.min(0.9, settings.snoreThreshold)));
          }
          if (typeof settings.grindThreshold === 'number' && mounted) {
            setGrindThreshold(Math.max(0.1, Math.min(0.9, settings.grindThreshold)));
          }
          if (typeof settings.talkThreshold === 'number' && mounted) {
            setTalkThreshold(Math.max(0.1, Math.min(0.9, settings.talkThreshold)));
          }
          if (typeof settings.apneaThreshold === 'number' && mounted) {
            const apnea = Math.max(0.1, Math.min(0.9, settings.apneaThreshold));
            setApneaThreshold(apnea);
            apneaTrackerRef.current.setMinSilenceMs(apneaMinSilenceMs(apnea));
          }
          if (typeof settings.saveRecording === 'boolean' && mounted) {
            setSaveRecording(settings.saveRecording);
          }
          if (typeof settings.keepFullRecording === 'boolean' && mounted) {
            setKeepFullRecording(settings.keepFullRecording);
          }
          if (typeof settings.denoiseRecording === 'boolean' && mounted) {
            setDenoiseRecording(settings.denoiseRecording);
          }
          if (typeof settings.suppressRumble === 'boolean' && mounted) {
            setSuppressRumble(settings.suppressRumble);
          }
        }
      } catch (e) {
        console.warn('加载设置失败', e);
      }

      let accepted = false;
      try {
        const [consentRaw, prefRaw] = await Promise.all([
          AsyncStorage.getItem(CONSENT_KEY),
          AsyncStorage.getItem(THEME_PREF_KEY),
        ]);
        if (!mounted) return;
        accepted = consentRaw === 'true';
        setPrivacyAccepted(accepted);
        if (prefRaw === 'light' || prefRaw === 'dark' || prefRaw === 'system') {
          setThemePref(prefRaw);
        }
      } catch (e) {
        console.warn('读取偏好设置失败', e);
        if (mounted) setPrivacyAccepted(false);
      }

      // 先清理过期录音再加载会话：加载时会对账录音文件是否存在，
      // 顺序保证对账看到的是清理后的真实文件系统状态。
      await cleanOldRecordings();
      const sessionsLoaded = await loadSessions();
      const permitted = await hasMicPermission();
      // 必须在 loadSessions 之后：恢复的记录要叠加在历史之上
      await restoreActiveSession(sessionsLoaded);
      if (mounted) {
        setHasPermission(permitted);
        // 读取失败时不能把空数组写回存储，否则会把旧历史覆盖掉。
        // 此时保持未 hydrated，停止监测也不会落盘，下一次启动再读。
        setSessionsHydrated(sessionsLoaded);
        setIsReady(true);
        if (!sessionsLoaded) {
          Alert.alert(
            '历史记录读取失败',
            '为避免覆盖旧记录，本次不会写入历史存储。请重启应用后再试；本次监测仍会保留中断快照。'
          );
        } else if (accepted && !IS_STORE_BUILD) {
          // 未同意隐私说明前不访问 GitHub；同意后才自动检查更新。
          // 商店版本完全不联网（商店禁止应用内下载/安装 APK）。
          checkUpdate(false);
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const promptUpdate = (release: LatestRelease) => {
    Alert.alert(
      '发现新版本',
      `当前版本：${CURRENT_VERSION}\n最新版本：${release.version}\n\n是否立即下载更新？`,
      [
        { text: '稍后再说', style: 'cancel' },
        { text: '立即更新', onPress: () => startApkInstall(release) },
      ]
    );
  };

  const checkUpdate = async (interactive = false) => {
    // 商店版没有安装权限，检查更新只会误导用户，直接忽略
    if (IS_STORE_BUILD) return;
    if (interactive) setUpdateCheckState('checking');
    const release = await fetchLatestRelease();
    if (!release) {
      if (interactive) {
        setUpdateCheckState('error');
        Alert.alert('检查更新失败', '无法获取最新版本信息，请检查网络连接后重试。');
      }
      return;
    }
    setLatestRelease(release);
    const cmp = compareVersion(CURRENT_VERSION, release.version);
    if (cmp < 0) {
      setUpdateCheckState('available');
      // 仅在用户主动点击“检查更新”时弹窗；启动时自动检查只显示角标，避免打扰。
      if (interactive && release) {
        promptUpdate(release);
      }
    } else {
      setUpdateCheckState('latest');
      if (interactive) {
        Alert.alert('已是最新版本', `当前版本 ${CURRENT_VERSION} 已是最新。`);
      }
    }
  };

  const openBatterySettings = async () => {
    if (Platform.OS !== 'android') return;
    try {
      await IntentLauncher.startActivityAsync('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS');
    } catch {
      Linking.openSettings();
    }
  };

  /** 正在录制的兼容模式 m4a、历史记录仍引用的录音，不能被“清理缓存”删掉 */
  const collectProtectedUris = (): string[] =>
    [recordingUriRef.current, ...sessionsRef.current.map((s) => s.recordingUri)].filter(
      (uri): uri is string => typeof uri === 'string' && uri.length > 0
    );

  /** 应用内更新的薄编排层：下载/校验/清理/安装都交给 updater 服务 */
  const startApkInstall = async (release: LatestRelease) => {
    await downloadAndInstallApk(
      {
        downloadUrl: release.downloadUrl,
        expectedSize: release.size,
        checksumUrl: release.checksumUrl,
        protectedUris: collectProtectedUris(),
        handlers: {
          onDownloading: setIsDownloading,
          onProgress: setDownloadProgress,
          onStatus: setDownloadStatus,
        },
      },
      cleanOldRecordings
    );
  };

  const cancelDownload = () => {
    cancelActiveDownload();
    setIsDownloading(false);
    setDownloadProgress(0);
    setDownloadStatus('已取消下载');
  };

  // 清理超过保留期的录音文件，防止缓存无限增长。
  const cleanOldRecordings = async () => {
    // 旧版本录音在 cache/recordings，1.4.9 起改到 files/recordings（系统不会清缓存），
    // 两个目录都要扫，否则老文件永远删不掉。兼容模式的 m4a 默认落在 cache 根目录。
    const cacheRoot = FileSystem.cacheDirectory;
    const dirs = [
      docPath('recordings'),
      docPath('clips'),
      // 兼容模式（expo-audio）录音目录：Android 在 document/Audio，
      // iOS 在 document/ExpoAudio；旧版本可能落在 cache 下，一并扫描。
      docPath('Audio'),
      docPath('ExpoAudio'),
      cachePath('recordings'),
      cachePath('Audio'),
      cachePath('ExpoAudio'),
      cacheRoot,
    ].filter((dir): dir is string => !!dir);
    const now = Date.now();
    for (const recordingsDir of dirs) {
      try {
        const info = await FileSystem.getInfoAsync(recordingsDir);
        if (!info.exists || !info.isDirectory) continue;
        const entries = await FileSystem.readDirectoryAsync(recordingsDir);
        await Promise.all(
          entries.map(async (name) => {
            // 原生路径写 .wav；兼容模式（expo-audio）写 .m4a，可能落在
            // document/Audio、document/ExpoAudio、cache/Audio、cache/ExpoAudio 或 cache 根目录。
            // 只对这几处录音目录按扩展名清理，避免误删缓存里的其他文件。
            const isCompatibilityDir =
              recordingsDir === cacheRoot ||
              recordingsDir === docPath('Audio') ||
              recordingsDir === docPath('ExpoAudio') ||
              recordingsDir === cachePath('Audio') ||
              recordingsDir === cachePath('ExpoAudio');
            const isTarget =
              name.endsWith('.wav') || (isCompatibilityDir && name.endsWith('.m4a'));
            if (!isTarget) return;
            try {
              const fileUri = recordingsDir.endsWith('/') ? `${recordingsDir}${name}` : `${recordingsDir}/${name}`;
              const fileInfo = await FileSystem.getInfoAsync(fileUri);
              // modificationTime 的单位在 expo-file-system 各平台/版本间不一致（秒或毫秒），
              // 交由 isRecordingExpired 归一化后再与保留期比较，避免误删当天录音。
              if (
                fileInfo.exists &&
                fileInfo.modificationTime &&
                isRecordingExpired(fileInfo.modificationTime, now, MAX_RECORDING_AGE_MS)
              ) {
                await FileSystem.deleteAsync(fileInfo.uri, { idempotent: true });
              }
            } catch {
              // ignore
            }
          })
        );
      } catch (e) {
        console.warn('清理旧录音失败', e);
      }
    }
  };

  const loadSessions = async (): Promise<boolean> => {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (!Array.isArray(parsed)) {
          console.warn('历史记录格式异常，保留原存储不覆盖');
          return false;
        }
        // 兼容旧数据：新版本字段不存在时补默认值，避免 NaN / undefined 直接进 UI
        const normalized = (parsed as SleepSession[]).map((s) => ({
          ...s,
          durationSeconds: s.durationSeconds || 1,
          snoreCount: s.snoreCount ?? 0,
          grindCount: s.grindCount ?? 0,
          talkCount: s.talkCount ?? 0,
          apneaCount: s.apneaCount ?? 0,
          turnCount: s.turnCount ?? 0,
          noiseCount: s.noiseCount ?? 0,
          totalSnoreSeconds: s.totalSnoreSeconds ?? 0,
          totalGrindSeconds: s.totalGrindSeconds ?? 0,
          totalTalkSeconds: s.totalTalkSeconds ?? 0,
          totalApneaSeconds: s.totalApneaSeconds ?? 0,
          totalTurnSeconds: s.totalTurnSeconds ?? 0,
          totalNoiseSeconds: s.totalNoiseSeconds ?? 0,
          qualityScore: s.qualityScore ?? 100,
          apneaRisk: s.apneaRisk ?? 'low',
          intensityBreakdown: s.intensityBreakdown ?? { mild: 0, moderate: 0, severe: 0 },
          eventsTruncated: s.eventsTruncated ?? false,
          events: (Array.isArray(s.events) ? s.events : []).map((e) => ({
            ...e,
            type: e.type || 'snore',
            intensity: e.intensity,
          })),
        }));
        // 校验录音文件是否仍存在：私有目录也可能被用户/清理逻辑删除，
        // 失效的 recordingUri 在此清空，避免详情页显示无法播放的按钮。
        const reconciled = await Promise.all(
          normalized.map(async (s) => {
            if (!s.recordingUri) return s;
            if (await recordingExists(s.recordingUri)) return s;
            return { ...s, recordingUri: undefined };
          })
        );
        reconciled.sort((a, b) => b.startTime - a.startTime);
        // 启动阶段紧接着 restoreActiveSession 要用它去重和落盘，
        // applySessions 会同步更新 ref，不能等 React effect 下一帧才更新。
        applySessions(reconciled);
      }
      return true;
    } catch (e) {
      console.warn('加载历史失败，保留原存储不覆盖', e);
      return false;
    }
  };

  /**
   * 恢复上次未正常结束的监测会话（P0 修复）。
   *
   * 旧版只在「停止监测」时才把事件写入存储，应用被杀 / 手机重启 / 系统回收都会
   * 让整晚数据凭空消失。现在监测期间每约 30 秒写一次增量快照，启动时发现快照
   * 即恢复为一条历史记录，用户不再需要为“白录一晚”买单。
   */
  const restoreActiveSession = async (canPersist: boolean) => {
    try {
      const raw = await AsyncStorage.getItem(ACTIVE_SESSION_KEY);
      if (!raw) return;
      const snap = JSON.parse(raw) as {
        startTime?: number;
        lastElapsedMs?: number;
        events?: SoundEvent[];
        eventsTruncated?: boolean;
        recordingUri?: string;
        recordingMode?: 'snore' | 'full';
        audioQuality?: AudioQuality;
      };
      const startTime = typeof snap.startTime === 'number' ? snap.startTime : 0;
      const lastElapsedMs = typeof snap.lastElapsedMs === 'number' ? snap.lastElapsedMs : 0;
      const events: SoundEvent[] = Array.isArray(snap.events) ? snap.events : [];
      // 不足 1 分钟的碎片不值得占用一条历史记录；快照也一并清掉
      if (!startTime || lastElapsedMs < 60_000) {
        await AsyncStorage.removeItem(ACTIVE_SESSION_KEY).catch(() => {});
        return;
      }

      // 原生 header 线程每 15 秒会回写一次 WAV 头，崩溃前通常已经能播放；
      // 不要无条件删掉整晚录音。即使末尾缺几秒，也比直接丢音频好。
      const recordingUri =
        snap.recordingUri && (await recordingExists(snap.recordingUri))
          ? snap.recordingUri
          : undefined;

      const session = summarizeSession({
        startTime,
        endTime: startTime + lastElapsedMs,
        events,
        recordingUri,
        // 裁剪完成后的快照会明确写 snore；旧快照没有该字段时按未裁剪整晚 WAV 处理。
        recordingMode: recordingUri
          ? snap.recordingMode === 'snore'
            ? 'snore'
            : 'full'
          : undefined,
        eventsTruncated: snap.eventsTruncated,
        // 兼容旧快照：字段缺失或结构异常时忽略，不能让恢复流程失败
        audioQuality:
          snap.audioQuality &&
          (snap.audioQuality.level === 'good' ||
            snap.audioQuality.level === 'fair' ||
            snap.audioQuality.level === 'poor') &&
          Array.isArray(snap.audioQuality.issues)
            ? snap.audioQuality
            : undefined,
        interrupted: true,
      });
      // 极端情况下快照和已落盘会话会指向同一次监测：按 id 去重，别生成两条一样的历史。
      const existingIndex = sessionsRef.current.findIndex((s) => s.id === session.id);
      let next = sessionsRef.current;
      if (existingIndex < 0) {
        next = [session, ...sessionsRef.current].slice(0, MAX_PERSISTED_SESSIONS);
      } else if (!next[existingIndex].recordingUri && recordingUri) {
        next = next.map((s, i) =>
          i === existingIndex
            ? {
                ...s,
                recordingUri,
                recordingMode: snap.recordingMode === 'snore' ? 'snore' : 'full',
                interrupted: true,
              }
            : s
        );
      }
      applySessions(next);

      // 先落盘成功再删快照：否则应用在这两步之间被杀会同时丢会话和快照。
      // 历史加载失败时 canPersist=false，保留快照，下一次启动还能再恢复。
      if (canPersist) {
        try {
          await persistSessions(next);
          await AsyncStorage.removeItem(ACTIVE_SESSION_KEY);
        } catch (e) {
          console.warn('恢复会话写盘失败，保留快照', e);
        }
      }

      if (existingIndex < 0) {
        Alert.alert(
          '已恢复中断的监测',
          `检测到上次监测未正常结束，已恢复 ${events.length} 条事件（时长 ${formatDuration(
            Math.floor(lastElapsedMs / 1000)
          )}）。${
            recordingUri
              ? '中断前的录音已保留，末尾可能缺少最后几秒。'
              : '本次没有可回放的录音。'
          }`
        );
      }
    } catch (e) {
      console.warn('恢复进行中的会话失败', e);
    }
  };

  /** 写入进行中会话的增量快照（约 30 秒一次）；force 用于停止过程中裁剪完成后补一份最终快照 */
  const writeActiveSnapshot = (lastElapsedMs: number, force = false): Promise<void> => {
    // 停止监测后（包括清空快照之后）绝不能再写：否则下一次启动会把同一条会话
    // 当成“中断的会话”恢复一份副本，还会把刚录好的 WAV 关联到两条记录上。
    // force 只给 stop 里的裁剪收尾使用，此时状态机的 phase 已经是 stopping。
    const phase = monitorRef.current.phase;
    if ((phase === 'idle' || phase === 'stopping') && !force) return Promise.resolve();
    const token = sessionTokenRef.current;
    const startAt = startTimeRef.current;
    let serialized: string;
    try {
      // 在入队时冻结数据：真正写盘时事件表可能已经被下一次监测改写。
      serialized = JSON.stringify({
        sessionToken: token,
        startTime: startAt,
        lastElapsedMs,
        events: monitorRef.current.events,
        eventsTruncated: monitorRef.current.eventsTruncated,
        recordingUri: recordingUriRef.current || undefined,
        recordingMode: recordingModeRef.current,
        // 崩溃恢复后仍能显示录音质量结论；无法评估时为 undefined，不影响恢复
        audioQuality: qualityRef.current.summary(
          lastElapsedMs,
          noiseFloorRef.current.currentFloorDb
        ),
      });
    } catch (e) {
      console.warn('序列化监测快照失败', e);
      return Promise.resolve();
    }
    const job = snapshotWriteChainRef.current.then(async () => {
      try {
        await AsyncStorage.setItem(ACTIVE_SESSION_KEY, serialized);
        // 如果历史已经成功落盘（activeSnapshotShouldExist=false），把这份迟到的旧快照删掉。
        // 只能删 token/startTime 对得上的那一份，绝不能误删下一次监测的快照。
        if (activeSnapshotShouldExistRef.current) return;
        const current = await AsyncStorage.getItem(ACTIVE_SESSION_KEY);
        if (!current) return;
        let stale: any = null;
        try {
          stale = JSON.parse(current);
        } catch {
          return;
        }
        const sameSession =
          stale?.sessionToken === token ||
          (stale?.sessionToken === undefined && stale?.startTime === startAt);
        if (sameSession) {
          await AsyncStorage.removeItem(ACTIVE_SESSION_KEY);
        }
      } catch (e) {
        console.warn('写入监测快照失败', e);
      }
    });
    // 链本身不能因为某次写失败而断掉。
    snapshotWriteChainRef.current = job.catch(() => {});
    return snapshotWriteChainRef.current;
  };

  const clearActiveSnapshot = async () => {
    // 排在进行中快照写入之后：否则旧写入可能在 clear 之后才落盘，把快照又写回来。
    const job = snapshotWriteChainRef.current.then(async () => {
      try {
        await AsyncStorage.removeItem(ACTIVE_SESSION_KEY);
      } catch (e) {
        console.warn('清理监测快照失败', e);
      }
    });
    snapshotWriteChainRef.current = job.catch(() => {});
    await snapshotWriteChainRef.current;
  };

  /** 历史记录的唯一落盘入口；停止监测时显式 await，避免快照先删、会话还没写进去 */
  const persistSessions = async (list: SleepSession[]) => {
    await AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(list.slice(0, MAX_PERSISTED_SESSIONS))
    );
  };

  /** 合并写入设置，避免某个入口漏字段时把其它偏好覆盖掉；连续写入按顺序执行 */
  const updateStoredSettings = (patch: Record<string, unknown>): Promise<void> => {
    const run = settingsWriteRef.current.catch(() => undefined).then(async () => {
      let settings: Record<string, unknown> = {};
      try {
        const raw = await AsyncStorage.getItem(SETTINGS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            settings = parsed;
          }
        }
      } catch (e) {
        console.warn('读取已有设置失败，按空设置合并', e);
      }
      await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...settings, ...patch }));
    });
    settingsWriteRef.current = run.catch(() => undefined);
    return run;
  };

  const saveSettings = async (
    nextSnore: number,
    nextGrind: number,
    nextTalk: number,
    nextApnea: number
  ) => {
    // 阈值同步给原生判定状态机，保证设置页与实际判定一致
    apneaTrackerRef.current.setMinSilenceMs(apneaMinSilenceMs(nextApnea));
    if (useNativeMeterRef.current && AudioMeter?.setThresholds) {
      try {
        await AudioMeter.setThresholds(nextSnore, nextGrind, nextTalk);
      } catch (e) {
        console.warn('监测中同步阈值到原生模块失败', e);
      }
    }
    try {
      await updateStoredSettings({
        snoreThreshold: nextSnore,
        grindThreshold: nextGrind,
        talkThreshold: nextTalk,
        apneaThreshold: nextApnea,
        // 合并写入仍显式带上所有偏好，避免任何入口漏字段
        saveRecording,
        keepFullRecording,
        denoiseRecording,
        suppressRumble,
      });
    } catch (e) {
      console.warn('保存设置失败', e);
    }
  };

  /** 切换「保存录音」偏好：合并写入设置，避免覆盖阈值字段 */
  const applySaveRecordingPref = async (value: boolean) => {
    setSaveRecording(value);
    try {
      await updateStoredSettings({ saveRecording: value });
    } catch (e) {
      console.warn('保存录音偏好失败', e);
    }
  };

  /** 切换「保留整晚原始录音」：默认只留有声音的片段 */
  const applyKeepFullPref = async (value: boolean) => {
    setKeepFullRecording(value);
    try {
      await updateStoredSettings({ keepFullRecording: value });
    } catch (e) {
      console.warn('保存录音偏好失败', e);
    }
  };

  /** 切换录音降噪：只影响保存的音频，不影响打鼾判定 */
  const applyDenoisePref = async (value: boolean) => {
    setDenoiseRecording(value);
    try {
      await updateStoredSettings({ denoiseRecording: value });
    } catch (e) {
      console.warn('保存降噪偏好失败', e);
    }
    if (useNativeMeterRef.current && AudioMeter?.setDenoise) {
      try {
        await AudioMeter.setDenoise(value);
      } catch (e) {
        console.warn('切换原生降噪失败', e);
      }
    }
  };

  /** 切换「风扇空调轰鸣抑制」：只影响噪音记录，不影响打鼾/梦话/磨牙判定 */
  const applySuppressRumblePref = async (value: boolean) => {
    setSuppressRumble(value);
    try {
      await updateStoredSettings({ suppressRumble: value });
    } catch (e) {
      console.warn('保存轰鸣抑制偏好失败', e);
    }
  };

  /** 静默检查麦克风权限，不弹窗（启动时用） */
  const hasMicPermission = async (): Promise<boolean> => {
    try {
      if (Platform.OS === 'android') {
        const perm = PermissionsAndroid.PERMISSIONS.RECORD_AUDIO;
        if (!perm) return false;
        return await PermissionsAndroid.check(perm);
      }
      const { status } = await Audio.getPermissionsAsync();
      return status === 'granted';
    } catch (e) {
      console.warn('检查麦克风权限失败', e);
      return false;
    }
  };

  const checkPermission = async (): Promise<boolean> => {
    try {
      if (Platform.OS === 'android') {
        const perm = PermissionsAndroid.PERMISSIONS.RECORD_AUDIO;
        if (!perm) {
          Alert.alert('权限错误', '无法获取录音权限常量，请检查系统版本。');
          return false;
        }
        const result = await PermissionsAndroid.request(perm, {
          title: '需要录音权限',
          message: '睡眠监测需要访问麦克风以录制鼾声、磨牙等声音。录音与分析全部在本机完成，不会上传。',
          buttonNeutral: '稍后询问',
          buttonNegative: '取消',
          buttonPositive: '允许',
        });
        return result === PermissionsAndroid.RESULTS.GRANTED;
      } else {
        const { status } = await Audio.requestPermissionsAsync();
        return status === 'granted';
      }
    } catch (e) {
      console.error('权限请求失败', e);
      Alert.alert('权限请求失败', '请在系统设置中手动允许麦克风权限。');
      return false;
    }
  };

  /**
   * Android 13+ 需要运行时申请通知权限，否则前台服务的「监测中」通知不会显示，
   * 用户看不到应用仍在录音，既缺安全感也会误以为已经停止。
   */
  const requestNotificationPermission = async () => {
    if (Platform.OS !== 'android') return;
    if (typeof Platform.Version === 'number' && Platform.Version < 33) return;
    try {
      const perm = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
      if (!perm) return;
      const status = await PermissionsAndroid.check(perm);
      if (status) return;
      await PermissionsAndroid.request(perm, {
        title: '显示「监测中」通知',
        message: '用于在息屏/后台时显示监测状态，避免系统静默停止录音。',
        buttonNegative: '暂不',
        buttonPositive: '允许',
      });
    } catch (e) {
      console.warn('申请通知权限失败', e);
    }
  };

  const setupAudioMode = async () => {
    try {
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
        staysActiveInBackground: true,
        interruptionModeIOS: InterruptionModeIOS.DoNotMix,
        interruptionModeAndroid: InterruptionModeAndroid.DoNotMix,
        shouldDuckAndroid: false,
        playThroughEarpieceAndroid: false,
      });
    } catch (e) {
      console.warn('设置音频模式失败', e);
    }
  };

  const startMonitoring = async () => {
    // 防重入：状态机不在 idle（starting/monitoring/stopping）或原生引用仍活跃都直接返回。
    // 状态机在 sendMonitor 里同步更新 ref，双击的第二次调用会读到 starting。
    if (!canStartMonitoring(monitorRef.current.phase) || useNativeMeterRef.current || recordingRef.current) {
      return;
    }
    if (!sessionsHydrated) {
      Alert.alert('历史记录未加载', '请重启应用后再开始监测，以免覆盖旧记录。');
      return;
    }
    sendMonitor({ type: 'start/begin' });
    let permitted = false;
    try {
      permitted = await checkPermission();
    } catch {
      permitted = false;
    }
    setHasPermission(permitted);
    if (!permitted) {
      Alert.alert('需要麦克风权限', '请在系统设置中允许本应用使用麦克风，否则无法录音。');
      sendMonitor({ type: 'start/failed' });
      return;
    }

    // 存储空间预检：整晚 WAV 录音约 115MB/小时；不保存录音时不占这份空间，无需预检
    if (saveRecording) {
      try {
        const freeBytes = await FileSystem.getFreeDiskStorageAsync();
        if (freeBytes < MIN_FREE_STORAGE_BYTES) {
          Alert.alert('存储空间不足', '剩余空间不足 1.5GB，可能无法保存整晚录音，请先在设置页清理缓存。');
          sendMonitor({ type: 'start/failed' });
          return;
        }
      } catch {
        // 预检失败不影响启动
      }
    }

    try {
      await setupAudioMode();

      // 优先使用原生 AudioMeter 模块（Android），失败时自动降级到 expo-av
      let nativeStarted = false;
      if (Platform.OS === 'android' && AudioMeter) {
        try {
          // 把 JS 设置页里的阈值同步给原生模块，保证两端判定一致
          try {
            // 呼吸暂停判定由 JS 根据连续无声时长计算，原生模块只需打鼾/磨牙/梦话阈值
            await AudioMeter.setThresholds(snoreThreshold, grindThreshold, talkThreshold);
          } catch (thresholdErr) {
            console.warn('同步阈值到原生模块失败', thresholdErr);
          }
          try {
            if (AudioMeter.setDenoise) {
              await AudioMeter.setDenoise(denoiseRecording);
            }
          } catch (denoiseErr) {
            console.warn('同步降噪设置到原生模块失败', denoiseErr);
          }
          // 原生模块：用 AudioRecord 录音 + YAMNet 模型实时推理
          const recordingUri = await AudioMeter.startRecording(saveRecording);
          recordingUriRef.current = recordingUri;
          useNativeMeterRef.current = true;
          nativeStarted = true;
          setIsFallbackMode(false);
        } catch (nativeErr) {
          console.warn('原生 AudioMeter 启动失败，降级到 expo-av', nativeErr);
          useNativeMeterRef.current = false;
          setIsFallbackMode(true);
          // 原生模块可能已部分初始化资源，尝试释放避免泄漏。
          try {
            await AudioMeter.stopRecording();
          } catch {
            // ignore
          }
        }
      }
      if (!nativeStarted) {
        useNativeMeterRef.current = false;
        setIsFallbackMode(true);
        // 兼容模式（iOS / 原生启动失败）必须依赖 expo-av 写临时 m4a 才能拿到 metering。
        // 用户关闭「保存录音」时不能偷偷整晚写文件，直接说明限制并停止启动。
        if (!saveRecording) {
          Alert.alert(
            '兼容模式需要开启录音',
            '当前设备无法使用原生实时检测。兼容模式必须写入临时录音才能读取音量，请先在设置中开启「保存录音」，或更换 Android 设备。'
          );
          setIsFallbackMode(false);
          deactivateKeepAwake('monitor').catch(() => {});
          sendMonitor({ type: 'start/failed' });
          return;
        }
        lastMeteringRef.current = -100;
        // 兼容模式没有前台服务兜底，只能靠屏幕常亮维持采集——代价是整晚亮屏、
        // 费电且晃眼，所以只在降级时使用；正常（原生）路径绝不这样。
        await activateKeepAwakeAsync('monitor').catch(() => {});
        // expo-av 回退方案：用 onRecordingStatusUpdate 回调获取 metering（比 getStatusAsync 更可靠）
        const recordingOptions: RecordingOptions = {
          isMeteringEnabled: true,
          android: {
            extension: '.m4a',
            outputFormat: Audio.AndroidOutputFormat.MPEG_4,
            audioEncoder: Audio.AndroidAudioEncoder.AAC,
            sampleRate: 44100,
            numberOfChannels: 1,
            bitRate: 64000,
          },
          ios: {
            extension: '.m4a',
            outputFormat: Audio.IOSOutputFormat.MPEG4AAC,
            audioQuality: Audio.IOSAudioQuality.HIGH,
            sampleRate: 44100,
            numberOfChannels: 1,
            bitRate: 64000,
            linearPCMBitDepth: 16,
            linearPCMIsBigEndian: false,
            linearPCMIsFloat: false,
          },
          web: {
            mimeType: 'audio/webm',
            bitsPerSecond: 64000,
          },
        };
        const { recording } = await Audio.Recording.createAsync(
          recordingOptions,
          (status) => {
            // onRecordingStatusUpdate 回调：比 getStatusAsync 更可靠地获取 metering
            if (status.isRecording && typeof (status as any).metering === 'number') {
              lastMeteringRef.current = (status as any).metering;
            }
          },
          CHUNK_MS,
        );
        recordingRef.current = recording;
        recordingUriRef.current = recording.getURI() || '';
      }

      startTimeRef.current = Date.now();
      sessionTokenRef.current += 1;
      activeSnapshotShouldExistRef.current = true;
      recordingModeRef.current = recordingUriRef.current ? 'full' : undefined;
      setElapsedSeconds(0);
      setVolumeDb(-100);
      detectorRef.current.reset();
      // 每场监测重新校准底噪与置信度平滑，绝不能把上一晚的环境状态带进来
      noiseFloorRef.current.reset();
      confSmootherRef.current.reset();
      qualityRef.current.reset();
      maxVolumeDbRef.current = -100;
      apneaTrackerRef.current.reset();
      apneaTrackerRef.current.setMinSilenceMs(apneaMinSilenceMs(apneaThreshold));
      tickCountRef.current = 0;
      lastSnapshotAtRef.current = 0;
      lastWindowIdRef.current = -1;
      audioStalledRef.current = false;
      setAudioStalled(false);
      lastSnapshotCountRef.current = -1;
      setMaxVolumeDb(-100);
      // 事件表与计数归零交给 reducer，UI 的计数/时长随之派生
      sendMonitor({ type: 'start/session-reset' });
      // 立即写一份快照，即使刚启动就崩溃也有据可查（starting 阶段允许写）
      await writeActiveSnapshot(0);
      // Android 13+：申请通知权限，让「监测中」通知可见
      requestNotificationPermission();

      // 用递归 setTimeout 替代 setInterval，避免 async monitorLoop 调用重叠
      const runLoop = async () => {
        await monitorLoop();
        tickCountRef.current += 1;
        // 原生路径的 applyNativeResult 已按「事件变化或 5 分钟」落盘；
        // 只有 expo-av 兼容模式没有那条推送，才靠定时器每约 30 秒写一次快照。
        if (
          !useNativeMeterRef.current &&
          tickCountRef.current % ACTIVE_SNAPSHOT_TICKS === 0
        ) {
          writeActiveSnapshot(Date.now() - startTimeRef.current);
        }
        if (monitorTimerRef.current !== null) {
          monitorTimerRef.current = setTimeout(runLoop, CHUNK_MS);
        }
      };
      monitorTimerRef.current = setTimeout(runLoop, CHUNK_MS);
      sendMonitor({ type: 'start/succeeded' });
    } catch (e) {
      console.error('开始录音失败', e);
      Alert.alert('启动失败', String(e));
      // 启动失败时可能已经拉起原生录音/前台服务；必须先收尾，否则麦克风会一直占用，
      // 而且入口 guard 会让用户无法再次启动。
      sendMonitor({ type: 'start/failed' });
      activeSnapshotShouldExistRef.current = false;
      try {
        if (useNativeMeterRef.current && AudioMeter) {
          await AudioMeter.stopRecording();
        } else if (recordingRef.current) {
          await recordingRef.current.stopAndUnloadAsync();
        }
      } catch (cleanupErr) {
        console.warn('启动失败后清理录音资源失败', cleanupErr);
      }
      useNativeMeterRef.current = false;
      recordingRef.current = null;
      recordingUriRef.current = '';
      recordingModeRef.current = undefined;
      setIsFallbackMode(false);
      deactivateKeepAwake('monitor').catch(() => {});
    }
  };

  /**
   * 处理一帧原生结果：分类、事件累积、暂停筛查。
   *
   * 这帧可能来自前台轮询，也可能来自原生主动推送（锁屏后 JS 定时器会被 RN 暂停，
   * 见 JavaTimerManager.onHostPause）。两条路都按 windowId 去重，同一帧不会计两次。
   */
  const applyNativeResult = (result: any) => {
    // 停止监测后（含 stopping 阶段）桥接里可能还有排队帧：丢掉，否则会在会话已结算后
    // 又改事件，甚至把刚清掉的快照写回来。
    const phase = monitorRef.current.phase;
    if (phase === 'idle' || phase === 'stopping') return;
    try {
      const metering = typeof result.amplitudeDb === 'number' ? result.amplitudeDb : -100;
      const confs: Record<string, number> = result.confidences || {};
      const yamnetClass = typeof result.yamnetClass === 'string' ? result.yamnetClass : undefined;
      const windowId = typeof result.windowId === 'number' ? result.windowId : -1;
      const peakDb = typeof result.peakDb === 'number' ? result.peakDb : undefined;
      setVolumeDb(metering);
      if (metering > maxVolumeDbRef.current) {
        maxVolumeDbRef.current = metering;
        setMaxVolumeDb(metering);
      }
      // 原生那头发现 WAV 60 秒没长：录音在夜里断过（被系统掐掉/写盘失败）
      const now = Date.now();
      const sessionElapsed = now - startTimeRef.current;
      setElapsedSeconds(Math.floor(sessionElapsed / 1000));

      // 停摆标记必须在 windowId 去重之前检查：录音线程死掉后不会再有新帧，
      // 若放到下面去重之后，心跳 stalled 永远传不到 JS，报告不会标成中断。
      if (result.stalled === true && !audioStalledRef.current) {
        audioStalledRef.current = true;
        setAudioStalled(true);
      }

      // YAMNet 推理窗口 0.975s、轮询 300ms：同一推理结果只计一帧，避免帧统计失真。
      // 原生启动时 windowId 复位为 -1；有效帧必须 >=0，且用 <= 挡住乱序和旧会话迟到帧。
      if (!shouldAcceptNativeFrame(phase, windowId, lastWindowIdRef.current)) return;
      lastWindowIdRef.current = windowId;

      // 只有「新推理帧」才参与底噪/平滑/质量统计：轮询与推送会带来同一 windowId 的重复快照。
      const floor = noiseFloorRef.current.push(metering);
      const smoothed = confSmootherRef.current.push(confs);
      const sConf = smoothed.snoring ?? 0;
      const tClass = topEventClass(smoothed);
      const audibleMargin = floor.calibrated ? metering - floor.floorDb : 0;
      qualityRef.current.push({
        amplitudeDb: metering,
        peakDb,
        clipped: result.clipped === true,
        // 只有明显高于底噪的帧才参与 SNR 平均；整晚大部分静音帧会把均值拖成 0。
        snrDb: floor.calibrated && audibleMargin >= 10 ? audibleMargin : undefined,
      });

      // 帧级分类收敛到 src/logic/frame.ts：App 与「整晚模拟」测试用同一套规则。
      // 阈值取本次渲染的 state：轮询路径经 applyNativeResultRef 调用，闭包始终是最新一次渲染的。
      // 音量门槛随环境底噪自适应：安静房间能记到更轻的声音，空调房则自动抬高避免底噪刷屏。
      const adaptive = floor.calibrated ? adaptiveThresholds(floor.floorDb) : {};
      const flags = classifyFrame(
        { topClass: tClass, confidences: smoothed, amplitudeDb: metering, yamnetClass },
        {
          snore: snoreThreshold,
          grind: grindThreshold,
          talk: talkThreshold,
          turn: DEFAULT_TURN_CONFIDENCE,
          suppressRumble,
          ...adaptive,
        }
      );

      setIsSnoringNow(flags.loud);
      // 实时文字标注：让用户立刻看到「这一声被识别成了什么」，而不只是一个红点。
      const liveLabel = flags.snore
        ? '打鼾'
        : flags.grind
          ? '磨牙'
          : flags.talk
            ? '梦话'
            : flags.turn
              ? '翻身'
              : flags.noise
                ? flags.soundLabel || '环境噪音'
                : '';
      setCurrentSoundLabel((prev) => (prev === liveLabel ? prev : liveLabel));
      // loud = 任意事件帧，用于锚定静音起点；
      // breath = 鼾声帧或异常呼吸音，用于「收口」一次疑似暂停（普通噪声不收口）。
      trackSilence({ loud: flags.loud || flags.apneaSound, breath: flags.breath }, sessionElapsed);
      const finished = detectorRef.current.push(sessionElapsed, flags, sConf, metering);
      if (finished) recordEvent(finished);
      updateNoiseTotals();

      // 锁屏后定时器停了，快照不能只靠 tick 计数：改成按时间落盘，
      // 这样半夜被系统杀掉也不会丢掉整晚的事件（最多 30 秒）。
      // 没有新事件时降到 5 分钟一次，避免整晚反复写同一份 JSON。
      const eventCount = monitorRef.current.events.length;
      if (
        eventCount !== lastSnapshotCountRef.current ||
        now - lastSnapshotAtRef.current >= 5 * 60_000
      ) {
        lastSnapshotAtRef.current = now;
        lastSnapshotCountRef.current = eventCount;
        writeActiveSnapshot(sessionElapsed);
      }
    } catch (e) {
      console.warn('处理原生监测结果异常', e);
    }
  };

  // 原生结果推送：锁屏后 JS 定时器会被 RN 暂停，这条桥接通道不受影响，
  // 否则整晚只在录音、事件一条都记不下来。
  const applyNativeResultRef = useRef<(r: any) => void>(() => {});
  useEffect(() => {
    applyNativeResultRef.current = applyNativeResult;
  });

  useEffect(() => {
    if (!AudioMeter) return;
    const sub = DeviceEventEmitter.addListener('AudioMeterResult', (r: any) => {
      if (!useNativeMeterRef.current) return;
      applyNativeResultRef.current(r);
    });
    // 原生前台服务异常（startForeground 失败等）由 Kotlin 回传，标记本次录音已中断。
    const errSub = DeviceEventEmitter.addListener('AudioMeterError', (message: string) => {
      console.warn('原生录音服务异常', message);
      if (!audioStalledRef.current) {
        audioStalledRef.current = true;
        setAudioStalled(true);
      }
    });
    return () => {
      sub.remove();
      errSub.remove();
    };
  }, []);

  const monitorLoop = async () => {
    // 原生模块路径：使用 YAMNet 多分类模型（前台走轮询，后台靠上面的事件推送）
    if (useNativeMeterRef.current && AudioMeter) {
      try {
        applyNativeResultRef.current(await AudioMeter.getLatestResult());
      } catch (e) {
        console.warn('原生监测循环异常', e);
      }
      return;
    }

    // expo-av 回退路径：从 onRecordingStatusUpdate 回调读取最新 metering
    const metering = lastMeteringRef.current;
    setVolumeDb(metering);
    if (metering > maxVolumeDbRef.current) {
      maxVolumeDbRef.current = metering;
      setMaxVolumeDb(metering);
    }

    const now = Date.now();
    const sessionElapsed = now - startTimeRef.current;
    setElapsedSeconds(Math.floor(sessionElapsed / 1000));

    // 兼容模式（模型加载失败）没有 YAMNet，分不清鼾声和别的声音。
    // 以前这里「响声即鼾声」，于是一整晚的风扇声、翻身声全被记成打鼾 —— 这是明确的误报。
    // 现在只显示音量，不生成任何声音事件（界面上有「仅检测音量」的提示）。
    setIsSnoringNow(false);
  };

  // 呼吸暂停检测（P0 修复）：判定逻辑收敛到 ApneaTracker，它带三道约束——
  //   1) 静音时长上限 60s：超长安静（用户离床、安静房间、闹钟响起）不再生成横跨整晚的假事件；
  //   2) 结束声音必须是呼吸类（鼾声/喘息），普通噪声、梦话、磨牙不收口；
  //   3) 静音开始前 5 分钟内必须出现过呼吸类声音，避免给不打鼾的用户凭空记暂停。
  // 粗略筛查，不构成医疗诊断。
  const trackSilence = (signal: { loud: boolean; breath: boolean }, sessionElapsed: number) => {
    const evt: ApneaEvent | null = apneaTrackerRef.current.onFrame(sessionElapsed, signal);
    if (!evt) return;
    const stored: SoundEvent = {
      start: evt.start,
      end: evt.end,
      duration: evt.duration,
      type: 'apnea',
      capped: evt.capped,
    };
    // 上限、计数、累计时长统一由 reducer 处理
    recordEvent(stored);
  };

  // 事件落定：写进事件表并累计（O(1)）。事件表、分类计数、分类时长都在 reducer 内一次更新。
  const recordEvent = (evt: SoundEvent) => {
    sendMonitor({ type: 'frame/event', event: evt });
  };

  /** 界面上的累计时长：已结束事件 + 进行中这一段（由 reducer 的 ongoingMs 驱动派生值） */
  const updateNoiseTotals = () => {
    sendMonitor({ type: 'frame/ongoing', ms: detectorRef.current.ongoingDurationMs });
  };

  const stopMonitoring = async () => {
    // 防重入：只有 monitoring 允许停止；stopping 中的重复点击被状态机忽略，不会双结算
    if (!canStopMonitoring(monitorRef.current.phase)) return;
    // 停止结算完成后要跳到本次报告。先记住目标，防止用户在结算期间点进历史/设置。
    let completedSessionId: string | null = null;
    // 先切到 stopping：之后任何迟到帧、任何快照写入都不会再影响这次会话
    sendMonitor({ type: 'stop/begin' });
    if (monitorTimerRef.current) {
      clearTimeout(monitorTimerRef.current);
      monitorTimerRef.current = null;
    }

    let uri: string | undefined;

    // 原生模块停止
    if (useNativeMeterRef.current && AudioMeter) {
      // 停之前再看一眼最新快照：手动停止时若录音线程早已停摆，
      // 这一次检查能把本次会话正确标成中断。读取失败不能阻止真正的停止。
      try {
        const latest = await AudioMeter.getLatestResult();
        if (latest?.stalled === true) audioStalledRef.current = true;
      } catch (e) {
        console.warn('停止前读取原生快照失败', e);
      }
      try {
        uri = (await AudioMeter.stopRecording()) || undefined;
      } catch (e) {
        console.error('原生停止录音失败', e);
      }
    } else {
      // expo-av 停止
      const recording = recordingRef.current;
      if (recording) {
        try {
          await recording.stopAndUnloadAsync();
          uri = recording.getURI() ?? undefined;
        } catch (e) {
          console.error('停止录音失败', e);
        } finally {
          recordingRef.current = null;
        }
      }
    }

    try {
      const endTime = Date.now();
      // stop 返回的路径才是本次最终可播放文件（兼容模式此时才拿得到 m4a）。
      // 先同步到 ref，最终快照和历史记录都用同一个 URI。
      recordingUriRef.current = uri || '';
      recordingModeRef.current = uri ? 'full' : undefined;

      // 收尾当前事件
      const lastEvent = detectorRef.current.flush();
      if (lastEvent) recordEvent(lastEvent);

      // 默认只留有声音的片段：把整晚录音裁成「鼾声 + 梦话 + 磨牙」，原始文件删掉。
      // 只裁鼾声会让梦话/磨牙在报告里有点击播放按钮却没有声音（用户实测反馈）。
      let recordingMode: 'snore' | 'full' | undefined = uri ? 'full' : undefined;
      if (uri && useNativeMeterRef.current && AudioMeter && !keepFullRecording) {
        try {
          const plan = planEventAudio(monitorRef.current.events);
          if (plan.ranges.length > 0) {
            const cut = await AudioMeter.cutSnoreAudio(uri, JSON.stringify(plan.ranges));
            if (cut) {
              const offsets = plan.offsets;
              sendMonitor({
                type: 'frame/replace-events',
                events: monitorRef.current.events.map((ev, i) =>
                  offsets[i] >= 0
                    ? { ...ev, playStart: offsets[i], playEnd: offsets[i] + (ev.end - ev.start) }
                    : ev
                ),
              });
              uri = cut;
              recordingMode = 'snore';
              recordingUriRef.current = cut;
              recordingModeRef.current = 'snore';
            }
          }
        } catch (e) {
          console.warn('裁剪有声片段失败，保留整晚录音', e);
        }
      }
      // 一晚上只有呼吸暂停（无声段）或什么事件都没有：整晚录音没有保留价值，直接删掉
      if (uri && !keepFullRecording && monitorRef.current.events.every((e) => e.type === 'apnea')) {
        try {
          await FileSystem.deleteAsync(uri, { idempotent: true });
        } catch {
          // ignore
        }
        uri = undefined;
        recordingMode = undefined;
        recordingUriRef.current = '';
        recordingModeRef.current = undefined;
      }

      // 停止过程中所有会改变录音/事件位置的操作都已完成，补一份最终快照。
      // 若应用在“裁剪完成、历史还没落盘”的窗口被杀，下次启动仍能拿到裁剪后的文件和 playStart。
      await writeActiveSnapshot(endTime - startTimeRef.current, true);

      // 统计口径集中在 summarizeSession（纯函数 + 单元测试），
      // 正常停止与崩溃恢复两条路径共用，避免口径漂移。
      const session = summarizeSession({
        startTime: startTimeRef.current,
        endTime,
        events: monitorRef.current.events,
        recordingUri: uri,
        recordingMode,
        eventsTruncated: monitorRef.current.eventsTruncated,
        // 录音质量：覆盖率/削波/底噪/信噪比，停止时一次性汇总
        audioQuality: qualityRef.current.summary(
          endTime - startTimeRef.current,
          noiseFloorRef.current.currentFloorDb
        ),
        // 录音线程中途停过：别让用户以为整晚都录到了
        interrupted: audioStalledRef.current || undefined,
      });

      // 先显式落盘，再删快照：否则应用在「sessions 已触发、effect 还没写」
      // 的瞬间被杀，会话和快照会一起消失。写盘失败则保留快照，下次启动还能恢复。
      const nextSessions = [session, ...sessionsRef.current].slice(
        0,
        MAX_PERSISTED_SESSIONS
      );
      completedSessionId = session.id;
      applySessions(nextSessions);
      if (sessionsHydrated) {
        await persistSessions(nextSessions);
        // 历史已经落盘成功，之后任何迟到的快照写入都应被回收。
        activeSnapshotShouldExistRef.current = false;
        await clearActiveSnapshot();
      } else {
        // 历史读取失败时不能拿当前内存列表覆盖旧存储；保留快照，重启后再恢复。
        console.warn('历史未成功加载，本次停止不写历史存储');
      }
    } catch (e) {
      console.error('停止监测失败', e);
      Alert.alert('保存失败', String(e));
    }

    useNativeMeterRef.current = false;
    recordingUriRef.current = '';
    recordingModeRef.current = undefined;
    tickCountRef.current = 0;
    apneaTrackerRef.current.reset();
    // 状态机回到 idle，事件表/计数/时长由 reducer 统一清零
    sendMonitor({ type: 'stop/finish' });
    setIsFallbackMode(false);
    setVolumeDb(-100);
    setMaxVolumeDb(-100);
    setIsSnoringNow(false);
    setElapsedSeconds(0);
    deactivateKeepAwake('monitor').catch(() => {});
    // 流程闭环：停止后直接进入本次报告，而不是让用户回到空白的首页再自己找。
    if (completedSessionId && screenRef.current === 'home') {
      const finished = sessionsRef.current.find((s) => s.id === completedSessionId);
      if (finished) {
        detailReturnScreenRef.current = 'home';
        setSelectedSession(finished);
        setPlaybackPosMs(0);
        setPlaybackDurMs(0);
        setScreen('detail');
      }
    }
  };

  const deleteSession = async (id: string) => {
    await stopPlayback();
    const loadedSound = soundRef.current;
    if (loadedSound) {
      try {
        await loadedSound.unloadAsync();
      } catch {
        // ignore
      }
      if (soundRef.current === loadedSound) {
        soundRef.current = null;
        loadedRecordingUriRef.current = '';
      }
    }
    const session = sessionsRef.current.find((s) => s.id === id);
    if (session?.recordingUri) {
      try {
        await FileSystem.deleteAsync(session.recordingUri, { idempotent: true });
      } catch (e) {
        console.warn('删除录音失败', e);
      }
    }
    // 同步 ref：用户删完立刻开始下一晚时，stopMonitoring 不能再用旧列表把已删记录写回来。
    applySessions(sessionsRef.current.filter((s) => s.id !== id));
  };

  const playRecording = async (uri: string, startMs?: number): Promise<boolean> => {
    // 给这次播放一个 generation。加载 createAsync 可能几百毫秒，期间用户可能返回/停止/
    // 点了另一条录音；旧请求完成后必须自己卸载，不能把音频挂到 soundRef 上继续响。
    const generation = ++playbackGenerationRef.current;
    const isCurrent = () =>
      playbackGenerationRef.current === generation && screenRef.current === 'detail';
    let loaded: Sound | null = null;
    try {
      // 录音存放在应用私有目录，可能已被保留期清理或用户删除。播放前先校验文件存在性，
      // 避免直接交给 ExoPlayer 抛出 FileNotFoundException。
      if (!(await recordingExists(uri))) {
        if (!isCurrent()) return false;
        // 清掉这条会话里失效的 recordingUri，UI 不再显示播放按钮。
        applySessions(
          sessionsRef.current.map((s) =>
            s.recordingUri === uri ? { ...s, recordingUri: undefined } : s
          )
        );
        if (selectedSession?.recordingUri === uri) {
          setSelectedSession((prev) => (prev ? { ...prev, recordingUri: undefined } : prev));
        }
        Alert.alert(
          '录音无法播放',
          '该录音文件已被清理（录音保留 3 天，或被手动删除/系统清理）。事件记录仍可查看，但无法回放音频。',
          [{ text: '知道了' }]
        );
        return false;
      }
      if (!isCurrent()) return false;
      const previous = soundRef.current;
      if (previous) {
        try {
          await previous.unloadAsync();
        } catch {
          // ignore
        }
        if (soundRef.current === previous) soundRef.current = null;
      }
      loadedRecordingUriRef.current = '';
      if (!isCurrent()) return false;
      const { sound } = await Audio.Sound.createAsync({ uri });
      if (!isCurrent()) {
        try {
          await sound.unloadAsync();
        } catch {
          // ignore
        }
        return false;
      }
      loaded = sound;
      soundRef.current = sound;
      loadedRecordingUriRef.current = uri;
      setIsPlaying(true);
      sound.setOnPlaybackStatusUpdate((status) => {
        if (!status.isLoaded) return;
        setPlaybackPosMs(status.positionMillis || 0);
        setPlaybackDurMs(status.durationMillis || 0);
        if (clipModeRef.current) {
          // 连播模式：位置到达当前片段终点就推进到下一段
          const clips = clipListRef.current;
          const idx = clipIdxRef.current;
          if (idx >= 0 && idx < clips.length) {
            const dur = status.durationMillis || 0;
            if (clipFinished(clips[idx], status.positionMillis || 0, dur || undefined)) {
              advanceClip();
            }
          }
          if (status.didJustFinish) {
            // 音频先于最后一个片段播完（文件截断/异常）：直接收尾，不悬挂“播放中”状态
            finishClips();
          }
          return;
        }
        if (status.didJustFinish) {
          setIsPlaying(false);
          setPlaybackPosMs(0);
        }
      });
      // 跳转到指定起始位置后播放
      if (startMs && startMs > 0) {
        await sound.setStatusAsync({ positionMillis: startMs, shouldPlay: true });
      } else {
        await sound.playAsync();
      }
      if (!isCurrent()) {
        // 播放启动期间用户已离开/停止/换了一条：卸载本次加载，不要盖住新播放。
        if (soundRef.current === sound) {
          soundRef.current = null;
          loadedRecordingUriRef.current = '';
        }
        try {
          await sound.unloadAsync();
        } catch {
          // ignore
        }
        return false;
      }
      return true;
    } catch (e) {
      console.error('播放失败', e);
      if (loaded) {
        try {
          await loaded.unloadAsync();
        } catch {
          // ignore
        }
      }
      if (soundRef.current === loaded) {
        soundRef.current = null;
        loadedRecordingUriRef.current = '';
      }
      if (generation === playbackGenerationRef.current) {
        setIsPlaying(false);
        setPlaybackPosMs(0);
        Alert.alert('播放失败', String(e));
      }
      return false;
    }
  };

  // —— 鼾声片段连播状态机 ————————————————————————————————
  // 退出连播模式并复位片段状态（不停止当前音频，供切换到整晚播放时复用）
  const endClipMode = () => {
    clipModeRef.current = false;
    clipIdxRef.current = -1;
    clipListRef.current = [];
    setClipIndex(-1);
    setClipEvents([]);
  };

  // 所有片段播完：停掉音频并复位“播放中”状态
  const finishClips = async () => {
    endClipMode();
    setIsPlaying(false);
    setPlaybackPosMs(0);
    if (soundRef.current) {
      try {
        await soundRef.current.stopAsync();
      } catch {
        // 已停止则忽略
      }
    }
  };

  // 推进到下一片段；已到末尾则整体收尾
  const advanceClip = async () => {
    const clips = clipListRef.current;
    const next = clipIdxRef.current + 1;
    if (next >= clips.length) {
      await finishClips();
      return;
    }
    clipIdxRef.current = next;
    setClipIndex(next);
    const sound = soundRef.current;
    if (!sound) {
      await finishClips();
      return;
    }
    try {
      await sound.setStatusAsync({ positionMillis: clipStartMs(clips[next]), shouldPlay: true });
    } catch (e) {
      console.warn('鼾声片段跳转失败', e);
    }
  };

  // 一键连播当晚所有鼾声片段
  const startClipPlayback = async () => {
    const sess = selectedSession;
    if (!sess?.recordingUri) return;
    // 裁剪文件模式只连播真正带 playStart 的鼾声；旧版本/超上限没音频的事件不能跳错位置。
    const clips = selectSnoreClips(sess.events, sess.recordingMode === 'snore');
    if (clips.length === 0) {
      Alert.alert(
        '暂无鼾声片段',
        sess.recordingMode === 'snore'
          ? '这晚保留的鼾声片段里没有可播放的音频（可能是旧版本只裁了鼾声，或片段超过 45 分钟上限）。'
          : '当晚未检测到打鼾事件，无法连播。'
      );
      return;
    }
    clipModeRef.current = true;
    clipListRef.current = clips;
    clipIdxRef.current = 0;
    setClipEvents(clips);
    setClipIndex(0);
    const playing = playRecording(sess.recordingUri, clipStartMs(clips[0]));
    // playRecording 会在同步阶段递增 generation；先记下本次请求，等它结束后再判断。
    // 如果期间用户已经开始另一段播放，旧请求失败时绝不能把新播放停掉。
    const requestGeneration = playbackGenerationRef.current;
    const started = await playing;
    // 加载失败（录音文件已被清理等）：仅当这次请求仍是最新时，回滚连播状态并停掉旧音频。
    if (!started && playbackGenerationRef.current === requestGeneration) {
      await stopPlayback();
    }
  };

  // 整晚播放按钮：整晚播放中则停止；空闲或连播中则从头整晚播放
  const toggleFullPlayback = async () => {
    const uri = selectedSession?.recordingUri;
    if (!uri) return;
    if (isPlaying && clipIndex < 0) {
      await stopPlayback();
      return;
    }
    endClipMode();
    const playing = playRecording(uri);
    const requestGeneration = playbackGenerationRef.current;
    const started = await playing;
    if (!started && playbackGenerationRef.current === requestGeneration) await stopPlayback();
  };

  // 跳转到事件时间点播放
  const seekToEvent = async (evt: SoundEvent) => {
    if (!selectedSession?.recordingUri) return;
    // 呼吸暂停本身是无声段：点了也不会有声音，直接说明清楚，别装作能播
    if (evt.type === 'apnea') {
      Alert.alert(
        '呼吸暂停是无声段',
        `这 ${(evt.duration / 1000).toFixed(1)} 秒里没有检测到声音。如果暂停结束后有鼾声/喘息，会单独记成一条，可以直接点那条回放。`
      );
      return;
    }
    // 片段模式里没有 playStart 的事件：旧版本只裁鼾声，或本次有声片段超过 45 分钟上限，
    // 或裁剪失败。不能一律甩锅给“旧版本”，否则用户会以为设置没生效。
    if (selectedSession.recordingMode === 'snore' && typeof evt.playStart !== 'number') {
      Alert.alert(
        '这条没有保留音频',
        '这晚只保留了部分有声片段：可能是旧版本只裁了鼾声，也可能是有声片段超过 45 分钟上限、后面的没裁。旧音频无法补回；想保留从头到尾的录音，下次监测前选「留整晚」。'
      );
      return;
    }
    // 手动点事件 = 退出连播：后续按整晚播放进度高亮。
    // 同时作废仍在 createAsync 的旧请求，避免它加载完成后盖掉这次 seek。
    endClipMode();
    const seekGeneration = ++playbackGenerationRef.current;
    const at = clipStartMs(evt);
    // 只有 soundRef 里加载的确实是这次会话的录音，才能直接 seek；
    // 否则会拿上一条会话的音频在错误的时间点播放。
    if (soundRef.current && loadedRecordingUriRef.current === selectedSession.recordingUri) {
      try {
        await soundRef.current.setStatusAsync({ positionMillis: at, shouldPlay: true });
        // seek 期间用户可能已经停止/换了一条：旧 seek 不能把 isPlaying 再设回 true。
        if (playbackGenerationRef.current !== seekGeneration) return;
        setIsPlaying(true);
        return;
      } catch (e) {
        console.warn('跳转失败，重新加载', e);
      }
    }
    // 直接 seek 失败后，若已有更新的播放请求，不要再补一次旧请求。
    if (playbackGenerationRef.current !== seekGeneration) return;
    const playing = playRecording(selectedSession.recordingUri, at);
    const requestGeneration = playbackGenerationRef.current;
    const started = await playing;
    if (!started && playbackGenerationRef.current === requestGeneration) await stopPlayback();
  };

  const stopPlayback = async () => {
    // 作废所有还在加载中的播放请求：否则 stop 之后它们才完成，又会在后台响起来。
    playbackGenerationRef.current += 1;
    endClipMode();
    setIsPlaying(false);
    setPlaybackPosMs(0);
    if (soundRef.current) {
      try {
        await soundRef.current.stopAsync();
      } catch {
        // 已停止/已卸载则忽略
      }
    }
  };

  // 切后台/息屏时不再停止监测：AudioForegroundService 会保持录音存活。
  // 组件真正卸载时（应用被杀死或页面关闭）再由下方 cleanup effect 收尾。
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        // 从系统设置里授权后回到 App：重新读一次，否则首页还挂着「未获得麦克风权限」
        hasMicPermission().then((ok) => setHasPermission(ok)).catch(() => {});
      }
      if (nextAppState === 'background' || nextAppState === 'inactive') {
        if (isMonitoring) {
          // 前台服务会持有麦克风并显示通知，用户回到前台时界面继续刷新即可。
          console.log('App moved to background while monitoring; foreground service keeps recording.');
        }
      }
    });
    return () => subscription.remove();
  }, [isMonitoring]);

  useEffect(() => {
    if (screen !== 'detail') {
      const staleSound = soundRef.current;
      stopPlayback()
        .catch(() => {})
        .then(async () => {
          if (staleSound && soundRef.current === staleSound) {
            soundRef.current = null;
            loadedRecordingUriRef.current = '';
            try {
              await staleSound.unloadAsync();
            } catch {
              // ignore
            }
          }
        });
    }
  }, [screen]);

  // Android 返回键 / 全面屏返回手势：按页面层级逐级后退，
  // 首页与隐私页不拦截（交给系统默认行为 = 退出应用）。
  // 此前未注册 hardwareBackPress 监听，导致返回手势/返回键在任何页面都无效。
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (screen === 'detail') {
        setScreen(detailReturnScreenRef.current);
        return true;
      }
      if (screen === 'history' || screen === 'settings') {
        setScreen('home');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [screen]);

  // sessions 变化时自动持久化；停止监测会显式 await 一次，这里负责删除/恢复等其它路径。
  // 必须等首次加载 + 中断恢复完成（sessionsHydrated）后再写，否则可能用空数组覆盖旧历史。
  // sessionsRef 由 applySessions 同步维护，这里不再重复赋值。
  useEffect(() => {
    if (!sessionsHydrated) return;
    persistSessions(sessions).catch((e) => {
      console.warn('保存历史记录失败', e);
    });
  }, [sessions, sessionsHydrated]);

  useEffect(() => {
    return () => {
      if (monitorTimerRef.current) clearTimeout(monitorTimerRef.current);
      if (useNativeMeterRef.current && AudioMeter) {
        AudioMeter.stopRecording().catch(() => {});
      }
      if (recordingRef.current) {
        recordingRef.current.stopAndUnloadAsync().catch(() => {});
      }
      if (soundRef.current) {
        soundRef.current.unloadAsync().catch(() => {});
      }
      deactivateKeepAwake('monitor').catch(() => {});
    };
  }, []);

  /** 隐私同意 / 主题偏好 / 首屏所需处理器（须在早返回之前定义） */
  const acceptPrivacy = () => {
    setPrivacyAccepted(true);
    AsyncStorage.setItem(CONSENT_KEY, 'true').catch((e) => console.warn('保存隐私同意状态失败', e));
  };

  const openPrivacyPolicy = () => {
    Alert.alert('隐私政策', PRIVACY_SUMMARY, [
      { text: '关闭', style: 'cancel' },
      {
        text: '在线查看完整版',
        onPress: () => Linking.openURL(PRIVACY_POLICY_URL).catch(() => undefined),
      },
    ]);
  };

  /** 导出文字报告：只含统计与事件时间轴，不含录音文件；完全在本机完成 */
  const exportSessionReport = async (session: SleepSession) => {
    const report = buildSessionReport(session);
    const fileName = buildReportFileName(session);
    const shareText = () => {
      Share.share({ title: fileName, message: report }).catch((e) => {
        Alert.alert('分享失败', String(e));
      });
    };
    if (Platform.OS !== 'android') {
      shareText();
      return;
    }
    Alert.alert('导出文字报告', '报告只包含文字统计与事件时间轴，不包含录音文件。', [
      { text: '取消', style: 'cancel' },
      { text: '分享文本', onPress: shareText },
      {
        text: '保存到文件',
        onPress: async () => {
          try {
            const permission =
              await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
            if (!permission.granted) return;
            const fileUri = await FileSystem.StorageAccessFramework.createFileAsync(
              permission.directoryUri,
              fileName.replace(/\.txt$/i, ''),
              'text/plain'
            );
            await FileSystem.StorageAccessFramework.writeAsStringAsync(fileUri, report);
            Alert.alert('已保存', '报告已保存到你所选的位置。');
          } catch (e) {
            Alert.alert('保存失败', String(e));
          }
        },
      },
    ]);
  };

  const applyThemePref = (pref: ThemePreference) => {
    setThemePref(pref);
    AsyncStorage.setItem(THEME_PREF_KEY, pref).catch((e) => console.warn('保存主题偏好失败', e));
  };

  const isDarkTheme =
    themePref === 'dark' || (themePref === 'system' && colorScheme === 'dark');

  /** 首次启动隐私同意页：同意前不进入主界面，也绝不请求任何系统权限 */
  const renderConsent = () => (
    <SafeAreaView style={styles.container}>
      <StatusBar style={isDarkTheme ? 'light' : 'dark'} />
      <ScrollView contentContainerStyle={styles.homeContent} showsVerticalScrollIndicator={false}>
        <View style={styles.consentHero}>
          <View style={styles.consentHeroIcon}>
            <Ionicons name="moon" size={32} color={T.primaryText} />
          </View>
          <Text style={styles.consentTitle}>静夜睡眠记录</Text>
          <Text style={styles.consentSubtitle}>v{CURRENT_VERSION} · 开始前请先了解隐私说明</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>你的声音，只留在你的手机里</Text>
          {PRIVACY_SUMMARY.split('\n')
            .filter((line) => line.trim().length > 0)
            .map((line) => (
              <View key={line} style={styles.consentPoint}>
                <Ionicons
                  name="checkmark-circle"
                  size={18}
                  color={T.successText}
                  style={styles.consentPointIcon}
                />
                <Text style={styles.consentPointText}>{line.replace(/^·\s*/, '')}</Text>
              </View>
            ))}
          <Text style={styles.disclaimerText}>
            继续即表示你已阅读并理解上述说明。麦克风权限会在你首次点击「开始睡眠监测」时才申请。
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.mainButton, styles.startButton]}
          onPress={acceptPrivacy}
          activeOpacity={0.85}
        >
          <Ionicons name="checkmark-circle" size={20} color={T.onAccent} />
          <Text style={styles.mainButtonText}>同意并继续</Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={openPrivacyPolicy} activeOpacity={0.7}>
          <Text style={styles.consentLink}>查看隐私政策</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );

  if (!isReady) {
    return (
      <SafeAreaView style={[styles.container, styles.center]}>
        <ActivityIndicator size="large" color={T.primary} />
        <Text style={styles.loadingText}>正在初始化…</Text>
      </SafeAreaView>
    );
  }

  // 首次启动：未同意隐私说明前只渲染同意页（P0 合规：先告知、后授权）
  if (privacyAccepted !== true) {
    return renderConsent();
  }

  // UI 渲染
  const renderHome = () => (
    <ScrollView contentContainerStyle={styles.homeContent} showsVerticalScrollIndicator={false}>
      {/* 顶部信息条：应用标识 + 版本 + 更新入口 */}
      <View style={styles.appBar}>
        <View style={styles.appIconCircle}>
          <Ionicons name="moon" size={22} color={T.primaryText} />
        </View>
        <View style={styles.heroTitleBlock}>
          <Text style={styles.title}>睡眠监测</Text>
          <Text style={styles.subtitle}>v{CURRENT_VERSION} · 守护整晚安睡</Text>
        </View>
        {!IS_STORE_BUILD && updateCheckState === 'available' && latestRelease && (
          <TouchableOpacity
            style={styles.updateBadge}
            onPress={() => promptUpdate(latestRelease)}
            activeOpacity={0.8}
          >
            <Ionicons name="arrow-up-circle" size={14} color={T.dangerText} />
            <Text style={styles.updateBadgeText}>新版</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* 快捷导航：两个带文字的入口，比纯图标更好认 */}
      <View style={styles.navRow}>
        <TouchableOpacity
          style={styles.navButton}
          onPress={() => setScreen('history')}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          <Ionicons name="time-outline" size={18} color={T.primaryText} />
          <Text style={styles.navButtonText}>历史记录</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.navButton}
          onPress={() => setScreen('settings')}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          <Ionicons name="settings-outline" size={18} color={T.primaryText} />
          <Text style={styles.navButtonText}>设置</Text>
        </TouchableOpacity>
      </View>

      {hasPermission === false && (
        <InfoBanner
          variant="warning"
          icon="warning-outline"
          message="未获得麦克风权限，无法录音。"
          styles={styles}
          T={T}
          action={{ label: '去授权', onPress: async () => setHasPermission(await checkPermission()) }}
        />
      )}

      {isFallbackMode && (
        <InfoBanner
          variant="info"
          icon="information-circle-outline"
          message="兼容模式：仅检测音量，不区分鼾声/磨牙等事件。"
          styles={styles}
          T={T}
        />
      )}

      {isMonitoring && audioStalled && (
        <InfoBanner
          variant="warning"
          icon="alert-circle-outline"
          message="录音可能已中断：系统可能回收了录音线程。建议停止并保存本次记录，检查麦克风/省电设置后重新开始；本次记录会标记为中断。"
          styles={styles}
          T={T}
        />
      )}

      {/* 计时卡：整屏视觉焦点是计时数字，主操作紧贴其下 */}
      <View style={styles.timerCard}>
        <View style={styles.timerZone}>
          <View
            style={[
              styles.timerHalo,
              {
                width: orbSize + 28,
                height: orbSize + 28,
                borderRadius: (orbSize + 28) / 2,
              },
            ]}
          >
            <View style={[styles.timerOrb, { width: orbSize, height: orbSize, borderRadius: orbSize / 2 }]}>
              <Ionicons
                name={isMonitoring ? 'mic' : 'moon'}
                size={Math.round(orbSize / 6)}
                color={isMonitoring ? T.danger : T.primaryText}
              />
              <Text
                style={[styles.timerValue, { fontSize: Math.round(orbSize * 0.19) }]}
                allowFontScaling={false}
              >
                {formatDuration(elapsedSeconds)}
              </Text>
            </View>
          </View>
          <View style={styles.timerStatus}>
            <View
              style={[styles.timerStatusDot, { backgroundColor: isMonitoring ? T.danger : T.textTertiary }]}
            />
            <Text style={styles.timerStatusText}>
              {isMonitoring ? '正在记录今晚的声音' : '准备就绪 · 点击下方开始'}
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={[styles.mainButton, isMonitoring ? styles.stopButton : styles.startButton, isBusy && { opacity: 0.7 }]}
          onPress={isMonitoring ? stopMonitoring : startMonitoring}
          activeOpacity={0.8}
          disabled={isBusy}
        >
          {isBusy ? (
            <ActivityIndicator size="small" color={T.onAccent} />
          ) : (
            <>
              <Ionicons
                name={isMonitoring ? 'stop-circle' : 'play-circle'}
                size={22}
                color={T.onAccent}
              />
              <Text style={styles.mainButtonText}>
                {isMonitoring ? '停止监测' : '开始睡眠监测'}
              </Text>
            </>
          )}
        </TouchableOpacity>

        {isMonitoring && (
          <View style={styles.tipRow}>
            <Ionicons name="battery-charging" size={13} color={T.textTertiary} />
            <Text style={styles.tipText}>监测中 · 已启用后台录音，可息屏运行，建议连接充电器</Text>
          </View>
        )}
      </View>

      {/* 今晚统计：六类事件分两排三格 */}
      <View style={styles.card}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>本次监测</Text>
          <Text style={styles.sectionCaption}>
            {isMonitoring ? '实时更新' : hasSessionEvents ? '本次会话' : '尚未开始'}
          </Text>
        </View>
        {!isMonitoring && !hasSessionEvents ? (
          <View style={styles.statsEmpty}>
            <Ionicons name="moon-outline" size={28} color={T.textTertiary} />
            <Text style={styles.statsEmptyTitle}>本次监测还没有记录</Text>
            <Text style={styles.statsEmptyText}>
              点击上方「开始睡眠监测」，鼾声、磨牙、梦话、翻身与环境噪音会实时统计在这里。
            </Text>
          </View>
        ) : (
        <>
        <View style={styles.statsGrid}>
          <StatCard
            variant="home"
            icon="volume-high"
            color={T.snoreText}
            value={snoreCount}
            label="打鼾"
            subText={formatDuration(snoreSeconds)}
            styles={styles}
          />
          <StatCard
            variant="home"
            icon="git-branch"
            color={T.grindText}
            value={grindCount}
            label="磨牙"
            subText={formatDuration(grindSeconds)}
            styles={styles}
          />
          <StatCard
            variant="home"
            icon="chatbubble"
            color={T.talkText}
            value={talkCount}
            label="梦话"
            subText={formatDuration(talkSeconds)}
            styles={styles}
          />
        </View>
        <View style={[styles.statsGrid, styles.statsGridSpaced]}>
          <StatCard
            variant="home"
            icon="swap-horizontal"
            color={T.turnText}
            value={turnCount}
            label="翻身"
            subText={formatDuration(turnSeconds)}
            styles={styles}
          />
          <StatCard
            variant="home"
            icon="pulse"
            color={T.apneaText}
            value={apneaCount}
            label="呼吸暂停"
            subText={formatDuration(apneaSeconds)}
            styles={styles}
          />
          <StatCard
            variant="home"
            icon="volume-medium"
            color={T.noiseText}
            value={noiseCount}
            label="环境噪音"
            subText={formatDuration(noiseSeconds)}
            styles={styles}
          />
        </View>
        </>
        )}
      </View>

      {/* 最近一晚：不进入历史页也能一眼看到上一份报告 */}
      {sessions.length > 0 &&
        (() => {
          const last = sessions[0];
          return (
            <View style={styles.recentCard}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>{isMonitoring ? '上一晚' : '最近一晚'}</Text>
                <Text style={styles.sectionCaption}>{formatTime(last.startTime)}</Text>
              </View>
              <View style={styles.recentMain}>
                <View
                  style={[
                    styles.recentScore,
                    { backgroundColor: getQualityColor(last.qualityScore, T) },
                  ]}
                >
                  <Text style={styles.recentScoreValue}>{last.qualityScore}</Text>
                  <Text style={styles.recentScoreUnit}>分</Text>
                </View>
                <View style={styles.recentInfo}>
                  <Text style={styles.recentMeta}>
                    睡眠 {formatDuration(last.durationSeconds)}
                  </Text>
                  <Text style={styles.recentMeta}>
                    打鼾 {last.snoreCount} · 磨牙 {last.grindCount} · 梦话 {last.talkCount}
                  </Text>
                  <Text style={styles.recentMeta}>
                    呼吸暂停风险 {getApneaRiskLabel(last.apneaRisk || 'low')}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                style={styles.recentButton}
                activeOpacity={0.85}
                onPress={() => {
                  detailReturnScreenRef.current = 'home';
                  setSelectedSession(last);
                  setPlaybackPosMs(0);
                  setPlaybackDurMs(0);
                  setScreen('detail');
                }}
              >
                <Text style={styles.recentButtonText}>查看完整报告</Text>
                <Ionicons name="arrow-forward" size={16} color={T.primaryText} />
              </TouchableOpacity>
            </View>
          );
        })()}

      {/* 实时音量：只在监测中展示；待机时它永远是 -100dB，占一块卡片只会显乱 */}
      {isMonitoring && (
      <View style={styles.volumeCard}>
        <View style={styles.volumeHeader}>
          <Text style={styles.volumeLabel}>实时音量</Text>
          <Text style={styles.volumeHeaderValue}>{volumeDb.toFixed(1)} dB</Text>
        </View>
        <View style={styles.volumeBarBg}>
          <View
            style={[
              styles.volumeBarFill,
              {
                width: `${Math.min(100, Math.max(0, (volumeDb + 80) / 80 * 100))}%`,
                backgroundColor: isSnoringNow ? T.danger : T.primary,
              },
            ]}
          />
        </View>
        <View style={styles.volumeRow}>
          <Text style={[styles.volumeState, { color: isSnoringNow ? T.dangerText : T.textSecondary }]}>
            {isSnoringNow
              ? currentSoundLabel
                ? `● 识别到${currentSoundLabel}`
                : '● 检测到声音'
              : '○ 环境安静'}
          </Text>
          <Text style={styles.volumeState}>
            峰值 {maxVolumeDb > -100 ? maxVolumeDb.toFixed(1) + ' dB' : '--'} · 声音 {formatDuration(totalSoundSeconds)}
          </Text>
        </View>
      </View>
      )}
    </ScrollView>
  );

  const renderHistory = () => (
    <View style={styles.flex}>
      <ScreenHeader title="历史记录" onBack={() => setScreen('home')} T={T} styles={styles} />
      <FlatList
        data={sessions}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.historyList}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="bed-outline" size={44} color={T.primaryText} />
            </View>
            <Text style={styles.emptyText}>暂无睡眠记录</Text>
            <Text style={styles.emptySubText}>点击首页“开始睡眠监测”，记录整晚声音</Text>
          </View>
        }
        renderItem={({ item }) => (
          <HistoryRow
            session={item}
            T={T}
            styles={styles}
            onPress={() => {
              detailReturnScreenRef.current = 'history';
              setSelectedSession(item);
              setPlaybackPosMs(0);
              setPlaybackDurMs(0);
              setScreen('detail');
            }}
          />
        )}
      />
    </View>
  );

  const renderDetail = () => {
    if (!selectedSession) return null;
    const snoreClips = selectSnoreClips(
      selectedSession.events,
      selectedSession.recordingMode === 'snore'
    );
    const hasSnoreClips = snoreClips.length > 0;
    const clipPlaying = isPlaying && clipIndex >= 0;
    return (
      <View style={styles.flex}>
        <ScreenHeader
          title="记录详情"
          subtitle={formatTime(selectedSession.startTime)}
          onBack={() => setScreen(detailReturnScreenRef.current)}
          T={T}
          styles={styles}
        />
        <ScrollView style={styles.flex} contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <View style={styles.recentMain}>
            <View
              style={[
                styles.recentScore,
                { backgroundColor: getQualityColor(selectedSession.qualityScore, T) },
              ]}
            >
              <Text style={styles.recentScoreValue}>{selectedSession.qualityScore}</Text>
              <Text style={styles.recentScoreUnit}>分</Text>
            </View>
            <View style={styles.recentInfo}>
              <Text style={styles.sectionTitle}>睡眠质量</Text>
              <Text style={styles.recentMeta}>
                睡眠时长 {formatDuration(selectedSession.durationSeconds)}
              </Text>
              <View style={styles.historyMetaRow}>
                <View
                  style={[
                    styles.riskChip,
                    { backgroundColor: `${getApneaRiskColor(selectedSession.apneaRisk || 'low', T)}1A` },
                  ]}
                >
                  <Text
                    style={[
                      styles.riskChipText,
                      {
                        color: getApneaRiskTextColor(selectedSession.apneaRisk || 'low', T),
                      },
                    ]}
                  >
                    呼吸暂停风险 {getApneaRiskLabel(selectedSession.apneaRisk || 'low')}
                  </Text>
                </View>
              </View>
            </View>
          </View>

          {selectedSession.interrupted && (
            <InfoBanner
              variant="warning"
              icon="alert-circle-outline"
              message="上次监测中途中断，事件记录可能不完整；音频末尾可能缺失。"
              styles={styles}
              T={T}
            />
          )}

          {/* 计数格：六类事件，两排三格；每格同时给出次数与累计时长，不再重复列一遍时长 */}
          <View style={styles.detailStatsGrid}>
            {(
              [
                { icon: 'volume-high-outline', color: T.snoreText, value: selectedSession.snoreCount, label: '打鼾', subText: formatDuration(selectedSession.totalSnoreSeconds) },
                { icon: 'git-branch-outline', color: T.grindText, value: selectedSession.grindCount, label: '磨牙', subText: formatDuration(selectedSession.totalGrindSeconds) },
                { icon: 'chatbubble-outline', color: T.talkText, value: selectedSession.talkCount, label: '梦话', subText: formatDuration(selectedSession.totalTalkSeconds) },
              ] as const
            ).map((item) => (
              <StatCard key={item.label} variant="detail" styles={styles} {...item} />
            ))}
          </View>
          <View style={[styles.detailStatsGrid, styles.statsGridSpaced]}>
            <StatCard
              variant="detail"
              styles={styles}
              icon="swap-horizontal-outline"
              color={T.turnText}
              value={selectedSession.turnCount ?? 0}
              label="翻身"
              subText={formatDuration(selectedSession.totalTurnSeconds ?? 0)}
            />
            <StatCard
              variant="detail"
              styles={styles}
              icon="pulse-outline"
              color={T.apneaText}
              value={selectedSession.apneaCount}
              label="呼吸暂停"
              subText={formatDuration(selectedSession.totalApneaSeconds)}
            />
            <StatCard
              variant="detail"
              styles={styles}
              icon="volume-medium-outline"
              color={T.noiseText}
              value={selectedSession.noiseCount ?? 0}
              label="环境噪音"
              subText={formatDuration(selectedSession.totalNoiseSeconds ?? 0)}
            />
          </View>

          {/* 次要指标：录音质量与事件总数（各事件时长已在计数格内） */}
          <View style={styles.metricList}>
            <MetricRow
              icon="mic-outline"
              color={getAudioQualityColor(selectedSession.audioQuality?.level, T)}
              label="录音质量"
              value={
                selectedSession.audioQuality
                  ? `${getAudioQualityLabel(selectedSession.audioQuality.level)} · 覆盖率 ${Math.round(
                      selectedSession.audioQuality.coverage * 100
                    )}%`
                  : '未评估'
              }
              styles={styles}
            />
            <MetricRow icon="list-outline" color={T.textSecondary} label="事件总数" value={selectedSession.events.length} divider={false} styles={styles} />
          </View>

          {selectedSession.audioQuality && selectedSession.audioQuality.issues.length > 0 && (
            <Text style={styles.disclaimerText}>
              录音质量提示：{selectedSession.audioQuality.issues.join('；')}。
            </Text>
          )}
        </View>

        {selectedSession.intensityBreakdown && selectedSession.snoreCount > 0 && (
          <View style={styles.card}>
            <View style={styles.sectionTitleRow}>
              <Ionicons name="stats-chart-outline" size={16} color={T.text} />
              <Text style={styles.sectionTitle}>鼾声强度分布</Text>
            </View>
            <View style={styles.intensityRow}>
              <View style={[styles.intensityBlock, { backgroundColor: `${T.success}14` }]}>
                <Text style={[styles.detailStatValue, { color: T.successText }]}>{selectedSession.intensityBreakdown.mild}</Text>
                <Text style={styles.detailStatLabel}>轻度</Text>
              </View>
              <View style={[styles.intensityBlock, { backgroundColor: `${T.warning}14` }]}>
                <Text style={[styles.detailStatValue, { color: T.warningText }]}>{selectedSession.intensityBreakdown.moderate}</Text>
                <Text style={styles.detailStatLabel}>中度</Text>
              </View>
              <View style={[styles.intensityBlock, { backgroundColor: `${T.danger}14` }]}>
                <Text style={[styles.detailStatValue, { color: T.dangerText }]}>{selectedSession.intensityBreakdown.severe}</Text>
                <Text style={styles.detailStatLabel}>重度</Text>
              </View>
            </View>
          </View>
        )}

        {selectedSession.recordingUri ? (
          <View style={styles.card}>
            <View style={styles.sectionTitleRow}>
              <Ionicons name="mic-outline" size={16} color={T.text} />
              <Text style={styles.sectionTitle}>录音回放</Text>
            </View>
            <TouchableOpacity
              style={[
                styles.mainButton,
                isPlaying && clipIndex < 0 ? styles.stopButton : styles.startButton,
              ]}
              onPress={toggleFullPlayback}
            >
              <Ionicons
                name={isPlaying && clipIndex < 0 ? 'square' : 'play'}
                size={18}
                color={T.onAccent}
              />
              <Text style={styles.mainButtonText}>
                {isPlaying && clipIndex < 0 ? '停止播放' : '播放录音'}
              </Text>
            </TouchableOpacity>

            {/* 一键连播当晚所有鼾声片段（C 方案新功能） */}
            <TouchableOpacity
              style={[styles.clipButton, hasSnoreClips ? null : styles.clipButtonDisabled]}
              disabled={!hasSnoreClips}
              onPress={() => (clipPlaying ? stopPlayback() : startClipPlayback())}
              activeOpacity={0.85}
            >
              <Ionicons name="albums-outline" size={18} color={T.primaryText} />
              <Text style={styles.clipButtonText}>
                {clipPlaying
                  ? `停止连播（第 ${clipIndex + 1}/${clipEvents.length} 段）`
                  : hasSnoreClips
                    ? `连播鼾声（${snoreClips.length} 段）`
                    : '暂无鼾声片段'}
              </Text>
            </TouchableOpacity>
            {clipPlaying && (
              <Text style={styles.clipProgressText}>
                正在播放第 {clipIndex + 1}/{clipEvents.length} 段鼾声
              </Text>
            )}
            {playbackDurMs > 0 && (
              <View style={styles.recordingBox}>
                <View style={styles.volumeBarBg}>
                  <View
                    style={[
                      styles.volumeBarFill,
                      {
                        width: `${Math.min(100, (playbackPosMs / playbackDurMs) * 100)}%`,
                        backgroundColor: T.primary,
                      },
                    ]}
                  />
                </View>
                <View style={styles.volumeRow}>
                  <Text style={styles.volumeDb}>{formatDuration(Math.floor(playbackPosMs / 1000))}</Text>
                  <Text style={styles.volumeDb}>{formatDuration(Math.floor(playbackDurMs / 1000))}</Text>
                </View>
              </View>
            )}
          </View>
        ) : (
          <View style={styles.emptyRecordingBox}>
            <Ionicons name="mic-off-outline" size={32} color={T.textTertiary} />
            <Text style={styles.noRecordingText}>暂无录音可回放</Text>
          </View>
        )}

        <View style={styles.card}>
          <View style={styles.sectionTitleRow}>
            <Ionicons name="list-outline" size={16} color={T.text} />
            <Text style={styles.sectionTitle}>声音事件</Text>
          </View>
          {selectedSession.eventsTruncated && (
            <Text style={styles.disclaimerText}>当晚事件过多，仅保留前 {MAX_EVENTS_PER_SESSION} 条。</Text>
          )}
          {selectedSession.events.length === 0 ? (
            <View style={styles.emptyEventBox}>
              <View style={[styles.eventIconCircle, { backgroundColor: `${T.success}15` }]}>
                <Ionicons name="checkmark-circle-outline" size={24} color={T.successText} />
              </View>
              <Text style={styles.noRecordingText}>未记录到声音事件</Text>
            </View>
          ) : (
            <View style={styles.timeline}>
              {selectedSession.events.slice(0, MAX_VISIBLE_EVENTS).map((evt, idx) => {
                const absStart = selectedSession.startTime + evt.start;
                // 片段文件里的播放位置是 playStart，不是会话相对时间；
                // 用错字段会导致整晚播放时事件永远不高亮。
                const playbackStart =
                  selectedSession.recordingMode === 'snore' && typeof evt.playStart === 'number'
                    ? evt.playStart
                    : evt.start;
                const playbackEnd =
                  selectedSession.recordingMode === 'snore' && typeof evt.playEnd === 'number'
                    ? evt.playEnd
                    : evt.end;
                const isCurrent = clipPlaying
                  ? clipEvents[clipIndex] === evt
                  : isPlaying &&
                    playbackPosMs >= playbackStart - 500 &&
                    playbackPosMs <= playbackEnd + 500;
                const iconName =
                  evt.type === 'snore' ? 'volume-high-outline' :
                  evt.type === 'grind' ? 'git-branch-outline' :
                  evt.type === 'talk' ? 'chatbubble-outline' :
                  evt.type === 'turn' ? 'swap-horizontal-outline' :
                  evt.type === 'noise' ? 'volume-medium-outline' : 'pulse-outline';
                return (
                  <TouchableOpacity
                    key={idx}
                    style={[
                      styles.eventRow,
                      isCurrent ? { backgroundColor: `${T.primary}14` } : {},
                    ]}
                    onPress={() => selectedSession.recordingUri && seekToEvent(evt)}
                    disabled={!selectedSession.recordingUri}
                    activeOpacity={0.85}
                  >
                    <View style={[styles.eventIconCircle, { backgroundColor: `${getEventColor(evt.type, T)}15` }]}>
                      <Ionicons name={iconName as any} size={18} color={getEventColor(evt.type, T)} />
                    </View>
                    <View style={styles.eventBody}>
                      <Text style={[styles.eventIndex, { color: getEventTextColor(evt.type, T) }]}>
                        #{idx + 1} {getEventLabel(evt.type, evt.intensity, evt.soundLabel)}
                      </Text>
                      <Text style={styles.eventClock}>{formatClock(absStart)} · {(evt.duration / 1000).toFixed(1)}秒</Text>
                    </View>
                    {selectedSession.recordingUri &&
                      (evt.type === 'apnea' ||
                      (selectedSession.recordingMode === 'snore' && typeof evt.playStart !== 'number') ? (
                        <Ionicons name="volume-mute-outline" size={24} color={T.textTertiary} />
                      ) : (
                        <Ionicons name="play-circle-outline" size={24} color={T.primaryText} />
                      ))}
                  </TouchableOpacity>
                );
              })}
              {selectedSession.events.length > MAX_VISIBLE_EVENTS && (
                <Text style={styles.disclaimerText}>
                  共 {selectedSession.events.length} 条事件，此处仅显示前 {MAX_VISIBLE_EVENTS}
                  条；上方统计口径为完整数据。
                </Text>
              )}
            </View>
          )}
        </View>

        <TouchableOpacity
          style={styles.secondaryButton}
          onPress={() => exportSessionReport(selectedSession)}
        >
          <Ionicons name="document-text-outline" size={18} color={T.secondaryFg} />
          <Text style={styles.secondaryButtonText}>导出文字报告</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.deleteButton}
          onPress={() =>
            Alert.alert('确认删除', '删除后无法恢复，录音也将被删除。', [
              { text: '取消', style: 'cancel' },
              {
                text: '删除',
                style: 'destructive',
                onPress: async () => {
                  await deleteSession(selectedSession.id);
                  setSelectedSession(null);
                  setScreen('history');
                },
              },
            ])
          }
        >
          <Ionicons name="trash-outline" size={18} color={T.dangerText} />
          <Text style={styles.deleteButtonText}>删除此记录</Text>
        </TouchableOpacity>
        </ScrollView>
      </View>
    );
  };

  /** 当前阈值 Tab 的取值、颜色与展示文本（供设置页复用） */
  const activeTab = THRESHOLD_TABS.find((t) => t.key === thresholdTab) || THRESHOLD_TABS[0];
  const thresholdValues: Record<ThresholdTab, number> = {
    snore: snoreThreshold,
    grind: grindThreshold,
    talk: talkThreshold,
    apnea: apneaThreshold,
  };
  const thresholdColors: Record<ThresholdTab, string> = {
    snore: T.snoreText,
    grind: T.grindText,
    talk: T.talkText,
    apnea: T.apneaText,
  };
  const activeValue = thresholdValues[thresholdTab];
  const activeColor = thresholdColors[thresholdTab];
  const activeDisplay =
    thresholdTab === 'apnea'
      ? `${(apneaMinSilenceMs(activeValue) / 1000).toFixed(0)}秒`
      : `${(activeValue * 100).toFixed(0)}%`;

  /** 按当前 Tab 调整阈值（0.1–0.9，步进 0.05）并同步持久化 */
  const adjustThreshold = (delta: number) => {
    const val = Math.min(0.9, Math.max(0.1, parseFloat((activeValue + delta).toFixed(2))));
    if (thresholdTab === 'snore') {
      setSnoreThreshold(val);
      saveSettings(val, grindThreshold, talkThreshold, apneaThreshold);
    } else if (thresholdTab === 'grind') {
      setGrindThreshold(val);
      saveSettings(snoreThreshold, val, talkThreshold, apneaThreshold);
    } else if (thresholdTab === 'talk') {
      setTalkThreshold(val);
      saveSettings(snoreThreshold, grindThreshold, val, apneaThreshold);
    } else {
      setApneaThreshold(val);
      saveSettings(snoreThreshold, grindThreshold, talkThreshold, val);
    }
  };


  const renderSettings = () => (
    <View style={styles.flex}>
      <ScreenHeader
        title="设置"
        subtitle="偏好只保存在本机"
        onBack={() => setScreen('home')}
        T={T}
        styles={styles}
      />
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.page}
        showsVerticalScrollIndicator={false}
      >
        {/* 一、检测阈值：最常调整的一项放最上面 */}
        <View style={styles.card}>
          <SettingSection
            icon="options-outline"
            color={activeColor}
            title="检测阈值"
            description={activeTab.desc}
            styles={styles}
          >
            <SegmentControl
              options={THRESHOLD_TABS}
              value={thresholdTab}
              onChange={setThresholdTab}
              styles={styles}
              activeColor={activeColor}
            />
            <View style={styles.thresholdPanel}>
              <Text style={[styles.thresholdValue, { color: activeColor }]}>{activeDisplay}</Text>
              <Text style={styles.settingsDesc}>
                {thresholdTab === 'apnea'
                  ? '无声达到该时长、随后由呼吸声收口才记一次疑似暂停'
                  : '数值越高越严格，越不容易误记，也可能漏记轻声事件'}
              </Text>
              <View style={styles.sliderRow}>
                <TouchableOpacity
                  style={[styles.adjustButton, { backgroundColor: `${activeColor}20` }]}
                  onPress={() => adjustThreshold(-0.05)}
                  accessibilityRole="button"
                  accessibilityLabel="降低阈值"
                >
                  <Text style={[styles.adjustButtonText, { color: activeColor }]}>-</Text>
                </TouchableOpacity>
                <View style={styles.thresholdTrack}>
                  <View
                    style={[
                      styles.thresholdFill,
                      { width: `${((activeValue - 0.1) / 0.8) * 100}%`, backgroundColor: activeColor },
                    ]}
                  />
                </View>
                <TouchableOpacity
                  style={[styles.adjustButton, { backgroundColor: `${activeColor}20` }]}
                  onPress={() => adjustThreshold(0.05)}
                  accessibilityRole="button"
                  accessibilityLabel="提高阈值"
                >
                  <Text style={[styles.adjustButtonText, { color: activeColor }]}>+</Text>
                </TouchableOpacity>
              </View>
            </View>
          </SettingSection>
          <TouchableOpacity
            style={styles.secondaryButton}
            onPress={() => {
              setSnoreThreshold(DEFAULT_SNORE_CONFIDENCE);
              setGrindThreshold(DEFAULT_GRIND_CONFIDENCE);
              setTalkThreshold(DEFAULT_TALK_CONFIDENCE);
              setApneaThreshold(DEFAULT_APNEA_CONFIDENCE);
              saveSettings(
                DEFAULT_SNORE_CONFIDENCE,
                DEFAULT_GRIND_CONFIDENCE,
                DEFAULT_TALK_CONFIDENCE,
                DEFAULT_APNEA_CONFIDENCE
              );
            }}
          >
            <Ionicons name="refresh-outline" size={16} color={T.secondaryFg} />
            <Text style={styles.secondaryButtonText}>恢复默认</Text>
          </TouchableOpacity>
        </View>

        {/* 二、录音：保存策略与降噪，一张卡片里按「是否保存」自然展开 */}
        <View style={styles.card}>
          <SettingSection
            icon="mic-outline"
            color={T.snoreText}
            title="录音与存储"
            description="默认只保存有声音的片段：每段前后留一点上下文，安静的部分不落盘。关闭后只识别、不写音频。"
            styles={styles}
          >
            <SegmentControl
              options={[
                { key: true, label: '保存录音' },
                { key: false, label: '不保存' },
              ] as Array<{ key: boolean; label: string }>}
              value={saveRecording}
              onChange={applySaveRecordingPref}
              styles={styles}
            />
            {isMonitoring && (
              <Text style={styles.settingsDesc}>
                正在监测：切换会在下次监测生效，本次仍按开始时的设置保存。
              </Text>
            )}

            {saveRecording && (
              <>
                <SettingHeader
                  icon="albums-outline"
                  color={T.textSecondary}
                  title="保留整晚原始录音"
                  marginTop={8}
                  styles={styles}
                />
                <Text style={styles.settingsDesc}>
                  关掉（推荐）只保留有声音的片段（鼾声、梦话、磨牙、翻身）；打开会保留整晚 WAV（约 1GB）。
                </Text>
                <SegmentControl
                  options={[
                    { key: false, label: '只留有声片段' },
                    { key: true, label: '留整晚' },
                  ] as Array<{ key: boolean; label: string }>}
                  value={keepFullRecording}
                  onChange={applyKeepFullPref}
                  styles={styles}
                />

                <SettingHeader
                  icon="options-outline"
                  color={T.successText}
                  title="录音降噪"
                  marginTop={8}
                  styles={styles}
                />
                <Text style={styles.settingsDesc}>
                  开启后保存的片段做 80Hz 高通滤波，压掉风扇、空调的低频隆隆声；识别仍用原始麦克风数据，不会因为降噪漏记轻声鼾。
                </Text>
                <SegmentControl
                  options={[
                    { key: true, label: '开' },
                    { key: false, label: '关' },
                  ] as Array<{ key: boolean; label: string }>}
                  value={denoiseRecording}
                  onChange={applyDenoisePref}
                  styles={styles}
                />

                <SettingHeader
                  icon="options-outline"
                  color={T.successText}
                  title="风扇空调轰鸣"
                  marginTop={8}
                  styles={styles}
                />
                <Text style={styles.settingsDesc}>
                  开启后风扇、空调、嗡嗡声这类稳态轰鸣不再记成环境噪音；打鼾、梦话、磨牙、翻身照常记录。
                </Text>
                <SegmentControl
                  options={[
                    { key: true, label: '开' },
                    { key: false, label: '关' },
                  ] as Array<{ key: boolean; label: string }>}
                  value={suppressRumble}
                  onChange={applySuppressRumblePref}
                  styles={styles}
                />
              </>
            )}
          </SettingSection>

          <View style={styles.divider} />

          <SettingSection
            icon="trash-outline"
            color={T.warningText}
            title="存储空间"
            description="清理过期录音和缓存，释放空间（历史记录不会被删除）。"
            styles={styles}
          >
            <TouchableOpacity
              style={[styles.actionButton, { backgroundColor: T.warning }]}
              onPress={async () => {
                try {
                  await cleanOldRecordings();
                  await cleanAppCache(undefined, collectProtectedUris());
                  Alert.alert('清理完成', '已清理过期录音和应用缓存。');
                } catch (e) {
                  Alert.alert('清理失败', String(e));
                }
              }}
            >
              <Ionicons name="sparkles-outline" size={16} color={T.onAccent} />
              <Text style={styles.actionButtonText}>清理缓存</Text>
            </TouchableOpacity>
          </SettingSection>
        </View>

        {/* 三、通用：外观、隐私、后台与更新，各自独立入口 */}
        <View style={styles.card}>
          <SettingSection
            icon="color-palette-outline"
            color={T.primaryText}
            title="外观主题"
            description="夜间建议使用深色，设置立即生效并只保存在本机。"
            styles={styles}
          >
            <SegmentControl
              options={[
                { key: 'system', label: '跟随系统' },
                { key: 'light', label: '浅色' },
                { key: 'dark', label: '深色' },
              ] as Array<{ key: ThemePreference; label: string }>}
              value={themePref}
              onChange={applyThemePref}
              styles={styles}
            />
          </SettingSection>

          <View style={styles.divider} />

          <SettingSection
            icon="lock-closed-outline"
            color={T.successText}
            title="隐私与数据"
            description="录音与识别全在本机完成，不上传数据；录音保留 3 天自动清理，历史记录仅存于本机。"
            styles={styles}
          >
            <TouchableOpacity
              style={[styles.actionButton, { backgroundColor: T.primary }]}
              onPress={openPrivacyPolicy}
            >
              <Ionicons name="document-text-outline" size={16} color={T.onAccent} />
              <Text style={styles.actionButtonText}>查看隐私政策</Text>
            </TouchableOpacity>
          </SettingSection>

          <View style={styles.divider} />

          <SettingSection
            icon="battery-charging-outline"
            color={T.dangerText}
            title="后台运行"
            description="息屏后持续录音需允许后台运行，部分品牌（小米 / 华为 / OPPO / vivo）还需在省电策略中关闭限制。"
            styles={styles}
          >
            <TouchableOpacity
              style={[styles.actionButton, { backgroundColor: T.danger }]}
              onPress={openBatterySettings}
            >
              <Ionicons name="shield-checkmark-outline" size={16} color={T.onAccent} />
              <Text style={styles.actionButtonText}>去设置后台权限</Text>
            </TouchableOpacity>
          </SettingSection>

          {!IS_STORE_BUILD && (
            <>
              <View style={styles.divider} />
              <SettingSection
                icon="cloud-download-outline"
                color={T.primaryText}
                title="应用更新"
                description={`当前版本 ${CURRENT_VERSION}`}
                styles={styles}
              >
                {updateCheckState === 'available' && latestRelease && (
                  <View style={styles.newVersionBadge}>
                    <Text style={styles.newVersionBadgeText}>可更新至 {latestRelease.version}</Text>
                  </View>
                )}
                {updateCheckState === 'available' && latestRelease && (
                  <TouchableOpacity
                    style={[styles.actionButton, { backgroundColor: T.primary }]}
                    onPress={() => startApkInstall(latestRelease)}
                  >
                    <Ionicons name="download-outline" size={16} color={T.onAccent} />
                    <Text style={styles.actionButtonText}>下载最新版本 APK</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={[
                    styles.actionButton,
                    updateCheckState === 'checking' && { opacity: 0.6 },
                    { backgroundColor: T.primary },
                  ]}
                  onPress={() => checkUpdate(true)}
                  disabled={updateCheckState === 'checking'}
                >
                  <Ionicons name="refresh-outline" size={16} color={T.onAccent} />
                  <Text style={styles.actionButtonText}>
                    {updateCheckState === 'checking' ? '检查中…' : '检查更新'}
                  </Text>
                </TouchableOpacity>
              </SettingSection>

              <View style={styles.divider} />
              <SettingSection
                icon="heart-outline"
                color={T.dangerText}
                title="赞赏支持"
                description="静夜睡眠记录完全免费、完全离线。如果它帮到了你，可以请作者喝杯咖啡；赞赏完全自愿，不影响任何功能。"
                styles={styles}
              >
                <TouchableOpacity
                  style={[styles.actionButton, { backgroundColor: T.primary }]}
                  onPress={() => setIsSponsorVisible(true)}
                >
                  <Ionicons name="qr-code-outline" size={16} color={T.onAccent} />
                  <Text style={styles.actionButtonText}>查看赞赏码</Text>
                </TouchableOpacity>
              </SettingSection>
            </>
          )}
        </View>

        <Text style={styles.footerNote}>
          静夜睡眠记录 v{CURRENT_VERSION} · 呼吸暂停提示仅供参考，不构成医疗诊断。
        </Text>
      </ScrollView>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style={isDarkTheme ? 'light' : 'dark'} />
      {screen === 'home' && renderHome()}
      {screen === 'history' && renderHistory()}
      {screen === 'detail' && renderDetail()}
      {screen === 'settings' && renderSettings()}

      <Modal
        transparent
        animationType="fade"
        visible={isDownloading}
        onRequestClose={() => {}}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.updateModal}>
            <View style={styles.updateIconCircle}>
              <Ionicons name="cloud-download-outline" size={32} color={T.primaryText} />
            </View>
            <Text style={styles.updateModalTitle}>正在下载更新</Text>
            <Text style={styles.updateModalStatus}>{downloadStatus}</Text>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${Math.round(downloadProgress * 100)}%` },
                ]}
              />
            </View>
            <Text style={styles.updateModalPercent}>
              {Math.round(downloadProgress * 100)}%
            </Text>
            <TouchableOpacity
              style={[styles.mainButton, styles.stopButton, { marginTop: 16, paddingVertical: 12 }]}
              onPress={cancelDownload}
            >
              <Text style={styles.mainButtonText}>取消下载</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal
        transparent
        animationType="fade"
        visible={isSponsorVisible}
        onRequestClose={() => setIsSponsorVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.sponsorModal}>
            <View style={styles.sponsorHeader}>
              <View style={[styles.sponsorIconCircle, { backgroundColor: `${T.danger}20` }]}>
                <Ionicons name="heart" size={20} color={T.dangerText} />
              </View>
              <Text style={styles.updateModalTitle}>赞赏支持</Text>
            </View>
            <Text style={styles.sponsorSubtitle}>
              如果静夜睡眠记录帮到了你，可以请作者喝杯咖啡
            </Text>
            <View
              style={[
                styles.sponsorQrWrap,
                { width: sponsorQrSize, height: sponsorQrSize },
              ]}
            >
              <Image
                source={SPONSOR_QR}
                style={styles.sponsorQr}
                resizeMode="contain"
                accessibilityLabel="微信赞赏码：看流年"
              />
            </View>
            <Text style={styles.sponsorHint}>打开微信「扫一扫」，识别上方赞赏码</Text>
            <Text style={styles.sponsorNote}>
              赞赏完全自愿，不解锁任何功能，也不影响后续更新。
            </Text>
            <TouchableOpacity
              style={[styles.actionButton, styles.sponsorCloseButton, { backgroundColor: T.primary }]}
              onPress={() => setIsSponsorVisible(false)}
            >
              <Text style={styles.actionButtonText}>关闭</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
