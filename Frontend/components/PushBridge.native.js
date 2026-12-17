import {AppView as View,AppScrollView as ScrollView,AppTouchableOpacity as TouchableOpacity} from '../theme/runtime';
import {createAppStyles,withAppTheme,isAppDark,AppText as Text} from '../theme/runtime';
import {useLaunchIntro} from './LaunchIntroContext';
import {registerDevice} from '../services/devicePush';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Platform, AppState } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useAuth } from '../contexts/AuthContext';
import { navigationRef } from '../navigation/navigationRef';
import {syncPickupReminders} from '../services/pickupReminders';
import { emitNewOrder, subscribeNewOrders } from '../services/orderEvents';
import api from '../services/api';
import { COLORS } from '../src/constants/theme';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false,
  }),
});


function PushBridge() {
  const { user } = useAuth();
  const introVisible=useLaunchIntro();
  const [order, setOrder] = useState(null);
  const [busy, setBusy] = useState(false);
  const enabled = Platform.OS === 'android' && user && !user.onboarding_required && ['comprador', 'comercio', 'admin'].includes(user.rol);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    const register = async () => {
      try {
        if (Platform.OS === 'android') {
          await Notifications.setNotificationChannelAsync('orders', {
            name: 'Pedidos nuevos', importance: Notifications.AndroidImportance.MAX,
            sound: 'default', vibrationPattern: [0, 250, 180, 250],
          });
          await Notifications.setNotificationChannelAsync('general', {
            name: 'Novedades de Delicrunch', importance: Notifications.AndroidImportance.HIGH,
            sound: 'default',
          });
        }
        const {data:prefs}=await api.get('/notifications/preferences');
        if(!prefs.push_enabled||cancelled)return;
        await registerDevice(false);
        emitNewOrder();
      } catch (error) {
        console.warn('No se pudo registrar este dispositivo para avisos:', error.message);
      }
    };
    register();
    const tokenRefresh=Notifications.addPushTokenListener(()=>register());
    return () => { cancelled = true; tokenRefresh.remove(); };
  }, [enabled, user?.id]);

  useEffect(() => {
    if (!user || user.onboarding_required) return undefined;
    let active = true;
    const openOrder = async response => {
      const data = response?.notification?.request?.content?.data;
      const orderId = Number(data?.orderId);
      emitNewOrder();
      if(data?.type==='stripe_onboarding'&&navigationRef.isReady()){navigationRef.navigate('StripeConnect');await Notifications.clearLastNotificationResponseAsync();return;}
      if(['order_message','review_request'].includes(data?.type)&&data.orderId&&navigationRef.isReady()){navigationRef.navigate('OrderDetail',{orderId:data.orderId,merchant:user.rol==='comercio'});await Notifications.clearLastNotificationResponseAsync();return;}
      if(data?.type==='admin_subsidy'&&user.rol==='admin'&&navigationRef.isReady()){navigationRef.navigate('AdminSubsidies');await Notifications.clearLastNotificationResponseAsync();return;}
      if(data?.type==='referral_reward'&&navigationRef.isReady()){navigationRef.navigate('Recompensas');await Notifications.clearLastNotificationResponseAsync();return;}
      if(data?.automation==='nearby_pack'&&data.productId&&user.rol==='comprador'&&navigationRef.isReady()){navigationRef.navigate('ProductDetail',{productId:data.productId,campaignId:data.campaignId||null});await Notifications.clearLastNotificationResponseAsync();return;}
      if (data?.type !== 'merchant_order' || user.rol !== 'comercio') {
        if (data?.type && navigationRef.isReady()) navigationRef.navigate('Notifications');
        await Notifications.clearLastNotificationResponseAsync();
        return;
      }
      if (!Number.isSafeInteger(orderId) || orderId <= 0) return;
      try {
        const result = await api.get(`/orders/${orderId}/merchant`);
        if (active) setOrder(result.data);
      } catch (error) {
        console.warn('No se pudo abrir el pedido:', error.message);
      }
      await Notifications.clearLastNotificationResponseAsync();
    };
    const received = Notifications.addNotificationReceivedListener(notification => {
      emitNewOrder();
    });
    const responses = Notifications.addNotificationResponseReceivedListener(openOrder);
    Notifications.getLastNotificationResponseAsync().then(openOrder).catch(() => {});
    return () => { active = false; received.remove(); responses.remove(); };
  }, [user?.id, user?.rol, user?.onboarding_required]);

  useEffect(()=>{
    let active=true;
    const sync=async()=>{try{const prefs=user?await api.get('/notifications/preferences'):null;const {data}=prefs?.data?.push_enabled&&user&&!user.onboarding_required&&['comprador','admin'].includes(user.rol)?await api.get('/orders/myorders'):{data:[]};if(active)await syncPickupReminders(data,user?.id);}catch(e){console.warn('No se pudieron sincronizar los recordatorios:',e.message);}};
    sync();const off=subscribeNewOrders(sync);const sub=AppState.addEventListener('change',state=>{if(state==='active')sync();});
    return()=>{active=false;off();sub.remove();};
  },[user?.id,user?.rol,user?.onboarding_required]);

  const goToOrders = () => {
    setOrder(null);
    if (navigationRef.isReady()) navigationRef.navigate('MainTabs', { screen: 'Pedidos' });
  };
  const prepare = async () => {
    if (!order || busy) return;
    setBusy(true);
    try {
      if (order.estado === 'confirmado') await api.patch(`/orders/${order.id}`, { estado: 'en_preparacion' });
      emitNewOrder();
      goToOrders();
    } catch (error) {
      console.warn('No se pudo iniciar la preparación:', error.message);
    } finally { setBusy(false); }
  };

  return (
    <Modal visible={Boolean(order)&&!introVisible} transparent animationType="fade" onRequestClose={() => setOrder(null)}>
      <View style={styles.backdrop}>
        <ScrollView contentContainerStyle={styles.center}>
          <View style={styles.card}>
            <Text style={styles.eyebrow}>ACTUALIZACIÓN DEL PEDIDO</Text>
            <Text style={styles.title}>{{pendiente:'El pago sigue pendiente',confirmado:'Reserva confirmada',en_preparacion:'Pedido en preparación',listo:'Listo para recoger',recogido:'Entrega confirmada',cancelado:'Reserva cancelada'}[order?.estado]||'Consulta tu pedido'}</Text>
            <Text style={styles.reference}>{order?.ticket_reference}</Text>
            <Text style={styles.row}>Producto: {order?.nombre_producto} × {order?.cantidad}</Text>
            <Text style={styles.row}>Cliente: {order?.nombre_comprador}</Text>
            <Text style={styles.row}>Hora: {order?.created_at ? new Date(order.created_at).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }) : ''}</Text>
            <Text style={styles.row}>Precio apartado: ${Number(order?.total || 0).toFixed(2)} MXN</Text>
            <Text style={styles.noteLabel}>Petición especial</Text>
            <Text style={styles.note}>{order?.notas || 'Sin peticiones adicionales.'}</Text>
            <Text style={styles.hint}>{order?.estado==='pendiente'?'Aún no hay pago confirmado. No prepares ni entregues este pedido como una compra pagada.':order?.metodo_pago==='efectivo'?'El pago se recibe al recoger. Valida el código privado del cliente y confirma el cobro antes de entregar.':'Solicita el código privado del cliente al entregar. El pago electrónico se valida en el servidor.'}</Text>
            <TouchableOpacity style={styles.button} onPress={prepare} disabled={busy} accessibilityRole="button">
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>{order?.estado === 'confirmado' ? 'Comenzar a preparar' : 'Ver en pedidos'}</Text>}
            </TouchableOpacity>
            <TouchableOpacity style={styles.close} onPress={() => setOrder(null)} accessibilityRole="button"><Text style={styles.closeText}>Cerrar</Text></TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = createAppStyles({
  backdrop: { flex: 1, backgroundColor: 'rgba(24,16,12,0.74)' }, center: { flexGrow: 1, justifyContent: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 520, alignSelf: 'center', backgroundColor: '#fff', padding: 24, borderRadius: 24 },
  eyebrow: { color: COLORS.primary, fontSize: 12, fontWeight: '800', letterSpacing: 2 },
  title: { color: COLORS.text, fontSize: 25, fontWeight: '800', marginTop: 5 },
  reference: { color: COLORS.primaryDark, fontSize: 19, fontWeight: '800', marginVertical: 15 },
  row: { color: COLORS.text, fontSize: 15, marginBottom: 10 }, noteLabel: { color: COLORS.text, fontWeight: '800', marginTop: 8 },
  note: { color: COLORS.textSecondary, lineHeight: 21, marginTop: 5 }, hint: { color: COLORS.textSecondary, fontSize: 12, marginTop: 16 },
  button: { backgroundColor: COLORS.primary, borderRadius: 14, minHeight: 52, alignItems: 'center', justifyContent: 'center', marginTop: 20 },
  buttonText: { color: '#fff', fontWeight: '800', fontSize: 16 }, close: { alignItems: 'center', padding: 15 }, closeText: { color: COLORS.textSecondary, fontWeight: '700' },
});

export default withAppTheme(PushBridge);
