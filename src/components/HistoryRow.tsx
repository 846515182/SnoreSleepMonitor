import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import {
  getApneaRiskColor,
  getApneaRiskLabel,
  getApneaRiskTextColor,
  getAudioQualityLabel,
  getQualityColor,
} from '../utils/labels';
import type { SleepSession } from '../types';
import type { Theme } from '../theme';
import type { AppStyles } from '../styles';
import { formatDuration, formatTime } from '../utils/format';

interface HistoryRowProps {
  session: SleepSession;
  T: Theme;
  styles: AppStyles;
  onPress: () => void;
}

/**
 * 历史记录列表项。
 *
 * 信息层级：时间与质量分 → 时长/风险/异常提示 → 六类事件计数。
 * 计数不再放进一格格底色胶囊，避免整张卡片看起来像贴满标签；
 * 风险等级也改成浅色底 + 彩色字，弱于右侧的分数徽标。
 */
export function HistoryRow({ session, T, styles, onPress }: HistoryRowProps) {
  const counts = [
    { icon: 'volume-high-outline', color: T.snoreText, value: session.snoreCount },
    { icon: 'git-branch-outline', color: T.grindText, value: session.grindCount },
    { icon: 'chatbubble-outline', color: T.talkText, value: session.talkCount },
    { icon: 'pulse-outline', color: T.apneaText, value: session.apneaCount },
    { icon: 'swap-horizontal-outline', color: T.turnText, value: session.turnCount ?? 0 },
    { icon: 'volume-medium-outline', color: T.noiseText, value: session.noiseCount ?? 0 },
  ] as const;
  const risk = session.apneaRisk || 'low';
  const riskColor = getApneaRiskColor(risk, T);
  const riskTextColor = getApneaRiskTextColor(risk, T);

  return (
    <TouchableOpacity style={styles.historyItem} onPress={onPress} activeOpacity={0.85}>
      <View style={styles.historyTop}>
        <Text style={styles.historyTime}>{formatTime(session.startTime)}</Text>
        <View style={styles.historyTopRight}>
          <View
            style={[styles.qualityBadge, { backgroundColor: getQualityColor(session.qualityScore, T) }]}
          >
            <Text style={styles.qualityText}>{session.qualityScore} 分</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={T.textTertiary} />
        </View>
      </View>

      <View style={styles.historyMetaRow}>
        <Ionicons name="time-outline" size={14} color={T.textTertiary} />
        <Text style={styles.historyMeta}>睡眠 {formatDuration(session.durationSeconds)}</Text>
        <View style={[styles.riskChip, { backgroundColor: `${riskColor}1A` }]}>
          <Text style={[styles.riskChipText, { color: riskTextColor }]}>
            {getApneaRiskLabel(risk)}
          </Text>
        </View>
        {session.interrupted && (
          <>
            <Ionicons name="alert-circle-outline" size={14} color={T.warningText} />
            <Text style={[styles.historyMeta, { color: T.warningText }]}>录音中断</Text>
          </>
        )}
      </View>

      {session.audioQuality && session.audioQuality.level !== 'good' && (
        <View style={styles.historyMetaRow}>
          <Ionicons
            name={session.audioQuality.level === 'poor' ? 'mic-off-outline' : 'mic-outline'}
            size={14}
            color={T.warningText}
          />
          <Text style={[styles.historyMeta, { color: T.warningText }]}>
            录音质量{getAudioQualityLabel(session.audioQuality.level)}
          </Text>
        </View>
      )}

      <View style={styles.historyCountRow}>
        {counts.map((item) => (
          <View key={item.icon} style={styles.historyCount}>
            <Ionicons name={item.icon} size={14} color={item.color} />
            <Text style={styles.historyCountText}>{item.value}</Text>
          </View>
        ))}
      </View>
    </TouchableOpacity>
  );
}
