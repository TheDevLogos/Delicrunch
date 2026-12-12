import Constants from 'expo-constants';
import React from 'react';
import StripeRuntime from './components/StripeRuntime';
import StripeReturnBridge from './components/StripeReturnBridge';
import AppThemeProvider,{useAppTheme} from './theme/AppThemeProvider';
import {DefaultTheme,DarkTheme} from '@react-navigation/native';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import LaunchIntroGate from './components/LaunchIntroGate';
import CoverageGate from './components/CoverageGate';
import FlashCampaignGate from './components/FlashCampaignGate';
import ProfileSetupGate from './components/ProfileSetupGate';
import AppNavigator from './navigation/AppNavigator';
import { AuthProvider } from './contexts/AuthProvider';
import { LocationProvider } from './contexts/LocationContext';
import { GamificationProvider } from './contexts/GamificationContext';
import MarketingLocationBridge from './components/MarketingLocationBridge';
import PushBridge from './components/PushBridge';
import {InboxProvider} from './contexts/InboxContext';
import { navigationRef } from './navigation/navigationRef';

const linking = {
  prefixes: ['https://delicrunch.vercel.app', `${Constants.expoConfig?.extra?.stripeUrlScheme || 'delicrunch'}://`],
  config: {
    screens: {
      ResetPassword: 'reset-password/:token',
    },
  },
};

function ThemedApp() {
  const {isDarkMode}=useAppTheme();
  return (
    <SafeAreaProvider>
      <LaunchIntroGate><AuthProvider>
        <LocationProvider>
          <GamificationProvider>
            <InboxProvider>
            <NavigationContainer theme={isDarkMode?{...DarkTheme,colors:{...DarkTheme.colors,background:'#171411',card:'#241F1B',text:'#F7EEE5',primary:'#F46A16'}}:DefaultTheme} linking={linking} ref={navigationRef}>
              <AppNavigator />
              <PushBridge />
              <StripeReturnBridge />
              <MarketingLocationBridge />
              <ProfileSetupGate /><CoverageGate/><FlashCampaignGate/>
            </NavigationContainer>
            </InboxProvider>
          </GamificationProvider>
        </LocationProvider>
      </AuthProvider></LaunchIntroGate>
    </SafeAreaProvider>
  );
}

export default function App(){return <StripeRuntime><AppThemeProvider><ThemedApp/></AppThemeProvider></StripeRuntime>;}
