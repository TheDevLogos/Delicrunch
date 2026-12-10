import React from 'react';
import Constants from 'expo-constants';
import { StripeProvider } from '@stripe/stripe-react-native';

const publishableKey = process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY
  || Constants.expoConfig?.extra?.stripePublishableKey
  || '';

export default function StripeRuntime({ children }) {
  return (
    <StripeProvider publishableKey={publishableKey} urlScheme="delicrunch">
      {children}
    </StripeProvider>
  );
}
