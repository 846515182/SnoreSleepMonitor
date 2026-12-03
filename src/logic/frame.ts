/**
 * 单帧声音分类 —— 纯逻辑，App 与「整晚模拟」共用同一套规则。
 *
 * 以前这段散落在 App.tsx 的 applyNativeResult 里，模拟测试只能照着抄一份，
 * 抄错了也发现不了；现在收敛到这里，单元测试跑的就是线上那一套。
 */

/** 鼾声最低音量（dBFS）：与 Android 原生 -60dBFS 推理静音门槛对齐，避免二次过滤丢掉已分类的轻鼾声 */
export const SNORE_MIN_DB = -60;
/** 疑似暂停的鼾声收口需为近场声；较轻的背景分类仍可参与鼾声结构判定，但不单独结束暂停。 */
export const APNEA_SNORE_MIN_DB = -48;

/**
 * 翻身/床体噪声的最低音量：被褥摩擦、床架吱呀通常在 -55dB 以上。
 * 再低就只剩远处环境声，不能算翻身。
 */
export const TURN_MIN_DB = -55;

/** YAMNet 异常呼吸音（喘息/喘鸣/喷气）置信度：只用于确认一次暂停结束 */
export const APNEA_SOUND_CONF = 0.45;

/** 默认阈值（设置页可调） */
export const DEFAULT_SNORE_CONFIDENCE = 0.55;
export const DEFAULT_GRIND_CONFIDENCE = 0.4;
export const DEFAULT_TALK_CONFIDENCE = 0.55;
/** 翻身/床体噪声阈值：不进设置页（属于记录性事件，过低会把空调摆风也收进来） */
export const DEFAULT_TURN_CONFIDENCE = 0.4;

export interface FrameInput {
  /** YAMNet 聚合后的 top 类别：snoring / grinding / talking / apnea / turn / noise */
  topClass: string;
  /** 各类别聚合置信度（0–1） */
  confidences: Record<string, number>;
  /** 本帧音量，dBFS（-100 表示几乎无声） */
  amplitudeDb: number;
}

export interface Thresholds {
  snore: number;
  grind: number;
  talk: number;
  /** 翻身/床体噪声阈值，默认 DEFAULT_TURN_CONFIDENCE */
  turn?: number;
}

export interface FrameFlags {
  snore: boolean;
  grind: boolean;
  talk: boolean;
  /** 翻身 / 床体噪声帧 */
  turn: boolean;
  /** 异常呼吸音（不代表一定是事件） */
  apneaSound: boolean;
  /** 任意事件帧：用于锚定静音起点、合并事件 */
  loud: boolean;
  /** 呼吸类声音：用于「收口」一次疑似暂停 */
  breath: boolean;
}

/**
 * 判断一帧属于哪类声音。
 *
 * 三道鼾声门槛：本帧 top 是 snoring、置信度过阈值、音量高于原生推理静音门槛。
 * 远处稳定噪声由事件级包络/呼吸结构过滤，不能用比原生推理门槛高 12dB 的帧门槛
 * 预先丢掉较轻的真实鼾声。
 */
export function classifyFrame(frame: FrameInput, t: Thresholds): FrameFlags {
  const sConf = frame.confidences.snoring ?? 0;
  const gConf = frame.confidences.grinding ?? 0;
  const tConf = frame.confidences.talking ?? 0;
  const aConf = frame.confidences.apnea ?? 0;
  const rConf = frame.confidences.turn ?? 0;
  const turnThreshold = t.turn ?? DEFAULT_TURN_CONFIDENCE;

  const snore =
    frame.topClass === 'snoring' && sConf >= t.snore && frame.amplitudeDb >= SNORE_MIN_DB;

  // 磨牙：置信度必须过用户阈值（此前这个阈值是死的），并且要压过鼾声/梦话；
  // 只有 high-confidence 或 top 类别明确是 grinding 才算，避免翻身、呼吸被算进来。
  const grind =
    gConf >= t.grind && (frame.topClass === 'grinding' || gConf >= 0.5) && gConf >= sConf && gConf >= tConf;

  // 梦话同样要求 top 类别是 talking，避免把电视/环境人声混进梦话统计。
  const talk = frame.topClass === 'talking' && tConf >= t.talk;

  /**
   * 翻身/床体噪声：床垫与床架的吱呀、被褥摩擦（rustle）、身体落床的闷响。
   *
   * 只在 top 类别就是 turn 时成立：这样它永远不会从鼾声/梦话/磨牙的帧里抢走事件，
   * 也避免"房间里刚好有点摩擦声"就把其他事件改判成翻身。音量下限挡掉远处环境声。
   */
  const turn =
    frame.topClass === 'turn' && rConf >= turnThreshold && frame.amplitudeDb >= TURN_MIN_DB;

  const loud = snore || grind || talk || turn;
  const apneaSound = aConf >= APNEA_SOUND_CONF;

  const breath = apneaSound || (snore && frame.amplitudeDb >= APNEA_SNORE_MIN_DB);
  return { snore, grind, talk, turn, apneaSound, loud, breath };
}
