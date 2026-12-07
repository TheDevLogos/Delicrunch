const text = v => typeof v === 'string' && v.trim().length > 0;
function missingFields(p, role) {
 const required=['nombre','telefono','ciudad','direccion',...(role==='comercio'?[]:['foto_perfil'])];
 if(role==='comercio') required.push('nombre_comercio','store_direccion','descripcion','horario_recogida','logo_url','cover_url');
 const missing=required.filter(k=>!text(p[k]));
 if(!/^\+?[\d ()-]{10,20}$/.test(p.telefono||'')) if(!missing.includes('telefono'))missing.push('telefono');
 if(role==='comercio' && (p.latitud==null||p.longitud==null||!Number.isFinite(Number(p.latitud))||!Number.isFinite(Number(p.longitud))))missing.push('ubicacion_comercio');
 if(role==='comercio'&&(!Array.isArray(p.etiquetas)||!p.etiquetas.length))missing.push('etiquetas');
 return missing;
}
module.exports={missingFields};
