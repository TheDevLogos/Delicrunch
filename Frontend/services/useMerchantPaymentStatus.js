import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import api from './api';

export default function useMerchantPaymentStatus() {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestId = useRef(0);
  const active = useRef(false);

  const refresh = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const { data } = await api.get('/seller-payments/status');
      if (active.current && id === requestId.current) {
        setStatus(data);
        setError('');
      }
      return data;
    } catch (e) {
      if (active.current && id === requestId.current) {
        // Ante una consulta fallida no conservamos un estado verificado viejo:
        // la UI falla cerrada y el servidor vuelve a validar al publicar.
        setStatus(null);
        setError(e.response?.data?.msg || 'No se pudo consultar tu cuenta de cobro.');
      }
      return null;
    } finally {
      if (active.current && id === requestId.current) setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    active.current = true;
    setLoading(true);
    refresh();
    return () => {
      active.current = false;
      requestId.current += 1;
    };
  }, [refresh]));

  return {
    status,
    loading,
    error,
    refresh,
    ready: Boolean(status?.ready),
    canPublish: Boolean(status?.canPublish ?? status?.onboardingReady),
  };
}
