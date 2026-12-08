import {AppView as View,AppTouchableOpacity as TouchableOpacity} from '../theme/runtime';
import {createAppStyles,withAppTheme,isAppDark,AppText as Text} from '../theme/runtime';
import React,{useState,useEffect,useCallback} from 'react';
import { Image } from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {useAuth} from '../contexts/AuthContext';
import api from '../services/api';
import {COLORS} from '../src/constants/theme';
import {formatPrice} from '../src/utils/format';
function FlashDealModal({navigation}){
 const {user}=useAuth();const [offers,setOffers]=useState([]),[now,setNow]=useState(Date.now());
 const load=useCallback(async()=>{if(user?.rol!=='comprador'){setOffers([]);return;}try{setOffers((await api.get('/orders/flash-offers')).data);}catch{setOffers([]);}},[user?.id,user?.rol]);
 useFocusEffect(useCallback(()=>{load();const timer=setInterval(load,30000);return()=>clearInterval(timer);},[load]));
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
 const active=offers.filter(p=>Date.parse(p.offer_expires_at)>now);if(!active.length)return null;
 return <View style={{backgroundColor:'#251e19',padding:20,borderRadius:24,marginVertical:16}}><Text style={{color:'#ffad60',fontSize:20,fontWeight:'900'}}>⚡ Flash Deals · +75% XP</Text><Text style={{color:'#fff4e5',marginTop:6}}>Ofertas de las ondas cercanas para ti. La bonificación se acredita al recoger.</Text>{active.slice(0,3).map(p=>{const seconds=Math.max(0,Math.ceil((Date.parse(p.offer_expires_at)-now)/1000));return <TouchableOpacity key={p.id} onPress={()=>navigation.navigate('ProductDetail',{productId:p.id,campaignId:p.campaign_id})} style={{flexDirection:'row',gap:12,marginTop:16,backgroundColor:'#fff6e9',padding:12,borderRadius:18}} accessibilityLabel={`Flash Deal ${p.nombre}, 75 por ciento extra de XP`}>
 {p.imagen_url&&<Image source={{uri:p.imagen_url}} style={{width:80,height:80,borderRadius:14}}/>}<View style={{flex:1}}><Text style={{fontWeight:'900',fontSize:17}}>{p.nombre}</Text><Text>{p.nombre_comercio}</Text><Text style={{color:COLORS.primary,fontWeight:'800',marginTop:4}}>${formatPrice(p.precio_descuento)} MXN</Text><Text style={{fontSize:12,marginTop:4}}>Oferta vigente {Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')} · ver pack →</Text></View></TouchableOpacity>;})}</View>;
}

export default withAppTheme(FlashDealModal);
