import {Platform} from 'react-native';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import api from './api';
export async function registerDevice(ask=false){
 if(Platform.OS==='android')await Notifications.setNotificationChannelAsync('orders',{name:'Pedidos DeliCrunch',importance:Notifications.AndroidImportance.HIGH});
 if(Platform.OS==='android')await Notifications.setNotificationChannelAsync('general',{name:'Promociones y DeliPacks',importance:Notifications.AndroidImportance.DEFAULT,sound:'default'});
 let p=await Notifications.getPermissionsAsync();if(!p.granted&&ask)p=await Notifications.requestPermissionsAsync();if(!p.granted)return false;
 const provider=Platform.OS==='android'?'fcm':'expo';
 const token=provider==='fcm'?(await Notifications.getDevicePushTokenAsync()).data:(await Notifications.getExpoPushTokenAsync({projectId:Constants.expoConfig?.extra?.eas?.projectId})).data;
 await api.put('/push/devices',{token,platform:Platform.OS,provider});await AsyncStorage.setItem('@delicrunch_push_token',token);return true;
}
export async function disableDevice(){const token=await AsyncStorage.getItem('@delicrunch_push_token');if(token)await api.delete('/push/devices',{data:{token}});await Notifications.cancelAllScheduledNotificationsAsync();}
