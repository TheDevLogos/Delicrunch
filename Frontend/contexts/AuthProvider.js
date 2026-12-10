import React, { useState, useEffect, useMemo, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import api from '../services/api';
import logger from '../services/logger';
import AuthContext from './AuthContext';
import { clearConnectSessions } from '../services/stripeConnectRuntime';

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  // Rol simulado para admin - permite cambiar vista entre roles
  const [simulatedRole, setSimulatedRoleState] = useState(null);
  // Estado de transición para mostrar pantalla de carga al cambiar rol
  const [isTransitioning, setIsTransitioning] = useState(false);

  // Función para cambiar el rol simulado con transición
  const setSimulatedRole = useCallback(async (newRole) => {
    setIsTransitioning(true);
    
    // Pequeña espera para mostrar la transición
    await new Promise(resolve => setTimeout(resolve, 800));
    
    setSimulatedRoleState(newRole);
    
    // Guardar en AsyncStorage para persistir
    if (newRole) {
      await AsyncStorage.setItem('simulatedRole', newRole);
    } else {
      await AsyncStorage.removeItem('simulatedRole');
    }
    
    setIsTransitioning(false);
  }, []);

  // Obtener el rol efectivo (simulado si existe, o el real)
  const effectiveRole = useMemo(() => {
    // Solo admin puede simular otros roles
    if (user?.rol === 'admin' && simulatedRole) {
      return simulatedRole;
    }
    return user?.rol || null;
  }, [user, simulatedRole]);

  const authContext = useMemo(() => ({
    user,
    simulatedRole,
    effectiveRole,
    isTransitioning,
    isAdmin: user?.rol === 'admin',
    setSimulatedRole,
    signIn: async (token) => {
      setIsLoading(true);
      try {
        await AsyncStorage.setItem('userToken', token);
        const profileResponse = await api.get('/profiles/me');
        const userData = { token, ...profileResponse.data };
        setUser(userData);
        
        // Restaurar rol simulado si existe
        const savedSimulatedRole = await AsyncStorage.getItem('simulatedRole');
        if (savedSimulatedRole && userData.rol === 'admin') {
          setSimulatedRoleState(savedSimulatedRole);
        }
      } catch (e) {
        // Si es un error 401 o 404, no interesa registrar (401 token inválido, 404 perfil no existe)
        if (e.response?.status !== 401 && e.response?.status !== 404) {
          logger.error(e, 'AuthProvider.signIn');
        }
        await AsyncStorage.removeItem('userToken');
        await AsyncStorage.removeItem('simulatedRole');
        setUser(null);
        setSimulatedRoleState(null);
        throw e;
      } finally {
        setIsLoading(false);
      }
    },
    signOut: async () => {
      setIsLoading(true);
      await clearConnectSessions().catch(() => {});
      try {
        const pushToken = await AsyncStorage.getItem('@delicrunch_push_token');
        if (pushToken) await api.delete('/push/devices', { data: { token: pushToken }, timeout: 3000 });
        await AsyncStorage.removeItem('@delicrunch_push_token');
      } catch (error) {
        logger.warn('No se pudo retirar el dispositivo de notificaciones al cerrar sesión.');
      }
      await AsyncStorage.removeItem('userToken');
      await AsyncStorage.removeItem('simulatedRole');
      setUser(null);
      setSimulatedRoleState(null);
      setIsLoading(false);
    },
    chooseRole: async (rol, storeData) => {
      const response = await api.post('/auth/choose-role', { rol, storeData });
      const token = response.data?.token;
      if (!token) throw new Error('No se pudo guardar el tipo de cuenta.');
      await AsyncStorage.setItem('userToken', token);
      const profileResponse = await api.get('/profiles/me');
      setUser({ token, ...profileResponse.data });
      return profileResponse.data;
    },
  }), [user, simulatedRole, effectiveRole, isTransitioning, setSimulatedRole]);

  useEffect(() => {
    const bootstrapAsync = async () => {
      let token;
      try {
        token = await AsyncStorage.getItem('userToken');
        if (token) {
          const profileResponse = await api.get('/profiles/me');
          const userData = { token, ...profileResponse.data };
          setUser(userData);
          
          // Restaurar rol simulado si existe y es admin
          const savedSimulatedRole = await AsyncStorage.getItem('simulatedRole');
          if (savedSimulatedRole && userData.rol === 'admin') {
            setSimulatedRoleState(savedSimulatedRole);
          }
        }
      } catch (e) {
        // Si es un error 401 o 404 no lo registramos (esperados: token inválido o perfil no encontrado)
        if (e.response?.status !== 401 && e.response?.status !== 404) {
          logger.error(e, 'AuthProvider.bootstrap');
        }
        // Limpiar estado de autenticación y rol simulado
        await AsyncStorage.removeItem('userToken');
        await AsyncStorage.removeItem('simulatedRole');
        setUser(null);
        setSimulatedRoleState(null);
      } finally {
        setIsLoading(false);
      }
    };
    bootstrapAsync();
  }, []);

  return (
    <AuthContext.Provider value={{ ...authContext, isLoading }}>
      {children}
    </AuthContext.Provider>
  );
};

