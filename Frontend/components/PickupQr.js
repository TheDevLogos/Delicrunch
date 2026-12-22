import React from 'react';
import { View, Text } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { makePickupQr } from '../services/pickupQr';

export default function PickupQr({ order }) {
  const value = makePickupQr(order?.id, order?.codigo_recogida);
  if (!value || !['confirmado', 'en_preparacion', 'preparando', 'listo'].includes(order?.estado)) return null;
  return (
    <View accessibilityLabel="QR de recogida" style={{ alignItems: 'center', marginVertical: 14 }}>
      <Text style={{ fontSize: 16, fontWeight: '700', color: '#24211F', marginBottom: 12 }}>QR para recoger</Text>
      <View style={{ backgroundColor: '#fff', padding: 16, borderRadius: 12 }}><QRCode value={value} size={200} /></View>
      <Text style={{ color: '#51483f', marginTop: 10, textAlign: 'center' }}>Muestra este QR al comercio al recoger.</Text>
    </View>
  );
}
