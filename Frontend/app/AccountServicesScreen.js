import { AppView as View, AppScrollView as ScrollView, AppTouchableOpacity as TouchableOpacity } from '../theme/runtime';
import { createAppStyles, withAppTheme, AppText as Text } from '../theme/runtime';
import MarketingPreferences from '../components/MarketingPreferences';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Platform, Switch } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import api from '../services/api';
import { registerDevice, disableDevice } from '../services/devicePush';
import { emitNewOrder } from '../services/orderEvents';
import { COLORS } from '../src/constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { navigateInRoot } from '../navigation/openRootRoute';

function AccountServicesScreen({ navigation }) {
  const { user } = useAuth();
  const isMerchant = user?.rol === 'comercio';
  const [prefs, setPrefs] = useState(null);
  const [cards, setCards] = useState([]);
  const [cardsEnabled, setCardsEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cardError, setCardError] = useState('');
  const [cardAction, setCardAction] = useState(null);
  const [error, setError] = useState('');
  const [seller, setSeller] = useState(null);
  const [sellerError, setSellerError] = useState('');
  const [stores, setStores] = useState([]);
  const [storeId, setStoreId] = useState(null);

  const load = useCallback(async () => {
    const [preferencesResult, cardsResult, sellerResult, storesResult] = await Promise.allSettled([
      api.get('/notifications/preferences'),
      api.get('/checkout/cards', { params: { storeId } }),
      api.get('/seller-payments/status'),
      api.get('/checkout/sellers'),
    ]);

    if (preferencesResult.status === 'fulfilled') {
      setPrefs(preferencesResult.value.data);
      setError('');
    } else {
      setError('No se pudieron cargar tus preferencias. Reintenta.');
    }

    if (cardsResult.status === 'fulfilled') {
      setCards(cardsResult.value.data.cards || []);
      setCardsEnabled(Boolean(cardsResult.value.data.enabled));
      setCardError(cardsResult.value.data.reason || '');
    } else {
      setCardError(cardsResult.reason.response?.data?.msg || 'No pudimos consultar tus tarjetas.');
    }

    if (sellerResult.status === 'fulfilled') {
      setSeller(sellerResult.value.data);
      setSellerError('');
    } else {
      setSeller(null);
      setSellerError('No se pudo consultar la cuenta de cobro.');
    }

    if (storesResult.status === 'fulfilled') {
      const availableStores = storesResult.value.data.stores || [];
      setStores(availableStores);
      if (!storeId && availableStores[0]) setStoreId(availableStores[0].id);
    }
  }, [storeId]);

  useFocusEffect(useCallback(() => {
    load();
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') load();
    });
    return () => sub.remove();
  }, [load]));

  const toggle = async (key, value) => {
    if (busy) return;
    setBusy(true);
    try {
      if (key === 'push_enabled' && value) {
        if (!await registerDevice(true)) {
          throw Error(Platform.OS === 'web' ? 'Activa las notificaciones desde la app Android o iOS.' : 'Permite las notificaciones en los ajustes del dispositivo.');
        }
      }
      const next = { ...prefs, [key]: value };
      await api.put('/notifications/preferences', next);
      if (key === 'push_enabled' && !value) await disableDevice();
      setPrefs(next);
      emitNewOrder();
    } catch (e) {
      Alert.alert('No se pudo cambiar', e.response?.data?.msg || e.message);
    } finally {
      setBusy(false);
    }
  };

  const testPush = async () => {
    setBusy(true);
    try {
      if (Platform.OS === 'web') throw Error('Haz esta prueba desde la app Android o iOS.');
      await registerDevice(false);
      await api.post('/notifications/test-push');
      emitNewOrder();
      Alert.alert('Prueba en cola', 'Revisa la campana y las notificaciones del dispositivo.');
    } catch (e) {
      Alert.alert('Notificaciones', e.response?.data?.msg || e.message);
    } finally {
      setBusy(false);
    }
  };

  const addCard = () => {
    if (!storeId) return;
    if (Platform.OS === 'web') { setCardAction({ kind: 'add', storeId }); return; }
    Alert.alert(
      'Guardar tarjeta',
      'La tarjeta se vinculará de forma segura a Stripe y solo estará disponible para futuras compras que confirmes con este comercio.',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Continuar', onPress: () => navigation.navigate('SecureCard', { storeId }) },
      ]
    );
  };

  const deleteCard = async (id, selectedStore) => {
    setBusy(true); setCardError('');
    try {
      await api.delete('/checkout/cards/' + id, { params: { storeId: selectedStore } });
      setCardAction(null);
      await load();
    } catch (_e) { setCardError('No se pudo eliminar la tarjeta. Intenta de nuevo.'); }
    finally { setBusy(false); }
  };
  const removeCard = id => {
    if (Platform.OS === 'web') { setCardAction({ kind: 'remove', id, storeId }); return; }
    Alert.alert('Eliminar tarjeta', 'Se eliminará de tu perfil de pagos para este comercio.', [
      { text: 'Conservar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: () => deleteCard(id, storeId) },
    ]);
  };

  const openStripeConnect = () => navigateInRoot(navigation, 'StripeConnect');

  return (
    <ScrollView contentContainerStyle={s.root}>
      <Text style={s.title}>A tu manera</Text>
      <Text style={s.copy}>Elige cómo recibir novedades, administra tus tarjetas y configura los cobros de tu comercio.</Text>
      {Boolean(error) && <Text style={{ color: COLORS.error }}>{error}</Text>}

      <View style={s.card}>
        <Text style={s.heading}>Avisos</Text>
        {prefs ? [
          ['inbox_enabled', 'Novedades en mi bandeja'],
          ['promotions_enabled', 'Promociones y ofertas'],
          ['push_enabled', 'Notificaciones push en dispositivos'],
        ].map(([key, label]) => (
          <View key={key} style={s.row}>
            <Text style={s.label}>{label}</Text>
            <Switch accessibilityLabel={label} value={prefs[key]} disabled={busy} onValueChange={value => toggle(key, value)} trackColor={{ true: COLORS.primary }} />
          </View>
        )) : <ActivityIndicator />}
        <Text style={s.copy}>Los avisos necesarios sobre pedidos y datos pendientes permanecen en la bandeja.</Text>
        <TouchableOpacity style={s.button} disabled={busy || !prefs?.push_enabled} onPress={testPush}><Text style={s.action}>Probar notificaciones en este dispositivo</Text></TouchableOpacity>
        <TouchableOpacity style={s.button} onPress={() => navigation.navigate('Notifications')}><Text style={s.action}>Abrir bandeja</Text></TouchableOpacity>
      </View>

      <MarketingPreferences promotionsEnabled={prefs?.promotions_enabled} />

      {(isMerchant || seller?.merchant) && (
        <View style={s.card}>
          <Text style={s.heading}>Cuenta de cobro</Text>
          <Text style={s.copy}>Con Stripe Connect Direct, el pago se procesa en la cuenta de tu comercio: 80% para el comercio y 20% para DeliCrunch. TheDevLogos absorbe la tarifa de procesamiento de Stripe.</Text>
          {!seller ? (
            <>
              {sellerError ? <Text style={s.error}>{sellerError}</Text> : <ActivityIndicator color={COLORS.primary} />}
              {!!sellerError && <TouchableOpacity style={s.button} onPress={load}><Text style={s.action}>Volver a consultar</Text></TouchableOpacity>}
            </>
          ) : (
            <>
              <Text style={s.copy}>{seller.ready
                ? 'Tu cuenta está habilitada para recibir pagos con tarjeta.'
                : seller.canPublish
                  ? 'Tu cuenta está verificada. Los pagos con tarjeta se habilitarán próximamente.'
                  : seller.connected
                    ? 'Termina la verificación de tu cuenta. Es necesaria antes de publicar alimentos y recibir pagos.'
                    : 'Vincula una cuenta de Stripe. Es necesaria antes de publicar alimentos y recibir pagos con tarjeta.'}</Text>
              <Text style={s.copy}>Los depósitos siguen el calendario de pagos de Stripe y se abonan a la cuenta bancaria que registres ahí.</Text>
              <TouchableOpacity disabled={busy || !seller.configured} style={[s.primaryButton, (!seller.configured || busy) && s.disabled]} onPress={openStripeConnect} accessibilityRole="button">
                <Text style={s.primaryAction}>{seller.canPublish ? 'Administrar cuenta de cobro' : seller.connected ? 'Continuar verificación en Stripe' : 'Iniciar cuenta de cobro'}</Text>
              </TouchableOpacity>
              {!seller.configured && <Text style={s.copy}>La vinculación estará disponible cuando Administración termine la configuración de Stripe.</Text>}
            </>
          )}
        </View>
      )}

      <View style={s.card}>
        <Text style={s.heading}>Tarjetas guardadas</Text>
        <Text style={s.copy}>Elige el comercio. Cada tarjeta se guarda bajo la cuenta de cobro de ese comercio.</Text>
        {stores.map(store => (
          <TouchableOpacity key={store.id} disabled={busy} style={s.button} accessibilityRole="radio" accessibilityState={{ selected: String(storeId) === String(store.id) }} onPress={() => { setCards([]); setCardsEnabled(false); setStoreId(store.id); }}>
            <Text style={s.action}>{String(storeId) === String(store.id) ? '● ' : '○ '}{store.nombre_comercio}</Text>
          </TouchableOpacity>
        ))}
        {!stores.length && <Text style={s.copy}>Aún no hay comercios habilitados para pagos con Stripe.</Text>}
        {cardAction && <View style={s.card} accessibilityRole="alert">
          <Text style={s.heading}>{cardAction.kind === 'add' ? 'Guardar tarjeta' : 'Eliminar tarjeta'}</Text>
          <Text style={s.copy}>{cardAction.kind === 'add' ? 'La tarjeta se vinculará de forma segura a Stripe y solo estará disponible para futuras compras que confirmes con este comercio.' : 'Se eliminará de tu perfil de pagos para este comercio.'}</Text>
          <TouchableOpacity disabled={busy} style={s.button} onPress={() => setCardAction(null)}><Text style={s.action}>Cancelar</Text></TouchableOpacity>
          <TouchableOpacity disabled={busy} style={s.button} onPress={() => {
            if (cardAction.kind === 'add') { const selectedStore = cardAction.storeId; setCardAction(null); navigation.navigate('SecureCard', { storeId: selectedStore }); }
            else deleteCard(cardAction.id, cardAction.storeId);
          }}><Text style={s.action}>{cardAction.kind === 'add' ? 'Continuar' : 'Confirmar eliminación'}</Text></TouchableOpacity>
        </View>}
        {Boolean(cardError) && <Text style={s.error}>{cardError}</Text>}
        {cards.map(card => (
          <View key={card.id} style={s.row}>
            <Text style={s.label}>{card.brand} •••• {card.last4}{'\n'}{card.exp_month}/{card.exp_year}</Text>
            <TouchableOpacity disabled={busy} onPress={() => removeCard(card.id)}><Text style={s.action}>Eliminar</Text></TouchableOpacity>
          </View>
        ))}
        {!cards.length && <Text style={s.copy}>{cardsEnabled ? 'Aún no tienes tarjetas guardadas para este comercio.' : 'Las tarjetas aparecerán aquí después de vincular un comercio habilitado.'}</Text>}
        <TouchableOpacity disabled={busy || !cardsEnabled || !storeId} style={[s.button, { opacity: cardsEnabled && storeId ? 1 : 0.5 }]} onPress={addCard}>
          <Text style={s.action}>Agregar tarjeta con Stripe</Text>
        </TouchableOpacity>
        <TouchableOpacity style={s.button} onPress={load}><Text style={s.action}>Actualizar tarjetas</Text></TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const s = createAppStyles({
  root: { padding: 20, gap: 20, backgroundColor: COLORS.background },
  title: { fontSize: 28, fontWeight: '900', color: COLORS.text },
  copy: { fontSize: 15, lineHeight: 22, color: COLORS.textSecondary, marginVertical: 8 },
  card: { backgroundColor: '#fff', padding: 20, borderRadius: 24 },
  heading: { fontSize: 20, fontWeight: '800', color: COLORS.text },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 14 },
  label: { flex: 1, fontSize: 16, color: COLORS.text },
  button: { minHeight: 48, justifyContent: 'center', paddingVertical: 12 },
  action: { color: COLORS.primary, fontWeight: '700', fontSize: 16 },
  primaryButton: { minHeight: 52, justifyContent: 'center', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 16, backgroundColor: COLORS.primary, borderRadius: 14, marginVertical: 8 },
  primaryAction: { color: '#FFFFFF', fontWeight: '900', fontSize: 16 },
  disabled: { opacity: 0.5 },
  error: { color: COLORS.error, fontSize: 14, marginVertical: 8 },
});

export default withAppTheme(AccountServicesScreen);
