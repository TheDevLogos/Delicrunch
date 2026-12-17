import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import {
  ConnectAccountOnboarding,
  ConnectComponentsProvider,
  ConnectPayments,
  ConnectPayouts,
  initStripe,
  loadConnectAndInitialize,
} from '@stripe/stripe-react-native';
import api from '../services/api';
import { COLORS } from '../src/constants/theme';

const primary = COLORS.primary || '#F46A16';

export default function StripeConnectScreen({ navigation }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState(null);
  const [session, setSession] = useState(null);
  const [tab, setTab] = useState('onboarding');
  const [attempt, setAttempt] = useState(0);
  const sessionError = useRef('');

  const fetchStatus = useCallback(async () => {
    const { data } = await api.get('/seller-payments/status');
    setStatus(data);
    return data;
  }, []);

  const refresh = useCallback(async () => {
    try {
      return await fetchStatus();
    } catch (e) {
      const message = e.response?.data?.msg || 'No se pudo consultar Stripe.';
      sessionError.current = message;
      setError(message);
      return null;
    }
  }, [fetchStatus]);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setError('');
      setSession(null);
      sessionError.current = '';
      try {
        let current = await fetchStatus();
        if (!active) return;
        if (!current) throw new Error('No se pudo consultar la cuenta de cobro. Reintenta.');
        if (!current.merchant) throw new Error('Esta cuenta no tiene un comercio asociado.');
        if (!current.configured) throw new Error('La configuración de la cuenta de cobro todavía no está habilitada en el servidor.');
        if (!current.connected) {
          const { data } = await api.post('/seller-payments/connect');
          current = { ...current, connected: data.connected, canPublish: data.ready, publishableKey: data.publishableKey };
          const refreshed = await fetchStatus();
          if (refreshed) current = refreshed;
        }
        const publishableKey = current.publishableKey || process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY || '';
        if (!publishableKey) throw new Error('Stripe no devolvió la llave pública de la aplicación. Intenta de nuevo.');
        await initStripe({ publishableKey, urlScheme: 'delicrunch' });
        if (!active) return;
        setStatus(current);
        setSession({ publishableKey });
        // Si la cuenta ya está lista, abrir sus movimientos en lugar de forzar
        // de nuevo el formulario de alta. Si falta verificación, el componente
        // nativo de onboarding se abre automáticamente.
        setTab(current.ready ? 'payments' : 'onboarding');
      } catch (e) {
        if (active) setError(e.response?.data?.msg || e.message || 'No se pudo preparar la cuenta de Stripe.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [fetchStatus, attempt]);

  useEffect(() => {
    if (!session) return undefined;
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
    });
    return () => subscription.remove();
  }, [refresh, session]);

  const connectInstance = useMemo(() => {
    if (!session?.publishableKey) return null;
    return loadConnectAndInitialize({
      publishableKey: session.publishableKey,
      fetchClientSecret: async () => {
        try {
          const { data } = await api.post('/seller-payments/account-session');
          if (!data?.clientSecret) throw new Error('Stripe no devolvió una sesión válida para la cuenta de cobro.');
          sessionError.current = '';
          return data.clientSecret;
        } catch (e) {
          const message = e.response?.data?.msg || e.message || 'No se pudo abrir la configuración de la cuenta de cobro.';
          sessionError.current = message;
          setError(message);
          throw e;
        }
      },
      locale: 'es-419',
      appearance: { variables: { colorPrimary: primary, colorText: '#30231B', colorBackground: '#FFFFFF', borderRadius: '12px' } },
    });
  }, [session]);

  const onExit = async () => {
    if (sessionError.current) {
      setError(sessionError.current);
      return;
    }
    const next = await refresh();
    if (!next) return;
    if (next?.canPublish) {
      setError('');
      setTab('payments');
      return;
    }
    navigation.goBack();
  };

  if (loading) return <View style={styles.center}><ActivityIndicator color={primary} /><Text style={styles.copy}>Preparando tu cuenta de Stripe…</Text></View>;
  if (error) {
    return (
      <View style={styles.page}>
        <Text style={styles.title}>Cuenta de cobro</Text>
        <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
        <TouchableOpacity onPress={() => setAttempt(value => value + 1)} style={styles.button} accessibilityRole="button"><Text style={styles.buttonText}>Reintentar</Text></TouchableOpacity>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.secondaryButton} accessibilityRole="button"><Text style={styles.secondaryText}>Volver</Text></TouchableOpacity>
      </View>
    );
  }
  if (!connectInstance) {
    return <View style={styles.page}><Text accessibilityRole="alert" style={styles.error}>No se recibió la llave pública de Stripe. Intenta de nuevo.</Text><TouchableOpacity onPress={() => setAttempt(value => value + 1)} style={styles.button}><Text style={styles.buttonText}>Reintentar</Text></TouchableOpacity></View>;
  }

  const verified = Boolean(status?.canPublish);
  return (
    <ConnectComponentsProvider connectInstance={connectInstance}>
      <ScrollView style={styles.page} contentContainerStyle={styles.content}>
        <Text style={styles.title}>{status?.storeName || 'Cuenta de cobro'}</Text>
        <Text style={styles.copy}>Stripe recibe los pagos de tarjeta directamente en la cuenta de tu comercio. La comisión de DeliCrunch es 20%; el comercio recibe 80% del precio del pack. TheDevLogos cubre las tarifas de procesamiento.</Text>
        <View style={styles.status}>
          <Text style={styles.statusTitle}>{verified ? 'Cuenta verificada' : 'Completa la configuración'}</Text>
          <Text style={styles.copy}>{status?.ready
            ? 'La cuenta puede recibir pagos con tarjeta. Los depósitos siguen el calendario de Stripe y la cuenta bancaria que registres.'
            : verified
              ? 'Tu cuenta ya está verificada. Los pagos con tarjeta están pendientes de activación en la plataforma.'
              : 'Stripe te pedirá los datos necesarios para verificar el comercio y activar los depósitos. Sin este paso no puedes publicar alimentos.'}</Text>
        </View>
        <View style={styles.tabs}>
          {[['onboarding', verified ? 'Datos y verificación' : 'Configurar'], ['payments', 'Pagos'], ['payouts', 'Depósitos']].map(([key, label]) => (
            <TouchableOpacity key={key} accessibilityRole="tab" accessibilityState={{ selected: tab === key }} onPress={() => { setError(''); setTab(key); }} style={[styles.tab, tab === key && styles.tabActive]}>
              <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={styles.embedded}>
          {tab === 'onboarding' && (
            <ConnectAccountOnboarding
              title="Configura tu cuenta de cobro"
              onExit={onExit}
              collectionOptions={{ fields: 'currently_due', futureRequirements: 'include' }}
              onLoadError={reason => {
                const message = typeof reason === 'string' && reason
                  ? `Stripe no pudo cargar la configuración: ${reason}`
                  : 'Stripe no pudo cargar la configuración. Revisa tu conexión e intenta de nuevo.';
                sessionError.current = message;
                setError(message);
              }}
            />
          )}
          {tab === 'payments' && <ConnectPayments style={{ minHeight: 520 }} onLoadError={() => setError('No se pudo cargar el historial de pagos.')} />}
          {tab === 'payouts' && <ConnectPayouts style={{ minHeight: 520 }} onLoadError={() => setError('No se pudo cargar el historial de depósitos.')} />}
        </View>
      </ScrollView>
    </ConnectComponentsProvider>
  );
}

const styles = {
  page: { flex: 1, backgroundColor: '#FFF8F0' },
  content: { padding: 18, gap: 14 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF8F0', padding: 24 },
  title: { color: '#30231B', fontSize: 25, fontWeight: '900' },
  copy: { color: '#705F54', fontSize: 14, lineHeight: 21, marginTop: 6 },
  status: { padding: 16, borderRadius: 16, backgroundColor: '#FFF0E5' },
  statusTitle: { color: '#30231B', fontSize: 16, fontWeight: '800' },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tab: { minHeight: 48, justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: '#E8D9CB', paddingVertical: 11, paddingHorizontal: 14 },
  tabActive: { backgroundColor: primary, borderColor: primary },
  tabText: { color: '#705F54', fontWeight: '700' },
  tabTextActive: { color: '#FFFFFF' },
  embedded: { minHeight: 420, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 8 },
  error: { color: '#B42318', fontSize: 15, lineHeight: 22, marginTop: 12 },
  button: { minHeight: 50, justifyContent: 'center', alignItems: 'center', backgroundColor: primary, borderRadius: 12, marginTop: 16, paddingHorizontal: 16 },
  buttonText: { color: '#FFFFFF', fontWeight: '800' },
  secondaryButton: { minHeight: 48, justifyContent: 'center', alignItems: 'center', marginTop: 8 },
  secondaryText: { color: primary, fontWeight: '800' },
};
