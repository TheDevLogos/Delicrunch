import { Image } from 'react-native';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Text, TouchableOpacity, View } from 'react-native';
import { initStripe, useStripe } from '@stripe/stripe-react-native';
import api from '../services/api';
import { COLORS } from '../src/constants/theme';

export default function SecureCardScreen({ route, navigation }) {
  const { initPaymentSheet, presentPaymentSheet } = useStripe();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (!route.params?.storeId) throw new Error('Selecciona un comercio antes de guardar la tarjeta.');
        const { data } = await api.post('/checkout/card-setup', { storeId: route.params.storeId, surface: 'native' });
        await initStripe({ publishableKey: data.publishableKey, stripeAccountId: data.stripeAccountId, urlScheme: 'delicrunch' });
        const setup = {
          merchantDisplayName: 'DeliCrunch',
          setupIntentClientSecret: data.setupIntentClientSecret,
          customerId: data.customerId,
          returnURL: 'delicrunch://stripe-redirect',
          appearance: { colors: { primary: COLORS.primary } },
        };
        if (data.customerEphemeralKeySecret) setup.customerEphemeralKeySecret = data.customerEphemeralKeySecret;
        if (data.customerSessionClientSecret) setup.customerSessionClientSecret = data.customerSessionClientSecret;
        const initialized = await initPaymentSheet(setup);
        if (initialized.error) throw new Error(initialized.error.message || 'No se pudo preparar el formulario seguro.');
        const result = await presentPaymentSheet();
        if (result.error) {
          if (result.error.code !== 'Canceled') throw new Error(result.error.message || 'Stripe no pudo guardar la tarjeta.');
          if (active) navigation.goBack();
          return;
        }
        if (active) {
          Alert.alert('Tarjeta guardada', 'La tarjeta quedó asociada de forma segura a este comercio.');
          navigation.goBack();
        }
      } catch (e) {
        if (active) setError(e.response?.data?.msg || e.message || 'No se pudo guardar la tarjeta.');
      } finally {
        if (active) setBusy(false);
      }
    })();
    return () => { active = false; };
  }, [route.params?.storeId]);

  return <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: '#FFF8F0' }}><View style={{ backgroundColor: '#FFF0DD', borderRadius: 20, padding: 20, alignItems: 'center', marginBottom: 16 }}><Image source={require('../assets/payment-brand/logo.png')} accessibilityLabel="Delicrunch" resizeMode="contain" style={{ width: 140, height: 140 }} /><Text style={{ color: '#703B1A', fontSize: 24, fontWeight: '800', marginTop: 12 }}>Tus pagos, más ágiles</Text></View>{busy ? <><ActivityIndicator color={COLORS.primary} /><Text style={{ marginTop: 12, color: COLORS.textSecondary }}>Abriendo el formulario seguro de Stripe…</Text></> : error ? <><Text accessibilityRole="alert" style={{ color: COLORS.error, textAlign: 'center', lineHeight: 22 }}>{error}</Text><TouchableOpacity onPress={() => navigation.goBack()} style={{ minHeight: 48, justifyContent: 'center' }}><Text style={{ color: COLORS.primary, fontWeight: '800' }}>Volver</Text></TouchableOpacity></> : null}</View>;
}
