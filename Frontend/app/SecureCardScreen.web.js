import React from 'react';
import {Text,TouchableOpacity,View,Linking} from 'react-native';
import api from '../services/api';
export default function SecureCardScreen({route}){const url=route.params?.url,base=api.defaults.baseURL.replace(/\/api\/?$/,'');if(typeof url!=='string'||!url.startsWith(base+'/api/checkout/card-form#'))return <Text>Formulario no disponible.</Text>;return <View style={{padding:24}}><Text>El formulario seguro se abre en una pestaña independiente.</Text><TouchableOpacity onPress={()=>Linking.openURL(url)} style={{padding:18}}><Text>Abrir formulario de Mercado Pago</Text></TouchableOpacity></View>;}
