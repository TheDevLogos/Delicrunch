import {AppView as View,AppTouchableOpacity as TouchableOpacity} from '../theme/runtime';
import {createAppStyles,withAppTheme,isAppDark,AppText as Text,AppTextInput as TextInput} from '../theme/runtime';
import React, { useState, useEffect } from 'react';
import { ActivityIndicator, Modal, ScrollView } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import api from '../services/api';
import { COLORS } from '../src/constants/theme';
import { parsePickupQr } from '../services/pickupQr';

const PickupVerificationModal = ({ orderId, onClose, onVerified, onError }) => {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [paymentReceived,setPaymentReceived] = useState(false);
  const [paidOnline,setPaidOnline]=useState(false);
  const [ready,setReady]=useState(false);
  const [error, setError] = useState('');
  const [scanning, setScanning] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  useEffect(()=>{let active=true;setReady(false);setPaidOnline(false);setPaymentReceived(false);setCode('');setError('');setScanning(false);if(orderId)api.get(`/orders/${orderId}/merchant`).then(({data})=>{if(active){setPaidOnline(data.metodo_pago!=='efectivo'&&data.dc_payment_state==='paid');setReady(true);}}).catch(()=>{if(active)setError('No se pudieron cargar los datos del pedido. Cierra y vuelve a intentarlo.');});return()=>{active=false;};},[orderId]);

  const startScan = async () => {
    setError('');
    try {
      const result = permission?.granted ? permission : await requestPermission();
      if (!result?.granted) { setError('Permite el acceso a la cámara para escanear el QR.'); return; }
      setScanning(true);
    } catch (_) { setError('No se pudo abrir la cámara. Revisa sus permisos.'); }
  };

  const scanned = ({ data }) => {
    const found = parsePickupQr(data, orderId);
    if (!found) { setError('El QR no corresponde a este pedido.'); setScanning(false); return; }
    setCode(found);
    setError('');
    setScanning(false);
  };

  const verify = async () => {
    if (!code.trim() || busy || !ready || (!paymentReceived&&!paidOnline)) return;
    setError('');
    setBusy(true);
    try {
      await api.patch(`/orders/${orderId}`, {
        estado: 'recogido',
        pago_recibido: paymentReceived,
        codigo_recogida: code.trim().toUpperCase(),
      });
      setCode('');
      setPaymentReceived(false);
      onVerified();
    } catch (error) {
      const message = error.response?.data?.msg || 'No se pudo verificar el ticket. Inténtalo de nuevo.';
      setError(message);
      onError?.(message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={Boolean(orderId)} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <ScrollView style={styles.card} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>Verificar entrega</Text>
          <Text style={styles.help}>
            {paidOnline?'Pago en línea confirmado. No cobres de nuevo; escanea el QR del cliente.':'Escanea el QR del cliente y confirma el pago en efectivo.'}
          </Text>
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          {scanning ? <View style={styles.camera}><CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={scanned} onMountError={() => { setScanning(false); setError('No se pudo abrir la cámara. Revisa sus permisos.'); }} /></View> : <TouchableOpacity accessibilityRole="button" onPress={startScan} disabled={busy} style={styles.scanButton}><Text style={styles.buttonText}>{code ? 'Escanear otro QR' : 'Escanear QR'}</Text></TouchableOpacity>}
          {!!code && <Text style={styles.help}>QR leído. Confirma la entrega para terminar.</Text>}
          <Text style={styles.help}>Si no puedes escanearlo, introduce el código del ticket.</Text>
          <TextInput
            style={styles.input}
            value={code}
            onChangeText={setCode}
            autoCapitalize="characters"
            autoCorrect={false}
            placeholder="Código del cliente"
            accessibilityLabel="Código del ticket"
          />
          {!paidOnline&&<TouchableOpacity accessibilityRole="checkbox" accessibilityState={{checked:paymentReceived}} onPress={()=>setPaymentReceived(v=>!v)} style={{paddingVertical:16}}><Text style={{color:COLORS.text}}>{paymentReceived?'☑':'☐'} Confirmo que recibí el pago en efectivo</Text></TouchableOpacity>}
          <View style={styles.actions}>
            <TouchableOpacity onPress={onClose} disabled={busy}>
              <Text style={styles.cancel}>Cancelar</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.button} onPress={verify} disabled={busy || !ready || !code.trim() || (!paymentReceived&&!paidOnline)}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Verificar</Text>}
            </TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = createAppStyles({
  overlay: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.5)' },
  card: { backgroundColor: COLORS.white, padding: 22, borderRadius: 20, maxHeight: '90%' },
  title: { fontSize: 21, fontWeight: '800', color: COLORS.text },
  help: { fontSize: 15, lineHeight: 21, color: COLORS.textSecondary, marginTop: 10 },
  error: { color: '#A4261A', marginTop: 10 },
  camera: { height: 230, overflow: 'hidden', borderRadius: 12, marginTop: 14 },
  scanButton: { backgroundColor: COLORS.primary, padding: 14, borderRadius: 12, marginTop: 14, alignItems: 'center' },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 13, padding: 13, marginTop: 18, fontSize: 17 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 20, marginTop: 20 },
  cancel: { color: COLORS.textSecondary, fontSize: 16 },
  button: { backgroundColor: COLORS.primary, borderRadius: 12, paddingHorizontal: 20, paddingVertical: 12 },
  buttonText: { color: '#fff', fontWeight: '700' },
});

export default withAppTheme(PickupVerificationModal);
