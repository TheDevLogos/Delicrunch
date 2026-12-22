import React, { useEffect, useState, useRef } from 'react';
import { ActivityIndicator, Alert, Modal, Text, TouchableOpacity, View } from 'react-native';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';
import api from '../services/api';
import { stripeRefundMessage } from '../services/stripeOrderState';
import { COLORS } from '../src/constants/theme';

function WebPaymentForm({ order, intent, onClose, onRefresh }) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const confirm = async () => {
    if (!stripe || !elements || busy) return;
    setBusy(true);
    setError('');
    try {
      const { data: latestOrder } = await api.get('/orders/' + order.id);
      if (latestOrder.estado !== 'pendiente' || latestOrder.dc_payment_state === 'paid') {
        if (onRefresh) await onRefresh();
        onClose();
        return;
      }
      const submitted = await elements.submit();
      if (submitted.error) throw new Error(submitted.error.message || 'Revisa los datos de pago.');
      const result = await stripe.confirmPayment({
        elements,
        clientSecret: intent.clientSecret,
        confirmParams: { return_url: (() => { const url = new URL(window.location.href); url.searchParams.set('stripe_order_id', String(order.id)); return url.toString(); })() },
        redirect: 'if_required',
      });
      if (result.error) throw new Error(result.error.message || 'Stripe no pudo confirmar el pago.');
      await api.post('/checkout/orders/' + order.id + '/sync');
      if (onRefresh) await onRefresh();
      onClose();
    } catch (e) {
      setError(e.message || 'No se pudo confirmar el pago.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ backgroundColor: '#fff', borderRadius: 18, padding: 18 }}>
      <Text style={{ fontSize: 19, fontWeight: '800', color: COLORS.text, marginBottom: 8 }}>Pago con tarjeta</Text>
      <Text style={{ color: COLORS.textSecondary, lineHeight: 21, marginBottom: 16 }}>Elige una tarjeta guardada o agrega otra.</Text>
      <PaymentElement options={{ layout: 'tabs' }} />
      {!!error && <Text accessibilityRole="alert" style={{ color: COLORS.error, marginTop: 12 }}>{error}</Text>}
      <TouchableOpacity disabled={busy || !stripe} onPress={confirm} style={{ backgroundColor: COLORS.primary, borderRadius: 12, minHeight: 50, marginTop: 18, justifyContent: 'center', alignItems: 'center', opacity: busy ? 0.65 : 1 }}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', fontWeight: '800' }}>Pagar ahora</Text>}
      </TouchableOpacity>
      <TouchableOpacity disabled={busy} onPress={onClose} style={{ minHeight: 44, justifyContent: 'center', alignItems: 'center' }}>
        <Text style={{ color: COLORS.primary, fontWeight: '700' }}>Cerrar</Text>
      </TouchableOpacity>
    </View>
  );
}

export default function CheckoutActions({ order, onRefresh, inline = false, autoStart = false }) {
  const started = useRef(null);
  const [busy, setBusy] = useState(false);
  const [intent, setIntent] = useState(null);
  const [startError, setStartError] = useState('');
  const [stripePromise, setStripePromise] = useState(null);
  const refundMessage = stripeRefundMessage(order);
  const pending = order?.metodo_pago === 'stripe' && order?.estado === 'pendiente' && !refundMessage;

  const refreshPayment = async () => {
    await api.post('/checkout/orders/' + order.id + '/sync');
    if (onRefresh) await onRefresh();
  };

  const startPayment = async () => {
    if (busy || !pending) return;
    setStartError('');
    setBusy(true);
    try {
      const { data } = await api.post('/checkout/orders/' + order.id + '/payment-intent', { surface: 'web' });
      if (data.alreadyPaid) {
        await refreshPayment();
        return;
      }
      const promise = loadStripe(data.publishableKey, { stripeAccount: data.stripeAccountId });
      setStripePromise(promise);
      setIntent({
        clientSecret: data.clientSecret,
        customerSessionClientSecret: data.customerSessionClientSecret,
      });
    } catch (e) {
      setStartError(e.response?.data?.msg || e.message || 'No se pudo abrir el pago. Intenta de nuevo más tarde.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (pending) refreshPayment().catch(() => {});
  }, [pending, order?.id]);

  useEffect(() => {
    if (!pending && intent) {
      setIntent(null);
      setStripePromise(null);
    }
  }, [pending, intent]);

  useEffect(() => {
    if (autoStart && pending && started.current !== order.id) { started.current = order.id; startPayment(); }
  }, [autoStart, pending, order?.id]);

  if (order?.metodo_pago !== 'stripe') return null;
  const close = () => {
    setIntent(null);
    setStripePromise(null);
  };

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
            : order.estado === 'cancelado'
              ? 'La reserva ya no está disponible. Vuelve al catálogo para crear una nueva.'
            : order.dc_payment_state === 'refund_required'
              ? 'El pago llegó después de vencer la reserva. No recojas este pedido; Administración revisará la devolución.'
              : 'Consulta el estado actualizado antes de recoger.'}
      </Text>
      {!!startError && <Text accessibilityRole="alert" style={{ color: COLORS.error, marginTop: 12 }}>{startError}</Text>}
      {pending && !intent && (
        <TouchableOpacity disabled={busy} onPress={startPayment} style={{ minHeight: 50, justifyContent: 'center', marginTop: 12, opacity: busy ? 0.65 : 1 }}>
          {busy ? <ActivityIndicator color={COLORS.primary} /> : <Text style={{ color: COLORS.primary, fontWeight: '800' }}>Pagar con tarjeta · Stripe</Text>}
        </TouchableOpacity>
      )}
      <TouchableOpacity disabled={busy} onPress={() => refreshPayment().catch(() => Alert.alert('Pago', 'No se pudo actualizar el estado.'))} style={{ minHeight: 44, justifyContent: 'center' }}>
        <Text style={{ color: COLORS.primary, fontWeight: '800' }}>Actualizar estado del pago</Text>
      </TouchableOpacity>
      {inline ? <View style={{marginTop:12}}>            {intent && stripePromise && (
              <Elements stripe={stripePromise} options={{ clientSecret: intent.clientSecret, customerSessionClientSecret: intent.customerSessionClientSecret, appearance: { theme: 'stripe', variables: { colorPrimary: COLORS.primary } } }}>
                <WebPaymentForm order={order} intent={intent} onClose={close} onRefresh={onRefresh} />
              </Elements>
            )}</View> : (      <Modal visible={Boolean(intent && stripePromise)} animationType="slide" transparent onRequestClose={close}>
        <View style={{ flex: 1, backgroundColor: 'rgba(28,22,18,0.55)', justifyContent: 'center', padding: 16 }}>
          <View style={{ width: '100%', maxWidth: 540, alignSelf: 'center' }}>
            {intent && stripePromise && (
              <Elements stripe={stripePromise} options={{ clientSecret: intent.clientSecret, customerSessionClientSecret: intent.customerSessionClientSecret, appearance: { theme: 'stripe', variables: { colorPrimary: COLORS.primary } } }}>
                <WebPaymentForm order={order} intent={intent} onClose={close} onRefresh={onRefresh} />
              </Elements>
            )}
          </View>
        </View>
      </Modal>)}

    </View>
  );
}
