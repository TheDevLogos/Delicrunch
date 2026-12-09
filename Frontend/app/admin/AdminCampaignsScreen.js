import FlashCampaignEditor from '../../components/FlashCampaignEditor';
import {AppView as View,AppScrollView as ScrollView,AppTouchableOpacity as TouchableOpacity} from '../../theme/runtime';
import {createAppStyles,withAppTheme,isAppDark,AppText as Text,AppTextInput as TextInput} from '../../theme/runtime';
import React,{useCallback,useState} from 'react';
import { Switch, Alert, ActivityIndicator } from 'react-native';
import {useFocusEffect} from '@react-navigation/native';import api from '../../services/api';import {COLORS} from '../../src/constants/theme';
function AdminCampaignsScreen(){
 const [data,setData]=useState(null),[busy,setBusy]=useState(false),[start,setStart]=useState('2026-12-07');
 const load=useCallback(async()=>{try{const {data}=await api.get('/marketing/admin');setData(data);setStart(data.settings.daily_start||'2026-12-07');}catch(e){Alert.alert('Campañas',e.response?.data?.msg||'No se pudo consultar.');}},[]);
 useFocusEffect(useCallback(()=>{load();},[load]));
 const save=async(patch={})=>{setBusy(true);try{await api.put('/marketing/admin',{nearby_enabled:data.settings.nearby_enabled,daily_enabled:data.settings.daily_enabled,daily_start:start,...patch});await load();}catch(e){Alert.alert('No se pudo guardar',e.response?.data?.msg||'Revisa la fecha y vuelve a intentar.');}finally{setBusy(false);}};
 if(!data)return <ActivityIndicator/>;
 return <ScrollView contentContainerStyle={s.page}><FlashCampaignEditor/><Text style={s.title}>Deli cerca de ti</Text><Text style={s.copy}>Solo clientes con autorización. Nunca se envían estas campañas a comercios ni administradores.</Text>
 <View style={s.card}><View style={s.row}><Text style={s.label}>Difusión por radios</Text><Switch value={data.settings.nearby_enabled} disabled={busy} onValueChange={v=>save({nearby_enabled:v})}/></View><Text style={s.copy}>Desde los cinco minutos: 1, 2, 3, 4 y 5 km; después reinicia. Se detiene al reservarse. Respeta la ubicación y los límites de cada cliente.</Text></View>
 <View style={s.card}><View style={s.row}><Text style={s.label}>Invitación diaria</Text><Switch value={data.settings.daily_enabled} disabled={busy} onValueChange={v=>save({daily_enabled:v})}/></View><Text style={s.copy}>Una pieza al día durante 30 días, a las 12:30 p. m., hora de Delicias. No acumula mensajes atrasados.</Text><Text style={s.label}>Inicio · AAAA-MM-DD</Text><TextInput style={s.input} value={start} onChangeText={setStart} autoCapitalize="none"/><TouchableOpacity style={s.button} disabled={busy} onPress={()=>save()}><Text style={s.white}>Guardar fecha</Text></TouchableOpacity></View>
 <Text style={s.subtitle}>Resultados de envío</Text>{data.deliveries.map(x=><View style={s.card} key={x.kind+x.state}><Text style={s.label}>{x.kind==='daily'?'Invitación diaria':'Proximidad'} · {x.state}</Text><Text style={s.copy}>{x.count} avisos. «Sent» es aceptación del proveedor, no lectura.</Text></View>)}{!data.deliveries.length&&<Text style={s.copy}>Aún no hay avisos generados.</Text>}
 <Text style={s.subtitle}>Publicaciones recientes</Text>{data.campaigns.map(p=><View style={s.card} key={p.id}><Text style={s.label}>{p.nombre}</Text><Text style={s.copy}>{p.nombre_comercio} · {p.state}</Text><Text style={s.copy}>Próximo radio: {p.ring} km · vuelta {p.cycle}</Text></View>)}
 <Text style={s.subtitle}>Calendario · 30 días</Text>{data.messages.map(m=><View key={m.day} style={s.card}><Text style={s.copy}>Día {m.day} · 12:30</Text><Text style={s.label}>{m.title}</Text><Text style={s.copy}>{m.body}</Text></View>)}</ScrollView>;
}
const s=createAppStyles({page:{padding:20,gap:15,backgroundColor:COLORS.background},title:{fontSize:27,fontWeight:'900',color:COLORS.text},subtitle:{fontSize:21,fontWeight:'800',color:COLORS.text},card:{padding:18,borderRadius:20,backgroundColor:'#fff',gap:10},row:{flexDirection:'row',alignItems:'center',gap:10},label:{flex:1,fontSize:16,fontWeight:'700',color:COLORS.text},copy:{fontSize:15,lineHeight:22,color:COLORS.textSecondary},input:{fontSize:16,padding:14,borderWidth:1,borderColor:'#ddd',borderRadius:12,color:COLORS.text},button:{padding:14,borderRadius:12,backgroundColor:COLORS.primary,minHeight:48,alignItems:'center'},white:{color:'#fff',fontWeight:'800'}});

export default withAppTheme(AdminCampaignsScreen);
