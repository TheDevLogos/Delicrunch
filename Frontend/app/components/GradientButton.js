import {AppView as View,AppTouchableOpacity as TouchableOpacity} from '../../theme/runtime';
import {createAppStyles,withAppTheme,isAppDark,AppText as Text} from '../../theme/runtime';
import React from 'react';

import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../../src/constants/theme';

const GradientButton = ({ title, onPress, style, disabled, iconName }) => {
  const gradientColors = [COLORS.primary, COLORS.primaryDark];

  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} activeOpacity={0.8} style={style}>
      <LinearGradient colors={gradientColors} start={[0, 0]} end={[1, 0]} style={styles.gradient}>
        <View style={styles.inner}>
          {iconName && <Ionicons name={iconName} size={18} color="#fff" style={{ marginRight: 8 }} />}
          <Text style={styles.text}>{title}</Text>
        </View>
      </LinearGradient>
    </TouchableOpacity>
  );
};

const styles = createAppStyles({
  gradient: {
    borderRadius: 15,
    paddingVertical: 16,
    paddingHorizontal: 16,
  },
  inner: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  text: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 16,
  },
});

export default withAppTheme(GradientButton);
