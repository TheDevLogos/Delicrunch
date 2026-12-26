import { Image } from 'react-native';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';
import api from '../services/api';
import { COLORS } from '../src/constants/theme';

function SetupForm({ secret, onComplete, onCancel }) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    if (!stripe || !elements || busy) return;
    setBusy(true);
    setError('');
    try {
      const submitted = await elements.submit();
      if (submitted.error) throw new Error(submitted.error.message || 'Revisa los datos de la tarjeta.');
      const result = await stripe.confirmSetup({ elements, clientSecret: secret, confirmParams: { return_url: window.location.href }, redirect: 'if_required' });
      if (result.error) throw new Error(result.error.message || 'Stripe no pudo guardar la tarjeta.');
      onComplete();
    } catch (e) { setError(e.message || 'No se pudo guardar la tarjeta.'); }
    finally { setBusy(false); }
  };
  return <View style={{ backgroundColor: '#FFFFFF', borderRadius: 18, padding: 20, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
    <Text style={{ color: COLORS.text, fontSize: 21, fontWeight: '900' }}>Guardar tarjeta</Text>
    <Text style={{ color: COLORS.textSecondary, fontSize: 14, lineHeight: 21, marginVertical: 10 }}>Stripe guarda la tarjeta de forma segura para futuras compras que confirmes con este comercio.</Text>
    <PaymentElement options={{ layout: 'tabs' }} />
    {!!error && <Text accessibilityRole="alert" style={{ color: COLORS.error, marginTop: 12 }}>{error}</Text>}
    <TouchableOpacity disabled={busy || !stripe} onPress={save} style={{ marginTop: 18, minHeight: 50, borderRadius: 12, backgroundColor: COLORS.primary, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.6 : 1 }}>{busy ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', fontWeight: '800' }}>Guardar tarjeta</Text>}</TouchableOpacity>
    <TouchableOpacity disabled={busy} onPress={onCancel} style={{ minHeight: 44, justifyContent: 'center', alignItems: 'center' }}><Text style={{ color: COLORS.primary, fontWeight: '700' }}>Cancelar</Text></TouchableOpacity>
  </View>;
}

export default function SecureCardScreen({ route, navigation }) {
  const [setup, setSetup] = useState(null);
  const [stripePromise, setStripePromise] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (!route.params?.storeId) throw new Error('Selecciona un comercio antes de guardar la tarjeta.');
        const { data } = await api.post('/checkout/card-setup', { storeId: route.params.storeId, surface: 'web' });
        if (active) {
          setSetup(data);
          setStripePromise(loadStripe(data.publishableKey, { stripeAccount: data.stripeAccountId }));
        }
      } catch (e) { if (active) setError(e.response?.data?.msg || e.message || 'No se pudo preparar el formulario de Stripe.'); }
    })();
    return () => { active = false; };
  }, [route.params?.storeId]);
  const done = () => { navigation.goBack(); };
  return <View style={{ flex: 1, backgroundColor: '#FFF8F0', justifyContent: 'center', padding: 18 }}><View style={{ backgroundColor: '#FFF0DD', borderRadius: 20, padding: 20, alignItems: 'center', marginBottom: 16 }}><Image source={require('../assets/payment-brand/logo.png')} accessibilityLabel="Delicrunch" resizeMode="contain" style={{ width: 140, height: 140 }} /><Text style={{ color: '#703B1A', fontSize: 24, fontWeight: '800', marginTop: 12 }}>Tus pagos, más ágiles</Text></View>{error ? <Text accessibilityRole="alert" style={{ color: COLORS.error, textAlign: 'center' }}>{error}</Text> : setup && stripePromise ? <Elements stripe={stripePromise} options={{ clientSecret: setup.setupIntentClientSecret, customerSessionClientSecret: setup.customerSessionClientSecret, appearance: { theme: 'stripe', variables: { colorPrimary: COLORS.primary } } }}><SetupForm secret={setup.setupIntentClientSecret} onComplete={done} onCancel={() => navigation.goBack()} /></Elements> : <View style={{ alignItems: 'center' }}><ActivityIndicator color={COLORS.primary} /><Text style={{ marginTop: 12, color: COLORS.textSecondary }}>Preparando el formulario seguro de Stripe…</Text></View>}</View>;
}
