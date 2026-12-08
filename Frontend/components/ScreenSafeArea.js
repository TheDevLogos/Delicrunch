import {createAppStyles,withAppTheme,isAppDark} from '../theme/runtime';
import React,{useContext} from 'react';
import {SafeAreaView} from 'react-native-safe-area-context';
import {HeaderShownContext} from '@react-navigation/elements';
// A navigator header already owns the top inset. Modals own their own safe area.
function ScreenSafeArea({edges=['top','right','bottom','left'],forceTop=false,...props}){
 const headerShown=useContext(HeaderShownContext);
 const resolved=headerShown&&!forceTop?(Array.isArray(edges)?edges.filter(e=>e!=='top'):{...edges,top:'off'}):edges;
 return <SafeAreaView {...props} edges={resolved}/>;
}

export default withAppTheme(ScreenSafeArea);
