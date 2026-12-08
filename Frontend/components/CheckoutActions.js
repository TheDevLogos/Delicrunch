import {AppView as View,AppTouchableOpacity as TouchableOpacity} from '../theme/runtime';
import {createAppStyles,withAppTheme,isAppDark,AppText as Text} from '../theme/runtime';
import React,{useState,useEffect,useRef} from 'react';
import { Alert, Linking } from 'react-native';
import {useNavigation} from '@react-navigation/native';
import api from '../services/api';
import {COLORS} from '../src/constants/theme';
function CheckoutActions({order,onRefresh,preferredMode}){const navigation=useNavigation();const [busy,setBusy]=useState(false);const opened=useRef(false);
 const pay=async mode=>{setBusy(true);try{const {data}=mode==='card'?await api.post('/checkout/card-form',{orderId:order.id}):await api.post(`/checkout/orders/${order.id}/preference`);if(mode==='card')navigation.navigate('SecureCard',{url:data.url});else await Linking.openURL(data.url);}catch(e){Alert.alert('No se pudo abrir el pago',e.response?.data?.msg||'Reintenta más tarde.');}finally{setBusy(false);}};
 useEffect(()=>{if(!opened.current&&order.estado==='pendiente'&&['pro','card'].includes(preferredMode)){opened.current=true;pay(preferredMode);}},[order.id,preferredMode]);
 if(order.metodo_pago!=='mercadopago')return null;
 return <View style={{backgroundColor:'#fff4e4',borderRadius:18,padding:18,marginVertical:12}}><Text style={{fontSize:17,fontWeight:'800',color:COLORS.text}}>{order.dc_payment_state==='paid'?'Pago confirmado':order.estado==='pendiente'?'Completa tu pago':'Estado del pago'}</Text><Text style={{fontSize:15,marginTop:8,color:COLORS.textSecondary}}>{order.dc_payment_state==='paid'?'No vuelvas a pagar en el comercio.':order.estado==='pendiente'?'El apartado de stock vence en un máximo de 15 minutos. La reserva se confirma cuando Mercado Pago aprueba el pago.':order.dc_payment_state==='refund_required'?'Recibimos un pago después de vencer la reserva. Contacta a soporte para revisar el reembolso.':'Consulta el estado actualizado antes de recoger.'}</Text>{order.estado==='pendiente'&&<>{(preferredMode==='card'?[['card','Continuar con tarjeta de débito o crédito'],['pro','Pagar con mi cuenta de Mercado Pago']]:[['pro','Pagar con mi cuenta de Mercado Pago'],['card','Pagar con tarjeta de débito o crédito']]).map(([mode,label])=><TouchableOpacity key={mode} disabled={busy} onPress={()=>pay(mode)} style={{paddingVertical:15,minHeight:48}}><Text style={{color:COLORS.primary,fontWeight:'800'}}>{label}</Text></TouchableOpacity>)}</>}<TouchableOpacity onPress={async()=>{setBusy(true);try{await api.post(`/checkout/orders/${order.id}/sync`);await onRefresh();}catch(e){Alert.alert('No se pudo actualizar','Reintenta en unos momentos.');}finally{setBusy(false);}}} disabled={busy} style={{paddingVertical:15}}><Text style={{color:COLORS.primary,fontWeight:'800'}}>Actualizar estado del pago</Text></TouchableOpacity></View>;
}

export default withAppTheme(CheckoutActions);
