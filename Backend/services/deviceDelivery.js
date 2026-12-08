const {GoogleAuth}=require('google-auth-library');
let auth;
async function deliver(device,notice){
 const promotional=notice.data?.type==='campaign',brandImage=(process.env.PUBLIC_API_ORIGIN||'https://delicrunch.onrender.com').replace(/\/$/,'')+'/brand/deli-mascot.png',channel=promotional||notice.data?.type==='admin_notice'?'general':'orders';
 if(device.provider==='fcm'){
  if(!process.env.FIREBASE_SERVICE_ACCOUNT_JSON)throw Error('Falta configurar Firebase Admin.');
  const credentials=JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
  auth ||= new GoogleAuth({credentials,scopes:['https://www.googleapis.com/auth/firebase.messaging']});
  const token=await auth.getAccessToken();
  const r=await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(credentials.project_id)}/messages:send`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({message:{token:device.expo_push_token,notification:{title:notice.titulo,body:notice.mensaje,...(promotional?{image:brandImage}:{})},data:Object.fromEntries(Object.entries({...notice.data,notificationId:String(notice.id)}).map(([k,v])=>[k,String(v)])),android:{priority:promotional?'normal':'high',...(notice.ttl?{ttl:`${notice.ttl}s`}:{}),notification:{channel_id:channel,icon:'notification_icon',color:'#F46A16',...(notice.tag?{tag:notice.tag}:{})}}}}),signal:AbortSignal.timeout(12000)});
  if(!r.ok){const body=await r.json();const gone=body.error?.details?.some(x=>x.errorCode==='UNREGISTERED');if(gone)return {disabled:true};throw Error(`FCM ${r.status}`);}return {};
 }
 const r=await fetch('https://exp.host/--/api/v2/push/send',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({to:device.expo_push_token,title:notice.titulo,body:notice.mensaje,data:notice.data,sound:'default',...(promotional?{richContent:{image:brandImage},mutableContent:true}:{}),...(notice.ttl?{ttl:notice.ttl}:{}),channelId:channel}),signal:AbortSignal.timeout(12000)});
 const result=await r.json();if(result.data?.details?.error==='DeviceNotRegistered')return {disabled:true};if(!r.ok||result.data?.status!=='ok')throw Error('Expo no aceptó el aviso.');return {};
}
module.exports={deliver};
