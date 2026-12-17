/**
 * expo-av 兼容层（Expo SDK 58 迁移用）。
 *
 * 背景：expo-av 在 SDK 58 下已不再可用 —— 它的 Android 产物（expo-av 16.x）仍是
 * SDK 52 时代的 expo-modules-core 接口，release 构建在 R8 阶段会报
 * `Missing class expo.modules.kotlin.types.AnyTypeProvider` 等错误，直接失败。
 *
 * 这个 App 只用到 expo-av 的三件事：
 *   1) 播放裁剪出来的片段（Audio.Sound）；
 *   2) 兼容模式（iOS / 原生模块启动失败）下的 m4a 录音 + metering（Audio.Recording）；
 *   3) 权限查询与音频模式设置。
 *
 * expo-audio 提供了等价能力（createAudioPlayer / AudioRecorder / setAudioModeAsync），
 * 但接口形状不同。这里把它包成 expo-av 的形状，App.tsx 只换 import 而不改调用逻辑，
 * 迁移风险最小。
 */

import {
  createAudioPlayer,
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync as setAudioMode,
  type AudioPlayer,
  type AudioRecorder,
  type AudioStatus,
  type RecorderState,
} from 'expo-audio';
import { Platform } from 'react-native';
// expo-audio 的公共入口只导出 AudioRecorder 类型，构造实例要走原生模块本身
import ExpoAudioModule from 'expo-audio/build/AudioModule';

/** expo-av 的播放状态形状（App 里只读这几个字段） */
export type PlaybackStatus = {
  isLoaded: boolean;
  isPlaying: boolean;
  shouldPlay: boolean;
  positionMillis: number;
  durationMillis: number;
  didJustFinish: boolean;
};

export type RecordingStatus = {
  isRecording: boolean;
  isDoneRecording: boolean;
  metering?: number;
  durationMillis: number;
};

/** App 里传的是 expo-av 的完整选项对象；这里只取真正会用到的字段 */
export type RecordingOptions = {
  isMeteringEnabled?: boolean;
  sampleRate?: number;
  numberOfChannels?: number;
  bitRate?: number;
  extension?: string;
  [key: string]: unknown;
};

const toPlaybackStatus = (s: AudioStatus): PlaybackStatus => ({
  isLoaded: s.isLoaded,
  isPlaying: s.playing,
  shouldPlay: s.playing,
  positionMillis: Math.max(0, Math.round((s.currentTime || 0) * 1000)),
  durationMillis: Math.max(0, Math.round((s.duration || 0) * 1000)),
  didJustFinish: s.didJustFinish,
});

/** 等价于 expo-av 的 Audio.Sound */
export class Sound {
  private player: AudioPlayer;
  private subscription: { remove: () => void } | null = null;
  private detached = false;

  private constructor(player: AudioPlayer) {
    this.player = player;
  }

  static async createAsync(source: { uri: string }): Promise<{ sound: Sound }> {
    const player = createAudioPlayer({ uri: source.uri }, { updateInterval: 100 });
    return { sound: new Sound(player) };
  }

  setOnPlaybackStatusUpdate(cb: ((status: PlaybackStatus) => void) | null): void {
    this.subscription?.remove();
    this.subscription = null;
    if (!cb || this.detached) return;
    this.subscription = this.player.addListener('playbackStatusUpdate', (s: AudioStatus) => {
      cb(toPlaybackStatus(s));
    });
    // expo-audio 只在状态变化时推送；先补一次当前快照，避免 UI 拿不到时长。
    if (this.player.isLoaded) cb(toPlaybackStatus(this.player.currentStatus));
  }

  async playAsync(): Promise<void> {
    this.player.play();
  }

  async pauseAsync(): Promise<void> {
    this.player.pause();
  }

  async stopAsync(): Promise<void> {
    this.player.pause();
    try {
      await this.player.seekTo(0);
    } catch {
      // 文件已释放/未就绪时定位会失败，忽略即可
    }
  }

  async setStatusAsync(opts: { positionMillis?: number; shouldPlay?: boolean }): Promise<void> {
    if (typeof opts.positionMillis === 'number') {
      await this.player.seekTo(opts.positionMillis / 1000);
    }
    if (opts.shouldPlay) this.player.play();
  }

  async getStatusAsync(): Promise<PlaybackStatus> {
    return toPlaybackStatus(this.player.currentStatus);
  }

  async unloadAsync(): Promise<void> {
    this.detached = true;
    this.subscription?.remove();
    this.subscription = null;
    this.player.remove();
  }
}

/** 等价于 expo-av 的 Audio.Recording */
export class Recording {
  private recorder: AudioRecorder;
  private timer: ReturnType<typeof setInterval> | null = null;
  private stopped = false;
  /** stop() 后原生对象会 reset/释放，提前记下 URI，getURI 仍能拿到最终文件 */
  private finalUri: string | null = null;

  private constructor(recorder: AudioRecorder) {
    this.recorder = recorder;
  }

  static async createAsync(
    options: RecordingOptions,
    onStatus?: (status: RecordingStatus) => void,
    intervalMs = 300
  ): Promise<{ recording: Recording }> {
    const recorder = new (ExpoAudioModule.AudioRecorder as unknown as new (
      options: Record<string, unknown>
    ) => AudioRecorder)(buildNativeRecordingOptions(options));
    try {
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch (error) {
      // 录音器已构造但 prepare/record 失败时仍须释放原生麦克风资源。
      try {
        await recorder.stop();
      } catch {
        // 保留最初的启动错误，清理失败只作尽力处理。
      }
      try {
        recorder.release();
      } catch {
        // 同上
      }
      throw error;
    }

    const instance = new Recording(recorder);
    instance.finalUri = recorder.uri ?? null;
    if (onStatus) instance.startPolling(onStatus, intervalMs);
    return { recording: instance };
  }

  private startPolling(onStatus: (status: RecordingStatus) => void, intervalMs: number): void {
    const tick = () => {
      if (this.stopped) return;
      let state: RecorderState | null = null;
      try {
        state = this.recorder.getStatus();
      } catch (error) {
        console.warn('读取兼容录音状态失败', error);
      }
      const status: RecordingStatus = state
        ? {
            isRecording: state.isRecording,
            isDoneRecording: false,
            metering: typeof state.metering === 'number' ? state.metering : undefined,
            durationMillis: state.durationMillis ?? 0,
          }
        : { isRecording: false, isDoneRecording: false, durationMillis: 0 };
      try {
        onStatus(status);
      } catch (error) {
        console.warn('兼容录音状态回调失败', error);
      }
    };
    tick();
    this.timer = setInterval(tick, Math.max(100, intervalMs));
  }

  getURI(): string | null {
    return this.finalUri ?? this.recorder.uri ?? null;
  }

  async stopAndUnloadAsync(): Promise<void> {
    this.stopped = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    // 先记 URI：原生 stop() 会 reset 内部状态，释放后属性不再可靠。
    try {
      this.finalUri = this.recorder.uri ?? this.finalUri;
    } catch {
      // ignore
    }
    try {
      await this.recorder.stop();
    } catch (e) {
      // 录音机可能已被系统回收（来电/被其他 App 抢占），此时保留已写入的文件即可
      console.warn('停止录音时出错', e);
    } finally {
      // 兼容层明确知道录音结束，释放原生 MediaRecorder/AVAudioRecorder 与麦克风。
      try {
        this.recorder.release();
      } catch (e) {
        console.warn('释放兼容录音器失败', e);
      }
    }
  }
}

/**
 * expo-audio 原生 AudioRecorder 构造函数直接接收「已展开的平台选项」，
 * 不像 useAudioRecorder 那样由 createRecordingOptions 把 android/ios 嵌套对象展开。
 * 兼容层必须自己展开并补上原生必填字段，否则 Android 的 outputFormat/audioEncoder
 * 会落到 DEFAULT（MediaRecorder.prepare 常直接失败），iOS 的 audioQuality 缺失也会被拒绝。
 */
function buildNativeRecordingOptions(options: RecordingOptions): Record<string, unknown> {
  const common = {
    extension: options.extension ?? '.m4a',
    sampleRate: options.sampleRate ?? 44100,
    numberOfChannels: options.numberOfChannels ?? 1,
    bitRate: options.bitRate ?? 64000,
    // 兼容模式靠 metering 驱动音量条与沉默判定，必须开
    isMeteringEnabled: options.isMeteringEnabled ?? true,
  };
  const nested = (
    Platform.OS === 'ios' ? options.ios : Platform.OS === 'android' ? options.android : options.web
  ) as Record<string, unknown> | undefined;
  const platformOptions = nested && typeof nested === 'object' ? nested : {};

  if (Platform.OS === 'ios') {
    const ios = platformOptions as {
      extension?: string;
      sampleRate?: number;
      numberOfChannels?: number;
      bitRate?: number;
      outputFormat?: string;
      audioQuality?: number;
      bitRateStrategy?: number;
      bitDepthHint?: number;
      linearPCMBitDepth?: number;
      linearPCMIsBigEndian?: boolean;
      linearPCMIsFloat?: boolean;
      directory?: string;
      fileName?: string;
    };
    return {
      ...common,
      extension: options.extension ?? ios.extension ?? common.extension,
      sampleRate: options.sampleRate ?? ios.sampleRate ?? common.sampleRate,
      numberOfChannels: options.numberOfChannels ?? ios.numberOfChannels ?? common.numberOfChannels,
      bitRate: options.bitRate ?? ios.bitRate ?? common.bitRate,
      directory: ios.directory ?? 'document',
      ...(ios.fileName ? { fileName: ios.fileName } : {}),
      outputFormat: ios.outputFormat ?? 'aac ',
      audioQuality: ios.audioQuality ?? 96,
      ...(typeof ios.bitRateStrategy === 'number' ? { bitRateStrategy: ios.bitRateStrategy } : {}),
      ...(typeof ios.bitDepthHint === 'number' ? { bitDepthHint: ios.bitDepthHint } : {}),
      ...(typeof ios.linearPCMBitDepth === 'number' ? { linearPCMBitDepth: ios.linearPCMBitDepth } : {}),
      ...(typeof ios.linearPCMIsBigEndian === 'boolean'
        ? { linearPCMIsBigEndian: ios.linearPCMIsBigEndian }
        : {}),
      ...(typeof ios.linearPCMIsFloat === 'boolean' ? { linearPCMIsFloat: ios.linearPCMIsFloat } : {}),
    };
  }

  if (Platform.OS === 'android') {
    const android = platformOptions as {
      extension?: string;
      sampleRate?: number;
      numberOfChannels?: number;
      bitRate?: number;
      outputFormat?: string;
      audioEncoder?: string;
      maxFileSize?: number;
      audioSource?: string;
      directory?: string;
      fileName?: string;
    };
    return {
      ...common,
      extension: options.extension ?? android.extension ?? common.extension,
      sampleRate: options.sampleRate ?? android.sampleRate ?? common.sampleRate,
      numberOfChannels: options.numberOfChannels ?? android.numberOfChannels ?? common.numberOfChannels,
      bitRate: options.bitRate ?? android.bitRate ?? common.bitRate,
      directory: android.directory ?? 'document',
      ...(android.fileName ? { fileName: android.fileName } : {}),
      outputFormat: android.outputFormat ?? 'mpeg4',
      audioEncoder: android.audioEncoder ?? 'aac',
      ...(typeof android.maxFileSize === 'number' ? { maxFileSize: android.maxFileSize } : {}),
      ...(android.audioSource ? { audioSource: android.audioSource } : {}),
    };
  }

  return { ...common, ...platformOptions };
}

/** expo-av 的枚举名保留给 App.tsx 使用，值对齐 expo-audio 原生枚举 */
const AndroidOutputFormat = {
  DEFAULT: 'default',
  THREE_GPP: '3gp',
  MPEG_4: 'mpeg4',
  AMR_NB: 'amrnb',
  AMR_WB: 'amrwb',
  AAC_ADTS: 'aac_adts',
};
const AndroidAudioEncoder = {
  DEFAULT: 'default',
  AAC: 'aac',
  AMR_NB: 'amr_nb',
  AMR_WB: 'amr_wb',
  HE_AAC: 'he_aac',
};
const IOSOutputFormat = { MPEG4AAC: 'aac ', LINEARPCM: 'lpcm' };
const IOSAudioQuality = { MIN: 0, LOW: 32, MEDIUM: 64, HIGH: 96, MAX: 127 };

export const InterruptionModeIOS = { MixWithOthers: 'mixWithOthers', DoNotMix: 'doNotMix', DuckOthers: 'duckOthers' } as const;
export const InterruptionModeAndroid = { DuckOthers: 'duckOthers', DoNotMix: 'doNotMix', MixWithOthers: 'mixWithOthers' } as const;

type LegacyAudioMode = {
  allowsRecordingIOS?: boolean;
  playsInSilentModeIOS?: boolean;
  staysActiveInBackground?: boolean;
  interruptionModeIOS?: string;
  interruptionModeAndroid?: string;
  shouldDuckAndroid?: boolean;
  playThroughEarpieceAndroid?: boolean;
};

export const Audio = {
  Sound,
  Recording,
  AndroidOutputFormat,
  AndroidAudioEncoder,
  IOSOutputFormat,
  IOSAudioQuality,

  async getPermissionsAsync() {
    return getRecordingPermissionsAsync();
  },

  async requestPermissionsAsync() {
    return requestRecordingPermissionsAsync();
  },

  /** expo-av 的音频模式字段名与 expo-audio 不同，这里做映射 */
  async setAudioModeAsync(mode: LegacyAudioMode) {
    const interruptionMode =
      mode.interruptionModeIOS === 'mixWithOthers' || mode.interruptionModeAndroid === 'mixWithOthers'
        ? 'mixWithOthers'
        : mode.shouldDuckAndroid || mode.interruptionModeAndroid === 'duckOthers'
          ? 'duckOthers'
          : 'doNotMix';
    await setAudioMode({
      allowsRecording: mode.allowsRecordingIOS ?? true,
      playsInSilentMode: mode.playsInSilentModeIOS ?? true,
      // 原生路径靠前台服务保活；兼容模式还要靠它让录音在锁屏后继续
      shouldPlayInBackground: mode.staysActiveInBackground ?? true,
      allowsBackgroundRecording: mode.staysActiveInBackground ?? true,
      interruptionMode: interruptionMode as 'mixWithOthers' | 'doNotMix' | 'duckOthers',
      interruptionModeAndroid: (mode.interruptionModeAndroid === 'duckOthers'
        ? 'duckOthers'
        : mode.interruptionModeAndroid === 'mixWithOthers'
          ? 'mixWithOthers'
          : 'doNotMix') as 'duckOthers' | 'doNotMix' | 'mixWithOthers',
      shouldRouteThroughEarpiece: mode.playThroughEarpieceAndroid ?? false,
    });
  },
};
