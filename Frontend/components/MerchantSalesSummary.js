import { AppView as View, AppScrollView as ScrollView, AppTouchableOpacity as TouchableOpacity } from '../theme/runtime';
import { createAppStyles, withAppTheme, AppText as Text } from '../theme/runtime';
import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import api from '../services/api';
import { COLORS } from '../src/constants/theme';
import { subscribeNewOrders } from '../services/orderEvents';

const money = value => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 2 }).format(Number(value) || 0);

function MerchantSalesSummary({ period: controlled, onPeriodChange, onMethodChange }) {
  const [ownPeriod, setOwnPeriod] = useState('day');
  const [method, setMethod] = useState('all');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const requestId = useRef(0);
  const inFlight = useRef(null);
  const reloadRequested = useRef(false);
  const period = controlled || ownPeriod;

  const load = useCallback(async ({ silent = false } = {}) => {
    if (inFlight.current) {
      reloadRequested.current = true;
      return inFlight.current;
    }
    const id = ++requestId.current;
    if (!silent) setBusy(true);
    const task = (async () => {
      try {
        const response = await api.get('/merchant-sales', { params: { period, method } });
        if (active.current && id === requestId.current) {
          setData(response.data);
          setError('');
        }
      } catch (e) {
        if (active.current && id === requestId.current) {
          setData(null);
          setError(e.response?.data?.msg || 'No se pudieron consultar las ventas.');
        }
      } finally {
        if (active.current && id === requestId.current) setBusy(false);
      }
    })();
    inFlight.current = task;
    try {
      return await task;
    } finally {
      if (inFlight.current === task) {
        inFlight.current = null;
        if (active.current && reloadRequested.current) {
          reloadRequested.current = false;
          setTimeout(() => load({ silent: true }), 120);
        }
      }
    }
  }, [period, method]);

  useFocusEffect(useCallback(() => {
    active.current = true;
    reloadRequested.current = false;
    load();
    const timer = setInterval(() => load({ silent: true }), 30000);
    const off = subscribeNewOrders(() => load({ silent: true }));
    const appState = AppState.addEventListener('change', state => {
      if (state === 'active') load({ silent: true });
    });
    return () => {
      active.current = false;
      requestId.current += 1;
      inFlight.current = null;
      clearInterval(timer);
      off();
      appState.remove();
    };
  }, [load]));

  const choose = next => {
    setOwnPeriod(next);
    onPeriodChange?.(next);
  };

  return (
    <View style={s.root}>
      <View style={s.row}>
        <Text style={s.title}>Ventas y cobros</Text>
        <TouchableOpacity onPress={() => load()} accessibilityRole="button" accessibilityLabel="Actualizar ventas"><Text style={s.link}>Actualizar</Text></TouchableOpacity>
      </View>
      <View style={s.row}>
        {[['day', 'Hoy'], ['week', 'Semana'], ['month', 'Mes'], ['all', 'Todo']].map(([key, label]) => (
          <TouchableOpacity key={key} accessibilityRole="radio" accessibilityState={{ selected: period === key }} onPress={() => choose(key)} style={[s.chip, period === key && s.active]}>
            <Text style={period === key ? s.selected : s.label}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {[['all', 'Todos los pagos'], ['efectivo', 'Efectivo'], ['online', 'Pago en línea']].map(([key, label]) => (
          <TouchableOpacity key={key} onPress={() => { setMethod(key); onMethodChange?.(key); }} accessibilityRole="radio" accessibilityState={{ selected: method === key }} style={[s.chip, method === key && s.active]}>
            <Text style={method === key ? s.selected : s.label}>{label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      <Text style={s.note}>{period === 'day' ? 'Día actual' : period === 'week' ? 'Semana actual · desde el lunes' : period === 'all' ? 'Historial completo' : 'Mes actual'} · hora de Delicias</Text>
      {busy && <ActivityIndicator color={COLORS.primary} />}
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      {data && (
        <>
          <View style={s.grid}>
            {[
              ['Administración · por liquidar', money(data.adminSubsidyPending)],
              ['Cobrado y entregado', money(data.collected)],
              ['Neto del comercio', money(data.merchantnet)],
              ['Comisión de DeliCrunch', money(data.retention)],
              ['Pagado · por entregar', money(data.paidawaitingpickup)],
              ['Pedidos entregados', data.completed],
              ['Pedidos activos', data.pending],
            ].map(([label, value]) => (
              <View key={label} style={s.card}>
                <Text style={s.value} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65}>{value}</Text>
                <Text style={s.label}>{label}</Text>
              </View>
            ))}
          </View>
          <Text style={s.note}>Las reservas pendientes no cuentan como ventas cobradas. El neto incluye el reintegro de promociones después de sus deducciones y descuenta la comisión registrada. En efectivo, primero se compensa la comisión pendiente. El saldo por liquidar todavía no es dinero recibido.</Text>
          {Number(data.discrepancies) > 0 && <Text style={s.error}>{data.discrepancies} reparto(s) requieren revisión.</Text>}
          {data.series?.length > 0 && (
            <View>
              <Text style={s.subtitle}>Detalle por día</Text>
              {data.series.map(day => (
                <View key={day.date} style={s.detail}>
                  <Text style={s.label}>{day.date} · {day.orders} pedidos</Text>
                  <Text style={s.link}>{money(day.net)} netos</Text>
                </View>
              ))}
            </View>
          )}
          {!Number(data.orders) && <Text style={s.note}>Sin pedidos en este período.</Text>}
        </>
      )}
    </View>
  );
}

const s = createAppStyles({
  root: { padding: 16, marginVertical: 12, borderRadius: 20, backgroundColor: '#fff', gap: 10, borderWidth: 1, borderColor: '#EFE4DA' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  title: { fontSize: 21, fontWeight: '800', color: COLORS.text },
  subtitle: { fontSize: 17, fontWeight: '700', color: COLORS.text },
  link: { color: COLORS.primary, fontWeight: '700' },
  chip: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 20, backgroundColor: '#FFF2E8', marginRight: 6 },
  active: { backgroundColor: COLORS.primary },
  selected: { color: '#fff', fontWeight: '700' },
  label: { fontSize: 13, color: COLORS.textSecondary },
  note: { fontSize: 12, lineHeight: 18, color: COLORS.textSecondary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  card: { width: '48%', backgroundColor: '#FFF8F0', padding: 12, borderRadius: 14, minHeight: 86 },
  value: { fontSize: 21, fontWeight: '800', color: COLORS.text, marginBottom: 6 },
  error: { color: COLORS.error, fontSize: 13 },
  detail: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12, gap: 8 },
});

export default withAppTheme(MerchantSalesSummary);
