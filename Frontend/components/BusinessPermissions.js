import {AppView as View} from '../theme/runtime';
import {createAppStyles,withAppTheme,isAppDark,AppText as Text} from '../theme/runtime';
import React,{useEffect,useState} from 'react';
import { AppState, Switch, NativeModules, Platform, Linking, Alert } from 'react-native';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import {registerDevice} from '../services/devicePush';
import {COLORS} from '../src/constants/theme';
function BusinessPermissions({profile,onChange}){
 const [overlay,setOverlay]=useState(false),[busy,setBusy]=useState(false),[gps,setGPS]=useState(false),[push,setPush]=useState(false);
 const refresh=async()=>{const [l,n]=await Promise.all([Location.getForegroundPermissionsAsync(),Notifications.getPermissionsAsync()]);setGPS(l.status==='granted');setPush(n.granted);if(NativeModules.DeliPermissions)setOverlay(await NativeModules.DeliPermissions.canDrawOverlays());};
 useEffect(()=>{refresh().catch(()=>{});const sub=AppState.addEventListener('change',s=>{if(s==='active')refresh().catch(()=>{});});return()=>sub.remove();},[]);
 const run=fn=>async value=>{setBusy(true);try{await fn(value);}catch(e){Alert.alert('Permisos',e.message||'No fue posible cambiar el permiso.');}finally{setBusy(false);}};
 const row=(label,value,action,help,disabled=false)=><View style={{paddingVertical:14,borderBottomWidth:1,borderColor:'#eadfd3'}}><View style={{flexDirection:'row',alignItems:'center',gap:16}}><Text style={{flex:1,fontSize:16,fontWeight:'700'}}>{label}</Text><Switch accessibilityLabel={label} disabled={busy||disabled} value={!!value} onValueChange={run(action)} trackColor={{true:COLORS.primary}}/></View><Text style={{fontSize:13,lineHeight:19,color:COLORS.textSecondary,marginTop:6}}>{help}</Text></View>;
 return <View>{row('Ubicación GPS',profile.business_gps_enabled&&gps,async v=>{if(v){const p=await Location.requestForegroundPermissionsAsync();setGPS(p.status==='granted');if(p.status!=='granted')throw Error('Permite ubicación en Ajustes o elige el punto manualmente en el mapa.');}onChange('business_gps_enabled',v);},'Opcional. Usa GPS mientras completas el punto del negocio. El mapa manual funciona sin este permiso.')}
 {row('Notificaciones en bandeja',profile.inbox_enabled!==false,v=>onChange('inbox_enabled',v),'Guarda avisos en tu cuenta. Los avisos necesarios de pedidos permanecen disponibles.')}
 {row('Notificaciones push',profile.push_enabled&&push,async v=>{if(v&&!await registerDevice(true))throw Error('Activa las notificaciones de DeliCrunch en los ajustes del dispositivo.');setPush(v);onChange('push_enabled',v);},'Recibe avisos de pedidos incluso cuando no estás revisando DeliCrunch.')}
 {row('Mostrar sobre otras apps',overlay,async()=>{await NativeModules.DeliPermissions.openOverlaySettings();},Platform.OS==='android'?'Opcional. Android gestiona este permiso: el interruptor refleja su estado al volver. No es necesario para recibir push.':'Este permiso especial solo existe en Android.',Platform.OS!=='android'||!NativeModules.DeliPermissions)}
 <Text onPress={()=>Linking.openSettings()} style={{color:COLORS.primary,fontWeight:'700',paddingVertical:18}}>Abrir ajustes del dispositivo</Text></View>;
}

export default withAppTheme(BusinessPermissions);
