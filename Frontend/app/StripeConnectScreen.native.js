import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Image, StatusBar } from 'react-native';
import {
  ConnectAccountOnboarding,
  ConnectComponentsProvider,
  ConnectPayments,
  ConnectPayouts,
  initStripe,
  loadConnectAndInitialize,
} from '@stripe/stripe-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { AppScrollView as ScrollView, AppText as Text, AppTouchableOpacity as TouchableOpacity, AppView as View, createAppStyles, withAppTheme } from '../theme/runtime';
import SafeAreaView from '../components/ScreenSafeArea';
import BrandLogo from '../components/BrandLogo';
import api from '../services/api';
import { STRIPE_CONNECT_APPEARANCE } from '../services/stripeAppearance';
import { COLORS } from '../src/constants/theme';

const BRAND = {
  orange: '#F46A16',
  orangeDeep: '#CE4D08',
  cocoa: '#2D211B',
  cream: '#FFF8F0',
  peach: '#FFF0E5',
  line: '#EADBCF',
  green: '#16834B',
  greenSoft: '#E8F7EE',
  muted: '#77675D',
};

const BENEFITS = [
  { icon: 'cash-multiple', value: '80%', label: 'para tu comercio', color: BRAND.orange },
  { icon: 'bank-transfer-out', value: 'Directo', label: 'a tu cuenta bancaria', color: '#3478C9' },
  { icon: 'shield-check-outline', value: 'Seguro', label: 'con Stripe', color: BRAND.green },
];

const CHECKLIST = [
  { icon: 'storefront-outline', text: 'Datos del negocio y de su representante.' },
  { icon: 'card-outline', text: 'Cuenta bancaria donde Stripe hará los depósitos.' },
  { icon: 'document-text-outline', text: 'Identificación o documentos fiscales, si Stripe los solicita.' },
];

function BrandedLoading() {
  return (
    <SafeAreaView style={styles.stateRoot}>
      <StatusBar barStyle="dark-content" backgroundColor={BRAND.cream} />
      <View style={styles.loadingMascotWrap}>
        <Image source={require('../assets/payment-brand/logo.png')} style={styles.loadingMascot} resizeMode="contain" />
      </View>
      <BrandLogo width={166} height={43} />
      <ActivityIndicator color={BRAND.orange} size="large" style={{ marginTop: 22 }} />
      <Text style={styles.loadingTitle}>Preparando tu cuenta de cobro</Text>
      <Text style={styles.loadingCopy}>Estamos conectando de forma segura con Stripe…</Text>
    </SafeAreaView>
  );
}

export function StripeConnectContent({
  status,
  error,
  tab,
  onboardingOpen,
  onOpenOnboarding,
  onRetry,
  onRefresh,
  onBack,
  onTab,
  onboardingContent,
  paymentsContent,
  payoutsContent,
}) {
  const verified = Boolean(status?.canPublish);
  const ready = Boolean(status?.ready);
  const activeStep = ready ? 3 : verified ? 2 : status?.connected ? 1 : 1;
  const completedSteps = ready ? 3 : verified ? 2 : 0;
  const steps = ['Tu cuenta', 'Verificación', 'Cobros activos'];

  if (error) {
    return (
      <SafeAreaView style={styles.stateRoot}>
        <StatusBar barStyle="dark-content" backgroundColor={BRAND.cream} />
        <ScrollView contentContainerStyle={styles.errorContent}>
          <View style={styles.errorMascotWrap}>
            <Image source={require('../assets/payment-brand/logo.png')} style={styles.errorMascot} resizeMode="contain" />
          </View>
          <Text accessibilityRole="alert" style={styles.errorTitle}>No pudimos abrir tu cuenta de cobro</Text>
          <Text style={styles.errorCopy}>{error}</Text>
          <TouchableOpacity onPress={onRetry} style={styles.primaryTouch} accessibilityRole="button">
            <LinearGradient colors={['#FF8533', BRAND.orange, BRAND.orangeDeep]} start={[0, 0]} end={[1, 1]} style={styles.primaryGradient}>
              <Ionicons name="refresh" size={20} color="#FFFFFF" />
              <Text style={styles.primaryText}>Reintentar</Text>
            </LinearGradient>
          </TouchableOpacity>
          <TouchableOpacity onPress={onBack} style={styles.secondaryButton} accessibilityRole="button">
            <Text style={styles.secondaryText}>Volver</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar barStyle="dark-content" backgroundColor={BRAND.cream} />
      {onboardingOpen && onboardingContent}
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={['#32190D', '#8B3509', '#F46A16']} locations={[0, 0.48, 1]} start={[0, 0]} end={[1, 1]} style={styles.hero}>
          <View style={styles.heroGlow} pointerEvents="none" />
          <View style={styles.heroTopRow}>
            <View style={styles.logoBadge}>
              <BrandLogo width={136} height={38} />
            </View>
            <View style={styles.securePill}>
              <Ionicons name="lock-closed" size={13} color="#FFFFFF" />
              <Text style={styles.securePillText}>Stripe Connect</Text>
            </View>
          </View>
          <View style={styles.heroMain}>
            <View style={styles.heroCopy}>
              <Text style={styles.eyebrow}>COBROS DELICRUNCH</Text>
              <Text style={styles.heroTitle}>Tu negocio,{`\n`}lista para cobrar.</Text>
              <Text style={styles.heroSubtitle}>Recibe pagos con tarjeta de forma segura y consulta tus depósitos desde un solo lugar.</Text>
            </View>
            <View style={styles.mascotBubble}>
              <Image source={require('../assets/payment-brand/logo.png')} style={styles.heroMascot} resizeMode="contain" />
            </View>
          </View>
        </LinearGradient>

        <View style={[styles.statusCard, ready && styles.statusCardReady]}>
          <View style={styles.statusTopRow}>
            <View style={[styles.statusIcon, ready ? styles.statusIconReady : verified ? styles.statusIconVerified : styles.statusIconPending]}>
              <Ionicons name={ready ? 'checkmark-circle' : verified ? 'shield-checkmark' : 'hourglass-outline'} size={25} color={ready ? BRAND.green : BRAND.orangeDeep} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.statusTitle}>{ready ? 'Todo listo para cobrar' : verified ? 'Cuenta verificada' : 'Completa tu verificación'}</Text>
              <Text style={styles.statusCopy}>{ready
                ? 'Tu cuenta puede recibir pagos con tarjeta y los depósitos siguen el calendario de Stripe.'
                : verified
                  ? 'Stripe ya validó tus datos. Los pagos con tarjeta están pendientes de activación en la plataforma.'
                  : status?.connected
                    ? 'Tu cuenta ya fue creada. Termina de capturar la información que Stripe solicite.'
                    : 'Crea y verifica tu cuenta de Stripe antes de publicar alimentos y recibir pagos.'}</Text>
            </View>
          </View>

          <View style={styles.stepsWrap}>
            {steps.map((label, index) => {
              const number = index + 1;
              const done = number <= completedSteps;
              const active = !done && number === activeStep;
              return (
                <React.Fragment key={label}>
                  <View style={styles.stepItem}>
                    <View style={[styles.stepDot, done && styles.stepDotDone, active && styles.stepDotActive]}>
                      {done ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : <Text style={[styles.stepNumber, active && { color: '#FFFFFF' }]}>{number}</Text>}
                    </View>
                    <Text style={[styles.stepLabel, (done || active) && styles.stepLabelCurrent]} numberOfLines={1}>{label}</Text>
                  </View>
                  {index < steps.length - 1 && <View style={[styles.stepLine, number < completedSteps && styles.stepLineDone]} />}
                </React.Fragment>
              );
            })}
          </View>
        </View>

        {verified && (
          <View style={styles.segment} accessibilityRole="tablist">
            {[
              ['overview', 'Resumen', 'grid-outline'],
              ['payments', 'Pagos', 'receipt-outline'],
              ['payouts', 'Depósitos', 'wallet-outline'],
            ].map(([key, label, icon]) => (
              <TouchableOpacity key={key} accessibilityRole="tab" accessibilityState={{ selected: tab === key }} onPress={() => onTab(key)} style={[styles.segmentItem, tab === key && styles.segmentItemActive]}>
                <Ionicons name={icon} size={17} color={tab === key ? '#FFFFFF' : BRAND.muted} />
                <Text style={[styles.segmentText, tab === key && styles.segmentTextActive]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {tab === 'overview' && (
          <>
            <View style={styles.benefitsRow}>
              {BENEFITS.map(item => (
                <View key={item.value} style={styles.benefitCard}>
                  <View style={[styles.benefitIcon, { backgroundColor: `${item.color}18` }]}>
                    <MaterialCommunityIcons name={item.icon} size={22} color={item.color} />
                  </View>
                  <Text style={styles.benefitValue}>{item.value}</Text>
                  <Text style={styles.benefitLabel}>{item.label}</Text>
                </View>
              ))}
            </View>

            {!verified ? (
              <View style={styles.infoCard}>
                <View style={styles.sectionTitleRow}>
                  <View style={styles.sectionIcon}><Ionicons name="sparkles" size={19} color={BRAND.orangeDeep} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sectionTitle}>Antes de comenzar</Text>
                    <Text style={styles.sectionSubtitle}>Ten a la mano esta información. Puedes guardar y continuar después.</Text>
                  </View>
                </View>
                {CHECKLIST.map(item => (
                  <View key={item.text} style={styles.checkRow}>
                    <View style={styles.checkIcon}><Ionicons name={item.icon} size={18} color={BRAND.orangeDeep} /></View>
                    <Text style={styles.checkText}>{item.text}</Text>
                  </View>
                ))}
                <View style={styles.privacyNote}>
                  <Ionicons name="shield-checkmark-outline" size={17} color={BRAND.green} />
                  <Text style={styles.privacyText}>Stripe procesa y protege tus datos. DeliCrunch no almacena tus documentos de identidad ni tu cuenta bancaria.</Text>
                </View>
              </View>
            ) : (
              <View style={styles.managementCard}>
                <View style={styles.sectionTitleRow}>
                  <View style={[styles.sectionIcon, { backgroundColor: BRAND.greenSoft }]}><Ionicons name="shield-checkmark" size={19} color={BRAND.green} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sectionTitle}>Tu cuenta está protegida</Text>
                    <Text style={styles.sectionSubtitle}>Si cambian tus datos bancarios o los requisitos de Stripe, actualiza tu información aquí.</Text>
                  </View>
                </View>
              </View>
            )}

            {!verified ? (
              <TouchableOpacity onPress={onOpenOnboarding} style={styles.primaryTouch} activeOpacity={0.88} accessibilityRole="button" accessibilityLabel="Comenzar verificación con Stripe">
                <LinearGradient colors={['#FF8A3D', BRAND.orange, BRAND.orangeDeep]} start={[0, 0]} end={[1, 1]} style={styles.primaryGradient}>
                  <Ionicons name="shield-checkmark" size={22} color="#FFFFFF" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.primaryText}>Comenzar verificación con Stripe</Text>
                    <Text style={styles.primaryHint}>Formulario seguro · unos minutos</Text>
                  </View>
                  <Ionicons name="arrow-forward" size={21} color="#FFFFFF" />
                </LinearGradient>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity onPress={onOpenOnboarding} style={styles.outlineButton} activeOpacity={0.8} accessibilityRole="button">
                <Ionicons name="create-outline" size={20} color={BRAND.orangeDeep} />
                <Text style={styles.outlineButtonText}>Actualizar mis datos en Stripe</Text>
                <Ionicons name="arrow-forward" size={18} color={BRAND.orangeDeep} />
              </TouchableOpacity>
            )}

            <TouchableOpacity onPress={onRefresh} style={styles.refreshRow} accessibilityRole="button">
              <Ionicons name="refresh" size={16} color={BRAND.orangeDeep} />
              <Text style={styles.refreshText}>Actualizar estado de mi cuenta</Text>
            </TouchableOpacity>

            <View style={styles.feeNote}>
              <Ionicons name="information-circle-outline" size={19} color={BRAND.muted} />
              <Text style={styles.feeText}>El pago se realiza directo a tu cuenta de Stripe: <Text style={styles.feeStrong}>80% para tu comercio y 20% para DeliCrunch</Text>. TheDevLogos cubre las tarifas de procesamiento.</Text>
            </View>
          </>
        )}

        {tab === 'payments' && (
          <View style={styles.embeddedCard}>
            <View style={styles.embeddedHeader}>
              <View style={styles.sectionIcon}><Ionicons name="receipt-outline" size={19} color={BRAND.orangeDeep} /></View>
              <View style={{ flex: 1 }}><Text style={styles.sectionTitle}>Pagos de tu comercio</Text><Text style={styles.sectionSubtitle}>Consulta cobros, reembolsos y disputas procesados por Stripe.</Text></View>
            </View>
            {paymentsContent}
          </View>
        )}

        {tab === 'payouts' && (
          <View style={styles.embeddedCard}>
            <View style={styles.embeddedHeader}>
              <View style={styles.sectionIcon}><Ionicons name="wallet-outline" size={19} color={BRAND.orangeDeep} /></View>
              <View style={{ flex: 1 }}><Text style={styles.sectionTitle}>Depósitos y liquidaciones</Text><Text style={styles.sectionSubtitle}>Revisa cuándo llegarán tus fondos y el historial de depósitos.</Text></View>
            </View>
            {payoutsContent}
          </View>
        )}

        <View style={styles.trustFooter}>
          <Ionicons name="lock-closed" size={14} color={BRAND.muted} />
          <Text style={styles.trustFooterText}>Conexión cifrada · Procesado por Stripe Connect</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

export default function StripeConnectScreen({ navigation }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState(null);
  const [session, setSession] = useState(null);
  const [tab, setTab] = useState('overview');
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const sessionError = useRef('');

  const fetchStatus = useCallback(async () => {
    const { data } = await api.get('/seller-payments/status');
    setStatus(data);
    return data;
  }, []);

  const refresh = useCallback(async () => {
    try {
      const next = await fetchStatus();
      setError('');
      return next;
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
      setOnboardingOpen(false);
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
        setTab('overview');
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
      if (state === 'active') fetchStatus().catch(() => {});
    });
    return () => subscription.remove();
  }, [fetchStatus, session]);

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
          setOnboardingOpen(false);
          setError(message);
          throw e;
        }
      },
      locale: 'es-419',
      appearance: STRIPE_CONNECT_APPEARANCE,
    });
  }, [session]);

  const openOnboarding = () => {
    if (!connectInstance) {
      setError('Stripe todavía no está listo. Actualiza el estado e intenta de nuevo.');
      return;
    }
    sessionError.current = '';
    setError('');
    setOnboardingOpen(true);
  };

  const onExit = async () => {
    setOnboardingOpen(false);
    if (sessionError.current) {
      setError(sessionError.current);
      return;
    }
    await refresh();
    setTab('overview');
  };

  if (loading) return <BrandedLoading />;

  if (!connectInstance && !error) {
    return (
      <StripeConnectContent
        status={status}
        error="No se recibió la llave pública de Stripe. Intenta de nuevo."
        tab="overview"
        onRetry={() => setAttempt(value => value + 1)}
        onBack={() => navigation.goBack()}
        onRefresh={() => setAttempt(value => value + 1)}
        onTab={() => {}}
        onOpenOnboarding={() => {}}
      />
    );
  }

  return (
    <ConnectComponentsProvider connectInstance={connectInstance}>
      <StripeConnectContent
        status={status}
        error={error}
        tab={tab}
        onboardingOpen={onboardingOpen}
        onOpenOnboarding={openOnboarding}
        onRetry={() => setAttempt(value => value + 1)}
        onRefresh={refresh}
        onBack={() => navigation.goBack()}
        onTab={key => { setError(''); setTab(key); }}
        onboardingContent={onboardingOpen ? (
          <ConnectAccountOnboarding
            title="DeliCrunch · Cuenta de cobro"
            onExit={onExit}
            collectionOptions={{ fields: 'currently_due', futureRequirements: 'include' }}
            onLoadError={reason => {
              const message = typeof reason === 'string' && reason
                ? `Stripe no pudo cargar la configuración: ${reason}`
                : 'Stripe no pudo cargar la configuración. Revisa tu conexión e intenta de nuevo.';
              sessionError.current = message;
              setOnboardingOpen(false);
              setError(message);
            }}
          />
        ) : null}
        paymentsContent={tab === 'payments' ? <ConnectPayments style={{ height: 540 }} onLoadError={() => { setTab('overview'); setError('No se pudo cargar el historial de pagos. Actualiza e intenta de nuevo.'); }} /> : null}
        payoutsContent={tab === 'payouts' ? <ConnectPayouts style={{ height: 540 }} onLoadError={() => { setTab('overview'); setError('No se pudo cargar el historial de depósitos. Actualiza e intenta de nuevo.'); }} /> : null}
      />
    </ConnectComponentsProvider>
  );
}

const styles = createAppStyles({
  root: { flex: 1, backgroundColor: BRAND.cream },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 34, gap: 14, maxWidth: 720, width: '100%', alignSelf: 'center' },

  stateRoot: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: BRAND.cream, padding: 28 },
  loadingMascotWrap: { width: 126, height: 126, borderRadius: 63, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BRAND.line, marginBottom: 18, shadowColor: '#5B2D0B', shadowOpacity: 0.1, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 5 },
  loadingMascot: { width: 106, height: 106 },
  loadingTitle: { marginTop: 18, fontSize: 20, fontWeight: '900', color: BRAND.cocoa, textAlign: 'center' },
  loadingCopy: { marginTop: 6, fontSize: 14, lineHeight: 21, color: BRAND.muted, textAlign: 'center' },
  errorContent: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 26, paddingVertical: 40 },
  errorMascotWrap: { width: 138, height: 138, borderRadius: 69, alignItems: 'center', justifyContent: 'center', backgroundColor: BRAND.peach, marginBottom: 24 },
  errorMascot: { width: 112, height: 112 },
  errorTitle: { fontSize: 24, lineHeight: 30, fontWeight: '900', color: BRAND.cocoa, textAlign: 'center' },
  errorCopy: { fontSize: 15, lineHeight: 23, color: BRAND.muted, textAlign: 'center', marginTop: 10, marginBottom: 24 },

  hero: { borderRadius: 26, padding: 18, overflow: 'hidden', minHeight: 258, shadowColor: '#6E2A06', shadowOpacity: 0.22, shadowRadius: 20, shadowOffset: { width: 0, height: 10 }, elevation: 8 },
  heroGlow: { position: 'absolute', width: 220, height: 220, borderRadius: 110, backgroundColor: 'rgba(255,190,110,0.16)', right: -80, top: -90 },
  heroTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  logoBadge: { backgroundColor: '#FFF9F2', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6 },
  securePill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 18, backgroundColor: 'rgba(35,16,5,0.32)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' },
  securePillText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800', letterSpacing: 0.2 },
  heroMain: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 22, flex: 1 },
  heroCopy: { flex: 1, paddingBottom: 4 },
  eyebrow: { color: '#FFD4AE', fontSize: 11, fontWeight: '900', letterSpacing: 1.25 },
  heroTitle: { color: '#FFFFFF', fontSize: 29, lineHeight: 32, fontWeight: '900', marginTop: 8, letterSpacing: -0.6 },
  heroSubtitle: { color: '#FFE7D5', fontSize: 13, lineHeight: 19, marginTop: 10, maxWidth: 360 },
  mascotBubble: { width: 112, height: 112, borderRadius: 56, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF8EF', borderWidth: 4, borderColor: 'rgba(255,255,255,0.35)', marginRight: -2 },
  heroMascot: { width: 90, height: 90 },

  statusCard: { backgroundColor: '#FFFFFF', borderRadius: 22, padding: 17, borderWidth: 1, borderColor: BRAND.line, gap: 17 },
  statusCardReady: { borderColor: '#BFE3CC', backgroundColor: '#FCFFFD' },
  statusTopRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  statusIcon: { width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  statusIconPending: { backgroundColor: BRAND.peach },
  statusIconVerified: { backgroundColor: '#E8F7EE' },
  statusIconReady: { backgroundColor: '#E8F7EE' },
  statusTitle: { fontSize: 18, fontWeight: '900', color: BRAND.cocoa },
  statusCopy: { fontSize: 13, lineHeight: 20, color: BRAND.muted, marginTop: 4 },
  stepsWrap: { flexDirection: 'row', alignItems: 'flex-start' },
  stepItem: { width: 76, alignItems: 'center', gap: 6 },
  stepDot: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F2EAE3', borderWidth: 1, borderColor: '#E5D6CA' },
  stepDotDone: { backgroundColor: BRAND.green, borderColor: BRAND.green },
  stepDotActive: { backgroundColor: BRAND.orange, borderColor: BRAND.orange },
  stepNumber: { fontSize: 12, fontWeight: '900', color: BRAND.muted },
  stepLabel: { fontSize: 10, lineHeight: 13, fontWeight: '600', color: '#9B8B80', textAlign: 'center' },
  stepLabelCurrent: { color: BRAND.cocoa, fontWeight: '800' },
  stepLine: { flex: 1, height: 2, backgroundColor: '#EADBCF', marginTop: 13, marginHorizontal: -18 },
  stepLineDone: { backgroundColor: BRAND.green },

  segment: { flexDirection: 'row', backgroundColor: '#F3E9E0', borderRadius: 16, padding: 4, gap: 3 },
  segmentItem: { flex: 1, minHeight: 44, borderRadius: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8 },
  segmentItemActive: { backgroundColor: BRAND.orange, shadowColor: '#7F3208', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  segmentText: { fontSize: 12, fontWeight: '800', color: BRAND.muted },
  segmentTextActive: { color: '#FFFFFF' },

  benefitsRow: { flexDirection: 'row', gap: 8 },
  benefitCard: { flex: 1, backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: BRAND.line, paddingVertical: 14, paddingHorizontal: 7, alignItems: 'center', minHeight: 126 },
  benefitIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  benefitValue: { fontSize: 16, lineHeight: 19, fontWeight: '900', color: BRAND.cocoa, textAlign: 'center' },
  benefitLabel: { fontSize: 10, lineHeight: 14, color: BRAND.muted, textAlign: 'center', marginTop: 3 },

  infoCard: { backgroundColor: '#FFFFFF', borderRadius: 22, borderWidth: 1, borderColor: BRAND.line, padding: 17, gap: 13 },
  managementCard: { backgroundColor: '#FFFFFF', borderRadius: 22, borderWidth: 1, borderColor: '#CBE6D6', padding: 17 },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 11 },
  sectionIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: BRAND.peach, alignItems: 'center', justifyContent: 'center' },
  sectionTitle: { fontSize: 17, fontWeight: '900', color: BRAND.cocoa },
  sectionSubtitle: { fontSize: 12, lineHeight: 18, color: BRAND.muted, marginTop: 3 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 2 },
  checkIcon: { width: 31, height: 31, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF5EC' },
  checkText: { flex: 1, fontSize: 13, lineHeight: 19, color: BRAND.cocoa, fontWeight: '600' },
  privacyNote: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: '#F1FAF4', borderRadius: 13, padding: 11, marginTop: 2 },
  privacyText: { flex: 1, fontSize: 11, lineHeight: 16, color: '#3B6650' },

  primaryTouch: { borderRadius: 17, overflow: 'hidden', shadowColor: '#8A3305', shadowOpacity: 0.25, shadowRadius: 14, shadowOffset: { width: 0, height: 7 }, elevation: 6 },
  primaryGradient: { minHeight: 63, borderRadius: 17, paddingHorizontal: 17, paddingVertical: 11, flexDirection: 'row', alignItems: 'center', gap: 11 },
  primaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  primaryHint: { color: '#FFE3CE', fontSize: 11, fontWeight: '600', marginTop: 2 },
  outlineButton: { minHeight: 52, borderRadius: 16, borderWidth: 1.5, borderColor: '#F1C9AA', backgroundColor: '#FFF8F2', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 14 },
  outlineButtonText: { color: BRAND.orangeDeep, fontSize: 14, fontWeight: '900' },
  secondaryButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  secondaryText: { fontSize: 15, fontWeight: '800', color: BRAND.orangeDeep },
  refreshRow: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  refreshText: { fontSize: 13, fontWeight: '800', color: BRAND.orangeDeep },
  feeNote: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingHorizontal: 5 },
  feeText: { flex: 1, fontSize: 11, lineHeight: 17, color: BRAND.muted },
  feeStrong: { color: BRAND.cocoa, fontWeight: '800' },

  embeddedCard: { backgroundColor: '#FFFFFF', borderRadius: 22, borderWidth: 1, borderColor: BRAND.line, padding: 12, overflow: 'hidden' },
  embeddedHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4, paddingBottom: 11 },
  trustFooter: { minHeight: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingTop: 4 },
  trustFooterText: { fontSize: 11, fontWeight: '600', color: BRAND.muted },
});
