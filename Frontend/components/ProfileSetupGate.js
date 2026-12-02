import {useEffect} from 'react';
import {useAuth} from '../contexts/AuthContext';
import {navigationRef} from '../navigation/navigationRef';
import api from '../services/api';
export default function ProfileSetupGate(){const {user}=useAuth();useEffect(()=>{if(!user||user.onboarding_required||!['comprador','comercio'].includes(user.rol))return;let active=true;const timer=setTimeout(()=>{api.get('/account-setup').then(({data})=>{if(active&&data.show&&navigationRef.isReady())navigationRef.navigate('AccountSetup');}).catch(()=>{});},600);return()=>{active=false;clearTimeout(timer);};},[user?.id,user?.onboarding_required]);return null;}
