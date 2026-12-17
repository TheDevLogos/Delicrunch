import { AppView as View, AppScrollView as ScrollView, AppTouchableOpacity as TouchableOpacity } from '../theme/runtime';
import { createAppStyles, withAppTheme, AppText as Text } from '../theme/runtime';
import React, { useEffect, useState } from 'react';
import { Modal, Image, ActivityIndicator, StyleSheet, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import api from '../services/api';
import { pickProfilePhoto, appendProfilePhoto } from '../services/profilePhoto';
import { COLORS, SHADOWS } from '../src/constants/theme';

/**
 * Selector de portada 16:9. La hoja conserva siempre las acciones visibles:
 * la vista previa se desplaza por separado en pantallas pequeñas.
 */
function UploadCoverModal({ visible, onClose, onSuccess }) {
  const [photo, setPhoto] = useState(null);
  const [picking, setPicking] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (visible) {
      setPhoto(null);
      setError('');
      setUploading(false);
    }
  }, [visible]);

  const busy = picking || uploading;

  const close = () => {
    if (uploading) return;
    setPhoto(null);
    setError('');
    onClose?.();
  };

  const choose = async () => {
    if (busy) return;
    setPicking(true);
    setError('');
    try {
      const selected = await pickProfilePhoto({ aspect: [16, 9], maxWidth: 1600, quality: 0.84 });
      if (selected) setPhoto(selected);
    } catch (e) {
      setError('No se pudo abrir la galería. Intenta de nuevo.');
    } finally {
      setPicking(false);
    }
  };

  const upload = async () => {
    if (!photo || busy) return;
    setUploading(true);
    setError('');
    try {
      const form = new FormData();
      await appendProfilePhoto(form, 'cover_url', photo);
      const { data } = await api.put('/stores/me/cover', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const saved = data?.store || data;
      setPhoto(null);
      onSuccess?.(saved);
      onClose?.();
    } catch (e) {
      const message = e.response?.data?.msg || e.response?.data?.error || 'No se pudo guardar la portada. Revisa tu conexión e intenta de nuevo.';
      setError(message);
      Alert.alert('Portada no actualizada', message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={close}
    >
      <View style={styles.overlay}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          disabled={uploading}
          onPress={close}
          accessibilityLabel="Cerrar selector de portada"
        />
        <SafeAreaView edges={['bottom']} style={styles.safeSheet}>
          <View style={styles.sheet} accessibilityViewIsModal>
            <View style={styles.handle} />
            <View style={styles.header}>
              <View style={styles.headerCopy}>
                <Text style={styles.title}>Portada del comercio</Text>
                <Text style={styles.description}>Usa una foto horizontal 16:9. Se verá en la cabecera de tu inicio.</Text>
              </View>
              <TouchableOpacity
                onPress={close}
                disabled={uploading}
                style={styles.iconButton}
                accessibilityRole="button"
                accessibilityLabel="Cerrar"
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="close" size={24} color={COLORS.text} />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.body}
              contentContainerStyle={styles.bodyContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <TouchableOpacity
                style={styles.previewFrame}
                onPress={choose}
                disabled={busy}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={photo ? 'Cambiar fotografía de portada' : 'Seleccionar fotografía de portada'}
              >
                {photo ? (
                  <Image source={{ uri: photo.uri }} style={styles.preview} resizeMode="cover" />
                ) : (
                  <View style={styles.placeholder}>
                    {picking ? <ActivityIndicator size="large" color={COLORS.primary} /> : <Ionicons name="images-outline" size={46} color={COLORS.primary} />}
                    <Text style={styles.placeholderTitle}>{picking ? 'Abriendo galería…' : 'Elegir fotografía'}</Text>
                    <Text style={styles.placeholderCopy}>Toca para escoger una imagen de tu dispositivo</Text>
                  </View>
                )}
              </TouchableOpacity>

              {photo && (
                <TouchableOpacity style={styles.changeButton} onPress={choose} disabled={busy} accessibilityRole="button">
                  {picking ? <ActivityIndicator size="small" color={COLORS.primary} /> : <Ionicons name="camera-outline" size={20} color={COLORS.primary} />}
                  <Text style={styles.changeButtonText}>{picking ? 'Abriendo galería…' : 'Cambiar fotografía'}</Text>
                </TouchableOpacity>
              )}

              <View style={styles.tip}>
                <Ionicons name="information-circle-outline" size={19} color={COLORS.primary} />
                <Text style={styles.tipText}>Puedes mover o ampliar el recorte antes de confirmar. La imagen se optimiza automáticamente.</Text>
              </View>
              {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
            </ScrollView>

            <View style={styles.footer}>
              <TouchableOpacity style={[styles.button, styles.cancelButton]} onPress={close} disabled={uploading} accessibilityRole="button">
                <Text style={styles.cancelText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.button, styles.saveButton, (!photo || busy) && styles.disabled]}
                onPress={upload}
                disabled={!photo || busy}
                accessibilityRole="button"
                accessibilityState={{ disabled: !photo || busy, busy: uploading }}
              >
                {uploading ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="checkmark" size={20} color="#FFFFFF" />}
                <Text style={styles.saveText}>{uploading ? 'Guardando…' : 'Guardar portada'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = createAppStyles({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(24, 15, 9, 0.58)' },
  safeSheet: { width: '100%', maxHeight: '90%', backgroundColor: COLORS.background, borderTopLeftRadius: 26, borderTopRightRadius: 26, overflow: 'hidden', ...SHADOWS.card },
  sheet: { maxHeight: '100%' },
  handle: { width: 48, height: 5, borderRadius: 3, backgroundColor: '#D9C8B8', alignSelf: 'center', marginTop: 10 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12 },
  headerCopy: { flex: 1 },
  title: { fontSize: 21, fontWeight: '900', color: COLORS.text },
  description: { fontSize: 14, lineHeight: 20, color: COLORS.textSecondary, marginTop: 4 },
  iconButton: { width: 42, height: 42, borderRadius: 21, backgroundColor: COLORS.surfaceLight || COLORS.inputBackground, alignItems: 'center', justifyContent: 'center' },
  body: { flexShrink: 1 },
  bodyContent: { paddingHorizontal: 20, paddingBottom: 12 },
  previewFrame: { width: '100%', aspectRatio: 16 / 9, borderRadius: 18, overflow: 'hidden', backgroundColor: COLORS.inputBackground, borderWidth: 1, borderColor: COLORS.border },
  preview: { width: '100%', height: '100%' },
  placeholder: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 18, backgroundColor: COLORS.primarySoft || '#FFF0E5' },
  placeholderTitle: { marginTop: 10, fontSize: 17, fontWeight: '800', color: COLORS.text },
  placeholderCopy: { marginTop: 4, fontSize: 13, lineHeight: 19, color: COLORS.textSecondary, textAlign: 'center' },
  changeButton: { minHeight: 48, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: COLORS.primarySoft || '#FFF0E5', marginTop: 12 },
  changeButtonText: { color: COLORS.primary, fontWeight: '800', fontSize: 15 },
  tip: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 14, padding: 12, borderRadius: 14, backgroundColor: '#FFF8F0' },
  tipText: { flex: 1, color: COLORS.textSecondary, fontSize: 13, lineHeight: 19 },
  error: { color: COLORS.error, fontSize: 14, lineHeight: 20, marginTop: 12 },
  footer: { flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12, borderTopWidth: 1, borderTopColor: COLORS.border, backgroundColor: COLORS.background },
  button: { minHeight: 52, borderRadius: 15, flexDirection: 'row', gap: 7, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  cancelButton: { flex: 1, backgroundColor: COLORS.inputBackground },
  saveButton: { flex: 1.5, backgroundColor: COLORS.primary },
  disabled: { opacity: 0.48 },
  cancelText: { color: COLORS.text, fontWeight: '800', fontSize: 15 },
  saveText: { color: '#FFFFFF', fontWeight: '900', fontSize: 15 },
});

export default withAppTheme(UploadCoverModal);
