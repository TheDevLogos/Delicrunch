(async()=>{
 const session=location.hash.slice(1);history.replaceState(null,'',location.pathname);
 const status=document.getElementById('status');
 const request=async(body)=>{const r=await fetch('/api/checkout/vault',{method:body?'POST':'GET',headers:{'Content-Type':'application/json','x-card-session':session},...(body?{body:JSON.stringify(body)}:{})});const data=await r.json().catch(()=>({}));if(!r.ok)throw Error(data.msg||'No se pudo completar. Vuelve a abrir esta pantalla desde DeliCrunch.');return data;};
 try{
 const data=await request();const mp=new MercadoPago(data.publicKey,{locale:'es-MX'});
 if(data.pay){
 const form=document.getElementById('saved');form.hidden=false;
 if(!data.cards.length){status.textContent='Aún no tienes tarjetas. Guarda una desde tu perfil o usa Checkout Pro en DeliCrunch.';return;}
 data.cards.forEach(c=>{const o=document.createElement('option');o.value=c.id;o.textContent=`${c.payment_method.name} •••• ${c.last_four_digits}`;document.getElementById('card').append(o);});
 mp.fields.create('securityCode',{placeholder:'CVV'}).mount('cvv');document.getElementById('amount').textContent=`Total: $${Number(data.amount).toFixed(2)} MXN`;
 form.onsubmit=async e=>{e.preventDefault();const button=form.querySelector('button');button.disabled=true;try{const cardId=document.getElementById('card').value;const t=await mp.fields.createCardToken({cardId});const result=await request({token:t.id,cardId});if(result.challenge){form.hidden=true;status.textContent='Completa la verificación de tu banco. El pago seguirá pendiente hasta confirmarse.';const frame=document.createElement('iframe');frame.name='bank-challenge';frame.title='Verificación bancaria';frame.style='width:100%;height:500px;border:0';frame.sandbox='allow-scripts allow-forms allow-same-origin';document.querySelector('main').append(frame);const challenge=document.createElement('form');challenge.method='POST';challenge.action=result.challenge.url;challenge.target=frame.name;const field=document.createElement('input');field.type='hidden';field.name='creq';field.value=result.challenge.creq;challenge.append(field);document.body.append(challenge);challenge.submit();challenge.remove();return;}status.textContent='Solicitud procesada. Consulta el estado confirmado en Mis pedidos.';form.hidden=true;}catch(e){status.textContent=e.message;button.disabled=false;}};
 }else{
 const form=document.getElementById('new-card');form.hidden=false;
 const cf=mp.cardForm({amount:'1.00',iframe:true,form:{id:'new-card',cardNumber:{id:'number'},expirationDate:{id:'expiration'},securityCode:{id:'security'},cardholderName:{id:'holder'},issuer:{id:'issuer'},installments:{id:'installments'},identificationType:{id:'docType'},identificationNumber:{id:'docNumber'},cardholderEmail:{id:'email'}},callbacks:{onFormMounted:error=>{if(error)status.textContent='No se pudo cargar el formulario seguro.';},onSubmit:async e=>{e.preventDefault();const button=form.querySelector('button');button.disabled=true;try{if(!document.getElementById('consent').checked)throw Error('Autoriza guardar la tarjeta.');await request({token:cf.getCardFormData().token,consent:true});status.textContent='Tarjeta guardada. Vuelve a tu perfil.';form.hidden=true;}catch(e){status.textContent=e.message;button.disabled=false;}}}});
 }
 status.textContent='No guardamos el número completo ni el código de seguridad.';
 }catch(e){status.textContent=e.message;}
})();
