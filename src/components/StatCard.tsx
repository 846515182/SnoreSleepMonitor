import React from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import type { AppStyles } from '../styles';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

interface StatCardProps {
  icon: IconName;
  color: string;
  value: string | number;
  label: string;
  /** 首页卡片显示次数下方的累计时长 */
  subText?: string;
  variant: 'home' | 'detail';
  styles: AppStyles;
}

/**
 * 首页与详情页的统计格统一实现。
 *
 * 每一格是一块浅色圆角小卡片（而不是用 1px 线硬切），三列等宽、
 * 自动换行，窄屏上不会因为固定分隔线把文字挤成两行。
 */
export function StatCard({ icon, color, value, label, subText, variant, styles }: StatCardProps) {
  if (variant === 'home') {
    return (
      <View style={styles.statTile}>
        <View style={[styles.statTileIcon, { backgroundColor: `${color}18` }]}>
          <Ionicons name={icon} size={15} color={color} />
        </View>
        <Text style={styles.statTileValue}>{value}</Text>
        <Text style={styles.statTileLabel}>{label}</Text>
        {subText ? <Text style={styles.statTileDuration}>{subText}</Text> : null}
      </View>
    );
  }
  return (
    <View style={styles.detailStatCard}>
      <View style={[styles.statTileIcon, { backgroundColor: `${color}18` }]}>
        <Ionicons name={icon} size={15} color={color} />
      </View>
      <Text style={styles.detailStatValue}>{value}</Text>
      <Text style={styles.detailStatLabel}>{label}</Text>
      {subText ? <Text style={styles.statTileDuration}>{subText}</Text> : null}
    </View>
  );
}
