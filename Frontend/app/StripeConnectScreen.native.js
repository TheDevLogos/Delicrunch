import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { ConnectAccountOnboarding, ConnectComponentsProvider, ConnectPayments, ConnectPayouts, loadConnectAndInitialize } from '@stripe/stripe-react-native';
import api from '../services/api';
import { COLORS } from '../src/constants/theme';

const primary = COLORS.primary || '#F46A16';

export default function StripeConnectScreen({ navigation }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState(null);
  const [session, setSession] = useState(null);
  const [tab, setTab] = useState('onboarding');

  const refresh = useCallback(async () => {
    try {
      const { data } = await api.get('/seller-payments/status');
      setStatus(data);
      return data;
    } catch (e) {
      setError(e.response?.data?.msg || 'No se pudo consultar Stripe.');
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        let current = await refresh();
        if (!current?.merchant) throw new Error('Esta cuenta no tiene un comercio asociado.');
        if (!current.configured) throw new Error('Administración aún no ha habilitado Stripe en este ambiente.');
        if (!current.connected) {
          const { data } = await api.post('/seller-payments/connect');
          current = { ...current, connected: data.connected, ready: data.ready, publishableKey: data.publishableKey };
        }
        if (active) {
          setStatus(current);
          setSession({ publishableKey: current.publishableKey || process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY || '' });
        }
      } catch (e) {
        if (active) setError(e.response?.data?.msg || e.message || 'No se pudo preparar la vinculación de Stripe.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [refresh]);

  const connectInstance = useMemo(() => {
    if (!session?.publishableKey) return null;
    return loadConnectAndInitialize({
      publishableKey: session.publishableKey,
      fetchClientSecret: async () => {
        const { data } = await api.post('/seller-payments/account-session');
        return data.clientSecret;
      },
      locale: 'es-419',
      appearance: { variables: { colorPrimary: primary, colorText: '#30231B', colorBackground: '#FFFFFF', borderRadius: '12px' } },
    });
  }, [session]);

  const onExit = async () => {
    const next = await refresh();
    if (next?.ready) setTab('payments');
    else navigation.goBack();
  };

  if (loading) return <View style={styles.center}><ActivityIndicator color={primary} /><Text style={styles.copy}>Preparando tu cuenta de Stripe…</Text></View>;
  if (error) return <View style={styles.page}><Text style={styles.title}>Cuenta de cobro</Text><Text accessibilityRole="alert" style={styles.error}>{error}</Text><TouchableOpacity onPress={() => navigation.goBack()} style={styles.button}><Text style={styles.buttonText}>Volver</Text></TouchableOpacity></View>;
  if (!connectInstance) return <View style={styles.page}><Text style={styles.error}>No se recibió la llave pública de Stripe. Contacta a Administración.</Text></View>;

  return (
    <ConnectComponentsProvider connectInstance={connectInstance}>
      <ScrollView style={styles.page} contentContainerStyle={styles.content}>
        <Text style={styles.title}>{status?.storeName || 'Cuenta de cobro'}</Text>
        <Text style={styles.copy}>Stripe recibe los pagos de tarjeta directamente en la cuenta de tu comercio. La comisión de DeliCrunch es 20%; el comercio recibe 80% del precio del pack. TheDevLogos cubre las tarifas de procesamiento.</Text>
        <View style={styles.status}><Text style={styles.statusTitle}>{status?.ready ? 'Cuenta lista para cobrar' : 'Completa la configuración'}</Text><Text style={styles.copy}>{status?.ready ? 'Los depósitos siguen el calendario de Stripe y la cuenta bancaria que registres.' : 'Stripe te pedirá los datos necesarios para verificar el comercio y activar los depósitos.'}</Text></View>
        <View style={styles.tabs}>
          {[["onboarding", status?.ready ? 'Perfil' : 'Configurar'], ['payments', 'Pagos'], ['payouts', 'Depósitos']].map(([key, label]) => (
            <TouchableOpacity key={key} onPress={() => setTab(key)} style={[styles.tab, tab === key && styles.tabActive]}><Text style={[styles.tabText, tab === key && styles.tabTextActive]}>{label}</Text></TouchableOpacity>
          ))}
        </View>
        <View style={styles.embedded}>
          {tab === 'onboarding' && <ConnectAccountOnboarding title="Configura tu cuenta" onExit={onExit} collectionOptions={{ fields: 'currently_due', futureRequirements: 'include' }} onLoadError={() => setError('Stripe no pudo cargar la configuración. Revisa tu conexión e intenta de nuevo.')} />}
          {tab === 'payments' && <ConnectPayments style={{ minHeight: 520 }} onLoadError={() => setError('No se pudo cargar el historial de pagos.')} />}
          {tab === 'payouts' && <ConnectPayouts style={{ minHeight: 520 }} onLoadError={() => setError('No se pudo cargar el historial de depósitos.')} />}
        </View>
      </ScrollView>
    </ConnectComponentsProvider>
  );
}

const styles = {
  page: { flex: 1, backgroundColor: '#FFF8F0' }, content: { padding: 18, gap: 14 }, center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF8F0' },
  title: { color: '#30231B', fontSize: 25, fontWeight: '900' }, copy: { color: '#705F54', fontSize: 14, lineHeight: 21, marginTop: 6 },
  status: { padding: 16, borderRadius: 16, backgroundColor: '#FFF0E5' }, statusTitle: { color: '#30231B', fontSize: 16, fontWeight: '800' },
  tabs: { flexDirection: 'row', gap: 8 }, tab: { borderRadius: 12, borderWidth: 1, borderColor: '#E8D9CB', paddingVertical: 11, paddingHorizontal: 14 }, tabActive: { backgroundColor: primary, borderColor: primary }, tabText: { color: '#705F54', fontWeight: '700' }, tabTextActive: { color: '#FFFFFF' },
  embedded: { minHeight: 420, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 8 }, error: { color: '#B42318', fontSize: 15, lineHeight: 22 }, button: { minHeight: 48, justifyContent: 'center', alignItems: 'center', backgroundColor: primary, borderRadius: 12, marginTop: 16 }, buttonText: { color: '#FFFFFF', fontWeight: '800' },
};
