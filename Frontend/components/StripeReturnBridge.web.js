import { useContext, useEffect, useState } from 'react';
import { Alert } from 'react-native';
import AuthContext from '../contexts/AuthContext';
import api from '../services/api';
import { navigationRef } from '../navigation/navigationRef';

export default function StripeReturnBridge() {
  const { user } = useContext(AuthContext);
  const [orderId] = useState(() => {
    const url = new URL(window.location.href);
    const value = url.searchParams.get('stripe_order_id');
    if (!value || !/^\d+$/.test(value)) return null;
    // Stripe adds a client secret on redirects. Remove it from browser history immediately.
    for (const key of ['stripe_order_id', 'payment_intent', 'payment_intent_client_secret', 'redirect_status']) url.searchParams.delete(key);
    window.history.replaceState(window.history.state, '', url.toString());
    return Number(value);
  });
  useEffect(() => {
    if (!user || !orderId) return undefined;
    let active = true;
    (async () => {
      try {
        await api.post(`/checkout/orders/${orderId}/sync`);
        if (active && navigationRef.isReady()) navigationRef.navigate('OrderDetail', { orderId });
      } catch {
        if (active) Alert.alert('Verifica tu pago', 'No pudimos actualizar el pago. Consulta el pedido antes de volver a pagar.');
      }
    })();
    return () => { active = false; };
  }, [user?.id, orderId]);
  return null;
}
