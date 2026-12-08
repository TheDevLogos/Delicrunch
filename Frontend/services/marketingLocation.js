import * as Location from 'expo-location';
import api from './api';
export async function updateMarketingGPS(request=false,existing=null){
 const permission=request?await Location.requestForegroundPermissionsAsync():await Location.getForegroundPermissionsAsync();
 if(permission.status!=='granted'){if(!request)await api.delete('/marketing/location').catch(()=>{});throw Error('Permite la ubicación mientras usas DeliCrunch o elige una zona fija.');}
 const point=existing?{coords:existing,timestamp:Date.parse(existing.capturedAt)}:await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.Balanced});
 const {latitude,longitude,accuracy}=point.coords;
 await api.post('/marketing/location',{source:'gps',latitude,longitude,accuracy,capturedAt:new Date(point.timestamp||Date.now()).toISOString()});
 return {latitude,longitude,source:'gps'};
}
