import {createAppStyles,withAppTheme,isAppDark} from '../theme/runtime';
import {useEffect} from 'react';
import {useAuth} from '../contexts/AuthContext';
import {navigationRef} from '../navigation/navigationRef';
import api from '../services/api';
import {useLocation} from '../contexts/LocationContext';
function ProfileSetupGate(){const {user}=useAuth();const {confirmed}=useLocation();useEffect(()=>{if(!confirmed||!user||user.onboarding_required||!['comprador','comercio'].includes(user.rol))return;let active=true;const timer=setTimeout(()=>{api.get('/account-setup').then(async({data})=>{if(!active||!navigationRef.isReady())return;if(user.rol==='comprador'){const welcome=await api.get('/referrals').catch(()=>null);if(active&&welcome?.data?.eligible&&!welcome.data.completed){navigationRef.navigate('ReferralWelcome',{afterSetup:data.show});return;}}if(active&&data.show)navigationRef.navigate('AccountSetup');}).catch(()=>{});},600);return()=>{active=false;clearTimeout(timer);};},[user?.id,user?.onboarding_required,confirmed]);return null;}

export default withAppTheme(ProfileSetupGate);
