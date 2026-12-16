import { canShowPickupCode, stripeRefundMessage } from '../services/stripeOrderState';
import {showDeliIntro} from '../services/introEvents';
import {AppView as View,AppScrollView as ScrollView,AppTouchableOpacity as TouchableOpacity} from '../theme/runtime';
import {createAppStyles,withAppTheme,isAppDark,AppText as Text} from '../theme/runtime';
import React,{useState,useEffect} from 'react';
import {AppState} from 'react-native';
import api from '../services/api';
import CheckoutActions from '../components/CheckoutActions';

import SafeAreaView from '../components/ScreenSafeArea';
import { Ionicons } from '@expo/vector-icons';
import { formatPrice } from '../src/utils/format';
import { COLORS } from '../src/constants/theme';

const OrderConfirmationScreen = ({ route, navigation }) => {
  const { product }=route.params||{};const [order,setOrder]=useState(route.params?.order);
  const refresh=()=>api.get(`/orders/${route.params?.order?.id}`).then(({data})=>setOrder(previous=>{if(previous?.dc_payment_state!=='paid'&&data.dc_payment_state==='paid')showDeliIntro('payment');return data;})).catch(()=>{});
  useEffect(()=>{const sub=AppState.addEventListener('change',s=>{if(s==='active')refresh();});const timer=setInterval(refresh,10000);return()=>{sub.remove();clearInterval(timer);};},[route.params?.order?.id]);

  if (!order?.id || !order?.codigo_recogida) {
    return (
      <SafeAreaView style={styles.center}>
        <Text>El ticket no está disponible. Consulta Mis pedidos.</Text>
        <TouchableOpacity onPress={() => navigation.navigate('MyOrders')}>
          <Text style={styles.link}>Ver mis pedidos</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.icon}>
          <Ionicons name="ticket-outline" size={42} color={COLORS.primary} />
        </View>
        <Text style={styles.title}>{stripeRefundMessage(order)?.title || (order.estado==='pendiente'?'Pago pendiente':order.estado==='cancelado'?'Reserva cancelada':'Reserva confirmada')}</Text>
        <Text style={styles.subtitle}>DC-{String(order.id).padStart(6, '0')}</Text>

        {order.fecha_recogida_programada&&<View style={{backgroundColor:COLORS.primarySoft,padding:18,borderRadius:16,marginBottom:16}}><Text style={{fontWeight:'800',fontSize:17,color:COLORS.primaryDark}}>Tu horario de recogida</Text><Text style={{fontSize:17,color:COLORS.text,marginTop:6}}>{new Date(order.fecha_recogida_programada).toLocaleString('es-MX',{timeZone:'America/Chihuahua',dateStyle:'medium',timeStyle:'short'})}</Text><Text style={{color:COLORS.textSecondary,marginTop:5}}>{canShowPickupCode(order) ? 'Hora de Delicias · presenta tu código al llegar' : 'Hora de Delicias'}</Text></View>}
        {order.flash_deal&&<View style={{backgroundColor:'#fff0dc',padding:16,borderRadius:16,marginBottom:14}}><Text style={{fontWeight:'900',color:COLORS.primary}}>⚡ Flash Deal · +75% XP</Text><Text>Bonificación válida al recoger y verificar la entrega{order.xp_preview?.totalXP?` · ${order.xp_preview.totalXP} XP estimados`:''}.</Text></View>}
        <CheckoutActions order={order} onRefresh={refresh} preferredMode={route.params?.preferredMethod}/>
        {canShowPickupCode(order)&&<View style={styles.card}>
          <Text style={styles.label}>Código para recoger</Text>
          <Text style={styles.code} selectable>{order.codigo_recogida}</Text>
          <Text style={styles.help}>Muéstralo al comercio al momento de la entrega.</Text>
        </View>}

        <View style={styles.card}>
          <Text style={styles.product}>{order.nombre_producto || product?.nombre}</Text>
          <Text style={styles.detail}>{order.nombre_comercio || product?.nombre_comercio}</Text>
          <Text style={styles.detail}>Cantidad: {order.cantidad || 1}</Text>
          <Text style={styles.detail}>
            Recogida: {product?.hora_recogida_inicio || 'Consultar con el comercio'}
            {product?.hora_recogida_fin ? ` – ${product.hora_recogida_fin}` : ''}
          </Text>
          <Text style={styles.price}>${formatPrice(order.total)} MXN</Text>
          <Text style={styles.help}>{order.metodo_pago==='efectivo'?'Paga en efectivo directamente en el comercio.':'Consulta el estado del pago antes de recoger.'}</Text>
        </View>

        <TouchableOpacity style={[styles.button,{marginBottom:12}]} onPress={()=>navigation.navigate('OrderDetail',{orderId:order.id})}><Text style={styles.buttonText}>Coordinar recogida y mensajes</Text></TouchableOpacity>
        <TouchableOpacity style={styles.button} onPress={() => navigation.navigate('MyOrders')}>
          <Text style={styles.buttonText}>Ver mis pedidos</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = createAppStyles({
  container: { flex: 1, backgroundColor: COLORS.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  content: { padding: 20, alignItems: 'stretch' },
  icon: { alignItems: 'center', marginTop: 15 },
  title: { fontSize: 27, fontWeight: '800', textAlign: 'center', color: COLORS.text, marginTop: 12 },
  subtitle: { textAlign: 'center', color: COLORS.textSecondary, marginBottom: 22 },
  card: { backgroundColor: COLORS.white, padding: 20, borderRadius: 20, marginBottom: 16, borderWidth: 1, borderColor: COLORS.border },
  label: { textAlign: 'center', color: COLORS.textSecondary, fontSize: 15 },
  code: { textAlign: 'center', fontSize: 35, fontWeight: '800', letterSpacing: 3, color: COLORS.primaryDark, marginVertical: 12 },
  help: { color: COLORS.textSecondary, fontSize: 14, lineHeight: 20, marginTop: 8 },
  product: { color: COLORS.text, fontSize: 19, fontWeight: '700', marginBottom: 8 },
  detail: { color: COLORS.textSecondary, fontSize: 15, marginTop: 5 },
  price: { color: COLORS.primaryDark, fontSize: 25, fontWeight: '800', marginTop: 20 },
  button: { backgroundColor: COLORS.primary, padding: 16, borderRadius: 15, alignItems: 'center' },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  link: { color: COLORS.primary, marginTop: 15, fontSize: 16 },
});

export default withAppTheme(OrderConfirmationScreen);
