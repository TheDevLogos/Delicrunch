const {withAndroidManifest,withMainApplication,withDangerousMod}=require('@expo/config-plugins');
const fs=require('fs'),path=require('path');
module.exports=config=>{
 config=withAndroidManifest(config,r=>{const m=r.modResults.manifest;const p=m['uses-permission']||[];if(!p.some(x=>x.$?.['android:name']==='android.permission.SYSTEM_ALERT_WINDOW'))p.push({$:{'android:name':'android.permission.SYSTEM_ALERT_WINDOW'}});m['uses-permission']=p;return r;});
 config=withMainApplication(config,r=>{if(!r.modResults.contents.includes('add(DeliPermissionsPackage())')){const marker='PackageList(this).packages.apply {';if(!r.modResults.contents.includes(marker))throw Error('No se pudo registrar DeliPermissions en MainApplication.');r.modResults.contents=r.modResults.contents.replace(marker,marker+'\n              add(DeliPermissionsPackage())');}return r;});
 return withDangerousMod(config,['android',async r=>{const pkg=r.android.package,dir=path.join(r.modRequest.platformProjectRoot,'app/src/main/java',...pkg.split('.'));fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'DeliPermissionsPackage.kt'),`package ${pkg}
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager
class DeliPermissionsModule(private val context: ReactApplicationContext): ReactContextBaseJavaModule(context) {
 override fun getName()="DeliPermissions"
 @ReactMethod fun canDrawOverlays(promise: Promise) { promise.resolve(Settings.canDrawOverlays(context)) }
 @ReactMethod fun openOverlaySettings(promise: Promise) { try { val intent=Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,Uri.parse("package:"+context.packageName));intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);context.startActivity(intent);promise.resolve(true) } catch(e:Exception){promise.reject("OVERLAY_SETTINGS",e.message,e)} }
}
class DeliPermissionsPackage: ReactPackage {
 override fun createNativeModules(context:ReactApplicationContext):List<NativeModule> = listOf(DeliPermissionsModule(context))
 override fun createViewManagers(context:ReactApplicationContext):List<ViewManager<*,*>> = emptyList()
}
`);return r;}]);
};
