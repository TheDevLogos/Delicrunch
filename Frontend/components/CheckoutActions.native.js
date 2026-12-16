import React, { useEffect, useState, useRef } from 'react';
import { ActivityIndicator, Alert, AppState, Text, TouchableOpacity, View } from 'react-native';
import { initStripe, useStripe } from '@stripe/stripe-react-native';
import api from '../services/api';
import { stripeRefundMessage } from '../services/stripeOrderState';
import { COLORS } from '../src/constants/theme';

export default function CheckoutActions({ order, onRefresh, preferredMode, autoStart = false }) {
  const { initPaymentSheet, presentPaymentSheet } = useStripe();
  const started = useRef(null);
  const [busy, setBusy] = useState(false);
  const refundMessage = stripeRefundMessage(order);
  const pending = order?.metodo_pago === 'stripe' && order?.estado === 'pendiente' && !refundMessage;

  const refreshPayment = async () => {
    await api.post('/checkout/orders/' + order.id + '/sync');
    if (onRefresh) await onRefresh();
  };

  const pay = async () => {
    if (busy || !order?.id || !pending) return;
    setBusy(true);
    try {
      const { data } = await api.post('/checkout/orders/' + order.id + '/payment-intent', { surface: 'native' });
      if (data.alreadyPaid) {
        await refreshPayment();
        return;
      }
      await initStripe({
        publishableKey: data.publishableKey,
        stripeAccountId: data.stripeAccountId,
        urlScheme: 'delicrunch',
      });
      const { error: initError } = await initPaymentSheet({
        merchantDisplayName: 'DeliCrunch',
        paymentIntentClientSecret: data.clientSecret,
        customerId: data.customerId,
        customerEphemeralKeySecret: data.customerEphemeralKeySecret,
        allowsDelayedPaymentMethods: false,
        returnURL: 'delicrunch://stripe-redirect',
        appearance: { colors: { primary: COLORS.primary } },
      });
      if (initError) throw new Error(initError.message || 'No se pudo preparar el formulario de pago.');
      const { error } = await presentPaymentSheet();
      if (error) {
        if (error.code === 'Canceled') {
          Alert.alert('Pago interrumpido', 'Se cerró el formulario de pago. Consulta el estado de tu pedido antes de volver a intentarlo.');
        } else {
          Alert.alert('No se pudo completar el pago', error.message || 'Revisa la tarjeta e intenta de nuevo.');
        }
        await refreshPayment().catch(() => {});
        return;
      }
      await refreshPayment();
    } catch (error) {
      Alert.alert('No se pudo abrir el pago', error.response?.data?.msg || error.message || 'Intenta de nuevo más tarde.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!pending) return undefined;
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') refreshPayment().catch(() => {});
    });
    return () => listener.remove();
  }, [pending, order?.id]);

  useEffect(() => {
    if (autoStart && pending && started.current !== order.id) { started.current = order.id; pay(); }
  }, [autoStart, pending, order?.id]);

  if (order?.metodo_pago !== 'stripe') return null;
  return (
    <View style={{ backgroundColor: '#FFF4E4', borderRadius: 18, padding: 18, marginVertical: 12 }}>
      <Text style={{ fontSize: 17, fontWeight: '800', color: COLORS.text }}>
        {refundMessage ? refundMessage.title : order.dc_payment_state === 'paid' ? 'Pago confirmado' : pending ? 'Completa tu pago con Stripe' : 'Estado del pago'}
      </Text>
      <Text style={{ fontSize: 15, marginTop: 8, color: COLORS.textSecondary }}>
        {refundMessage ? refundMessage.description : order.dc_payment_state === 'paid'
          ? 'Stripe confirmó el pago. No vuelvas a pagar en el comercio.'
          : pending
            ? 'La reserva se confirma cuando Stripe verifica el pago. El apartado de stock vence aproximadamente a los 5 minutos.'
            : order.dc_payment_state === 'refund_required'
              ? 'El pago llegó después de vencer la reserva. No recojas este pedido; Administración revisará la devolución.'
              : 'Consulta el estado actualizado antes de recoger.'}
      </Text>
      {pending && (
        <TouchableOpacity disabled={busy} onPress={pay} style={{ minHeight: 50, justifyContent: 'center', marginTop: 12, opacity: busy ? 0.65 : 1 }}>
          {busy ? <ActivityIndicator color={COLORS.primary} /> : <Text style={{ color: COLORS.primary, fontWeight: '800' }}>Pagar con tarjeta · Stripe</Text>}
        </TouchableOpacity>
      )}
      <TouchableOpacity disabled={busy} onPress={() => refreshPayment().catch(() => Alert.alert('Pago', 'No se pudo actualizar el estado.'))} style={{ minHeight: 44, justifyContent: 'center' }}>
        <Text style={{ color: COLORS.primary, fontWeight: '800' }}>Actualizar estado del pago</Text>
      </TouchableOpacity>
      {preferredMode === 'stripe' && order.dc_payment_state === 'payment_pending' && <Text style={{ fontSize: 13, color: COLORS.textSecondary }}>Si ya terminaste la autenticación del banco, actualiza el estado.</Text>}
    </View>
  );
}
