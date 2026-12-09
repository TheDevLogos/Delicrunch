export const DELI_AVATARS=[
{id:'deli_food_1',mascot:true,category:'food',label:'Deli Taco',image:require('../../assets/avatars-v2/deli-taco.png'),color:'#F46A16',backgroundColor:'#FFF0D7'},
{id:'deli_food_2',mascot:true,category:'food',label:'Deli Burger',image:require('../../assets/avatars-v2/deli-burger.png'),color:'#F46A16',backgroundColor:'#FFF0D7'},
{id:'deli_drinks_1',mascot:true,category:'drinks',label:'Deli Refresco',image:require('../../assets/avatars-v2/deli-soda.png'),color:'#F46A16',backgroundColor:'#FFF0D7'},
{id:'deli_kitchen_1',mascot:true,category:'kitchen',label:'Deli Chef',image:require('../../assets/avatars-v2/deli-chef.png'),color:'#F46A16',backgroundColor:'#FFF0D7'},
{id:'deli_eco_1',mascot:true,category:'eco',label:'Deli Guardián',image:require('../../assets/avatars-v2/deli-eco.png'),color:'#F46A16',backgroundColor:'#FFF0D7'},
{id:'deli_fun_1',mascot:true,category:'fun',label:'Deli Astronauta',image:require('../../assets/avatars-v2/deli-space.png'),color:'#F46A16',backgroundColor:'#FFF0D7'}
];
export const PROFILE_AVATARS=DELI_AVATARS;
export const AVATAR_CATEGORIES=[{id:'all',label:'Todos'},{id:'food',label:'Comida'},{id:'drinks',label:'Bebidas'},{id:'kitchen',label:'Cocina'},{id:'eco',label:'Eco'},{id:'fun',label:'Diversión'}];
export const getAvatarById=id=>DELI_AVATARS.find(a=>a.id===id)||DELI_AVATARS[0];export const getAvatarsByCategory=c=>c==='all'?DELI_AVATARS:DELI_AVATARS.filter(a=>a.category===c);export const DEFAULT_AVATAR=DELI_AVATARS[0];export default {PROFILE_AVATARS,AVATAR_CATEGORIES,getAvatarById,getAvatarsByCategory,DEFAULT_AVATAR};
