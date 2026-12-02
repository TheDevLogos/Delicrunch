function customerColumn(){return process.env.MP_SANDBOX==='true'?'mercadopago_test_customer_id':'mercadopago_customer_id';}
function payerEmail(userId,email){
 if(process.env.MP_SANDBOX!=='true')return email;
 if(!/^\d{1,10}$/.test(String(userId)))throw Error('Identificador de cliente de prueba inválido.');
 return `test_payer_${userId}@testuser.com`;
}
async function ensureCustomer(pool,mp,userId){
 const column=customerColumn();const c=await pool.connect();
 try{await c.query('BEGIN');await c.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[userId]);
 const r=await c.query(`SELECT p.${column} AS customer_id,u.email FROM users u LEFT JOIN profiles p ON p.user_id=u.id WHERE u.id=$1`,[userId]);
 if(!r.rows.length)throw Error('Usuario no encontrado.');
 let id=r.rows[0].customer_id;
 if(!id){const email=payerEmail(userId,r.rows[0].email);const found=await mp(`/v1/customers/search?email=${encodeURIComponent(email)}`);id=found.results?.find(x=>x.email?.toLowerCase()===email.toLowerCase())?.id;
 if(!id){try{id=(await mp('/v1/customers',{method:'POST',body:{email},key:`customer-${process.env.MP_SANDBOX==='true'?'test':'live'}-${userId}`})).id;}
 catch(e){if(e.providerCode!=='101')throw e;const retry=await mp(`/v1/customers/search?email=${encodeURIComponent(email)}`);id=retry.results?.find(x=>x.email?.toLowerCase()===email.toLowerCase())?.id;if(!id)throw e;}}
 if(!id)throw Error('Mercado Pago no devolvió un cliente válido.');
 await c.query(`INSERT INTO profiles(user_id,${column}) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET ${column}=$2`,[userId,id]);}
 await c.query('COMMIT');return id;
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
module.exports={ensureCustomer,customerColumn,payerEmail};
