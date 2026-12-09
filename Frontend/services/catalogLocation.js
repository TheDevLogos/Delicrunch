let point=null;export const setCatalogLocation=p=>{point=p;};export const catalogHeaders=()=>point?{'x-deli-latitude':String(point.latitude),'x-deli-longitude':String(point.longitude)}:{};
