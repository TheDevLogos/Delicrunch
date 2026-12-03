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
deletion?.addEventListener('submit',e=>{e.preventDefault();if(!deletion.reportValidity())return;const fields=new FormData(deletion);const email=String(fields.get('email')).trim();const active=String(fields.get('active'));const request='Solicito la eliminación de mi cuenta de DeliCrunch y de los datos personales asociados.\n\nCorreo asociado a mi cuenta: '+email+'\nReservas o pagos pendientes: '+active+'\n\nEntiendo que se verificará mi identidad y se revisarán las obligaciones de conservación aplicables. Por favor, confirmen la recepción de mi solicitud.';const mail='mailto:alonsovl.logos@gmail.com?subject='+encodeURIComponent('Solicitud de eliminación de cuenta DeliCrunch')+'&body='+encodeURIComponent(request);document.querySelector('#request-copy').value=request;document.querySelector('#deletion-fallback').hidden=false;document.querySelector('#request-status').textContent='Solicitud preparada. Para enviarla, confirma el envío desde tu correo. Esta página no ha enviado ni eliminado datos.';location.href=mail;});
document.querySelector('#copy-request')?.addEventListener('click',async()=>{const value=document.querySelector('#request-copy');try{await navigator.clipboard.writeText(value.value);document.querySelector('#request-status').textContent='Texto copiado. Envíalo desde el correo de tu cuenta a alonsovl.logos@gmail.com.';}catch{value.focus();value.select();document.querySelector('#request-status').textContent='Selecciona y copia el texto para enviarlo a alonsovl.logos@gmail.com.';}});
