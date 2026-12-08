import {AppView as View,AppScrollView as ScrollView,AppTouchableOpacity as TouchableOpacity} from '../../theme/runtime';
import {createAppStyles,withAppTheme,isAppDark,AppText as Text} from '../../theme/runtime';
import React, { useState, useCallback } from 'react';
import { ActivityIndicator, RefreshControl, Linking, Alert } from 'react-native';
import SafeAreaView from '../../components/ScreenSafeArea';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import api from '../../services/api';
import { COLORS,COMMON_STYLES } from '../../src/constants/theme';
const statuses={pending:'Nueva',contacted:'Contactado',scheduled:'Visita acordada',closed:'Cerrada'};
function AdminVisitsScreen({navigation}) {
 const [items,setItems]=useState([]);const [loading,setLoading]=useState(true);const [error,setError]=useState('');const [busy,setBusy]=useState(null);const [filter,setFilter]=useState('pending');
 const load=useCallback(async()=>{setLoading(true);try{const r=await api.get('/business-visits');setItems(r.data.requests);setError('');}catch{setError('No se pudo cargar el buzón. Desliza para reintentar.');}finally{setLoading(false);}},[]);
 useFocusEffect(useCallback(()=>{load();},[load]));
 const update=async(id,status)=>{setBusy(id);try{await api.patch(`/business-visits/${id}`,{status});setItems(old=>old.map(i=>i.id===id?{...i,status}:i));}catch{Alert.alert('No se pudo actualizar','Intenta de nuevo.');}finally{setBusy(null);}};
 const call=async(phone)=>{try{await Linking.openURL(`tel:${phone.replace(/[^+\d]/g,'')}`);}catch{Alert.alert('Teléfono',phone);}};
 return <SafeAreaView style={s.root}><View style={s.header}><TouchableOpacity onPress={()=>navigation.goBack()} accessibilityLabel="Volver"><Ionicons name="arrow-back" size={25} color={COLORS.text}/></TouchableOpacity><Text style={s.title}>Buzón de visitas</Text><Ionicons name="notifications-outline" size={25} color={COLORS.primary}/></View>
 <View style={s.filters}>{[['pending','Nuevas'],['all','Todas']].map(([value,label])=><TouchableOpacity key={value} onPress={()=>setFilter(value)} style={[s.chip,filter===value&&{backgroundColor:COLORS.primary}]}><Text style={{color:filter===value?COLORS.white:COLORS.text,fontWeight:'700'}}>{label}</Text></TouchableOpacity>)}</View>
 <ScrollView contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={load}/>}>{!!error&&<Text style={s.copy}>{error}</Text>}{loading&&items.length===0&&<ActivityIndicator color={COLORS.primary}/>}{!loading&&!error&&items.filter(i=>filter==='all'||i.status==='pending').length===0&&<Text style={s.copy}>No hay solicitudes {filter==='pending'?'nuevas':'de visita'}.</Text>}
 {items.filter(i=>filter==='all'||i.status==='pending').map(item=><View style={s.card} key={item.id}><Text style={s.badge}>{statuses[item.status]} · {new Date(item.created_at).toLocaleDateString('es-MX')}</Text><Text style={s.business}>{item.business_name}</Text><Text style={s.copy}>{item.contact_name} · {item.phone}</Text>{!!item.email&&<Text style={s.copy}>{item.email}</Text>}<Text style={s.copy}>{item.address}, {item.city}</Text>{!!item.preferred_time&&<Text style={s.copy}>Horario: {item.preferred_time}</Text>}{!!item.notes&&<Text style={s.copy}>{item.notes}</Text>}<TouchableOpacity onPress={()=>call(item.phone)} style={s.call}><Ionicons name="call-outline" size={18} color={COLORS.primary}/><Text style={{color:COLORS.primary,fontWeight:'700'}}>Contactar al negocio</Text></TouchableOpacity><View style={s.filters}>{Object.entries(statuses).filter(([status])=>status!==item.status).map(([status,label])=><TouchableOpacity key={status} disabled={busy===item.id} onPress={()=>update(item.id,status)} style={s.chip}><Text style={{color:COLORS.text,fontSize:12}}>{label}</Text></TouchableOpacity>)}</View>{busy===item.id&&<ActivityIndicator color={COLORS.primary}/>}</View>)}
 </ScrollView></SafeAreaView>;
}
const s=createAppStyles({root:{flex:1,backgroundColor:COLORS.background},header:{flexDirection:'row',alignItems:'center',gap:15,padding:20},title:{flex:1,fontSize:23,fontWeight:'800',color:COLORS.text},content:{padding:16,paddingBottom:35},card:{...COMMON_STYLES.card,marginBottom:14},filters:{flexDirection:'row',flexWrap:'wrap',gap:8,paddingHorizontal:16,paddingVertical:10},chip:{paddingHorizontal:13,paddingVertical:10,borderRadius:20,backgroundColor:COLORS.primarySoft},badge:{color:COLORS.primary,fontSize:12,fontWeight:'700',marginBottom:8},business:{fontSize:19,fontWeight:'800',color:COLORS.text,marginBottom:8},copy:{fontSize:14,lineHeight:21,color:COLORS.textSecondary,marginBottom:6},call:{flexDirection:'row',gap:8,alignItems:'center',paddingVertical:12}});

export default withAppTheme(AdminVisitsScreen);
