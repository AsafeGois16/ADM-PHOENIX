// Phoenix Nexus only. Privileged audit runs within Supabase, not Vercel.
// External sending is deliberately disabled until the destination is homologated.
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return res.status(405).json({error:'Método não permitido.'});}
 const token=String(req.headers.authorization||'');
 if(!/^Bearer [^\s]+$/i.test(token))return res.status(401).json({error:'Sessão necessária.'});
 const url=process.env.SUPABASE_URL;
 const key=process.env.SUPABASE_ANON_KEY;
 if(url!=='https://cxyxrhmpjehrqhwihxul.supabase.co'||!key)return res.status(503).json({error:'Configuração interna da Bridge indisponível.'});
 const ids=String(req.query?.ids||'');
 if(ids.length>3800)return res.status(400).json({error:'Identificadores inválidos.'});
 try{
   const endpoint=new URL(url+'/functions/v1/phoenix-nexus-lead-bridge');
   if(ids)endpoint.searchParams.set('ids',ids);
   const upstream=await fetch(endpoint,{method:req.method,headers:{apikey:key,Authorization:token},redirect:'error',signal:AbortSignal.timeout(15000)});
   let data;try{data=await upstream.json()}catch{return res.status(502).json({error:'Resposta inválida da auditoria.'});}
   if(!upstream.ok)return res.status(upstream.status).json({error:typeof data?.error==='string'?data.error:upstream.status===401?'Sessão inválida.':'Consulta da auditoria indisponível.'});
   return res.status(upstream.status).json(data);
 }catch{return res.status(503).json({error:'Conexão com a auditoria indisponível.'});}
};
