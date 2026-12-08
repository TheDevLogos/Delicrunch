import {AppView as View,AppTouchableOpacity as TouchableOpacity} from '../theme/runtime';
import {createAppStyles,withAppTheme,isAppDark,AppText as Text} from '../theme/runtime';
import React from 'react';
import { Linking } from 'react-native';
import api from '../services/api';
function SecureCardScreen({route}){const url=route.params?.url,base=api.defaults.baseURL.replace(/\/api\/?$/,'');if(typeof url!=='string'||!url.startsWith(base+'/api/checkout/card-form#'))return <Text>Formulario no disponible.</Text>;return <View style={{padding:24}}><Text>El formulario seguro se abre en una pestaña independiente.</Text><TouchableOpacity onPress={()=>Linking.openURL(url)} style={{padding:18}}><Text>Abrir formulario de Mercado Pago</Text></TouchableOpacity></View>;}

export default withAppTheme(SecureCardScreen);
