import React,{useSyncExternalStore} from 'react';
import {Text as NativeText,TextInput as NativeTextInput,View,ScrollView,TouchableOpacity,FlatList,Appearance} from 'react-native';
let mode='light';const listeners=new Set();
export const subscribeTheme=fn=>{listeners.add(fn);return()=>listeners.delete(fn);};
export const getThemeMode=()=>mode;
export const isAppDark=()=>mode==='dark';
export function applyTheme(value){mode=value==='dark'?'dark':'light';Appearance.setColorScheme?.(mode);listeners.forEach(fn=>fn());}
export const DARK_COLORS={background:'#171411',surface:'#241F1B',surfaceLight:'#2A241F',surfaceSecondary:'#35271D',cardBackground:'#241F1B',text:'#F7EEE5',textSecondary:'#C9BDB2',textTertiary:'#ABA096',textLight:'#ABA096',textMuted:'#AFA296',border:'#4D4136',borderLight:'#382F28',borderDark:'#78685A',primarySoft:'#422817',secondaryLight:'#26392D',successLight:'#193424',warningLight:'#3B2B18',errorLight:'#3D211F',infoLight:'#1C2D40'};
function color(value,key){if(mode!=='dark'||typeof value!=='string'||!/^#[\da-f]{3}([\da-f]{3})?$/i.test(value))return value;let h=value.slice(1);if(h.length===3)h=h.split('').map(c=>c+c).join('');const [r,g,b]=[0,2,4].map(i=>parseInt(h.slice(i,i+2),16)),hi=Math.max(r,g,b),lo=Math.min(r,g,b);
 if(key==='backgroundColor'){if(h.toLowerCase()==='fff9f4')return '#171411';if(h.toLowerCase()==='fff0e5')return '#35271D';if(lo>235)return '#241F1B';if(lo>140)return '#'+[r,g,b].map(n=>Math.round(n*0.22).toString(16).padStart(2,'0')).join('');}
 if(key==='color'&&hi<150&&hi-lo<70)return '#F7EEE5';
 if(key==='color'&&hi-lo<30&&hi>=120&&hi<230)return '#C9BDB2';
 if(key==='borderColor'&&lo>140)return '#5B4C40';return value;}
function transform(v,key){if(Array.isArray(v))return v.map(x=>transform(x,key));if(v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype)return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,transform(x,k)]));return color(v,key);}
export function createAppStyles(base){let cachedMode,cache;const current=()=>{if(cachedMode!==mode){cache=transform(base);cachedMode=mode;}return cache;};return new Proxy({},{get:(_,key)=>current()[key],ownKeys:()=>Reflect.ownKeys(base),getOwnPropertyDescriptor:()=>({enumerable:true,configurable:true})});}
export function withAppTheme(Component){const Themed=React.forwardRef((props,ref)=>{useSyncExternalStore(subscribeTheme,getThemeMode,getThemeMode);return <Component {...props} {...(ref?{ref}:{})}/>;});Themed.displayName=`Themed(${Component.displayName||Component.name||'Screen'})`;return Themed;}

export function AppText({style,...props}){useSyncExternalStore(subscribeTheme,getThemeMode,getThemeMode);return <NativeText {...props} style={[{color:isAppDark()?'#F7EEE5':'#24211F'},transform(style)]}/>;}
export const AppTextInput=React.forwardRef(({style,placeholderTextColor,...props},ref)=>{useSyncExternalStore(subscribeTheme,getThemeMode,getThemeMode);return <NativeTextInput ref={ref} {...props} placeholderTextColor={placeholderTextColor||(isAppDark()?'#B9AAA0':'#80766C')} style={[{color:isAppDark()?'#F7EEE5':'#24211F'},transform(style)]}/>;});

function themedPrimitive(Component){return React.forwardRef(({style,contentContainerStyle,...props},ref)=>{useSyncExternalStore(subscribeTheme,getThemeMode,getThemeMode);return <Component ref={ref} {...props} style={transform(style)} {...(contentContainerStyle?{contentContainerStyle:transform(contentContainerStyle)}:{})}/>;});}
export const AppView=themedPrimitive(View),AppScrollView=themedPrimitive(ScrollView),AppTouchableOpacity=themedPrimitive(TouchableOpacity),AppFlatList=themedPrimitive(FlatList);
