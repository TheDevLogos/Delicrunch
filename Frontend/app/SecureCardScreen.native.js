import {AppView as View} from '../theme/runtime';
import {createAppStyles,withAppTheme,isAppDark,AppText as Text} from '../theme/runtime';
import React from 'react';

import {WebView} from 'react-native-webview';
import api from '../services/api';
function SecureCardScreen({route,navigation}){
 const url=route.params?.url;const base=api.defaults.baseURL.replace(/\/api\/?$/,'');
 if(typeof url!=='string'||!url.startsWith(base+'/api/checkout/card-form#'))return <View><Text>Abre de nuevo el formulario desde tu perfil.</Text></View>;
 return <WebView source={{uri:url}} incognito javaScriptEnabled domStorageEnabled sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false} originWhitelist={['https://*']} onShouldStartLoadWithRequest={request=>{if(request.url.startsWith('delicrunch://payment-return')){navigation.goBack();return false;}return (request.isTopFrame===false&&request.url.startsWith('https://'))||request.url.startsWith(base+'/api/checkout/')||request.url==='about:blank'||/^https:\/\/([\w-]+\.)?(mercadopago\.com(\.mx)?|mercadolibre\.com(\.mx)?)\//.test(request.url);}} />;
}

export default withAppTheme(SecureCardScreen);
