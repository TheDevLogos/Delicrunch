import {showDeliIntro} from '../services/introEvents';
import {AppView as View,AppScrollView as ScrollView,AppTouchableOpacity as TouchableOpacity} from '../theme/runtime';
import {createAppStyles,withAppTheme,isAppDark,AppText as Text,AppTextInput as TextInput} from '../theme/runtime';
import React, { useEffect, useState, useRef } from 'react';
import { ActivityIndicator, Alert, Image } from 'react-native';
import SafeAreaView from '../components/ScreenSafeArea';
import { Ionicons } from '@expo/vector-icons';
import api from '../services/api';
import {emitNewOrder} from '../services/orderEvents';
import { formatPrice } from '../src/utils/format';
import { COLORS } from '../src/constants/theme';

// This screen reserves a pack. Payment happens directly at the store.
const PaymentScreen = ({ route, navigation }) => {
  const { product, quantity = 1,campaignId=null } = route.params || {};
  const [preview,setPreview]=useState(null),[previewError,setPreviewError]=useState('');
  const [method,setMethod]=useState('efectivo');const [capabilities,setCapabilities]=useState({});const [saveCard,setSaveCard]=useState(false);
  const [selectedQuantity, setSelectedQuantity] = useState(quantity);
  const [submitting, setSubmitting] = useState(false);
  const [reserveError, setReserveError] = useState('');
  const [coupons, setCoupons] = useState([]);
  const [couponId, setCouponId] = useState(null);
  const [slots,setSlots]=useState([]);const [pickupAt,setPickupAt]=useState(null);const [slotError,setSlotError]=useState(null);
  useEffect(()=>{let active=true;api.get(`/products/${product?.id}/pickup-slots`).then(({data})=>{if(active){setSlots(data.slots);setPickupAt(data.slots[0]||null);setSlotError(data.slots.length?null:'No hay horarios disponibles.');}}).catch(()=>{if(active)setSlotError('No se pudieron cargar los horarios. Vuelve a abrir esta reserva.');});return()=>{active=false;};},[product?.id]);
  const [notes, setNotes] = useState('');
  const requestId=useRef(`reserve_${Date.now()}_${Math.random().toString(36).slice(2,14)}`);
  const total = Number(product?.precio_descuento || 0) * Number(selectedQuantity);

  useEffect(()=>{let active=true;api.get('/checkout/capabilities',{params:{storeId:product?.store_id,total:preview?.total??total,adminCouponFunding:preview?.adminCouponFunding??0}}).then(({data})=>{if(active){setCapabilities(data);if(!data.stripeEnabled)setMethod('efectivo');}}).catch(()=>{if(active){setCapabilities({});setMethod('efectivo');}});return()=>{active=false;};},[product?.store_id,total,preview?.total,preview?.adminCouponFunding]);

  useEffect(() => {
    if (!product?.id || !Number.isFinite(total) || total <= 0) return;
    let active = true;
    api.get('/coupons/available', { params: { productId:product.id,quantity:selectedQuantity,category: product.categoria, total } })
      .then(({ data }) => {
        if (active) {
          const eligible = (data.coupons || []).filter(c => c.type !== '2x1' || Number(selectedQuantity) >= 2);
          setCoupons(eligible);
          setCouponId(current => current && !eligible.some(c => c.id === current) ? null : current);
        }
      })
      .catch(() => { if (active) setCoupons([]); });
    return () => { active = false; };
  }, [product?.id, product?.categoria, total, selectedQuantity]);

  useEffect(()=>{let live=true;setPreview(null);setPreviewError('');const timer=setTimeout(()=>api.post('/orders/preview',{productId:product?.id,cantidad:selectedQuantity,couponId,campaignId}).then(({data})=>{if(live)setPreview(data);}).catch(e=>{if(live)setPreviewError(e.response?.data?.msg||'No se pudo calcular el impacto y las recompensas.');}),200);return()=>{live=false;clearTimeout(timer);};},[product?.id,selectedQuantity,couponId,campaignId]);
  useEffect(()=>{if(preview?.adminCouponFunding>0&&capabilities.adminCouponFundingUnsupported)setMethod('efectivo');},[preview?.adminCouponFunding,capabilities.adminCouponFundingUnsupported]);
  const reserve = async () => {
    if (submitting || !product?.id || !pickupAt) return;
    setReserveError('');
    setSubmitting(true);
    try {
      const { data: order } = await api.post('/orders', {
        paymentMethod:method,
        savePaymentMethod:method==='stripe'&&saveCard,
        requestId: requestId.current,
        pickupAt,
        productId: product.id,
        campaignId:preview?.campaignId||campaignId,
        cantidad: selectedQuantity,
        couponId,
        notas: notes.trim(),
      });
      if (!order?.id || !order?.codigo_recogida) {
        throw new Error('El servidor no devolvió un ticket válido.');
      }
      emitNewOrder();showDeliIntro('order');
      navigation.replace('OrderConfirmation', { order, product, preferredMethod:method });
    } catch (error) {
      if(error.response?.data?.code==='PROFILE_REQUIRED'){navigation.navigate('AccountSetup');return;}
      setReserveError(error.response?.data?.msg || error.response?.data?.message || 'No se pudo reservar. Intenta de nuevo más tarde.');
      Alert.alert(
        'No se pudo reservar',
        error.response?.data?.msg || error.message || 'Intenta de nuevo más tarde.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (!product) {
    return (
      <SafeAreaView style={styles.center}>
        <Text>No se encontró el producto.</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <TouchableOpacity style={styles.back} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={24} color={COLORS.text} />
          <Text style={styles.backText}>Volver</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Tu reserva</Text>
        {!!reserveError && <Text accessibilityRole="alert" style={{ color: COLORS.error || '#B42318', fontSize: 15, lineHeight: 22, marginVertical: 12 }}>{reserveError}</Text>}
        <Text style={styles.subtitle}>
          Recibirás un ticket con un código para mostrarlo en el comercio.
        </Text>

        <View style={styles.card}>
          {product.imagen_url ? (
            <Image source={{ uri: product.imagen_url }} style={styles.image} />
          ) : null}
          <Text style={styles.product}>{product.nombre}</Text>
          <Text style={styles.detail}>{product.nombre_comercio}</Text>
          <View style={styles.quantityRow}>
            <Text style={styles.quantityText}>Cantidad de packs</Text>
            <View style={styles.quantityStepper}>
              <TouchableOpacity style={styles.quantityButton} onPress={() => setSelectedQuantity(q => Math.max(1, q - 1))} disabled={selectedQuantity <= 1} accessibilityLabel="Quitar un pack"><Ionicons name="remove" size={20} color={COLORS.text} /></TouchableOpacity>
              <Text style={styles.quantityNumber}>{selectedQuantity}</Text>
              <TouchableOpacity style={styles.quantityButton} onPress={() => setSelectedQuantity(q => Math.min(Number(product.cantidad_disponible) || 1, q + 1))} disabled={selectedQuantity >= Number(product.cantidad_disponible || 0)} accessibilityLabel="Añadir un pack"><Ionicons name="add" size={20} color={COLORS.text} /></TouchableOpacity>
            </View>
          </View>
          <Text style={styles.detail}>
            Recogida: {product.hora_recogida_inicio || 'Consultar con el comercio'}
            {product.hora_recogida_fin ? ` – ${product.hora_recogida_fin}` : ''}
          </Text>
        </View>

        <View style={styles.card}><Text style={styles.totalLabel}>Tu rescate, en números</Text>{preview?<><Text style={styles.price}>Ahorras ${formatPrice(preview.savings)} MXN</Text><Text style={styles.detail}>≈ {preview.impact.kgCO2e.toFixed(2)} kg CO₂e · {preview.impact.category}</Text><Text style={styles.notice}>{preview.impact.weightKg} kg por pack · {preview.impact.weightSource==='merchant_estimate'?'peso estimado por el comercio':'porción estimada de la categoría'}.</Text><Text style={styles.detail}>{preview.rewards.totalXP} XP al recoger y verificar la entrega</Text>{preview.rewards.flashDeal&&<Text style={{color:COLORS.primary,fontWeight:'900',marginTop:10}}>⚡ Flash Deal · +75% XP (+{preview.rewards.flashBonusXP})</Text>}{preview.adminCouponFunding>0&&<Text style={styles.notice}>Tu cupón descuenta ${formatPrice(preview.adminCouponFunding)} del total. Elige un método de pago disponible.</Text>}<Text style={styles.notice}>CO₂e estimado por rescate.</Text></>:<Text style={styles.notice}>{previewError||'Calculando impacto y XP…'}</Text>}</View>
        <View style={styles.card}>
          <Text style={styles.totalLabel}>¿Cómo quieres pagar?</Text>
          <TouchableOpacity disabled={submitting} style={{paddingVertical:14}} accessibilityRole="radio" accessibilityState={{selected:method==='efectivo'}} onPress={()=>setMethod('efectivo')}>
            <Text style={styles.detail}>{method==='efectivo'?'●':'○'} Efectivo al recoger</Text>
          </TouchableOpacity>
          <TouchableOpacity disabled={submitting||!capabilities.stripeEnabled||Number(preview?.total??total)<=0||Boolean(capabilities.adminCouponFundingUnsupported)} style={{paddingVertical:14,opacity:capabilities.stripeEnabled?1:0.55}} accessibilityRole="radio" accessibilityState={{selected:method==='stripe',disabled:!capabilities.stripeEnabled||Boolean(capabilities.adminCouponFundingUnsupported)}} onPress={()=>setMethod('stripe')}>
            <Text style={styles.detail}>{method==='stripe'?'●':'○'} Tarjeta de débito o crédito · Stripe</Text>
          </TouchableOpacity>
          {method==='stripe'&&<TouchableOpacity accessibilityRole="checkbox" accessibilityState={{checked:saveCard}} onPress={()=>setSaveCard(value=>!value)} style={{flexDirection:'row',alignItems:'flex-start',paddingVertical:8}}>
            <View style={{width:22,height:22,borderWidth:1,borderColor:COLORS.primary,borderRadius:5,marginRight:10,alignItems:'center',justifyContent:'center',backgroundColor:saveCard?COLORS.primary:'transparent'}}><Text style={{color:'#fff',fontWeight:'900'}}>{saveCard?'✓':''}</Text></View>
            <Text style={styles.notice}>Guardar esta tarjeta para próximas compras con este comercio. La tarjeta queda asociada solo a este comercio.</Text>
          </TouchableOpacity>}
          <Text style={styles.notice}>{!capabilities.stripeEnabled?(capabilities.reason||'Los pagos electrónicos se habilitarán al terminar la configuración de Stripe. '):''}{capabilities.adminCouponFundingUnsupported?'Los cupones financiados por Administración se pagan al recoger. ':''}El pago con tarjeta se confirma cuando Stripe verifica el cobro. Puedes consultar el estado en el detalle del pedido.</Text>
        </View>
        <View style={styles.card}><Text style={styles.totalLabel}>Elige cuándo recoger</Text><Text style={styles.notice}>Hora local de Delicias. Llega al comercio en el horario elegido.</Text>{slotError&&<Text style={{color:COLORS.error}}>{slotError}</Text>}<ScrollView horizontal>{slots.map(slot=><TouchableOpacity key={slot} accessibilityRole="radio" accessibilityState={{selected:slot===pickupAt}} onPress={()=>setPickupAt(slot)} style={{padding:12,marginTop:12,marginRight:8,borderRadius:12,backgroundColor:pickupAt===slot?COLORS.primary:COLORS.background}}><Text style={{color:pickupAt===slot?'#fff':COLORS.text}}>{new Date(slot).toLocaleString('es-MX',{timeZone:'America/Chihuahua',weekday:'short',hour:'2-digit',minute:'2-digit'})}</Text></TouchableOpacity>)}</ScrollView><Text style={styles.notice}>Recordatorios a 20, 10 y 5 minutos, si reservas con suficiente anticipación y permites notificaciones.</Text></View>
        <View style={styles.card}>
          <Text style={styles.totalLabel}>¿Alguna petición para el comercio?</Text>
          <Text style={styles.notice}>Opcional. El comercio la verá junto con tu reserva.</Text>
          <TextInput
            style={styles.notesInput}
            value={notes}
            onChangeText={setNotes}
            placeholder="Ej. Sin cebolla, por favor"
            placeholderTextColor={COLORS.textSecondary}
            multiline
            maxLength={500}
            accessibilityLabel="Petición especial para el comercio"
          />
        </View>

        <View style={styles.card}>
          <View style={styles.summaryRow}><Text style={styles.label}>Subtotal</Text><Text style={styles.summaryValue}>${formatPrice(total)} MXN</Text></View>
          <View style={styles.summaryRow}><Text style={styles.label}>{method==='efectivo'?'Al recoger':'Pago con Stripe'}</Text><Text style={styles.summaryValue}>${formatPrice(preview?.total??total)} MXN</Text></View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryRow}><Text style={styles.totalLabel}>Total estimado</Text><Text style={styles.price}>${formatPrice(preview?.total??total)} MXN</Text></View>
          <Text style={styles.notice}>
            El total incluye el cupón elegido y se valida de nuevo al confirmar. La XP y el impacto se acreditan al recoger.
          </Text>
        </View>
        <Text style={styles.notice}>Los cupones que no aplican a este DeliPack se conservan en Ofertas y recompensas. Ningún cupón se consume al consultar esta pantalla.</Text>
        {coupons.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.label}>Cupón para esta reserva</Text>
            <TouchableOpacity onPress={() => setCouponId(null)} accessibilityRole="radio" accessibilityState={{ selected: couponId === null }}>
              <Text style={styles.detail}>{couponId === null ? '●' : '○'} Sin cupón</Text>
            </TouchableOpacity>
            {coupons.map(coupon => (
              <TouchableOpacity key={coupon.id} onPress={() => setCouponId(coupon.id)} accessibilityRole="radio" accessibilityState={{ selected: couponId === coupon.id }}>
                <Text style={styles.detail}>{couponId === coupon.id ? '●' : '○'} {coupon.name}</Text>
              </TouchableOpacity>
            ))}
            <Text style={styles.notice}>El descuento y el total definitivo aparecerán en el ticket.</Text>
          </View>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity
          style={[styles.button, submitting && styles.disabled]}
          onPress={reserve}
          disabled={submitting || !pickupAt}
        >
          {submitting ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.buttonText}>{method==='efectivo'?'Reservar y obtener código':'Reservar y continuar al pago'}</Text>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const styles = createAppStyles({
  container: { flex: 1, backgroundColor: COLORS.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 20, paddingBottom: 30, width: '100%', maxWidth: 620, alignSelf: 'center' },
  back: { flexDirection: 'row', alignItems: 'center', marginBottom: 20 },
  backText: { color: COLORS.text, fontSize: 16, marginLeft: 8 },
  title: { fontSize: 30, fontWeight: '800', color: COLORS.text },
  subtitle: { fontSize: 15, color: COLORS.textSecondary, marginTop: 8, marginBottom: 24, lineHeight: 22 },
  card: {
    backgroundColor: COLORS.white, borderRadius: 20, padding: 18, marginBottom: 16,
    borderWidth: 1, borderColor: COLORS.border,
  },
  image: { width: '100%', height: 170, borderRadius: 14, marginBottom: 16 },
  product: { fontSize: 20, fontWeight: '800', color: COLORS.text, marginBottom: 6 },
  detail: { fontSize: 14, color: COLORS.textSecondary, marginTop: 6 },
  quantityRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18 },
  quantityText: { color: COLORS.text, fontSize: 14, fontWeight: '700' },
  quantityStepper: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.primarySoft, borderRadius: 12 },
  quantityButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  quantityNumber: { width: 24, textAlign: 'center', color: COLORS.text, fontWeight: '800' },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  summaryDivider: { height: 1, backgroundColor: COLORS.border, marginVertical: 6 },
  summaryValue: { color: COLORS.text, fontSize: 15, fontWeight: '700' },
  totalLabel: { color: COLORS.text, fontSize: 17, fontWeight: '800' },
  label: { fontSize: 15, color: COLORS.textSecondary },
  price: { fontSize: 22, fontWeight: '800', color: COLORS.primaryDark },
  notice: { fontSize: 13, lineHeight: 20, color: COLORS.textSecondary, marginTop: 15 },
  notesInput: { minHeight: 86, marginTop: 12, padding: 12, textAlignVertical: 'top', borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, color: COLORS.text, backgroundColor: COLORS.background },
  footer: { padding: 16, backgroundColor: COLORS.white, borderTopWidth: 1, borderColor: COLORS.border, width: '100%', maxWidth: 620, alignSelf: 'center' },
  button: { backgroundColor: COLORS.primary, borderRadius: 15, padding: 17, alignItems: 'center' },
  disabled: { opacity: 0.6 },
  buttonText: { color: '#fff', fontSize: 17, fontWeight: '700' },
});

export default withAppTheme(PaymentScreen);
