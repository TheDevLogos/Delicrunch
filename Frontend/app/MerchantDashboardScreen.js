import {AppView as View,AppScrollView as ScrollView,AppTouchableOpacity as TouchableOpacity} from '../theme/runtime';
import {createAppStyles,withAppTheme,isAppDark,AppText as Text} from '../theme/runtime';
/**
 * MerchantDashboardScreen - Panel Principal para Comercios
 * Muestra métricas, pedidos pendientes, ganancias y acciones rápidas
 */
import React, { useState, useCallback, useEffect, useRef } from 'react';
import { subscribeNewOrders } from '../services/orderEvents';
import { RefreshControl, Dimensions, Platform, StatusBar, ActivityIndicator, Image, ImageBackground } from 'react-native';
import SafeAreaView from '../components/ScreenSafeArea';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import api from '../services/api';
import { COLORS, SPACING, SHADOWS, TYPOGRAPHY } from '../src/constants/theme';
import { formatPrice, formatNumber } from '../src/utils/format';
import MerchantSalesSummary from '../components/MerchantSalesSummary';
import MerchantTipsModal from '../components/MerchantTipsModal';
import UploadCoverModal from '../components/UploadCoverModal';
import { getCategoryBackground } from '../src/constants/categories';
import useMerchantPaymentStatus from '../services/useMerchantPaymentStatus';
import { navigateInRoot } from '../navigation/openRootRoute';

const { width } = Dimensions.get('window');

// Imágenes de fondo por defecto para comercios
const DEFAULT_BACKGROUNDS = [
  'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?w=800',
  'https://images.unsplash.com/photo-1414235077428-338989a2e8c0?w=800',
  'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=800',
];

const MerchantDashboardScreen = () => {
  const navigation = useNavigation();
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showTips, setShowTips] = useState(false);
  const [showCoverModal, setShowCoverModal] = useState(false);
  const [storeInfo, setStoreInfo] = useState(null);
  const [metrics, setMetrics] = useState({
    totalVentas: 0,
    ventasHoy: 0,
    pedidosPendientes: 0,
    pedidosHoy: 0,
    pedidosCompletados: 0,
    productosActivos: 0,
    productosBajoStock: 0,
    calificacionPromedio: 0,
    totalReseñas: 0,
  });
  const [recentOrders, setRecentOrders] = useState([]);
  const mounted = useRef(true);
  const inFlight = useRef(null);
  const reloadAfterFlight = useRef(false);
  const requestId = useRef(0);
  const focused = useRef(false);
  const {
    status: paymentStatus,
    loading: paymentLoading,
    error: paymentError,
    ready: paymentReady,
    canPublish,
    refresh: refreshPaymentStatus,
  } = useMerchantPaymentStatus();

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    checkShowTips();
  }, []);

  const checkShowTips = async () => {
    try {
      const lastShown = await AsyncStorage.getItem('@merchant_tips_shown');
      const localDay=value=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chihuahua',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
        const today = localDay(new Date());

      // Mostrar tips si no se han mostrado hoy
      if (lastShown !== today) {
        setShowTips(true);
        await AsyncStorage.setItem('@merchant_tips_shown', today);
      }
    } catch (e) {
      setShowTips(true);
    }
  };

  // Una sola lectura agrupada. Los eventos de pedidos, el foco y el sondeo
  // comparten la petición en curso, de modo que no pueden encadenar spinners.
  const loadDashboardData = useCallback(async ({ silent = false } = {}) => {
    if (!focused.current) return null;
    if (inFlight.current) {
      reloadAfterFlight.current = true;
      return inFlight.current;
    }
    const id = ++requestId.current;
    const task = (async () => {
      const [profileResult, productsResult, ordersResult, statsResult] = await Promise.allSettled([
        api.get('/profiles/me'),
        api.get('/products/mystore'),
        api.get('/orders/mystoreorders'),
        api.get('/products/mystore/stats'),
      ]);
      if (!mounted.current || id !== requestId.current) return;

      if (profileResult.status === 'fulfilled') setStoreInfo(profileResult.value.data);

      const next = {};
      if (productsResult.status === 'fulfilled') {
        const products = productsResult.value.data || [];
        next.productosActivos = products.filter(p => p.activo).length;
        next.productosBajoStock = products.filter(p => Number(p.cantidad_disponible) <= 3).length;
      }
      if (ordersResult.status === 'fulfilled') {
        const orders = ordersResult.value.data || [];
        const localDay = value => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chihuahua', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
        const today = localDay(new Date());
        const pending = orders.filter(o => ['confirmado', 'en_preparacion', 'listo'].includes(o.estado));
        const completed = orders.filter(o => o.estado === 'recogido' && (o.metodo_pago === 'efectivo' || o.dc_payment_state === 'paid'));
        next.totalVentas = completed.reduce((sum, o) => sum + Number.parseFloat(o.total || 0), 0);
        next.ventasHoy = completed
          .filter(o => localDay(o.fecha_recogida_real || o.created_at) === today)
          .reduce((sum, o) => sum + Number.parseFloat(o.total || 0), 0);
        next.pedidosPendientes = pending.length;
        next.pedidosHoy = orders.filter(o => localDay(o.created_at) === today).length;
        next.pedidosCompletados = completed.length;
        setRecentOrders(pending.slice(0, 5));
      }
      if (statsResult.status === 'fulfilled' && statsResult.value.data) {
        next.calificacionPromedio = statsResult.value.data.calificacion_promedio || 0;
        next.totalReseñas = statsResult.value.data.total_resenas || 0;
      }
      if (Object.keys(next).length) setMetrics(previous => ({ ...previous, ...next }));
    })().catch(error => {
      if (!silent) console.error('Error loading dashboard:', error);
    }).finally(() => {
      if (!mounted.current || id !== requestId.current) return;
      setIsLoading(false);
      setRefreshing(false);
    });

    inFlight.current = task;
    try {
      return await task;
    } finally {
      if (inFlight.current === task) {
        inFlight.current = null;
        if (mounted.current && reloadAfterFlight.current) {
          reloadAfterFlight.current = false;
          setTimeout(() => loadDashboardData({ silent: true }), 120);
        }
      }
    }
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeNewOrders(() => {
      if (focused.current) loadDashboardData({ silent: true });
    });
    const interval = setInterval(() => {
      if (focused.current) loadDashboardData({ silent: true });
    }, 30000);
    return () => {
      unsubscribe();
      clearInterval(interval);
    };
  }, [loadDashboardData]);

  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      loadDashboardData({ silent: true });
      return () => {
        focused.current = false;
        requestId.current += 1;
        inFlight.current = null;
        reloadAfterFlight.current = false;
      };
    }, [loadDashboardData])
  );

  const onRefresh = () => {
    setRefreshing(true);
    loadDashboardData({ silent: true });
  };

  const openPaymentSetup = useCallback(() => navigateInRoot(navigation, 'StripeConnect'), [navigation]);

  const getStatusColor = (status) => {
    switch (status) {
      case 'pendiente': return COLORS.warning;
      case 'confirmado': return COLORS.info;
      case 'recogido': return COLORS.success;
      default: return COLORS.textTertiary;
    }
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.loadingContainer} edges={['top', 'left', 'right']}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={styles.loadingText}>Cargando tu panel...</Text>
      </SafeAreaView>
    );
  }

  const backendBase = (api.defaults?.baseURL || '').replace(/\/?api$/, '');
  const assetUrl = value => {
    if (!value) return '';
    return String(value).startsWith('http') ? value : `${backendBase}${value}`;
  };
  const backgroundImage = assetUrl(storeInfo?.cover_url) || (storeInfo?.categoria
    ? getCategoryBackground(storeInfo.categoria)
    : DEFAULT_BACKGROUNDS[0]);
  const storeLogo = assetUrl(storeInfo?.logo_url || storeInfo?.foto_perfil);
  const needsPaymentSetup = !paymentLoading && !canPublish;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />

      {/* Modal de Tips */}
      <MerchantTipsModal
        visible={showTips}
        onClose={() => setShowTips(false)}
        onSetupPayments={openPaymentSetup}
        paymentReady={paymentReady}
      />

      {/* Modal para editar portada */}
      <UploadCoverModal
        visible={showCoverModal}
        onClose={() => setShowCoverModal(false)}
        onSuccess={(saved) => {
          if (saved?.cover_url) setStoreInfo(previous => ({ ...previous, cover_url: saved.cover_url }));
          loadDashboardData({ silent: true });
        }}
      />

      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[COLORS.primary]}
            tintColor={COLORS.white}
          />
        }
      >
        {/* Hero Header con imagen de fondo */}
        <View style={styles.heroContainer}>
          <ImageBackground
            source={{ uri: backgroundImage }}
            style={styles.heroBackground}
            imageStyle={styles.heroBackgroundImage}
          >
            <LinearGradient
              colors={['rgba(30,20,12,0.15)', 'rgba(44,24,14,0.92)']}
              style={styles.heroGradient}
            >
              <View style={styles.heroContent}>
                {/* Logo del comercio */}
                <View style={styles.logoContainer}>
                  {storeLogo ? (
                    <Image source={{ uri: storeLogo }} style={styles.storeLogo} />
                  ) : (
                    <View style={styles.storeInitials}>
                      <Text style={styles.storeInitialsText}>
                        {(storeInfo?.nombre_comercio || 'MT').substring(0, 2).toUpperCase()}
                      </Text>
                    </View>
                  )}
                </View>

                <View style={styles.heroTextContainer}>
                  <Text style={styles.heroGreeting}>¡Bienvenido! 👋</Text>
                  <Text style={styles.heroStoreName}>{storeInfo?.nombre_comercio || 'Mi Tienda'}</Text>
                  {metrics.totalReseñas > 0 && <View style={styles.heroRatingRow}>
                    <Ionicons name="star" size={16} color="#FFD700" />
                    <Text style={styles.heroRating}>
                      {formatNumber(metrics.calificacionPromedio, 1)} • {metrics.totalReseñas} reseñas
                    </Text>
                  </View>}
                </View>

                <TouchableOpacity
                  style={styles.heroTipsButton}
                  onPress={() => setShowTips(true)}
                >
                  <Ionicons name="bulb" size={22} color="#FFD700" />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.heroCoverButton}
                  onPress={() => setShowCoverModal(true)}
                >
                  <Ionicons name="camera" size={22} color="#FFFFFF" />
                </TouchableOpacity>
              </View>

              {/* Resumen rápido */}
              <View style={styles.heroStats}>
                <View style={styles.heroStat}>
                  <Text style={styles.heroStatValue}>${formatPrice(metrics.ventasHoy)}</Text>
                  <Text style={styles.heroStatLabel}>Tickets hoy</Text>
                </View>
                <View style={styles.heroStatDivider} />
                <View style={styles.heroStat}>
                  <Text style={styles.heroStatValue}>{metrics.pedidosPendientes}</Text>
                  <Text style={styles.heroStatLabel}>Pendientes</Text>
                </View>
                <View style={styles.heroStatDivider} />
                <View style={styles.heroStat}>
                  <Text style={styles.heroStatValue}>{metrics.pedidosHoy}</Text>
                  <Text style={styles.heroStatLabel}>Pedidos hoy</Text>
                </View>
              </View>
            </LinearGradient>
          </ImageBackground>
        </View>

        <View style={{paddingHorizontal:16,gap:10}}>
          {needsPaymentSetup && (
            <View style={styles.paymentBanner} accessibilityRole="summary">
              <View style={styles.paymentBannerTitleRow}>
                <Ionicons name="card-outline" size={24} color={COLORS.primary} />
                <Text style={styles.paymentBannerTitle}>Activa tu cuenta de cobro</Text>
              </View>
              <Text style={styles.paymentBannerCopy}>
                {paymentError
                  ? paymentError
                  : !paymentStatus?.configured
                    ? 'La vinculación con Stripe todavía no está disponible en el servidor.'
                    : paymentStatus?.connected
                      ? 'Completa la verificación de Stripe para poder publicar alimentos y recibir pagos con tarjeta.'
                      : 'Vincula una cuenta de Stripe para poder publicar alimentos y recibir pagos con tarjeta. Es un requisito antes de subir tu primer pack.'}
              </Text>
              <TouchableOpacity style={styles.paymentBannerButton} onPress={openPaymentSetup} accessibilityRole="button">
                <Text style={styles.paymentBannerButtonText}>{paymentStatus?.connected ? 'Continuar configuración' : 'Configurar cuenta de cobro'}</Text>
                <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
              </TouchableOpacity>
              {!!paymentError && <TouchableOpacity onPress={refreshPaymentStatus} style={styles.paymentRetry}><Text style={styles.paymentRetryText}>Volver a consultar</Text></TouchableOpacity>}
            </View>
          )}
          {!paymentLoading && canPublish && !paymentReady && (
            <View style={styles.paymentNotice}>
              <Ionicons name="checkmark-circle" size={20} color={COLORS.success} />
              <Text style={styles.paymentNoticeText}>Tu cuenta de cobro está verificada. Los pagos con tarjeta se habilitarán cuando termine la activación de Stripe.</Text>
            </View>
          )}
          <TouchableOpacity onPress={()=>navigation.navigate('AccountServices')} style={{padding:16,backgroundColor:'#FFF0E5',borderRadius:16}}><Text style={{fontWeight:'800',color:COLORS.primary}}>Cuenta de cobro, tarjetas y avisos →</Text><Text style={{color:COLORS.textSecondary,marginTop:4}}>Stripe, notificaciones y preferencias</Text></TouchableOpacity>
          <MerchantSalesSummary/>
        </View>
        {/* Métricas Principales */}
        <View style={styles.metricsContainer}>
          <Text style={styles.metricsTitle}>Métricas de Rendimiento</Text>

          {/* Fila 1: Métricas financieras principales */}
          <View style={styles.metricsRowPrimary}>
            <View style={[styles.metricCard, styles.metricCardRevenue]}>
              <View style={styles.metricHeader}>
                <View style={[styles.metricIcon, { backgroundColor: COLORS.success + '20' }]}>
                  <MaterialCommunityIcons name="cash-multiple" size={32} color={COLORS.success} />
                </View>
                <View style={styles.metricBadge}><Text style={styles.metricBadgeText}>EFECTIVO</Text></View>
              </View>
              <Text style={styles.metricValueLarge}>${formatPrice(metrics.totalVentas)}</Text>
              <Text style={styles.metricLabel}>Valor de tickets entregados</Text>
              <View style={styles.metricSubRow}>
                <Text style={styles.metricSubGreen}>Hoy: ${formatPrice(metrics.ventasHoy)}</Text>
                <Text style={styles.metricSubGray}>Solo tickets recogidos</Text>
              </View>
            </View>

            <View style={[styles.metricCard, styles.metricCardOrders]}>
              <View style={styles.metricHeader}>
                <View style={[styles.metricIcon, { backgroundColor: COLORS.primary + '20' }]}>
                  <Ionicons name="receipt" size={28} color={COLORS.primary} />
                </View>
                <View style={[styles.metricBadge, { backgroundColor: metrics.pedidosPendientes > 0 ? COLORS.warning + '20' : COLORS.success + '20' }]}>
                  <Text style={[styles.metricBadgeText, { color: metrics.pedidosPendientes > 0 ? COLORS.warning : COLORS.success }]}>                    {metrics.pedidosPendientes > 0 ? 'ACTIVO' : 'OK'}
                  </Text>
                </View>
              </View>
              <Text style={styles.metricValueLarge}>{metrics.pedidosCompletados}</Text>
              <Text style={styles.metricLabel}>Pedidos Completados</Text>
              <View style={styles.metricSubRow}>
                <Text style={styles.metricSubOrange}>Pendientes: {metrics.pedidosPendientes}</Text>
                <Text style={styles.metricSubGray}>Hoy: {metrics.pedidosHoy}</Text>
              </View>
            </View>
          </View>

          {/* Fila 2: Métricas operativas */}
          <View style={styles.metricsRowSecondary}>
            <View style={styles.metricCard}>
              <View style={[styles.metricIcon, { backgroundColor: COLORS.info + '20' }]}>
                <Ionicons name="storefront" size={24} color={COLORS.info} />
              </View>
              <Text style={styles.metricValue}>{metrics.productosActivos}</Text>
              <Text style={styles.metricLabel}>Productos Activos</Text>
              {metrics.productosBajoStock > 0 && (
                <Text style={styles.metricAlert}>⚠️ {metrics.productosBajoStock} bajo stock</Text>
              )}
            </View>

            <View style={styles.metricCard}>
              <View style={[styles.metricIcon, { backgroundColor: '#FFD700' + '30' }]}>
                <Ionicons name="star" size={24} color="#FFD700" />
              </View>
              <Text style={styles.metricValue}>{formatNumber(metrics.calificacionPromedio, 1)}/5</Text>
              <Text style={styles.metricLabel}>Calificación</Text>
              <Text style={styles.metricSub}>{metrics.totalReseñas} reseñas</Text>
            </View>

            <View style={styles.metricCard}>
              <View style={[styles.metricIcon, { backgroundColor: COLORS.success + '20' }]}>
                <MaterialCommunityIcons name="percent" size={24} color={COLORS.success} />
              </View>
              <Text style={styles.metricValue}>75%</Text>
              <Text style={styles.metricLabel}>Margen Objetivo</Text>
              <Text style={[styles.metricSub, { color: metrics.totalVentas > 1000 ? COLORS.success : COLORS.warning }]}>
                {metrics.totalVentas > 1000 ? 'Alcanzado' : 'En progreso'}
              </Text>
            </View>
          </View>
        </View>

        {/* Alertas */}
        {metrics.productosBajoStock > 0 && (
          <TouchableOpacity
            style={styles.alertCard}
            onPress={() => navigation.navigate('MisProductos')}
          >
            <View style={styles.alertIcon}>
              <Ionicons name="alert-circle" size={24} color={COLORS.warning} />
            </View>
            <View style={styles.alertContent}>
              <Text style={styles.alertTitle}>Bajo stock</Text>
              <Text style={styles.alertText}>
                {metrics.productosBajoStock} producto(s) con menos de 3 unidades
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={COLORS.textTertiary} />
          </TouchableOpacity>
        )}

        {/* Pedidos Pendientes */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Pedidos Pendientes</Text>
            <TouchableOpacity onPress={() => navigation.navigate('Pedidos')}>
              <Text style={styles.seeAllText}>Ver todos</Text>
            </TouchableOpacity>
          </View>

          {recentOrders.length === 0 ? (
            <View style={styles.emptyOrders}>
              <Ionicons name="clipboard-outline" size={40} color={COLORS.textTertiary} />
              <Text style={styles.emptyText}>Sin pedidos pendientes</Text>
            </View>
          ) : (
            recentOrders.map((order) => (
              <TouchableOpacity
                key={order.id}
                style={styles.orderCard}
                onPress={() => navigation.navigate('Pedidos')}
              >
                <View style={styles.orderHeader}>
                  <Text style={styles.orderCode}>Pedido #{order.id}</Text>
                  <View style={[
                    styles.orderStatus,
                    { backgroundColor: getStatusColor(order.estado) + '20' }
                  ]}>
                    <Text style={[
                      styles.orderStatusText,
                      { color: getStatusColor(order.estado) }
                    ]}>
                      {order.dispute_review_required ? 'Pago en disputa · contactar administración' : order.estado}
                    </Text>
                  </View>
                </View>
                <Text style={styles.orderProduct} numberOfLines={1}>
                  {order.nombre_producto}
                </Text>
                <View style={styles.orderFooter}>
                  <Text style={styles.orderBuyer}>{order.nombre_comprador}</Text>
                  <Text style={styles.orderTotal}>${formatPrice(order.total || 0)}</Text>
                </View>
              </TouchableOpacity>
            ))
          )}
        </View>

        {/* Acciones Rápidas */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Acciones Rápidas</Text>
          <View style={styles.quickActions}>
            <TouchableOpacity
              style={styles.quickAction}
              onPress={() => navigation.navigate('AddProduct')}
            >
              <View style={[styles.quickActionIcon, { backgroundColor: COLORS.primary }]}>
                <Ionicons name="add" size={24} color={COLORS.white} />
              </View>
              <Text style={styles.quickActionText}>Nuevo Pack</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.quickAction}
              onPress={() => navigation.navigate('MisProductos')}
            >
              <View style={[styles.quickActionIcon, { backgroundColor: COLORS.info }]}>
                <Ionicons name="pricetags" size={22} color={COLORS.white} />
              </View>
              <Text style={styles.quickActionText}>Productos</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.quickAction}
              onPress={() => navigation.navigate('StoreReviews')}
            >
              <View style={[styles.quickActionIcon, { backgroundColor: '#F59E0B' }]}>
                <Ionicons name="chatbubbles" size={22} color={COLORS.white} />
              </View>
              <Text style={styles.quickActionText}>Reseñas</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={{ height: Platform.OS === 'android' ? 50 : 30 }} />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = createAppStyles({
  container: { flex: 1, backgroundColor: COLORS.background },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.background },
  loadingText: { marginTop: 12, fontSize: 16, color: COLORS.textSecondary },
  scrollView: { flex: 1 },

  // Stripe Warning
  stripeWarningContainer: {
    paddingHorizontal: SPACING.md,
    marginTop: SPACING.md,
  },
  stripeWarning: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF4E5',
    borderRadius: 12,
    padding: SPACING.md,
    borderLeftWidth: 4,
    borderLeftColor: '#FF9500',
    ...SHADOWS.sm,
  },
  stripeWarningIcon: {
    marginRight: SPACING.sm,
  },
  stripeWarningContent: {
    flex: 1,
  },
  stripeWarningTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#CC7A00',
    marginBottom: 2,
  },
  stripeWarningText: {
    fontSize: 13,
    color: '#996600',
  },

  // Hero Header
  heroContainer: {
    marginBottom: SPACING.md,
  },
  heroBackground: {
    width: '100%',
    height: 220,
  },
  heroBackgroundImage: {
    resizeMode: 'cover',
  },
  heroGradient: {
    flex: 1,
    paddingTop: 10,
    paddingHorizontal: SPACING.md,
    paddingBottom: SPACING.md,
    justifyContent: 'space-between',
  },
  heroContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  logoContainer: {
    marginRight: SPACING.md,
  },
  storeLogo: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.5)',
  },
  storeInitials: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(255,255,255,0.25)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.5)',
  },
  storeInitialsText: {
    fontSize: 22,
    fontWeight: '700',
    color: '#fff',
  },
  heroTextContainer: {
    flex: 1,
  },
  heroGreeting: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.9)',
  },
  heroStoreName: {
    fontSize: 22,
    fontWeight: '800',
    color: '#fff',
    marginTop: 2,
  },
  heroRatingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  heroRating: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.9)',
    marginLeft: 4,
  },
  heroTipsButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  heroCoverButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  heroStats: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: 12,
    paddingVertical: SPACING.sm,
  },
  heroStat: {
    alignItems: 'center',
    flex: 1,
  },
  heroStatValue: {
    fontSize: 20,
    fontWeight: '700',
    color: '#fff',
  },
  heroStatLabel: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.8)',
    marginTop: 2,
  },
  heroStatDivider: {
    width: 1,
    height: '80%',
    backgroundColor: 'rgba(255,255,255,0.3)',
  },

  // Legacy Header (mantener por compatibilidad)
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingTop: 10,
    paddingBottom: SPACING.md,
  },
  greeting: { fontSize: 16, color: COLORS.textSecondary },
  storeName: { fontSize: 24, fontWeight: '800', color: COLORS.text, marginTop: 2 },
  tipsButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.warning + '20',
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Metrics Container - New Professional Design
  metricsContainer: {
    paddingHorizontal: SPACING.md,
    marginBottom: SPACING.lg,
  },
  metricsTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.text,
    marginBottom: SPACING.md,
  },
  metricsRowPrimary: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 12,
  },
  metricsRowSecondary: {
    flexDirection: 'row',
    gap: 10,
  },
  metricCardRevenue: {
    flex: 1.2,
    minHeight: 140,
  },
  metricCardOrders: {
    flex: 1,
    minHeight: 140,
  },
  metricHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  metricBadge: {
    backgroundColor: COLORS.success + '20',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  metricBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.success,
  },
  metricValueLarge: {
    fontSize: 28,
    fontWeight: '900',
    color: COLORS.text,
    marginBottom: 4,
  },
  metricSubGreen: {
    fontSize: 12,
    color: COLORS.success,
    fontWeight: '600',
  },
  metricSubOrange: {
    fontSize: 12,
    color: COLORS.warning,
    fontWeight: '600',
  },
  metricSubGray: {
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  metricAlert: {
    fontSize: 10,
    color: COLORS.warning,
    fontWeight: '600',
    marginTop: 4,
  },

  // Legacy Metrics Grid (mantener por compatibilidad)
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: SPACING.md,
    gap: 10,
  },
  metricCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: SPACING.md,
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    minHeight: 110,
    ...SHADOWS.sm,
  },
  metricCardLarge: {
    width: (width - SPACING.md * 2 - 10) / 2 + 5,
  },
  metricIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  metricValue: {
    fontSize: 24,
    fontWeight: '800',
    color: COLORS.text,
    marginBottom: 2,
  },
  metricLabel: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: '600',
    marginBottom: 4,
  },
  metricSubRow: {
    width: '100%',
    gap: 4,
  },
  metricSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },

  // Alert Card
  alertCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.warning + '15',
    marginHorizontal: SPACING.md,
    marginTop: SPACING.md,
    borderRadius: 12,
    padding: SPACING.sm,
    borderLeftWidth: 4,
    borderLeftColor: COLORS.warning,
  },
  alertIcon: { marginRight: SPACING.sm },
  alertContent: { flex: 1 },
  alertTitle: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  alertText: { fontSize: 12, color: COLORS.textSecondary, marginTop: 2 },

  // Section
  section: { marginTop: SPACING.lg, paddingHorizontal: SPACING.md },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: SPACING.sm },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: COLORS.text },
  seeAllText: { fontSize: 14, color: COLORS.primary, fontWeight: '600' },

  // Empty Orders
  emptyOrders: {
    alignItems: 'center',
    paddingVertical: SPACING.xl,
    backgroundColor: COLORS.surface,
    borderRadius: 12,
  },
  emptyText: { marginTop: 8, fontSize: 14, color: COLORS.textTertiary },

  // Order Card
  orderCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    padding: SPACING.sm,
    marginBottom: 8,
    ...SHADOWS.sm,
  },
  orderHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  orderCode: { fontSize: 16, fontWeight: '800', color: COLORS.primary },
  orderStatus: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  orderStatusText: { fontSize: 11, fontWeight: '700', textTransform: 'capitalize' },
  orderProduct: { fontSize: 14, color: COLORS.text, marginTop: 6 },
  orderFooter: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  orderBuyer: { fontSize: 12, color: COLORS.textSecondary },
  orderTotal: { fontSize: 14, fontWeight: '700', color: COLORS.text },

  // Quick Actions
  quickActions: { flexDirection: 'row', justifyContent: 'space-between', marginTop: SPACING.sm },
  quickAction: { alignItems: 'center', flex: 1 },
  quickActionIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 6,
  },
  quickActionText: { fontSize: 11, color: COLORS.text, fontWeight: '600', textAlign: 'center' },
  paymentBanner: { padding: 16, borderRadius: 18, backgroundColor: '#FFF2E6', borderWidth: 1, borderColor: '#F7D4B5', gap: 8 },
  paymentBannerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  paymentBannerTitle: { flex: 1, fontSize: 17, fontWeight: '900', color: COLORS.text },
  paymentBannerCopy: { fontSize: 14, lineHeight: 20, color: COLORS.textSecondary },
  paymentBannerButton: { minHeight: 48, marginTop: 4, borderRadius: 14, backgroundColor: COLORS.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 14 },
  paymentBannerButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  paymentRetry: { minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  paymentRetryText: { color: COLORS.primary, fontSize: 14, fontWeight: '800' },
  paymentNotice: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 14, borderRadius: 16, backgroundColor: '#ECFDF3' },
  paymentNoticeText: { flex: 1, fontSize: 13, lineHeight: 19, color: COLORS.textSecondary },
});

export default withAppTheme(MerchantDashboardScreen);
