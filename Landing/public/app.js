/* Public information only: no account data, payment fields or analytics. */
document.documentElement.classList.add('js');
const progress = document.querySelector('.scroll-progress');
let ticking=false;
function updateProgress(){const extent=document.documentElement.scrollHeight-innerHeight;const value=extent>0?Math.min(100,Math.max(0,scrollY/extent*100)):100;if(progress){progress.setAttribute('aria-valuenow',String(Math.round(value)));progress.querySelector('span').style.width=value+'%';}ticking=false;}
addEventListener('scroll',()=>{if(!ticking){requestAnimationFrame(updateProgress);ticking=true;}},{passive:true});addEventListener('resize',updateProgress);updateProgress();
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const reveals=document.querySelectorAll('.reveal');
if('IntersectionObserver' in window&&!reduced.matches){const observer=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){e.target.classList.add('is-visible');observer.unobserve(e.target);}}),{threshold:.1});reveals.forEach(e=>observer.observe(e));}else reveals.forEach(e=>e.classList.add('is-visible'));
const menuButton=document.querySelector('.menu-toggle'),menu=document.querySelector('#menu');
menuButton?.addEventListener('click',()=>{const open=menuButton.getAttribute('aria-expanded')!=='true';menuButton.setAttribute('aria-expanded',String(open));menu.classList.toggle('open',open);});
menu?.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>{menu.classList.remove('open');menuButton.setAttribute('aria-expanded','false');}));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&menu?.classList.contains('open')){menu.classList.remove('open');menuButton.setAttribute('aria-expanded','false');menuButton.focus();}});
const clip=document.querySelector('#intro-video');
document.querySelector('#play-intro')?.addEventListener('click',async()=>{clip.muted=false;clip.volume=1;clip.currentTime=0;clip.scrollIntoView({behavior:reduced.matches?'auto':'smooth',block:'center'});try{await clip.play();}catch{clip.focus();}});
let installPrompt;const installButton=document.querySelector('.install-button');
addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;if(installButton)installButton.hidden=false;});
installButton?.addEventListener('click',async()=>{if(!installPrompt)return;await installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;installButton.hidden=true;});
addEventListener('appinstalled',()=>{if(installButton)installButton.hidden=true;const help=document.querySelector('#install-help');if(help)help.textContent='Sitio informativo instalado. Abre DeliCrunch para gestionar tus pedidos.';});
if(document.querySelector('link[rel="manifest"]')&&'serviceWorker' in navigator){addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));}
// Account deletion opens the visitor's email app. Nothing is submitted to a server here.
const deletion=document.querySelector('#deletion-form');
deletion?.addEventListener('submit',e=>{e.preventDefault();if(!deletion.reportValidity())return;const fields=new FormData(deletion);const email=String(fields.get('email')).trim();const active=String(fields.get('active'));const request='Solicito la eliminación de mi cuenta de DeliCrunch y de los datos personales asociados.\n\nCorreo asociado a mi cuenta: '+email+'\nReservas o pagos pendientes: '+active+'\n\nEntiendo que se verificará mi identidad y se revisarán las obligaciones de conservación aplicables. Por favor, confirmen la recepción de mi solicitud.';const contact=document.querySelector('#responsable a[href^="mailto:"]');if(!contact)throw Error('Consulta el contacto del aviso de privacidad.');const mail=contact.getAttribute('href')+'?subject='+encodeURIComponent('Solicitud de eliminación de cuenta DeliCrunch')+'&body='+encodeURIComponent(request);document.querySelector('#request-copy').value=request;document.querySelector('#deletion-fallback').hidden=false;document.querySelector('#request-status').textContent='Solicitud preparada. Para enviarla, confirma el envío desde tu correo. Esta página no ha enviado ni eliminado datos.';location.href=mail;});
document.querySelector('#copy-request')?.addEventListener('click',async()=>{const value=document.querySelector('#request-copy');try{await navigator.clipboard.writeText(value.value);document.querySelector('#request-status').textContent='Texto copiado. Envíalo desde tu cuenta al correo indicado en este aviso.';}catch{value.focus();value.select();document.querySelector('#request-status').textContent='Selecciona y copia el texto para enviarlo al contacto de este aviso.';}});

// Identified products: illustrative examples, never live inventory or fixed offers.
const examples={tacos:{avatar:'taco',title:'Orden de tacos al pastor',price:'$35',discount:'65% de ahorro',description:'Un platillo concreto, preparado en el día. Consulta las piezas y acompañamientos en la ficha.'},pan:{avatar:'chef',title:'Variedad de pan',price:'$50',discount:'50% de ahorro',description:'Un conjunto identificado de pan del día. Consulta las variedades y cantidades en la ficha.'}};
document.querySelectorAll('[data-pack]').forEach(button=>button.addEventListener('click',()=>{const example=examples[button.dataset.pack];if(!example)return;document.querySelectorAll('[data-pack]').forEach(choice=>{const active=choice===button;choice.classList.toggle('active',active);choice.setAttribute('aria-pressed',String(active));});const deli=document.querySelector('#pack-deli');if(deli)deli.src='/assets/deli/'+example.avatar+'.webp';document.querySelector('#pack-title').textContent=example.title;document.querySelector('#pack-description').textContent=example.description;document.querySelector('#pack-price').textContent=example.price;document.querySelector('#pack-discount').textContent=example.discount;}));
function merchantContactUrl(fields){
 const business=String(fields.business||'').trim(),city=String(fields.city||'').trim();
 const categories=['Taquería o restaurante','Panadería o repostería','Cafetería','Otro comercio de alimentos'];
 if(!business||business.length>100||!city||city.length>100||!categories.includes(fields.category))throw Error('Completa el nombre del comercio, su categoría y ciudad.');
 const message='Hola, quiero sumar mi comercio a DeliCrunch.\n\nComercio: '+business+'\nTipo: '+fields.category+'\nCiudad o zona: '+city+'\n\nMe gustaría conocer los requisitos, el proceso de alta y las condiciones de participación. ¡Ayudamos y Ahorramos!';
 return 'https://wa.me/526391773234?text='+encodeURIComponent(message);
}
const merchantForm=document.querySelector('#merchant-contact');
merchantForm?.addEventListener('submit',e=>{e.preventDefault();if(!merchantForm.reportValidity())return;const status=document.querySelector('#merchant-status');try{const url=merchantContactUrl(Object.fromEntries(new FormData(merchantForm)));const link=document.querySelector('#merchant-ready');link.href=url;link.hidden=false;status.textContent='Mensaje preparado. Confirma el envío en WhatsApp. Si no se abrió, utiliza el enlace de abajo.';window.open(url,'_blank','noopener,noreferrer');}catch(error){status.textContent=error.message;}});
