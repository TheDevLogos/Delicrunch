import {createAppStyles,withAppTheme,isAppDark,AppView as View} from '../theme/runtime';
import React,{useEffect,useRef,useState} from 'react';
import { AppState, Modal, StatusBar } from 'react-native';
import {useVideoPlayer,VideoView} from 'expo-video';
import {LaunchIntroContext} from './LaunchIntroContext';
function Intro({onEnd}){
 const ended=useRef(false);const finish=()=>{if(!ended.current){ended.current=true;onEnd();}};
 const player=useVideoPlayer(require('../assets/intro/launch.mp4'),p=>{p.loop=false;p.muted=false;p.volume=1;p.audioMixingMode='doNotMix';p.play();});
 useEffect(()=>{const end=player.addListener('playToEnd',finish);const state=player.addListener('statusChange',({status})=>{if(status==='error')finish();});const watchdog=setTimeout(finish,15000);return()=>{end.remove();state.remove();clearTimeout(watchdog);};},[player]);
 return <View style={s.root}><StatusBar hidden/><VideoView player={player} style={s.video} contentFit="contain" nativeControls={false} allowsFullscreen={false} allowsPictureInPicture={false} accessibilityLabel="Animación de inicio DeliCrunch"/></View>;
}
function LaunchIntroGate({children}){
 const [visible,setVisible]=useState(true),[entered,setEntered]=useState(false),[attempt,setAttempt]=useState(0);const backgrounded=useRef(false);
 useEffect(()=>{const sub=AppState.addEventListener('change',next=>{if(next==='background'){backgrounded.current=true;setVisible(false);}else if(next==='active'&&backgrounded.current){backgrounded.current=false;setAttempt(n=>n+1);setVisible(true);}});return()=>sub.remove();},[]);
 return <LaunchIntroContext.Provider value={visible}>{entered&&children}<Modal visible={visible} animationType="none" presentationStyle="fullScreen" statusBarTranslucent navigationBarTranslucent onRequestClose={()=>{}}>{visible&&<Intro key={attempt} onEnd={()=>{setEntered(true);setVisible(false);}}/>}</Modal></LaunchIntroContext.Provider>;
}
const s=createAppStyles({root:{flex:1,backgroundColor:'#FBF3DD'},video:{width:'100%',height:'100%'}});

export default withAppTheme(LaunchIntroGate);
