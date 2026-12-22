import React, { useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { makePickupQr } from '../services/pickupQr';

export default function PickupQr({ order }) {
  const [showFallback, setShowFallback] = useState(false);
  const value = makePickupQr(order?.id, order?.codigo_recogida);
  if (!value || !['confirmado', 'en_preparacion', 'preparando', 'listo'].includes(order?.estado)) return null;
  return (
    <View accessibilityLabel="QR de recogida" style={{ alignItems: 'center', marginVertical: 14 }}>
      <Text style={{ fontSize: 16, fontWeight: '700', color: '#24211F', marginBottom: 12 }}>QR para recoger</Text>
      <View style={{ backgroundColor: '#fff', padding: 16, borderRadius: 12 }}><QRCode value={value} size={200} /></View>
      <Text style={{ color: '#51483f', marginTop: 10, textAlign: 'center' }}>Muestra este QR al comercio al recoger.</Text>
      <TouchableOpacity accessibilityRole="button" onPress={() => setShowFallback(value => !value)} style={{ padding: 10 }}>
        <Text style={{ color: '#a43c00', fontWeight: '700' }}>{showFallback ? 'Ocultar código alternativo' : '¿No pueden escanear? Ver código'}</Text>
      </TouchableOpacity>
      {showFallback && <Text selectable style={{ color: '#24211F', fontSize: 20, fontWeight: '800' }}>{order.codigo_recogida}</Text>}
    </View>
  );
}
