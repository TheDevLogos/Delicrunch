import React, { useEffect } from 'react';
import { Linking } from 'react-native';
import Constants from 'expo-constants';
import { StripeProvider, useStripe } from '@stripe/stripe-react-native';

const publishableKey = process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY
  || Constants.expoConfig?.extra?.stripePublishableKey || '';
function StripeRedirects() {
  const { handleURLCallback } = useStripe();
  useEffect(() => {
    let active = true;
    const handle = url => { if (active && url?.startsWith(`${Constants.expoConfig?.extra?.stripeUrlScheme || 'delicrunch'}://stripe-redirect`)) handleURLCallback(url).catch(() => {}); };
    Linking.getInitialURL().then(handle).catch(() => {});
    const subscription = Linking.addEventListener('url', ({ url }) => handle(url));
    return () => { active = false; subscription.remove(); };
  }, [handleURLCallback]);
  return null;
}
export default function StripeRuntime({ children }) {
  return <StripeProvider publishableKey={publishableKey} urlScheme={Constants.expoConfig?.extra?.stripeUrlScheme || 'delicrunch'}><StripeRedirects />{children}</StripeProvider>;
}
