import {AppView as View} from '../../theme/runtime';
import {createAppStyles,withAppTheme,isAppDark,AppText as Text} from '../../theme/runtime';
import React from 'react';
import { Image } from 'react-native';
import BrandLogo from '../../components/BrandLogo';
import { COLORS, SPACING } from '../../src/constants/theme';

const Header = ({ title = 'DELICRUNCH', subtitle = 'RESCATA • COME • AHORRA', large = false, inverted = false }) => {
  return (
    <View style={styles.headerTop}>
      <BrandLogo width={large?270:180} height={large?90:48} dark={inverted}/>
      {!!subtitle&&large&&<Text style={[styles.subtitle,inverted&&styles.inverted]}>{subtitle}</Text>}
    </View>
  );
};

const styles = createAppStyles({
  headerTop: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: SPACING.md,
    paddingBottom: SPACING.sm,
  },
  topLogo: {
    width: 110,
    height: 110,
    marginBottom: SPACING.sm,
  },
  topLogoLarge: {
    width: 165,
    height: 165,
  },
  title: {
    fontSize: 32,
    fontWeight: '900',
    color: COLORS.primary,
    textAlign: 'center',
    letterSpacing: 1.5,
  },
  subtitle: {
    fontSize: 13,
    color: COLORS.text,
    textAlign: 'center',
    marginTop: 6,
    fontWeight: '700',
  },
  inverted: { color: COLORS.white },
});

export default withAppTheme(Header);
