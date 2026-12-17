import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import type { AppStyles } from '../styles';
import type { Theme } from '../theme';

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  onBack: () => void;
  T: Theme;
  styles: AppStyles;
}

/**
 * 二级页面顶栏：返回按钮 + 左对齐标题。
 *
 * 左对齐比「标题居中 + 两侧占位」更适合长中文标题，也不会在窄屏上把标题挤断；
 * 顶栏背景与页面底色一致，内容区不再被一条横线切成两半。
 */
export function ScreenHeader({ title, subtitle, onBack, T, styles }: ScreenHeaderProps) {
  return (
    <View style={styles.headerBar}>
      <TouchableOpacity
        style={styles.headerBack}
        onPress={onBack}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel="返回"
        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
      >
        <Ionicons name="chevron-back" size={22} color={T.text} />
      </TouchableOpacity>
      <View style={styles.headerTitles}>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.headerSubtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
