import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { COLORS } from '../src/constants/theme';

export default function StripeConnectScreen({ navigation }) {
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#FFF8F0' }}>
      <Text style={{ color: COLORS.text, fontSize: 24, fontWeight: '900' }}>Configura tu cuenta de cobro</Text>
      <Text style={{ color: COLORS.textSecondary, fontSize: 15, lineHeight: 22, marginTop: 10 }}>La verificación de Stripe Connect y la administración de depósitos se completan desde la app móvil de DeliCrunch.</Text>
      <TouchableOpacity onPress={() => navigation.goBack()} style={{ marginTop: 18, minHeight: 48, justifyContent: 'center' }}><Text style={{ color: COLORS.primary, fontWeight: '800' }}>Volver</Text></TouchableOpacity>
    </View>
  );
}
