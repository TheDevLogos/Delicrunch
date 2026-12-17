import { Alert, Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';

export async function pickProfilePhoto({ aspect = [1, 1], maxWidth = 1200, quality = 0.82 } = {}) {
  try {
    if (Platform.OS === 'ios') {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (permission.status !== 'granted') {
        Alert.alert('Permiso requerido', 'Permite el acceso a tus fotos para actualizar la imagen.');
        return null;
      }
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect,
      quality,
    });
    if (result.canceled || !result.assets?.[0]?.uri) return null;
    const selected = result.assets[0];
    if (Platform.OS === 'web') {
      return { uri: selected.uri, file: selected.file || null, name: selected.fileName || 'imagen.jpg', mimeType: selected.mimeType || 'image/jpeg' };
    }
    const prepared = await ImageManipulator.manipulateAsync(
      selected.uri,
      [{ resize: { width: maxWidth } }],
      { compress: quality, format: ImageManipulator.SaveFormat.JPEG }
    );
    return { uri: prepared.uri, name: `imagen-${Date.now()}.jpg`, mimeType: 'image/jpeg' };
  } catch (error) {
    Alert.alert('Fotografía', 'No se pudo preparar la imagen. Intenta de nuevo.');
    return null;
  }
}

export async function appendProfilePhoto(formData, field, photo) {
  if (!photo) return;
  if (Platform.OS === 'web') {
    const blob = photo.file || await (await fetch(photo.uri)).blob();
    formData.append(field, blob, photo.name || 'imagen.jpg');
    return;
  }
  formData.append(field, { uri: photo.uri, name: photo.name || 'imagen.jpg', type: photo.mimeType || 'image/jpeg' });
}
