import {AppView as View,AppScrollView as ScrollView,AppTouchableOpacity as TouchableOpacity} from '../theme/runtime';
import {createAppStyles,withAppTheme,isAppDark,AppText as Text} from '../theme/runtime';
import React, { useState } from 'react';
import { Image, StatusBar } from 'react-native';
import SafeAreaView from '../components/ScreenSafeArea';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import BrandLogo from '../components/BrandLogo';
import AuthVideoBackground from '../components/AuthVideoBackground';
import BusinessVisitModal from '../components/BusinessVisitModal';
import { COLORS } from '../src/constants/theme';
function WelcomeScreen({navigation}) {
 const [visit,setVisit]=useState(false); const [error,setError]=useState('');
 const choose=async(role)=>{try{await AsyncStorage.setItem('delicrunch.preferredRole',role);navigation.navigate('Login');}catch{setError('No se pudo guardar tu elección. Inténtalo de nuevo.');}};
 return <View style={styles.root}><AuthVideoBackground/><StatusBar barStyle="light-content"/><SafeAreaView style={{flex:1}}><ScrollView contentContainerStyle={styles.content}>
 <BrandLogo dark width={270} height={90} style={{alignSelf:'center',marginBottom:24}}/>
 <Text style={styles.eyebrow}>DELICIAS Y ALREDEDORES</Text><Text style={styles.title}>Dale otra oportunidad a lo delicioso.</Text><Text style={styles.subtitle}>Elige cómo quieres participar con Deli.</Text>
 {[['comprador','bag-handle-outline','Quiero rescatar','Descubre packs, ahorra y recoge cerca de ti.'],['comercio','storefront-outline','Tengo un comercio','Ofrece tus excedentes y evita desperdicios.']].map(([role,icon,title,copy])=><TouchableOpacity key={role} style={styles.card} onPress={()=>choose(role)} accessibilityRole="button"><View style={styles.icon}><Ionicons name={icon} size={28} color={COLORS.primary}/></View><View style={{flex:1}}><Text style={styles.cardTitle}>{title}</Text><Text style={styles.cardCopy}>{copy}</Text></View><Ionicons name="arrow-forward" size={23} color={COLORS.primary}/></TouchableOpacity>)}
 <TouchableOpacity style={styles.visit} onPress={()=>setVisit(true)} accessibilityRole="button"><Text style={styles.question}>¿Te gustaría participar con Deli y evitar desperdicio, ayudar al entorno y a la economía?</Text><Text style={styles.visitLink}>Agendamos una visita a tu local →</Text></TouchableOpacity>
 {!!error&&<Text style={styles.subtitle}>{error}</Text>}<Text style={styles.note}>Confirmarás tu tipo de perfil al crear tu cuenta.</Text><TouchableOpacity onPress={async()=>{await AsyncStorage.removeItem('delicrunch.preferredRole');navigation.navigate('Login');}} style={{padding:16}}><Text style={styles.login}>Ya tengo cuenta · Iniciar sesión</Text></TouchableOpacity>
 </ScrollView></SafeAreaView><BusinessVisitModal visible={visit} onClose={()=>setVisit(false)}/></View>;
}
const styles=createAppStyles({root:{flex:1,backgroundColor:'#25150D'},content:{padding:24,paddingBottom:32,flexGrow:1,justifyContent:'center',width:'100%',maxWidth:600,alignSelf:'center'},brandRow:{flexDirection:'row',alignItems:'center',marginBottom:35,gap:12},logo:{width:72,height:72},brand:{color:COLORS.white,fontSize:31,fontWeight:'800'},tag:{color:'#FFD4B5',fontSize:11,fontWeight:'700',letterSpacing:2},eyebrow:{color:'#FFD4B5',fontSize:12,fontWeight:'800',letterSpacing:1.5,marginBottom:14},title:{color:COLORS.white,fontSize:36,lineHeight:42,fontWeight:'800',letterSpacing:-1},subtitle:{color:COLORS.white,fontSize:16,lineHeight:23,marginTop:14,marginBottom:28},card:{flexDirection:'row',alignItems:'center',gap:14,padding:18,borderRadius:24,backgroundColor:COLORS.white,marginBottom:12,minHeight:102},icon:{width:48,height:48,borderRadius:15,backgroundColor:COLORS.primarySoft,alignItems:'center',justifyContent:'center'},cardTitle:{color:COLORS.text,fontSize:19,fontWeight:'800'},cardCopy:{color:COLORS.textSecondary,fontSize:13,lineHeight:19,marginTop:5},visit:{padding:19,borderRadius:22,backgroundColor:'rgba(255,255,255,0.15)',marginTop:4},question:{color:COLORS.white,fontSize:15,lineHeight:22,textAlign:'center'},visitLink:{color:'#FFD4B5',fontWeight:'800',fontSize:15,textAlign:'center',marginTop:12},note:{color:'#FFE2CE',fontSize:12,textAlign:'center',marginTop:22},login:{color:COLORS.white,fontSize:15,fontWeight:'700',textAlign:'center',textDecorationLine:'underline'}});

export default withAppTheme(WelcomeScreen);
