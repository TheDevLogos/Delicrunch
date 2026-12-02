import React from 'react';
import {Text,View} from 'react-native';
import {WebView} from 'react-native-webview';
import api from '../services/api';
export default function SecureCardScreen({route}){
 const url=route.params?.url;const base=api.defaults.baseURL.replace(/\/api\/?$/,'');
 if(typeof url!=='string'||!url.startsWith(base+'/api/checkout/card-form#'))return <View><Text>Abre de nuevo el formulario desde tu perfil.</Text></View>;
 return <WebView source={{uri:url}} incognito javaScriptEnabled domStorageEnabled sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false} originWhitelist={['https://*']} onShouldStartLoadWithRequest={request=>(request.isTopFrame===false&&request.url.startsWith('https://'))||request.url.startsWith(base+'/api/checkout/')||request.url==='about:blank'||/^https:\/\/([\w-]+\.)?(mercadopago\.com(\.mx)?|mercadolibre\.com(\.mx)?)\//.test(request.url)} />;
}
