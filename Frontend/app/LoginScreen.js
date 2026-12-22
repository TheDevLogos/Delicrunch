import {AppView as View,AppScrollView as ScrollView,AppTouchableOpacity as TouchableOpacity} from '../theme/runtime';
import {createAppStyles,withAppTheme,isAppDark,AppText as Text,AppTextInput as TextInput} from '../theme/runtime';
import React, { useState } from 'react';
import { Alert, Platform, Image, KeyboardAvoidingView, StatusBar } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import SafeAreaView from '../components/ScreenSafeArea';
import { publicApi } from '../services/api';
import logger from '../services/logger';
import { useAuth } from '../contexts/AuthContext';
import { COLORS, TYPOGRAPHY, BORDERS, SHADOWS, SPACING } from '../src/constants/theme';
import GoogleAuthButton from './GoogleAuthButton';
import AuthVideoBackground from '../components/AuthVideoBackground';

const LoginScreen = ({ navigation }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const { signIn } = useAuth();

  const showLoginError = (title, message) => {
    setLoginError(message);
    if (Platform.OS !== 'web') Alert.alert(title, message);
  };

  // Función interna que realiza el inicio de sesión con email y contraseña.
  const doLogin = async (emailToUse, passwordToUse) => {
    if (!emailToUse || !passwordToUse) {
      showLoginError('Error', 'Por favor, introduce tu email y contraseña.');
      return null;
    }

    setLoginError('');
    setLoading(true);
    try {
      const userData = { email: emailToUse, password: passwordToUse };
      const response = await publicApi.post('/auth/login', userData);
      const { token } = response.data || {};

      if (!token || typeof token !== 'string') {
        showLoginError('Error de acceso', 'Respuesta inválida del servidor.');
        return null;
      }

      await signIn(token);
      return token;
    } catch (error) {
      logger.error(error, 'handleLogin');
      // Mejor logging para depuración rápida
      const resp = error?.response;
      const status = resp?.status;
      const backendMsg = resp?.data?.msg || resp?.data || null;

      let message = 'No se pudo conectar con el servidor.';
      // Considerar 400 como credenciales inválidas (muchos endpoints usan 400 para esto)
      if (status === 401 || (status === 400 && backendMsg === 'Credenciales inválidas.')) message = backendMsg || 'Credenciales inválidas.';
      else if (status >= 400 && backendMsg) message = backendMsg;
      else if (error?.message?.includes('Network')) message = 'Problema de red. Verifica tu conexión.';

      showLoginError('Error de acceso', typeof message === 'string' ? message : 'No se pudo iniciar sesión. Intenta de nuevo.');
      return null;
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async () => {
    await doLogin(email, password);
  };

  const handleGoogleCredential = async (idToken) => {
    setLoginError('');
    setLoading(true);
    try {
      const response = await publicApi.post('/auth/google', { idToken });
      const token = response.data?.token;
      if (!token || typeof token !== 'string') {
        throw new Error('El servidor no devolvió una sesión válida.');
      }
      await signIn(token);
    } catch (error) {
      const message = error.response?.data?.msg || 'No se pudo verificar tu cuenta de Google.';
      showLoginError('No se pudo iniciar sesión', message);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleError = (error) => {
    showLoginError('Google Sign-In', error?.message || 'No se pudo abrir el acceso de Google.');
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.container}>
      <AuthVideoBackground />
      <StatusBar barStyle="light-content" backgroundColor="#25150D" />
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <ScrollView
          contentContainerStyle={styles.contentContainer}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.hero}>
            <Image source={require('../assets/Crunchy.png')} style={styles.mascot} resizeMode="contain" />
            <Text style={styles.brand}>Delicrunch</Text>
            <Text style={styles.tagline}>Rescata sabor. Recoge cerca de ti.</Text>
          </View>
          <View style={styles.formSection}>
            <Text style={styles.formTitle}>¡Qué gusto verte!</Text>
            <Text style={styles.formSubtitle}>Entra para encontrar packs y gestionar tus reservas.</Text>
            {Boolean(loginError) && <Text accessibilityRole="alert" style={styles.loginError}>{loginError}</Text>}
            <Text style={styles.inputLabel}>Correo electrónico</Text>
            <View style={styles.inputWrapper}>
              <Ionicons name="mail-outline" size={20} color="rgba(255,255,255,0.8)" />
              <TextInput
                placeholder="tu@correo.com"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                placeholderTextColor="rgba(255,255,255,0.62)"
                style={styles.input}
                editable={!loading}
              />
            </View>

            <Text style={styles.inputLabel}>Contraseña</Text>
            <View style={styles.inputWrapper}>
              <Ionicons name="lock-closed-outline" size={20} color="rgba(255,255,255,0.8)" />
              <TextInput
                placeholder="Tu contraseña"
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                placeholderTextColor="rgba(255,255,255,0.62)"
                style={styles.input}
                editable={!loading}
              />
              <TouchableOpacity onPress={() => setShowPassword(value => !value)} accessibilityLabel={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
                <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={21} color="rgba(255,255,255,0.8)" />
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              onPress={() => navigation.navigate('ForgotPassword')}
              style={styles.forgotPasswordContainer}
              disabled={loading}
            >
              <Text style={styles.forgotPasswordText}>¿Olvidaste tu contraseña?</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.loginButton, loading && styles.disabled]} onPress={handleLogin} disabled={loading} accessibilityRole="button">
              <Text style={styles.loginButtonText}>{loading ? 'Ingresando…' : 'Iniciar sesión'}</Text>
              <Ionicons name="arrow-forward" size={20} color={COLORS.white} />
            </TouchableOpacity>
            <View style={styles.loginDivider}>
              <View style={styles.loginDividerLine} />
              <Text style={styles.loginDividerText}>o continúa con</Text>
              <View style={styles.loginDividerLine} />
            </View>
            <GoogleAuthButton disabled={loading} onCredential={handleGoogleCredential} onError={handleGoogleError} />
            <TouchableOpacity style={styles.registerRow} onPress={() => navigation.navigate('Register')}>
              <Text style={styles.registerText}>¿Aún no tienes cuenta? </Text>
              <Text style={styles.registerLink}>Crear cuenta</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
};

const styles = createAppStyles({
  container: { flex: 1, backgroundColor: '#25150D' },
  safeArea: { flex: 1 },
  contentContainer: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 24 },
  hero: { minHeight: 260, alignItems: 'center', justifyContent: 'center', paddingVertical: 18, paddingHorizontal: 24 },
  mascot: { width: 190, height: 190 },
  brand: { color: COLORS.white, fontSize: 34, fontWeight: '800', letterSpacing: -1, marginTop: 4 },
  tagline: { color: COLORS.white, fontSize: 14, marginTop: 5, textAlign: 'center' },
  formSection: { width: '100%', maxWidth: 480, alignSelf: 'center', backgroundColor: 'rgba(31, 19, 12, 0.82)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', borderRadius: 28, paddingHorizontal: 24, paddingTop: 30, paddingBottom: 30 },
  formTitle: { fontSize: 27, color: COLORS.white, fontWeight: '800' },
  loginError: { color: '#FFE1D7', backgroundColor: '#702B22', padding: 12, borderRadius: 10, marginBottom: 16, fontSize: 14 },
  formSubtitle: { fontSize: 14, color: 'rgba(255,255,255,0.82)', marginTop: 5, marginBottom: 24, lineHeight: 21 },
  inputLabel: { fontSize: 13, fontWeight: '700', color: COLORS.white, marginBottom: 8 },
  inputWrapper: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.32)', borderRadius: 14, paddingHorizontal: 14, marginBottom: 17, backgroundColor: 'rgba(255,255,255,0.13)' },
  input: { flex: 1, minHeight: 50, fontSize: 15, color: COLORS.white },
  forgotPasswordContainer: { alignSelf: 'flex-end', paddingVertical: 4, marginBottom: 20 },
  forgotPasswordText: { color: '#FFD4B5', fontSize: 13, fontWeight: '700' },
  loginButton: { minHeight: 54, backgroundColor: COLORS.primary, borderRadius: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  loginButtonText: { color: COLORS.white, fontSize: 16, fontWeight: '800' },
  disabled: { opacity: 0.6 },
  loginDivider: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 20 },
  loginDividerLine: { flex: 1, height: 1, backgroundColor: 'rgba(255,255,255,0.28)' },
  loginDividerText: { color: 'rgba(255,255,255,0.8)', fontSize: 12 },
  registerRow: { flexDirection: 'row', justifyContent: 'center', paddingTop: 25, paddingBottom: 8 },
  registerText: { color: 'rgba(255,255,255,0.85)', fontSize: 14 },
  registerLink: { color: '#FFD4B5', fontSize: 14, fontWeight: '800' },
});

export default withAppTheme(LoginScreen);
