import {createAppStyles,withAppTheme,isAppDark,AppView as View} from '../theme/runtime';
import React from 'react';
import { Image } from 'react-native';
function BrandLogo({width=178,height=48,mascot=false,dark=false,style}){
 return <View style={[dark&&{backgroundColor:'#FFF7E6',borderRadius:16,padding:8},style]}><Image accessibilityLabel="Delicrunch, rescata, ahorra y ayuda" source={mascot?require('../assets/brand/mascot.png'):require('../assets/brand/logo-provided.webp')} resizeMode="contain" style={{width,height}}/></View>;
}

export default withAppTheme(BrandLogo);
