import { Image } from 'react-native';
import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import AuthContext from '../contexts/AuthContext';
import api from '../services/api';
import { merchantConnect } from '../services/stripeConnectRuntime';
import { STRIPE_CONNECT_APPEARANCE } from '../services/stripeAppearance';
import { COLORS } from '../src/constants/theme';

function Embedded({ instance, name, onExit, onError }) {
  const host = useRef(null);
  useEffect(() => {
    if (!instance || !host.current) return undefined;
    const element = instance.create(name);
    element.setOnLoadError?.(() => onError('No se pudo cargar esta sección de Stripe. Actualiza e intenta de nuevo.'));
    if (name === 'account-onboarding') element.setOnExit?.(onExit);
    host.current.appendChild(element);
    return () => element.remove();
  }, [instance, name, onExit, onError]);
  return <div ref={host} style={{ width: '100%', minWidth: 0 }} />;
}

export default function StripeConnectScreen({ navigation }) {
  const { user } = useContext(AuthContext);
  const [status, setStatus] = useState(null);
  const [instance, setInstance] = useState(null);
  const [tab, setTab] = useState('account-onboarding');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(async () => {
    const { data } = await api.get('/seller-payments/status');
    setStatus(data);
    return data;
  }, []);
  useEffect(() => {
    let active = true;
    setLoading(true); setError(''); setInstance(null);
    (async () => {
      let current = await refresh();
      if (!current.merchant) throw new Error('Esta cuenta no tiene un comercio asociado.');
      if (!current.configured) throw new Error('La configuración de la cuenta de cobro todavía no está habilitada en el servidor.');
      if (!current.connected) { await api.post('/seller-payments/connect'); current = await refresh(); }
      const connect = await merchantConnect(`${user.id}:${current.storeId}:${current.mode}`, {
        publishableKey: current.publishableKey,
        fetchClientSecret: async () => {
          const { data } = await api.post('/seller-payments/account-session');
          return data.clientSecret;
        },
        locale: 'es-419',
        appearance: STRIPE_CONNECT_APPEARANCE,
      });
      if (active) { setInstance(connect); setTab(current.canPublish ? 'account-management' : 'account-onboarding'); }
    })().catch(e => { if (active) setError(e.response?.data?.msg || e.message || 'No se pudo abrir Stripe.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refresh, attempt, user?.id]);
  const onExit = useCallback(async () => {
    try { const current = await refresh(); if (current.canPublish) setTab('account-management'); else navigation.goBack(); }
    catch { setError('No se pudo actualizar la cuenta. Intenta de nuevo.'); }
  }, [refresh]);
  return <ScrollView style={{ flex: 1, backgroundColor: '#FFF8F0' }} contentContainerStyle={{ padding: 20, width: '100%', maxWidth: 1000, alignSelf: 'center', gap: 16 }}>
    <View style={{ backgroundColor: '#FFF0DD', borderRadius: 20, padding: 20, alignItems: 'center', marginBottom: 16 }}><Image source={require('../assets/payment-brand/logo.png')} accessibilityLabel="Delicrunch" resizeMode="contain" style={{ width: 140, height: 140 }} /><Text style={{ color: '#703B1A', fontSize: 24, fontWeight: '800', marginTop: 12 }}>Activa los cobros de tu comercio</Text></View>
    <Text style={{ fontSize: 26, fontWeight: '900', color: COLORS.text }}>{status?.storeName || 'Cuenta de cobro'}</Text>
    <Text style={{ color: COLORS.textSecondary, lineHeight: 22 }}>Administra tu cuenta de Stripe, pagos y depósitos. La comisión de DeliCrunch es 20%; el comercio recibe 80% del precio del pack.</Text>
    {status && <View style={{ padding: 16, borderRadius: 16, backgroundColor: '#FFF0E5' }}><Text style={{ fontWeight: '900', color: COLORS.text }}>{status.canPublish ? 'Cuenta verificada' : 'Completa la configuración'}</Text><Text style={{ color: COLORS.textSecondary, lineHeight: 21, marginTop: 6 }}>{status.ready ? 'La cuenta está habilitada para recibir pagos con tarjeta.' : status.canPublish ? 'Tu cuenta ya está verificada. Los pagos con tarjeta están pendientes de activación en la plataforma.' : 'Completa la verificación de Stripe antes de publicar alimentos y recibir pagos.'}</Text></View>}
    {loading && <ActivityIndicator accessibilityLabel="Cargando Stripe" color={COLORS.primary} />}
    {!!error && <View><Text accessibilityRole="alert" style={{ color: '#B42318', lineHeight: 22 }}>{error}</Text><TouchableOpacity onPress={() => setAttempt(a => a + 1)} style={{ minHeight: 48, justifyContent: 'center' }}><Text style={{ color: COLORS.primary, fontWeight: '800' }}>Reintentar</Text></TouchableOpacity></View>}
    {!loading && instance && <>
      <Embedded instance={instance} name="notification-banner" onError={setError} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {[[status?.canPublish ? 'account-management' : 'account-onboarding', status?.canPublish ? 'Datos y verificación' : 'Configurar'], ['payments', 'Pagos'], ['payouts', 'Depósitos']].map(([name, label]) => <TouchableOpacity key={name} accessibilityRole="tab" accessibilityState={{ selected: tab === name }} onPress={() => { setError(''); setTab(name); }} style={{ minHeight: 48, paddingHorizontal: 18, justifyContent: 'center', borderRadius: 12, backgroundColor: tab === name ? COLORS.primary : '#FFF0E5' }}><Text style={{ color: tab === name ? '#fff' : COLORS.text, fontWeight: '800' }}>{label}</Text></TouchableOpacity>)}
      </View>
      <View style={{ backgroundColor: '#fff', borderRadius: 16, padding: 12, minHeight: 380 }}><Embedded instance={instance} name={tab} onExit={onExit} onError={setError} /></View>
    </>}
    <TouchableOpacity onPress={() => navigation.goBack()} style={{ minHeight: 48, justifyContent: 'center' }}><Text style={{ color: COLORS.primary, fontWeight: '800' }}>Volver</Text></TouchableOpacity>
  </ScrollView>;
}
