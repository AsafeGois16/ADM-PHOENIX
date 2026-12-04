// Independent ADM integration; no Phoenix ONE dependency.
// Node runtime, server-only secrets. No external traffic unless explicitly enabled.
import {createHash} from 'node:crypto';
import {Buffer} from 'node:buffer';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TABLE='phoenix_lead_bridge';
const roles=new Set(['gestor','comercial']);
const config=()=>({url:Deno.env.get('SUPABASE_URL')||'https://cxyxrhmpjehrqhwihxul.supabase.co',anon:Deno.env.get('SUPABASE_ANON_KEY'),service:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),endpoint:Deno.env.get('NEXUS_JUNIOR_LEADS_API_URL'),secret:Deno.env.get('NEXUS_JUNIOR_LEADS_API_TOKEN'),enabled:false /* activation requires reviewed deployment after homologation */});
class HttpError extends Error{constructor(status,message){super(message);this.status=status}}
async function call(url,options={}){const r=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(12000)});let data=null;try{data=await r.json()}catch{}return {ok:r.ok,status:r.status,data}}
function headers(key,token=key){return {apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'}}
function rest(c,path,options={},admin=false,token=''){return call(c.url+'/rest/v1/'+path,{...options,headers:{...headers(admin?c.service:c.anon,admin?c.service:token),...options.headers}})}
async function auth(req,c){
 if(!c.anon)throw new HttpError(503,'Configuração Supabase indisponível.');
 const token=String(req.headers.authorization||'').match(/^Bearer (.+)$/i)?.[1];
 if(!token)throw new HttpError(401,'Sessão necessária.');
 const u=await call(c.url+'/auth/v1/user',{headers:headers(c.anon,token)});
 if(!u.ok||!UUID.test(u.data?.id||''))throw new HttpError(401,'Sessão inválida.');
 // Read role from server-only service key, not from client-supplied metadata.
 if(!c.service)throw new HttpError(503,'Auditoria ainda não configurada.');
 const p=await rest(c,'phoenix_profiles?select=id,role,active&id=eq.'+u.data.id,{},true);
 const profile=p.data?.[0];if(!p.ok||profile?.active!==true||!roles.has(profile.role))throw new HttpError(403,'Perfil sem permissão comercial.');
 return {id:u.data.id,token};
}
const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function optedOut(l){return /nao\s+contatar\s*[:=]\s*(sim|true)|nao\s+deseja\s+contato/i.test(normalize(l.segmento))}
function ready(c){if(!c.enabled||!c.endpoint||!c.secret||!c.service||!c.anon)return false;try{const u=new URL(c.endpoint);return u.protocol==='https:'&&!u.username&&!u.password}catch{return false}}
function commercial(l){return {external_id:l.id,source_system:'phoenix_nexus',name:l.nome||'',email:l.email||null,phone:l.telefone||null,cnpj:l.cnpj||null,product:l.interesse||null,origin:l.origem||null,campaign:l.campanha||null,lives:l.numerovidas||null,captured_at:l.created_at||null}}
async function claim(c,id,user,hash){
 const insert=await rest(c,TABLE,{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({lead_id:id,status:'sending',requested_by:user,pdf_sha256:hash})},true);
 if(insert.ok)return insert.data[0];
 if(insert.status!==409)throw new HttpError(503,'Não foi possível reservar o envio.');
 const old=await rest(c,TABLE+'?lead_id=eq.'+id,{},true);
 const row=old.data?.[0];if(!old.ok||!row)throw new HttpError(503,'Auditoria indisponível.');
 if(row.status==='sent')return row;
 // Uncertain delivery is deliberately not retried automatically.
 if(row.status!=='failed')throw new HttpError(409,'Envio em processamento ou aguardando conferência no destino.');
 const retry=await rest(c,TABLE+'?lead_id=eq.'+id+'&status=eq.failed',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({status:'sending',requested_by:user,pdf_sha256:hash,updated_at:new Date().toISOString(),attempts:row.attempts+1,error_code:null})},true);
 if(!retry.ok||!retry.data?.length)throw new HttpError(409,'Outro operador iniciou o envio.');
 return retry.data[0];
}
async function finish(c,id,patch){
 const x=await rest(c,TABLE+'?lead_id=eq.'+id+'&status=eq.sending',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({...patch,updated_at:new Date().toISOString()})},true);
 if(!x.ok||!x.data?.length)throw new HttpError(503,'Confirmação local indisponível. Conferir o destino antes de reenviar.');
 return x.data[0];
}
const handler=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 try{
 const c=config();const user=await auth(req,c);
 if(req.method==='GET'){
   const ids=String(req.query.ids||'').split(',').filter(Boolean);
   if(ids.length>100||ids.some(x=>!UUID.test(x)))throw new HttpError(400,'Identificadores inválidos.');
   if(!ids.length){const check=await rest(c,TABLE+'?select=lead_id&limit=0',{},true);if(!check.ok)throw new HttpError(503,'Auditoria indisponível.');return res.status(200).json({ready:ready(c),rows:[]});}
   const allowed=await rest(c,'leads?select=id&id=in.('+ids.join(',')+')',{},false,user.token);
   if(!allowed.ok)throw new HttpError(403,'Consulta não autorizada.');
   const visible=(allowed.data||[]).map(x=>x.id);
   if(!visible.length)return res.status(200).json({ready:ready(c),rows:[]});
   const log=await rest(c,TABLE+'?select=lead_id,status,remote_id,sent_at,attempts,error_code&lead_id=in.('+visible.join(',')+')',{},true);
   if(!log.ok)throw new HttpError(503,'Auditoria ainda não instalada.');
   return res.status(200).json({ready:ready(c),rows:log.data||[]});
 }
 if(req.method!=='POST'){res.setHeader('Allow','GET, POST');throw new HttpError(405,'Método não permitido.')}
 if(!ready(c))throw new HttpError(503,'Bridge desativada: contrato e credenciais pendentes.');
 const b=typeof req.body==='string'?JSON.parse(req.body):req.body||{};
 const id=b.lead_id;if(!UUID.test(id||'')||b.reviewed!==true)throw new HttpError(400,'Lead e confirmação de revisão obrigatórios.');
 const raw=String(b.pdf_base64||'');if(raw.length>3800000||! /^[A-Za-z0-9+/]+={0,2}$/.test(raw))throw new HttpError(400,'PDF inválido ou acima do limite.');
 const pdf=Buffer.from(raw,'base64');if(pdf.length<50||pdf.length>2800000||pdf.subarray(0,5).toString()!=='%PDF-'||!pdf.subarray(-1024).includes(Buffer.from('%%EOF')))throw new HttpError(400,'Arquivo PDF inválido.');
 const l=await rest(c,'leads?select=id,nome,email,telefone,cnpj,interesse,origem,campanha,numerovidas,created_at,segmento&id=eq.'+id,{},false,user.token);
 const lead=l.data?.[0];if(!l.ok||!lead)throw new HttpError(404,'Lead não encontrado ou sem acesso.');
 if(optedOut(lead))throw new HttpError(403,'Lead com restrição de contato.');
 if(!lead.nome||(!lead.telefone&&!lead.email))throw new HttpError(422,'Preencha nome e ao menos um canal de contato.');
 const hash=createHash('sha256').update(pdf).digest('hex');
 const row=await claim(c,id,user.id,hash);
 if(row.status==='sent')return res.status(200).json({status:'sent',remote_id:row.remote_id,sent_at:row.sent_at,duplicate:true});
 // Proposed contract. Destination must deduplicate this key and atomically store lead + PDF.
 let upstream;
 try{upstream=await call(c.endpoint,{method:'POST',headers:{Authorization:'Bearer '+c.secret,'Content-Type':'application/json','Idempotency-Key':'phoenix-nexus:'+id},body:JSON.stringify({schema_version:'1.0',lead:commercial(lead),attachment:{filename:'Phoenix_Ficha_'+id+'.pdf',content_type:'application/pdf',content_base64:raw,sha256:hash}})})}catch{
   await finish(c,id,{status:'uncertain',error_code:'NETWORK_OR_TIMEOUT'});
   throw new HttpError(502,'Recebimento incerto. Confira o sistema de gestão antes de qualquer reenvio.');
 }
 if(upstream.ok&&upstream.data?.lead_id&&upstream.data?.pdf_attached===true){
   const remote=String(upstream.data.lead_id).slice(0,200);
   const result=await finish(c,id,{status:'sent',remote_id:remote,sent_at:new Date().toISOString(),error_code:null});
   return res.status(200).json({status:'sent',remote_id:result.remote_id,sent_at:result.sent_at});
 }
 // 4xx only retryable if the receiver explicitly guarantees no persistence.
 const rejected=upstream.status>=400&&upstream.status<500&&upstream.data?.persisted===false;
 await finish(c,id,{status:rejected?'failed':'uncertain',error_code:'DESTINATION_'+upstream.status});
 throw new HttpError(502,rejected?'Envio rejeitado sem gravação. Corrija e tente novamente.':'Destino não confirmou lead e PDF. Conferência necessária.');
 }catch(e){return res.status(e instanceof HttpError?e.status:500).json({error:e instanceof HttpError?e.message:'Falha interna da integração.'})}
};

Deno.serve(async (request) => {
 const url=new URL(request.url);const auth=request.headers.get('authorization')||'';
 let status=200;const headers=new Headers({'Content-Type':'application/json','Cache-Control':'no-store'});
 const res={setHeader:(k,v)=>headers.set(k,v),status(n){status=n;return this;},json(body){return new Response(JSON.stringify(body),{status,headers});}};
 // No body is read until external delivery is enabled in a reviewed release.
 return await handler({method:request.method,headers:{authorization:auth},query:{ids:url.searchParams.get('ids')||''},body:{}},res);
});