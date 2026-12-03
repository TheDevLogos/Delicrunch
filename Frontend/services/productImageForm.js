import {Platform} from 'react-native';
export async function appendProductImage(form,uri){
 if(!uri)return;const response=Platform.OS==='web'?await fetch(uri):null;
 if(response){const blob=await response.blob();form.append('imagen',blob,'pack-image.jpg');return;}
 const ext=uri.split('?')[0].split('.').pop()?.toLowerCase();const type=ext==='png'?'image/png':ext==='webp'?'image/webp':'image/jpeg';
 form.append('imagen',{uri,name:`pack-image.${ext==='png'?'png':ext==='webp'?'webp':'jpg'}`,type});
}
